/**
 * AutoTrader UK scraper (v2) — Playwright + stealth.
 *
 * Two responsibilities:
 *   - searchListPage(params, options): fetch the search results across N
 *     pages and return ONLY the list-card overview (no detail-page hits).
 *     This is intentionally lightweight to keep step 1 of the pipeline cheap.
 *   - deepScrapeListing(url, options): open a single listing, take a
 *     screenshot, and call the generic signal extractor. NO hardcoded feature
 *     regex — the captured signals are passed to Claude later in the pipeline.
 */

import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { launchWithContext } from './browser-pool.js';
import { dismissCookieBanner } from './cookie-dismisser.js';
import { extractSignals } from './signal-extractor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCREENSHOTS_DIR = path.join(__dirname, '..', 'public', 'screenshots-v2');

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

// Lifted from competitor-service/autotrader.js:47-96 — pure URL builder.
function buildSearchUrl(params, page = 1) {
  const baseUrl = 'https://www.autotrader.co.uk/car-search';
  const q = new URLSearchParams();

  if (params.postcode) q.set('postcode', params.postcode);
  if (params.radius) q.set('radius', params.radius);
  if (params.make) q.set('make', params.make.toUpperCase());
  if (params.model) q.set('model', params.model.toUpperCase());
  if (params.minPrice) q.set('price-from', params.minPrice);
  if (params.maxPrice) q.set('price-to', params.maxPrice);
  if (params.minYear) q.set('year-from', params.minYear);
  if (params.maxYear) q.set('year-to', params.maxYear);
  if (params.minMileage) q.set('minimum-mileage', params.minMileage);
  if (params.maxMileage) q.set('maximum-mileage', params.maxMileage);
  if (params.fuelType) q.set('fuel-type', params.fuelType.toUpperCase());
  if (params.transmission) q.set('transmission', params.transmission.toUpperCase());

  q.set('include-delivery-option', 'on');
  q.set('advertising-location', 'at_cars');
  q.set('page', String(page));

  return `${baseUrl}?${q.toString()}`;
}

/**
 * Search AutoTrader, returning a flat list of card-level overviews.
 *
 * @param {object} params - { postcode, radius, make, model, minPrice, maxPrice, minYear, maxYear }
 * @param {object} options - { maxPages = 5, onProgress }
 * @returns {Promise<{ listings: object[], pagesFetched: number, searchUrl: string }>}
 */
async function searchListPage(params, { maxPages = 5, onProgress = () => {} } = {}) {
  const firstUrl = buildSearchUrl(params, 1);
  onProgress(`Launching Playwright`);

  const { browser, context } = await launchWithContext({ headless: true });
  const listings = [];
  let pagesFetched = 0;

  try {
    const page = await context.newPage();

    for (let p = 1; p <= maxPages; p++) {
      const url = buildSearchUrl(params, p);
      onProgress(`Fetching page ${p}: ${url}`);

      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      } catch (e) {
        onProgress(`Page ${p} navigation failed: ${e.message}`);
        break;
      }

      // Cookie banner — first page especially, but also on later pages in
      // case AT re-prompts on navigation. Cheap if there's nothing to do.
      await dismissCookieBanner(page);

      // Settle for JS-rendered cards
      await page.waitForTimeout(1500);

      // Lazy-load: scroll to bottom until height stops growing. AT renders
      // cards as the user scrolls — if we extract before this, prices and
      // mileage are absent on lower cards (skeleton placeholders).
      await page.evaluate(async () => {
        let lastHeight = 0;
        let stableTicks = 0;
        for (let i = 0; i < 40; i++) {
          window.scrollTo(0, document.body.scrollHeight);
          await new Promise((r) => setTimeout(r, 450));
          const h = document.body.scrollHeight;
          if (h === lastHeight) {
            stableTicks++;
            if (stableTicks >= 3) break;
          } else {
            stableTicks = 0;
            lastHeight = h;
          }
        }
        window.scrollTo(0, 0);
        await new Promise((r) => setTimeout(r, 600));
      });

      // Wait until ≥85% of cards are hydrated (have BOTH £ and miles). Some
      // cards genuinely never hydrate (POA listings, promo tiles), so we
      // don't insist on 100%. Time-out at 15s and proceed with what we have.
      await page
        .waitForFunction(
          () => {
            const links = document.querySelectorAll('a[href*="/car-details/"]');
            if (!links.length) return false;
            let total = 0;
            let withData = 0;
            const seen = new Set();
            for (const a of links) {
              const id = (a.getAttribute('href') || '').match(/\/car-details\/(\d+)/)?.[1];
              if (!id || seen.has(id)) continue;
              seen.add(id);
              total++;
              const card = a.closest('li') || a.closest('article') || a.closest('section') || a.parentElement;
              const text = card?.innerText || '';
              if (/£\s?[\d,]{3,}/.test(text) && /[\d,]{3,}\s*miles?/i.test(text)) {
                withData++;
              }
            }
            if (total === 0) return false;
            // Need at least 5 cards with full data AND 85% hydration rate
            return withData >= Math.min(total, 5) && withData / total >= 0.85;
          },
          { timeout: 15000 }
        )
        .catch(() => onProgress(`Page ${p}: hydration wait timed out (some cards may be POA / unloaded)`));

      const pageListings = await extractListingsFromPage(page);

      // Pre-compile escaping for the make/model strip so we can detect
      // titles like "2020 Volkswagen Touran" (year + make + model only).
      // 22 chars, 3 words — passes a naive length/word check, but contains
      // ZERO derivative info. We need to strip and check the remainder.
      const escRe = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const makeRe = params.make ? new RegExp(`\\b${escRe(params.make)}\\b`, 'gi') : null;
      const modelRe = params.model ? new RegExp(`\\b${escRe(params.model)}\\b`, 'gi') : null;

      for (const l of pageListings) {
        let stripped = (l.title || '');
        if (makeRe) stripped = stripped.replace(makeRe, ' ');
        if (modelRe) stripped = stripped.replace(modelRe, ' ');
        stripped = stripped
          .replace(/\b20\d{2}\b/g, ' ')                  // year
          .replace(/\(\d{2}\s*(?:reg|plate)\)/gi, ' ')   // (68 reg)
          .replace(/[^A-Za-z0-9]+/g, ' ')                // punctuation
          .replace(/\s+/g, ' ')
          .trim();
        // After stripping, anything less than 3 alphanumeric chars means the
        // title was just "<year> <make> <model>" with no trim info.
        const titleHasNoTrim = stripped.length < 3;
        l.incompleteFromList = !l.price || !l.mileage || titleHasNoTrim;
      }
      const incomplete = pageListings.filter((l) => l.incompleteFromList).length;
      pagesFetched++;
      onProgress(`Page ${p}: ${pageListings.length} listings (${incomplete} incomplete from list, will recover)`);

      if (!pageListings.length) {
        // No more results
        break;
      }

      for (const l of pageListings) {
        listings.push(l);
      }

      // Stop early if we got a short page (last page indicator)
      if (pageListings.length < 8) break;
    }
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  // Dedup by URL across pages
  const seen = new Set();
  const unique = [];
  for (const l of listings) {
    const key = l.url || JSON.stringify([l.title, l.price, l.mileage]);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(l);
  }

  return {
    listings: unique,
    pagesFetched,
    searchUrl: firstUrl,
  };
}

/**
 * Inside-page extraction: walk every link to /car-details/ and pull overview
 * fields from the card container around it.
 */
async function extractListingsFromPage(page) {
  return page.evaluate(() => {
    const out = [];
    const seen = new Set();
    const anchors = document.querySelectorAll('a[href*="/car-details/"]');

    for (const a of anchors) {
      const href = a.getAttribute('href');
      if (!href) continue;
      const url = href.startsWith('http') ? href : `https://www.autotrader.co.uk${href}`;

      // Strip query/hash for dedup key
      const idMatch = url.match(/\/car-details\/(\d+)/);
      const listingId = idMatch ? idMatch[1] : url;
      if (seen.has(listingId)) continue;
      seen.add(listingId);

      // Find the card container
      let card = a.closest('li') || a.closest('article') || a.closest('section') || a.closest('div');
      let walked = 0;
      while (card && card.innerText && card.innerText.length < 60 && walked < 4) {
        card = card.parentElement;
        walked++;
      }
      if (!card) continue;

      const text = (card.innerText || '').replace(/\s+/g, ' ').trim();
      if (text.length < 30) continue;

      // Title — usually the heading/strong text inside the link area
      let title = '';
      const heading = card.querySelector('h2, h3');
      if (heading) title = (heading.innerText || '').trim();
      if (!title) title = (a.innerText || '').trim().split('\n')[0];

      // Price
      const priceMatch = text.match(/£\s?([\d,]{3,})/);
      const price = priceMatch ? parseInt(priceMatch[1].replace(/,/g, ''), 10) : null;

      // Mileage
      const milesMatch = text.match(/([\d,]{3,})\s*miles?/i);
      const mileage = milesMatch ? parseInt(milesMatch[1].replace(/,/g, ''), 10) : null;

      // Year + reg plate, e.g. "2018 (68 reg)"
      const yearMatch = text.match(/\b(20\d{2})\s*\((\d{2}\s?(?:reg|plate))\)/i)
        || text.match(/\b(20\d{2})\b/);
      const year = yearMatch ? parseInt(yearMatch[1], 10) : null;

      // Cheap heuristics for fuel + transmission
      const lower = text.toLowerCase();
      const fuel = ['petrol', 'diesel', 'electric', 'hybrid', 'plug-in hybrid'].find((f) => lower.includes(f)) || null;
      const trans = ['manual', 'automatic'].find((t) => lower.includes(t)) || null;

      // Distance / location — AT cards typically show "Townname (N miles)"
      let location = null;
      let distance = null;
      // Format A: "Coventry (5 miles)"
      const locWithDist = text.match(/([A-Z][A-Za-z\-\s]{1,40}?)\s*\((\d+)\s*miles?\)/);
      if (locWithDist) {
        location = locWithDist[1].trim();
        distance = parseInt(locWithDist[2], 10);
      } else {
        // Format B: "5 miles away" with no town
        const distOnly = text.match(/(\d+)\s*miles?\s*away/i);
        if (distOnly) distance = parseInt(distOnly[1], 10);
      }

      out.push({
        listingId,
        url,
        title,
        price,
        mileage,
        year,
        fuel,
        trans,
        location,
        distance,
        rawTextSnippet: text.slice(0, 240),
      });
    }

    return out;
  });
}

/**
 * Open a single AT listing, screenshot it, and extract structured signals.
 * NO hardcoded feature regex — Claude reads `signals` later.
 *
 * @param {string} url
 * @param {object} options - { onProgress }
 * @returns {Promise<{ url, title, signals, screenshotPath, screenshotUrl }>}
 */
async function deepScrapeListing(url, { onProgress = () => {} } = {}) {
  onProgress(`Launching Playwright`);
  const { browser, context } = await launchWithContext({ headless: true });

  try {
    const page = await context.newPage();
    onProgress(`Loading ${url}`);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });

    // First dismiss attempt right after DOM ready — covers fast-loading banners.
    await dismissCookieBanner(page);
    // Wait for page JS to settle, then dismiss again — Sourcepoint and other
    // late-loading consent iframes appear here. Belt and braces.
    await page.waitForTimeout(2500);
    await dismissCookieBanner(page);

    // Trigger lazy gallery thumbnails by scrolling
    await page.evaluate(async () => {
      const dist = 800;
      for (let y = 0; y < document.body.scrollHeight; y += dist) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 200));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(500);
    // One last pass — scrolling can trigger anti-bot/promo overlays.
    await dismissCookieBanner(page);

    // Filename — derive from listing id if possible
    const idMatch = url.match(/\/car-details\/(\d+)/);
    const id = idMatch ? idMatch[1] : `listing-${Date.now()}`;
    const filename = `at-${id}-${Date.now()}.jpg`;
    const screenshotPath = path.join(SCREENSHOTS_DIR, filename);

    try {
      await page.screenshot({ path: screenshotPath, fullPage: true, type: 'jpeg', quality: 70 });
    } catch (e) {
      onProgress(`Screenshot failed: ${e.message}`);
    }

    onProgress(`Extracting signals`);
    const signals = await extractSignals(page);

    return {
      url,
      title: signals.title,
      signals,
      screenshotPath,
      screenshotUrl: `/screenshots-v2/${filename}`,
    };
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

/**
 * Visit the detail page for each incomplete card and recover missing
 * price/mileage/year/location. Many AT cards never fully hydrate on the
 * search page (lazy load races, ad slots, slow images) but the detail
 * page always has the actual data. This is way more reliable than just
 * waiting longer on the search page.
 *
 * Mutates `listings` in place (fills in missing fields) and returns counts.
 */
async function recoverIncompleteListings(
  listings,
  { concurrency = 3, onProgress = () => {} } = {}
) {
  const incomplete = listings.filter((l) => l.incompleteFromList && l.url);
  if (!incomplete.length) {
    return { attempted: 0, recovered: 0, stillMissing: 0 };
  }

  onProgress(`Visiting ${incomplete.length} detail page(s) at concurrency ${concurrency}`);

  const { browser, context } = await launchWithContext({ headless: true });
  let recovered = 0;

  try {
    for (let i = 0; i < incomplete.length; i += concurrency) {
      const batch = incomplete.slice(i, i + concurrency);
      const results = await Promise.all(
        batch.map((l) => fetchOverviewQuick(context, l.url).catch((e) => {
          onProgress(`   recover failed for ${l.url}: ${e.message}`);
          return null;
        }))
      );

      for (let j = 0; j < batch.length; j++) {
        const data = results[j];
        const target = batch[j];
        if (!data) continue;
        mergeEnrichment(target, data);

        if (target.price && target.mileage && target.title && target.title.length >= 15) {
          target.recoveredFromDetail = true;
          recovered++;
        }
      }

      onProgress(`Recovered ${recovered}/${incomplete.length} so far`);
    }
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  const stillMissing = incomplete.filter((l) => !l.price || !l.mileage).length;
  return { attempted: incomplete.length, recovered, stillMissing };
}

/**
 * Merge a single fetchOverviewQuick result into a list-page listing object.
 * Used by both the recovery pass (only fills gaps) and the enrichment pass
 * (also adds nice-to-have fields used in chart tooltips). Won't overwrite
 * a longer/better field with a shorter one.
 */
function mergeEnrichment(target, data) {
  if (!target.price && data.price) target.price = data.price;
  if (!target.mileage && data.mileage) target.mileage = data.mileage;
  if (!target.year && data.year) target.year = data.year;
  if (!target.location && data.location) target.location = data.location;

  // Title: prefer the recovered one when it's longer/more specific.
  if (data.title && (!target.title || data.title.length > target.title.length + 5)) {
    target.title = data.title;
    target.titleRecoveredFromDetail = true;
  }

  // Enrichment-only fields — never present from the list page extractor.
  if (data.fuel && !target.fuel) target.fuel = data.fuel;
  if (data.transmission && !target.transmission) target.transmission = data.transmission;
  if (data.bodyType && !target.bodyType) target.bodyType = data.bodyType;
  if (data.bhp && !target.bhp) target.bhp = data.bhp;
  if (data.engineSize && !target.engineSize) target.engineSize = data.engineSize;
  if (data.dealer && !target.dealer) target.dealer = data.dealer;
  if (data.dealRating && !target.dealRating) target.dealRating = data.dealRating;
  if (data.sellerLogoUrl && !target.sellerLogoUrl) target.sellerLogoUrl = data.sellerLogoUrl;

  target.detailVisited = true;
}

/**
 * Visit the detail page for every listing that wasn't already visited during
 * the recovery pass, and pull headline fields used in chart tooltips
 * (dealer name, fuel, gearbox, deal rating, body type, engine).
 *
 * Mutates `listings` in place. Skips listings that already have
 * `detailVisited: true` so we never double-fetch the same URL.
 */
async function enrichListings(listings, { concurrency = 3, onProgress = () => {} } = {}) {
  const toVisit = listings.filter((l) => l.url && !l.detailVisited);
  if (!toVisit.length) {
    return { attempted: 0, enriched: 0 };
  }

  onProgress(`Enriching ${toVisit.length} listings (concurrency ${concurrency})`);

  const { browser, context } = await launchWithContext({ headless: true });
  let enriched = 0;

  try {
    for (let i = 0; i < toVisit.length; i += concurrency) {
      const batch = toVisit.slice(i, i + concurrency);
      const results = await Promise.all(
        batch.map((l) => fetchOverviewQuick(context, l.url).catch(() => null))
      );
      for (let j = 0; j < batch.length; j++) {
        const data = results[j];
        if (!data) continue;
        mergeEnrichment(batch[j], data);
        enriched++;
      }
      onProgress(`Enriched ${enriched}/${toVisit.length} so far`);
    }
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  return { attempted: toVisit.length, enriched };
}

/**
 * Lightweight detail-page extraction used during the recovery pass.
 * No screenshot, no signals — just the spec basics. Returns null on failure.
 */
async function fetchOverviewQuick(context, url) {
  let page = null;
  try {
    page = await context.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await dismissCookieBanner(page);
    await page.waitForTimeout(900);

    return await page.evaluate(() => {
      // Title — pick the LONGEST meaningful candidate. AT's H1 is often just
      // "2025 Suzuki Vitara" (year/make/model, no trim) but document.title
      // and og:title usually have the full derivative.
      const candidates = [];
      const h1 = document.querySelector('h1');
      if (h1) candidates.push((h1.innerText || '').trim());
      const og = document.querySelector('meta[property="og:title"]');
      if (og) candidates.push((og.getAttribute('content') || '').trim());
      candidates.push((document.title || '').trim());

      const cleanTitle = (s) => {
        if (!s) return '';
        return s
          .replace(/\s*[|–-]\s*AutoTrader.*$/i, '')   // " | AutoTrader" suffix
          .replace(/\s*for\s*sale.*$/i, '')           // " for sale"
          .replace(/^Used\s+/i, '')                   // "Used " prefix
          .replace(/^New\s+/i, '')
          .trim();
      };

      let title = candidates
        .map(cleanTitle)
        .filter(Boolean)
        .reduce((a, b) => (b.length > a.length ? b : a), '');

      // Prefer JSON-LD if present — most accurate for numeric fields.
      const ld = document.querySelectorAll('script[type="application/ld+json"]');
      let priceLd = null;
      let mileageLd = null;
      let yearLd = null;
      let nameLd = null;
      let fuelLd = null;
      let transLd = null;
      let bodyLd = null;
      let bhpLd = null;
      let dealerLd = null;
      for (const node of ld) {
        try {
          const data = JSON.parse(node.textContent);
          const items = Array.isArray(data) ? data : [data];
          for (const item of items) {
            const t = item['@type'];
            const types = Array.isArray(t) ? t : [t];
            if (!types.some((x) => /Vehicle|Car|Product/i.test(x))) continue;
            if (item.offers?.price) priceLd = priceLd || parseInt(String(item.offers.price).replace(/[^\d]/g, ''), 10) || null;
            if (item.offers?.seller?.name && !dealerLd) dealerLd = String(item.offers.seller.name).trim();
            if (item.mileageFromOdometer?.value) mileageLd = mileageLd || parseInt(String(item.mileageFromOdometer.value).replace(/[^\d]/g, ''), 10) || null;
            if (item.vehicleModelDate || item.modelDate || item.productionDate) {
              const yr = item.vehicleModelDate || item.modelDate || item.productionDate;
              const m = String(yr).match(/(20\d{2})/);
              if (m && !yearLd) yearLd = parseInt(m[1], 10);
            }
            if (item.name && !nameLd) nameLd = String(item.name).trim();
            if (item.fuelType && !fuelLd) fuelLd = String(item.fuelType).trim();
            if (item.vehicleTransmission && !transLd) transLd = String(item.vehicleTransmission).trim();
            if (item.bodyType && !bodyLd) bodyLd = String(item.bodyType).trim();
            if (item.vehicleEngine?.enginePower?.value && !bhpLd) {
              const v = parseInt(String(item.vehicleEngine.enginePower.value).replace(/[^\d]/g, ''), 10);
              if (v) bhpLd = v;
            }
          }
        } catch { /* ignore */ }
      }

      if (nameLd && (!title || nameLd.length > title.length)) title = nameLd;

      // Fall back to text scrape for the rest
      const text = (document.body.innerText || '').replace(/\s+/g, ' ');
      const priceMatch = text.match(/£\s?([\d,]{3,})/);
      const milesMatch = text.match(/([\d,]{3,})\s*miles?/i);
      const yearMatch = text.match(/\b(20\d{2})\b/);
      let location = null;
      const locMatch = text.match(/([A-Z][A-Za-z\-\s]{2,30}?)\s*\((\d+)\s*miles?\)/);
      if (locMatch) location = locMatch[1].trim();

      // Fuel / transmission text fallback
      const fuelTxt = text.match(/\b(Petrol|Diesel|Electric|Plug-?in Hybrid|Hybrid|PHEV|MHEV)\b/i);
      const transTxt = text.match(/\b(Manual|Automatic|Auto|CVT|Semi-?Auto|DSG)\b/i);
      const bhpTxt = text.match(/(\d{2,4})\s*BHP/i) || text.match(/(\d{2,4})\s*ps\b/i);
      // Engine size MUST have an L/litre suffix to avoid matching "4.9 stars"
      // or other unrelated decimals on the page.
      const engineTxt = text.match(/\b([0-7]\.\d)\s*(?:L|litre|litres)\b/i);

      // AT deal rating ("Great Deal", "Good Deal", "Fair Deal", "High Price", "Overpriced")
      const ratingTxt = text.match(/\b(Great Deal|Good Deal|Fair Deal|High Price|Overpriced)\b/i);

      // Seller logo — AT's dealer card uses <img alt="Seller Logo" ...>
      let sellerLogoUrl = null;
      const logoEl = document.querySelector('img[alt="Seller Logo" i], img[alt*="seller logo" i], img[alt*="dealer logo" i]');
      if (logoEl) {
        const src = logoEl.currentSrc || logoEl.src || '';
        if (src && /^https?:/i.test(src)) sellerLogoUrl = src;
      }

      // Dealer name — try multiple strategies in order. AT's dealer-card
      // structure varies between dealer types (franchised, trade, private)
      // so robustness > one perfect rule.
      let dealer = dealerLd;
      let dealerSource = dealerLd ? 'json-ld' : null;

      // STRATEGY 1: anchor off the logo, look for a heading element nearby.
      // AT's dealer card typically has the dealer name as an h2/h3/h4 inside
      // the same card container as the logo.
      if (!dealer && logoEl) {
        let container = logoEl;
        for (let i = 0; i < 8 && !dealer; i++) {
          container = container.parentElement;
          if (!container) break;
          const headings = container.querySelectorAll('h1, h2, h3, h4, [class*="dealer-name" i], [class*="seller-name" i]');
          for (const h of headings) {
            const t = (h.innerText || '').trim();
            // Filter out unrelated headings (price, deal labels, etc.)
            if (
              t.length >= 4 && t.length <= 100 &&
              !/(?:£|price|deal|review|miles?|year|reserve|stock|warranty|service)/i.test(t)
            ) {
              dealer = t;
              dealerSource = 'heading-near-logo';
              break;
            }
          }
        }
      }

      // STRATEGY 2: text "from X" with greedy capture, split on newline/bullet
      if (!dealer && logoEl) {
        let container = logoEl.parentElement;
        for (let depth = 0; depth < 8 && !dealer && container; depth++) {
          const blockText = (container.innerText || '');
          const m = blockText.match(/\bfrom\s+([A-Z][^\n·•|]{2,100})/);
          if (m) {
            // Trim trailing review/star ratings, parens, etc.
            let name = m[1].split(/\s{2,}|\(/)[0].trim();
            name = name.replace(/\s+\d+(\.\d+)?\s*(stars?|reviews?).*$/i, '').trim();
            if (name.length >= 3 && name.length <= 100) {
              dealer = name;
              dealerSource = 'from-text-near-logo';
            }
          }
          container = container.parentElement;
        }
      }

      // STRATEGY 3: fall back to whole-body "from X" pattern, looser
      if (!dealer) {
        const m = text.match(/\bfrom\s+([A-Z][A-Za-z0-9 &'.\-]{3,80})/);
        if (m) {
          let name = m[1].split(/\s+\d/)[0].trim();
          name = name.replace(/\s+(in|at|near)\s.*$/i, '').trim();
          if (name.length >= 3) {
            dealer = name;
            dealerSource = 'body-from';
          }
        }
      }

      // STRATEGY 4: legacy "Sold by / Available from" patterns
      if (!dealer) {
        const m = text.match(/(?:Sold by|Available from)\s+([A-Z][\w\s&'.\-]{2,60}?)(?=\s*(?:\(|\d|in\b|·|•|,))/);
        if (m) {
          dealer = m[1].trim();
          dealerSource = 'sold-by';
        }
      }

      return {
        title: title ? title.slice(0, 200) : null,
        price: priceLd || (priceMatch ? parseInt(priceMatch[1].replace(/,/g, ''), 10) : null),
        mileage: mileageLd || (milesMatch ? parseInt(milesMatch[1].replace(/,/g, ''), 10) : null),
        year: yearLd || (yearMatch ? parseInt(yearMatch[1], 10) : null),
        location,
        fuel: fuelLd || (fuelTxt ? fuelTxt[1] : null),
        transmission: transLd || (transTxt ? transTxt[1] : null),
        bodyType: bodyLd,
        bhp: bhpLd || (bhpTxt ? parseInt(bhpTxt[1], 10) : null),
        engineSize: engineTxt ? parseFloat(engineTxt[1]) : null,
        dealer: dealer ? dealer.slice(0, 100) : null,
        dealerSource,
        dealRating: ratingTxt ? ratingTxt[1] : null,
        sellerLogoUrl,
      };
    });
  } finally {
    if (page) await page.close().catch(() => {});
  }
}

export {
  searchListPage,
  deepScrapeListing,
  recoverIncompleteListings,
  enrichListings,
  buildSearchUrl,
};
