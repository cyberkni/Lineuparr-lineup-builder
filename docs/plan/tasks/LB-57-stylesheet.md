# LB-57 · Base stylesheet: layout, theme and component styles (CSS only)

**Wave 4 · Sonnet · Depends on: all of Wave 3**

## Goal

Make the app look like the wireframe. After Wave 3 the UI works but is unstyled: one long column, about
7,000 px tall for US Verizon FIOS (plan README *Wave 3 findings*). This card styles it **without
touching any component**, so it can run in parallel with LB-50 and LB-56, which edit components.

## Read

- Wireframe: `docs/design/diagrams/wireframe.svg` (the layout target).
- Spec: *UI spec* (Top bar, Lineup board, Regions drawer, Persistence).
- Plan README: *Frozen contracts → UI styling hooks* (the selectors you may rely on), *Wave 3 findings*.
- Every merged component under `src/ui/` (read only), to learn the markup the hooks sit on.

## Owns

`src/ui/layout.css` (taken over from LB-01 for this wave; `main.tsx` already imports it),
`e2e/layout.spec.ts`.

You may not edit any `.tsx` / `.ts` file. If a style needs a hook that does not exist (a class, a data
attribute, a wrapper), do not add it: write it under "Blocked / contract change needed" with the exact
attribute you would want, and style what you can without it.

## Rules

- **Selectors** only from *UI styling hooks*: element and ARIA selectors (`role=…`, `aria-*`,
  `[hidden]`, `:disabled`, `:focus-visible`), the existing classes (`app`, `app-body`, `chip`,
  `modal-backdrop`), `data-testid` (exact or prefix, e.g. `[data-testid^="category-"]`) and the listed
  `data-*` state attributes. Prefer roots and state attributes over deep descendant chains, since LB-50
  restructures the board's inner markup in the same wave.
- **`[hidden]` must win.** Start the file with `[hidden] { display: none !important; }`. Components
  hide themselves with the `hidden` attribute (LB-43), and a `display` rule on a test-id selector would
  otherwise show them.
- **No external assets:** no web fonts, images, icon fonts or CSS frameworks (offline-first, perf budget).
  System font stack. Plain CSS (custom properties, grid, flex, `position: sticky`); no preprocessors.
- **Theme:** colours as custom properties on `:root`, redefined under
  `@media (prefers-color-scheme: dark)`. Text and controls meet WCAG AA contrast in both. Every
  interactive element has a visible `:focus-visible` ring.
- Respect `@media (prefers-reduced-motion: reduce)` (no transitions).

## Layout and look

- **≥ 1024 px wide:** top bar (`TopBar`) sticky at the top, controls on one wrapping row; status chips,
  banner and Needs attention below it, full width. Board left, drawer right (the existing
  `.app-body` grid); the drawer is `position: sticky` under the top bar with its own scroll
  (`max-height` of the remaining viewport, `overflow: auto`).
- **< 1024 px:** one column, drawer below the board. **No horizontal page scroll at 375 px**: wide content
  (the station table) scrolls inside its own container.
- **Board:** each category (`[data-testid^="category-"]`) is a card with its header on one line (name,
  count, buttons). Region categories (`[data-region="true"]`) are visually distinct (tinted border or
  background; the 📍 is already in the text). Channel rows are compact single lines with the number in
  `font-variant-numeric: tabular-nums` and a fixed width. `[data-highlighted="true"]` rows are clearly
  highlighted. Row menus (`role="menu"`) render as a popover over the rows, not inline.
- **LB-50 state hooks** (styled now, set by LB-50 in this wave): `[data-selected="true"]` rows,
  `[data-dragging="true"]` row (lifted look), `[data-drop="ok"]` / `[data-drop="refused"]` on a category
  section during a drag (refused: red border and `cursor: not-allowed`), and `[data-testid="BulkBar"]`
  as a bar fixed or sticky at the bottom of the viewport.
- **Drawer:** region cards (`[data-testid="RegionCard"]`) as cards; the station table
  (`[data-testid="StationTable"]`) compact, with a horizontally scrolling wrapper if needed.
- **Dialogs:** `.modal-backdrop` covers the viewport; `role="dialog"` centred, max width ~560 px,
  scrolls inside when tall.
- **Messages:** `role="alert"` in the error colour; `role="status"` and `role="note"` muted;
  `BaseUpdatedBanner` and `NeedsAttention` (when not `hidden`) in a warning style; `.chip` as pills.
- **StartScreen:** centred, the two cards side by side ≥ 768 px, stacked below; the base list scrolls
  inside its card.

## Tests (acceptance) — `e2e/layout.spec.ts`

Self-contained: like LB-53's docker smoke, it does **not** use LB-51's helper (same wave). In the spec,
`page.route` serves `tests/fixtures/` for `api.github.com` (contents, commits),
`raw.githubusercontent.com` (lineup files) and `iptv-org.github.io` (channels, feeds), lets localhost
through, and fails the test on any other request. Flow: start screen → **US Verizon FIOS** → add zip
07036. Then assert, using `boundingBox()` / `page.evaluate`:

- 1280 × 800: the drawer's left edge ≥ the board's right edge; after scrolling to the bottom of the
  page the top bar is still in the viewport; `scrollWidth <= clientWidth` on the document.
- 375 × 812: the drawer's top ≥ the board's bottom; `scrollWidth <= clientWidth` on the document.
- Start screen at 375 × 812: no horizontal scroll.
- The download dialog: opened from **Download lineup**, its box lies inside the viewport and the backdrop
  covers the whole viewport.
- An element with the `hidden` attribute (`NeedsAttention` when nothing is stale) has a zero-size box.
- Tab to a top-bar button: its computed `outline-style` is not `none` (or `box-shadow` is set).
- Dark mode (`page.emulateMedia({ colorScheme: "dark" })`): `body` background differs from light mode.

Run `npm run build && npm run test:e2e -- --trace off`. Take screenshots at 1280 × 800 and 375 × 812
(deviceScaleFactor 1, light and dark) for your own check and describe them in your report; do not commit
them.

## Out of scope

Component markup and behavior. Loading/empty/error states (LB-52, which may edit `layout.css` after this
card). Drag-and-drop logic (LB-50).
