# 0002 · Change confirmation: undo in place instead of confirm dialogs

Status: accepted, 2026-12-01 (proposed 2026-11-30). Implemented by Wave 8 (LB-68 to LB-72, see the
[plan](../plan/README.md#task-index)).

## Context

The owner reported that deleting a category is hard to confirm. The confirmation dialog appears at the very
bottom of the page, far below the 🗑 button, on every real base lineup.

What the code does today (checked on `6e67be1`):

- **The dialog is placed in the page, not over it.** `CategoryDialogs.tsx` wraps all three category dialogs
  (Add, Delete, Remove Spanish) in a private `Shell`. `Shell` renders a plain `<div role="dialog">` with no
  backdrop. `LineupBoard.tsx` renders it after the bottom toolbar, so it lands under the last category. On
  a base with dozens of categories and hundreds of channels, that is thousands of pixels from the button.
- **This is a bug, not a design choice.** `layout.css` has a fixed `.modal-backdrop` overlay, and
  `DownloadDialog.tsx` exports a `Modal` that uses it, moves focus in, traps Tab, closes on Esc and returns
  focus. The category dialogs never used it. They say `aria-modal="true"`, but nothing behind them is
  inert and focus never moves. The Add dialog's `autoFocus` input makes the page jump to the bottom.
- **The data model is already a feature history.** A recipe is an ordered list of ops replayed on the
  base (`recipe.ops`). An op whose target is gone is marked stale, skipped, and listed in *Needs
  attention*, which can already drop or retarget one op by index (`dropStaleOp`, `retargetStaleOp`) and
  describe it in words (`describeOp` in `NeedsAttention.tsx`).
- **Undo is a snapshot stack.** It holds up to 100 recipe snapshots in memory (plan decision 3). It is lost
  on reload and only steps back through the most recent changes in order.
- **Removing a channel has no confirmation and no feedback.** The row just disappears, so the app already
  treats some deletes as instant.

The real problem has two parts. The confirmation is not where the user is looking, and a confirmation for
an action that is easy to reverse is friction. Trimming a base lineup means deleting many categories, so
that friction adds up.

## Options

| | A. Confirm popover anchored to the button | B. Apply now; editable history panel | C. Undo row in place (chosen) |
| --- | --- | --- | --- |
| What the user sees | A small box next to 🗑 with the delete/move choice and **Delete** | The category disappears. A history panel lists every op, each one deletable or editable | The category is replaced, where it was, by a slim row: `Sports deleted · 42 channels [Undo] [Move channels to ▾] [×]` |
| Fixes "where is it?" | Yes | Partly: the panel is elsewhere on screen | Yes: the row is exactly where you clicked |
| Removes the extra click | No, one confirm per delete | Yes | Yes |
| Undo after other edits | Only through the snapshot stack, in order | Yes, any op | Yes, that one op |
| Survives a reload | n/a | Yes, it reads `recipe.ops` | No (the rows are session-only), but B covers it later |
| Build cost | Positioning: CSS anchor positioning (uneven browser support) or a new dependency like floating-ui, which plan decision 8 forbids. The anchor can scroll away while the box is open | New panel, an edit UI per op kind, grouping for batches, a preview of later ops that would go stale | One row component and two general store actions. No positioning, no new dependency |
| Fits the model | Neutral | Very well | Very well: Undo removes one op, and the move choice replaces it |

Notes on each:

- **A** is a real improvement over today and is the smallest change in look. But it keeps a confirm step on
  every delete and needs positioning work the stack cannot do cleanly. Rejected.
- **B** is the right long-term model, because the recipe already *is* a parametric history, and stale
  handling is already the "broken feature" state CAD tools show. It is too much to build just to fix this
  report. Adopted as a later phase, sharing C's store actions.
- **C** puts the feedback where attention already is, deletes without asking, and still offers the
  delete-or-move choice after the fact. Undo targets one op rather than "the last change", so it keeps
  working after other edits.

## Decision

Do all three steps below, in this order. Each step ships on its own.

1. **Fix the bug (LB-68).** The category dialogs use the existing `Modal`, so they float over the page with
   a backdrop, take focus and give it back. Add and Remove Spanish keep a dialog after step 2, so this is
   needed anyway.
2. **Op-addressed store actions (LB-69).** Add `removeOps(indices)` and `replaceOp(index, op)` as general
   versions of `dropStaleOp` / `retargetStaleOp`, which become aliases. Each call is one undo step. Add a
   pure `lastIndexOfOp(ops, op)` so the UI can find an op again after other edits shift indices.
3. **Undo row for category delete (LB-70).** 🗑 deletes immediately with `channels: "delete"`, the current
   default. A row takes the category's place with **Undo**, **Move channels to ▾** and **×**. Focus moves to
   **Undo**, and the row is a polite live region. The Delete dialog is removed. **Remove Spanish keeps its
   confirm dialog**, because the user has not seen which categories match. After it is confirmed, each
   removed category gets its own undo row, so "remove all Spanish but keep one" is a single click.
4. **Undo row for channel removal (LB-71).** The row menu's **Remove** and the bulk **Remove** get the
   same treatment, with one row at the top of each affected category.
5. **History panel (LB-72), option B.** A collapsible "Edit history" panel lists `recipe.ops` newest first,
   using `describeOp`. Any op can be removed. Before a removal that would make later ops stale, an inline
   confirm names how many. A `removeCategory` op can switch between delete and move, and a
   `renameCategory` op can change its new name. Stale ops are flagged.

### Rules for undo rows

- A row holds the op *value*, not an index. Its actions find the op with `lastIndexOfOp`. If the op is no
  longer in `recipe.ops` (the global Undo removed it, or a recipe was imported), the row disappears.
- Rows are board-local state. They are not persisted, and opening a different base or recipe clears them.
  They stay until the user acts on them or dismisses them; they do not time out (WCAG 2.2.1).
- Ctrl+Z is unchanged. It still steps the snapshot stack, which fits because a row's op is usually the
  latest change.

## Consequences

- One fewer click per category delete, and the result appears where the user is looking.
- `delete-category.itest.tsx`, `board.itest.tsx` and `e2e/delete-category.spec.ts` drive the dialog
  today. LB-70 rewrites those parts to drive the undo row, and the same three outcomes are still proven:
  the category leaves the board, the export and the recipe.
- Undo-by-op can leave later ops stale, for example if a category of the same name was added in the
  meantime. That is the existing stale path, shown in *Needs attention*. It never fails silently.
- New styling hooks: test ids `UndoRow` and `HistoryPanel` (see the plan's *UI styling hooks*).
- The history panel shows ops as they are in the session. After a reload it shows the saved, compacted
  list (`compactOps` runs on save), which can have fewer entries. That is expected and noted in the panel's
  help text.
- Region and metadata edits are not ops, so they appear in neither undo rows nor the history panel. They
  keep the snapshot undo only.
