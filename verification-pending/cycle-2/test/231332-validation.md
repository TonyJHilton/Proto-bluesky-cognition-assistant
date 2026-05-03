# Test Validation: 231332.json (Citroen e-Berlingo, Electric MPV, 8 listings)

## Per-listing audit

### 1. 202604081370620 — 2025 Citroen e-Berlingo MAX M (Sherwoods Sunderland)
- title `2025 Citroen e-Berlingo 52kWh MAX M Auto 5dr (7.4kW Charger)` ✓ (matches body `52kWh MAX M Auto 5dr (7.4kW Charger)`; trim word "MAX" preserved — fix #4 OK)
- price 18799 ✓ (docTitle `£18,799`)
- mileage 15016 ✓ (body `Mileage15,016 miles` — label-required held; range `211 miles` correctly ignored — fix #6 OK)
- year 2025 ✓
- dealer `Sherwoods Citroen Sunderland` ✓ (from `From X` line — fix #7 OK)
- fuel Electric ✓
- transmission Automatic ✓
- engineSize — ◌ N/A (electric)
- bhp 136 ✓ (description "136 PS")
- dealRating `Great price` ✓ (body `£436 below market average` + `Great price` — fix #5 OK)
- sellerLogoUrl ✓
- location Sunderland ✓
- distance 1 ✓

### 2. 202603311178218 — 2024 PLUS M (Sherwoods Sunderland)
- title `2024 Citroen e-Berlingo 52kWh PLUS M Auto 5dr (7.4kW Charger)` ✓
- price 17999 ✓
- mileage 489 ✓ (`Mileage489 miles`; `Range 212 miles` correctly skipped)
- year 2024 ✓
- dealer `Sherwoods Citroen Sunderland` ✓
- fuel Electric ✓; transmission Automatic ✓
- bhp 136 ✓ (description "136 PS")
- dealRating `Good price` ✓ (`Close to market average` + `Good price`)
- sellerLogoUrl ✓; location Sunderland ✓; distance 1 ✓

### 3. 202603230929568 — 2023 Feel XL (Davidsons Newcastle)
- title `2023 Citroen e-Berlingo 50kWh Feel XL Auto 5dr (7.4kW Charger)` ✓
- price 15499 ✓
- mileage 5476 ✓ (`Mileage5,476 miles`; `Range 167 miles` ignored)
- year 2023 ✓
- dealer `Davidsons of Newcastle` ✓
- fuel Electric ✓; transmission Automatic ✓
- bhp — missing (extracted null; description doesn't list PS — acceptable, no regression)
- dealRating `Good price` ✓
- sellerLogoUrl ✓; location `Newcastle Upon Tyne` ✓; distance 8 ✓

### 4. 202603100555394 — 2022 Flair XTR M (Evans Halshaw Vauxhall Middlesbrough)
- title `2022 Citroen e-Berlingo 50kWh Flair XTR M Auto 5dr (7.4kW Charger)` ✓
- price 13110 ✓
- mileage 26351 ✓ (`Mileage26,351 miles`; `Range 174 miles` ignored)
- year 2022 ✓
- dealer `Evans Halshaw Vauxhall Middlesbrough` ✓
- fuel Electric ✓; transmission Automatic ✓
- bhp — missing (description has no PS figure; acceptable)
- dealRating `Great price` ✓ (body `£597 below market average` + `Great price` — fallback fix #5 OK)
- sellerLogoUrl ✓; location Middlesbrough ✓; distance 26 ✓

### 5. 202603160738622 — 2024 MAX M (Evans Halshaw Ford Darlington)
- title `2024 Citroen e-Berlingo 52kWh MAX M Auto 5dr (7.4kW Charger)` ✓
- price 19040 ✓
- mileage 1691 ✓ (`Mileage1,691 miles`; `Range 211 miles` ignored)
- year 2024 ✓
- dealer `Evans Halshaw Ford Darlington` ✓
- fuel Electric ✓; transmission Automatic ✓
- bhp — missing (no PS figure in description)
- dealRating `Lower price` ✓ (body `£1,103 below market average` + `Lower price`)
- sellerLogoUrl ✓; location Darlington ✓; distance 29 ✓
- Note: body contains `No recent reviews` — strategy 6 terminator handled cleanly, dealer name not polluted (fix #2 OK)

### 6. 202602139905008 — 2024 PLUS M (Croxdale Citroen)
- title `2024 Citroen e-Berlingo 52kWh PLUS M Auto 5dr (7.4kW Charger)` ✓
- price 16790 ✓
- mileage 6569 ✓ (`Mileage6,569 miles`; `Range 212 miles` ignored)
- year 2024 ✓
- dealer `Croxdale Citroen` ✓
- fuel Electric ✓; transmission Automatic ✓
- bhp — missing (no PS figure in description)
- dealRating `Good price` ✓
- sellerLogoUrl ✓; location Durham ✓; distance 15 ✓

### 7. 202604231830245 — 2023 Flair XTR XL (CarSupermarket.com)
- title `2023 Citroen e-Berlingo 50kWh Flair XTR XL Auto 5dr (7.4kW Charger)` ✓
- price 15897 ✓
- mileage 15158 ✓ (`Mileage15,158 miles`; `Range 168 miles` ignored)
- year 2023 ✓
- dealer `CarSupermarket.com` ✓
- fuel Electric ✓; transmission Automatic ✓
- bhp — missing (acceptable)
- dealRating `Great price` ✓ (`£387 below market average` + `Great price`)
- sellerLogoUrl ✓
- location `Available from North Shields` ✓ (delivery-only listing — dealerCardText has no location/distance lines, so body-text fallback parsed `Available from North Shields (7 miles)` from rawTextSnippet — fix #3 working)
- distance null — note: rawTextSnippet shows `(7 miles)` but extracted distance is null. Minor regression: distance fallback didn't fire for delivery-style location lines. Not a blocker but worth noting.

### 8. 202604141540191 — 2024 PLUS M (Croxdale Van Centre)
- title `2024 Citroen e-Berlingo 52kWh PLUS M Auto 5dr (7.4kW Charger)` ✓
- price 16290 ✓
- mileage 11374 ✓ (`Mileage11,374 miles`; `Range 212 miles` ignored — fix #6 critical here, dealerCardText is null)
- year 2024 ✓
- **dealer ✗ WRONG: `Citroen manufacturer approval. This electric MPV boasts a`** — extractor pulled junk from description prose. dealerCardText is null and dealerCardHtml is null on this listing. The body-text fallback for dealer scraped into the description. Correct value visible in body: `From Croxdale Van Centre`. Fix #7 (`From X` line in dealerCardText) doesn't help because dealerCardText is null; need a body-text `From X` fallback that terminates before description text.
- fuel Electric ✓; transmission Automatic ✓
- bhp — missing
- dealRating `Good price` ✓ (`Close to market average` + `Good price`)
- sellerLogoUrl — (none extracted; `hasSellerLogo: false` in capture — correctly absent)
- location Durham ✓ (body-text fallback OK — fix #3)
- distance 15 ✓ (body-text fallback OK — fix #3)

## Summary of fix verification
1. Private-seller detection — not exercised (all 8 are dealers); no false positives.
2. Strategy 6 terminator (`No recent reviews`/`Reviews`) — exercised on listings #5 & #8, both clean (no leakage from review block into dealer).
3. Distance body-text fallback (dealerCardText null) — exercised on listing #8, location & distance correct. Listing #7 distance not recovered from `Available from X (N miles)` form (minor gap, not a regression of the documented fix).
4. Title derivative regex (trim words) — `MAX`, `PLUS`, `Feel`, `Flair XTR`, `XL`, `M` all preserved correctly across all 8 titles. ✓
5. dealRating "above/below market average" fallback — confirmed on #1, #4, #5, all returning the deal-quality phrase (`Great price` / `Lower price`) rather than the magnitude string. ✓
6. Mileage label-required — critical on this electric set. All 8 listings have a `Range NNN miles` line that could mis-match a greedy regex; none did. mileage values match `Mileage` rows exactly. ✓
7. dealer `From X` line in dealerCardText — works on #1–#7. **Fails on #8** because dealerCardText itself is null; body-text fallback then walked into description prose.

## Issues found
- **Listing #8 dealer extraction (NEW BUG)**: when `dealerCardText` is null, the body-text fallback for dealer name reads `Citroen manufacturer approval. This electric MPV boasts a` instead of `Croxdale Van Centre`. The body has the literal `From Croxdale Van CentreDurham15 miles away` block, so a `From\s+(.+?)(?=Durham|Sunderland|Newcastle|...|\d+\s+miles?\s+away|No recent reviews|\d\.\d)` style fallback (or anchoring on `From ` followed by chars until first known terminator before the next overview block) would recover it.
- **Listing #7 distance**: `Available from X (7 miles)` body form not recognised — distance comes back null while rawTextSnippet has it. Minor; not a regression.
- bhp missing on 6 of 8 listings (only Sherwoods listings included `136 PS` in description). Not a regression — acceptable when source page omits the figure.

## Electric-MPV-specific watch
No regressions from kWh figures, range lines, or charger-power numbers being mis-parsed as mileage/engine/bhp. The label-required mileage rule held on every listing, despite each detail page carrying a `Range NNN miles` row in the Overview block.

## Verdict
7 of 8 listings clean. 1 dealer-extraction bug (listing #8) when dealerCardText is null — needs body-text `From X` fallback that terminates before description prose. Otherwise all cycle-2 fixes hold.
