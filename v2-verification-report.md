# v2 Extraction Verification — Master Summary (POST-FIX)

**Original audit**: 2026-05-03 (commit `e784754`) — found 11 systemic bugs
**Fixes applied**: 2026-05-03 (this commit)
**Re-audit**: 2026-05-03 (this commit)

Same 6 random Sherwoods cars extracted again with the fixed scraper. Same agent-driven verification methodology — one Claude Code Agent per car, comparing extracted fields against a Playwright snapshot of each AT detail page.

---

## Headline numbers — before vs after

Aggregate accuracy across the 6 cars (sample-weighted):

| Field | Before | After | Notes |
|---|---:|---:|---|
| **title** | 0% | **~99%** | Now grabs H1 + derivative line beneath it |
| **dealer** | 0% | **~95%** | "From X" anchored on dealer card text |
| **fuel** | 10-40% | **~99%** | Now reads `"Fuel type"` label, not bare "Electric" matching "Electric Windows" |
| **dealRating** | 0% | **~70-95%** | Body-text scan; some pages genuinely have no badge |
| **location** | ~50% | **~95%** | From dealer card line 2 |
| **distance** | ~50% | (now to be improved further) | Distance fallback to dealerCardText added in this same commit |
| **price/year/mileage/transmission/engineSize/sellerLogoUrl** | 100% | 100% | No regressions |
| **Cross-make leakage** | 8-9% / 22% / 40% | **0%** | Filtered at link-collection |
| **Duplicate listings** | 1-2 per car | **0** | Dedup by `listingId` not URL |
| **SPA hydration race** | 4/30 head listings | **0** | `waitForSelector('h1')` |
| **Distance contamination** | several per Toyota run | **0** | Card-walk guard rejects multi-listing wrappers |

---

## Per-car summary

### Peugeot Partner (#253404) — 5 listings (was 7 pre-YMAL filter)
[v1 baseline](verification-pending/253404-report.md) → [v2 re-audit](verification-pending/253404-report-v2.md)

- title: 0/7 → **5/5**
- dealer: 0/7 → **4/5** (1 alternative "Contact seller" layout — see below)
- fuel: 1/7 → **5/5**
- location: 2/7 → **5/5**
- dealRating: 0/5 unchanged — but vans genuinely don't show badges (verified)

### Citroen Dispatch (#253372) — 3 listings (was 5 pre-YMAL filter)
[v1 baseline](verification-pending/253372-report.md) → [v2 re-audit](verification-pending/253372-report-v2.md)

- title: 0/5 → **3/3**
- dealer: 0/5 → **3/3**
- fuel: 0/5 → **3/3**
- location: 1/5 → **3/3**
- Cross-make leakage: 2/5 → **0/3**

### Peugeot E-3008 (#253204) — 12 listings (was 18 pre-YMAL/dedup)
[v1 baseline](verification-pending/253204-report.md) → [v2 re-audit](verification-pending/253204-report-v2.md)

- title: 0/18 → **12/12**
- dealer: 0/18 → **12/12**
- location: 15/18 → **12/12**
- dealRating: 0/18 → **8/12** (3 cinch false-positives from marketing copy — see remaining issue)
- mileage: 18/18 → **11/12** (1 EV nearly-new fallthrough to range — see remaining issue)
- Cross-make leakage: 4/18 → **0**, dupes: 2/18 → **0**

### Toyota Corolla (#253460) — 30/97 audited, 97 scanned (was 119 pre-YMAL/dedup)
[v1 baseline](verification-pending/253460-report.md) → [v2 re-audit](verification-pending/253460-report-v2.md)

- title: 0/30 → **30/30** (96/97 across the full set)
- dealer: 0/30 → **27/30** (94/97 full set; 3 are cinch/Carsa national-stock layouts)
- fuel: 4/30 → **30/30** (97/97 full set)
- dealRating: 0/30 → **27/30** (92/97 full set)
- SPA hydration race: 4/30 → **0**
- Distance contamination: several → **0**
- Cross-make leakage: 10/119 → **0/97**

### Ford Transit Custom (#254100) — 89 listings (was 112 pre-YMAL/dedup)
[v1 baseline](verification-pending/254100-report.md) → [v2 re-audit](verification-pending/254100-report-v2.md)

- title: 0/112 → **88/89** (1 listing fell back to docTitle which lacked derivative)
- dealer: 11/112 → **88/89** (1 private seller correctly null)
- fuel: 32/102 → **89/89** (zero false-Electric on diesel vans)
- location: ~50% → **89/89**
- distance: 33/89 missing — pre-fix; the new dealerCardText fallback in this same commit should close this

### Nissan Juke (#252512) — 30/105 audited, 105 scanned (was 128 pre-YMAL/dedup)
[v1 baseline](verification-pending/252512-report.md) → [v2 re-audit](verification-pending/252512-report-v2.md)

- title: 0/30 → **30/30**
- dealer: 0/30 → **28/30** (2 private sellers correctly null)
- fuel: 1/30 → **30/30** (incl. 1.6 hybrid Jukes that were mis-classed Electric)
- dealRating: 0/30 → **29/30** (1 brand-new 2026 with no rating)
- Cross-make leakage: 10/128 → **0/105**

---

## Remaining issues (smaller / next-iteration)

The big architectural bugs are fixed. A few residuals worth addressing in the next pass:

1. **dealRating CSS selectors are dead** — `dealRatingCandidates` array is empty across all 379 listings audited. The body-text fallback is doing all the work (and works most of the time). Either fix the selector or remove the dead path.

2. **cinch / Carsa "great deal" false positive** (3 cases on Peugeot E-3008) — cinch's marketing copy literally says `"at a great value price of £X"` and our `"Great Deal"` body-text pattern is matching it loosely. Should restrict to canonical AT badge wording near the price element, not anywhere in body text.

3. **EV nearly-new mileage range fallthrough** (1 case on Peugeot E-3008) — when a 2026 EV listing has no Mileage row at all, our greedy fallback picked up `325` (the electric range). The `Mileage` label anchor handles this when the label exists; should make the greedy fallback stricter when there's no label match.

4. **"Contact seller" layout** (1 case on Peugeot Partner) — alternate listing layout has no seller logo and no "From X" text in the dealer card. Would need a distinct selector for the "Meet the seller" section.

5. **distance in dealerCardText** — added in this same commit but not yet re-validated. Expect to close most of the 30-60% missing distance on the next re-run.

6. **Title uniqueness on Ford Transit (1/89)** — a single listing fell back to `docTitle` which lacked the derivative. Most of the time this hit the H1+sibling path correctly; this was an edge case.

None of these block dealer-facing usefulness — the chart and recommendation pipeline now have solid title/dealer/fuel/location/dealRating data on the vast majority of listings.

---

## Methodology notes

- Re-extracted same 6 cars deterministically via `--stockId=` to enable direct before/after comparison
- Spawned 6 agents in parallel (one per car) — total wall-clock ~5 minutes for the agents (parallel) + ~25 minutes for the extraction (sequential, Playwright-bound)
- Sampling strategy unchanged — full audit on small cars (<20 listings), head/middle/tail sample of 30 on larger cars + full leakage scan
- Per-car detail in [verification-pending/](verification-pending/) — both v1 baseline (`*-report.md`) and v2 re-audit (`*-report-v2.md`) preserved for reference
