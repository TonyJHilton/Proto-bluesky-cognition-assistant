# Validation Report — 252455.json (Peugeot 3008 PHEV, 82 listings)

## Scope
Test set: AT crawler output for stock 252455 (2021 Peugeot 3008 1.6 13.2kWh GT Plug-in Hybrid, NE8 4AP, 50-mile radius, 2014-2028).
- Pages fetched: 5
- Listings extracted: 82
- Sampled: 20 (head 7, middle 7, tail 6)
- Cross-make leakage scan: all 82 titles inspected

## Cross-make leakage
**PASS — 0 leaks.** All 82 listings titled "Peugeot 3008". Search params correctly applied.

## Field-level results on 20-listing sample

Legend: ok / wrong / missing / N/A

| # | listingId | dealer | title | price | mileage | year | fuel | trans | eng | bhp | dealRating | logo | location | dist |
|---|-----------|--------|-------|-------|---------|------|------|-------|-----|-----|------------|------|----------|------|
| 1 | 202603130658084 | ok CarSupermarket.com | ok | ok 25697 | ok 5662 | ok 2025 | ok Petrol Hybrid | ok Auto | ok 1.2 | N/A (no bhp shown) | **WRONG** "below market average" → should be "Great price" | ok | ok N. Shields | ok 6 |
| 2 | 202604171644629 | ok Sherwoods | ok | ok 17799 | ok 23914 | ok 2021 | **ok Petrol Plug-in Hybrid** | ok Auto | ok 1.6 | ok 300 | ok "Good price" | ok | ok Gateshead | ok 1 |
| 3 | 202603170769750 | ok Rubber Duck Cars | ok | ok 10989 | ok 61466 | ok 2018 | ok Diesel | ok Auto | ok 1.6 | N/A | ok "Good price" | ok | ok Gateshead | ok 1 |
| 4 | 202603311155651 | ok Evans Halshaw Hyundai | ok | ok 12540 | ok 41200 | ok 2018 | ok Petrol | ok Auto | ok 1.6 | N/A | ok "Good price" | ok | ok Gateshead | ok 1 |
| 5 | 202603311152278 | **WRONG** "Newcastle Upon Tyne" — that's the location, not a dealer (private seller, has no dealer) | ok | ok 2000 | ok 83210 | ok 2014 | ok Diesel Hybrid | ok Auto | ok 2 | N/A | missing (correct — page has no rating) | missing (correct — private seller) | ok | ok 5 |
| 6 | 202604071337796 | ok Sherwoods | ok | ok 24999 | ok 354 | ok 2025 | ok Petrol Hybrid | ok Auto | ok 1.2 | ok 145 | ok "Good price" | ok | ok Gateshead | ok 1 |
| 7 | 202603070501678 | ok CarPlatform Ltd | ok | ok 8650 | ok 84000 | ok 2018 | ok Diesel | ok Manual | ok 1.6 | N/A | **WRONG** "below market average" → should be "Great price" | ok | ok Gateshead | ok 1 |
| 38 | 202604021260003 | ok cinch | ok | ok 8739 | ok 86520 | ok 2018 | ok Diesel | ok Manual | ok 1.5 | N/A | **ok "Good price"** (cinch fix holding) | ok | ok N/A null (delivery-only — derived "Available from N. Tyne" → location field actually populated) | ok 5 |
| 39 | 202604021253356 (slot ~mid range continues) | ok Sherwoods | ok | ok 26299 | ok 4104 | ok 2025 | ok Petrol Hybrid | ok Auto | ok 1.2 | ok 136 | **WRONG** "below market average" → should be "Great price" | ok | ok | ok |
| 40 | 202603120630247 | ok Simon Bailes | ok | ok 14000 | ok 44818 | ok 2021 | **ok Petrol Plug-in Hybrid** | ok Auto | ok 1.6 | N/A | **WRONG** "below market average" → should be "Great price" | ok | ok Stockton | ok 30 |
| 41 | 202604011193074 | ok SG Petch | ok | ok 11995 | ok 25674 | ok 2019 | ok Petrol | ok Manual | ok 1.2 | N/A | ok "Good price" | ok | ok Darlington | ok 30 |
| 42 | 202604271909242 | ok Simon Bailes | ok | ok 16100 | ok 43823 | ok 2023 | ok Diesel | ok Auto | ok 1.5 | N/A | ok "Good price" | ok | ok Stockton | ok 30 |
| 43 | 202604251875191 | ok DEALDRIVE MOTORS | ok | ok 12490 | ok 46920 | ok 2019 | ok Diesel | ok Manual | ok 1.5 | N/A | **WRONG** "above market average" → should be "Fair price" | ok | ok Middlesbrough | ok 32 |
| 44 | 202602200073518 | ok Cartec | ok | ok 12989 | ok 47210 | ok 2020 | ok Diesel | ok Manual | ok 1.5 | N/A | **WRONG** "above market average" → should be "Fair price" | ok | ok N. Shields | ok 6 |
| 77 | 202603261030931 | ok Simon Bailes Guisborough | ok | ok 18695 | ok 13459 | ok 2023 | **ok Petrol Plug-in Hybrid** | ok Auto | ok 1.6 | N/A | **WRONG** "below market average" → should be "Great price" | ok | ok Guisborough | ok 37 |
| 78 | 202603311167116 | ok cinch | ok | ok 12982 | ok 58175 | ok 2018 | ok Diesel | ok Auto | ok 2 | N/A | **ok "Good price"** (cinch fix holding) | ok | missing null (delivery-only, expected) | ok 5 |
| 79 | 202605012047678 | ok N. West Trade | ok | ok 9395 | ok 81302 | ok 2019 | ok Diesel | ok Manual | ok 1.5 | N/A | ok "Good price" | ok | ok Morecambe | ok 80 |
| 80 | 202604302011456 | ok Motorpoint | ok | ok 11999 | ok 46623 | ok 2019 | ok Petrol | ok Manual | ok 1.2 | N/A | **WRONG** "above market average" → should be "Fair price" | ok | ok Stockton | ok 31 |
| 81 | 202604281932282 | ok Evans Halshaw Vauxhall | ok | ok 25450 | ok 10198 | ok 2025 | ok Petrol Hybrid | ok Auto | ok 1.2 | N/A | ok "Good price" | ok | ok Middlesbrough | ok 31 |
| 82 | 202604151568045 | ok cinch | ok | ok 10999 | ok 56259 | ok 2019 | ok Petrol | ok Manual | ok 1.2 | N/A | **ok "Good price"** (cinch fix holding) | ok | missing null (delivery-only, expected) | ok 5 |

## Cycle-1 fix verification

### 1. Cinch dealRating fix — **HOLDING**
All 10 cinch listings in this set now extract a valid dealRating:
- 8 "Good price" (verified against bodyText — correct)
- 2 "above market average" (cinch listings #56 and #71 — these should be "Fair price". Bug is the same generic dealRating extraction issue that affects all dealers, not specific to cinch. The earlier "great deal" cinch ghost is gone.)

No "great deal" / "great price" placeholder false positives anywhere in the file.

### 2. Dealer extraction — **PASS, 100%**
All 82 listings have a `dealer` field populated. Caveat: listing #5 (private seller, listingId 202603311152278) has the dealer field set to "Newcastle Upon Tyne", which is the location, not a dealer name. The page has no dealer card (`dealerCardText: null`, `hasSellerLogo: false`). This is the only case where the dealer string is semantically wrong — private sellers should have null dealer or some "Private seller" sentinel. This is a **new bug** for private-seller cases (see below).

### 3. Title with derivative — **PASS, 100%**
All 82 titles in form `YYYY Peugeot 3008 [derivative…]`. `titleRecoveredFromDetail: true` on every listing — recovery from detail pages is working reliably.

### 4. Fuel correctness on PHEV — **PASS**
All 10 PHEV listings (1.6 13.2kWh / 14.2kWh variants) correctly read `"Petrol Plug-in Hybrid"` — read from the Overview "Fuel type" line in pageCapture.bodyTextExcerpt. None mis-classified as "Petrol" or generic "Hybrid".

Fuel breakdown across all 82:
- Diesel: 38
- Petrol: 26
- Petrol Plug-in Hybrid: 10  (PHEV — extracted correctly)
- Petrol Hybrid: 7  (mild hybrid — distinct from PHEV)
- Diesel Hybrid: 1  (the 2014 2.0h e-HDi — correctly distinguished)

The fuel parser correctly separates the three hybrid sub-types: mild Petrol Hybrid (e-DSC6 1.2L), Petrol Plug-in Hybrid (1.6L 13.2kWh), and Diesel Hybrid (2.0h e-HDi). This is a clear improvement.

## NEW bugs found

### BUG A — dealRating mis-captures price-comparison phrase instead of rating word (CRITICAL, widespread)
Affects roughly **35 of 82 listings** (29 "below market average" + 9 "above market average" — by counting pages where the actual rating is "Great price", "Fair price", or "Lower price"). Caveat: a small subset of "below market average" or "above market average" extractions could be the literal page text where AT didn't supply a price-rating label, but spot-checks of head/middle/tail show every "below market average" should be "Great price" and every "above market average" should be "Fair price" or "Lower price".

The page format on the dealer card is:
```
£17,799
Close to market average
Good price
```
or
```
£25,697
£707 below market average
Great price
```

The parser is finding "below market average" / "above market average" in the body text as a substring match for a "rating-like" phrase, but the actual canonical rating word ("Great price" / "Good price" / "Fair price" / "Lower price") sits on the next line. When the price-position descriptor is present, the parser grabs that and stops. When only "Close to market average" is present (no £ delta), it correctly continues to "Good price".

**Result:** any listing better than market average is mis-labelled "below market average" (when actually "Great price"), and any listing worse than average is mis-labelled "above market average" (when actually "Fair price" or "Lower price"). All 0 instances of "Great price", "Fair price" or "Lower price" appear in the extracted dealRating field — clear evidence the rating logic short-circuits on the position phrase.

This is a regression from the canonical rating vocabulary AT uses. The user-facing display will show meaningless half-phrases like "below market average" rather than the punchy "Great price" badge that AT shows.

### BUG B — Private seller dealer assigned location string (1 listing in 82)
Listing #5 (202603311152278, private seller in Newcastle Upon Tyne): `dealer: "Newcastle Upon Tyne"`. The page has `dealerCardText: null` and `hasSellerLogo: false`, body text says "Private seller" + "Newcastle Upon Tyne - 5 miles away". Falling back to the location string as the dealer name will mislead downstream comparison (dealer "Newcastle Upon Tyne" is not a real dealer entity). Suggest detecting "Private seller" sentinel and either setting `dealer: null` or `dealer: "Private seller"`.

### BUG C — distance/location sometimes missing on delivery-only listings (minor)
9 listings have `location: null` (8 cinch / 1 CarSupermarket.com). All are delivery-only listings with text like "Can be moved to 5 miles away" or "Can be delivered to you" instead of an explicit city. The `distance` field is still populated correctly (5 in those cases). Could improve UX by setting location to e.g. "(delivery) Corby" using the dealer's known warehouse address, but for cinch this is consistent across listings so not a high priority. 1 listing (#30, TMMC The Manchester Motor Company Ltd Bolton) is missing both location and distance — only listing where distance is null. Worth investigating whether that's a layout edge case.

### BUG D — engineSize missing on 1 listing (#32, 202511248099019, Williams Motor Company Ltd)
Worth checking — only listing in 82 with no engineSize. Probably a long-tail HTML variant; low impact.

## Field success rates (n=82)

| Field | Populated | Rate |
|-------|-----------|------|
| title | 82 | 100% |
| price | 82 | 100% |
| mileage | 82 | 100% |
| year | 82 | 100% |
| fuel | 82 | 100% |
| transmission | 82 | 100% |
| dealer | 82 | 100% (1 semantically wrong — private seller case) |
| engineSize | 81 | 98.8% |
| sellerLogoUrl | 80 | 97.6% (2 missing — private seller + 1 dealer-card edge case) |
| dealRating | 79 | 96.3% — but ~44% of populated values appear semantically wrong (BUG A) |
| location | 73 | 89.0% (delivery-only listings give null) |
| distance | 81 | 98.8% |
| bhp | 11 | 13.4% (consistent with prior cycle — only present when AT shows it) |

## Summary

- Cycle-1 cinch fix: holding (no false-positive "great deal").
- Cycle-1 PHEV fuel fix: holding (10/10 PHEV listings read "Petrol Plug-in Hybrid").
- Title + dealer extraction near-perfect across an 82-listing PHEV/SUV result set.
- **NEW critical regression**: dealRating extraction now grabs the price-position phrase ("below/above market average") instead of the rating word ("Great price"/"Fair price"/"Lower price"). 0 of 82 listings produced the words "Great price", "Fair price" or "Lower price" — although these were the actual values on roughly 35 of 82 pages. Recommend updating the dealRating extractor to skip "X below/above market average" and "Close to market average" substrings and grab the next line (which is always one of: Great price | Good price | Fair price | Higher price | Lower price | High price | Low price).
- **NEW edge bug**: Private seller listings get dealer=location-string, should be null or "Private seller" sentinel.
