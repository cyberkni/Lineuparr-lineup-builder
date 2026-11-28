# LB-31 · Property-based invariants + named core regressions

**Wave 2 · Sonnet · Depends on: LB-12, LB-13, LB-14, LB-20**

## Goal

Randomized tests for the core invariants, and one auditable file that maps every non-region item in
the spec's "Tricky behaviors" list to a named test.

## Read

- Spec: *Testing strategy → Invariants*, *Tricky behaviors*, *Golden files* (base + edits).
- Plan README: contracts for ops, export, validate, recipe IO.

## Owns

`src/core/test/arbitraries.ts`, `src/core/invariants.test.ts`, `src/core/regressions.test.ts`,
`tests/goldens/base-plus-edits.json`.

## Steps

1. `arbitraries.ts`: fast-check arbitraries that, given a `WorkingLineup`, generate ops that mostly
   (≈ 80 %) reference existing categories/channels and sometimes random names, including unicode
   (en dash, accented letters) and duplicates. Sequence length 0–40.
2. `invariants.test.ts` (both fixture bases, `numRuns: 200`, fixed seed printed on failure):
   - `applyOps` never throws.
   - Exporting the result (`assembleLineup` with no regions) then `validateLineup` yields **no errors
     other than `EMPTY_CATEGORY`** (random ops legitimately create empty categories); after removing
     empty categories, zero errors.
   - `applyOps(base, compactOps(base, ops))` deep-equals `applyOps(base, ops)` (lineup and the set of stale ops
     by op content).
   - Recipe round trip: `parseRecipe(serializeRecipe(r))` then apply + export → byte-identical JSON
     to the original export (with a fixed `today`).
   - Channels untouched by any op come out field-for-field identical, including unknown fields.
3. `regressions.test.ts`: one `it()` per spec item, named with the item's text, for: rename chain
   compaction and rename-back removal; copy then rename/move original; move into a category that already
   has that name (blocked: stale `duplicate name in target`); removeCategory moveTo without doubling;
   stale on upstream drop with later ops applying; number ranges and unknown fields pass through;
   unicode category names through recipe, localStorage (fake Storage) and export; export order
   deterministic; corrupt and older-schema recipe import returns a readable error.
   It is fine for these to overlap with LB-12/13/14/20 unit tests; this file is the checklist.
4. **Base + edits golden:** a fixed 12-op recipe on `US_Verizon-FIOS-All-11743` (rename, add, copy,
   move, remove channel, remove category with moveTo, reorder) → `tests/goldens/base-plus-edits.json`.

## Acceptance

All tests pass in < 30 s locally. `npm run coverage` shows `src/core/recipe/**` and `src/core/export/**`
at ≥ 90 % lines and branches (LB-55 enforces it globally later; report the numbers now).

## Out of scope

Region pipeline invariants (LB-30 owns determinism there).
