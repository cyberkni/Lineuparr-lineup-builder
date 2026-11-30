# LB-61 · Fix the first live canary failures

**Wave 7 · Sonnet · Depends on: LB-54**

## Goal

The first canary run ([run 46330277181](https://github.com/cyberkni/Lineuparr-lineup-builder/actions/runs/46330277181),
2026-11-30, issue `Canary failed: 2026-11-30`) passed `live-python` and failed `live-e2e`. Two journeys
failed under `LIVE=1`, both twice (with the retry):

1. **`journey-regions.spec.ts:35`: 07036 gives 9 stations, not 8.** This is the predicted drift (Wave 5
   findings): live iptv-org has a new kept station, **WLNY-TV**, with no network. The default PBS dedupe
   pick is now **WEDW** (the journey clicks *Prefer WNET for PBS*, so that part still passes).
2. **`journey-board.spec.ts:60`: after the drag, `channel-Favorites-ACC Network` is not found.** The drop
   registered: Favorites showed `data-drop="ok"`, and `channel-Sports-ACC Network` left Sports. But
   after *Expand Favorites*, the row isn't there. This was never seen with fixtures, so it is either a
   difference in the live `US_Verizon-FIOS-All-11743` base or an **app bug** that the live data
   triggers. Find out which.

## Owns

`e2e/journey-regions.spec.ts`, `e2e/journey-board.spec.ts`, `e2e/support/routes.ts`, and
`.github/workflows/canary.yml` (artifact upload only). If failure 2 is an app bug, also the UI or store
file that has it, plus a regression test in the matching `*.itest.tsx`, or a new e2e spec (bug-fix rule
in `CONTRIBUTING.md`). Report every non-e2e file you touch.

## Behavior

### Failure 1: regions drift

- WLNY-TV (independent station, virtual 55, Riverhead NY) is real. It isn't part of the spec's worked
  example, so treat it like WTBY and WRNN: the journey **unchecks `Include WLNY` when that row exists**.
  The check must be a no-op on fixtures, where WLNY is absent. Keep the exact eight-station assertion.
- Verify the WLNY facts on Wikipedia and put the source in the test comment. Don't add a correction
  unless iptv-org's WLNY data is actually wrong.
- WEDW as the default PBS pick is correct pipeline behaviour (A→Z tie-break, decision 12). Leave it. Note in
  the report that the default favours WEDW over WNET live.

### Failure 2: board drag under LIVE

- Reproduce it offline first. Fetch the live base once from
  `https://raw.githubusercontent.com/PiratesIRC/Dispatcharr-Lineuparr-Plugin/main/Lineuparr/US_Verizon-FIOS-All-11743_lineup.json`
  (reachable from the sandbox). Save it **outside the repo** (in your scratch directory), and run the board
  journey without `LIVE`, serving that file through `mockUpstream(page, { rawOverrides })`. Don't commit the
  file.
- Likely causes to check, in order:
  - Sports now has more than 150 rows, so it renders through `VirtualRows`, and a drag from a
    virtualized list drops into a collapsed section incorrectly;
  - the live base has two `ACC Network` rows, or Favorites already has one, so the move was refused or
    deduped;
  - the row went to another category.

  Inspect `derived.lineup` after the drop through `page.evaluate`.
- If it's an **app bug**: fix it, and add a fixture-based test that fails before the fix. For example, an
  integration test with a 151-row category, or `rawOverrides` serving a generated large base. The fix
  must not change `tests/goldens/journey-board.json`.
- If it's **data only** (the journey's assumptions don't hold for the live base): make the `LIVE`
  branch of the journey pick its drag source from what the live base actually has (a channel that
  exists once, in a non-virtualized category). Keep the fixture path unchanged.

### Canary diagnostics

- In `canary.yml`'s `live-e2e`, upload `test-results/` and `playwright-report/` as the `live-e2e-results`
  artifact with `if: failure()`, so the next failure has traces. Pass `--trace retain-on-failure`
  instead of `--trace off` in that job only.

## Tests (acceptance)

- Fixture e2e unchanged and green:
  `npm run build && CI=1 PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e -- --trace off`.
- The offline reproduction with the live base (above) passes after the change. Report the command and the
  root cause in one paragraph.
- `uvx --from actionlint-py actionlint .github/workflows/canary.yml` clean.
- After the merge, the orchestrator triggers `canary.yml` by `workflow_dispatch`. It must be green, and
  the orchestrator then closes issue `Canary failed: 2026-11-30` with a comment that links the green run.

## Out of scope

Bumping the pinned fixtures. Changing the dedupe tie-break.
