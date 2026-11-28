# LB-40 · Top bar: base picker, names, import/export, download, undo/redo

**Wave 3 · Sonnet · Depends on: LB-32**

## Goal

Everything in the top bar of the wireframe, wired to store actions.

## Read

- Spec: *UI spec → Top bar*, *Output generation → Validation before download*.
- Wireframe: `docs/design/diagrams/wireframe.svg`.
- Plan README: store contract; UI ownership table.

## Owns

`src/ui/TopBar.tsx`, `src/ui/BasePicker.tsx`, `src/ui/DownloadDialog.tsx`, `src/ui/useShortcuts.ts`,
`src/ui/TopBar.itest.tsx`, `src/ui/BasePicker.itest.tsx`, `src/ui/DownloadDialog.itest.tsx`.

## Behavior

- **BasePicker:** a select of `listBaseLineups()` (US first) plus "From URL…" (text prompt → `{kind:"url"}`)
  and "Upload…" (file input → parse with `LineupSchema` → `{kind:"embedded"}`). Shows package, date and
  channel count of the current base. Changing base when `recipe.ops.length > 0` asks
  "Replay N edits on the new base? Edits that no longer fit will be listed under Needs attention." →
  `changeBase(ref)`.
- **Package name** and **output file name** inputs → `setMeta`. File name shows an inline error when it
  fails `FILE_NAME_RE` (same message as LB-13's `BAD_FILE_NAME`).
- **Import recipe** (file input) → `importRecipe(text)`; on error show it in an alert region; state unchanged.
- **Export recipe** → download `exportRecipeText()` as `<fileName without _lineup.json>.lineup-recipe.json`.
- **Download lineup:** if `derived.validation.errors` is non-empty, open `DownloadDialog` listing errors
  (download disabled) and warnings. If only warnings, show them with "Download anyway". Download uses a
  `Blob` + object URL named `meta.fileName`, content `JSON.stringify(exported, null, 2) + "\n"`.
  "Copy JSON" copies the same text via `navigator.clipboard.writeText` and shows "Copied".
- **Undo / Redo** buttons bound to `canUndo` / `canRedo`. `useShortcuts`: `Ctrl+Z` / `Cmd+Z` undo,
  `Ctrl+Shift+Z` / `Cmd+Shift+Z` redo; ignored while focus is in an input, textarea or contenteditable.
- Accessible: every control has a label; dialogs trap focus and close on Esc.

## Tests (acceptance, Testing Library + MSW)

- Picker lists US files first; selecting one with existing ops shows the replay confirm.
- Upload a fixture file → embedded base, channel count shown.
- Invalid file name shows the error; valid clears it.
- Import garbage → error text visible, store recipe unchanged.
- Download blocked with an empty category (error listed); allowed with only a duplicate-number warning.
- Ctrl+Z undoes; Ctrl+Z inside the file-name input does not.

## Out of scope

Board, drawer, start screen, status chips.
