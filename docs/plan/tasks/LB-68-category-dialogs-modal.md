# LB-68 · Category dialogs float over the page (use the shared `Modal`)

**Wave 8a · Haiku · Depends on: LB-40, LB-41**

## Goal

Fix the bug in [ADR 0002](../../decisions/0002-change-confirmation-ux.md): the Add, Delete and Remove
Spanish dialogs render in the page flow after the bottom toolbar, so they show up under the last category,
far from the button that opened them. `DownloadDialog.tsx` already exports a `Modal` that does it right:
fixed backdrop, focus moves in, Tab is trapped, Esc closes, focus returns on close. Use it.

## Read

- ADR 0002, *Context*.
- Plan README: *Frozen contracts → UI styling hooks* (`modal-backdrop`, `role="dialog"`), *Wave 3 findings →
  Top bar* (`Modal` is an export of `DownloadDialog.tsx`).
- Code: `src/ui/CategoryDialogs.tsx`, `src/ui/DownloadDialog.tsx` (`Modal`), `src/ui/LineupBoard.tsx`
  (where the dialogs render), `src/ui/board.itest.tsx` (existing dialog tests), `e2e/layout.spec.ts`
  (the download dialog viewport test to copy).

## Owns

`src/ui/CategoryDialogs.tsx`; new `src/ui/category-dialogs.itest.tsx`; new `e2e/category-dialogs.spec.ts`.

Do not edit `DownloadDialog.tsx`, `LineupBoard.tsx`, `layout.css` or `board.itest.tsx`.
`board.itest.tsx` must keep passing unchanged.

## Behavior

- `Shell` renders through `Modal` (`label` = the dialog title, `onClose` = `onCancel`). Keep the `h2`,
  every `data-testid` (`add-category-dialog`, `delete-category-dialog`, `remove-spanish-dialog`), every
  label and every button name. Put the `data-testid` on an element inside the `role="dialog"` element, or
  on the dialog itself if `Modal` can pass it through without editing `DownloadDialog.tsx`. Pick one and
  say which in your report.
- Remove `Shell`'s own document-level Escape listener: `Modal` handles Esc. Esc must close exactly once
  and call `onCancel` once.
- Clicking the backdrop does nothing (same as the download dialog).
- Focus: the Add dialog focuses its name input (keep `autoFocus` or rely on `Modal`'s first-focusable;
  either is fine, but it must not scroll the page). Delete focuses its first radio. Remove Spanish focuses
  its confirm button. On close, focus returns to the button that opened the dialog.

## Tests (acceptance)

`src/ui/category-dialogs.itest.tsx` (render `LineupBoard` over the real store, as `board.itest.tsx` does):

- For each of Add (top), Delete and Remove Spanish: the `role="dialog"` element is inside an element with
  class `modal-backdrop`; focus is inside the dialog after opening; Tab from the last control wraps to the
  first; Esc closes it, calls `onCancel` once (no op applied), and focus is back on the opening button.

`e2e/category-dialogs.spec.ts` (fixture base via `mockUpstream` + `startBoard`, viewport 1280×800):

- Click `Delete <first category>`. The dialog's bounding box is fully inside the viewport, and
  `window.scrollY` is unchanged from before the click.
- Same for **+ Add category** (top) and **Remove Spanish categories**.
- Scroll to the last category and click its 🗑: the dialog is still inside the viewport.

This spec must fail on `main` before the change. Say so in your report, with the failing assertion.

## Out of scope

Removing the Delete dialog (LB-70). Any styling change: `.modal-backdrop` and `[role="dialog"]` are
already styled.
