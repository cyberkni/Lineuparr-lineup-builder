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
- All earlier e2e journeys still pass.

## Out of scope

Docker, Pages, canary, CI thresholds.
