# LB-18 · Region channel rows, number overlaps, `newRegion` (pipeline steps 11–12)

**Wave 1 · Haiku · Depends on: LB-01**

## Goal

Turn kept stations into Lineuparr channel objects with the spec's naming, aliases and numbers; detect
number-block overlaps; create default regions.

## Read

- Spec: *Output generation → Region channels* (table + bullets); *Regional resolution pipeline* steps
  11–12; *UI spec → Regions drawer* (overlap warning); *Data model → Region* (field defaults).
- Plan README: `StationRow`, `NumberOverlap`, `Region` types.

## Owns

`src/core/regions/channels.ts`, `src/core/regions/channels.test.ts`.

## Signatures

```ts
regionChannels(rows: StationRow[], region: Region): Channel[]
findNumberOverlaps(blocks: { id: string; start: number; count: number }[], baseNumbers: number[]): NumberOverlap[]
newRegion(zip: string, opts: { existing: Region[]; baseNumbers: number[]; dmaName: string | null;
                               channelEstimate?: number }): Region
```

## Rules for `regionChannels`

- Take rows with `status.kind === "kept"`, sorted by `station.callsign`.
- Walk them with one counter starting at `region.numberStart`. Each station gets the next number; then
  each of its subchannels whose `key` is in `region.includeSubchannels` (in the station's subchannel
  order) gets the next number. (Resolved ambiguity: with no subchannels opted in, primaries are
  `numberStart + i`, exactly as the spec says.)
- Station channel:
  - `name`: `"<display> (<network>)"`, or `"<display>"` when `network` is null. Example `WCBS-TV (CBS)`.
  - `aliases`, de-duplicated, in this order: `callsign`; `display` if different; each of the primary
    feed's `altNames` that is callsign-shaped (`/^[KW][A-Z0-9]{2,5}(-[A-Z]{1,2})?$/i`);
    `"<callsign> <network>"` when network is set. Example `["WCBS","WCBS-TV","WCBS CBS"]`.
  - no `epg_ids`.
- Subchannel channel (feed `f`, its channel name `sub` = `f.name` if it is not callsign-shaped, else the
  `channelId` without `.us`):
  - `name`: `"<display> <sub>"`. Example `WPIX Antenna TV`. No `(<network>)` suffix: this overrides the
    spec table's `<display> <Subchannel> (<network>)` (README decision 13).
  - `aliases`: `["<callsign> <sub>"]` only (never the bare callsign).
- `number` is an integer.

## Rules for `findNumberOverlaps`

- Block range = `[start, start + count - 1]`; skip `count <= 0`.
- Every overlapping pair of blocks (sorted by `id`) → `{ a, b, from, to }` (intersection).
- Every block containing any base number → `{ a: id, b: "base", from: min, to: max }` of those base numbers.
- Output sorted by `a`, then `b`.

## Rules for `newRegion`

- `id`: slug of `dmaName` (lowercase, non-alphanumerics → `-`, trimmed), else `zip-<zip>`; append
  `-2`, `-3`… until unique among `existing`.
- `category`: `"Local – " + short` (en dash U+2013), `short` = `dmaName` up to the first `-` or `(`,
  trimmed; `dmaName` null → `"Local – " + zip`.
- `numberStart`: the smallest of 2000, 2100, 2200, … such that `[start, start+99]` contains no base number
  and does not overlap any existing region's `[numberStart, numberStart+99]`.
- Defaults: `rules: []`, `preferNetwork: {}`, `dedupeByNetwork: true`, `includeSubchannels: []`,
  `excludeStations: []`, `showLowPower: false`, no `dmaOverride`.

## Tests (acceptance)

- Names/aliases/numbers for: plain station, station with null network, station with two opted-in
  subchannels (numbers 2000, 2001, 2002, next station 2003), subchannel never gets the bare callsign alias.
- Excluded rows produce no channels.
- Overlaps: disjoint blocks → `[]`; overlapping pair → one issue with the right intersection; base hit.
- `newRegion`: en dash in category; id uniqueness; numberStart skips a block used by base numbers 2050
  and by an existing region at 2100 → 2200; leading-zero zip kept as string.

## Out of scope

Choosing which stations are kept (LB-17). UI warnings (LB-42).
