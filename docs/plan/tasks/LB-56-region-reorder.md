# LB-56 · Region reorder: `moveRegion` store action + ↑↓ on region cards

**Wave 4 · Sonnet · Depends on: LB-32, LB-42**

## Goal

Let the user reorder regions, as LB-42's card asked. LB-42 could not, because the store has no action
for it (plan README *Wave 3 findings*). This card adds the store action and the buttons.

## Read

- Plan README: *Frozen contracts → Store* (the `moveRegion` line, added for this card), *Wave 2 findings*
  (store behavior), *Wave 3 findings* (regions drawer).
- Spec: *UI spec → Regions drawer* (region order), *Data model → Region*.
- Merged code first: `src/state/store.ts`, `src/state/store.test.ts`, `src/ui/RegionsDrawer.tsx`,
  `src/ui/RegionCard.tsx`, `src/ui/regions.itest.tsx`.

## Owns

`src/state/store.ts`, `src/state/store.test.ts`, `src/ui/RegionsDrawer.tsx`, `src/ui/RegionCard.tsx`,
`src/ui/regions.itest.tsx`.

This is an **additive contract change** to the store: add the one action below and nothing else. Do not
change any existing action, field or export.

## Behavior

- **Store:** `moveRegion(id: string, toIndex: number): void` on `AppState`.
  - Moves the region with that `id` to position `toIndex` in `recipe.regions`. `toIndex` is clamped to
    `[0, regions.length - 1]`.
  - One undo step, through the same internal path as `updateRegion` (so autosave and `canUndo` follow).
  - No-op (no history entry, no autosave) when there is no recipe, the id is unknown, or the clamped
    index equals the current index.
  - It never changes `numberStart` or any other region field. Overlaps are recomputed by derivation
    as usual; never renumber.
  - `derived.regions` and the region categories in `derived.exported` follow the new order
    (derivation already maps `recipe.regions` in order; verify, do not change `derive.ts`).
- **UI:** each `RegionCard` gets **↑** and **↓** buttons, accessible names `Move <category> up` and
  `Move <category> down`. ↑ is disabled on the first card, ↓ on the last. Clicking calls
  `moveRegion(id, index ∓ 1)` exactly once. `RegionsDrawer` passes each card its index and the region
  count. Cards render in `recipe.regions` order (already true).
- Keep every existing `data-testid`, label and the root `data-testid="RegionsDrawer"` /
  `data-testid="RegionCard"`.

## Tests (acceptance)

- `store.test.ts` (mocked `resolveRegion`, as the file already does): move first→last and last→first;
  out-of-range index clamps; same index and unknown id are no-ops with `canUndo` unchanged; one move is
  one undo step and undo restores the old order; `derived.regions` order and the order of region
  categories in `derived.exported` follow the move; `numberStart` values unchanged.
- `regions.itest.tsx` (real `resolveRegion`, real corrections as the file already serves): add 07036 and
  80205; ↑ disabled on the first card and ↓ on the last; click ↓ on the first card → store order
  swapped, cards re-render in the new order, `moveRegion` called once with `(id, 1)`; `undo()` restores
  the order.

## Out of scope

Drag to reorder regions (the ↑↓ buttons are the whole feature). Region placement relative to base
categories (`setRegionPlacement`, unchanged). Styling (LB-57).
