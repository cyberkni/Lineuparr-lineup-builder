# LB-32 · Zustand store, undo/redo, autosave wiring

**Wave 2 · Sonnet · Depends on: LB-12, LB-13, LB-14, LB-18, LB-19, LB-20** (LB-30 runs in parallel; call
`resolveRegion` through its contract and mock it in your tests)

## Goal

One store that owns the recipe and derives everything the UI shows, so every UI task in Wave 3 is a thin
view over store state and actions.

## Read

- Spec: *Data model* (intro: "everything on screen is derived"), *UI spec* (Top bar undo/redo,
  Persistence), *Data model → Recipe* (base-updated behavior).
- Plan README: store contract; decisions 3 and 10.

## Owns

`src/state/store.ts`, `src/state/derive.ts`, `src/state/store.test.ts`, `src/state/derive.test.ts`.

## Behavior

- **Derivation** (`derive.ts`, pure): `applyOps(toWorking(base), recipe.ops)` → for each region (only when
  `iptv` and `staticData` are loaded) `resolveRegion` → `regionCategories = regions.map(r => ({ name:
  r.category, channels: result.channels }))` → `assembleLineup` / `exportLineup` with `today` from an
  injectable clock → `validateLineup(assembled, meta.fileName)` → `findNumberOverlaps` (block count =
  that region's channel count, base numbers = all `firstNumber`s in the edited lineup).
  Memoize `resolveRegion` per region by `JSON.stringify(region)` + data identity.
- **Undo/redo:** every recipe-changing action pushes the previous recipe snapshot (max 100) and clears redo.
  `applyOps(ops)` is one undo step. `canUndo` / `canRedo` kept in sync.
- **Autosave:** subscribe to `recipe`; on change `saveAutosave({ ...recipe, ops: compactOps(base, ops) })`,
  debounced 300 ms. `exportRecipeText()` also compacts.
- **`init({ search })`:** `recipeUrlFromSearch` → if set, `fetchRecipeUrl` + `parseRecipe`; if an autosave
  exists too, back it up to `lineup-builder:recipe:backup` first. Else `loadAutosave()`. Else
  `status: "ready", recipe: null` (start screen). When a recipe is present: `fetchBase(recipe.base)`
  **at the latest sha** for repo bases (so ops replay against upstream), set `baseSha` = pinned sha and
  `latestSha` = fetched sha; load iptv + static data in parallel. iptv/static failures set flags but
  leave the board usable.
- **`startFromBase(ref)`:** new recipe: `schema`, `meta = { package: base.package ?? label,
  fileName: <base file name with "-Custom" before "_lineup.json">, description: base.description }`,
  `ops: []`, `regions: []`, `regionPlacement: "end"`.
- **`changeBase(ref)`:** keeps ops/regions, swaps `recipe.base`, refetches, re-derives (stale ops surface).
- **`acceptBaseUpdate()`** pins `recipe.base.sha = latestSha`. **`usePinnedBase()`** refetches at the pinned
  sha and clears `latestSha`.
- **Regions:** `addRegion(zip)` uses `newRegion` with existing regions, base numbers and the DMA name from
  `staticData`. `updateRegion` merges a patch. A board rename of a region category calls
  `updateRegion(id, { category })` (decision 10).
- **Stale ops:** `dropStaleOp(index)` removes that op; `retargetStaleOp(index, op)` replaces it.
- `importRecipe(text)`: `parseRecipe`; on failure return the error and change nothing.

Add `changeBase` and `usePinnedBase` to `AppState` (they are in the plan's frozen contract).

## Tests (acceptance)

Node env + MSW handlers from LB-19 + `fake-indexeddb`.
- `init` paths: autosave present; `?recipe=` present (autosave backed up); neither → start screen.
- Base updated upstream: `setLatestSha("new")` + `setRawOverride` with a channel removed → `latestSha`
  set, the op targeting the removed channel appears in `derived.stale`; `acceptBaseUpdate` pins it.
- Undo/redo across op, region and meta changes; batch is one step; redo cleared by a new action; cap 100.
- Autosave writes a compacted recipe (rename chain) after debounce (fake timers).
- `importRecipe` with garbage → error, state unchanged (deep-equal before/after).
- Derivation with a mocked `resolveRegion` places region categories per `regionPlacement`.

## Out of scope

Any React component. Region pipeline internals.
