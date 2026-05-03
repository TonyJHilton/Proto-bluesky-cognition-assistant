# v2 Extraction Verification — Master Summary

**Date**: 2026-05-03
**Methodology**: Six random Sherwoods vehicles. For each, ran our scraper end-to-end (search → recover → enrich), captured each AT detail page's actual rendered content with Playwright (since `WebFetch` can't see JS-rendered AT pages), then spawned one Claude Code Agent per car to compare what we extracted against what the page actually shows.

| Vehicle | Listings | Audited | Per-car report |
|---|---:|---:|---|
| #253404 Peugeot Partner | 7 | 7 (all) | [253404-report.md](verification-pending/253404-report.md) |
| #253372 Citroen Dispatch | 5 | 5 (all) | [253372-report.md](verification-pending/253372-report.md) |
| #253204 Peugeot E-3008 | 18 | 18 (all) | [253204-report.md](verification-pending/253204-report.md) |
| #253460 Toyota Corolla | 119 | 30 (head/middle/tail sample, full scan for leakage) | [253460-report.md](verification-pending/253460-report.md) |
| #254100 Ford Transit Custom | 112 | 30 (sampled) | [254100-report.md](verification-pending/254100-report.md) |
| #252512 Nissan Juke | 128 | 30 (sampled) | [252512-report.md](verification-pending/252512-report.md) |
| **Total** | **389** | **120 deep + 389 leakage scan** | |

---

## What's working (consistently 100%)

- **price** — every listing across every car, correct
- **year** — every listing
- **mileage** — every listing except a tiny edge case (see below)
- **transmission** — every listing where applicable
- **engineSize** — every listing where applicable
- **sellerLogoUrl** — present/absent flag is reliable

These are foundational and we don't need to touch them.

---

## What's broken (severity-ordered)

### 1. Title — wrong on 100% of listings (foundational)
The extractor produces `"<year> <colour> <make> <model>"` (e.g. `"2023 White Peugeot Partner"`) — **the derivative/trim is missing on every single listing across all 6 cars**. The actual full title (`"Peugeot Partner 1.5 BLUEHDI 100 BHP LONG PROFESSIONAL PREMIUM"`) sits in the line directly underneath the H1 in `pageCapture.bodyTextExcerpt`, and is also visible in `docTitle` and `ogTitle`.

**Why we missed it**: the new title-recovery code prefers H1 / `docTitle` / `ogTitle` and picks the longest, but our cleaning step strips `"Used "` and `" for sale | AutoTrader"` etc. and what remains is still just `"<year> <colour> <make> <model>"` — the derivative is on a separate line in the page, not in the H1 or document title at all.

**Fix idea**: read the line directly under the H1 (`headings[0].nextElementSibling`-style — likely a `<p>` with the trim — visible in `bodyTextExcerpt` between the H1 text and the price). Concatenate.

### 2. Dealer — wrong on 100% of listings (foundational)
The dealer field is being populated with the **H1 text** (e.g. `"2023 Peugeot Partner"`) instead of the actual seller name. The real name is sitting in `pageCapture.dealerCardText` line 1 immediately after the literal `"From "` — e.g. `"From Vanstar Wakefield"` → `"Vanstar Wakefield"`.

Our 4-strategy ladder (json-ld, heading-near-logo, from-text-near-logo, body-from, sold-by) is somehow falling all the way through to grabbing the H1 — this needs investigating, but the simplest fix is to anchor explicitly on `dealerCardText` first:

```js
const m = dealerCardText?.match(/^From\s+(.+?)(?:\n|$)/);
if (m) dealer = m[1].trim();
```

### 3. Fuel mislabelled "Electric" — 60-90% wrong on non-EV vehicles
- Peugeot Partner (diesel van): 6/7 wrong → "Electric"
- Citroen Dispatch (diesel van): 5/5 wrong → "Electric"
- Toyota Corolla (petrol/hybrid): 26/30 wrong → "Electric"
- Ford Transit Custom (diesel): 70/102 wrong → "Electric"
- Nissan Juke (petrol/hybrid): 29/30 wrong → "Electric"

The extractor probably matches `"Electric Windows"` / `"Electric Mirrors"` / `"Electric folding mirrors"` in the description body. Should anchor on the Overview block label `"Fuel type"` followed by the actual fuel value:
```js
const m = bodyText.match(/Fuel\s*type\s*([A-Za-z\- ]+?)(?:\n|$)/i);
```

### 4. dealRating — never extracted across 120 listings (selector dead)
Our `dealRatingCandidates` array is empty on every single listing, meaning the CSS selectors we use to spot the price-indicator badge aren't matching anything on AT's current DOM. Real badges (e.g. `"Great Deal"`, `"Below market average"`, `"Lower price"`) ARE present in `bodyTextExcerpt` and in `dealerCardText`. Two paths:
- **Body text scan**: `/(Great|Good|Fair|Lower|Higher) (Deal|Price)/i` and `/(above|below) market average/i`
- **DOM**: re-inspect AT and find the actual class names — they may have changed

There was also one false-positive case where the scraper invented `"great deal"` for 3 Cinch listings — likely matching marketing boilerplate text. Be defensive when adding the body-text scan.

### 5. Cross-make "you may also like" leakage — 8-9% of all listings
Big-result searches contain Toyota C-HRs in a Toyota Corolla search, Renault Trafics in a Ford Transit search, Renault Capturs in a Nissan Juke search, etc. — all carrying `journey=YOU_MAY_ALSO_LIKE_JOURNEY` in their URL.

| Search | Total | YMAL leakage |
|---|---:|---:|
| Toyota Corolla | 119 | 10 (8.4%) |
| Ford Transit Custom | 112 | 10 (8.9%) |
| Nissan Juke | 128 | 10 (7.8%) |
| Peugeot E-3008 | 18 | 4 (22.2%) |
| Citroen Dispatch | 5 | 2 (40%) |
| Peugeot Partner | 7 | 2 (29%) |

**Fix**: at the link-collection stage in `extractListingsFromPage`, skip any anchor whose href contains `journey=YOU_MAY_ALSO_LIKE_JOURNEY`. One-liner.

### 6. Duplicate listings — same `listingId` repeated across pages
PROMOTED/FEATURED listings appear once on page 1 and again on page 2/3/5 with `journey=PROMOTED_LISTING_JOURNEY` or `journey=FEATURED_LISTING_JOURNEY`. Multiple agents flagged 1-2 dupes per car.

**Fix**: dedup by `listingId` after concatenating all pages (we already dedup within a single page; just extend across pages).

### 7. Location/distance null on ~50% of listings
Town and "X miles away" are reliably present in `pageCapture.dealerCardText` (line 2/3) AND in `pageCapture.docTitle` (after `"in "`). Detail-page recovery isn't reading the dealer card for these fields.

**Fix**: in `fetchOverviewQuick`, parse town from `dealerCardText` before falling back to body-text regex.

### 8. SPA hydration race on the first few listings
On the Toyota Corolla search, listings at offsets 5, 6, 7, 8 had `title="Auto Trader UK - New and Used Cars"` and null transmission/engine/bhp/dealer — but the later `pageCapture` snapshot (a few seconds later) saw a fully-populated page. The detail-page visit happened too early.

**Fix**: in `recoverIncompleteListings` and `enrichListings`, wait for `h1` to appear (`await page.waitForSelector('h1', { timeout: 5000 })`) before extracting.

### 9. Mileage falls through to Range on EV "nearly-new" listings
On 3 Nissan Ariya listings (in the Peugeot E-3008 leakage), we extracted `mileage=250` — that's actually the EV's electric range. The page genuinely has no Mileage row because the listings are pre-registration / nearly-new.

**Fix**: anchor mileage regex on label: `/Mileage\s*([\d,]+)\s*miles/i` instead of greedy `/(\d+)\s*miles/i`.

### 10. Distance contamination across iterations
On Toyota Corolla, cinch/Carsa listings (national delivery, no per-vehicle distance) showed `distance=5` or `23` apparently leaking from a previous iteration of the loop. Smells like a closure variable not being reset per-listing in `extractListingsFromPage`.

### 11. Body-type / vehicle-type filtering missing
Ford Transit Custom search included a Campervan (Titanium Nugget) and a Minibus — meaningfully different vehicles. AT supports body-type query params; we should consider passing them where our DB has the body type.

---

## Single highest-value fix

**Fix the dealer + title extraction and you fix ~80% of the wrong/missing fields in one pass** — both are in `dealerCardText` and the H1's next sibling line, both currently fall back to the H1, both are 100% broken across every listing audited.

After that: filter the YMAL cross-make leakage (one-liner that would clean up ~9% of every result set), then anchor fuel on the Overview block (`Fuel type:` label).

---

## Methodology notes

- **WebFetch couldn't see AT's content** — the first agent run returned "0 of 7 audited" because AT's pages don't render headline data into static HTML. We now capture the rendered DOM via Playwright in [extract-for-verification.js](extract-for-verification.js) and embed it in the JSON the agent reads.
- **One agent per car** kept context manageable and let agents specialise on each vehicle's quirks. Agents ran in parallel — 5 in a single message — so wall-clock time was bounded by the slowest agent (~5 mins) rather than 5×.
- **For >30-listing cars** we sampled (head 10 + middle 10 + tail 10) for deep audit but scanned 100% for cross-make leakage and dupes.
- **Total agent runtime**: ~5 minutes for the parallel batch (the Toyota was the slowest at ~6 mins).
- **Extraction wall-clock for all 6 cars**: ~25 minutes (mostly Playwright page captures, ~3-5s per listing).

Per-car reports with line-by-line verdict tables are in [verification-pending/](verification-pending/).
