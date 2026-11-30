# LB-70 · Category delete: delete now, undo row in place

**Wave 8b · Sonnet · Depends on: LB-68, LB-69**

## Goal

Implement [ADR 0002](../../decisions/0002-change-confirmation-ux.md) step 3. Clicking 🗑 on a base
category deletes it right away. A slim **undo row** takes its place on the board, so the result appears
where the user clicked and there is no confirm step:

```
🗑 Sports deleted · 42 channels   [Undo]  [Move channels to ▾]  [×]
```

## Read

- ADR 0002, all of it (especially *Rules for undo rows*).
- Plan README: *Frozen contracts → Store* (`removeOps`, `replaceOp`), *Frozen contracts → UI styling hooks*
  (the new `UndoRow` test id), *Wave 3 findings → Board (LB-41)*.
- Code: `src/ui/LineupBoard.tsx` (the `entries` list, `dialog` state, `deleteDialog`),
  `src/ui/CategoryDialogs.tsx`, `src/ui/CategorySection.tsx` (the 🗑 button, read only),
  `src/core/recipe/locate.ts`, `src/ui/board.itest.tsx`, `src/ui/delete-category.itest.tsx`,
  `e2e/delete-category.spec.ts`, `e2e/layout.spec.ts`.

## Owns

`src/ui/LineupBoard.tsx`, `src/ui/CategoryDialogs.tsx`, `src/ui/layout.css` (one new block for the undo
row), `src/ui/board.itest.tsx`, `src/ui/delete-category.itest.tsx`, `e2e/delete-category.spec.ts`; new
`src/ui/UndoRow.tsx` and `src/ui/undo-row.itest.tsx`.

Do not edit `CategorySection.tsx` or the store.

## Behavior

**Delete.**

- 🗑 applies `{ op: "removeCategory", name, channels: "delete" }` at once through `applyOp`. That is the
  dialog's current default. Remove `DeleteCategoryDialog` and the `"delete"` dialog kind.
- The board adds an undo row with:
  - `op`: the op value, used to find it again with `lastIndexOfOp`;
  - `after`: the name of the base category just before the deleted one, or `null` if it was first;
  - `count`: how many channels it had.

**Where the row renders.** In the board's category list, straight after the base category named `after`
(or first, if `after` is `null` or that category no longer exists). Region categories never anchor a row.
Rows show while a search is active.

**Row contents.** `UndoRow` is a generic component: message, actions, dismiss. LB-71 reuses it.

- Root `<div data-testid="UndoRow" role="status" aria-live="polite">`.
- Text: `<name> deleted · <N channels>`, using `plural` from `states/format.ts`. After a move is chosen:
  `<name> deleted · <N channels> moved to <target>`.
- **Undo** (accessible name `Undo delete <name>`): `removeOps([lastIndexOfOp(recipe.ops, op)])`, then the
  row goes away. The category comes back at its old position (LB-69 tests this in the store).
- **Move channels to ▾**: a `<select>` labelled `Move channels of <name> to`. Its first option is
  "Delete channels", then every current base category. Picking one calls
  `replaceOp(index, { ...op, channels: "delete" | { moveTo } })`, and the row keeps the new op value.
- **×** (accessible name `Dismiss`) removes the row and changes nothing else.
- When a row appears, focus moves to its **Undo** button.

**Lifetime.**

- On every render, drop the rows whose op is no longer in `recipe.ops` (`lastIndexOfOp` is `-1`). For
  example, the global Undo removed it, or a recipe was imported.
- Drop all rows when `useStore(s => s.base)` changes identity (a new base or recipe was opened).
- Rows are never persisted and never time out.

**Remove Spanish** keeps its confirm dialog, now a real modal after LB-68. After it is confirmed, the
existing `applyOps` batch runs as before, and each removed category gets its own undo row. Undoing one
brings back only that category: one `removeOps` call, one undo step.

**Styling.** Add one `layout.css` block that selects `[data-testid="UndoRow"]` and its buttons and select.
Use a muted surface with a dashed border, about one header high, and a flex row that wraps at 375 px.
Follow *UI styling hooks*: no positional or sibling selectors.

## Tests (acceptance)

Rewrite the dialog-driven tests so the same outcomes are proven through the row:

- `board.itest.tsx`: "delete with Delete N channels" becomes "🗑 emits one removeCategory delete op, and
  an undo row shows". "Move them to" becomes "pick a target in the row's select → `replaceOp` with
  `{ moveTo }`". "Cancel emits nothing" becomes "Dismiss changes nothing". The Remove Spanish test still
  confirms through the dialog, and now also expects one row per removed category.
- `delete-category.itest.tsx` (real store): keep every outcome. The category leaves the board, the
  export and the recipe; Move appends its channels to the target; replay; the add-then-delete compaction.
  Drive them through 🗑 and the row. "Cancel" becomes **Undo from the row**: the board, the export and
  `recipe.ops` are back to before. Keep the global undo/redo test.
- `undo-row.itest.tsx`:
  - the row renders right after the previous base category, or first if the deleted one was first;
  - focus lands on **Undo**;
  - Undo after another, unrelated edit still restores the category, and leaves the other edit in place;
  - the global Undo (store `undo()`) removes the row;
  - two deletes give two rows, and each Undo restores only its own category;
  - switching to Move and then back to "Delete channels" leaves a `channels: "delete"` op;
  - Remove Spanish with two matches gives two rows, and undoing one leaves the other deleted;
  - `startFromBase` clears all rows.
- `e2e/delete-category.spec.ts`: 🗑 (no dialog) → the section is gone and an `UndoRow` is visible inside
  the viewport, with no scroll; the download and recipe checks stay as they are. Add one case: Undo →
  the section is back and the downloaded lineup equals the original except `date`.

## Out of scope

Channel removal (LB-71). The history panel (LB-72). Changing Ctrl+Z.
