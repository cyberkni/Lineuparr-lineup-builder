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

1. **Board (Stage 3).** Load `US_Verizon-FIOS-All-11743_lineup.json` from the picker (*US Verizon FIOS All
   11743*; `US_Verizon-FIOS_lineup.json` has no `Local` category, checked after Wave 3); rename `Local` → `NJ Locals`;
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

## Notes from Wave 3 (see plan README *Wave 3 findings*)

- LB-57 styles the UI and LB-50 adds drag and drop in this same wave, and LB-51 merges **last** in Wave 4
  (the orchestrator rebases it onto them and reruns `npm run test:e2e`). Locate elements by role, label
  and `data-testid`, never by position or layout. If a step breaks only after the rebase (an element
  covered by the sticky top bar or the BulkBar, a popover menu), fix the journey, not the app.
- LB-56 adds `Move <category> up/down` buttons to region cards; the journeys don't need them.
- The download dialog always opens. Fixture bases with a duplicate-number warning (US Verizon FIOS has
  `"1461-1474"` twice) show **Download anyway** instead of **Download**; match either.
- Region rows use the full channel name in their test id: `channel-<category>-WABC-TV (ABC)`.
- Drawer controls are labelled by callsign: `Include WTBY`, `Prefer WNET for PBS`, `Subchannels of WPIX`;
  the preset button is `No Spanish`; the zip input is labelled `Zip code`.

## Acceptance

`npm run build && npm run test:e2e` green locally and in the CI `e2e` job; trace off by default
(`--trace off`), on retry only.

## Out of scope

Perf and offline journeys (LB-52). Docker smoke (LB-53). Live runs (LB-54).
