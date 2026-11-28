# LB-15 · Callsign normalization + feed grouping (pipeline steps 3–4)

**Wave 1 · Sonnet · Depends on: LB-01, LB-02**

## Goal

From raw iptv-org feeds and a DMA's city codes, produce one `RawStation` per callsign with its feeds.

## Read

- Spec: *Regional resolution pipeline* steps 3–4 and 7 (low-power pattern); *Data findings* (NYC
  table); *Testing strategy → Tricky behaviors* (callsign normalization item).
- Plan README: `Feed`, `RawStation` types; decision 5 (feed key).

## Owns

`src/core/regions/callsign.ts`, `src/core/regions/callsign.test.ts`.

## Signatures

```ts
normalizeCallsign(feedName: string, feedId: string): string | null
isLowPowerCallsign(display: string): boolean
groupFeeds(feeds: IptvFeed[], cityCodes: string[]): RawStation[]
```

## Rules

- **Callsign shape:** `/^[KW]([A-Z]{2,3}|\d{2}[A-Z]{2})$/` (full-power 3–4 letters, or translator `K14AB`).
- `normalizeCallsign`:
  1. Take `feedName` upper-cased and trimmed. Strip one hyphenated suffix `-(TV|DT|LD|CD|D)` . If what
     remains is callsign-shaped, return it. (`WCBS-TV` → `WCBS`, `KDEN-LD` → `KDEN`.)
  2. If `feedName` itself is callsign-shaped, return it.
  3. Else use `feedId` upper-cased. If callsign-shaped, return it.
  4. Else, if `feedId` has length ≥ 5 and ends in `TV|DT|LD|CD`, strip that and return the rest **only
     if** callsign-shaped. (`WCBSTV` → `WCBS`, `KGODT` → `KGO`; `KCTV` and `WTVJ` are 4 letters and
     are never stripped.)
  5. Else `null` (feed is ignored).
- `isLowPowerCallsign(display)`: `/-(LD|CD)$/i` or translator shape `/^[KW]\d{2}[A-Z]{2}/i`.
- `groupFeeds`:
  - Use only feeds with at least one `broadcast_area` entry `ct/<code>` where `<code>` ∈ `cityCodes`.
    Ignore `s/`, `r/`, `c/` areas (v1).
  - Group by normalized callsign. `Feed.key = "<CALLSIGN>/<feed.channel>"`, `cityCode` = smallest
    matching code (sorted), `isMain = feed.is_main`, `altNames = feed.alt_names`.
  - `RawStation.display` = the feed `name` (trimmed) that normalizes to the callsign and contains a
    hyphenated suffix, if any; else the callsign. `cityCode` = smallest among its feeds. `origin = "iptv-org"`.
  - Output sorted by callsign; each station's feeds sorted by `channelId`, then `feedId`. Duplicate
    `key`s within a station collapse to the first.
  - Pure and deterministic: shuffling the input `feeds` array gives deep-equal output.

## Tests (acceptance)

- Table test for `normalizeCallsign`: `WCBS-TV`, `WNYW`, `WNET`, `WCBSTV` (name not shaped, id is),
  `KGODT`, `KCTV`, `WTVJ`, `K14AB-D`, `"PBS Kids"` + id `WNETDT2` (→ null unless shaped), lowercase input.
- `isLowPowerCallsign`: `KDEN-LD` true, `WNYZ-LD` true, `K14AB` true, `WCBS-TV` false.
- On the fixture feeds with NYC city codes: stations include `WCBS`, `WABC`, `WNYW`, `WPIX`, `WNBC`,
  `WNET`, `WNJB`, `WWOR`, `WNJU`, **and `WXTV`** (from `WXTV-DT` feeds, id `WXTVDT`, under `ct/USPAT`;
  `display` = `"WXTV-DT"`; the spec's "WXTV not present" is out of date); `WCBS` has feeds for `CBS.us`, `365BLK.us`, `Create.us`, `Dabl.us`
  (assert against the fixture's actual ids; adjust names if the fixture differs and say so in your report).
- A feed tagged only `s/US-NY` is excluded.
- Note: in current data every NYC broadcast feed has `is_main: false`; do not rely on `isMain` in tests.
- Shuffle determinism (run 20 shuffles with a seeded RNG).

## Out of scope

Corrections, primary-feed choice, filtering (LB-16, LB-17).
