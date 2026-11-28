# LB-12 · `applyOps`, stale detection, `compactOps`

**Wave 1 · Sonnet · Depends on: LB-01, LB-02**

## Goal

Implement recipe replay (every op type, never throwing, stale ops reported) and base-aware compaction.

## Read

- Spec: *Data model → Ops* (and the three bullets under it), *Testing strategy → Tricky behaviors*
  (items about rename chains, copy, duplicate names, removeCategory moveTo, stale ops).
- Plan README: `WorkingLineup`, `applyOps`, `compactOps` contracts; decision 1.

## Owns

`src/core/recipe/apply.ts`, `src/core/recipe/compact.ts`, `src/core/recipe/apply.test.ts`,
`src/core/recipe/compact.test.ts`.

## Semantics (binding)

**Channel lookup.** `ChannelRef {cat, name, number?}` resolves to the channel in category `cat` whose
`name` matches exactly. If several match, `number` picks the one with `String(channel.number) ===
String(ref.number)`. Zero matches, or still ambiguous → stale.

| Op | Applies when | Effect | Stale reasons |
| --- | --- | --- | --- |
| `addCategory` | name not taken | insert empty category at `index` (clamped; default end) | `category exists` |
| `renameCategory` | `from` exists, `to` not taken (or `to === from`, a no-op) | rename in place | `category missing`, `category exists` |
| `removeCategory` | `name` exists; for `moveTo`, target exists and differs | delete; or append its channels to target, **skipping channels whose name already exists in target** | `category missing`, `target missing` |
| `moveCategory` | `name` exists | move to `index` (clamped) | `category missing` |
| `moveChannel` | ref resolves, `to` exists, `to` has no channel with that name (unless `to === ch.cat`) | remove + insert at `index` (default end); `to === ch.cat` = reorder | `channel missing`, `target missing`, `duplicate name in target` |
| `copyChannel` | as moveChannel, `to !== ch.cat` | deep clone, original untouched | as moveChannel, plus `same category` |
| `removeChannel` | ref resolves | remove | `channel missing` |
| `reorderChannel` | ref resolves | move within category to `index` (clamped) | `channel missing` |

- A stale op is skipped; later ops still apply. `stale[]` lists `{ index, op, reason }` in op order.
- `applyOps` never throws and never mutates its input (`structuredClone` the base once, or copy on write).
- Channel objects are carried by reference-equal *content*: all fields, including unknown ones, survive.

**`compactOps(base, ops)`** — merges *adjacent* pairs only when both ops apply cleanly (not stale)
during a simulated `applyOps` run on `base`; repeat until no pair merges. Stale ops are never merged
or dropped. Rules:

- `renameCategory A→B` + `renameCategory B→C` → `A→C`; if `C === A`, drop both.
- `addCategory X` + `renameCategory X→Y` → `addCategory Y` (same index).
- `addCategory X` + `removeCategory X (delete)` → drop both.
- `moveCategory X,i` + `moveCategory X,j` → `moveCategory X,j`.
- `reorderChannel c,i` + `reorderChannel c,j` (same channel) → `reorderChannel c,j`.
- `moveChannel c → B` + `moveChannel {cat:B, name:c.name, number:c.number} → C` → `moveChannel c → C`
  with the second index.

## Tests (acceptance)

Use the two fixture lineups from `tests/fixtures/lineuparr/` via `toWorking`.

- One `describe` per op type: happy path + every stale reason in the table.
- Input base deep-equals itself before/after `applyOps` (no mutation).
- Copy then rename/move the original: the copy is unchanged.
- `removeCategory` with `moveTo` into a category that already has some of the same channel names: no duplicates.
- Base drops a channel (delete it from a cloned fixture): the op targeting it is stale, later ops still apply.
- Compaction: rename chain A→B→C → A→C; A→B→A → `[]`; a stale op between two renames blocks merging;
  `applyOps(base, compactOps(base, ops))` deep-equals `applyOps(base, ops)` for 10 hand-written sequences.
  (LB-31 adds the randomized version.)

## Out of scope

Export, validation, recipe serialization, property-based tests (LB-31).
