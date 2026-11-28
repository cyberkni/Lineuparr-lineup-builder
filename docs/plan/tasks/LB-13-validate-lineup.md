# LB-13 · `validateLineup`

**Wave 1 · Haiku · Depends on: LB-01**

## Goal

Implement the pre-download validator. Errors block download; warnings are shown but allowed.

## Read

- Spec: *Output generation → Validation before download*.
- Plan README: `validateLineup`, `Issue`, `FILE_NAME_RE` contracts; decision 1.

## Owns

`src/core/export/validate.ts`, `src/core/export/validate.test.ts`.

## Signature

```ts
validateLineup(w: WorkingLineup, fileName: string): { errors: Issue[]; warnings: Issue[] }
```

## Checks (in this order; collect all, do not stop at the first)

| Code | Level | Rule |
| --- | --- | --- |
| `BAD_FILE_NAME` | error | `fileName` does not match `FILE_NAME_RE` (`/^[A-Z]{2}_[A-Za-z0-9-]+_lineup\.json$/`) |
| `DUPLICATE_CATEGORY` | error | two categories with the same `name` (exact match); one issue per extra occurrence, `category` set |
| `EMPTY_CATEGORY` | error | category has 0 channels; `category` set |
| `DUPLICATE_CHANNEL` | error | two channels in the **same** category share `name`; `category`, `channel` set. Same name in different categories is fine |
| `BAD_NUMBER` | error | `number` is not a non-negative integer and not a string matching `/^\d+(-\d+)?$/` with a ≤ b |
| `DUPLICATE_NUMBER` | warning | the same first number (`firstNumber`) is used by channels with **different names**; one issue per number |
| `NUMERIC_CATEGORY_NAME` | warning | category name matches `/^(0|[1-9]\d*)$/` (JS would reorder it on export) |
| `SCHEMA` | error | `LineupSchema.safeParse(fromWorking(w))` fails; message = first issue path + message |

`message` is one plain English sentence a user can act on, e.g.
`Category "Favorites" is empty. Add a channel or delete the category.`

## Tests (acceptance)

- One positive and one negative test per code.
- A real fixture lineup (`US_Verizon-FIOS_lineup.json` via `toWorking`) has zero errors.
- Same channel copied into two categories with the same number → no `DUPLICATE_NUMBER` warning.
- `"923-946"` valid; `"946-923"` → `BAD_NUMBER`; `-1` → `BAD_NUMBER`.
- File names: `US_Dan-Custom_lineup.json` ok; `us_x_lineup.json`, `US_Dan Custom_lineup.json`,
  `US_Dan_lineup.JSON` → `BAD_FILE_NAME`.

## Out of scope

Producing the lineup (LB-14). UI display of issues (LB-40).
