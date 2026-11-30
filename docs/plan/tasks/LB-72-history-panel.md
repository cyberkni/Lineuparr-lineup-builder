# LB-72 · Edit history panel: remove or change any op

**Wave 8c · Sonnet · Depends on: LB-69 (and LB-70 merged, so the board is final)**

## Goal

[ADR 0002](../../decisions/0002-change-confirmation-ux.md) step 5, option B. The recipe is already an
ordered list of ops replayed on the base, which works like the feature history in a parametric CAD tool.
Show that list so the user can remove or change any step, not only the most recent one. Steps that later
ops depend on get the same "needs attention" treatment CAD tools give a broken feature.

## Read

- ADR 0002.
- Plan README: *Frozen contracts → Store* (`removeOps`, `replaceOp`) and *Frozen contracts → Ops*
  (`applyOps` returns `stale`), *Frozen contracts → UI styling hooks* (the new `HistoryPanel` root),
  *Wave 3 findings → Persistence UX (LB-43)*.
- Code: `src/ui/NeedsAttention.tsx` (`describeOp`, `categoryOf`, `RetargetForm`), `src/ui/App.tsx`,
  `src/core/recipe/apply.ts`, `src/core/recipe/locate.ts`, `src/state/derive.ts` (how `derived.stale` is
  built).

## Owns

New `src/ui/HistoryPanel.tsx`, `src/ui/describeOp.ts`, `src/ui/history.itest.tsx`,
`e2e/history.spec.ts`, `src/core/recipe/preview.ts`, `src/core/recipe/preview.test.ts`.
Edits: `src/ui/NeedsAttention.tsx` (only to import `describeOp` / `categoryOf` from the new module),
`src/ui/App.tsx` (mount the panel; owner grant for this card), `src/ui/layout.css` (one new block).

Do not edit `LineupBoard.tsx`, `CategorySection.tsx`, `UndoRow.tsx` or the store (LB-71 is in the same
wave).

## Behavior

**Core helper.** `newlyStale(base: WorkingLineup, ops: Op[], remove: number[]): number[]` in
`preview.ts`. It returns the indices **in the original `ops`** of ops that apply cleanly now but would be
stale once the `remove` indices are taken out. Use `applyOps` twice and map the indices back. Pure, and
100 % branch coverage.

**Shared text.** Move `describeOp` and `categoryOf` out of `NeedsAttention.tsx` into `src/ui/describeOp.ts`
without changing them. `NeedsAttention.tsx` imports them, and its tests pass unchanged.

**Panel.**

- `App.tsx` mounts `<HistoryPanel />` right after `<NeedsAttention />`.
- Root `<section data-testid="HistoryPanel">`. Per *UI styling hooks*, it renders with `hidden` when
  `recipe.ops` is empty, never `null`.
- Inside, a `<details>` with the summary `Edit history (<n> steps)`, closed by default.
- It lists `recipe.ops` **newest first**: step number (`index + 1`), then `describeOp(op)`. A stale op (its
  index is in `derived.stale`) has a `Needs attention` chip with the stale reason as its `title`.
- It shows 50 rows, then a `Show all <n>` button.
- Help line: "Removing a step replays the rest. Saved recipes merge some steps, so this list can be
  shorter after a reload."

**Remove a step.**

- Each row has a **Remove step** button, accessible name `Remove step <k>: <description>`.
- If `newlyStale(base, ops, [i])` is empty, it calls `removeOps([i])` at once.
- Otherwise the row expands in place: `Removing this makes <m> later steps need attention.`, with
  **Remove anyway** and **Cancel**. No modal. The later steps it names are listed by step number.

**Change a step.**

- An **Edit** button appears only for two kinds:
  - `removeCategory`: a select with "Delete channels", then every current base category, writing
    `replaceOp(i, { ...op, channels })`;
  - `renameCategory`: a text input for `to`, validated like board rename (not empty, not an existing
    category name), saved on Enter or blur.
- Every other kind is remove-only in this card.

**Regions and metadata** are not ops and do not appear. The panel says nothing about them.

**Styling.** Add one `layout.css` block for `[data-testid="HistoryPanel"]`: a compact list, the step number
in a muted mono column, and the stale chip reusing `.chip`'s look. No positional or sibling selectors.

## Tests (acceptance)

- `preview.test.ts`:
  - removing a rename that a later move depends on returns the move's index;
  - removing an independent op returns `[]`;
  - ops that are already stale are never returned;
  - removing several indices at once works;
  - indices map back to the original list.
- `history.itest.tsx` (real store):
  - the panel is hidden with no ops;
  - after three edits it lists them newest first, with the right text;
  - removing an independent step calls `removeOps` once and the board updates;
  - removing a depended-on step shows the inline warning naming the later step, Cancel changes nothing,
    and **Remove anyway** removes it and that later step is then in `derived.stale` with the chip shown;
  - editing a `removeCategory` to move into another category puts the channels there;
  - editing a rename to a duplicate name shows the error and changes nothing;
  - 60 ops show 50 rows and `Show all 60`.
- `e2e/history.spec.ts`: on a fixture board, delete two categories and rename a third. Open **Edit
  history**, remove the first delete step, and that category is back on the board. The downloaded lineup
  matches one made by doing only the other two edits (except `date`).
- `NeedsAttention` and `persistence.itest.tsx` tests pass unchanged.

## Out of scope

Edit UIs for channel ops (the stale Retarget form in *Needs attention* covers broken ones). Grouping
batch ops (Remove Spanish, bulk moves) into one entry. That needs a recipe schema field: if you think it
is needed, report it under "Blocked / contract change needed". Reordering steps.
