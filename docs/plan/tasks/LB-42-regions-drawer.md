# LB-42 · Regions drawer

**Wave 3 · Sonnet · Depends on: LB-30, LB-32**

## Goal

Add and configure regions, see every station's status and why, and control dedupe and subchannels.

## Read

- Spec: *UI spec → Regions drawer*, *Data model → Region*, *Regional resolution pipeline*, *Risks*
  (report-missing-station link).
- Wireframe: `docs/design/diagrams/wireframe.svg` (right column).

## Owns

`src/ui/RegionsDrawer.tsx`, `src/ui/RegionCard.tsx`, `src/ui/RuleEditor.tsx`, `src/ui/StationTable.tsx`,
`src/ui/regions.itest.tsx`.

## Behavior

- **+ Add region:** zip input (5 digits, string) that resolves live from `staticData.zipDma`:
  `07036 → New York (501)`. Unknown zip shows "Unknown zip code" and an **Override market** select of all
  DMAs sorted by name; choosing one sets `dmaOverride`. Confirm → `addRegion(zip)` (+ `updateRegion` for override).
- **Region card** (one per region, in recipe order; ↑↓ to reorder regions): category name, number start,
  **Remove region**, a placement select (End of lineup / After <category>) → `setRegionPlacement`
  (shown once, at the top of the drawer).
- **RuleEditor:** list of rules (action, field, comma-separated match), add/remove, reorder by drag using
  `@dnd-kit/sortable` (with ↑↓ buttons as the keyboard path), and a **Presets → No Spanish** button that
  appends `expandPresets("no-spanish")`. Toggles: **Dedupe by network**, **Show low-power**.
- **StationTable:** columns include checkbox, callsign (display), network, language, status:
  `kept` · `excluded: low-power` · `excluded: rule N` (1-based) · `excluded: dedupe → WNET` · `excluded: manual`.
  Unchecking adds the callsign to `excludeStations`; re-checking removes it.
  A dedupe group shows radio buttons on its rows; choosing one writes `preferNetwork[network] = callsign`.
  `preferIgnored` shows a notice "Your pick WNJB is excluded by a rule; using WNET".
  Each row expands to list subchannels with checkboxes → `includeSubchannels` (feed keys).
- **Warnings:** each `derived.overlaps` entry shows on the affected cards ("Numbers 2000–2006 overlap
  Denver" / "overlap the base lineup"). Never renumber automatically.
- **Report missing station** link per region: opens
  `https://github.com/cyberkni/Lineuparr-lineup-builder/issues/new` with `title` and `body` prefilled
  (zip, DMA, kept callsigns) — define the repo URL as one exported constant.
- iptv data not loaded yet → card shows a loading state; `offline` → shows "Using cached station data".

## Tests (acceptance, Testing Library + MSW fixtures, real `resolveRegion`)

- Add 07036 → card shows "New York (501)"; apply No Spanish preset; WNJU shows `excluded: rule 1`.
- Choose WNET in the PBS radio group → `preferNetwork` updated, WNJB `excluded: dedupe → WNET`.
- Uncheck WWOR → `excludeStations` contains it, status `excluded: manual`.
- Opt in a WPIX subchannel → `includeSubchannels` contains `WPIX/<channelId>` and the board shows it.
- Unknown zip → override select appears; picking 501 resolves.
- Two regions with forced overlapping `numberStart` → warning text on both cards.

## Out of scope

Pipeline logic. Region category rename on the board (LB-41).
