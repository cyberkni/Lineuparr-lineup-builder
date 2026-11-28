# LB-14 · `assembleLineup`, `exportLineup`, source/notes + base-only golden

**Wave 1 · Sonnet · Depends on: LB-01, LB-02**

## Goal

Turn the edited working lineup plus region categories into a Lineuparr file that follows
LINEUP-FORMAT.md exactly, with untouched base channels passed through field for field.

## Read

- Spec: *Output generation* (Header, Region channels table, bullets), *Data findings → Lineuparr
  lineup format*, *Testing strategy → Golden files*.
- Plan README: export contracts.

## Owns

`src/core/export/lineup.ts`, `src/core/export/lineup.test.ts`, `tests/goldens/base-only.json`.

## Signatures

```ts
assembleLineup(input: ExportInput): WorkingLineup
exportLineup(input: ExportInput): Lineup               // = fromWorking(assembleLineup(input))
buildSource(args: { base: BaseRef; baseSha?: string; zips: string[]; iptvDate: string | null }): string
buildNotes(regions: Region[]): string
type ExportInput = { lineup: WorkingLineup; regionCategories: Category[];
                     placement: Recipe["regionPlacement"]; meta: Recipe["meta"];
                     source: string; notes: string; today: string };
```

## Rules

- **Placement.** `"end"` → region categories appended in given order. `{ after: name }` → inserted
  right after that category, in order; if `name` is missing, append at end.
- **Header.** Output key order: `package`, `date`, `description`, `source`, `notes`, then any other
  header keys from the base in their original order, then `categories`.
  `package` = `meta.package`; `description` = `meta.description` if set, else base value (omit if neither);
  `date` = `today`; `source`, `notes` = inputs.
- **Pass-through.** Base channel objects are emitted unchanged (same keys, same key order, same values,
  unknown fields included, `number` ranges kept as strings).
- `buildSource` → `Lineup Builder: base <path>@<sha7>; regions <zip, zip>; iptv-org <YYYY-MM-DD>`.
  URL base: `base <url>`; embedded: `base uploaded`; no regions: `regions none`; no iptv date: omit
  that clause. `sha7` = first 7 chars; no sha → `@<ref>`.
- `buildNotes` → one line `Built with Lineup Builder (recipe@1).` then one line per region:
  `<category>: zip <zip>[, DMA <override>]; rules: <action> <field> <match,…> | …; dedupe on|off`.
  No regions → first line only. Lines joined with `\n`.

## Tests (acceptance)

- **Base-only golden:** for `US_Verizon-FIOS-All-11743_lineup.json`, `exportLineup` with no ops, no
  regions, `meta.package` = base package, `today: "2026-01-01"`, fixed `source`/`notes` → matches
  `tests/goldens/base-only.json` via `toMatchFileSnapshot`. Separately assert that, excluding
  `date`/`source`/`notes`, the output deep-equals the parsed fixture.
- Placement end / after / after-missing.
- Unknown top-level header keys and unknown channel keys survive; key order of a channel object preserved.
- `buildSource` and `buildNotes`: every branch above, including an en-dash category name.

## Out of scope

Validation (LB-13). Building region channel rows (LB-18). Recipe meta editing (UI).
