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

**Test set validation**: deferred to after rate limit replenishes (~22:10 UTC).


