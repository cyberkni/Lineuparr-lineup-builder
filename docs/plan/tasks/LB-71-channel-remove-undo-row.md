# LB-71 · Channel remove: undo row per category

**Wave 8c · Sonnet · Depends on: LB-70**

## Goal

[ADR 0002](../../decisions/0002-change-confirmation-ux.md) step 4. Removing channels, from a row's menu or
from the bulk bar, gives no feedback today: the rows just vanish. Show an undo row at the top of each
affected category, using LB-70's `UndoRow`.

```
Removed 3 channels from Sports   [Undo]  [×]
```

## Read

- ADR 0002 (*Rules for undo rows*), LB-70's card and its merged code (`UndoRow.tsx`, the row state in
  `LineupBoard.tsx`).
- Code: `src/ui/LineupBoard.tsx` (`onRemove` on `ChannelRow` and `BulkBar`), `src/ui/CategorySection.tsx`,
  `src/ui/VirtualRows.tsx` (read only), `src/ui/dnd.itest.tsx` (bulk remove tests).

## Owns

`src/ui/LineupBoard.tsx`, `src/ui/CategorySection.tsx`, `src/ui/UndoRow.tsx`; new
`src/ui/channel-undo.itest.tsx`.

## Behavior

- `CategorySection` gets an optional `notice?: ReactNode` prop. It renders right under the header, outside
  the `<ul>` and outside the virtual scroll wrapper, and it shows even when the section is collapsed.
- One remove action makes one undo row **per source category**. The row holds that category's
  `removeChannel` op values from this action.
  - A single **Remove** from a row menu: `Removed "<channel>" from <cat>`.
  - A bulk **Remove**: `Removed <N channels> from <cat>`, in each affected category.
- **Undo** (`Undo remove in <cat>`): find each op with `lastIndexOfOp` and call `removeOps` once with all
  the found indices (one undo step). Ops that are no longer there are skipped. If none are left, the row
  just goes away.
- A newer remove in the same category replaces that category's row. The older ops stay removed, and the
  global Undo still covers them.
- Same lifetime rules as LB-70: the row disappears when none of its ops are left in `recipe.ops`, and all
  rows are cleared when the base changes. Focus moves to the row's **Undo** for a single remove only. For
  a bulk remove, focus stays where it is, and the live region announces each row.
- If the source category is deleted later, its channel undo rows go with it.

## Tests (acceptance)

`channel-undo.itest.tsx` (real store):

- a single Remove shows the row in that category, and Undo puts the channel back at its index;
- a bulk remove across two categories shows two rows, and undoing one restores only that category's
  channels;
- a collapsed category still shows its row;
- in a virtualized category (over `VIRTUAL_THRESHOLD` rows), the row renders outside the scroll wrapper;
- the global Undo removes the row;
- a second remove in the same category replaces the row.

Existing `board.itest.tsx` and `dnd.itest.tsx` tests pass unchanged. If one breaks only because a new
`role="status"` element shows up, fix the query in your own new tests, not the old test, and report it.

## Out of scope

Copy and move operations (they are visible on the board already). The history panel (LB-72).
