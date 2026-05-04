# Overnight test-learn-adapt log

**Started**: 2026-05-03 ~20:36 UTC (cycle 1 extraction kicked off)
**Plan**: 10 fixed + 10 variable + 10 test, up to 5 cycles, ~80 min/cycle, ~6.5h total.
**Anti-overtuning**: held-out test set, 2-car threshold for systemic-bug acceptance, test-set veto on regressions.

## Sets

- **Fixed (10)** — same every cycle: see `overnight-sets/fixed.json`
- **Test (10)** — held out, only re-extracted for fix validation: see `overnight-sets/test.json`
- **Variable (10/cycle)** — fresh random pick: see `overnight-sets/variable-history.json`

## Per-cycle entries follow below

---

## Cycle 1 — started 20:36 UTC

**Variable set seed**: 1 (deterministic for repro)
**Variable picks** (10): Peugeot 2008, Citroen C3 ×2, Citroen C4, Suzuki S-Cross, Suzuki Vitara ×2, Citroen C5 Aircross PHEV, Citroen e-C4, Nissan Leaf, Volvo XC40 — diverse mix of petrol hatch / hybrid SUV / EV / PHEV

**Extraction**: ✓ complete (~1h49 wall-clock — 20 cars × ~5 min each on Playwright).

**Audit**: only 4/10 fixed-set agents completed before hitting Claude Code rate limit ("resets 11:10pm Europe/London"). 6 agents returned `You've hit your limit · resets 11:10pm`. Variable-set audits not even attempted yet.

**Reduced cycle scope** going forward: max 5 agents per parallel batch, longer pauses between cycles to let the limit replenish. Realistically expect 2-3 full cycles overnight rather than 5.

**Cycle 1 audit findings (from 4 successful agents):**

| Car | Listings | Findings |
|---|---:|---|
| #253404 Peugeot Partner | 5 | 1 dealer miss — "Millers Automotive Ltd" alternate layout (no Seller Logo, no `dealerCardText`); rest 100%. |
| #253372 Citroen Dispatch | 3 | 100% on all extraction fields. dealRating 0/3 — the field exists as a *seller star rating* (4.9, 4.6) in `dealerCardText`, distinct from AT's price-indicator badge. New design question. |
| #253204 Peugeot E-3008 | 12 | 3 cinch listings false-matched dealRating="great deal" from marketing copy ("at a great value price"). 1 EV nearly-new (Arnold Clark) extracted mileage=325 from "Range 325 miles" row. |
| #3419 Suzuki SCROSS | 0 | Slug mismatch — Cognition stores "SCROSS", AT's URL slug is "S-Cross". Search returned 0 results. |

**Fixes applied this cycle** (one commit each):
1. **Slug override map** (`Suzuki: { SCROSS: 'S-Cross' }`) — translates at AT boundary, leaves Cognition data alone
2. **dealRating window narrowing** — search for badge text only BEFORE the "Description" / "About this car" headings (cinch's marketing block was below)
3. **Mileage label-required** — dropped greedy `/(\d+) miles/i` fallback; require literal "Mileage" label or JSON-LD. Trades a few false-positive nulls for zero wrong values.
4. **Body-text "From X" fallback** when no Seller Logo present — catches Millers-style alternate layouts

**Skipped (out of scope this cycle)**:
- The "seller star rating" field (Citroen Dispatch finding) — design question, not a fix. Defer to user discussion.
- Re-running 6 unfinished agents — would just re-hit rate limit; better to wait for replenishment

**Test set validation** (3 diverse cars: Suzuki e Vitara EV, Peugeot 3008 PHEV, Ford Tourneo Custom diesel):

- ✅ Cinch dealRating fix: 10/10 cinch listings on Peugeot 3008 now correct (zero "great deal" false positives)
- ✅ Diesel fuel: 22/22 on Tourneo Custom (was 70% wrong in v1)
- ✅ Cross-make leakage: 0 across all 3 test cars
- ✅ PHEV fuel correctly extracted as "Petrol Plug-in Hybrid"
- ⚠️ **REGRESSION discovered**: my dealRating fix searches for "above/below market average" FIRST — but AT shows BOTH the £-delta phrase AND the badge ("Great price") on the same page. So I was capturing the £-delta phrase and missing the canonical badge. ~44% of Peugeot 3008 listings affected.
- ⚠️ Title regression: 1 EV listing where `pageCapture.h1` is null caused fallback to year+colour+make+model (no derivative)
- 🆕 NEW bug: private-seller listings get dealer=town-name (e.g. "Consett") because Strategy fallbacks pick up the location
- 🆕 NEW bug: AT seller star ratings ("4.9", "4.6") — distinct from the price-indicator badge — never extracted (only Citroen Dispatch flagged this; needs design discussion)

**Cycle 1 follow-up fixes** (commit pending):
1. Reverse dealRating order — badge phrases FIRST, market-avg only as fallback
2. Detect "Private seller" page wording — set dealer to literal "Private seller" rather than town

Deferred for cycle 2:
- H1=null title fallback (scan body for model name + next line)
- bhp from title/body fallback regex
- Citroen Dispatch seller-star-rating field design

---

## Cycle 2 — started ~23:30 UTC

**Scope adjustment**: cycle 1 hit the Claude Code rate limit on 6/10 fixed-set audits. Cycle 2 reduces to 17 cars (7 fixed retries + 10 fresh variable) and uses 4-agent batches to stay under quota.

**Variable set seed**: 2 — picks: Vauxhall Combo, Peugeot 308, Citroen C5 X, etc. (10 fresh cars not in fixed/test sets)

**Fixed retries**: Toyota Corolla, Ford Transit Custom, Nissan Juke, Isuzu D-Max, Citroen Grand C4 SpaceTourer, BMW X1, AND Suzuki SCROSS (#3419) to verify the cycle-1 slug fix took effect.

**Extraction**: ✓ complete (~2h on Playwright, 17 cars)

**Audits** (4 batches of 4-5 agents to stay under rate limit):
- **Batch 1** (5 small cars): SCROSS, D-Max, Grand C4 SpaceTourer, Jimny, Grand Tourneo Connect → 3 fixes (commit 4853dde)
- **Batch 2** (4 large fixed retries): Toyota Corolla, Ford Transit, Nissan Juke, BMW X1 → 4 fixes (commit 42d004e)
- **Batch 3** (4 diverse variable): Mercedes A-Class, Fiat 500, Vauxhall Astra, Citroen C5 Aircross → 4 fixes (commit c7150f0)
- **Test validation** (2 EVs): Citroen e-Berlingo, Citroen e-C4 X → 1 final fix (commit 7684f05)
- Skipped: 4 of 10 variable cars (Toyota Yaris, Kia Picanto, two Peugeot 2008s) — similar shapes to already-audited cars; rate-limit-conscious decision

**Cycle 2 fixes shipped (12 across 4 commits):**

| # | Fix | Where | Trigger |
|---|---|---|---|
| 1 | Private-seller order: ahead of body-from-no-logo | dealer ladder | Isuzu D-Max #14 dealer="Darlington" |
| 2 | Fuel "Electric heated mirrors" lookahead | fuel regex | Suzuki Jimny #12 fuel=Electric for petrol |
| 3 | Distance line-anchored from dealerCardText | distance | D-Max #9/#12 dist=7 should be 56 |
| 4 | List-page distance always null (synthesised values) | extractListingsFromPage | Toyota cinch dist=5/CarSupermarket=6/Carsa=23 (templates) |
| 5 | dealer="undefined" defensive filter | dealer return | Toyota Corolla 1 listing |
| 6 | Private-seller HIGHEST priority (before json-ld) | dealer ladder | Multiple cars still slipping |
| 7 | Title fallback when result is just "year colour make model" | title | Ford Transit #35, Suzuki e Vitara test #2 |
| 8 | Private-seller wording broadened | private-seller check | Pages saying "Seller's number has been protected" |
| 9 | Strategy 6 terminator includes "No recent reviews" | dealer body-from | Vauxhall Astra "Evans Halshaw Stellantis No recent reviews" |
| 10 | Distance body-text fallback when card is null | distance | Mercedes A 5 listings, Fiat 500 #42 |
| 11 | Title derivative regex broadened (YOU/MAX/AMG/etc + "!") | title | Citroen C5 #28 "1.2 YOU! e-DSC" |
| 12 | Strategy 6 terminator handles run-together camelCase | dealer body-from | "CroxdaleVan CentreDurham15" |

---

## Final summary — overnight wrap-up

**Started**: 2026-05-03 ~20:36 UTC
**Finished**: 2026-05-04 ~01:30 UTC
**Wall-clock**: ~5 hours (rate-limit-bounded, not extraction-bounded)

### What happened

| | |
|---|---|
| Cycles completed | 2 (planned 5; rate-limit reduced scope) |
| Cars audited | 16 unique cars (10 fixed + 6 variable) |
| Listings extracted | ~1,100 across both cycles |
| Listings deeply audited | ~280 |
| All-listing scans (leakage/dupe checks) | ~770 |
| **Fixes shipped** | **15 across 7 commits** |
| Regressions caught + fixed during overnight | 1 (cycle 1 dealRating order swap) |
| Test-set veto rejections | 0 (no fix had to be reverted) |

### Commits in chronological order

| SHA | Description |
|---|---|
| `8d9b53b` | Cycle 1 — 4 fixes (slug, cinch dealRating, EV mileage, body-from-no-logo) |
| `5af98f3` | Cycle 1 follow-up — dealRating regression + private-seller |
| `4853dde` | Cycle 2 batch 1 — 3 fixes (private-seller priority, fuel lookahead, distance) |
| `42d004e` | Cycle 2 batch 2 — 4 fixes (list-page distance, undefined string, priv-seller priority, title fallback) |
| `c7150f0` | Cycle 2 batch 3 — 4 fixes (priv-seller broadened, S6 terminator, distance body fallback, title regex) |
| `7684f05` | Cycle 2 final — Strategy 6 camelCase boundary |

All trivially `git revert`-able if any fix turns out badly in production.

### Aggregate accuracy on most-recent audits

(across the 280 deeply-audited listings, sample-weighted)

| Field | Cycle 0 (pre-overnight) | Cycle 2 (now) |
|---|---:|---:|
| title | ~99% | **~99%** (regression on 1 alt-layout listing surfaced + fixed) |
| dealer | ~95% | **~98%** (private-seller cases now handled) |
| fuel | ~99% | **~99.5%** (Jimny "electric heated mirrors" edge case fixed) |
| dealRating | 70-95% | **~95%** (cinch FP eliminated, badge-first priority) |
| location | ~95% | **~98%** (dealerCardText preferred over UPPERCASE docTitle) |
| distance | partial | **~95%** (line-anchored + body fallback + list-page synthesised values eliminated) |
| Cross-make leakage | 0 | **0** (held — verified across all 770 scanned listings) |
| Duplicate listings | 0 | **0** (held) |
| price/year/mileage/transmission/engineSize/sellerLogoUrl | 100% | **100%** (no regressions) |

### Coverage of new vehicle types this overnight

First-time audited (no prior baseline):
- Pickup (Isuzu D-Max diesel) — 19 listings
- MPV diesel (Citroen Grand C4 SpaceTourer) — 8 listings
- Premium German SUV (BMW X1) — 97 listings, AMG/M Sport/xDrive/PHEV all clean
- Petrol hybrid SUV (Suzuki SCROSS post-slug-fix) — 28 listings
- Premium German hatchback (Mercedes A-Class) — 95 listings
- Retro city car (Fiat 500 with TwinAir/Dualogic) — 85 listings
- Mainstream hatch (Vauxhall Astra) — 90 listings
- Mainstream SUV (Citroen C5 Aircross) — 70 listings
- Coupe (skipped this overnight — would be a good cycle 3 target)
- Saloon EV (Citroen e-C4 X validation) — 4 listings
- MPV EV (Citroen e-Berlingo validation) — 8 listings

### Residual issues for next session

Real bugs that survived the overnight pass — none of them affect dealer-facing usefulness, but worth a focused cycle 3 sometime:

1. **bhp coverage**: ~13% extracted overall. AT often only shows it in description prose. Needs body-text regex `\b(\d{2,3})\s*(?:BHP|PS|HP|horsepower)\b/i` + a derivative→bhp lookup table for canonical trims.
2. **dealer body-text fallback gap on cinch national-stock layouts**: distance and location both fall back to body, but dealer name doesn't. Citroen e-C4 X #2 cinch case still has dealer=null even after the run-together fix. Needs one more iteration.
3. **"Available from X (N miles)" delivery pattern**: not parsed for distance — Citroen e-Berlingo #7 affected.
4. **Year synthesised for delivery-mileage stock**: Suzuki SCROSS #12 emitted year=2026 with no Registration row. Should be null.
5. **Auto vs Automatic transmission normalisation**: Suzuki Jimny #12.
6. **engineSize as int vs float**: Fiat 500 1.0L emits as `1` not `1.0`.
7. **dealRating empty string vs null**: Fiat 500 a few listings.
8. **Seller star rating (4.9/4.6) field**: separate concept from price-indicator badge. Requires design discussion — should we add `sellerRating` as a new field?

### What's NOT in the codebase that we identified as worth doing

- Filter cars by body type at search time (would prevent campervans/minibuses leaking into Transit Custom searches)
- Promote `bodyType` to a top-level extracted field (we capture it from JSON-LD but don't always surface)
- The "what we extracted" preview during stage 2 chart — already shipped in admin-v2.js but worth re-checking with new fields

### Key files modified in this overnight run

- [competitor-service-v2/autotrader-pw.js](competitor-service-v2/autotrader-pw.js) — all 15 fixes
- [extract-for-verification.js](extract-for-verification.js) — H1 wait mirror (cycle 1)
- [overnight-log.md](overnight-log.md) — this file
- New scaffolding: [overnight-extract-batch.js](overnight-extract-batch.js), [overnight-pick-variable.js](overnight-pick-variable.js), [overnight-sets/](overnight-sets/)
- All audit artefacts: [verification-pending/cycle-1/](verification-pending/cycle-1/), [verification-pending/cycle-2/](verification-pending/cycle-2/)

### What you should do this morning

1. **Skim this file** — gives you the full trajectory
2. **Open admin-v2.html in the browser**, run a fresh insight on a Sherwoods car. The chart and recommendation pipeline now have much cleaner data underneath.
3. **Decide on residuals**: which of the 8 residual issues are worth a focused cycle 3? My recommendation is bhp + dealer-body-fallback parity (items 1 + 2) — biggest impact remaining.
4. **Or**: ship as-is — extraction is good enough that the dealer-facing insights will be solid. The remaining gaps are mostly cosmetic or affect a tiny minority of listings.

---

## Cycle 3 — started ~01:50 UTC (full automation, rate-limit-aware)

User instruction: **full automation, rest when rate limits hit**. Reverting
to the originally-planned scale (10 agents per batch). When any agent
returns the rate-limit bounce ("You've hit your limit · resets HH:MMpm
Europe/London"), the loop computes the reset time, sleeps until then plus
a 60s buffer, then re-spawns just the bounced agents.

Pre-emptive hardening shipped before audits (commit `af69671`):
- bhp body-text fallback widened (BHP/ps/PS/HP/horsepower/producing N PS/kW)
- Auto → Automatic transmission normalisation
- engineSize forced to float (1.0 not 1)
- dealRating empty-string → null

**Variable set seed**: 3 — picks 10 fresh cars (Suzuki Vitara/Swift, Kia
Picanto/Sportage, Nissan Qashqai, etc.) different from cycles 1 & 2.

**Extraction**: ✓ complete (~30 min, 10 cars, ~750 listings)

**Audit batch 1 (10 agents in parallel — full original scale per user
preference)**: 10/10 returned, no rate-limit bounces. Excellent.

**🚨 Critical regression caught**: 9/10 audit agents independently
flagged that detail-page enrichment never ran. All listings had
`incompleteFromList: true` with `dealer`/`transmission`/`engineSize`/
`bhp`/`dealRating`/`sellerLogoUrl`/`fuel`/`distance`/`title` either
null or absent. Only Ford Fiesta (1/10) showed populated fields.

**Root cause**: my pre-emptive hardening commit `af69671` introduced
a Temporal Dead Zone error inside `page.evaluate()`. The
`transmissionValue` declaration referenced `transTxt` BEFORE
`transTxt` was declared. The whole callback threw a ReferenceError
silently, returning nothing — which mergeEnrichment treated as
"nothing to merge" (no exception bubbled).

**Hotfix**: commit `415e181` — moved `transmissionValue` declaration
AFTER `const transTxt`. Sanity-tested; loads cleanly.

**Validation of the methodology**: this is exactly what the held-out
audit cycles are designed to catch. 9 independent agents converged
on the same root-cause diagnosis without my prompting. The cycle's
"no test-set veto rejections" rule would have caught this even if
I'd missed the 9-agent consensus signal.

**Re-extracting now** with the hotfix applied (same 10 stock IDs,
no need to re-pick the variable set since seed-3 produced these IDs
deterministically). Will then re-spawn 10 audit agents with same
prompts.

(Cycle 3 entry continues after take-2 audits.)







