# LB-30 · `resolveRegion` orchestrator + region goldens

**Wave 2 · Sonnet · Depends on: LB-14, LB-15, LB-16, LB-17, LB-18, LB-21**

## Goal

Wire pipeline steps 1–12 into one pure function and lock the behavior with the spec's worked example
and golden files for three markets.

## Read

- Spec: *Regional resolution pipeline* (all), *Worked example*, *Testing strategy* (golden + region
  regression items), *Staged build plan → Stage 5* acceptance.
- Plan README: `RegionData`, `RegionResult`, decision 13 (subchannel names), *Wave 1 findings*.
- `public/data/corrections.json` and `docs/corrections.md` as merged by LB-21.

## Owns

`src/core/regions/resolve.ts`, `src/core/regions/resolve.test.ts`, `src/core/regions/goldens.test.ts`,
`tests/goldens/region-nyc.json`, `tests/goldens/region-denver.json`, `tests/goldens/region-bay-area.json`,
`tests/goldens/region-all-three.json`, plus the Wave 1 corrections follow-up:
`public/data/corrections.json`, `docs/corrections.md`, `src/core/corrections.test.ts`.

## Step 0 — corrections follow-up (do this first, in its own commit)

- Add `"languages": ["eng"]` to the WNBC, WPIX and WRNN entries in `public/data/corrections.json`
  (their iptv-org feeds are all tagged `eng`; WNBC is NBC, WPIX is The CW, WRNN is Shop LC, all
  English-language). Add matching evidence rows to `docs/corrections.md` (source: the same Wikipedia
  articles LB-21 cites; checked date = today).
- In `src/core/corrections.test.ts`, add: every station entry that has an `addFeeds` item with
  `primary: true`, or a string `primaryChannel` not among the station's fixture feeds, also sets a
  non-empty `languages`. The test must fail on `main` before your data change.

## Behavior

```ts
resolveRegion(region, data) {
  // 1. zip → DMA: zip must be /^\d{5}$/ (string). dma = region.dmaOverride ?? data.zipDma[region.zip]
  //    unknown → { regionId, dma: null, dmaName: null, error: "unknown-zip", rows: [], channels: [] }
  // 2. cityCodes = data.dmas[String(dma)]?.cities ?? []
  // 3–4. groupFeeds(data.feeds, cityCodes)
  // 5. applyCorrections(..., data.corrections, dma, cityCodes)
  // 6. pickPrimary(..., data.corrections, data.channels, dma)
  // 7–10. filterStations(stations, region)
  // 11–12. regionChannels(rows, region)
}
```

Use `tests/fixtures/` data plus the **real** `public/data/corrections.json` for all tests here.
The fixture DMA city lists are a subset of the real markets (NYC: 8 of 51 codes), so "exact set" below
is exact **with respect to the fixtures**.

## Tests (acceptance)

- **07036 exact set** (spec worked example): region from `newRegion("07036", …)` with rules =
  `expandPresets("no-spanish")`, `preferNetwork: { PBS: "WNET" }` **and
  `excludeStations: ["WTBY", "WRNN"]`**, full-power stations the spec's table missed (README *Wave 0
  findings*) → kept callsigns exactly `{WCBS, WNBC, WNYW, WABC, WPIX, WNET, WWOR, WPXN}` (WPXN is NYC by
  owner decision; it is kept with network `"ION TV"`); WNJB excluded by dedupe → WNET; WNJU and WXTV excluded by
  rule 0 (network). WXTV comes from iptv-org feeds plus LB-21's `addFeeds`/`network` correction (its
  `origin` is `"iptv-org"`, not `"correction"`). Assert every other station in the result has exactly one
  reason: WFUT by rule 0 (network `UniMas` matched via `fold`), low-power stations by `lowPower`,
  WTBY/WRNN by `manual`. **WWOR must be kept by its own merit** — assert it is not a dedupe loser to
  WRNN (that is what LB-21's WRNN correction prevents). WRNN is excluded by hand because it is a Shop LC
  (shopping) station that is not part of the worked example, not because it duplicates WWOR.
- Same region **without** `excludeStations`: assert WTBY and WRNN are also kept, and WWOR and WPXN still
  are; WRNN has network `"Shop LC"` and no `MNT.us` feed; WTBY has network `null` and no primary;
  WWOR has network `"MNT"`.
- Languages after Step 0: WNBC, WPIX, WRNN have `["eng"]`; WNJU, WXTV, WFUT have `["spa"]`.
- A subchannel opted in via `includeSubchannels: ["WPIX/AntennaTV.us"]` is named `"WPIX Antenna TV"`
  (decision 13) and numbered right after WPIX.
- Unknown zip `00000` → error state, never an empty-but-ok region; `dmaOverride: 501` on it → resolves.
- Leading zero: zip `"07036"` resolves; a recipe that somehow stored `7036` is rejected by the schema
  (string), not silently padded.
- Determinism: shuffled `feeds` and `channels` (seeded, 20 runs) → deep-equal results.
- **Goldens** (`toMatchFileSnapshot`): export the Verizon FIOS fixture with
  (a) NYC region as above, (b) Denver 80205 defaults, (c) Bay Area 94040 defaults, (d) all three in that
  order, `today: "2026-01-01"`, fixed source/notes. (d) also asserts `findNumberOverlaps` → `[]` and
  three region categories at the end.
- WPIX is not an ABC dedupe candidate after its correction.

## Out of scope

UI. Store memoization (LB-32).
