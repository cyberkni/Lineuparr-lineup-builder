# Agent brief — read this before any task card

You are implementing one task card from [`README.md`](README.md) for **Lineup Builder**, a static
browser app that edits Lineuparr lineup JSON files and adds local TV channels by zip code.

## Read first, in this order

1. Your task card (`docs/plan/tasks/LB-XX-*.md`).
2. The **Frozen contracts** and **Decisions** sections of [`README.md`](README.md).
3. Only the spec sections your card names, in
   [`docs/design/lineup-builder-design-spec.md`](../design/lineup-builder-design-spec.md).
   The spec's **Data model** and **Output generation** sections are the contract; if your card and the
   spec disagree, the card wins on scope and the spec wins on behavior. Say so in your final report.

## Hard rules

- **Stay in your files.** Each card has an **Owns** list. Create or edit only those files, plus new
  test files under the paths the card names. If you need a change outside that list (a contract
  signature, `package.json`, `ci.yml`, another task's module), do **not** make it. Stop, and write
  the request in your final report under "Blocked / contract change needed".
- **Do not change frozen signatures.** You may add *new* exported helpers in files you own.
- **No network in tests.** Unit, integration and e2e tests use `tests/fixtures/` only. MSW and
  Playwright routes fail any unmocked request.
- **Python: uv only.** `uv run …`, `uv add --project tools …`. Never `pip`, `python -m venv`, or
  `source .venv/bin/activate`.
- **Node: npm only,** using the committed lockfile (`npm ci`). Do not add dependencies; LB-01 installed
  the full set. If one is truly missing, report it (see above).
- **Tests are the acceptance criteria.** A card is done when its listed tests exist, pass, and run in
  CI. Every bug you fix comes with a test that failed before the fix.
- **Golden files** update only with `npm run test:unit -- --update` (Vitest `-u`) and you must say in
  your report which goldens changed and why.
- **No model names, no secrets** in code, comments or commit messages.

## Commands

```bash
npm ci
```

```bash
npm run ci
```

`npm run ci` = `lint && typecheck && test:unit && test:integration` (LB-01 defines it).

```bash
npm run test:e2e
```

In an agent sandbox, Playwright's own browser download is missing. Point it at the pre-installed one:

```bash
PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e -- --trace off
```

```bash
uv run --project tools pytest
```

## Git workflow (this repo merges straight to `main`; there is no PR review)

Branch from the current `main` (local `main` if your worktree has no fresh `origin/main`):

```bash
git checkout -B task/LB-XX-short-slug main
```

Work, commit in small steps. Commit message format: `LB-XX: <imperative summary>`.
**No model names anywhere in a commit message, trailers included** (omit any `Co-Authored-By` line
that names a model, even if your environment suggests one; this brief wins).

When done, run the checks and **stop at a green, committed branch**:

```bash
npm run ci && uv run --project tools pytest
```

`uv run --project tools pytest` exiting **5** (no tests collected) counts as green. Do **not** merge to
`main` and do **not** push: the orchestrator verifies your branch, rebases it and merges it. Only if
your instructions explicitly make you your own merger, do this:

```bash
git fetch origin main && git rebase origin/main && npm run ci && uv run --project tools pytest
```

```bash
git checkout main && git merge --ff-only task/LB-XX-short-slug && git push origin main
```

Never force-push `main`.

## Lockfiles and generated files

- `tools/uv.lock` is owned by **LB-10** (the first task with a real Python dependency). `uv run` creates
  or touches it; if your card does not own it, leave it untracked and do not commit it.
- `package-lock.json` is owned by LB-01 and frozen, like `package.json`.

## Network

Live fetches are only for scripts (fixture refresh, market build, spikes), never tests. The sandbox
may block hosts; use the fallbacks in the plan README's *Risks → Network policy* and record which one
you used in your output metadata.

## Final report (your last message)

1. What you built (files, exported functions).
2. Test list with pass status, and the exact commands you ran.
3. Spec ambiguities you resolved and how.
4. "Blocked / contract change needed": anything outside your files you needed. Empty if none.
