# Contributing to Lineup Builder

## Required checks

Every change lands on `main` only when the `gate` job in `.github/workflows/ci.yml` is green. `gate`
needs these jobs, all of which must pass:

- `lint`: `npm run lint` and `npm run typecheck`.
- `unit`: `npm run coverage`. Includes the property tests (fast-check) and enforces at least 90 % lines and
  90 % branches on `src/core` (the threshold lives in `vitest.config.ts`). Uploads the coverage summary as
  the `coverage-summary` artifact.
- `integration`: `npm run test:integration`.
- `e2e`: `npm run test:e2e` (Playwright, includes the layout spec, the journeys and the docker smoke spec,
  which skips unless `BASE_URL` is set).
- `pytest`: `uv run --project tools pytest` (exit code 5, no tests collected, counts as success).
- `contract`: `uv run --project tools pytest -m contract`.

Also keep these green, although they are not in `gate`:

- `Docker` (`.github/workflows/docker.yml`): image build, curls and the smoke spec.
- `Pages` (`.github/workflows/pages.yml`): deploys only once GitHub Pages is enabled in the repository
  settings. Until then its deploy job fails.

This is a free private repository with no branch protection, so GitHub does not enforce the rule above.
It is enforced by the merge workflow in `docs/plan/AGENT_BRIEF.md`.

## Bug-fix rule

Every bug fix lands with a test that fails before the fix and passes after it. Put core regressions in
`src/core/regressions.test.ts`. Put UI regressions in the relevant `*.itest.tsx` file, or in the relevant
e2e spec for behaviour that only shows in the browser.

## Golden rule

Goldens under `tests/goldens/` change only through `npm run test:unit -- --update` (Vitest `-u`). Every
changed golden must be explained in the commit message: which golden, and why it changed.

## Fixture rule

Fixtures under `tests/fixtures/` change only through `uv run tools/refresh_fixtures.py`. Do not edit them by
hand. Tests never touch the network.

## Commit messages

Use `LB-XX: <imperative summary>` for task work.
