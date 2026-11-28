# LB-54 · Nightly live canary

**Wave 5 · Haiku · Depends on: LB-51, LB-22**

## Goal

Catch upstream drift (iptv-org schema or data changes, Lineuparr format changes) nightly, without ever
blocking a commit.

## Read

- Spec: *Testing strategy → Test layers* (Live canary row).
- `e2e/support/routes.ts` (`LIVE=1` disables mocking), `tools/tests/contract/` (LB-22).

## Owns

`.github/workflows/canary.yml`, `tools/tests/live/**`.

## Exact requirements

- `tools/tests/live/test_live_sources.py`, all marked `@pytest.mark.live` (deselected by default via
  LB-01's `addopts`):
  - iptv-org `feeds.json` and `channels.json` download, are non-empty lists, and every item has the keys in
    the plan README's `IptvFeed` / `IptvChannel` types (fall back to the database CSVs if the API host fails,
    and fail with a message saying which host failed).
  - NYC still resolves: feeds with `ct/USNYC` include callsigns WCBS, WABC, WNYW.
  - Every channel id named in `public/data/corrections.json` (`dropFeeds`, `addFeeds.channel`,
    `primaryChannel`) still exists in `channels.json` (catches upstream renames like `CW.us` → `TheCW.us`).
  - The Lineuparr contents listing may be refused by `api.github.com` in agent sandboxes; in CI it is
    reachable. Do not add a git fallback here: a refusal is a canary failure worth reporting.
  - Lineuparr `main`: contents listing has ≥ 9 `US_*_lineup.json` files (9 at the LB-02 pin); each parses as JSON with a
    `categories` object.
  - Run LB-22's contract checks against Lineuparr **`main`** instead of the pinned SHA (env
    `LINEUPARR_REF=main`, which LB-22's fixture must honor; if it does not, report it instead of editing LB-22's files).
- `canary.yml`: `schedule: - cron: "41 7 * * *"` and `workflow_dispatch`. Jobs:
  `live-python` (`uv run --project tools pytest -m live`) and `live-e2e`
  (`npm ci && npm run build && LIVE=1 npx playwright test e2e/journey-*.spec.ts --trace off`).
  On any failure, a final job with `actions/github-script@v7` opens an issue titled
  `Canary failed: <date>` with the failing job names and the run URL, unless an open issue with the label
  `canary` already exists (then comment on it). `permissions: issues: write, contents: read`.
- Not a required check; never runs on push or pull_request.

## Tests (acceptance)

- `uv run --project tools pytest -m live` passes from a machine with internet access (record output).
- `actionlint` clean (command in LB-11).

## Out of scope

Fixing drift it finds (that becomes a bug-fix task with a regression test).
