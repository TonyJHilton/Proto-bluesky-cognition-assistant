# Test-set Validation: 253579 (Citroen e-C4 X)

Source: `253579.json` — 4 listings, vehicle is an Electric Saloon (Fastback).

## Field Verdicts

| # | Listing ID | title | price | mileage | year | dealer | fuel | trans | engineSize | bhp | dealRating | sellerLogoUrl | location | distance |
|---|------------|-------|-------|---------|------|--------|------|-------|-----------|-----|------------|---------------|----------|----------|
| 1 | 202604291979720 | OK | OK | OK | OK | OK | OK | OK | N/A | — | OK | OK | OK | OK |
| 2 | 202604291989414 | OK | OK | OK | OK | — | OK | OK | N/A | — | OK | — | WRONG | WRONG |
| 3 | 202604031264748 | OK | OK | OK | OK | OK | OK | OK | N/A | OK | OK | OK | OK | OK |
| 4 | 202604161600364 | OK | OK | OK | OK | OK | OK | OK | N/A | — | OK | OK | — | — |

Legend: OK = correct, WRONG = mismatch, — = missing (extractor returned null), N/A = not applicable (electric, no engine size).

---

## Listing-by-listing detail

### Listing 1 — 202604291979720 (Ramseys Limited, Newton Aycliffe)
- title `2024 Citroen e-C4 X 50kWh MAX Fastback Auto 4dr (7.4kW Charger)` — matches body text and h1+derivative. Title-derivative regex correctly accepted "MAX" trim word. OK
- price 12891, mileage 29802 (mileage labelled "Mileage 29,802 miles" — correctly parsed, kWh charging text not confused), year 2024, fuel Electric, transmission Automatic — all OK
- dealer "Ramseys Limited" matches `From Ramseys Limited`; location "Newton Aycliffe" matches; distance 25 matches "25 miles away". OK
- dealRating "Good price" matches body text (despite empty `dealRatingCandidates`). OK
- sellerLogoUrl matches dealerCardHtml img src. OK
- bhp not extracted (— acceptable, body text contains no PS/bhp figure)

### Listing 2 — 202604291989414 (cinch Superstore Derby)
- title, price 12917, mileage 4867, year 2023, fuel Electric, transmission Automatic, dealRating "Good price" — all OK
- **dealerCardText is null** — fixes 3 (distance body-text fallback) should have triggered. Body text clearly contains `From cinch Superstore DerbyDerby142 miles away` and bottom of page also has `cinch Superstore DerbyDerby•142 miles`.
  - dealer extracted: NOT extracted (— missing). REGRESSION-LIKE: fallback failed to capture dealer name from body text.
  - location extracted: `"DERBY"` (uppercase, from docTitle) — present but not from the dealer-card body text. The docTitle parse worked, so technically "OK"-ish for location but inconsistent with the body-text fallback approach. Marked WRONG because the rest of the pipeline expects mixed-case dealer locations (other listings give "Newton Aycliffe", "Stockton On Tees"); "DERBY" is the docTitle-derived city, not the dealer city string. Distance:
  - distance extracted: 142 — actually matches "142 miles away". OK on distance value. (Reclassifying: distance OK; only dealer is missing and location format is inconsistent.)

  **Revised**: distance OK, dealer — missing, location: format inconsistent with peers (uppercase) but correct city → marking WRONG for downstream-display consistency (peers use "Derby" mixed case; the body-text fallback would have given "Derby").

- sellerLogoUrl missing because `hasSellerLogo: false` — correctly — (not a regression)

### Listing 3 — 202604031264748 (drivedirect Stockton)
- title `2024 Citroen e-C4 X 50kWh e-series Fastback Auto 4dr (7.4kW Charger)` — derivative includes "e-series" which is a non-standard trim word; broadened regex (fix 4) accepted it. OK
- price 15139, mileage 9007 (label `Mileage 9,007 miles` — clean), year 2024, fuel Electric, transmission Automatic — OK
- bhp 136 — body text contains `50kWh electric motor producing 136PS` — extractor caught it. OK
- dealer "drivedirect Stockton", location "Stockton On Tees" (mixed case from dealerCardText), distance 31 — all match dealerCardText. OK
- dealRating "Great price" matches. sellerLogoUrl matches. OK

### Listing 4 — 202604161600364 (CAR360)
- title `2024 Citroen e-C4 X 50kWh MAX Fastback Auto 4dr (7.4kW Charger)` — OK
- price 15315, mileage 4869, year 2024, fuel Electric, transmission Automatic — OK
- dealer "CAR360" — matches `From CAR360`. OK
- dealRating "Great price", sellerLogoUrl — OK
- **location null, distance null** — dealerCardText for this listing is unusual: it lists `From CAR360\n\n4.8\nMore seller information\n2024 Citroen e-C4 X...` with NO city or "X miles away" line. Body text similarly has `From CAR3604.8More seller information2024 Citroen e-C4 X...` — no location/distance present anywhere in the captured page (docTitle also has no city: `for sale for £15,315` with no trailing `in CITY`). Genuinely absent from source → — (missing) is the correct behaviour, not a bug. Online-only seller with no physical location displayed.

---

## Fix-regression checks

1. **Private-seller detection (broadened)** — N/A: all 4 listings are trade dealers (no private-seller text in any pageCapture). No regression observed.
2. **Strategy 6 terminator ("No recent reviews"/"Reviews")** — N/A in this set: none of the bodyTextExcerpts contain a "Reviews"/"No recent reviews" block bordering an extracted field. No false truncation seen.
3. **Distance body-text fallback when dealerCardText is null** — Listing 2 exercises this. Distance correctly recovered (142). However the **dealer-name body-text fallback did not fire** — `cinch Superstore Derby` was not extracted despite being clearly present in `bodyTextExcerpt` (`From cinch Superstore DerbyDerby142 miles away`). The location for listing 2 came from docTitle (`DERBY`) rather than the dealer-card body text, hence the case inconsistency.
4. **Title derivative regex broadened** — Listing 3 derivative `e-series` is unusual lowercase-hyphen trim and was accepted. MAX (listings 1 & 4) and Shine (not present here, but referenced in source vehicle derivative) — MAX accepted twice. OK.
5. **Mileage label-required (no greedy fallback)** — All 4 mileage values match the labelled `Mileage X miles` line exactly; no listing latched onto the `7.4kW Charger`, `50kWh`, `221 miles range`, or `30 minutes` numbers that pepper EV pages. Saloon-EV-specific risk avoided. OK.

---

## Summary

- 3 of 4 listings are clean.
- **One real bug surfaced**: when `dealerCardText` is null (listing 2, cinch Derby), the distance body-text fallback works but the **dealer-name body-text fallback does not** — dealer ends up null and location falls through to a docTitle-derived uppercase city. Worth checking the fallback chain for dealer-name parity with the distance fallback.
- No regression in fixes 1, 2, 4, 5. Fix 3 is partially landed (distance yes, dealer no).
- Saloon-specific quirks (kWh charging numbers, e-C4 X model name, 50kWh battery wording, 7.4kW charger) did NOT confuse the mileage parser — fix 5 holding up.
- bhp is missing on 3 of 4 listings (only listing 3 has explicit "136PS" in description text); not a regression — those source pages genuinely lack a power figure.
