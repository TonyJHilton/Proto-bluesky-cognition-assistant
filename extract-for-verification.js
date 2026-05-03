/**
 * Extract listings for verification (no AI).
 *
 * Picks one random Sherwoods vehicle (or a specific one via --stockId),
 * runs the scraper end-to-end (search → recover → enrich), and dumps the
 * extracted listings to a JSON file. A Claude agent then verifies each
 * listing by visiting the AT URL itself.
 *
 * Usage:
 *   node extract-for-verification.js                  # 1 random Sherwoods car
 *   node extract-for-verification.js --stockId=12345  # specific car
 *   node extract-for-verification.js --seed=42        # deterministic random
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as scraper from './competitor-service-v2/autotrader-pw.js';
import { launchWithContext } from './competitor-service-v2/browser-pool.js';
import { dismissCookieBanner } from './competitor-service-v2/cookie-dismisser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_BASE = 'http://localhost:3000';
const SOURCE_FILTER = 'sherwoods';

const args = parseArgs(process.argv.slice(2));
const STOCK_ID = args.stockId || null;
const SEED = args.seed ? Number(args.seed) : null;

async function main() {
  const vehicle = STOCK_ID
    ? await fetchByStockId(STOCK_ID)
    : await pickRandomVehicle();

  if (!vehicle) {
    console.error('No vehicle to extract for');
    process.exit(1);
  }

  log(`Picked vehicle #${vehicle.stock_id}: ${vehicle.manufacturer} ${vehicle.model} ${vehicle.derivative || ''}`);

  const dealership = await fetchDealershipFor(vehicle.dealership_id);
  const postcode = dealership?.postcode || 'CV3 2UB';

  const searchParams = {
    postcode,
    radius: 50,
    make: vehicle.manufacturer,
    model: vehicle.model,
    minYear: vehicle.year_of_manufacture ? vehicle.year_of_manufacture - 7 : undefined,
    maxYear: vehicle.year_of_manufacture ? vehicle.year_of_manufacture + 7 : undefined,
  };
  log(`Search params: ${JSON.stringify(searchParams)}`);

  log('Running scraper.searchListPage...');
  const { listings, pagesFetched, searchUrl } = await scraper.searchListPage(searchParams, {
    maxPages: 5,
    onProgress: (m) => log(`   ${m}`),
  });
  log(`Got ${listings.length} listings across ${pagesFetched} pages`);

  const incomplete = listings.filter((l) => l.incompleteFromList).length;
  if (incomplete) {
    log(`Recovering ${incomplete} incomplete listings...`);
    const r = await scraper.recoverIncompleteListings(listings, {
      concurrency: 3,
      onProgress: (m) => log(`   ${m}`),
    });
    log(`Recovered ${r.recovered}/${r.attempted}`);
  }

  log('Enriching the rest with detail-page headlines...');
  const e = await scraper.enrichListings(listings, {
    concurrency: 3,
    onProgress: (m) => log(`   ${m}`),
  });
  log(`Enriched ${e.enriched}/${e.attempted}`);

  // Capture each detail page's actual rendered content for the verification
  // agent. WebFetch can't see AT's JS-rendered content; this gives the agent
  // a real snapshot of what's on the page so it can audit our extracted
  // values without needing browser access itself.
  log(`Capturing page content for verification (Playwright)...`);
  await captureForVerification(listings, (m) => log(`   ${m}`));

  // Drop nothing — the agent will see and verify everything we have, including
  // POA/skeleton listings (they're a real category to investigate).
  const outDir = path.join(__dirname, 'verification-pending');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir);
  const outPath = path.join(outDir, `${vehicle.stock_id}.json`);

  const payload = {
    vehicle: {
      stock_id: vehicle.stock_id,
      manufacturer: vehicle.manufacturer,
      model: vehicle.model,
      derivative: vehicle.derivative,
      year_of_manufacture: vehicle.year_of_manufacture,
      price: vehicle.price,
      mileage: vehicle.mileage,
      dealership_id: vehicle.dealership_id,
      dealership_postcode: postcode,
    },
    searchParams,
    searchUrl,
    pagesFetched,
    extractedAt: new Date().toISOString(),
    listingCount: listings.length,
    listings,
  };

  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
  log(`\nDumped ${listings.length} extracted listings to ${outPath}`);
  log(`Search URL: ${searchUrl}`);
}

// ============================================
// Capture each listing's actual rendered page content for verification
// ============================================
async function captureForVerification(listings, onProgress = () => {}) {
  const { browser, context } = await launchWithContext({ headless: true });
  try {
    const concurrency = 3;
    for (let i = 0; i < listings.length; i += concurrency) {
      const batch = listings.slice(i, i + concurrency);
      await Promise.all(batch.map((l) => captureOne(context, l).catch((e) => {
        l.pageCapture = { error: e.message };
      })));
      onProgress(`Captured ${Math.min(i + concurrency, listings.length)}/${listings.length}`);
    }
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

async function captureOne(context, listing) {
  const page = await context.newPage();
  try {
    await page.goto(listing.url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await dismissCookieBanner(page);
    // Wait for H1 hydration so we don't capture an empty shell page
    await page.waitForSelector('h1', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await dismissCookieBanner(page);

    await page.evaluate(async () => {
      const dist = 1000;
      for (let y = 0; y < document.body.scrollHeight; y += dist) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 200));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(500);

    listing.pageCapture = await page.evaluate(() => {
      const h1 = document.querySelector('h1')?.innerText.trim() || null;
      const docTitle = document.title || '';
      const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim() || null;
      const ogDesc = document.querySelector('meta[property="og:description"]')?.getAttribute('content')?.trim() || null;

      const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4'))
        .map((h) => `${h.tagName}: ${(h.innerText || '').trim()}`)
        .filter((s) => s.split(': ')[1]?.length)
        .slice(0, 30);

      const ld = [];
      document.querySelectorAll('script[type="application/ld+json"]').forEach((node) => {
        try { ld.push(JSON.parse(node.textContent)); } catch { /* */ }
      });

      // Dealer card area — find the seller logo and capture context around it
      let dealerCardText = null;
      let dealerCardHtml = null;
      const logoEl = document.querySelector('img[alt="Seller Logo" i], img[alt*="seller logo" i], img[alt*="dealer logo" i]');
      if (logoEl) {
        let container = logoEl;
        for (let i = 0; i < 6; i++) {
          container = container.parentElement;
          if (!container) break;
          if ((container.innerText || '').length > 50) {
            dealerCardText = (container.innerText || '').trim().slice(0, 1500);
            dealerCardHtml = container.outerHTML.slice(0, 3000);
            break;
          }
        }
      }

      // Look for price-indicator badges (deal rating)
      const dealRatingCandidates = [];
      document.querySelectorAll('[class*="price-indicator" i], [class*="rating" i], [class*="deal-badge" i]').forEach((el) => {
        const t = (el.innerText || '').trim();
        if (t && t.length < 80) dealRatingCandidates.push(t);
      });

      // Visible body text
      const clone = document.body.cloneNode(true);
      for (const el of clone.querySelectorAll('script, style, noscript, iframe, svg, header, footer, nav')) el.remove();
      const bodyText = (clone.innerText || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 8000);

      return {
        h1, docTitle, ogTitle, ogDescription: ogDesc, headings,
        jsonLd: ld, dealerCardText, dealerCardHtml,
        dealRatingCandidates: [...new Set(dealRatingCandidates)].slice(0, 10),
        hasSellerLogo: !!logoEl,
        bodyTextExcerpt: bodyText,
      };
    });
  } finally {
    await page.close().catch(() => {});
  }
}

// ============================================
// Helpers
// ============================================
async function pickRandomVehicle() {
  const url = `${SERVER_BASE}/api/vehicles/search?lifecycleState=Active&apiKeySource=${SOURCE_FILTER}&limit=300`;
  const res = await fetch(url);
  const data = await res.json();
  const all = data.data || [];
  if (!all.length) return null;
  const rng = SEED ? mulberry32(SEED) : Math.random;
  const idx = Math.floor(rng() * all.length);
  return all[idx];
}

async function fetchByStockId(id) {
  const res = await fetch(`${SERVER_BASE}/api/vehicles/${id}`);
  const data = await res.json();
  return data.success && data.data ? data.data : null;
}

async function fetchDealershipFor(dealershipId) {
  const res = await fetch(`${SERVER_BASE}/api/dealerships`);
  const data = await res.json();
  return (data.data || []).find((d) => d.id === dealershipId) || null;
}

function mulberry32(seed) {
  let a = seed;
  return function () {
    let t = (a += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseArgs(argv) {
  const out = {};
  for (const a of argv) {
    const m = a.match(/^--([^=]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

function log(msg) { console.log(`[${new Date().toLocaleTimeString()}] ${msg}`); }

main().catch((e) => {
  console.error('FATAL:', e);
  process.exit(1);
});
