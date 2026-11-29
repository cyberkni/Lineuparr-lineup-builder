# LB-60 · Tests: Delete (🗑) on a base category

**Wave 6 · Sonnet · Depends on: LB-41, LB-32**

## Goal

Prove end to end that the trash-can **Delete** button on a base category header does three things:

1. removes the category from the board;
2. removes it from the final lineup (what **Download lineup** writes);
3. records the removal in the recipe (what **Export recipe** writes), so a replay removes it again.

`board.itest.tsx` already checks which op the dialog emits, but with a spied `applyOp`. This card runs
the real store and checks the outputs.

## Owns

New `src/ui/delete-category.itest.tsx` and `e2e/delete-category.spec.ts`. Test-only: if a test exposes
a bug, report it instead of fixing it.

## Tests (acceptance)

`src/ui/delete-category.itest.tsx` renders `LineupBoard` over the real store, started from the
`US_Verizon-FIOS` MSW fixture:

- **Delete N channels:**
  - the section, its count and its rows leave the board;
  - `derived.exported.categories` has no such key, and none of its channels appear in any other category;
  - `exportRecipeText()` holds exactly one op, `{ op: "removeCategory", name, channels: "delete" }`.
- **Move them to <target>:**
  - the category is gone from the board and the export;
  - its channels are appended to the target in their original order, skipping names the target already has;
  - the recipe holds `channels: { moveTo: target }`.
- **Replay:** `importRecipe(exportRecipeText())` into a reset store rebuilds a lineup without the
  category. The exported lineup is identical to the one before (`date` included, through `setClock`).
- **Cancel:** no change to the board, the export or the recipe ops.
- **Undo:** undo brings the category back in its original position, and the recipe's ops are empty
  again. Redo removes it again.
- **A category added in this session and then deleted** leaves no ops in the exported recipe: `compactOps`
  cancels the add/remove pair. Pin this behaviour.

`e2e/delete-category.spec.ts` uses `mockUpstream` and `startBoard` (All 11743):

- Click `Delete <category>` on a base category, keep "Delete N channels", and confirm. The section
  disappears.
- The downloaded lineup has no such key.
- The exported recipe has one `removeCategory` op with that name.
- Importing that recipe in a fresh context shows a board without the category, and its download equals
  the first one except `date`.

## Out of scope

Remove Spanish (a batch of the same op), which is covered by `board.itest.tsx`. Region categories have no
Delete button.
