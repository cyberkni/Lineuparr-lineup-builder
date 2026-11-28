# LB-17 · Low-power cut, rules, dedupe, manual exclude (pipeline steps 7–10)

**Wave 1 · Sonnet · Depends on: LB-01**

## Goal

Decide, for every resolved station in a region, whether it is kept or excluded, and record exactly
one reason for each exclusion.

## Read

- Spec: *Data model → Region* (Rule type, No Spanish preset); *Regional resolution pipeline* steps 7–10;
  *Worked example* table; *Tricky behaviors* (Spanish tagged `eng`, preferNetwork already excluded).
- Plan README: `Station`, `StationRow`, `ExclusionReason`; decisions 2 and 6.

## Owns

`src/core/regions/filter.ts`, `src/core/regions/filter.test.ts`.

## Signatures

```ts
filterStations(stations: Station[], region: Region): StationRow[]
expandPresets(name: "no-spanish"): Rule[]
```

## Rules

Process in this order; once a station is excluded its reason never changes.

1. **Low-power (step 7):** `station.lowPower && !region.showLowPower` → `{ by: "lowPower" }`.
2. **Rules (step 8):** for each remaining station, evaluate `region.rules` in order; the first rule
   that matches decides (`include` → kept, stop; `exclude` → `{ by: "rule", ruleIndex }`, 0-based).
   No rule matches → kept. Matching uses `fold` (plan README decision 11: case- and diacritic-insensitive):
   - `network`: `station.network` equals any `match` entry.
   - `language`: any of `station.languages` equals any entry.
   - `category`: any of `station.categories` equals any entry.
   - `callsign`: `station.callsign` matches any entry, where `*` is a glob wildcard (`W*`, `*LD`).
3. **Dedupe (step 9),** only if `region.dedupeByNetwork !== false`: group *kept* stations with a
   non-null network by `fold(network)`. For a group of ≥ 2:
   - `prefer = region.preferNetwork[<network as written in the key, matched case-insensitively>]`.
   - If `prefer` is a kept member → chosen.
   - Else (absent, or names a station not kept) → chosen = first by (full-power before low-power, then
     callsign A→Z). If `prefer` named an existing but excluded station, set `dedupe.preferIgnored = prefer`.
   - Every other member → `{ by: "dedupe", keptCallsign: chosen }`.
   - Every member's row gets `dedupe = { network, candidates (sorted), chosen, preferIgnored? }`.
4. **Manual (step 10):** callsigns in `region.excludeStations` that are still kept → `{ by: "manual" }`.
   (Decision 6: the dedupe loser is not resurrected.)

Output: one row per input station, same order as input.

`expandPresets("no-spanish")` returns exactly:
```ts
[{ action: "exclude", field: "network", match: ["Telemundo","Univision","UniMás","TeleXitos",
   "Estrella TV","Azteca América","LATV","TeleMundo Puerto Rico"] },
 { action: "exclude", field: "language", match: ["spa"] }]
```

## Tests (acceptance)

Use inline `Station` builders.
- Each step in isolation; first-matching-rule-wins with an `include` before an `exclude`; callsign globs.
- WNJU with network `Telemundo` and languages `["eng"]` is excluded by the No Spanish **network** rule (ruleIndex 0).
- A station with network `"UniMas"` (iptv-org spelling, no accent) is excluded by the No Spanish network
  rule, whose match list says `"UniMás"`.
- WNET + WNJB both PBS, `preferNetwork {PBS:"WNET"}` → WNJB `{by:"dedupe", keptCallsign:"WNET"}`.
- `preferNetwork {PBS:"WNJB"}` but a callsign rule excluded WNJB → WNET chosen, `preferIgnored: "WNJB"`.
- Full-power beats low-power in default dedupe even when the low-power callsign sorts first.
- `dedupeByNetwork: false` → both kept.
- Manual exclude of the dedupe winner leaves both excluded with distinct reasons.
- Property: every row is kept or has exactly one reason; output length = input length.

## Out of scope

Subchannels, naming, numbering (LB-18). Wiring the steps together (LB-30).
