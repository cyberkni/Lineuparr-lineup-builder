# LB-55 · Final CI gates: coverage thresholds and required checks

**Wave 5 · Haiku · Depends on: LB-12–LB-22, LB-30–LB-32 merged**

## Goal

Turn the testing strategy's gates on, and write down the merge rules.

## Read

- Spec: *Testing strategy → CI gates* (all three bullets).

## Owns

`vitest.config.ts` (coverage section only), `.github/workflows/ci.yml` (job `unit` and a new final job
`gate`), `CONTRIBUTING.md`.

## Exact requirements

1. In `vitest.config.ts` coverage: `provider: "v8"`, `include: ["src/core/**"]`,
   `exclude: ["src/core/**/*.test.ts", "src/core/test/**", "src/core/types.ts"]`,
   `thresholds: { lines: 90, branches: 90 }`. No thresholds for UI code.
2. In `ci.yml`, the `unit` job runs `npm run coverage` instead of `npm run test:unit` and uploads the
   coverage summary as an artifact.
3. Add a job `gate` with `needs: [lint, unit, integration, e2e, pytest, contract]` that runs `echo ok`.
   It is the single check to watch.
4. `CONTRIBUTING.md`:
   - Required checks: `lint` (+ typecheck), `unit` (with property tests and coverage ≥ 90 % on `src/core`),
     `integration`, `e2e`, `pytest`, `contract`; `gate` must be green before anything lands on `main`.
     Note that this free private repo has no branch protection, so the rule is enforced by the merge
     workflow in `docs/plan/AGENT_BRIEF.md`, not by GitHub.
   - Bug-fix rule: every fix lands with a test that fails before the fix, added to
     `src/core/regressions.test.ts` (core) or the relevant `*.itest.tsx` / e2e spec.
   - Golden rule: goldens change only via `vitest -u` and every changed golden is explained in the commit message.
   - Fixtures change only via `uv run tools/refresh_fixtures.py`.

## Tests (acceptance)

- `npm run coverage` passes on `main` (if it does not, report which files are under 90 % and stop; do not
  lower the threshold and do not add ignore comments).
- `actionlint` clean on `ci.yml`.

## Out of scope

Writing missing tests for uncovered files (report them; they become follow-up tasks).
