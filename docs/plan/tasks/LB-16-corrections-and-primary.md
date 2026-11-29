# LB-16 · Corrections + primary feed (pipeline steps 5–6)

**Wave 1 · Sonnet · Depends on: LB-01**

## Goal

Apply curated corrections to grouped stations, then pick each station's primary (network-affiliate)
feed and derive its network, languages, categories, subchannels and low-power flag.

## Read

- Spec: *Data model → corrections.json*; *Regional resolution pipeline* steps 5–6; *Data findings →
  What this means for the design*; *Tricky behaviors* (correction add/drop item).
- Plan README: `Corrections`, `RawStation`, `Station` types; decisions 4 and 5.

## Owns

`src/core/regions/correct.ts`, `src/core/regions/correct.test.ts`.

## Signatures

```ts
applyCorrections(stations: RawStation[], c: Corrections, dma: number, cityCodes: string[]): RawStation[]
pickPrimary(stations: RawStation[], c: Corrections, channels: IptvChannel[], dma: number): Station[]
MAJOR_NETWORKS: readonly string[]
```

`isLowPowerCallsign` is owned by LB-15. Import it from `./callsign`; until LB-15 merges it throws, so in
your tests mock it with `vi.mock("./callsign", ...)` using the rule from the LB-15 card.

## Rules

**`applyCorrections`** (does not mutate input):
- `dropFeeds`: remove feeds whose `channelId` is listed.
- `addFeeds`: append `Feed { key: "<CS>/<channel>", channelId: channel, feedId: CS, name: name ?? display,
  altNames: [], languages: [], isMain: false, cityCode: station.cityCode }` unless the key already exists.
- `add`: if no station has this callsign **and** (`add.dma === dma` or `add.cityCode ∈ cityCodes`),
  create `RawStation { callsign, display: add.display, cityCode: add.cityCode, origin: "correction",
  feeds: [one synthetic Feed] }`. The synthetic feed's `channelId` is the id of the iptv-org channel whose
  `name` equals `add.network` (case-insensitive) when `pickPrimary` resolves it; in this function use
  `"correction:<network>"` and let `pickPrimary` map it (keeps this function free of `channels`).
- Keep output sorted by callsign; feeds sorted as in LB-15.

**`pickPrimary`**, per station, with `corr = c.stations[callsign]`:
1. If `corr` has key `primaryChannel` and it is a string → the feed with that `channelId`.
   If it is explicitly `null` → no primary.
2. Else the feed from an `addFeeds` entry with `primary: true`.
3. Else the first feed whose channel `name` (looked up in `channels` by id; for `correction:<n>` use `<n>`)
   is in `MAJOR_NETWORKS`, compared with `fold` (plan README decision 11: case- **and diacritic**-insensitive,
   so iptv-org's `"UniMas"` matches `"UniMás"`). Ties: feeds are already sorted (LB-15), so "first" is stable.
4. Else the first feed with `isMain`.
5. Else no primary.
- `network` = `corr.network` ?? primary channel's `name` ?? `null`.
- `languages` = `corr.languages` ?? primary feed's `languages` ?? `[]`. An `addFeeds` primary has
  `languages: []`, so a correction that adds its station's primary must also set `languages`
  (README *Wave 1 findings*; enforced by `src/core/corrections.test.ts`, not by this function).
- `categories` = primary channel's `categories` ?? `[]`. (Add `categories: string[]` to `Station`; this
  is in the frozen contract.)
- `subchannels` = all feeds except the primary. `lowPower = isLowPowerCallsign(display)`. `dma` = the arg.
- `MAJOR_NETWORKS = ["ABC","CBS","NBC","FOX","PBS","The CW","CW","MyNetworkTV","MNT","ION","ION TV","Telemundo",
  "Univision","UniMás","Estrella TV","Azteca América","LATV","TeleMundo Puerto Rico"]`.
  `"MNT"` is the iptv-org name of `MNT.us` (MyNetworkTV); `"The CW"` is the name of `TheCW.us`;
  `"ION TV"` is the name of `IONTV.us` (WPXN's network feed).
  In current data `is_main` is `false` on every NYC broadcast feed, so step 3 does nearly all the work.

## Tests (acceptance)

Build small inline `RawStation[]` / `IptvChannel[]` inputs (no fixtures needed).
- WPIX: `dropFeeds: ["ABC.us"]`, `network: "CW"`, `primaryChannel: null` → no ABC feed, network `CW`,
  primary `null`, all remaining feeds are subchannels.
- WNBC: `addFeeds [{channel:"NBC.us", primary:true}]`, `dropFeeds ["Telemundo.us"]` → primary is NBC, network `NBC`.
- WNJU: `languages: ["spa"]` overrides feed's `eng`.
- `add` (use a fictional callsign such as `WZZZ`): creates a station only when dma matches or the city
  code is in the list; not for dma 751. `add` for a callsign that **already exists** is a no-op.
- WXTV as it really is: an existing station with feeds `GreatEntertainmentTelevision.us`, `RewindTV.us`,
  `TrueCrimeNetwork.us`, `UniMas.us` (all `eng`). With no correction → primary `UniMas.us` (via `fold`),
  network `"UniMas"`. With `addFeeds [{channel:"Univision.us", primary:true}]`, `network: "Univision"`,
  `languages: ["spa"]` → primary is the Univision feed, network `Univision`, languages `["spa"]`.
- WWOR with an `MNT.us` feed and no correction → primary `MNT.us`, network `"MNT"`.
- No correction: CBS feed beats 365BLK even if 365BLK sorts first and has `isMain`.
- No major-network feed, one `isMain` feed → it is primary; neither → `primary: null`.

## Out of scope

Rules, dedupe, naming (LB-17, LB-18). The data in `public/data/corrections.json` (LB-21).
