# LB-41 · Lineup board: categories, channel rows, menus, search, ×2 chip

**Wave 3 · Sonnet · Depends on: LB-32**

## Goal

The editable board of categories and channels, without drag and drop (LB-50 adds that on top).
Every edit emits one op through `applyOp`, or a batch through `applyOps`.

## Read

- Spec: *UI spec → Lineup board* (all bullets except drag/drop and multi-select), *Data model → Ops*.
- Wireframe: `docs/design/diagrams/wireframe.svg`. Plan README decision 10.

## Owns

`src/ui/LineupBoard.tsx`, `src/ui/CategorySection.tsx`, `src/ui/ChannelRow.tsx`,
`src/ui/CategoryDialogs.tsx`, `src/ui/SearchBox.tsx`, `src/ui/board.itest.tsx`.

## Behavior

- Renders `derived.lineup.categories` plus region categories (from `derived.regions` and
  `recipe.regionPlacement`) in final export order. Collapsible sections; header shows name, channel
  count, and buttons **✎ rename** (inline input, Enter saves, Esc cancels), **↑ ↓** (→ `moveCategory`),
  **🗑 delete** (dialog: "Delete N channels" or "Move them to [select]" → `removeCategory`).
- Rename to an existing name shows an inline error and emits nothing.
- **+ Add category** at top and bottom (top inserts index 0, bottom appends).
- **Remove Spanish categories** button: finds categories whose name matches `/spanish|español|latino/i`,
  shows a confirm dialog listing them, then emits one `removeCategory { channels: "delete" }` per match
  as a single `applyOps` batch. Disabled when none match.
- **Channel row:** number, name, alias-count badge, and a menu with **Move to…**, **Copy to…**,
  **Remove**. Move/Copy targets exclude the current category and categories that already contain a
  channel with that name (shown disabled with a tooltip "already has a channel with this name").
  `ChannelRef` = `{ cat, name, number }`.
- **×N chip:** a channel name present in N > 1 categories shows `×N`; clicking highlights all copies.
- **Search box** filters rows by name or alias (case-insensitive) across all categories; categories with
  no matching rows collapse to their header with "0 matches".
- **Region categories:** marked with 📍, rows are read-only (no menu); rename calls
  `updateRegion(id, { category })`; no delete/reorder buttons (managed in the drawer).
- Rows have stable `data-testid`s: `category-<name>`, `channel-<cat>-<name>` (LB-50 and LB-51 rely on them).

## Tests (acceptance, Testing Library)

One test per action asserting the exact op(s) passed to the store (spy on `applyOp` / `applyOps`) and
the re-rendered result: rename (Enter / Esc / duplicate), add top/bottom, reorder, delete with both
choices, Remove Spanish (confirm lists the right categories, one batch), move/copy/remove via menu,
duplicate-name target disabled, ×2 chip appears after a copy and its count updates after removing one
copy, search by alias, region category rename calls `updateRegion` and rows have no menu.

## Out of scope

Drag and drop, multi-select, bulk actions (LB-50). Virtualization (LB-52).
