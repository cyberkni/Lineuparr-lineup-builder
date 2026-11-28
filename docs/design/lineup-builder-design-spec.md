<!--
Snapshot of the Claude Docs design spec, kept in the repo for safekeeping.
Source: https://claude.ai/artifact/CktYGTGUkRMt8SZeMCoAme (doc rev 29, exported 2026-11-28).
The live doc is the source of truth until it is retired; re-export to refresh this file.
Diagrams: diagrams/*.jsx are the original widget sources; diagrams/*.svg are static light-theme renders.
-->

# Lineup Builder — Design Spec

Nov 28, 2026 · @Dan Van Derveer

## Summary and decisions

Lineup Builder is a static, browser-only web app. It loads a base Lineuparr lineup, lets you reshape its categories, and adds local broadcast channels for one or more zip codes. It then exports a Lineuparr-ready `US_<Name>_lineup.json`. All configuration is stored as a portable **recipe** file that you can replay on a fresh session.

**Goals**

1. Load a base lineup from the Lineuparr repo, a URL, or an uploaded file.
2. Show channels grouped by category: rename, add, and remove categories; move or duplicate channels between them.
3. Add regional (local OTA) channels for several zip codes, with filter rules per region.
4. Save and restore everything from one recipe file. Browser storage is only a convenience cache.
5. Export a valid lineup JSON file for Lineuparr.

**Decisions made in Q&A**

| Topic | Decision |
| --- | --- |
| Zip resolution | Zip → county → Nielsen DMA, using community public data, built at build time |
| Subchannels | The primary network affiliate per callsign is checked by default. Subchannels are listed but opt-in |
| Hosting | Static SPA with no backend. Python + uv is used only for the build-time data script |
| Stack | Vite + React + TypeScript, dnd-kit for drag and drop |
| Config | Recipe = base lineup ref + ordered edit ops + region definitions |
| Region categories | One category per region, e.g. "Local – New York" (renamable) |
| Numbering | A configurable number block per region, e.g. NYC 2000+, Denver 2100+ |
| Naming | Callsign + network, e.g. "WCBS-TV (CBS)". Bare callsigns go in `aliases` |
| Bad upstream data | A curated `corrections.json` bundled in the repo. No per-station editing UI |
| Region controls | Filter rules (language, network, category, callsign) and one-per-network dedupe |

**Out of scope:** writing files directly into Dispatcharr, non-US regional lookup, and editing stream or EPG matching.

## Data findings

The Lineuparr format is simple. The hard part is iptv-org: it has no zip or market data, it spreads one TV market across many city codes, and its local metadata contains errors.

**Lineuparr lineup format** (from `docs/LINEUP-FORMAT.md` and a survey of the 29 bundled files)

- Top-level keys: `package`, `date`, `description`, `source`, `notes` (optional), `categories`. Only `categories` is required.
- `categories` is an ordered object: `{"<Category>": [channel, ...]}`.
- Channel fields seen: `name` and `number` (all 7,485 entries), `aliases` (1,258), `epg_ids` (434), `addon` (391), `notes` (52). `number` may be a range string like `"923-946"`, and Lineuparr reads the first number.
- In the filename `{CC}_{Provider}_lineup.json`, the country code is the default match country. Hyphens in the provider part become spaces in the dropdown label.
- A channel can be marked foreign with a `UK_` name prefix or a category prefix such as `UK| International`.
- An alias that is *entirely* a US callsign (`WWOR`, `WWOR-TV`) matches any stream containing that callsign. This is the main hook for regional channels.
- Base files live in `Lineuparr/*.json` in [PiratesIRC/Dispatcharr-Lineuparr-Plugin](https://github.com/PiratesIRC/Dispatcharr-Lineuparr-Plugin). There are 10 US files, e.g. `US_Verizon-FIOS-All-11743_lineup.json` with 13 categories including `Local` and `Spanish`.

**iptv-org model** ([iptv-org/database](https://github.com/iptv-org/database), CSVs in `/data`, JSON mirror at `iptv-org.github.io/api/*.json`)

- `channels.csv` holds networks and brands (`CBS.us`, `Telemundo.us`), with `network`, `owners`, `country`, `categories`.
- `feeds.csv` holds local stations as feeds of a channel: `channel, id, name, alt_names, is_main, broadcast_area, timezones, languages, format`. Example: `CBS.us, WCBSTV, WCBS-TV, …, ct/USNYC, America/New_York, eng`.
- `broadcast_area` prefixes: `c/` country (32k feeds), `ct/` city (11k), `s/` subdivision (1.4k), `r/` region (1k). The `ct/` code is effectively the city of license.
- `cities.csv` holds `country, subdivision, code, name, wikidata_id`, with 13.8k US rows. It has no county and no coordinates.

**The NYC market spans five iptv-org city codes**

| Callsign | Feeds under that callsign | City code |
| --- | --- | --- |
| WCBS-TV | CBS, 365BLK, Create, Dabl | ct/USNYC |
| WABC-TV | ABC, Charge, HSN, Localish | ct/USNYC |
| WNYW | Fox, Catchy Comedy, Fox Weather, Movies!, Roar | ct/USNYC |
| WPIX | **ABC (wrong)**, Antenna TV, Court TV, QVC, Rewind TV | ct/USNYC |
| WNBC | **Telemundo (wrong)**, TeleXitos; NBC feed missing | ct/USNYC |
| WNET | PBS, PBS Kids, World | ct/USEWR (Newark) |
| WNJB | PBS, NHK World | ct/USNBJ (New Brunswick) |
| WWOR-TV | MyNetworkTV, Buzzr, Heroes & Icons, Roar | ct/USUYK (Secaucus) |
| WNJU | Telemundo, TeleXitos (tagged `eng`) | ct/USLDJ (Linden) |
| WXTV | not present | — |

**What this means for the design**

- Region lookup must be by DMA. A single city code misses WNET, WNJB and WWOR.
- A language filter alone cannot remove Spanish channels: WNJU's Telemundo feed is tagged `eng`. Network-based rules (Telemundo, Univision, UniMás, Estrella, TeleXitos) are the reliable filter.
- `corrections.json` must be able to **add** stations (WNBC's NBC feed, WXTV), **fix** network and language, and **mark the primary feed** per callsign.
- No `is_main` flag reliably marks the primary feed among subchannels. Primary = the feed whose channel is the callsign's network affiliation (from corrections, or a heuristic list of big networks).

## Architecture

The system has two parts. An offline Python build script bakes the market data into static JSON. The React SPA fetches the live lineup and iptv-org data at runtime and does all the editing in the browser.

![Architecture: build-time data, browser runtime](diagrams/architecture.svg)

Only the market tables come from a build step. Lineups and iptv-org data are fetched live, and the recipe file is the only state that travels between sessions.

**Build time: `tools/build_markets.py`** (Python, run with `uv run`)

- Inputs: a community zip→DMA table, or Census ZCTA→county joined to a county→DMA table. Source URL and date are recorded in the output. Also reads iptv-org `cities.csv` and `feeds.csv`, plus Census place and county-subdivision files.
- Resolves every US iptv-org city code that has `ct/` feeds to a DMA. Method: city name + state → Census place or county subdivision → county FIPS → DMA. Fallback: the city's Wikidata county (P131), resolved at build time. Last resort: a manual entry in `corrections.json` under `cityDma`.
- Outputs to `public/data/`:
  - `zip-dma.json`: `{ "07036": 501, … }`, about 400 KB gzipped.
  - `dmas.json`: `{ 501: { name: "New York", cities: ["USNYC","USEWR","USNBJ","USUYK","USLDJ",…], states: ["US-NY","US-NJ","US-CT","US-PA"] } }`.
  - `build-meta.json`: source URLs, dates, and a count of unresolved cities.
- Runs in CI (GitHub Action) on a weekly schedule or manually. The resulting JSON is committed to the repo.

**Runtime: the SPA** (Vite + React + TS, Zustand for state, dnd-kit for drag and drop, Zod for schemas)

- Fetches base lineups from `raw.githubusercontent.com` (CORS-enabled), using the GitHub contents API to list the `Lineuparr/*_lineup.json` files. URL and file upload are also supported.
- Fetches `channels.json` and `feeds.json` from `https://iptv-org.github.io/api/` (CORS-enabled) and caches them in IndexedDB with a TTL of 24 h.
- Loads `zip-dma.json`, `dmas.json` and `corrections.json` from the app's own static files.
- Pure TypeScript modules for the core logic, with no React inside: `recipe/apply.ts`, `regions/resolve.ts`, `export/lineup.ts`. These carry all the logic and get unit tests.
- Deploys as static files: GitHub Pages, a homelab nginx container, or `npx serve dist`.

**Module layout**

```
src/
  core/        schemas.ts (Zod), recipe/, regions/, export/, corrections.ts
  data/        sources.ts (fetch + IndexedDB cache)
  state/       store.ts (Zustand: recipe + derived lineup)
  ui/          LineupBoard, CategoryColumn, ChannelRow, RegionPanel, RecipeBar
tools/         build_markets.py (uv, inline script deps)
public/data/   zip-dma.json, dmas.json, corrections.json
```

## Data model

The recipe is the only persisted artifact. Everything on screen is derived as `apply(baseLineup, recipe.ops) + resolveRegions(recipe.regions)`.

**Recipe (`*.lineup-recipe.json`, schema v1)**

```ts
type Recipe = {
  schema: "lineup-builder/recipe@1";
  meta: { package: string; description?: string; fileName: string }; // fileName e.g. "US_Dan-Custom_lineup.json"
  base: BaseRef;
  ops: Op[];            // applied in order to the base lineup
  regions: Region[];    // appended after ops, in this order
  regionPlacement: "end" | { after: string }; // where region categories go
};

type BaseRef =
  | { kind: "repo"; repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin"; path: string; ref: string; sha?: string }
  | { kind: "url"; url: string; sha256?: string }
  | { kind: "embedded"; lineup: Lineup };   // for uploaded files
```

- `ref` defaults to `main`. `sha` records the commit used when the recipe was saved. On load, if upstream has moved on, the UI shows a "base updated" banner and replays the ops against the new file.
- An uploaded base is embedded in the recipe, so restoring never depends on a missing file.

**Ops**

```ts
type ChannelRef = { cat: string; name: string; number?: number | string }; // identity in the current state

type Op =
  | { op: "addCategory"; name: string; index?: number }
  | { op: "renameCategory"; from: string; to: string }
  | { op: "removeCategory"; name: string; channels: "delete" | { moveTo: string } }
  | { op: "moveCategory"; name: string; index: number }
  | { op: "moveChannel"; ch: ChannelRef; to: string; index?: number }
  | { op: "copyChannel"; ch: ChannelRef; to: string; index?: number }   // duplicate across categories
  | { op: "removeChannel"; ch: ChannelRef }
  | { op: "reorderChannel"; ch: ChannelRef; index: number };
```

- A channel is identified by category + name, with `number` as a tiebreaker. There is no synthetic ID, so ops survive an upstream rebuild of the base file.
- An op whose target no longer exists is marked **stale**. It is skipped, listed in a "Needs attention" panel, and can be deleted or retargeted. It never fails silently.
- Consecutive ops on the same target are compacted when saving, e.g. rename A→B followed by B→C becomes A→C, so recipes stay readable.

**Region**

```ts
type Region = {
  id: string;                 // slug, e.g. "nyc"
  zip: string;                // "07036"
  dmaOverride?: number;       // set only if the zip lookup is wrong
  category: string;           // "Local – New York" (default: "Local – " + DMA short name)
  numberStart: number;        // 2000
  rules: Rule[];              // evaluated in order; first matching rule wins; default = include
  preferNetwork: Record<string, string>; // dedupe picks, e.g. { "PBS": "WNET" }
  dedupeByNetwork: boolean;   // default true
  includeSubchannels: string[];  // feed keys "WPIX/AntennaTV.us" opted in
  excludeStations: string[];  // callsigns removed by hand
};

type Rule = {
  action: "exclude" | "include";
  field: "language" | "network" | "category" | "callsign";
  match: string[];            // case-insensitive; callsign supports * glob
};
```

A built-in preset called **No Spanish** expands to two rules: exclude network in `[Telemundo, Univision, UniMás, TeleXitos, Estrella TV, Azteca América, LATV, TeleMundo Puerto Rico]`, and exclude language `spa`. Presets are inserted as plain rules, so the recipe stays self-describing.

**Resolved station (derived, never saved)**

```ts
type Station = {
  callsign: string;        // "WCBS"  (iptv-org id stripped of TV/DT/LD/CD suffix)
  display: string;         // "WCBS-TV" (iptv-org feed name)
  dma: number; cityCode: string;
  network: string;         // after corrections, e.g. "CBS"
  languages: string[];
  primary: Feed;           // the network-affiliate feed
  subchannels: Feed[];     // diginets on the same callsign
  origin: "iptv-org" | "correction";
};
```

**`corrections.json` (shipped with the app, edited in git)**

```json
{
  "cityDma":   { "USUYK": 501 },
  "stations": {
    "WPIX":  { "network": "CW", "primaryChannel": null, "dropFeeds": ["ABC.us"] },
    "WNBC":  { "network": "NBC", "addFeeds": [{ "channel": "NBC.us", "primary": true }], "dropFeeds": ["Telemundo.us"] },
    "WNJU":  { "languages": ["spa"] },
    "WXTV":  { "add": { "dma": 501, "cityCode": "USPAT", "network": "Univision", "display": "WXTV-DT", "languages": ["spa"] } }
  }
}
```

Corrections are applied after the iptv-org data is loaded and before any rules run. A recipe never edits corrections. Its `excludeStations` and `preferNetwork` fields are the only per-user overrides.

## Regional resolution pipeline

`resolveRegion(region, data) → { stations: StationRow[], excluded: StationRow[] }` is a pure function. It runs these steps in order, and every excluded station records why it was excluded.

1. **Zip → DMA**: look up `zip-dma.json`; `dmaOverride` wins if set. If the zip is unknown, the region shows an error and the user picks a DMA from a dropdown.
2. **DMA → city codes**: from `dmas.json`.
3. **City codes → feeds**: every iptv-org feed with `broadcast_area` in `ct/<code>` for those cities. State-scoped `s/` feeds are skipped in v1. In v2 they are listed for the DMA's states as optional extras, unchecked by default.
4. **Group by callsign**: the base callsign comes from the feed `name` (`WCBS-TV`) with any `-TV`/`-DT`/`-LD`/`-CD` suffix removed, which gives `WCBS`. Fall back to the feed `id` only when `name` is not callsign-shaped, and strip a run-on suffix only when what remains is still a valid callsign. So `KGODT` becomes `KGO`, but `KCTV` stays `KCTV`. The display name is the feed `name`.
5. **Apply corrections**: `addFeeds`, `dropFeeds`, `network`, `languages`, and `add` for stations that are missing entirely.
6. **Pick the primary feed** per callsign. A correction's `primaryChannel` wins. Otherwise the first feed whose channel is in the major-network list `[ABC, CBS, NBC, Fox, PBS, CW, MyNetworkTV, ION, Telemundo, Univision, UniMás, …]`. Otherwise `is_main`. Otherwise the station has no primary, and its feeds are all listed as subchannels with none checked.
7. **Low-power cut**: stations with `LD`/`CD` suffixes or a `W##`/`K##` translator pattern are hidden by default behind a "show low-power" toggle. This keeps Denver from listing a dozen LPTV stations.
8. **Rules**: evaluated per station against network, language, category and callsign. The first matching rule wins.
9. **Dedupe by network**: if two or more surviving stations share a network, keep the one named in `preferNetwork`. Without a preference, keep a full-power station over a low-power one, then the first alphabetically. iptv-org has no virtual channel numbers. The UI flags each dedupe so the choice is visible (WNET vs WNJB).
10. **Remove** `excludeStations`.
11. **Subchannels**: add each feed listed in `includeSubchannels` as its own channel row.
12. **Name, alias, number**: see Output generation.

**Worked example: zip 07036, rule preset "No Spanish", `preferNetwork: {PBS: "WNET"}`**

| Station | Result | Why |
| --- | --- | --- |
| WCBS-TV (CBS) | kept | — |
| WNBC (NBC) | kept | after the correction adds its NBC feed |
| WNYW (Fox) | kept | — |
| WABC-TV (ABC) | kept | — |
| WPIX (CW) | kept | after the correction drops its bogus ABC feed |
| WNET (PBS) | kept | `preferNetwork` |
| WNJB (PBS) | excluded | network dedupe |
| WWOR-TV (MyNetworkTV) | kept | — |
| WNJU (Telemundo) | excluded | No Spanish: network rule |
| WXTV (Univision) | excluded | No Spanish: network rule (station added by correction) |

This reproduces the target set from the brief: WCBS-TV, WNBC, WNYW, WABC, WPIX, WNET, WWOR.

## UI spec

The app is one screen with three areas: a top bar (recipe and export), the lineup board (categories), and a regions drawer. Every edit appends or compacts an op, and the board re-renders from `apply()`.

![Wireframe: board + regions drawer, NYC example](diagrams/wireframe.svg)

The board is where categories are edited. Region categories (accent) appear there too, but their rows are only changed in the drawer, where every excluded station shows why it was excluded.

**Top bar**

- Base picker: a dropdown of `Lineuparr/*_lineup.json` with US files first, plus "From URL…" and "Upload…". It shows the package, date and channel count.
- Package name and output file name, validated against `^[A-Z]{2}_[A-Za-z0-9-]+_lineup\.json$`.
- **Import recipe**, **Export recipe**, and **Download lineup**. The last one also has a "Copy JSON" option.
- Undo and redo: pop or push ops on a stack. `Ctrl+Z` and `Ctrl+Shift+Z`.
- Status chips: base updated upstream, stale ops (n), iptv-org cache age.

**Lineup board**

- Categories render as collapsible sections in lineup order, with a vertical list view by default. Each header shows the name, channel count, and the buttons **✎ rename** (inline edit, Enter to save, Esc to cancel), **↑↓ reorder**, and **🗑 delete** (asks whether to delete the channels or move them to another category).
- "+ Add category" sits at the top and the bottom of the board, next to a "Remove Spanish categories" preset button. The button emits one plain removeCategory (delete) op for each category whose name matches /spanish|español|latino/i, and shows a confirm dialog listing those categories first.
- Each channel row shows number, name, and an alias count badge, with a menu offering **Move to…**, **Copy to…**, and **Remove**.
- Drag a channel to another category to move it. Hold `Alt` while dragging to copy it. Multi-select works with Shift-click for a range and Ctrl-click to toggle, then a bulk Move/Copy/Remove.
- A channel that exists in more than one category shows a small "×2" chip that highlights its copies.
- A search box filters rows by name or alias across all categories.
- Region categories appear on the board with a 📍 marker. Their channels are read-only on the board and are edited in the regions drawer. The category can still be renamed, which sets `region.category`.

**Regions drawer**

- "+ Add region" opens a zip input, which resolves live to the DMA name ("07036 → New York (501)"). An "Override market" dropdown is available.
- Fields per region: category name, number start, rule list (add rule, presets, drag to reorder), dedupe toggle, and "show low-power" toggle.
- The station table has columns for include checkbox, callsign, network, language, and status (`kept` / `excluded: rule 2` / `excluded: dedupe → WNET`). Unchecking a station adds it to `excludeStations`. A dedupe conflict shows a radio button that writes `preferNetwork`.
- Each station expands to list its subchannels with checkboxes, which write to `includeSubchannels`.
- A warning appears when one region's number block overlaps another region's or the base lineup's number range.

**Persistence**

- The recipe autosaves to `localStorage` under the key `lineup-builder:recipe` on every change.
- On a fresh session with nothing saved, the app shows "Start from a base lineup" or "Import recipe".
- `?recipe=<url>` loads a recipe from a URL, e.g. a gist raw link, so a new browser can be set up in one click.

## Output generation

`exportLineup(state) → Lineup` writes a file that follows LINEUP-FORMAT.md exactly. Channel objects from the base lineup are copied through untouched, including `aliases`, `epg_ids`, `addon` and `notes`.

**Header**

- `package` and `description` come from the recipe meta. `date` is today's date.
- `source`: "Lineup Builder: base \<path>@\<sha>; regions \<zips>; iptv-org \<date>".
- `notes`: lists the applied regions and their rules, and the recipe schema version.

**Region channels**

| Field | Rule | Example |
| --- | --- | --- |
| `name` | `<display> (<network>)`. For a subchannel: `<display> <Subchannel> (<network>)` | `WCBS-TV (CBS)`, `WPIX Antenna TV` |
| `number` | Primary stations get `numberStart + i` in callsign order. Subchannels follow their parent station | 2000, 2001, … |
| `aliases` | Bare callsign, the display form, and the feed `alt_names`. Callsign-shaped values only, plus `<callsign> <network>` | `["WCBS", "WCBS-TV", "WCBS CBS"]` |
| `epg_ids` | Omitted in v1. iptv-org IDs are not Gracenote station IDs | — |

- A subchannel gets no bare-callsign alias. It would collide with its parent station, so it uses `<callsign> <subchannel name>` instead.
- Region categories are inserted per `regionPlacement`, in the order the regions are listed.

**Validation before download** (blocks the download if it fails)

- Every category is non-empty, and category names are unique.
- Within one category, no two channels share a name. Across categories, duplicates are allowed.
- Numbers are integers or `"a-b"` ranges. A duplicate number across different channels raises a warning, not an error, because Lineuparr can auto-number.
- The file name matches the `{CC}_{Provider}_lineup.json` pattern.
- The output round-trips through the Zod `Lineup` schema.

## Testing strategy

Every acceptance criterion in the build plan is a test that runs in CI, plus every tricky behavior listed below. A stage is not done until its tests are merged and green, and a PR that turns one red cannot merge. Manual checks are only for exploring; they never sign off a stage.

**Test layers**

| Layer | Tool | What it covers | Runs |
| --- | --- | --- | --- |
| Unit (TS) | Vitest | Each op, op compaction, stale detection, each pipeline step, naming, aliases, numbering, validation, Zod schemas | Every PR |
| Property-based | fast-check (Vitest) | Invariants across random op sequences and recipes (below) | Every PR |
| Golden files | Vitest file snapshots | Exported lineup for fixed recipes: base-only, base + edits, NYC, Denver, Bay Area, all three regions | Every PR |
| Unit (Python) | pytest via `uv run` | `build_markets.py`: zip parsing, city→county→DMA joins, `cityDma` overrides, deterministic output | Every PR |
| Contract | pytest + Lineuparr plugin at a pinned commit | Each golden lineup loads through the plugin's own lineup loading and number parsing, without errors and with the expected channel count | Every PR |
| Integration | Vitest + Testing Library + MSW | Store + UI flows with GitHub and iptv-org mocked: load base, edit, add region, autosave, import recipe | Every PR |
| End-to-end | Playwright on the built `dist/`, fixtures served locally | One test per acceptance journey in stages 3–5, and recipe restore in a fresh browser context | Every PR |
| Live canary | Playwright + pytest against real upstream | The same journeys against live iptv-org and Lineuparr `main`. It catches upstream drift and opens an issue instead of blocking PRs | Nightly |

**Fixtures, not the network**

- `tests/fixtures/` holds two Lineuparr US lineups at a pinned SHA, an iptv-org `channels`/`feeds` subset covering DMAs 501, 751 and 807, and a zip→DMA subset.
- PR tests make no network calls. MSW and Playwright route interception fail the test on any unmocked request.
- `tools/refresh_fixtures.py` (uv) regenerates fixtures, and a fixture change shows as a reviewable diff.
- Golden files update only with an explicit `--update` flag, and changed goldens must be reviewed in the PR.

**Invariants (property-based)**

- Applying any random op sequence to a real base never throws. Its export always passes `validateLineup`.
- `apply(base, compact(ops))` deep-equals `apply(base, ops)`.
- Round trip: serialize recipe → parse → apply yields a byte-identical export (except `date`).
- Untouched base channels come out field-for-field identical, including unknown fields.
- `resolveRegion` is deterministic. The same inputs in shuffled order give the same stations, names and numbers.
- Every station in a region's output is either kept or excluded with exactly one recorded reason.

**Tricky behaviors: named regression tests (required)**

- [ ] Zip codes keep leading zeros: `07036` is never treated as `7036`, from zip input through the recipe to the lookup.
- [ ] Callsign normalization strips only a hyphenated or known suffix when the rest is still a valid 3–4 letter callsign: `WCBSTV`→`WCBS` and `KGODT`→`KGO`, but `KCTV` and `WTVJ` stay unchanged.
- [ ] A Spanish network tagged `eng` (WNJU Telemundo) is still excluded by the No Spanish network rule.
- [ ] When `preferNetwork` names a station that a rule already excluded, dedupe falls back to the default choice and flags it.
- [ ] A correction can add a station that iptv-org lacks (WXTV) and drop a bogus feed (ABC on WPIX). After that, WPIX is no longer a candidate for ABC dedupe.
- [ ] A subchannel never gets its parent's bare callsign alias.
- [ ] Rename chain A→B→C compacts to A→C. Renaming back to the original removes the op entirely.
- [ ] Copy a channel, then rename or move the original: the copy is unaffected, and the ×2 chip count updates.
- [ ] Moving a channel into a category that already has that name is blocked by validation, or shown as a warning per spec.
- [ ] removeCategory with `moveTo` into a category that already holds duplicates does not double them.
- [ ] When the base drops a channel upstream, the op targeting it becomes stale and the remaining ops still apply.
- [ ] Base `number` ranges like `"923-946"` and unknown fields (`addon`, `epg_ids`, `notes`) pass through export untouched.
- [ ] Unicode category names (`Local – New York`, en dash) round-trip through recipe, localStorage and export.
- [ ] Region number blocks that overlap each other or the base range raise a warning and never silently renumber.
- [ ] An unknown zip produces an error state with a DMA override, never an empty region.
- [ ] Export order is deterministic: category order, then channel order, with stable sorting.
- [ ] A corrupt or older-schema recipe import shows a readable error and leaves the current state unchanged.

**Tests that must land with each stage**

| Stage | Tests required before merge |
| --- | --- |
| 0 Spike | None merged. Its three zip checks become the first pytest cases in stage 1 |
| 1 Build script | pytest for 07036/80205/94040 and the NYC city set, a determinism test (two runs are byte-identical), and an unresolved-cities budget test (under 5%) |
| 2 Core | Unit tests for every op and validator, all invariants, the base-only golden, and the regression items that cover ops and export |
| 3 Board UI | Integration tests for each board action, and the Playwright journey "rename Local, copy ESPN, download". Contract test on the downloaded file |
| 4 Persistence | Playwright fresh-context restore, a stale-op/base-updated test, and recipe import error tests |
| 5 Regions | Pipeline unit tests, NYC/Denver/Bay Area goldens, the 07036 exact-set test, and the region regression items |
| 6 Hardening | Offline/cached-data test, a perf budget test (1,000 channels render under 100 ms in Playwright), and the live canary workflow |

**CI gates (GitHub Actions, required checks)**

- `lint` + `typecheck`, `test:unit` (with the property tests), `test:integration`, `test:e2e`, `pytest`, `contract`.
- Coverage on `src/core/` must stay at 90% or more for lines and branches, or the PR fails. UI code has no coverage threshold; its behavior is covered by integration and E2E tests.
- Bug-fix rule: every bug fix lands with a test that fails before the fix, and that test is added to the regression list.

## Staged build plan

The build has seven stages. Each ends in a mergeable PR. Its acceptance criteria are encoded as the automated tests listed under Testing strategy, and those tests are required CI checks from then on. Stages 1 and 2 have no dependency on each other and can run in parallel. Each later stage depends on the one before it. Agents should read this whole doc first, and treat the Data model and Output generation sections as the contract.

### Stage 0: Data spike (go/no-go, about 0.5 day)

- Pick the zip→DMA source. Candidates: a community zip→DMA TSV gist, or Census ZCTA→county joined to a county→DMA list. Record the URL, licence note and date.
- Prototype city→DMA resolution in a throwaway uv script.
- **Accept when:** 07036, 80205 and 94040 resolve to DMAs 501, 751 and 807. NYC's city set includes USNYC, USEWR, USNBJ, USUYK and USLDJ. The Bay Area set includes USSFO and USSJC. The script reports the unresolved city count for cities with `ct/` feeds.

### Stage 1: `tools/build_markets.py` + CI

- A production version of the spike. Uses uv inline script metadata (`# /// script`) and no venv or pip.
- Emits `zip-dma.json`, `dmas.json` and `build-meta.json`.
- A GitHub Action runs it weekly and opens a PR when the output changes.
- **Accept when:** the script is deterministic (same inputs give byte-identical output), pytest covers the three test zips, and unresolved cities are under 5% of the cities with feeds.

### Stage 2: Core library (TypeScript, no UI)

- Zod schemas for `Lineup`, `Recipe`, `Op`, `Region`, `Corrections`.
- `applyOps(lineup, ops) → { lineup, stale[] }`, `compactOps`, `exportLineup`, `validateLineup`.
- Vitest fixtures: two real US base files copied from the Lineuparr repo.
- **Accept when:** every op type has tests, including stale handling. Exporting an unmodified base gives output deep-equal to the input, apart from header fields. Copied channels keep all their original fields.

### Stage 3: Board UI and base loading

- Vite + React + TS app shell, Zustand store, data fetchers with IndexedDB cache.
- Base picker (repo list, URL, upload), category sections, rename, add, delete, reorder, channel move/copy/remove, drag and drop, multi-select, search, undo/redo.
- **Accept when:** a user can load `US_Verizon-FIOS_lineup.json`, rename "Local" to "NJ Locals", copy ESPN into a new "Favorites" category, and download. The file loads in Lineuparr's dropdown.

### Stage 4: Recipe persistence

- Export and import of recipe files, localStorage autosave, `?recipe=` loading, the base-updated banner, and the stale-ops panel.
- **Accept when:** export a recipe, open the app in a private window, import it, and the downloaded lineup is byte-identical except for `date`. Playwright covers this. Pointing the recipe at an older base `sha` shows the banner and lists stale ops correctly.

### Stage 5: Regions

- `regions/resolve.ts` covering every pipeline step, `corrections.json` seeded with the NYC fixes from Data findings, the regions drawer UI, the rule presets, dedupe radios, the subchannel opt-in, and number-overlap warnings.
- **Accept when:** the 07036 worked example yields exactly WCBS-TV, WNBC, WNYW, WABC-TV, WPIX, WNET and WWOR-TV. Adding 80205 and 94040 produces three region categories with non-overlapping number blocks. Every excluded station shows its reason.

### Stage 6: Hardening and deploy

- Empty, error and loading states. An offline message when iptv-org is unreachable, in which case the cached copy is used. Large-lineup performance: about 1,000 channels should render under 100 ms, using virtualization if needed.
- A Dockerfile (nginx, static) and a GitHub Pages workflow. A README covering how to add a correction.
- **Accept when:** Lighthouse performance is ≥ 90, and the image serves the app on port 8080 with no network calls except GitHub and iptv-org.

## Open questions and risks

**Risks**

- **iptv-org local coverage is uneven.** WNBC's NBC feed is missing and WXTV is absent. Expect the corrections file to grow for each market you add. Mitigation: Stage 5 ships a "report missing station" link that pre-fills a GitHub issue on this repo, and fixes go upstream to iptv-org as well.
- **Community DMA data is unofficial.** Mitigation: the per-region DMA override, plus source and date in `build-meta.json`.
- **City-to-county matching** for NJ townships (county subdivisions, not Census places) is the most likely Stage 0 failure. Fallback: Wikidata P131, then `cityDma` entries.
- **The example corrections in this doc are illustrative.** WPIX's current network and WXTV's iptv-org city code must be verified in Stage 5 before they are committed.

**Open questions for Dan**

- [x] Decided: region categories go at the end of the lineup (regionPlacement defaults to "end").
- [x] Decided: leave the base lineup's own "Local" category, which comes from the provider's zip (Fios uses 11743), untouched when regions are added, and remove it only by hand. Future feature request: filter base-lineup channels on several criteria (category, language, quality).
- [x] Decided: in v2, offer `s/` state-wide feeds (e.g. WLIW, public access) as optional extras, unchecked by default.
- [x] Decided: yes, add a Spanish-language filter preset for base-lineup categories. The "Remove Spanish categories" button (see UI spec) removes matching categories in one click, using ordinary removeCategory ops.

**Sources:** [Lineuparr plugin repo and LINEUP-FORMAT.md](https://github.com/PiratesIRC/Dispatcharr-Lineuparr-Plugin), [iptv-org/database](https://github.com/iptv-org/database). Both were cloned and inspected on 2026-11-28.
