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

// Some Cognition model names don't match AT's canonical slugs. Map them at
// the AT boundary only — Cognition data stays untouched.
const MODEL_SLUG_OVERRIDES = {
  Suzuki: {
    SCROSS: 'S-Cross',          // Cognition stores "SCROSS", AT uses "S-Cross"
  },
  // Add others as discovered — keep the override map minimal and explicit.
};

function normaliseModelForAt(make, model) {
  if (!make || !model) return model;
  const makeOverrides = MODEL_SLUG_OVERRIDES[make];
  if (!makeOverrides) return model;
  return makeOverrides[model] || makeOverrides[model.toUpperCase()] || model;
}

// Lifted from competitor-service/autotrader.js:47-96 — pure URL builder.
function buildSearchUrl(params, page = 1) {
  const baseUrl = 'https://www.autotrader.co.uk/car-search';
  const q = new URLSearchParams();

  if (params.postcode) q.set('postcode', params.postcode);
  if (params.radius) q.set('radius', params.radius);
  if (params.make) q.set('make', params.make.toUpperCase());
  if (params.model) {
    // Apply any AT-specific slug override before uppercasing
    const atModel = normaliseModelForAt(params.make, params.model);
    q.set('model', atModel.toUpperCase());
  }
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

  // Dedup by listingId across pages — using URL as the key didn't work
  // because the same listing on a later page carries a different
  // `journey=PROMOTED_LISTING_JOURNEY` query param. listingId is the
  // canonical identifier extracted from the /car-details/<N> path.
  const seen = new Set();
  const unique = [];
  for (const l of listings) {
    const key = l.listingId || l.url || JSON.stringify([l.title, l.price, l.mileage]);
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
      // Filter AT's "you may also like" cross-make recommendations — they're
      // a different make/model than the search target and pollute every
      // result set by ~9%.
      if (href.includes('journey=YOU_MAY_ALSO_LIKE_JOURNEY')) continue;
      const url = href.startsWith('http') ? href : `https://www.autotrader.co.uk${href}`;

      // Strip query/hash for dedup key
      const idMatch = url.match(/\/car-details\/(\d+)/);
      const listingId = idMatch ? idMatch[1] : url;
      if (seen.has(listingId)) continue;
      seen.add(listingId);

      // Find the card container — preferring li > article > section > div.
      let card = a.closest('li') || a.closest('article') || a.closest('section') || a.closest('div');
      let walked = 0;
      while (card && card.innerText && card.innerText.length < 60 && walked < 4) {
        card = card.parentElement;
        walked++;
      }
      if (!card) continue;

      // GUARD: if the chosen container holds MORE than one car-details
      // anchor, it's a wrapper around multiple listings — and our regexes
      // would pick up text/distance from a neighbour ("distance contamination"
      // bug from the verification audit). Walk back down to the most specific
      // ancestor of `a` that contains only this anchor.
      if (card.querySelectorAll('a[href*="/car-details/"]').length > 1) {
        let narrower = a.parentElement;
        while (narrower && narrower !== card) {
          if (narrower.querySelectorAll('a[href*="/car-details/"]').length === 1
              && (narrower.innerText || '').length >= 30) {
            card = narrower;
            break;
          }
          narrower = narrower.parentElement;
        }
      }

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

      // Fuel and transmission are NOT extracted from list cards — the naive
      // substring scan was matching "Electric Windows" / "Manual gearbox"
      // descriptions and producing 60-90% wrong values per the verification
      // audit. Every listing is detail-visited (recovery + enrichment) so
      // these fields are filled from the AT Overview block downstream.
      const fuel = null;

      // Location only — AT search cards often show "Townname (N miles)"
      // but for national-delivery dealers (cinch shows 5, CarSupermarket 6,
      // Carsa 23 etc.) those numbers are template placeholders, not real
      // distances. Cycle 2 audit found these consistently leaking. We now
      // extract location from the card but leave distance to the detail-page
      // dealer card (which carries the real "X miles away" line).
      let location = null;
      const locWithDist = text.match(/([A-Z][A-Za-z\-\s]{1,40}?)\s*\((\d+)\s*miles?\)/);
      if (locWithDist) {
        location = locWithDist[1].trim();
      }
      // Distance: always null at list-page extraction time; populated only
      // by detail-page recovery/enrichment from a verified line in dealerCardText.
      const distance = null;

      out.push({
        listingId,
        url,
        title,
        price,
        mileage,
        year,
        fuel,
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
  if (!target.distance && data.distance) target.distance = data.distance;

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
    // Wait for the H1 to actually render — without this, on busy AT searches
    // the first ~5 listings on each page can return before hydration and
    // produce title="Auto Trader UK..." with everything else null.
    await page.waitForSelector('h1', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(900);

    return await page.evaluate(() => {
      // Title — AT's H1 is often just "2023 White Peugeot Partner"
      // (year/colour/make/model, NO derivative). The actual full trim
      // ("1.5 BLUEHDI 100 BHP LONG PROFESSIONAL PREMIUM") sits in a sibling
      // element directly under the H1. So: take H1, then look for the
      // immediately-following <p>/<span>/<h2> with derivative-like content
      // and concatenate.
      const h1El = document.querySelector('h1');
      const h1Text = (h1El?.innerText || '').trim();

      const cleanTitle = (s) => {
        if (!s) return '';
        return s
          .replace(/\s*[|–-]\s*AutoTrader.*$/i, '')   // " | AutoTrader" suffix
          .replace(/\s*for\s*sale.*$/i, '')           // " for sale"
          .replace(/^Used\s+/i, '')                   // "Used " prefix
          .replace(/^New\s+/i, '')
          .trim();
      };

      // Look for a derivative line near the H1.
      // Strategy A: walk H1's next siblings (and its parent's next children)
      // looking for short text that has trim hallmarks (engine size, slashes,
      // BHP, etc.) but is NOT a sentence (no full stops) and NOT just price.
      const looksLikeDerivative = (s) => {
        if (!s || s.length < 4 || s.length > 160) return false;
        if (/^£/.test(s)) return false;            // price, skip
        // Allow trim names ending in "!" (Citroen "YOU!", "C-Series") — only
        // skip if there's an actual sentence (full stop followed by space).
        if (/\.\s/.test(s)) return false;
        // Has trim-y signals: engine size, BHP, doors, "Euro", trim words, etc.
        return /\b(\d\.\d|BHP|ps|kW|kWh|\d+dr|Euro \d|Auto|Manual|HDi|TDi|TDCi|TSI|TFSI|MHEV|PHEV|Hybrid|GTI|GT|Sport|Edition|Premium|Luxury|S Line|M Sport|Titanium|Zetec|ST-Line|N-Line|Allure|Active|YOU|MAX|Shine|Flair|Sense|AMG|xDrive|sDrive|4MATIC|Quattro|EAT\d|DCT|DSG|Steptronic)\b/i.test(s);
      };

      let derivativeLine = '';
      if (h1El) {
        // Walk forward from the H1 through siblings of itself and parent
        const candidates = [];
        let n = h1El.nextElementSibling;
        for (let i = 0; i < 4 && n; i++, n = n.nextElementSibling) {
          candidates.push((n.innerText || '').trim().split('\n')[0]);
        }
        // Also look at children of the H1's parent that follow it
        if (h1El.parentElement) {
          const kids = Array.from(h1El.parentElement.children);
          const idx = kids.indexOf(h1El);
          for (let i = idx + 1; i < Math.min(idx + 5, kids.length); i++) {
            candidates.push((kids[i].innerText || '').trim().split('\n')[0]);
          }
        }
        for (const c of candidates) {
          if (looksLikeDerivative(c)) {
            derivativeLine = c.trim();
            break;
          }
        }
      }

      // Build the candidates list: prefer (H1 + derivative line), then fall
      // back to whichever of og:title / docTitle is longest.
      const candidates = [];
      if (h1Text) {
        candidates.push(derivativeLine ? `${h1Text} ${derivativeLine}`.replace(/\s+/g, ' ') : h1Text);
      }
      const og = document.querySelector('meta[property="og:title"]');
      if (og) candidates.push((og.getAttribute('content') || '').trim());
      candidates.push((document.title || '').trim());

      let title = candidates
        .map(cleanTitle)
        .filter(Boolean)
        .reduce((a, b) => (b.length > a.length ? b : a), '');

      // If the resulting title is JUST "<year> <colour> <make> <model>"
      // (the docTitle pattern when H1 wasn't found / sibling derivative
      // wasn't found), try to recover a derivative from the broader page
      // body. AT renders the trim immediately after the H1 in body text.
      // Cycle 2 found this on Ford Transit #35 and Suzuki e Vitara test #2.
      const isJustYearMakeModel = title && /^(\d{4}\s+)?[A-Z][a-z]+\s+[A-Z][\w-]+(\s+[\w-]+)?$/.test(title);
      if (isJustYearMakeModel && h1Text) {
        // Look for a body-text line that contains the H1 and what follows it
        const bodyText = document.body?.innerText || '';
        const escH1 = h1Text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`${escH1}\\s*\\n([^\\n]{4,160})`, 'i');
        const m = bodyText.match(re);
        if (m) {
          const next = m[1].trim();
          // Only use it if it looks like a derivative (has trim signals)
          if (/\b(\d\.\d|BHP|ps|kW|kWh|\d+dr|Euro \d|Auto|Manual|HDi|TDi|TDCi|TSI|TFSI|MHEV|PHEV|Hybrid|BlueHDi)\b/i.test(next)) {
            title = `${h1Text} ${next}`.replace(/\s+/g, ' ');
          }
        }
      }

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
      // Mileage: REQUIRE the "Mileage" label or JSON-LD value. The previous
      // greedy fallback `/(\d+)\s*miles?/i` matched EV "Range 325 miles"
      // values on nearly-new cars without a Mileage row. Better to return
      // null than to return the wrong number — the Range/Battery numbers are
      // never odometer readings.
      const mileageLabel = text.match(/Mileage\s*([\d,]+)\s*miles?/i);
      const milesMatch = mileageLabel;
      const yearMatch = text.match(/\b(20\d{2})\b/);

      // Location is calculated below from dealerCardText (preferred) or
      // docTitle "in X" (fallback). The body-text "(N miles)" pattern was
      // unreliable.
      let location = null;

      // Fuel / transmission — anchor on the AT Overview block's labels
      // (e.g. "Fuel typePetrol Hybrid", "GearboxManual"). The naive
      // substring approach matched "Electric Windows" / "Manual gearbox"
      // in feature descriptions, producing 60-90% wrong values per the
      // verification audit.
      const fuelLabel = text.match(/Fuel\s*type\s*([A-Za-z\- ]+?)(?=\s+(?:Mileage|Engine|Body|Transmission|Gearbox|Owners?|Doors|Seats|Service|MOT|Manufactured|Registration|Reg|Year|Insurance|Tax|Emissions|CO2|Range|Battery|$))/i);
      const transLabel = text.match(/(?:Gearbox|Transmission)\s*([A-Za-z\- ]+?)(?=\s+(?:Mileage|Engine|Body|Fuel|Owners?|Doors|Seats|Service|MOT|Manufactured|Registration|Reg|Year|Insurance|Tax|Emissions|CO2|Range|Battery|$))/i);
      // Conservative final fallback: only match if the value appears as a
      // standalone word with no feature-description qualifier. The negative
      // lookahead has been expanded after Cycle 2 found Suzuki Jimny listings
      // mis-classed as "Electric" because of "electric heated mirrors" /
      // "electric folding wing mirrors" (the previous lookahead missed
      // "heated" and "folding" being preceded by another word).
      // Strategy: require that the matched fuel word is followed by EITHER
      // end-of-line/punctuation OR a clear non-feature word (year, transmission, etc.)
      const fuelTxt = fuelLabel || text.match(
        /(?<![A-Za-z])(Petrol Hybrid|Plug-?in Hybrid|Diesel Hybrid|Petrol|Diesel|Electric|Hybrid|PHEV|MHEV)(?=\s*(?:[.,;:]|$|\n|Mileage|Engine|Transmission|Gearbox|Year|Reg(?:istration)?|\d{4}|£|miles?|owner))/i
      );

      const transTxt = transLabel || text.match(/(?<![A-Za-z])(Manual|Automatic|Auto|CVT|Semi-?Auto|DSG)(?!\s+(?:gearbox|emergency|braking|stop))/i);

      // Normalise transmission: AT sometimes shows "Auto" — promote to
      // "Automatic" for downstream consistency. Cycle 2 audit found this on
      // Suzuki Jimny #12. (MUST be declared AFTER transTxt — earlier order
      // caused a Temporal Dead Zone error inside page.evaluate that nuked
      // the entire detail extraction in cycle 3.)
      let transmissionValue = transLd || (transTxt ? transTxt[1] : null);
      if (transmissionValue && /^auto$/i.test(transmissionValue)) {
        transmissionValue = 'Automatic';
      }
      // bhp — multiple patterns: "150 BHP", "150ps", "150 PS", "150 HP",
      // "150 horsepower". AT often only puts power in the description, not
      // the structured Overview block. Cycle 2 audits found ~13% coverage
      // overall; broader regex should lift this.
      const bhpTxt = text.match(/\b(\d{2,4})\s*BHP\b/i)
        || text.match(/\b(\d{2,4})\s*ps\b/i)
        || text.match(/\b(\d{2,4})\s*HP\b/i)
        || text.match(/\b(\d{2,4})\s*horsepower\b/i)
        || text.match(/producing\s+(\d{2,4})\s*(?:ps|bhp|hp)/i)
        || text.match(/\b(\d{2,4})\s*kW\b/);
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

      // Dealer name — multi-strategy ladder, audit-validated order.
      // We capture dealerCardText first (used by both dealer + location).
      let dealerCardText = null;
      if (logoEl) {
        let container = logoEl;
        for (let i = 0; i < 6; i++) {
          container = container.parentElement;
          if (!container) break;
          const t = (container.innerText || '').trim();
          if (t.length > 50) {
            dealerCardText = t;
            break;
          }
        }
      }

      // PRIVATE SELLER detection — runs FIRST. Multiple signals:
      // - Literal "Private seller" text
      // - "Seller's number has been protected" (alternate page wording)
      // - dealerCardText is null/short AND no Seller Logo (structural sign)
      // Cycle 2 found this on multiple cars (Isuzu D-Max, Ford Transit,
      // BMW X1, Mercedes A, Fiat 500, Vauxhall Astra) — all extracted town
      // names as the dealer when only a fragment of the signal was present.
      let dealer = null;
      let dealerSource = null;
      const isPrivateSeller =
        /\bPrivate\s+seller\b/i.test(text) ||
        /Seller'?s?\s+number\s+has\s+been\s+protected/i.test(text);
      if (isPrivateSeller) {
        dealer = 'Private seller';
        dealerSource = 'private-seller';
      }
      // STRATEGY 0: JSON-LD seller name (always trustworthy, but skip if
      // we already detected this is a private listing).
      if (!dealer && dealerLd) {
        dealer = dealerLd;
        dealerSource = 'json-ld';
      }

      // STRATEGY 1: dealerCardText "From <Name>" — the canonical AT pattern.
      // The dealer name is on its own line, prefixed with "From ". This is
      // what the verification audit recommended.
      if (!dealer && dealerCardText) {
        const m = dealerCardText.match(/^\s*From\s+(.+?)\s*$/m);
        if (m) {
          const name = m[1].trim();
          if (name.length >= 3 && name.length <= 100) {
            dealer = name;
            dealerSource = 'card-from-line';
          }
        }
      }

      // STRATEGY 2: anchor off the logo, find a heading near it — but NEVER
      // accept a heading that looks like the vehicle headline (year + make).
      // The previous strategy walked up to 8 parents and found the page H1.
      // Now: only walk up to 4 parents AND reject headings starting with a
      // 4-digit year or matching common vehicle-title patterns.
      if (!dealer && logoEl) {
        let container = logoEl;
        for (let i = 0; i < 4 && !dealer; i++) {
          container = container.parentElement;
          if (!container) break;
          const headings = container.querySelectorAll('h2, h3, h4, [class*="dealer-name" i], [class*="seller-name" i]');
          for (const h of headings) {
            const t = (h.innerText || '').trim();
            if (
              t.length >= 4 && t.length <= 100 &&
              !/^\s*\d{4}\b/.test(t) &&  // skip "2023 Peugeot Partner" style
              !/(?:£|price|deal|review|miles?|year|reserve|stock|warranty|service|specification|overview)/i.test(t)
            ) {
              dealer = t;
              dealerSource = 'heading-near-logo';
              break;
            }
          }
        }
      }

      // STRATEGY 3: looser text "from X" inside the logo's parent containers
      if (!dealer && logoEl) {
        let container = logoEl.parentElement;
        for (let depth = 0; depth < 6 && !dealer && container; depth++) {
          const blockText = (container.innerText || '');
          const m = blockText.match(/\bfrom\s+([A-Z][^\n·•|]{2,100})/);
          if (m) {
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

      // STRATEGY 4: whole-body "from X" pattern, looser still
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

      // STRATEGY 5: legacy "Sold by / Available from" patterns
      if (!dealer) {
        const m = text.match(/(?:Sold by|Available from)\s+([A-Z][\w\s&'.\-]{2,60}?)(?=\s*(?:\(|\d|in\b|·|•|,))/);
        if (m) {
          dealer = m[1].trim();
          dealerSource = 'sold-by';
        }
      }

      // STRATEGY 6: body-text "From X" pattern WITHOUT logo anchor.
      // Cycle 2 final fix: terminator now also matches run-together text
      // like "CroxdaleVan CentreDurham15 miles away" (no whitespace
      // before the town/distance) by recognising the camelCase boundary
      // `[A-Z][a-z]+\d` (e.g. "Durham15"). Two test cars surfaced this:
      // Citroen e-Berlingo #8 ("Croxdale Van Centre") and Citroen e-C4 X
      // #2 ("cinch Superstore Derby").
      if (!dealer) {
        const m = text.match(/\bFrom\s+([A-Z][A-Za-z0-9 &'.\-]{2,80}?)(?=[A-Z][a-z]+\d|\s+(?:\d{1,3}\s*miles?\s*away|More seller information|No recent reviews|Reviews|in\b|\(|·|•|,))/);
        if (m) {
          dealer = m[1].trim();
          dealerSource = 'body-from-no-logo';
        }
      }

      // Location — prefer the dealer card's town line. AT's standard format
      // for the dealer card is:
      //   From <Dealer Name>
      //   <Town>
      //   <N miles away>
      //   <rating>
      // Falls back to docTitle "in <Town>" if no card text.
      if (dealerCardText) {
        const lines = dealerCardText.split('\n').map((s) => s.trim()).filter(Boolean);
        // Skip line 0 ("From <Dealer>"), look at lines 1-3 for a Town.
        // Town heuristic: capitalised words separated by space/hyphen, plus
        // allow "Co.Durham" / "Co. Durham" county-prefix style (multiple
        // cycle 2/3 audits found Co.Durham being rejected).
        for (const line of lines.slice(1, 4)) {
          const isPlainTown = /^[A-Z][a-z]+(?:[\s\-][A-Z][a-z]+)?(?:[\s\-][A-Z][a-z]+)?$/.test(line);
          const isCountyPrefixed = /^Co\.?\s*[A-Z][a-z]+(?:[\s\-][A-Z][a-z]+)?$/i.test(line);
          if ((isPlainTown || isCountyPrefixed) && line.length <= 30) {
            location = line;
            break;
          }
        }
      }
      if (!location) {
        // Fallback: docTitle pattern "... in <TOWN>, <COUNTY>" or "... in <Town>"
        const dt = (document.title || '').replace(/\s*[|–-]\s*AutoTrader.*$/i, '');
        const m = dt.match(/\bin\s+([A-Z][A-Z\s\-]{2,40}?)(?:,|$)/);
        if (m) location = m[1].trim().replace(/\s+/g, ' ');
      }

      // Distance — prefer dealerCardText (line-anchored), fall back to
      // body text "X miles away" pattern when card is missing.
      let distance = null;
      if (dealerCardText) {
        const lines = dealerCardText.split('\n').map((s) => s.trim()).filter(Boolean);
        for (const line of lines) {
          const m = line.match(/^(\d{1,4})\s*miles?\s*away$/i);
          if (m) {
            distance = parseInt(m[1], 10);
            break;
          }
        }
        if (distance == null) {
          const m = dealerCardText.match(/(\d{1,4})\s*miles?\s*away/i);
          if (m) distance = parseInt(m[1], 10);
        }
      }
      // Body fallback for listings where the dealer card never rendered
      // (private sellers, stripped-layout pages — Cycle 2 audits found
      // ~5-10% of listings affected).
      if (distance == null) {
        const m = text.match(/(\d{1,4})\s*miles?\s*away/i);
        if (m) distance = parseInt(m[1], 10);
      }

      // dealRating — narrow the search window to where AT actually renders
      // the badge, NOT cinch's marketing copy elsewhere in the body.
      // Cycle 1 audit found 3 cinch listings false-matching "Great Deal"
      // because their description literally says "at a great value price".
      //
      // Strategy: AT's deal-rating badge is always near the £price and the
      // "above/below market average" phrase. We search a narrow window
      // ending BEFORE the "Description" heading (cinch's marketing block).
      let dealRating = null;
      // Truncate the body text to before the Description / About this car
      // headings — those are dealer-controlled marketing copy and contain
      // false positives (e.g. cinch's "great value price").
      const descIdx = text.search(/\b(Description|About this (?:car|vehicle)|Why buy)\b/i);
      const ratingHaystack = descIdx > 100 ? text.slice(0, descIdx) : text;

      // BADGE PHRASES FIRST — AT shows both the £ delta ("£707 below market
      // average") AND the badge ("Great price") on the SAME page; the badge
      // is the canonical rating. Cycle 1 audit found that searching for the
      // £-delta phrase first caused a regression where we captured "below
      // market average" instead of the badge "Good price".
      const badgePhrases = [
        'Great Deal', 'Good Deal', 'Fair Deal', 'High Price', 'Overpriced',
        'Lower price', 'Higher price', 'Great price', 'Good price', 'Fair price',
      ];
      for (const phrase of badgePhrases) {
        const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`\\b${escaped}\\b`, 'i').test(ratingHaystack)) {
          dealRating = phrase;
          break;
        }
      }

      // FALLBACK: if no canonical badge text was found, the page might
      // only show the £-delta phrase. Use it as a coarser signal.
      if (!dealRating) {
        const marketAvg = ratingHaystack.match(/(£[\d,]+ )?(above|below) market average/i);
        if (marketAvg) dealRating = `${marketAvg[2]} market average`.toLowerCase();
      }

      return {
        title: title ? title.slice(0, 200) : null,
        price: priceLd || (priceMatch ? parseInt(priceMatch[1].replace(/,/g, ''), 10) : null),
        mileage: mileageLd || (milesMatch ? parseInt(milesMatch[1].replace(/,/g, ''), 10) : null),
        year: yearLd || (yearMatch ? parseInt(yearMatch[1], 10) : null),
        location,
        distance,
        fuel: fuelLd || (fuelTxt ? fuelTxt[1] : null),
        transmission: transmissionValue,
        bodyType: bodyLd,
        bhp: bhpLd || (bhpTxt ? parseInt(bhpTxt[1], 10) : null),
        // engineSize as STRING with one decimal place. JSON Number can't
        // preserve "1.0" (serialises as 1), and downstream displays want
        // "1.0L" not "1L". Cycle 3 audits flagged this on 73 Ford Fiesta
        // 1.0L EcoBoost listings.
        engineSize: engineTxt ? parseFloat(engineTxt[1]).toFixed(1) : null,
        // Defensive: filter out the literal string "undefined" (Cycle 2
        // audit found one Toyota Corolla listing where this leaked
        // through). Anything that's not a real string-with-content → null.
        // Also strip a trailing duplicate of `location` from the dealer
        // string — Cycle 3 audits found "...Ltd Bolton" / "...ltd Chester
        // Le Street" / "...Congleton" when the body-from-no-logo strategy
        // captured the town along with the dealer name.
        dealer: dealer && typeof dealer === 'string' && dealer !== 'undefined' && dealer.length >= 2
          ? (() => {
              let d = dealer.slice(0, 100);
              if (location && typeof location === 'string' && location.length >= 3) {
                const escLoc = location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                d = d.replace(new RegExp(`\\s+${escLoc}\\s*$`, 'i'), '').trim();
              }
              return d;
            })()
          : null,
        dealerSource,
        // Empty string → null for consistency
        dealRating: dealRating && dealRating.trim() ? dealRating : null,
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
