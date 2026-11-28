# LB-50 · Drag and drop, Alt-copy, multi-select, bulk actions

**Wave 4 · Sonnet · Depends on: LB-41**

## Goal

Add direct manipulation to the board LB-41 built, emitting the same ops the menus already emit.

## Read

- Spec: *UI spec → Lineup board* (drag, Alt, Shift/Ctrl multi-select, bulk bullets).
- LB-41's components and `data-testid` conventions (read the merged code first).

## Owns

New: `src/ui/dnd/*`, `src/ui/selection.ts`, `src/ui/BulkBar.tsx`, `src/ui/dnd.itest.tsx`.
May edit (LB-41 is merged by now): `src/ui/LineupBoard.tsx`, `src/ui/CategorySection.tsx`, `src/ui/ChannelRow.tsx`.

## Behavior

- `@dnd-kit/core` + `@dnd-kit/sortable`, with `KeyboardSensor` enabled (Space to lift, arrows, Space to drop).
- Drag a channel to another category → `moveChannel { ch, to, index }`; with **Alt** held at drop →
  `copyChannel`. Within the same category → `reorderChannel`. Drag a category header → `moveCategory`.
- Drops onto a category that already has a channel with that name are refused (drop indicator shows a
  "not allowed" state; nothing emitted).
- Region categories: rows are not draggable and are not drop targets; the header is not draggable.
- **Selection** (`selection.ts`, pure, unit-tested): click selects one; Shift-click selects a contiguous
  range within one category; Ctrl/Cmd-click toggles. Esc clears.
- **BulkBar** appears with ≥ 2 selected: **Move to…**, **Copy to…**, **Remove** → one `applyOps` batch
  (one undo step). Dragging a selected row drags the whole selection.

## Tests (acceptance)

- `selection.ts` unit tests for click / shift / ctrl sequences.
- Integration (keyboard sensor, which is reliable in jsdom): move, Alt-copy (simulate the modifier on the
  drop event), reorder within category, category reorder, refused duplicate-name drop, bulk move of 3 rows
  is a single undo step.

## Out of scope

E2E coverage of drag (LB-51 includes one mouse-drag smoke step).
