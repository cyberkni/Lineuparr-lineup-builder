# LB-19 · Data sources, IndexedDB cache, MSW test handlers

**Wave 1 · Sonnet · Depends on: LB-01, LB-02**

## Goal

All network access in the app goes through `src/data/sources.ts`. Also provide the MSW handler set
that every integration test in the project uses.

## Read

- Spec: *Architecture → Runtime*; *UI spec → Top bar* (base picker labels), *Persistence*;
  *Data model → Recipe* (BaseRef bullets on `sha`).
- Plan README: data-source contract, decision 9.

## Owns

`src/data/sources.ts` (bodies; keep `URLS` keys, you may add `githubCommits`), `src/data/sources.test.ts`,
`src/test/msw/handlers.ts`, `src/test/msw/server.ts`, `src/test/msw/fixtures.ts`.

## Behavior

- `URLS.githubCommits = "https://api.github.com/repos/PiratesIRC/Dispatcharr-Lineuparr-Plugin/commits"`.
- `listBaseLineups(ref = "main")`: GET `${githubContents}?ref=${ref}`; keep `*_lineup.json`;
  `cc` = text before the first `_`; `label` = provider part (between first `_` and `_lineup.json`) with
  `-` → space. Sort: `US` first, then by `cc`, then `label`. Cache the listing in IndexedDB
  (`idb-keyval`) for 1 hour (GitHub's unauthenticated limit is 60 requests/hour).
- `latestSha(path, ref)`: GET `${githubCommits}?path=${path}&sha=${ref}&per_page=1` → `[0].sha`.
- `fetchBase(ref)`:
  - `repo`: `sha = ref.sha ?? await latestSha(...)`; GET `${rawBase}/${sha}/${path}`; parse with
    `LineupSchema`; return `{ lineup, sha }`.
  - `url`: GET the URL; if `sha256` is set, verify with `crypto.subtle.digest`; mismatch → throw
    `Error("Base file changed: checksum does not match the recipe")`.
  - `embedded`: return `{ lineup: ref.lineup }`.
  - All errors are `Error`s with a one-sentence user-facing message (HTTP status, not JSON, schema issue path).
- `loadIptv(now = Date.now())`: IndexedDB keys `iptv:channels`, `iptv:feeds`, `iptv:fetchedAt`.
  Cache younger than 24 h → return it (`fromCache: true`). Otherwise fetch both in parallel; on success
  store and return. On failure with a cache present → return cache with `offline: true`. No cache → throw.
- `loadStaticData()`: GET `${import.meta.env.BASE_URL}data/{zip-dma,dmas,corrections}.json`, parse with schemas.
- `fetchRecipeUrl(url)`: GET text; non-2xx → readable error.

## MSW handlers (`src/test/msw/`)

- `fixtures.ts`: loads files from `tests/fixtures/` (Node `fs`) and exports them typed.
- `handlers.ts`: handlers for every URL above, serving fixtures:
  contents listing → `lineuparr/contents.json`; raw files at **any** sha → `lineuparr/<file>`;
  commits → `[{ sha: <SOURCE.json lineuparrSha> }]`; iptv → `iptv/*.json`; static data →
  `markets/zip-dma.json`, `markets/dmas.json`, and an inline minimal corrections object.
  Export `setLatestSha(sha)` and `setRawOverride(sha, path, body)` so tests can simulate an upstream update.
- `server.ts`: `setupServer(...handlers)` with `onUnhandledRequest: "error"`; reset overrides `afterEach`.
  LB-01's setup file picks this up automatically.

## Tests (acceptance)

- Listing: US first; label `"Verizon FIOS All 11743"`; cached on second call (handler hit once).
- `fetchBase` for each kind; checksum mismatch error; 404 → readable error; schema failure → error naming the path.
- `loadIptv`: fresh fetch; cache hit within 24 h (no request); stale cache + network error → `offline: true`;
  no cache + network error → throws.
- An unmocked request fails the test (prove the guard works with one deliberate `expect(...).rejects`).

## Out of scope

Store wiring (LB-32), UI (Wave 3), real `public/data` contents (LB-10, LB-21).
