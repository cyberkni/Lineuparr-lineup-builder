# LB-11 · Weekly markets GitHub Action

**Wave 1 · Haiku · Depends on: LB-01**

## Goal

A workflow that rebuilds the market tables weekly (and on demand) and opens a PR when they change.

## Read

- Spec: *Architecture → Build time* (last bullet), *Staged build plan → Stage 1*.
- LB-10 card, **Interface** section (the command you call). You do not need LB-10 to be merged.

## Owns

`.github/workflows/markets.yml` only.

## Exact behavior

- Triggers: `schedule: - cron: "17 6 * * 1"` (Mondays 06:17 UTC) and `workflow_dispatch`.
- `permissions: contents: write, pull-requests: write`.
- Steps:
  1. `actions/checkout@v4`
  2. `astral-sh/setup-uv@v5`
  3. `actions/cache@v4` for `tools/.cache`, key `markets-${{ hashFiles('tools/build_markets.py') }}`
  4. `uv run tools/build_markets.py --out public/data --cache-dir tools/.cache --corrections public/data/corrections.json`
  5. `uv run --project tools pytest tools/tests/test_build_markets.py`
  6. `peter-evans/create-pull-request@v7` with `branch: bot/markets-refresh`,
     `title: "Refresh market tables"`, `commit-message: "Refresh market tables (zip→DMA, DMAs)"`,
     `add-paths: public/data/zip-dma.json,public/data/dmas.json,public/data/build-meta.json`,
     body that includes the `unresolvedCities` value read from `build-meta.json` in a prior step.
- The PR step only runs if step 5 passed.

## Tests (acceptance)

- `actionlint` reports no errors. Install and run it without touching the repo:
  ```bash
  bash <(curl -sSL https://raw.githubusercontent.com/rhysd/actionlint/main/scripts/download-actionlint.bash) && ./actionlint .github/workflows/markets.yml && rm ./actionlint
  ```
- YAML parses: `uv run --with pyyaml python -c "import yaml,sys; yaml.safe_load(open('.github/workflows/markets.yml'))"`.

## Out of scope

The script itself (LB-10). Any other workflow file.
