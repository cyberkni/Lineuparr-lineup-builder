# LB-51 · Playwright journeys (stages 3–5) + route helper

**Wave 4 · Sonnet · Depends on: all of Wave 3**

## Goal

One Playwright test per acceptance journey in the spec, against the built `dist/`, fully offline.

## Read

- Spec: *Staged build plan* Stage 3, 4 and 5 **Accept when** bullets; *Testing strategy* (End-to-end and
  Fixtures rows).
- `playwright.config.ts` (LB-01) and `src/test/msw/handlers.ts` (LB-19) for the URL→fixture mapping to mirror.

## Owns

`e2e/support/routes.ts`, `e2e/journey-board.spec.ts`, `e2e/journey-recipe.spec.ts`,
`e2e/journey-regions.spec.ts`, `tests/fixtures/lineuparr/variants/**`, `tests/goldens/journey-board.json`.

## Route helper

`e2e/support/routes.ts` exports `mockUpstream(page, opts?)`: intercepts every request to GitHub API,
raw GitHub, and iptv-org and serves `tests/fixtures/` files the same way the MSW handlers do; aborts and
**fails the test** on any other non-localhost request. `opts.latestSha` and `opts.rawOverrides` mirror
`setLatestSha` / `setRawOverride`. When `process.env.LIVE === "1"`, it does nothing (LB-54 reuses the
journeys against real upstream).

## Journeys

1. **Board (Stage 3).** Load `US_Verizon-FIOS_lineup.json` from the picker; rename `Local` → `NJ Locals`
   (if that file has no `Local` category, use `US_Verizon-FIOS-All-11743_lineup.json` and note it);
   add category `Favorites`; copy `ESPN` into it via the row menu; one mouse drag of a channel between
   categories; download. Assert the downloaded JSON equals `tests/goldens/journey-board.json` except
   `date`. That golden is then covered by LB-22's contract test automatically.
2. **Recipe restore (Stage 4).** After a few edits and a region, export the recipe; open a **new browser
   context** (empty storage); import it; download; byte-identical to the first download except `date`.
   Then load a recipe whose `base.sha` is older while `latestSha` is newer and the newer raw file
   (`tests/fixtures/lineuparr/variants/`) lacks a channel an op targets → banner visible, Needs attention
   lists that op.
   Also: reload the page → autosaved state restored; `?recipe=<fixture URL served by the route helper>`
   loads in one step.
3. **Regions (Stage 5).** Add 07036, apply No Spanish, choose WNET for PBS, uncheck WTBY and WRNN in the
   drawer → board's region category shows exactly WCBS-TV, WNBC, WNYW, WABC-TV, WPIX, WNET, WWOR-TV,
   WPXN-TV (display names per fixture; WPXN is NYC by owner decision, see plan README *Wave 0 findings*). Add
   80205 and 94040 → three region categories at the end, no overlap warnings, every excluded station
   in the drawer shows a reason.

## Acceptance

`npm run build && npm run test:e2e` green locally and in the CI `e2e` job; trace off by default
(`--trace off`), on retry only.

## Out of scope

Perf and offline journeys (LB-52). Docker smoke (LB-53). Live runs (LB-54).
