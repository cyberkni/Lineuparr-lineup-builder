# LB-20 · Recipe IO: serialize, parse, autosave, `?recipe=`

**Wave 1 · Haiku · Depends on: LB-01**

## Goal

Read and write recipe files safely. Parsing never throws and always explains failures in plain English.

## Read

- Spec: *Data model → Recipe*; *UI spec → Persistence*; *Tricky behaviors* (unicode round-trip,
  corrupt/older-schema import).
- Plan README: recipe IO contract.

## Owns

`src/core/recipe/io.ts`, `src/core/recipe/io.test.ts`.

## Rules

- `serializeRecipe(r)`: `JSON.stringify` with keys in this order at the top level: `schema`, `meta`,
  `base`, `ops`, `regions`, `regionPlacement`; inside `meta`: `package`, `description`, `fileName`;
  inside each region: the field order of the `Region` type in the spec. 2-space indent, trailing `\n`.
  Drop `undefined` fields. Do **not** compact ops here (the store does that).
- `parseRecipe(text)`, returning `{ ok: false, error }` for:
  - invalid JSON → `"This file is not valid JSON (<parser message>)."`
  - not an object or no `schema` → `"This file is not a Lineup Builder recipe."`
  - `schema` starts with `lineup-builder/recipe@` but is not `@1` →
    `"This recipe uses format <x>, which this version of Lineup Builder cannot read."`
  - Zod failure → `"The recipe is damaged: <path>: <message>"` for up to 3 issues, joined with `; `.
  On success apply defaults: region `dedupeByNetwork` → `true`, missing arrays → `[]`, missing
  `preferNetwork` → `{}`, missing `showLowPower` → `false`, missing `regionPlacement` → `"end"`.
- `loadAutosave(s = localStorage)`: read `AUTOSAVE_KEY`; any exception or parse failure → `null`.
- `saveAutosave(r, s = localStorage)`: write `serializeRecipe(r)`; swallow quota/security errors
  (return silently; the recipe file is the durable copy).
- `recipeUrlFromSearch(search)`: `new URLSearchParams(search).get("recipe")`; return it only if it parses
  as an `http:` or `https:` URL, else `null`.

## Tests (acceptance)

- Round trip: `parseRecipe(serializeRecipe(r))` deep-equals `r` for a recipe with every op type, two
  regions, an embedded base, and a category `"Local – New York"` (en dash) — byte-identical on re-serialize.
- Each error branch above with the exact message prefix.
- Defaults filled for a minimal region.
- Autosave with a fake `Storage`: round trip; `getItem` throwing → `null`; `setItem` throwing → no throw.
- `recipeUrlFromSearch`: encoded https URL ok; `javascript:` → null; missing → null.

## Out of scope

Fetching the URL (LB-19). Compaction (LB-12). UI (LB-40, LB-43).
