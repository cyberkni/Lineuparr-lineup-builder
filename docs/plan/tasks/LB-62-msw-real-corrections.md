# LB-62 · MSW serves the real `corrections.json`

**Wave 7 · Haiku · Depends on: LB-19, LB-42**

## Goal

The shared MSW fixture serves an empty corrections file (`src/test/msw/fixtures.ts:24`,
`{ cityDma: {}, stations: {} }`). Any integration test that resolves a region through the store sees
*uncorrected* NYC: WNBC = Telemundo, WPIX = ABC, WRNN beats WWOR for MNT. `regions.itest.tsx` works around
it with its own `server.use(...)` override (Wave 2 findings). Make the shared handler serve the real
`public/data/corrections.json`, so every test sees the data the app ships with.

## Owns

`src/test/msw/fixtures.ts`, `src/test/msw/handlers.ts`, `src/data/sources.test.ts` (the corrections
expectation only), and `src/ui/regions.itest.tsx` (remove the per-file override and the
`import.meta.glob` it needs). Edit other `*.itest.tsx` files only if one of them fails because it relied on
uncorrected data, and list each such change in your report.

## Behavior

- `fixtures.ts` imports the real file (`import corrections from "../../../public/data/corrections.json"`,
  or `import.meta.glob` with `eager: true` as `regions.itest.tsx` does now) and validates it with
  `CorrectionsSchema.parse`, so a broken corrections file fails tests at import time.
- A test that needs empty corrections uses `server.use(...)` in its own file. Keep one such test in
  `sources.test.ts` so the empty case stays covered.

## Tests (acceptance)

- `sources.test.ts`: `loadStaticData()` returns corrections deep-equal to `public/data/corrections.json`.
  A second test overrides the handler with the empty object and checks it passes through.
- `regions.itest.tsx` passes with no override of its own. Its NYC station names (WNBC = NBC, WPIX = The CW,
  WWOR wins MNT) now come from the shared handler.
- `npm run ci` green. No golden changes (goldens read the real file directly already).

## Out of scope

The content of `corrections.json` (LB-63). Playwright routes, which already serve the real `public/data`.
