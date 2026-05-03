# 250950 Validation Audit — Ford Tourneo Custom

**Source vehicle:** Ford Tourneo Custom 2.0 320 EcoBlue Titanium L2 (2023, 54,277 mi, £21,499) — SR5 3JN
**File:** `verification-pending/cycle-1/test/250950.json`
**Listings extracted:** 22 (across 2 pages)
**Sample audited:** 15 (head 1–5, middle 9–13, tail 18–22)

Verdict legend: ✓ ok · ✗ wrong · — missing · ◌ N/A

---

## Cycle-1 fix regression check (all 22 listings)

| Fix | v1 baseline | v2 (this run) | Status |
|---|---|---|---|
| **fuel="Diesel" not "Electric"** for diesel vans | ~70% wrong | **22/22 (100%)** | PASS |
| **dealer extraction** | ~100% | **22/22 populated** (1 weak, see bug 1) | PASS (1 edge case) |
| **title with derivative** | ~100% | **22/22 full derivative captured** | PASS |
| **Cross-make leakage** | n/a | **0/22** — all are Ford Tourneo Custom | PASS |

Fuel-type detection is now perfect on this diesel-van set. No "Electric" leakage despite the inventory being light commercial / minibus derivatives where v1 mis-classified.

---

## Per-listing results (15 sampled)

### Head 5

| # | listingId | title | price | mileage | year | dealer | fuel | trans | engine | bhp | logo | location | distance | dealRating |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 202604151575612 | ✓ | ✓ £28,889 | ✓ 34,000 | ✓ 2020 | ✓ Vanstar Wakefield | ✓ Diesel | ✓ Auto | ✓ 2.0L | ✓ 185 (from title, page Overview lacks bhp) | ✓ | ✓ Knottingley | ✓ 83 | — (4.9 in dealerCardText, not extracted) |
| 2 | 202601289489318 | ✓ | ✓ £25,799 | ✓ 54,277 | ✓ 2023 | ✓ Sherwoods Citroen Sunderland | ✓ Diesel | ✓ Manual | ✓ 2.0L | ✓ 130 | ✓ | ✓ Sunderland | ✓ 1 | — (4.9 in body, not in dealerCardText for this one) |
| 3 | 202603230933640 | ✓ | ✓ £17,999 | ✓ 69,616 | ✓ 2019 | ✓ Davidsons of Newcastle | ✓ Diesel | ✓ Manual | ✓ 2.0L | ✓ 130 | ✓ | ✓ Newcastle Upon Tyne | ✓ 8 | — (4.8 in body, no rating in dealerCard) |
| 4 | 202604261890757 | ✓ | ✓ £8,995 | ✓ 250,000 | ✓ 2017 | ✓ Signature Vans Direct | ✓ Diesel | ✓ Manual | ✓ 2.0L | — (no bhp anywhere in listing data) | ✓ | ✓ Newcastle Upon Tyne | ✓ 10 | — (4.9 in body) |
| 5 | 202604071335517 | ✓ | ✓ £23,991 | ✓ 52,800 | ✓ 2018 | ✓ Redburn Motor Company | ✓ Diesel | ✓ Manual | ✓ 2.0L | ✓ 130 | ✓ | ✓ Blyth | ✓ 16 | — (4.9 in dealerCardText) |

### Middle 5 (positions 9–13)

| # | listingId | title | price | mileage | year | dealer | fuel | trans | engine | bhp | logo | location | distance | dealRating |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 9 | 202604131505229 | ✓ | ✓ £31,188 | ✓ 11,150 | ✓ 2022 | ✓ David Spear Commercials Ltd | ✓ Diesel | ✓ Manual | ✓ 2.0L | ✓ 130 | ✓ | ✓ Tredegar | ✓ 229 | — (5.0 in body) |
| 10 | 202602169957490 | ✓ | ✓ £23,748 | ✓ 34,347 | ✓ 2019 | ✓ Van National | ✓ Diesel | ✓ Manual | ✓ 2.0L | ✓ 130 | ✓ | ✓ STOKE-ON-TRENT | ✓ 136 | — (5.0 in dealerCardText) |
| 11 | 202604021253590 | ✓ | ✓ £31,187 | ✓ 40,000 | ✓ 2021 | ✓ Vanstar Leeds | ✓ Diesel | ✓ Manual | ✓ 2.0L | ✓ 130 | ✓ | ✓ Pudsey | ✓ 78 | — (4.9 in dealerCardText) |
| 12 | 202602170007865 | ✓ | ✓ £26,220 | ✓ 66,550 | ✓ 2022 | ✓ German Autocentre | ✓ Diesel | ✓ Manual | ✓ 2.0L | — (130 in title not extracted into bhp) | ✓ | ✓ Sheffield | ✓ 105 | — (4.9 in dealerCardText) |
| 13 | 202602200082899 | ✓ | ✓ £21,989 | ✓ 30,000 | ✓ 2016 | ✓ Vanstar Leeds | ✓ Diesel | ✓ Manual | ✓ 2.0L | ✓ 130 | ✓ | ✓ Pudsey | ✓ 78 | — (4.9 in dealerCardText) |

### Tail 5 (positions 18–22)

| # | listingId | title | price | mileage | year | dealer | fuel | trans | engine | bhp | logo | location | distance | dealRating |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 18 | 202604281936026 | ✓ | ✓ £31,188 | ✓ 33,089 | ✓ 2023 | ✓ Van National | ✓ Diesel | ✓ Manual | ✓ 2.0L | ✓ 130 | ✓ | ✓ STOKE-ON-TRENT | ✓ 136 | — (5.0 in dealerCardText) |
| 19 | 202603261026932 | ✓ | ✓ £34,667 | ✓ 33,000 | ✓ 2021 | ✓ Vanstar Wakefield | ✓ Diesel | ✓ Auto | ✓ 2.0L | ✓ 185 | ✓ | ✓ Knottingley | ✓ 83 | — (4.9 in dealerCardText) |
| 20 | 202603130677825 | ✓ | ✓ £28,427 | ✓ 70,000 | ✓ 2022 | ✓ Vanstar Leeds | ✓ Diesel | ✓ Auto | ✓ 2.0L | ✓ 130 | ✓ | ✓ Pudsey | ✓ 78 | — (4.9 in dealerCardText) |
| 21 | 202601219324264 | ✓ | ✓ £27,467 | ✓ 78,000 | ✓ 2022 | ✓ Vanstar Wakefield | ✓ Diesel | ✓ Auto | ✓ 2.0L | ✓ 130 | ✓ | ✓ Knottingley | ✓ 83 | — (4.9 in dealerCardText) |
| 22 | 202604111473972 | ✓ | ✓ £28,500 | ✓ 26,000 | ✓ 2021 | ✗ "Consett" (private seller — see bug 1) | ✓ Diesel | ✓ Auto | ✓ 2.0L | ✓ 130 | — (no logo, private seller — correct) | ✓ Consett | ✓ 18 | ◌ N/A (private seller) |

---

## Field-level pass rates (15 sampled)

| Field | Pass | Notes |
|---|---|---|
| title | 15/15 | Full derivative recovered from detail page in every case |
| price | 15/15 | All match docTitle / body excerpt |
| mileage | 15/15 | |
| year | 15/15 | |
| dealer | 14/15 | 1 mis-extraction on private-seller listing (#22) |
| fuel | 15/15 | All "Diesel" — original cycle-1 bug stays fixed |
| transmission | 15/15 | |
| engineSize | 15/15 | All 2.0L |
| bhp | 12/15 | 2 omissions where bhp is in title only and Overview lacks it; 1 listing genuinely has no bhp anywhere |
| sellerLogoUrl | 14/15 | 1 missing on private-seller listing (correct — no logo to extract) |
| location | 15/15 | |
| distance | 15/15 | |
| dealRating | 0/15 | **NOT EXTRACTED on any listing** — see bug 2 |

---

## NEW bugs found (not seen on prior audits)

### Bug 1 — Private-seller dealer extraction falls back to location (1/22, listing #22)

**Listing:** `202604111473972` — Consett, private seller
**Extracted dealer:** `"Consett"`
**Reality:** No dealer (`dealerCardText: null`, `hasSellerLogo: false`, body says `"Private seller\nConsett - 18 miles away"`)
**Fix suggestion:** When `dealerCardText` is null AND body shows "Private seller", set `dealer: "Private seller"` (or null) and skip logo. Currently the extractor seems to grab the location word as the dealer name.

This is a **new failure mode** — none of the 21 trade listings have it; only the 1 private seller. So very low blast radius (private listings are typically <10% of inventory) but worth fixing because "dealer = a town name" will pollute downstream dealer-aggregation and trust-rank features.

### Bug 2 — `dealRating` never extracted (0/15 sampled, dealRatingCandidates always empty)

Every single sampled listing has `"dealRatingCandidates": []` and no `dealRating` field on the extracted record, **even though** the dealer card visibly contains the rating:
- Listing 1 dealerCardText: `"From Vanstar Wakefield\n\nKnottingley\n83 miles away\n4.9"` → 4.9 right there
- Listing 9 dealerCardText: `"From David Spear Commercials Ltd\n\nTredegar\n229 miles away"` (no rating in card text — appears in body excerpt as `"5.0"`)
- DOM has `data-testid="seller-rating"` containing the number (visible in the dealerCardHtml for most listings)

**Root cause hypothesis:** The extractor is looking for a class/selector that no longer matches. The current AT DOM exposes seller rating via `<a data-testid="seller-rating" aria-label="Seller rating of 4.9 - read their reviews">4.9</a>`. Reading either `aria-label` (regex `Seller rating of ([\d.]+)`) or the text content of `[data-testid="seller-rating"]` would fix it.

This is **systematic on this dataset** (0/22 ratings extracted) but the field was already weak in earlier audits, so calling it as a bug confirmation rather than a regression. Worth adding a fix to cycle-2.

### Bug 3 (minor) — `bhp` omitted when present only in title (12/15 = 80%)

Listings 12 and 16 have `bhp: 130` in their derivative title but the extracted record has no `bhp` field. The Overview block on AT detail pages doesn't always show bhp (the dealer Description often does, in copy like "130 BHP" or "(130 ps)"). The extractor seems to only pull bhp from a structured field. Suggest adding a regex pass over title + bodyTextExcerpt for `(\d{2,3})\s*(?:bhp|ps|hp)\b` as a fallback.

This isn't catastrophic — 12/15 still get bhp — but a low-effort 100% improvement.

---

## Other observations

- **"docTitle"** consistently exposes year + colour + price + city + region in a clean format — `2023 White Ford Tourneo Custom for sale for £25,799 in SUNDERLAND, DURHAM`. Could be parsed as a cross-check / extra colour field if useful.
- **Page-capture coverage is high.** The `pageCapture` block has all the raw evidence needed for dealRating and dealer-type detection — the bugs above are pure extractor logic, not missing data.
- **No fuel-type ambiguity** despite some listings being MHEV (mild hybrid) variants — listings 12, 14, 15 have "MHEV" in their title and were correctly classified as Diesel (which is right — these are diesel mild hybrids). This is actually a notable robustness win.
- **Location of one listing has weird casing** ("STOKE-ON-TRENT" all-caps) — copied from search-result text. Body excerpt has "Stoke-on-trent". Cosmetic only.

---

## Summary

Cycle-1 fixes hold solid on this dataset:
- **Diesel detection: 22/22 (100%)** — was the major v1 bug; fully resolved on van/minibus inventory.
- **Dealer extraction: 21/22 (95%)** — only the lone private-seller listing fails.
- **Title with derivative: 22/22 (100%)** — `titleRecoveredFromDetail: true` on every listing.
- **No cross-make leakage.**

New bugs to file for cycle-2:
1. Private-seller dealer fallback grabs location text instead of "Private seller" / null.
2. `dealRating` never extracted despite being in DOM (`data-testid="seller-rating"` aria-label).
3. `bhp` not pulled from title/description when absent from Overview block (~20% miss rate).
