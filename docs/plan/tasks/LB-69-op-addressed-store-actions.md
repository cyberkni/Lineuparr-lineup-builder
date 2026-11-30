# LB-69 · Op-addressed store actions: `removeOps`, `replaceOp`, `lastIndexOfOp`

**Wave 8a · Sonnet · Depends on: LB-32, LB-43**

## Goal

Give the UI a way to undo or change **one specific op** in `recipe.ops`, not just "the last change".
The undo rows (LB-70, LB-71) and the history panel (LB-72) build on this. See
[ADR 0002](../../decisions/0002-change-confirmation-ux.md), *Decision* step 2.

`dropStaleOp(index)` and `retargetStaleOp(index, op)` already do this for stale ops. This card makes the
general versions and turns those two into aliases.

## Read

- ADR 0002.
- Plan README: *Frozen contracts → Store* (the `removeOps` / `replaceOp` lines, added for this card) and
  *Frozen contracts → Ops*; decision 3 (undo stores recipe snapshots).
- Code: `src/state/store.ts` (`change`, `dropStaleOp`, `retargetStaleOp`), `src/state/store.test.ts`,
  `src/core/stubs.test.ts`, `src/core/recipe/compact.ts` (`sameRef`, for how refs compare).

## Owns

`src/state/store.ts`, `src/state/store.test.ts`, `src/core/stubs.test.ts`; new
`src/core/recipe/locate.ts` and `src/core/recipe/locate.test.ts`.

This is an **additive contract change**: add the two actions and the one function below. Do not change
any existing action's signature or behavior.

## Behavior

- **`lastIndexOfOp(ops: Op[], op: Op): number`** in `src/core/recipe/locate.ts`. It returns the highest
  index `i` where `ops[i]` deep-equals `op`, or `-1`. Deep-equal ignores key order and treats a missing
  optional field the same as `undefined` (`{ ch: { cat, name } }` equals
  `{ ch: { cat, name, number: undefined } }`). Numbers and numeric strings in `number` are **not** equal,
  because ops store what the user picked. Pure, no React, 100 % branch coverage.
- **`removeOps(indices: number[]): void`** on `AppState`. It removes every listed index from
  `recipe.ops` as **one** undo step. Out-of-range and duplicate indices are ignored. If nothing valid
  remains, it is a no-op (no undo step, `canUndo` unchanged).
- **`replaceOp(index: number, op: Op): void`** on `AppState`. It replaces `recipe.ops[index]` as one undo
  step. It is a no-op when the index is out of range or the new op deep-equals the old one.
- `dropStaleOp(i)` becomes `removeOps([i])`, and `retargetStaleOp(i, op)` becomes `replaceOp(i, op)`.
  Their existing tests must pass unchanged.
- Both new actions go through the existing `change()`, so autosave, `derived` and redo-clearing work as
  for every other edit.

## Tests (acceptance)

- `locate.test.ts`: found at the end, found in the middle with a later duplicate (returns the later one),
  not found, key order, `number: undefined` vs. missing, `1` vs `"1"`, every `Op` kind once.
- `store.test.ts`:
  - `removeOps([0, 2])` on three ops leaves the middle one, is one undo step, and undo restores all three;
  - `removeOps([])`, `removeOps([9])` and `removeOps([-1])` are no-ops with `canUndo` unchanged;
  - `removeOps([1, 1])` removes one op;
  - removing a `removeCategory` op brings the category back in `derived.lineup` at its original position;
  - removing an op that a later op depends on makes that later op stale in `derived.stale` (example:
    `renameCategory A→B`, then `moveChannel` into `B`; remove the rename);
  - `replaceOp` switches a `removeCategory` from `"delete"` to `{ moveTo }` and the channels appear in the
    target; replacing with an equal op is a no-op; one undo step;
  - redo is cleared after either action.
- `stubs.test.ts`: add `removeOps` and `replaceOp` to the list of store actions.

## Out of scope

Any UI. Changing `dropStaleOp` / `retargetStaleOp` callers in `NeedsAttention.tsx`.
