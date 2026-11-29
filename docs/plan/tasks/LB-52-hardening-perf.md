# LB-52 · Loading/empty/error/offline states + performance budget

**Wave 5 · Sonnet · Depends on: LB-51**

## Goal

Make every failure mode visible and recoverable, and keep a 1,000-channel lineup fast.

## Read

- Spec: *Staged build plan → Stage 6*; *Testing strategy* (Stage 6 row); *Architecture → Runtime* (cache).

## Owns

May edit any file under `src/ui/` (no other wave-5 task touches UI). New: `src/ui/states/*`,
`e2e/perf.spec.ts`, `e2e/offline.spec.ts`, `src/ui/states.itest.tsx`.
Do not change `src/core/**`, `src/state/**` signatures.
Style new states in `src/ui/layout.css` (LB-57's stylesheet; keep its *UI styling hooks* selectors and
its `e2e/layout.spec.ts` green).

## Behavior

- **States:** a shared `<Loading/>`, `<EmptyState/>`, `<ErrorState retry/>` used by the board (base
  loading, base failed with retry), drawer (station data loading, failed, offline-cached), picker
  (listing failed → "Enter a URL instead"). Error copy says what happened and what to do next.
- **Offline:** when iptv-org is unreachable and a cache exists, a non-blocking notice
  "Station data is from <age> ago (offline)"; regions still resolve. No cache → drawer shows the error
  and the board still works.
- **Virtualization:** category sections with > 150 rows render through `@tanstack/react-virtual`.
  Keep LB-41's `data-testid`s and LB-50's drag behavior working (scroll-into-view on keyboard drag).
- **Perf marks:** `performance.mark("board:start")` when base data arrives in the store and
  `performance.mark("board:ready")` in a layout effect after the board commits; `performance.measure("board", ...)`.

## Tests (acceptance)

- `e2e/perf.spec.ts`: route a generated lineup with 1,000 channels in 12 categories; read the `board`
  measure; assert < 100 ms (run 3 times, take the median; CI Chromium, `--trace off`).
- `e2e/offline.spec.ts`: first visit primes the IndexedDB cache; second context with iptv routes aborted
  and the same storage state → offline notice, 07036 region still resolves.
- `states.itest.tsx`: each state renders its message and retry calls the right store action.
- All earlier e2e specs still pass: LB-51's journeys, `e2e/layout.spec.ts` (LB-57) and
  `e2e/docker-smoke.spec.ts` (skips without `BASE_URL`).

## Notes from Wave 4 (see plan README *Wave 4 findings*)

- Route upstream in `perf.spec.ts` and `offline.spec.ts` with LB-51's `mockUpstream(page, opts)` from
  `e2e/support/routes.ts` (serve the generated 1,000-channel lineup through `opts.rawOverrides` or
  `opts.files`). Don't write a second route helper. Don't edit `routes.ts`; if it lacks something,
  report it.
- **Virtualization vs LB-50:** the `DndContext`, selection and drop planning live in `LineupBoard.tsx`
  (`src/ui/dnd/*`, `selection.ts`). Rows and collapsed or empty sections are the drop targets, and handles
  are `Drag <name>` / `Drag category <name>`. Virtualized rows must stay valid drop targets.
  Shift-range selection works on visible rows, and the keyboard drag must scroll the target into view.
  `src/ui/dnd.itest.tsx` must stay green; it mocks `getBoundingClientRect`, so adapt the mock rather than
  delete assertions.
- **Styling:** follow the hooks contract, including its rule against positional selectors. LB-51's board
  journey collapses categories and drops on a collapsed header, so keep collapsed sections compact.
- **Cosmetic gaps LB-57 left (fix them in `layout.css`, or in markup where the hook is missing):**
  - `RuleEditor` rule rows wrap awkwardly, with a blank gap above Rule 1.
  - The station table is cramped in the drawer.
  - Counts aren't pluralised ("1 channels").
  - `Modal` in `DownloadDialog.tsx` uses inline styles that force `!important` in `layout.css`; move them
    into the stylesheet.
- **Running e2e in an agent sandbox:** plain `npm run test:e2e` cannot launch Chromium there. Run through
  an untracked config outside the repo that mirrors `playwright.config.ts` and adds
  `launchOptions: { executablePath: "/opt/pw-browsers/chromium" }`. Never commit it.
- No timing-dependent tests without fake timers. The perf budget reads `performance.measure`, not
  wall-clock sleeps.

## Out of scope

Docker, Pages, canary, CI thresholds.
