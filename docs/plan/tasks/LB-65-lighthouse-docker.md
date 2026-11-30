# LB-65 · Lighthouse in the Docker workflow, and a fresh Pages measurement

**Wave 7 · Sonnet · Depends on: LB-53, LB-59**

## Goal

The spec's Stage 6 acceptance is "Lighthouse performance ≥ 90, and the image serves the app on port 8080
with no network calls except GitHub and iptv-org". Lighthouse was only measured on GitHub Pages, and
before the LB-59 layout-shift fix and the favicon/meta-description commit. The container was never
measured, because agent sandboxes have no Docker daemon. Put the check in CI, where Docker works.

## Owns

`.github/workflows/docker.yml`, and a new `docs/plan/lighthouse.md` (results).

## Behavior

- New steps in the `image` job, after the smoke spec and before **Stop container**:
  - Run Lighthouse, pinned to an exact version (`npx --yes lighthouse@12.8.2`), against
    `http://localhost:8080/` in **mobile** and **desktop** presets. Use the Playwright Chromium
    already installed in the job (`CHROME_PATH` from `npx playwright` or its install path), with
    `--chrome-flags="--headless=new --no-sandbox"`.
  - Write JSON reports, and fail the step if performance < 0.90 in either preset. Use a small
    inline `node -e` or `jq` check, with no new npm dependency.
  - Upload both reports as the `lighthouse` artifact with `if: always()`.
- The container calls GitHub and iptv-org at runtime. CI runners can reach them, so no mocking is needed.
  Record the request hosts Lighthouse saw (`network-requests` audit) in the artifact. Fail the step if any
  host other than `localhost`, `api.github.com`, `raw.githubusercontent.com` and `iptv-org.github.io`
  appears.
- From the sandbox, re-measure the live Pages site with the same Lighthouse version and the pre-installed
  Chromium (`/opt/pw-browsers/chromium`). Record desktop and mobile scores, LCP and CLS in
  `docs/plan/lighthouse.md`, next to the Wave 5 numbers for comparison.

## Tests (acceptance)

- `uvx --from actionlint-py actionlint .github/workflows/docker.yml` clean.
- The workflow is green on GitHub after the merge. The report states the CI scores from that run (run
  URL) and the Pages scores.
- Mobile CLS on Pages is < 0.1.

## Out of scope

Performance work on the app itself. If a score is under 90, report it with the top Lighthouse
opportunities instead of fixing it.
