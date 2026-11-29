# LB-01 · Scaffold, toolchain, frozen contracts, UI placeholders

**Wave 0 · Sonnet · Depends on: nothing** · **Status: merged (`48cc436`).** Notes below record what the
card got wrong, for anyone re-running it.

## Goal

Create the empty-but-working app that every other task builds into: toolchain, all dependencies,
CI, the frozen type contracts as code, stub modules, and placeholder UI files. After this task
every later card only fills in bodies of files that already exist.

## Read

- Plan `README.md`: **Decisions**, **Frozen contracts**, **UI file ownership** (you implement all of it as stubs).
- Spec: *Architecture* (module layout), *Data model*, *Testing strategy → CI gates*.

## Owns

`package.json`, `package-lock.json`, `tsconfig*.json`, `vite.config.ts`, `vitest.config.ts`,
`vitest.integration.config.ts`, `playwright.config.ts`, `eslint.config.js`, `.prettierrc`,
`.gitignore`, `.nvmrc`, `index.html`, `src/**` (stubs only, except `src/core/lineup.ts` which you
implement fully), `tools/pyproject.toml`, `tools/tests/conftest.py`, `.github/workflows/ci.yml`,
`public/data/.gitkeep`, `tests/fixtures/.gitkeep`, `e2e/.gitkeep`.

## Steps

1. **Vite + React 18 + TypeScript (strict)**, Node 22 (`.nvmrc`). Install everything the whole plan needs,
   pinned exact versions:
   - runtime: `react`, `react-dom`, `zustand`, `zod`, `@dnd-kit/core`, `@dnd-kit/sortable`,
     `@dnd-kit/utilities`, `idb-keyval`, `@tanstack/react-virtual`
   - dev: `vitest`, `@vitest/coverage-v8`, `fast-check`, `@testing-library/react`,
     `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom`, `msw`, `fake-indexeddb`,
     `@playwright/test`, `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks`, `prettier`
   - toolchain the above needs (also install): `vite`, `@vitejs/plugin-react`, `typescript` (a version
     `typescript-eslint` supports), `@types/react`, `@types/react-dom`, `@types/node`, `@eslint/js`,
     `globals`, `@testing-library/dom`
2. **Scripts** in `package.json`:
   `dev`, `build`, `preview`, `lint`, `typecheck` (`tsc -b --noEmit`), `test:unit`
   (`vitest run --config vitest.config.ts`, includes `src/**/*.test.ts`), `test:integration`
   (`vitest run --config vitest.integration.config.ts`, jsdom, includes `src/**/*.itest.tsx`),
   `test:e2e` (`playwright test --pass-with-no-tests`; plain `playwright test` exits 1 with no tests), `coverage` (`vitest run --coverage`, scope `src/core/**`, **no
   thresholds yet**; LB-55 adds them), and `ci` = `npm run lint && npm run typecheck && npm run test:unit && npm run test:integration`.
   All Vitest configs use `passWithNoTests: true`.
3. **Vitest setup file** `src/test/setup.ts`: jest-dom matchers, `fake-indexeddb/auto`, and
   `onUnhandledRequest: "error"` wiring for MSW **only if** `src/test/msw/server.ts` exists (LB-19
   creates it; write the import guarded so the file can be absent, e.g. via `import.meta.glob`).
4. **Contracts as code.** Write `src/core/schemas.ts` (Zod) and `src/core/types.ts` (`z.infer` exports +
   the plain TS types) exactly as the plan's Frozen contracts list. Every function named there gets a
   stub in the named file: `export function x(...): T { throw new Error("not implemented: x"); }`.
   Also create `src/state/store.ts` with the `AppState` type and a `useStore` whose actions all throw,
   and `src/data/sources.ts` with stubs and a filled-in `URLS` constant:
   - `githubContents`: `https://api.github.com/repos/PiratesIRC/Dispatcharr-Lineuparr-Plugin/contents/Lineuparr`
   - `rawBase`: `https://raw.githubusercontent.com/PiratesIRC/Dispatcharr-Lineuparr-Plugin`
   - `iptvChannels`: `https://iptv-org.github.io/api/channels.json`
   - `iptvFeeds`: `https://iptv-org.github.io/api/feeds.json`
   - `githubCommits`: `https://api.github.com/repos/PiratesIRC/Dispatcharr-Lineuparr-Plugin/commits`
5. **Implement `src/core/lineup.ts` fully**: `toWorking`, `fromWorking`, `firstNumber`, with tests
   in `src/core/lineup.test.ts` (order preserved, header fields and unknown top-level keys preserved,
   `"923-946"` → 923, `5` → 5).
6. **Schema tests** `src/core/schemas.test.ts`: a minimal valid recipe parses; wrong `schema` string fails;
   channel with unknown fields round-trips through `ChannelSchema.parse` with fields intact; channel
   `number: "923-946"` passes, `"abc"` fails.
7. **UI placeholders.** Every file in the plan's UI ownership table exists and exports a component that
   renders `<section data-testid="<ComponentName>" />`. `dnd/*` starts as a single empty `src/ui/dnd/index.ts`;
   LB-50 adds files there. `App.tsx` lays out: `<StartScreen/>` when
   `recipe === null`, else `<TopBar/>`, `<StatusChips/>`, `<BaseUpdatedBanner/>`, `<NeedsAttention/>`,
   and a two-column body `<LineupBoard/> | <RegionsDrawer/>`. App calls `useStore.getState().init()`
   in an effect wrapped in try/catch (stubs throw).
8. **Python.** `tools/pyproject.toml`: `[project] name="lineup-builder-tools" requires-python=">=3.12"`,
   `[tool.uv] package = false`, `[dependency-groups] dev = ["pytest"]`, `[tool.pytest.ini_options]
   testpaths = ["tests"]`, `markers = ["contract: runs Lineuparr's own loader", "live: hits real upstream"]`,
   `addopts = "-m 'not contract and not live'"`. `tools/tests/conftest.py` adds `tools/` to `sys.path`. Verify
   `uv run --project tools pytest` exits 0 or 5 (no tests) and make CI treat 5 as success.
9. **CI** `.github/workflows/ci.yml`, on push and pull_request, jobs: `lint` (lint + typecheck),
   `unit`, `integration`, `e2e` (installs Playwright Chromium, runs `npm run build` then
   `npm run test:e2e`), `pytest` (`astral-sh/setup-uv`, then `uv run --project tools pytest`),
   `contract` (placeholder step `echo "LB-22 wires this"`). Every job must pass on this commit.

10. **Config hooks later tasks rely on:** `vite.config.ts` sets `base: process.env.BASE_PATH ?? "/"` (LB-53);
    `playwright.config.ts` uses `use.baseURL = process.env.BASE_URL ?? "http://localhost:4173"` and starts
    `npm run preview -- --port 4173` as `webServer` **only when `BASE_URL` is unset** (LB-53), Chromium only,
    `trace: "on-first-retry"`, `retries: process.env.CI ? 1 : 0`; `.gitignore` covers `node_modules/`,
    `dist/`, `coverage/`, `playwright-report/`, `test-results/`, `tools/.cache/`, `.venv/`, `__pycache__/`.

## Tests (acceptance)

- `npm run ci` green; `npm run build` succeeds; `npm run test:e2e` passes with no tests.
- `src/core/lineup.test.ts` and `src/core/schemas.test.ts` pass.
- `src/ui/App.itest.tsx`: with the store mocked to `recipe: null`, `StartScreen` placeholder renders;
  with a recipe, the six placeholders render (TopBar, StatusChips, BaseUpdatedBanner, NeedsAttention,
  LineupBoard, RegionsDrawer).
- A test `src/core/stubs.test.ts` asserts every stubbed function in the contract exists and is a
  function (guards against a later task renaming one).

## Out of scope

Any real logic beyond `lineup.ts`. Fixture files (LB-02). MSW handlers (LB-19). `tools/uv.lock` (LB-10).
The spec's `src/core/corrections.ts` is not created: corrections logic lives in `src/core/regions/correct.ts` (LB-16).
