# Test-set validation: 245342 (Suzuki e Vitara, 5 listings)

Date: 2026-05-03
Source: `verification-pending/cycle-1/test/245342.json`

## Summary

| Field | Pass rate | Notes |
|---|---|---|
| title (with derivative) | 4/5 (80%) | **Regression flag** — listing 2 |
| price | 5/5 | |
| mileage | 5/5 | No Range/Mileage confusion (see check 1) |
| year | 5/5 | |
| fuel | 5/5 | |
| transmission | 5/5 | |
| dealer | 5/5 (100%) | |
| location | 5/5 | |
| distance | 5/5 | |
| sellerLogoUrl | 5/5 | |
| dealRating | 4/5 captured, 1 missing | Listing 2 returns no field; body has no "X below/above market avg" line, so "—" is acceptable, not wrong |
| engineSize, bhp | N/A across the board | All EVs; Overview blocks expose Range, not engine/bhp |

No `✗ wrong` verdicts on numeric/dealer/location/transmission/fuel fields. One title regression and one acceptable missing dealRating.

## Cycle-1 fix checks

### 1. EV mileage vs. Range (no regression)
All 5 listings have an explicit `Mileage` row in the Overview block, so the "no Mileage label" path is **not exercised** on this set. For all 5, extracted mileage matches the Mileage row and ignores the Range value:

| Listing | Extracted mileage | Mileage row | Range row (must NOT be picked) |
|---|---|---|---|
| 202601199253336 | 3160 | 3,160 miles | 246 miles |
| 202603311166230 | 5207 | 5,207 miles | 265 miles |
| 202601249391882 | 2098 | 2,098 miles | 265 miles |
| 202510026829995 | 5400 | 5,400 miles | 265 miles |
| 202601099039492 | 2190 | 2,190 miles | 265 miles |

No regression. Note: the harder "Mileage row absent" path (the actual cycle-1 fix) wasn't covered by this test file — recommend adding a fixture where the Overview block is missing the Mileage row to exercise the null-fallback.

### 2. Cinch dealRating
No cinch listings present (all 5 are franchised Suzuki/Kia dealers: Sherwoods, Stoneacre, Ian Grieve, Sims). Cinch fix **not exercised** on this set.

### 3. Dealer extraction: 100% (5/5)
All five dealer names extracted cleanly from the `dealerCardText` "From X" prefix:
- Sherwoods Suzuki Gateshead (x2)
- Stoneacre Durham Kia/Suzuki
- Ian Grieve (Falkirk) Ltd
- Sims Suzuki

Meets-or-exceeds the 95% post-v1 baseline.

### 4. Title with derivative: 80% (4/5) — REGRESSION FLAG

**Listing 202603311166230** returned `"2025 Suzuki e Vitara"` (h1 only) without the derivative `61kWh Ultra Auto 5dr`.

The derivative IS present in `pageCapture.bodyTextExcerpt`: `"...2025 Suzuki e Vitara61kWh Ultra Auto 5dr£22,850..."` and in `rawTextSnippet` from the list page. The detail-recovery path (`titleRecoveredFromDetail: true`) ran but only captured the h1 — it didn't reach the derivative line that immediately follows the model name in the body.

Notably, this is the only listing in the set whose `pageCapture.h1` is **null** (the H1 entry is also missing from `headings[]`). The other 4 listings all have `H1: 2025 Suzuki e Vitara` present and resolved their derivative correctly. So the recovery path likely keys off h1 + a sibling lookup that fails when the h1 selector returns nothing — needs a body-text fallback that finds `<model>` followed by the trim/spec line.

**Recommend:** patch the title-recovery fallback to scan the body excerpt for the model name and grab the immediately-following derivative line when h1 is null.

## Other observations
- All 5 listings are EVs and none expose engineSize/bhp in the Overview block — these fields being absent is correct (`—` N/A), not a bug.
- Listing 2 (Sherwoods Ultra) has no "£X below/above market average" text in the detail body excerpt despite the list page showing "Great price". The dealRating field being absent here is acceptable — recovery correctly avoided fabricating a value.
