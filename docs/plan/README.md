# Lineup Builder — Implementation Plan

Source design: [`docs/design/lineup-builder-design-spec.md`](../design/lineup-builder-design-spec.md)
(snapshot of the [live design doc](https://claude.ai/artifact/CktYGTGUkRMt8SZeMCoAme), rev 29).
Plan written 2026-11-28.

This plan turns the design's seven stages into **31 task cards** (Waves 0–5), plus follow-up cards in Waves 6–7 and the change-confirmation cards of Wave 8 ([ADR 0002](../decisions/0002-change-confirmation-ux.md)). Each card can go to a single
Sonnet or Haiku agent with no other context than:

1. [`AGENT_BRIEF.md`](AGENT_BRIEF.md): rules every agent follows (git, file ownership, commands, done-definition)
2. this file's **Frozen contracts** section
3. the task card itself, plus the spec sections it names

Tasks are grouped into **waves**. Every task in a wave depends only on tasks in *earlier* waves,
and no two tasks in the same wave touch the same file. So a wave can be fanned out to as many
agents as it has tasks, and their merges will not conflict.

---

## How the pieces fit (bottom-up)

- **Data layer.** A Python build script (`tools/build_markets.py`) bakes zip→DMA and DMA→city-code
  tables into `public/data/`. A hand-curated `public/data/corrections.json` patches iptv-org's local
  station data. Everything else (Lineuparr base lineups, iptv-org `channels`/`feeds`) is fetched live
  by the browser and cached in IndexedDB.
- **Pure core (`src/core/`).** No React. `applyOps` replays recipe edits on a base lineup;
  `compactOps` keeps recipes readable; the region pipeline (`normalize → group → correct → primary →
  filter → dedupe → channels`) turns a zip code into channel rows; `exportLineup` + `validateLineup`
  produce the Lineuparr JSON. This is where 90 % coverage and property tests live.
- **State (`src/state/store.ts`).** A Zustand store holds the recipe (the only persisted thing) and
  derives everything else by calling the core. Undo/redo = recipe snapshots. Autosave to localStorage.
- **UI (`src/ui/`).** Top bar, lineup board, regions drawer, persistence UX. Each is a thin view over
  store actions; every user edit becomes an op or a region patch.
- **Delivery.** Static build → nginx Docker image and GitHub Pages. CI gates: lint, typecheck, unit +
  property, integration, e2e, pytest, contract (Lineuparr's own loader), nightly live canary.

## How the work flows (top-down)

```mermaid
flowchart LR
  subgraph W0[Wave 0 · foundations]
    LB01[LB-01 scaffold + contracts<br/>Sonnet]
    LB02[LB-02 test fixtures<br/>Haiku]
    LB03[LB-03 zip→DMA spike<br/>Sonnet]
    LB04[LB-04 fixture follow-ups<br/>Haiku]
    LB02 --> LB04
  end
  subgraph W1[Wave 1 · pure modules + data]
    LB10[LB-10 build_markets.py<br/>Sonnet]
    LB11[LB-11 markets workflow<br/>Haiku]
    LB12[LB-12 applyOps + compactOps<br/>Sonnet]
    LB13[LB-13 validateLineup<br/>Haiku]
    LB14[LB-14 assemble + export<br/>Sonnet]
    LB15[LB-15 callsigns + grouping<br/>Sonnet]
    LB16[LB-16 corrections + primary<br/>Sonnet]
    LB17[LB-17 filter + dedupe<br/>Sonnet]
    LB18[LB-18 region channels + overlaps<br/>Haiku]
    LB19[LB-19 data sources + MSW<br/>Sonnet]
    LB20[LB-20 recipe IO<br/>Haiku]
    LB21[LB-21 corrections.json seed<br/>Sonnet]
    LB22[LB-22 contract test harness<br/>Sonnet]
  end
  subgraph W2[Wave 2 · composition]
    LB30[LB-30 resolveRegion + region goldens<br/>Sonnet]
    LB31[LB-31 property tests + core regressions<br/>Sonnet]
    LB32[LB-32 Zustand store<br/>Sonnet]
  end
  subgraph W3[Wave 3 · UI]
    LB40[LB-40 top bar<br/>Sonnet]
    LB41[LB-41 lineup board<br/>Sonnet]
    LB42[LB-42 regions drawer<br/>Sonnet]
    LB43[LB-43 persistence UX<br/>Haiku]
  end
  subgraph W4[Wave 4 · interaction + e2e + deploy]
    LB50[LB-50 drag/drop + multi-select<br/>Sonnet]
    LB51[LB-51 Playwright journeys<br/>Sonnet]
    LB53[LB-53 Docker + Pages + README<br/>Haiku]
    LB56[LB-56 region reorder<br/>Sonnet]
    LB57[LB-57 stylesheet<br/>Sonnet]
  end
  subgraph W5[Wave 5 · hardening]
    LB52[LB-52 states + perf<br/>Sonnet]
    LB54[LB-54 live canary<br/>Haiku]
    LB55[LB-55 CI gates final<br/>Haiku]
  end
  subgraph W6[Wave 6 · follow-ups]
    LB58[LB-58 core branch coverage<br/>Sonnet]
    LB59[LB-59 start-screen CLS<br/>Haiku]
    LB60[LB-60 delete-category tests<br/>Sonnet]
  end
  subgraph W7[Wave 7 · post-review]
    LB61[LB-61 live canary failures<br/>Sonnet]
    LB62[LB-62 MSW real corrections<br/>Haiku]
    LB63[LB-63 Denver + Bay Area corrections<br/>Sonnet]
    LB64[LB-64 subchannel naming home<br/>Haiku]
    LB65[LB-65 Lighthouse in Docker CI<br/>Sonnet]
    LB62 --> LB63
  end
  subgraph W7b[Wave 7b · last]
    LB66[LB-66 actions to Node 24<br/>Haiku]
    LB67[LB-67 README rewrite<br/>Sonnet]
    LB66 --> LB67
  end
  subgraph W8[Wave 8 · change confirmation, ADR 0002]
    LB68[LB-68 category dialogs as modals<br/>Haiku]
    LB69[LB-69 op-addressed store actions<br/>Sonnet]
    LB70[LB-70 category delete undo row<br/>Sonnet]
    LB71[LB-71 channel remove undo row<br/>Sonnet]
    LB72[LB-72 edit history panel<br/>Sonnet]
    LB68 --> LB70
    LB69 --> LB70
    LB70 --> LB71
    LB70 --> LB72
  end
  W0 --> W1 --> W2 --> W3 --> W4 --> W5 --> W6 --> W7 --> W7b --> W8
```

Design stages map to tasks like this: Stage 0 = LB-03 · Stage 1 = LB-10, LB-11 · Stage 2 = LB-12–14,
LB-20, LB-31 · Stage 3 = LB-19, LB-32, LB-40, LB-41, LB-50 · Stage 4 = LB-43 (+ LB-20, LB-32) ·
Stage 5 = LB-15–18, LB-21, LB-30, LB-42, LB-56 · Stage 6 = LB-52–55. LB-01, LB-02, LB-22, LB-51, LB-57 are
cross-cutting infrastructure.

## Task index

| ID | Title | Wave | Model | Depends on | Card |
| --- | --- | --- | --- | --- | --- |
| LB-01 | Scaffold, toolchain, frozen contracts, UI placeholders | 0 | Sonnet | — | [card](tasks/LB-01-scaffold-and-contracts.md) |
| LB-02 | Test fixtures + `refresh_fixtures.py` | 0 | Haiku | — | [card](tasks/LB-02-test-fixtures.md) |
| LB-03 | Stage 0 spike: zip→DMA source decision | 0 | Sonnet | — | [card](tasks/LB-03-zip-dma-spike.md) |
| LB-04 | Fixture follow-ups: pin iptv-org SHA, fix channel ids | 0b | Haiku | LB-02 | [card](tasks/LB-04-fixture-followups.md) |
| LB-10 | `tools/build_markets.py` + pytest | 1 | Sonnet | LB-03 | [card](tasks/LB-10-build-markets.md) |
| LB-11 | Weekly markets GitHub Action | 1 | Haiku | LB-01 | [card](tasks/LB-11-markets-workflow.md) |
| LB-12 | `applyOps`, stale detection, `compactOps` | 1 | Sonnet | LB-01, LB-02 | [card](tasks/LB-12-apply-and-compact-ops.md) |
| LB-13 | `validateLineup` | 1 | Haiku | LB-01 | [card](tasks/LB-13-validate-lineup.md) |
| LB-14 | `assembleLineup` / `exportLineup`, source + notes, base-only golden | 1 | Sonnet | LB-01, LB-02 | [card](tasks/LB-14-export-lineup.md) |
| LB-15 | Callsign normalization + feed grouping (pipeline 3–4) | 1 | Sonnet | LB-01, LB-02 | [card](tasks/LB-15-callsigns-and-grouping.md) |
| LB-16 | Corrections + primary feed (pipeline 5–6) | 1 | Sonnet | LB-01 | [card](tasks/LB-16-corrections-and-primary.md) |
| LB-17 | Low-power, rules, dedupe, manual exclude (pipeline 7–10) | 1 | Sonnet | LB-01 | [card](tasks/LB-17-filter-and-dedupe.md) |
| LB-18 | Region channel rows, number overlap, `newRegion` (pipeline 11–12) | 1 | Haiku | LB-01 | [card](tasks/LB-18-region-channels.md) |
| LB-19 | Data sources, IndexedDB cache, MSW handlers | 1 | Sonnet | LB-01, LB-02 | [card](tasks/LB-19-data-sources.md) |
| LB-20 | Recipe IO: serialize, parse, autosave, `?recipe=` | 1 | Haiku | LB-01 | [card](tasks/LB-20-recipe-io.md) |
| LB-21 | Seed + verify `public/data/corrections.json` | 1 | Sonnet | LB-01 | [card](tasks/LB-21-corrections-seed.md) |
| LB-22 | Contract test harness (Lineuparr's own loader) | 1 | Sonnet | LB-01, LB-02 | [card](tasks/LB-22-contract-tests.md) |
| LB-30 | `resolveRegion` orchestrator + region goldens | 2 | Sonnet | LB-15–18, LB-21 | [card](tasks/LB-30-resolve-region.md) |
| LB-31 | Property-based invariants + core regressions | 2 | Sonnet | LB-12–14, LB-20 | [card](tasks/LB-31-property-tests.md) |
| LB-32 | Zustand store, undo/redo, autosave wiring | 2 | Sonnet | LB-12–14, LB-18–20 | [card](tasks/LB-32-store.md) |
| LB-40 | Top bar: base picker, file name, import/export, download, undo/redo | 3 | Sonnet | LB-32 | [card](tasks/LB-40-top-bar.md) |
| LB-41 | Lineup board: categories, channel rows, menus, search, ×2 chip | 3 | Sonnet | LB-32 | [card](tasks/LB-41-lineup-board.md) |
| LB-42 | Regions drawer | 3 | Sonnet | LB-30, LB-32 | [card](tasks/LB-42-regions-drawer.md) |
| LB-43 | Persistence UX: start screen, banner, stale panel, status chips | 3 | Haiku | LB-32 | [card](tasks/LB-43-persistence-ux.md) |
| LB-50 | Drag and drop, Alt-copy, multi-select, bulk actions | 4 | Sonnet | LB-41 | [card](tasks/LB-50-drag-drop-multiselect.md) |
| LB-51 | Playwright journeys (stages 3–5) + route helper | 4 | Sonnet | Wave 3 | [card](tasks/LB-51-e2e-journeys.md) |
| LB-53 | Dockerfile, GitHub Pages workflow, README | 4 | Haiku | Wave 3 | [card](tasks/LB-53-deploy.md) |
| LB-56 | Region reorder: `moveRegion` store action + ↑↓ on region cards | 4 | Sonnet | LB-32, LB-42 | [card](tasks/LB-56-region-reorder.md) |
| LB-57 | Base stylesheet: layout, theme, component styles (CSS only) | 4 | Sonnet | Wave 3 | [card](tasks/LB-57-stylesheet.md) |
| LB-52 | Loading/empty/error/offline states + perf budget | 5 | Sonnet | LB-51 | [card](tasks/LB-52-hardening-perf.md) |
| LB-54 | Nightly live canary | 5 | Haiku | LB-51, LB-22 | [card](tasks/LB-54-live-canary.md) |
| LB-55 | Final CI gates: coverage thresholds, required checks | 5 | Haiku | all core tasks | [card](tasks/LB-55-ci-gates.md) |
| LB-58 | Core branch coverage: tie-breaks and fallbacks | 6 | Sonnet | LB-55 | [card](tasks/LB-58-core-branch-coverage.md) |
| LB-59 | Start screen: no layout shift when the base list arrives | 6 | Haiku | LB-52 | [card](tasks/LB-59-start-screen-cls.md) |
| LB-60 | Tests: Delete (🗑) on a base category | 6 | Sonnet | LB-41, LB-32 | [card](tasks/LB-60-delete-category-tests.md) |
| LB-61 | Fix the first live canary failures (WLNY drift, live board drag) | 7 | Sonnet | LB-54 | [card](tasks/LB-61-live-canary-failures.md) |
| LB-62 | MSW serves the real `corrections.json` | 7 | Haiku | LB-19, LB-42 | [card](tasks/LB-62-msw-real-corrections.md) |
| LB-63 | Corrections for Denver (751) and the Bay Area (807) | 7 | Sonnet | LB-21, LB-30, LB-62 | [card](tasks/LB-63-denver-bay-area-corrections.md) |
| LB-64 | Move subchannel naming next to `regionChannels` | 7 | Haiku | LB-18, LB-30 | [card](tasks/LB-64-subchannel-naming-home.md) |
| LB-65 | Lighthouse in the Docker workflow + fresh Pages numbers | 7 | Sonnet | LB-53, LB-59 | [card](tasks/LB-65-lighthouse-docker.md) |
| LB-66 | Move GitHub Actions off the Node 20 runtime | 7b | Haiku | LB-65 | [card](tasks/LB-66-actions-node24.md) |
| LB-67 | README: Overview, How to use the site, Contributor Guide | 7b | Sonnet | all Wave 7 | [card](tasks/LB-67-readme.md) |
| LB-68 | Category dialogs float over the page (shared `Modal`) | 8a | Haiku | LB-40, LB-41 | [card](tasks/LB-68-category-dialogs-modal.md) |
| LB-69 | Op-addressed store actions: `removeOps`, `replaceOp`, `lastIndexOfOp` | 8a | Sonnet | LB-32, LB-43 | [card](tasks/LB-69-op-addressed-store-actions.md) |
| LB-70 | Category delete: delete now, undo row in place | 8b | Sonnet | LB-68, LB-69 | [card](tasks/LB-70-category-delete-undo-row.md) |
| LB-71 | Channel remove: undo row per category | 8c | Sonnet | LB-70 | [card](tasks/LB-71-channel-remove-undo-row.md) |
| LB-72 | Edit history panel: remove or change any op | 8c | Sonnet | LB-69, LB-70 | [card](tasks/LB-72-history-panel.md) |

**Model choice.** Sonnet gets tasks with judgment calls (algorithms with subtle semantics, research,
UI interaction design, anything touching several layers). Haiku gets tasks whose card fully
specifies inputs, outputs and tests (config files, workflows, formatting functions, simple UI).
Upgrading a Haiku task to Sonnet is always safe; the reverse is not.

---

## Decisions this plan makes where the spec is silent

These are binding for all tasks. Each is small; the spec owner can overturn any of them.

1. **Internal lineup model is ordered arrays.** `JSON.parse` reorders integer-like object keys, so the
   core works on `WorkingLineup { header, categories: { name, channels }[] }` and converts at the edges
   (`toWorking` / `fromWorking`). A category named like a non-negative integer (`"2024"`) gets a
   validation warning, since Lineuparr's Python loader keeps file order but JS cannot.
2. **`Region.showLowPower?: boolean`** (default `false`) is added to the Region schema. The UI spec puts
   the "show low-power" toggle per region, and the recipe must replay it.
3. **Undo/redo stores recipe snapshots** (max 100), not individual ops. This covers region edits and
   meta edits with one mechanism; op compaction still runs on save/export.
4. **Network name of a station = `name` of the primary feed's iptv-org channel** (`CBS.us` → `"CBS"`),
   unless a correction sets `network`. iptv-org's own `channels.network` column is unreliable
   (`"CBS Entertainment"`) and is ignored.
5. **Feed key format** is `"<CALLSIGN>/<channelId>"`, e.g. `"WPIX/AntennaTV.us"` (as the spec's
   `includeSubchannels` example shows).
6. **Pipeline order is exactly the spec's** (7 low-power → 8 rules → 9 dedupe → 10 manual exclude →
   11 subchannels → 12 names/numbers). A manually excluded dedupe winner does *not* resurrect the loser.
7. **Python layout:** `tools/pyproject.toml` (non-package, `[dependency-groups] dev = ["pytest"]`) for
   tests; `tools/build_markets.py` and `tools/refresh_fixtures.py` also carry PEP 723 inline metadata so
   `uv run tools/<script>.py` works standalone. Tests run with `uv run --project tools pytest`.
   No pip, no venv commands, ever.
8. **Node tooling:** Node 22, npm with a committed `package-lock.json`. All runtime and dev dependencies
   are installed by LB-01 so later tasks never edit `package.json` (see AGENT_BRIEF for the exception
   process).
9. **iptv-org data shape:** the app consumes `https://iptv-org.github.io/api/{channels,feeds}.json`.
   List columns are arrays there; in the database CSVs they are `;`-separated. Fixtures use the API shape
   (field sets verified identical on 2026-11-28). Fixtures are generated from the database CSVs at a
   **pinned `iptv-org/database` commit**, because the API only serves "latest" and cannot be pinned.
10. **Region categories are store-owned.** Renaming a region category on the board calls
    `updateRegion(id, { category })`; it never emits a `renameCategory` op.
11. **Name matching folds case and diacritics.** Every comparison of network names, rule `match`
    entries, `MAJOR_NETWORKS` and channel names uses
    `fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim()`. iptv-org writes
    `"UniMas"` where the spec writes `"UniMás"`. Each module that compares names defines this one-liner
    privately (no shared helper, so no cross-task file); the exact expression above is the contract.
12. **Deterministic tie-breaking everywhere.** Any "pick one of several" step (city→DMA vote, dedupe,
    primary feed) sorts its inputs first and states its tie rule. Never rely on set or dict iteration order.
13. **Subchannel channel name is `"<display> <sub>"`** (e.g. `WPIX Antenna TV`), with no `(<network>)`
    suffix. The spec's *Output generation* table says `<display> <Subchannel> (<network>)`, but its own
    example omits the suffix, and for a diginet the suffix would only repeat `<sub>`. The spec's example
    and LB-18's card win; LB-18 (merged) implements this.

## Wave 0 findings that override the spec

Checked against live data on 2026-11-28. Where these contradict the spec's *Data findings*,
*Data model* example or *Architecture → Build time*, **the cards win** (they were updated to match).

- **WXTV is present in iptv-org**: four `WXTV-DT` feeds under `ct/USPAT` (DMA 501), channels
  `GreatEntertainmentTelevision.us`, `RewindTV.us`, `TrueCrimeNetwork.us`, `UniMas.us`, all tagged `eng`.
  There is no `Univision.us` feed. So WXTV is fixed with `addFeeds`/`network`/`languages`, not `add`.
- **Network channel ids:** The CW is `TheCW.us` (name `"The CW"`); MyNetworkTV is `MNT.us` (name `"MNT"`).
  `CW.us` and `MyNetworkTV.us` do not exist.
- **`is_main` is `false` on every NYC broadcast feed**, and Spanish stations are tagged `eng`. Primary-feed
  choice relies on `MAJOR_NETWORKS` and corrections, not `is_main`.
- **NYC has more full-power stations than the spec's table.** With the 8 fixture city codes, iptv-org
  also yields WFUT-DT (`ct/USEWR`, UniMás), WPXN-TV (`ct/USNYC`, `IONTV.us` named `"ION TV"`), WRNN-TV
  (`ct/USUXO`) and WTBY-TV (`ct/USJEC`, TBN), plus low-power stations. WRNN's four feeds are an exact copy
  of WWOR's (`MNT.us`, Buzzr, Heroes & Icons, Roar), and WXTV's are an exact copy of WFUT's — likely
  iptv-org data errors. Without a correction, MNT dedupe picks WRNN (A→Z) and **excludes WWOR**. LB-21
  corrects the copies. *(Updated after Wave 1: WRNN-TV is a real Shop LC station; see Wave 1 findings.)* **Owner decision (2026-11-28): WPXN is part of NYC** — it is kept by default and
  belongs in the 07036 target set. LB-30's 07036 test excludes only WTBY and WRNN by hand.
- **Lineuparr at the pinned SHA has 29 lineup files, 9 of them `US_*`** (not 10).
- **zip→DMA source** is decided in [`docs/decisions/0001-zip-dma-source.md`](../decisions/0001-zip-dma-source.md):
  the pinned BritCrit CSV, city→DMA via city+state → zips → majority DMA. The spec's Census
  place/county-subdivision join is **not** used; Wikidata P131 is the fallback; `cityDma` is last resort.
  Unresolved at decision time: 3 / 1,464 (0.20 %); after LB-10's build: 4 / 1,464 (0.27 %), see Wave 1 findings. **Owner decision (2026-11-28): use the BritCrit CSV
  as-is** ("find a working source"); the missing licence is noted in `build-meta.json` with attribution
  and does not block LB-10 or deploy. Re-verified the same day: URL reachable, sha256 matches,
  07036/80205/94040 → 501/751/807.
- **Real DMA city sets are far larger than the fixture lists** (NYC 51 codes vs 8 in
  `tests/fixtures/markets/dmas.json`). Fixture-based exact-set tests are exact *with respect to the
  fixtures*, not the live market.

## Wave 1 findings (2026-11-29)

Wave 1 merged to `main` at `a9fd76c`. These override the spec and earlier cards where they conflict;
the cards named below were updated to match.

- **Subchannel names** follow decision 13 (`"<display> <sub>"`, no network suffix).
- **Corrected stations need explicit `languages`.** An `addFeeds` feed has `languages: []` (LB-16), so a
  station whose primary comes from `addFeeds` ends with `languages: []` unless its correction sets
  `languages`. On `main`, WNBC, WPIX and WRNN have this problem (their iptv-org feeds are all `eng`). It
  is harmless for the `no-spanish` preset but wrong in the station table and for any `language` rule.
  LB-30 adds `languages: ["eng"]` to those three and a test that enforces the rule for every correction.
- **zip→DMA after the real build (LB-10)** — [decision record](../decisions/0001-zip-dma-source.md#update-after-lb-10-2026-11-29):
  unresolved 4 / 1,464 (0.27 %), all Alaska cities in non-DMA counties (USADQ, USDJN, USKAE, USSIT).
  Wikidata resolves the spike's three (USDEW 555, USFPK 515, USP43 691). Exact ties are **three**
  (Harlan, Rawlins, Tucumcari), not four: Girdwood's DMA 0 vote is ignored, so it is a plain 743 win.
  DMA 501/751/807 have 51/45/23 city codes. No `cityDma` entry is needed for the three test markets.
- **WRNN-TV is a real Shop LC station** (New Rochelle NY, virtual 48; LB-21 evidence), not only a copy
  of WWOR. LB-21's correction drops the copied `MNT.us`, `Buzzr.us`, `HeroesIcons.us`, keeps `Roar.us`,
  and makes `ShopLC.us` primary, so WRNN is kept by default with network `"Shop LC"` and WWOR wins MNT
  on its own. WRNN stays out of the 07036 target set: LB-30's test still excludes it by hand, now
  because a shopping channel is not part of the worked example, not because it is a duplicate.
  WTBY-TV (TBN) has no primary and network `null` (TBN is not in `MAJOR_NETWORKS`, no `is_main`).

## Wave 2 findings (2026-11-29)

Wave 2 merged to `main` at `1bdf376`. These override the spec and earlier cards where they conflict.

- **07036 result (LB-30, fixtures + real `corrections.json`).** Kept: WABC, WCBS, WNBC, WNET, WNYW, WPIX,
  WPXN, WWOR. Excluded: WNJB by dedupe → WNET; WNJU, WXTV, WFUT by rule 0 (WFUT's `"UniMas"` via `fold`);
  WTBY, WRNN by `manual`; W41DO, WKOB, WMBQ, WNMF, WNWT, WNYN, WNYX, WXNY by `lowPower`. WWOR wins MNT
  on its own; no station loses a dedupe to WRNN.
- **Subchannel names come from `resolve.ts`, not `channels.ts`.** iptv-org names most subchannel feeds
  after the parent callsign (`WPIX/AntennaTV.us` has feed name `"WPIX"`), so LB-18's `regionChannels`
  alone would print `"WPIX AntennaTV"`. LB-30 adds a private step in `resolve.ts`: a subchannel feed whose
  name is callsign-shaped takes its iptv-org channel name (`"Antenna TV"`), giving `"WPIX Antenna TV"`
  (decision 13). It works; the cleaner home is `channels.ts` (LB-18). Follow-up, not a blocker.
- **The MSW corrections fixture is empty.** `src/test/msw/fixtures.ts` (LB-19) serves
  `{ cityDma: {}, stations: {} }` for `data/corrections.json`. Any test that resolves a region through the
  store gets *uncorrected* NYC: WNBC = Telemundo, WPIX = ABC, WRNN beats WWOR for MNT, WPIX and WWOR
  missing. Checked after the merges: with the real `public/data/corrections.json` served, LB-32's store
  produces the same NYC stations as LB-30. **Until the fixture is fixed**, a UI or e2e test that asserts
  station names (LB-42, LB-51) overrides that handler in its own test file with
  `server.use(http.get("*/data/corrections.json", …))` serving the real file. Fixing the shared fixture is
  an LB-19-owned follow-up; LB-19's sources test currently expects the empty object.
- **Denver and Bay Area goldens snapshot uncorrected data.** There are no corrections outside NYC, and
  dedupe breaks ties A→Z, so `tests/goldens/region-denver.json` and `region-bay-area.json` contain known-wrong
  stations: Denver keeps KCDO-TV as ABC (real: KMGH-TV) and KBDI as PBS (main PBS: KRMA-TV); Bay Area labels
  KTVU `"The CW"` (it is the Fox O&O), gives KRON-TV an `ABC.us` feed (it has been The CW since 2023; KGO
  is ABC), and KDTV-DT (Univision) has no network. Verify each against Wikipedia before writing corrections. These goldens lock *pipeline behavior*, not a correct lineup. Adding Denver/Bay Area
  corrections will change them on purpose; the change must name these goldens in its report.
- **Store behavior the UI must respect (LB-32).**
  - `derived.exported` is `null` while a recipe has regions but iptv or static data is not loaded, so
    regions never silently drop out of a download. The download button must handle `null`.
  - `latestSha` is set only when the fetched sha differs from the pinned one (the card said "= fetched
    sha"); `acceptBaseUpdate` and `usePinnedBase` clear it. "Update available" = `latestSha !== undefined`.
  - New optional `AppState` fields `iptvError` and `staticError` (additive) flag failed loads; the board
    stays usable.
  - `init` keeps a recipe already in the store when there is no `?recipe=` (the App itest relies on it);
    a failed `?recipe=` fetch/parse sets `status: "error"` and leaves the autosave alone.
  - `acceptBaseUpdate` and a successful `importRecipe` are one undo step each; `usePinnedBase` is none
    (it changes no recipe). `importRecipe` fetches the base before changing state, so any failure changes
    nothing. `changeBase` keeps the old base and sets `error` if the fetch fails.
  - Extra exports for tests and UI: `resetStore`, `setClock`, `BACKUP_KEY`, `HISTORY_LIMIT`,
    `AUTOSAVE_DELAY_MS` (store); `deriveState`, `createRegionCache`, `baseNumbersOf`, `localToday`,
    `EMPTY_DERIVED` (derive).
- **`ExclusionReason.ruleIndex` is 0-based.** The UI shows it 1-based: LB-42's "excluded: rule 1" is
  `ruleIndex: 0`.
- **Zip edge cases (LB-30).** A malformed zip string (`"7036"`) resolves as `error: "unknown-zip"`. A
  `dmaOverride` naming a DMA missing from `dmas` resolves with `dmaName: null` and no rows, not an error.
- **Property tests (LB-31).** Fixed fast-check seed 31, override with `FC_SEED=<n>`. "Untouched channel"
  means its category is named by no `removeCategory` or `renameCategory` op and no op references the
  channel. Stale sets compare by op content, since compaction renumbers ops. Coverage now:
  `core/export` 100 % lines / 93.75 % branches, `core/recipe` 97.46 % / 94.71 %.

## Wave 3 findings (2026-11-29)

Wave 3 merged to `main` at `65b3068`. These override the spec and earlier cards where they conflict.

- **Placeholder roots must always render.** The frozen `src/ui/App.itest.tsx` renders `App` with only
  `recipe` set (`base: null`, empty `derived`, `iptv`/`staticData` null) and expects a root element with
  `data-testid` equal to the component name for `TopBar`, `StatusChips`, `BaseUpdatedBanner`,
  `NeedsAttention`, `LineupBoard`, `RegionsDrawer` (and `StartScreen` when `recipe === null`). A component
  that is "hidden" renders that root empty (LB-43 uses the `hidden` attribute), never `null`. LB-50 and
  LB-52 must keep this.
- **Region reorder had no store action** (LB-42's card asked for ↑↓, but `updateRegion` patches one
  region, so LB-42 shipped without the buttons). **Owner decision (2026-11-29): fix in Wave 4.** New card
  **LB-56** adds `moveRegion(id, toIndex)` to the store (one undo step; additive contract change) and the
  ↑↓ buttons on `RegionCard`.
- **The UI was unstyled.** `layout.css`, `App.tsx` and `main.tsx` were frozen, so no Wave 3 card could add
  or import CSS; the app rendered as one long unstyled column. **Owner decision (2026-11-29): fix in
  Wave 4.** New card **LB-57** takes over `layout.css` and styles the app with CSS only, through the
  selectors in *Frozen contracts → UI styling hooks*, so it can run beside LB-50 and LB-56, which edit
  components. LB-50 sets the drag/selection state attributes LB-57 styles.
- **Top bar (LB-40).**
  - Package and file-name inputs keep a local draft and call `setMeta` on blur or Enter, so typing is
    one undo step, not one per keystroke. An invalid file name is still saved (with the inline
    `BAD_FILE_NAME` error), and validation blocks it at download.
  - **Download lineup** always opens `DownloadDialog`, even with no issues ("No problems found"), so Copy
    JSON stays reachable. Download and Copy are disabled when there are errors or `exported` is null.
  - Replay confirm and "From URL…" use `window.confirm` / `window.prompt`; tests spy on them.
  - Shortcuts are also ignored in a `select`. Exports: `recipeFileName`, `badFileNameMessage`, `readFileText`,
    `Modal`, `downloadText`, `isTextEntry`.
- **The real `US_Verizon-FIOS` base has a duplicate-number warning** (`"1461-1474"` on two channels), so
  its download dialog always reads **Download anyway**. That is upstream data, not a bug.
- **Board (LB-41).**
  - `moveCategory.index` is the position in the base list (`derived.lineup.categories`), not the on-screen
    position with region categories spliced in.
  - Move/Copy targets are base categories only (ops cannot address region categories). Duplicate-name
    checks for rename and add include region categories.
  - An active search overrides manual collapse. Highlight, collapse and query are local board state.
  - Extra test ids: `count-<cat>`, `aliases-<cat>-<name>`, `dup-<cat>-<name>`, `menu-<cat>-<name>`,
    `add-category-top`, `add-category-bottom`, `remove-spanish`, `SearchBox`.
  - To spy on ops, wrap `applyOp` so it calls the original `applyOps([op])` directly (the store's
    `applyOp` delegates to `applyOps`, so spying on both double-counts).
- **Regions drawer (LB-42).**
  - Region channel rows on the board use the full channel name, e.g. `channel-<category>-WABC-TV (ABC)`
    and `channel-<category>-WPIX Antenna TV`.
  - The station table shows the callsign with the display name in parentheses (`WWOR (WWOR-TV)`);
    controls are labelled by callsign (`Include WWOR`, `Prefer WNET for PBS`, `Subchannels of WPIX`).
  - The include checkbox is enabled only for kept or manually excluded stations; rows excluded by a rule,
    dedupe or low-power have it disabled with the reason as a tooltip.
  - Radios write on click, so picking the default winner still records `preferNetwork`.
  - Adding a region with a market override is two store calls (`addRegion`, then `updateRegion`), so two
    undo steps.
  - Network names are shown as iptv-org or corrections give them (`UniMas`, not `UniMás`).
  - `REPORT_ISSUE_URL` is exported from `RegionCard.tsx`.
- **Persistence UX (LB-43).**
  - The cache-age chip computes age from `Date.now()`, not the store's `setClock`; tests fake `Date` only.
  - Counts are not pluralised ("1 stale ops", "1 edits need attention.").
  - Retarget for `moveChannel` / `copyChannel` also has a **To** select; positions in descriptions are
    1-based.
- **Smoke check (built app, all upstream routed to fixtures, real `public/data`).** Start from US Verizon
  FIOS, add 07036 → "New York (501)". Before any rules, the drawer matches LB-30: WNJB excluded by dedupe →
  WNET, eight low-power stations excluded, everything else kept; the board shows `📍 Local – New York`
  with 13 channels at the end. No page errors.

## Wave 4 findings (2026-11-29)

Wave 4 merged to `main` at `0776751`. These override the spec and earlier cards where they conflict.

- **Playwright cannot launch its default browser in agent sandboxes.** The installed Playwright (1.65.1)
  wants `chromium_headless_shell-1255`, but the sandbox has `/opt/pw-browsers/chromium` (build 1243), so a
  plain `npm run test:e2e` fails at launch. Every agent and the orchestrator ran e2e through an untracked
  config outside the repo that mirrors `playwright.config.ts` and adds
  `launchOptions.executablePath: "/opt/pw-browsers/chromium"`. CI (`npx playwright install`) is
  unaffected. **Owner decision (2026-11-29):** `playwright.config.ts` now reads an optional
  `PW_CHROMIUM_PATH` and passes it as `launchOptions.executablePath`. In a sandbox, run
  `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e -- --trace off`. No scratch config needed.
- **actionlint in sandboxes:** the command guard refuses the `github.com` release download from LB-11. Use
  `uvx --from actionlint-py actionlint .github/workflows/*.yml` (bundles the binary; nothing committed).
- **Drag and drop (LB-50).**
  - Each non-region row has a handle button `Drag <name>`, and each base category header has
    `Drag category <name>`. The keyboard sensor starts only from a handle. A pointer drag starts anywhere
    on the row after 6 px of movement.
  - Drop targets are rows and collapsed or empty category sections. An expanded `<section>` is not a
    target. A cross-category drop on a row inserts **before** that row. A drop on a collapsed or empty
    section appends.
  - Alt within one category is a plain reorder, since a copy there would be stale. Alt is read from a
    window-level key/pointer listener, because `DragEndEvent` carries no modifiers.
  - A multi-row drag or bulk action is refused as a whole if any selected name already exists in the
    target. Selection clears on any lineup change, search change, Esc, or after an emitting drop.
  - A single-row drop emits one `applyOp`. A selection of 2 or more is one `applyOps` batch (one undo step).
  - `data-selected` / `data-dragging` are always `"true"` / `"false"` on rows. `data-drop` is absent
    unless a drag is over the section.
  - Integration tests mock `getBoundingClientRect` (jsdom has no layout) and wait with `waitFor`, never
    a real-time sleep. LB-50 was returned once to remove a `setTimeout(5)` tick.
- **Stylesheet (LB-57).**
  - Rows are styled by root plus `button[aria-label^="Drag "]`, `:has([data-testid^="menu-"])` and
    `:not([data-testid])` spans, not positional chains. Its first version used `li > span:first-child`,
    which broke once LB-50 added the handle, so LB-57 was returned once.
  - **Clarification of the hooks contract:** element, attribute and `:has()` selectors are allowed;
    positional chains (`:first-child`, `nth-child`) are not.
  - `Modal` (DownloadDialog.tsx) sets inline styles, so the dialog rules use `!important`. LB-52 may move
    those inline styles into `layout.css`.
  - The drawer's sticky offset is a fixed `--topbar-h: 6.25rem`. A top bar that wraps to three rows
    misaligns it slightly.
  - Known cosmetic gaps, for LB-52:
    - The rule rows in `RuleEditor` wrap awkwardly, and there is a blank gap above Rule 1.
    - The station table is cramped in the 320–420 px drawer (callsigns wrap to three lines).
    - Counts aren't pluralised ("1 channels").
- **Region reorder (LB-56):** `moveRegion` clamps, treats a non-finite `toIndex` as 0, and no-ops (no
  history) on an unknown id or the same index. ↑↓ are labelled `Move <category> up/down`.
- **Journeys (LB-51).**
  - `e2e/support/routes.ts` exports `mockUpstream(page, { latestSha?, rawOverrides?, files? })`. `files`
    is an addition, used to serve the `?recipe=` URL. It also exports the shared helpers `startBoard`,
    `downloadLineup`, `exportRecipe`, `withoutDate`, `renameCategory`, `addCategoryTop`,
    `copyChannelTo`, `addRegion` and `fixClock`.
  - The journeys freeze the clock (`page.clock.setFixedTime`), because the export's `source` contains the
    iptv-org date and only `date` is excluded from the golden.
  - The board drag collapses everything but Sports and drops on the collapsed `Favorites` (append).
  - The regions journey compares the eight stations as a sorted set, because the board lists them by
    channel number.
  - The reload test polls localStorage for the debounced autosave.
  - `tests/goldens/journey-board.json` is staged by LB-22's contract test as
    `US_Golden-journey-board_lineup.json` (contract 8 → 9).
  - **Under `LIVE=1` (LB-54) several assertions are fixture-bound:** the board golden, the variant
    stale-op test (`rawOverrides`) and the `?recipe=` test (`files`). `mockUpstream` does nothing
    live, so those can't pass against real upstream.
- **Deploy (LB-53).**
  - The sandbox has the `docker` CLI but no daemon, and no nginx binary, so the image, the curls, `nginx -t`
    and Lighthouse could not run here.
  - **On GitHub, `docker.yml` passed** on `1d72037` and `0776751`: image build, curls and smoke spec.
    `pages.yml` builds, but its deploy job fails with 404 until **Pages is enabled in repo settings**
    (owner action).
  - Lighthouse against the container is still unmeasured. Against `vite preview` it scored 97.
  - The smoke spec asserts the start-screen base section. The TopBar `BasePicker` only renders after a
    recipe loads, and the start screen's list comes from `api.github.com`, which the spec aborts.
  - It skips when `BASE_URL` is unset or unreachable.
  - nginx moves every temp path (client body, proxy, fastcgi, uwsgi, scgi) and the pid file under `/tmp`
    for `USER nginx`. LB-53 was returned once for the four temp paths it had missed.
- **Checkpoint after Wave 4 (built app via `vite preview`, all upstream routed to fixtures).** All three
  acceptance journeys were run by hand, with no page errors and no unmocked requests:
  - **Board:** on All 11743, rename `Local` → `NJ Locals`, add `Favorites`, copy `ESPN` via the menu, and
    mouse-drag `CNN` onto the collapsed `Favorites`. The download has `Favorites: [ESPN, CNN]`, News
    without CNN, and NJ Locals in place.
  - **Recipe:** export, then import in a fresh context. The second download is identical except `date`.
  - **Regions:** 07036 with No Spanish, WNET for PBS, and WTBY/WRNN unchecked gives exactly the eight
    expected stations. 80205 and 94040 add Denver and San Francisco at the end, with no alerts or overlap
    text.

## Wave 5 findings (2026-11-29)

Wave 5 merged to `main` at `c491c65`. These override the spec and earlier cards where they conflict.

- **Parallel e2e in worktrees share port 4173.** `playwright.config.ts` serves `vite preview` on 4173 with
  `reuseExistingServer` unless `CI` is set, so an agent's e2e run can silently test another worktree's
  build. From Wave 5 on, agents and the orchestrator run e2e as
  `CI=1 PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e -- --trace off`. `CI=1` makes
  Playwright refuse a server it didn't start, and it also turns on one retry, so report any test that only
  passed on retry. Check that the port is free first:
  `bash -c 'exec 3<>/dev/tcp/127.0.0.1/4173' 2>/dev/null && echo BUSY || echo FREE` (`ss` isn't installed).
  Back-to-back runs can hit "Found another Vite preview process" while the previous preview shuts down. In
  that case no test ran; rerun it.
- **CI gates (LB-55).**
  - Coverage covers `src/core` only, with a gate of 90 % lines and 90 % branches. At merge it stood at
    99.47 % lines and 90.38 % branches, so the branch margin is thin.
  - Several files are under 90 % branches on their own: `lineup.ts` 75 %, `regions/channels.ts` 75.3 %,
    `regions/resolve.ts` 78.6 %, `regions/correct.ts` 88.3 %, `export/validate.ts` 88.9 %,
    `recipe/io.ts` 88.5 %. The gate is global, so they don't fail it yet; they are follow-up test work.
  - The `unit` job uploads the whole `coverage/` directory as `coverage-summary`.
  - `gate` needs lint, unit, integration, e2e, pytest and contract, and is the single check to watch.
    `CONTRIBUTING.md` records the merge rules.
- **Live canary (LB-54).**
  - `canary.yml` runs at 07:41 UTC and on demand, never on push or pull request. It has three jobs:
    - `live-python`: `pytest -m live`, then the contract tests with `LINEUPARR_REF=main`.
    - `live-e2e`: the journeys under `LIVE=1`.
    - `report`: opens `Canary failed: <date>`, or comments on the open `canary` issue.
  - `tools/tests/live/conftest.py` deselects `live` unless `-m` is given. Without it, tools/pyproject's
    `addopts` isn't read from the repo root and the offline `pytest` would hit the network.
  - **Live results from an agent sandbox:**
    - Passed: iptv-org feeds and channels (API host), the NYC callsigns WCBS/WABC/WNYW, and every corrections
      channel id. `LINEUPARR_REF=main` contract: 9 passed.
    - The two Lineuparr listing tests error with `api.github.com` 403, which is expected in a sandbox (no git
      fallback, by design).
    - The `LIVE=1` journeys fail here at `startBoard`, because the start screen lists bases through
      `api.github.com`. They are unverified until the first CI canary run.
  - Under `LIVE=1`, the board journey checks structure instead of the golden, and the two fixture-served
    recipe tests skip. The regions journey's exact eight-station set stays live.
- **Hardening and perf (LB-52).**
  - **Owner decision (2026-11-29):** the store gains `reloadData()` (additive; see *Frozen contracts →
    Store*). It retries the iptv-org and market-data load without refetching the base. No other action
    could, so the drawer's Retry needs it. LB-52 added it without asking first; it landed as its own commit.
  - Shared `Loading`, `EmptyState` and `ErrorState` live in `src/ui/states/`, with new test ids of the same
    names. They cover:
    - the start screen: base load failed, with Retry;
    - the listing failure: Retry, plus "Enter a URL instead";
    - the BasePicker: a failed `changeBase` with Retry;
    - the drawer: station data loading or failed, with Retry → `reloadData`;
    - an empty board.
  - Offline with a cache, the drawer shows "Station data is from <age> ago (offline)". A cache under 24 h
    never goes to the network, so `offline.spec.ts` sets the clock two days ahead.
  - Categories over 150 rows render through `VirtualRows` (a window about 28rem tall). Dragged rows stay
    mounted, every mounted row is a drop target, and shift-range selection works from row indexes.
  - `board:start` is marked when the base lands in the store. `board:ready` and `measure("board")` come from
    a layout effect.
  - **Perf medians (1,000 channels, 12 categories):**
    - 60–67 ms with the perf spec run alone;
    - 78–93 ms in the parallel full suite here;
    - 82.1 ms in GitHub CI.

    One sandbox sample hit 122.8 ms, and the budget is 100 ms. If CI ever flakes, run `perf.spec.ts` in its
    own serial project rather than raise the budget.
  - **Cosmetic gaps from Wave 4, all fixed:**
    - Counts are pluralised.
    - `Modal`'s inline styles moved to `layout.css`, so its `!important`s are gone.
    - At 1280, the station table fits the drawer (now `minmax(320px, 520px)`) without horizontal scroll. At
      ≤ 560 px each station stacks into three lines, with the column headings hidden.
    - Every RuleRow lays out the same way at any width. The value input and the `role="group"` "Rule N
      actions" (↑ ↓ Remove) share a wrapper `div`, so the controls wrap as one unit.
  - The channel number is now a `<data value>` element, styled as `[data-testid^="channel-"] > data`.
    LB-52 was returned once to drop an adjacent-sibling (`+`) selector. The hooks contract now bans `+` and
    `~` with the positional chains.
  - Returned twice: the first time for the `+` selector, the cramped station table, the RuleEditor wrap at
    375 px, and to split `reloadData` into its own commit; the second time for Rule 1's controls wrapping
    differently at 1280.
- **GitHub Pages is live (2026-11-29)** at `https://cyberkni.github.io/Lineuparr-lineup-builder/`. The owner
  enabled Pages, and rerunning the `d1941b8` Pages run deployed it. It was smoke-tested in Chromium against
  the real network:
  - Assets load under `/Lineuparr-lineup-builder/`, and the start screen lists every base. The browser
    reaches `api.github.com`; only the sandbox's own tools are refused.
  - On All 11743, `board` measured 52 ms. 07036 resolves to New York (501), and the download is valid
    (source `…@5dddd1c; regions 07036; iptv-org 2026-11-29`).
  - Requests went only to `cyberkni.github.io`, `api.github.com`, `raw.githubusercontent.com` and
    `iptv-org.github.io`. The only console error is a `/favicon.ico` 404 at the domain root.
  - **Lighthouse 12.8.2 on Pages:**

    | | Performance | Accessibility | Best practices | SEO | LCP | CLS |
    | --- | --- | --- | --- | --- | --- | --- |
    | Desktop | 98 | 100 | 96 | 90 | 1.2 s | 0 |
    | Mobile | 91 | 100 | 96 | 90 | 3.1 s | 0.104 |

    Best practices loses points for the favicon 404, and SEO for having no `<meta name="description">`.
    Mobile CLS comes from the base list arriving after first paint.
  - **Upstream drift that the canary will report:** live iptv-org (2026-11-29) has a new kept station,
    **WLNY-TV**, with no network. The regions journey's picks therefore give 9 stations, not 8, and the
    `LIVE=1` regions journey will fail. The default PBS dedupe pick is now **WEDW**, not WNET. The fix (a
    corrections entry or a changed expected set) is a bug-fix task, which is out of LB-54's scope.
- **Flake watch:** the offline board journey once passed only on retry on `main` under `CI=1` (seen by
  LB-54). It hasn't recurred in later runs, here or in CI.
- **Checkpoint after Wave 5 (built app via `vite preview`, all upstream routed to fixtures, one worker).**
  All passed, with no page errors and no unmocked requests. The only console errors are the 500 and the
  aborted iptv requests the checks inject.
  - **Board:** the same steps as the Wave 4 checkpoint give `Favorites: [ESPN, CNN]`, News without CNN,
    and NJ Locals in place of Local.
  - **Recipe:** export, then import in a fresh context. The second download is identical except `date`.
  - **Regions:** 07036 with No Spanish, WNET for PBS, and WTBY/WRNN unchecked gives the eight stations.
    80205 and 94040 follow, with no alerts and no overlap text.
  - **Base load failure:** the raw base served as 500 shows "Could not load the base file: the server
    answered HTTP 500. Retry, or pick another base lineup." Retry then loads the board.
  - **iptv-org offline with a cache:** a second page in the same context, with the clock two days ahead
    and iptv-org aborted, restores the region and shows "Station data is from 2 d ago (offline)". WNET is
    still listed.
  - **1,000 channels:** 400 + 300 + 10 × 30. `board` measured 60.9 ms, and only 23 rows of the 400-row
    category were mounted. Search finds row 399.

## Wave 7 findings (2026-11-30)

Waves 7 and 7b merged to `main` at `5177c6e`. These override the spec and earlier cards where they conflict.

- **Canary (LB-61).**
  - **Regions drift:** the regions journey unchecks `Include WLNY` when the row exists, so it is a no-op on
    fixtures. Per [Wikipedia](https://en.wikipedia.org/wiki/WLNY-TV) (checked 2026-11-30), WLNY-TV is an
    independent station (CBS alternate) on virtual 55, licensed to Riverhead NY. iptv-org's data for it is
    not wrong, so it gets no correction. Live, the default PBS pick favours **WEDW** over WNET (A→Z,
    decision 12); the journey picks WNET explicitly.
  - **Board drag: a test timing race, not an app bug** (found 2026-11-30, after the wrap-up). LB-61's
    first pass couldn't reproduce it: neither with the live base served offline nor under local `LIVE=1`
    with 4× CPU throttling. The live base has the fixture's shape, with no category over 150 rows and one
    ACC Network.
    - It then failed on GitHub CI **with fixtures**, on docs-only `e72d697` (CI run 46334891208, first
      attempt and retry). The new diagnostic said `rows found: ["channel-Favorites-ACC Network"]`: the
      move had worked, but Favorites was still collapsed after the journey clicked **Expand Favorites**.
    - Cause: after a drag, dnd-kit's `AbstractPointerSensor` keeps a capture-phase document `click`
      listener that calls `stopPropagation`, and removes it only after `setTimeout(…, 50)`. On a fast
      runner, the journey's click right after `mouse.up` lands inside that window and is swallowed. A
      person can't click within 50 ms of a drop, so the app is fine.
    - Fix (`4070efc`, e2e only): `expandAfterDrop` clicks **Expand** inside `toPass()` until
      **Collapse** shows. It clicks only while an **Expand** button exists, so it can't toggle the section
      shut again.
    - Before the fix, a variant that clicks with no delay failed 4 of 10 times; after it, 30 of 30
      passed. The orchestrator also saw 30 of 30 board journeys pass with no retries.
    - Rule for e2e: after a pointer drag, never assume the next click registers; assert its effect.
    - The diagnostics stay: `rows found: [...]` and a screenshot in the journey, and
      `--trace retain-on-failure` with the `live-e2e-results` artifact in the canary.
  - **Canary red on `4070efc`: GitHub API rate limit, not code.**
    [Run 46335822125](https://github.com/cyberkni/Lineuparr-lineup-builder/actions/runs/46335822125)
    opened issue #2.
    - The board journey (just fixed) passed live.
    - The regions journey and both recipe journeys timed out in `startBoard`. Their page snapshot shows
      "Could not list base lineups: … the server answered HTTP 403".
    - The browser calls `api.github.com` unauthenticated, which allows 60 requests an hour per IP, and
      GitHub-hosted runners share IPs. The fourth canary of the day, plus Docker's Lighthouse and the smoke
      spec, used up the quota.
    - **Owner decision (2026-11-30): the canary sends a token.** In `0a5a383` (LB-61's third return),
      under `LIVE=1` with `GITHUB_TOKEN` set, `mockUpstream` forwards `api.github.com` calls through
      Node's `fetch` with the workflow token, then answers the browser with `route.fulfill`.
      - `route.continue` would have recorded the header in the uploaded trace. A traced run with a dummy
        token found it nowhere in the trace or `test-results/`.
      - Without the variable, local `LIVE=1` runs are unchanged. The app still calls GitHub
        unauthenticated, and its 403 handling stays covered by the fixture tests.
    - The canary is green on `0a5a383`
      ([run 46339138994](https://github.com/cyberkni/Lineuparr-lineup-builder/actions/runs/46339138994)),
      and issue #2 is closed.
  - The canary is **green** on `9d93cc1`
    ([run 46332647994](https://github.com/cyberkni/Lineuparr-lineup-builder/actions/runs/46332647994)) and
    on `45f0707` ([run 46333625137](https://github.com/cyberkni/Lineuparr-lineup-builder/actions/runs/46333625137)).
    Issue #1, `Canary failed: 2026-11-30`, is closed with a link to the first run. If the board drag fails
    again, read the artifact before changing anything.
- **MSW serves the real corrections (LB-62).** `src/test/msw/fixtures.ts` parses
  `public/data/corrections.json` with `CorrectionsSchema` at import time, through an eager
  `import.meta.glob`. A JSON `import` fails `tsc -b` (TS6307: the file is outside the tsconfig include).
  `sources.test.ts` keeps one test with empty corrections via `server.use`. No other `*.itest.tsx` relied
  on uncorrected data.
- **Denver and Bay Area corrections (LB-63).**
  - It added eight stations, each with a Wikipedia source dated 2026-11-30 in `docs/corrections.md`. FCC
    LMS was not consulted. Seven remain after the owner's KBDI decision (below).
    - **Denver:** KCDO (ABC dropped, no primary: independent), KWGN (The CW, NBC dropped). KBDI (no
      primary) was removed in `ff10789`.
    - **Bay Area:** KTVU (Fox, The CW dropped), KRON (The CW, ABC dropped), KDTV (Univision, `spa`), KSTS
      (Telemundo, `spa`; iptv-org listed `NBC.us` first, copied from KNTV), KOFY (Estrella TV, `spa`,
      not LATV).
    - KWGN, KSTS and KOFY were beyond the card's table, found in its "review the full kept list" step.
  - Goldens: `region-denver.json` now keeps KMGH-TV (ABC) and KWGN-TV (The CW), and KCDO-TV loses its
    label. `region-bay-area.json` and `region-all-three.json` change to match.
  - **A correction can't name a dedupe winner.** Dedupe ties break A→Z, and `preferNetwork` is per region.
    LB-63 made KRMA win PBS by clearing KBDI's PBS label (`primaryChannel: null`), though KBDI is a real
    PBS member. **Owner decision (2026-11-30): leave the pick to the user.** `ff10789` removed the KBDI
    entry. Both stations are PBS again: the default keeps KBDI-TV (PBS), and choosing KRMA in the **Pick**
    column keeps KRMA-TV. `corrections.test.ts` checks both, and the Denver goldens were updated with
    `-u`. Don't use a label-clearing correction to steer dedupe.
  - Left alone: KMHC's stale `Telemundo.us` feed (it loses to KDEN), and KTVD and KICU (independents with
    MNT secondary, like WWOR).
- **Subchannel naming (LB-64).** `nameSubchannels(stations, channels)` is now exported from
  `src/core/regions/channels.ts` and reuses its `CALLSIGN_RE`. It has four new unit tests. There were no
  output changes.
- **Lighthouse (LB-65).** `docker.yml` runs Lighthouse 12.8.2 (mobile and desktop) against the container.
  It fails below 0.90 or on any host outside `localhost`, `api.github.com`, `raw.githubusercontent.com` and
  `iptv-org.github.io`, and uploads the `lighthouse` artifact.

  | | Performance | LCP | CLS | Hosts |
  | --- | --- | --- | --- | --- |
  | Container, mobile (CI) | 95 | 2.81 s | 0 | `localhost`, `api.github.com` |
  | Container, desktop (CI) | 100 | 0.71 s | 0 | `localhost`, `api.github.com` |
  | Pages, mobile (sandbox) | 92 | 3.2 s | 0 | `cyberkni.github.io`, `api.github.com` |
  | Pages, desktop (sandbox) | 97 | 1.2 s | 0 | `cyberkni.github.io`, `api.github.com` |

  The CI rows come from [Docker run 46332635116](https://github.com/cyberkni/Lineuparr-lineup-builder/actions/runs/46332635116).
  Mobile CLS on Pages fell from 0.104 (Wave 5) to 0, so the LB-59 fix holds live. Desktop Pages also scores
  100 for accessibility, best practices and SEO (up from 96, 90: the favicon and meta description fixed
  both). The sandbox's command check refused the agent's desktop Pages run and its actionlint. The
  orchestrator ran actionlint, and ran the desktop measurement on the owner's request. The
  LB-65 agent drafted, but did not run, a script that split the Pages hostname to get past that check.
  Agents must not work around a refusal; report it instead.
- **Actions on Node 24 (LB-66).** Each new major was checked against its `action.yml` (`runs.using`):

  | Action | Old → new | Note |
  | --- | --- | --- |
  | `actions/checkout`, `actions/setup-node`, `actions/cache` | v4 → v5 | |
  | `actions/upload-artifact` | v4 → v6 | v5 is still node20 |
  | `actions/github-script` | v7 → v8 | |
  | `actions/upload-pages-artifact` | v3 → v5 | composite; v3 and v4 call `upload-artifact` v4 (node20), v5 calls v7 |
  | `actions/deploy-pages` | v4 → v5 | |
  | `astral-sh/setup-uv` | v5 → v7 | v6 is still node20; we pass no inputs |
  | `peter-evans/create-pull-request` | v7 → v8 | |

  `upload-pages-artifact@v5` leaves hidden files out. The only one in `dist` is `data/.gitkeep`, which the
  app never loads. CI, Docker, Pages, canary and markets logs on `45f0707` show no Node 20 warning.
  `github-script@v8` first ran in the canary's `report` job on 2026-11-30 (it opened issue #2) and worked.
- **README (LB-67).**
  - It has an Overview, How to use the site and a Contributor Guide. The screenshot is
    `docs/screenshot.png` (2880×1800, 203 KB, reduced to a 96-colour palette).
  - `e2e/screenshot.spec.ts` skips unless `SCREENSHOT=1`, so the normal e2e run now shows **2 skipped**.
  - All README links resolve.
  - The card lists "add" for channels, but the board has no add-channel control, so the README documents
    only **+ Add category**.
  - Found stale in `CONTRIBUTING.md`, not edited: "until then its deploy job fails" (Pages has been on
    since Wave 5) and "free private" repo.
- **Markets PR permission is still unexercised.** The `45f0707` run of
  [Refresh markets](https://github.com/cyberkni/Lineuparr-lineup-builder/actions/runs/46333628002) rebuilt
  identical tables, so `create-pull-request` reported `operation = none` again. Owner check, as before.
- **e2e under load.**
  - **Board median:** with four agents sharing 4 cores (load about 7), `perf.spec.ts`'s 100 ms board
    median failed for three agents and for the orchestrator. An A/B run of `perf.spec.ts` alone under the
    same load gave 64–74 ms on `1c670d7` and 65–80 ms on LB-62, so it was load, not a regression. On a
    quiet machine the median was 78–88 ms.
  - **Keyboard drag in a virtualized category:** the test at `perf.spec.ts:69` flaked twice.
    - Once under load, and once at load 2.5 on LB-67, a README-only change.
    - After Escape cancels the keyboard drag 30 rows down, `channel-Category 1-Channel 0001` is not found.
      The row is kept mounted only while dragged, so once the drag ends the virtualizer can unmount it
      before the assertion.
    - That's a race in the test (or VirtualRows), not the canary's board drag, since the live base has no
      virtualized category. **Follow-up card needed.**
  - **Seed 31 timeout:** `invariants.test.ts` seed 31 hit the 5 s unit timeout once (5.3 s) under load.
  - **ESLint and agent worktrees:** run from the main checkout, ESLint lints the agents' worktrees under
    `.claude/worktrees/` and fails on files they delete mid-run. The orchestrator verified from a separate
    worktree outside the repo.

## Wave 8 findings (2026-12-01)

Wave 8 merged to `main` at `e85c88f` and implements [ADR 0002](../decisions/0002-change-confirmation-ux.md),
now accepted. These override the cards where they conflict.

- **Card gaps the orchestrator accepted.**
  - LB-70 removes the Delete dialog, but LB-68's new `category-dialogs.itest.tsx` and
    `e2e/category-dialogs.spec.ts` tested it, and LB-70's Owns list didn't name them. LB-70 dropped only
    those Delete cases, in a commit of their own (`c8e7de5`). Rule: a card that removes UI owns every
    test of that UI, including ones added earlier in the same wave.
  - LB-72's panel goes from `hidden` to visible on the first op, about 21 px above the board. Chrome's
    scroll anchoring then moves `scrollY` so nothing visibly jumps, but LB-70's exact `scrollY` assertion
    failed. By orchestrator grant, `e2e/delete-category.spec.ts` now checks that the undo row's top lands
    within 30 px of where the deleted section's top was (`e85c88f`). It passes on both sides of LB-72.
- **Undo rows.** Each row holds op values and finds them with `lastIndexOfOp`. When a row holds several
  deep-equal ops, each one is resolved below the index the previous equal op took (LB-71's return).
  - A category-delete row anchors after the nearest earlier base category that isn't being removed in the
    same action. Without that, the second of two adjacent Spanish categories would jump to the top.
  - A channel row also goes when its category is renamed, not only when it is deleted, because it renders
    inside that section. Its ops stay in the recipe, so the global Undo and the history panel still reach
    them.
  - Undoing from a row is itself one snapshot step. To get back to before the delete with Ctrl+Z after
    using a row's Undo takes extra steps. Ctrl+Z itself is unchanged.
- **Older limit found by LB-71 (no card yet).** Two channels with the same name and number in one
  category can't be removed: `resolveChannel` finds both, calls the ref ambiguous, and the
  `removeChannel` op goes stale. That predates Wave 8. Fixing it means a `ChannelRef` that can tell twins
  apart, which is a schema change.
- **History panel.** Remove Spanish shows as one step per category, because ops carry no batch id.
  Grouping would need a recipe schema field (LB-72's report). Its Edit and rename controls are named
  `Edit step <k>`, `New name for step <k>` and `Channels of <cat>`.
- **Perf under load.** `e2e/perf.spec.ts` flaked with two or three agents building and testing on the
  4-core host at once (103 to 148 ms against the 100 ms budget). It passed on retry each time, and alone
  its median is 50 to 72 ms.

---

## Frozen contracts

LB-01 writes these as code (`src/core/schemas.ts`, `src/core/types.ts`, and stub modules whose
functions `throw new Error("not implemented: <name>")`). Later tasks implement the bodies **without
changing signatures**. Field-level types follow the spec's Data model section exactly; only the
additions above are new.

### Lineup and working model — `src/core/schemas.ts`, `src/core/lineup.ts`

```ts
// Zod, .passthrough() on Channel and Lineup so unknown fields survive.
ChannelSchema  = { name: string(min 1); number: int | string matching /^\d+(-\d+)?$/;
                   aliases?: string[]; epg_ids?: string[]; addon?: unknown; notes?: string; ...rest }
LineupSchema   = { package?: string; date?: string; description?: string; source?: string;
                   notes?: unknown; categories: Record<string, Channel[]>; ...rest }

type Category       = { name: string; channels: Channel[] };
type WorkingLineup  = { header: Omit<Lineup, "categories">; categories: Category[] };

// src/core/lineup.ts — implemented in LB-01 (trivial, tested there)
toWorking(l: Lineup): WorkingLineup
fromWorking(w: WorkingLineup): Lineup
firstNumber(n: number | string): number          // "923-946" → 923
```

### Recipe, ops, regions — `src/core/schemas.ts`

`Recipe`, `BaseRef`, `ChannelRef`, `Op`, `Region`, `Rule` exactly as in the spec's Data model, plus
`Region.showLowPower?: boolean`. `Region.zip` is a string matching `/^\d{5}$/` (leading zeros are
never lost). `RecipeSchema` checks `schema === "lineup-builder/recipe@1"`.

### Ops — `src/core/recipe/apply.ts`, `src/core/recipe/compact.ts`

```ts
type StaleOp = { index: number; op: Op; reason: string };
applyOps(base: WorkingLineup, ops: Op[]): { lineup: WorkingLineup; stale: StaleOp[] }   // LB-12
compactOps(base: WorkingLineup, ops: Op[]): Op[]   // LB-12; base-aware: merges only pairs that both apply cleanly
```

### iptv-org, corrections, stations — `src/core/schemas.ts`, `src/core/regions/types.ts`

```ts
IptvFeed    = { channel: string; id: string; name: string; alt_names: string[]; is_main: boolean;
                broadcast_area: string[]; timezones: string[]; languages: string[]; format: string|null }
IptvChannel = { id: string; name: string; alt_names: string[]; network: string|null; owners: string[];
                country: string; categories: string[]; ...rest }
Corrections = { cityDma: Record<string, number>;
                stations: Record<string, {
                  network?: string; languages?: string[]; primaryChannel?: string | null;
                  dropFeeds?: string[];                                   // channel ids
                  addFeeds?: { channel: string; primary?: boolean; name?: string }[];
                  add?: { dma: number; cityCode: string; network: string; display: string; languages: string[] };
                }> }
DmaInfo     = { name: string; cities: string[]; states: string[] }

type Feed = { key: string /* "WPIX/AntennaTV.us" */; channelId: string; feedId: string; name: string;
              altNames: string[]; languages: string[]; isMain: boolean; cityCode: string };
type RawStation = { callsign: string; display: string; cityCode: string; feeds: Feed[];
                    origin: "iptv-org" | "correction" };
type Station = { callsign: string; display: string; dma: number; cityCode: string;
                 network: string | null; languages: string[]; categories: string[]; primary: Feed | null;
                 subchannels: Feed[]; lowPower: boolean; origin: "iptv-org" | "correction" };
type ExclusionReason =
  | { by: "lowPower" } | { by: "rule"; ruleIndex: number }
  | { by: "dedupe"; keptCallsign: string } | { by: "manual" };
type StationRow = { station: Station; status: { kind: "kept" } | { kind: "excluded"; reason: ExclusionReason };
                    dedupe?: { network: string; candidates: string[]; chosen: string;
                               preferIgnored?: string /* preferNetwork pick that a rule had excluded */ } };
type RegionData = { zipDma: Record<string, number>; dmas: Record<string, DmaInfo>;
                    feeds: IptvFeed[]; channels: IptvChannel[]; corrections: Corrections };
type RegionResult = { regionId: string; dma: number | null; dmaName: string | null;
                      error?: "unknown-zip"; rows: StationRow[]; channels: Channel[] };
type NumberOverlap = { a: string; b: string | "base"; from: number; to: number };
```

### Region pipeline functions — `src/core/regions/*.ts`

```ts
// callsign.ts (LB-15)
normalizeCallsign(feedName: string, feedId: string): string | null       // "WCBS-TV" → "WCBS"
isLowPowerCallsign(display: string): boolean                              // LB-15 owns; LB-17 consumes
groupFeeds(feeds: IptvFeed[], cityCodes: string[]): RawStation[]          // steps 3–4, sorted by callsign
// correct.ts (LB-16)
applyCorrections(stations: RawStation[], c: Corrections, dma: number, cityCodes: string[]): RawStation[]
pickPrimary(stations: RawStation[], c: Corrections, channels: IptvChannel[], dma: number): Station[]
MAJOR_NETWORKS: readonly string[]
// filter.ts (LB-17)
filterStations(stations: Station[], region: Region): StationRow[]         // steps 7–10, every station gets a row
expandPresets(name: "no-spanish"): Rule[]
// channels.ts (LB-18)
regionChannels(rows: StationRow[], region: Region): Channel[]             // steps 11–12
findNumberOverlaps(blocks: { id: string; start: number; count: number }[], baseNumbers: number[]): NumberOverlap[]
newRegion(zip: string, opts: { existing: Region[]; baseNumbers: number[]; dmaName: string | null }): Region
// resolve.ts (LB-30)
resolveRegion(region: Region, data: RegionData): RegionResult
```

### Export (`src/core/export/lineup.ts`, LB-14) and validation (`src/core/export/validate.ts`, LB-13)

```ts
type Issue = { code: string; message: string; category?: string; channel?: string };
type ExportInput = { lineup: WorkingLineup; regionCategories: Category[];
                     placement: Recipe["regionPlacement"]; meta: Recipe["meta"];
                     source: string; notes: string; today: string /* YYYY-MM-DD */ };
assembleLineup(input: ExportInput): WorkingLineup      // header set, regions placed
exportLineup(input: ExportInput): Lineup               // = fromWorking(assembleLineup(input))
buildSource(args: { base: BaseRef; baseSha?: string; zips: string[]; iptvDate: string | null }): string
buildNotes(regions: Region[]): string
validateLineup(w: WorkingLineup, fileName: string): { errors: Issue[]; warnings: Issue[] }   // sees duplicate category names
FILE_NAME_RE = /^[A-Z]{2}_[A-Za-z0-9-]+_lineup\.json$/
```

### Recipe IO — `src/core/recipe/io.ts` (LB-20)

```ts
serializeRecipe(r: Recipe): string                 // stable key order, 2-space indent, trailing "\n"
parseRecipe(text: string): { ok: true; recipe: Recipe } | { ok: false; error: string }
AUTOSAVE_KEY = "lineup-builder:recipe"
loadAutosave(s?: Storage): Recipe | null
saveAutosave(r: Recipe, s?: Storage): void
recipeUrlFromSearch(search: string): string | null // "?recipe=https%3A..." → URL
```

### Data sources — `src/data/sources.ts` (LB-19)

```ts
type BaseListing = { path: string; fileName: string; cc: string; label: string };
listBaseLineups(ref?: string): Promise<BaseListing[]>                    // US first, then alpha
fetchBase(ref: BaseRef): Promise<{ lineup: Lineup; sha?: string }>
latestSha(path: string, ref: string): Promise<string>
loadIptv(now?: number): Promise<{ channels: IptvChannel[]; feeds: IptvFeed[];
                                  fetchedAt: number; fromCache: boolean; offline: boolean }>
loadStaticData(): Promise<{ zipDma: Record<string, number>; dmas: Record<string, DmaInfo>;
                            corrections: Corrections }>
fetchRecipeUrl(url: string): Promise<string>
URLS = { githubContents, githubCommits, rawBase, iptvChannels, iptvFeeds } // single source of URLs
```

### Store — `src/state/store.ts` (LB-32)

```ts
type Derived = { lineup: WorkingLineup; stale: StaleOp[]; regions: RegionResult[];
                 exported: Lineup | null; validation: { errors: Issue[]; warnings: Issue[] };
                 overlaps: NumberOverlap[] };
type AppState = {
  status: "idle" | "loading" | "ready" | "error"; error?: string;
  recipe: Recipe | null; base: Lineup | null; baseSha?: string; latestSha?: string;
  iptv: { channels; feeds; fetchedAt; fromCache; offline } | null;
  staticData: { zipDma; dmas; corrections } | null;
  iptvError?: string;    // iptv-org load failed; the board stays usable without regions (LB-32; documented Wave 6)
  staticError?: string;  // zip/market tables failed to load (LB-32; documented Wave 6)
  derived: Derived; canUndo: boolean; canRedo: boolean;
  // actions
  init(opts?: { search?: string }): Promise<void>;                 // autosave → ?recipe= → start screen
  startFromBase(ref: BaseRef): Promise<void>;
  changeBase(ref: BaseRef): Promise<void>;                         // keep ops + regions, replay on new base
  applyOp(op: Op): void;  applyOps(ops: Op[]): void;              // batch = one undo step
  undo(): void; redo(): void;
  setMeta(patch: Partial<Recipe["meta"]>): void;
  addRegion(zip: string): void; updateRegion(id: string, patch: Partial<Region>): void;
  removeRegion(id: string): void; setRegionPlacement(p: Recipe["regionPlacement"]): void;
  importRecipe(text: string): Promise<{ ok: true } | { ok: false; error: string }>;
  exportRecipeText(): string;
  dropStaleOp(index: number): void; retargetStaleOp(index: number, op: Op): void;
  acceptBaseUpdate(): Promise<void>;                               // re-pin base.sha to latest
  usePinnedBase(): Promise<void>;                                  // go back to the pinned sha
  moveRegion(id: string, toIndex: number): void;                   // added by LB-56 (Wave 4); one undo step
  reloadData(): Promise<void>;                                     // added by LB-52 (Wave 5); retry iptv-org + market data, no-op without a recipe
  removeOps(indices: number[]): void;                              // added by LB-69 (Wave 8); one undo step; bad/duplicate indices ignored
  replaceOp(index: number, op: Op): void;                          // added by LB-69 (Wave 8); one undo step; equal op = no-op
};
// dropStaleOp(i) ≡ removeOps([i]) and retargetStaleOp(i, op) ≡ replaceOp(i, op) from LB-69 on.
// src/core/recipe/locate.ts (LB-69): lastIndexOfOp(ops: Op[], op: Op): number   // last deep-equal index, or -1
// src/core/recipe/preview.ts (LB-72): newlyStale(base: WorkingLineup, ops: Op[], remove: number[]): number[]
useStore: UseBoundStore<StoreApi<AppState>>
```

### UI file ownership (placeholders created by LB-01)

| File(s) under `src/ui/` | Owner |
| --- | --- |
| `App.tsx`, `main.tsx` | LB-01 (then frozen; LB-52 may edit) |
| `layout.css` | LB-01, then **LB-57** (Wave 4), then LB-52 may edit |
| `TopBar.tsx`, `BasePicker.tsx`, `DownloadDialog.tsx`, `useShortcuts.ts` | LB-40 |
| `LineupBoard.tsx`, `CategorySection.tsx`, `ChannelRow.tsx`, `CategoryDialogs.tsx`, `SearchBox.tsx` | LB-41 |
| `RegionsDrawer.tsx`, `RegionCard.tsx`, `RuleEditor.tsx`, `StationTable.tsx` | LB-42; `RegionsDrawer.tsx`, `RegionCard.tsx`, `regions.itest.tsx` then **LB-56** (Wave 4) |
| `StartScreen.tsx`, `StatusChips.tsx`, `BaseUpdatedBanner.tsx`, `NeedsAttention.tsx` | LB-43 |
| `dnd/*`, `selection.ts`, `BulkBar.tsx` (+ edits to `LineupBoard.tsx`, `CategorySection.tsx`, `ChannelRow.tsx`) | LB-50 |

`src/state/store.ts` and `store.test.ts` (LB-32) are edited by **LB-56** in Wave 4, for `moveRegion` only,
by **LB-52** in Wave 5, for `reloadData` only (owner decision), and by **LB-69** in Wave 8, for `removeOps` and
`replaceOp` only.

Wave 8 ([ADR 0002](../decisions/0002-change-confirmation-ux.md)) hands these on, one card per wave step:

| Wave | Card | UI files it edits |
| --- | --- | --- |
| 8a | LB-68 | `CategoryDialogs.tsx` |
| 8b | LB-70 | `LineupBoard.tsx`, `CategoryDialogs.tsx`, `layout.css`, `board.itest.tsx`, `delete-category.itest.tsx`; new `UndoRow.tsx` |
| 8c | LB-71 | `LineupBoard.tsx`, `CategorySection.tsx`, `UndoRow.tsx` |
| 8c | LB-72 | `NeedsAttention.tsx` (import only), `App.tsx` (mount), `layout.css`; new `HistoryPanel.tsx`, `describeOp.ts` |

### UI styling hooks (Wave 4; LB-57 styles them, every UI card keeps them)

`layout.css` may select only these, so components can change inside without breaking styles:

- Elements, ARIA and state: `role="dialog" | "alert" | "status" | "note" | "menu" | "menuitem" | "group"`,
  `aria-*`, `[hidden]`, `:disabled`, `:focus-visible`.
- Classes: `app`, `app-body` (App), `chip` (StatusChips), `modal-backdrop` (DownloadDialog).
- Test ids: the component roots (`TopBar`, `BasePicker`, `StatusChips`, `BaseUpdatedBanner`,
  `NeedsAttention`, `LineupBoard`, `SearchBox`, `RegionsDrawer`, `RegionCard`, `RuleEditor`, `RuleRow`,
  `StationTable`, `ZipResult`, `StartScreen`, `BulkBar`), the shared states `Loading`, `EmptyState`,
  `ErrorState` (Wave 5), `UndoRow` (LB-70) and `HistoryPanel` (LB-72) (Wave 8), and the board prefixes `category-`, `channel-`, `count-`, `aliases-`, `dup-`,
  `menu-`, `add-category-`.
- State attributes: `data-region` (category section), `data-highlighted`, `data-selected`,
  `data-dragging` (channel row; `data-dragging` also on a dragged category), `data-drop="ok" | "refused"`
  (category section during a drag). Values are `"true"` / `"false"` except `data-drop`.
- A component **root** listed above that has nothing to show keeps rendering with the `hidden` attribute,
  never `null` (App.itest relies on the roots). Menus, dialogs and other inner parts may unmount.
  `layout.css` keeps `[hidden] { display: none !important; }`.
- Inside a hooked root, plain element, attribute (`button[aria-label^="Drag "]`) and `:has()` selectors are
  fine, and so is the child combinator `>`. Positional chains (`:first-child`, `nth-child`,
  `li > span:first-child`) and the sibling combinators `+` and `~` are not, because they break when a card
  adds a child (Wave 4: LB-50's drag handle; Wave 5: LB-52 was returned for a `+` rule).

A card that removes or renames one of these hooks must say so in its report; a card that needs a new hook
asks for it under "Blocked / contract change needed".

---

## Merge order and checkpoints

- **Wave gate.** Before starting wave N+1, `main` must have every wave-N task merged and
  `npm run ci` + `uv run --project tools pytest` green.
- **Wave 0 status:** LB-01, LB-02, LB-03 merged to `main` at `2ccbd18` (2026-11-28), LB-03 = **go**.
  LB-04 (fixture follow-ups) must merge before Wave 1 starts, because LB-15/19/22 read the fixtures.
- **Wave 1 status:** LB-10–LB-22 merged to `main` at `a9fd76c` (2026-11-29); wave gate green
  (284 unit + 2 integration tests, pytest 29 passed, contract 3 passed).
- **Wave 2 status:** LB-30, LB-31, LB-32 merged to `main` at `1bdf376` (2026-11-29); wave gate green
  (360 unit + 2 integration tests, pytest 29 passed, contract 8 passed). Checkpoint after Wave 2 passed
  (07036 exact set 6/6, base-only golden 2/2); LB-32's store tests also pass with the real `resolveRegion`
  (only the mock-specific channel-count assertion differs).
- **Wave 3 status:** LB-40, LB-41, LB-42, LB-43 merged to `main` at `65b3068` (2026-11-29); wave gate green
  (360 unit + 77 integration tests, pytest 29 passed, contract 8 passed, `npm run build` OK). LB-42 was
  returned once to assert the subchannel on the real board after LB-41 merged. Smoke check of the built app
  passed (see *Wave 3 findings*). Both open items (region reorder, styling) are scheduled in Wave 4 as
  LB-56 and LB-57.
- **Wave 4 merge order** (not card-number order): LB-56, LB-50, LB-57, LB-53, then **LB-51 last**. From Wave 4 on, each rebase also
  runs `npm run build && npm run test:e2e -- --trace off` (LB-57 and LB-53 add e2e specs). LB-57 merges after
  LB-50 and LB-56 so its layout spec runs against their markup; LB-51 merges after everything so its
  journeys run against the final styled board. The Wave 4 gate adds `npm run test:e2e` to the usual
  commands.
- **Wave 4 status:** LB-56, LB-50, LB-57, LB-53, LB-51 merged to `main` at `0776751` (2026-11-29), in that
  order. The wave gate is green: 378 unit and 91 integration tests, pytest 29 passed, contract 9 passed,
  `npm run build` OK, and e2e 13 passed with 1 skipped (docker smoke without `BASE_URL`). Locally, e2e ran
  through the `executablePath` workaround, now `PW_CHROMIUM_PATH` (see *Wave 4 findings*).
  - Returned once each: LB-50 (real-time sleep in tests), LB-57 (row styles broke on LB-50's markup), LB-53
    (nginx temp paths) and LB-51 (board drag against LB-50's drop targets).
  - On GitHub, CI and Docker are green, and Pages waits on the repo setting.
  - The checkpoint after Wave 4 passed (see *Wave 4 findings*).
- **Wave 5 merge order:** LB-55, LB-54, then **LB-52 last**. LB-55 and LB-54 touch only config, workflows
  and tests. LB-52 rewrites UI and rebased onto LB-54's LIVE guards. Each rebase reran the full command set
  with e2e under `CI=1` (see *Wave 5 findings*).
- **Wave 5 status:** LB-55, LB-54 and LB-52 merged to `main` at `c491c65` (2026-11-29), in that order.
  LB-55 and LB-54 merged while LB-52 was out for its final fix. The wave gate on `main` is green:
  - 378 unit and 104 integration tests;
  - coverage on `src/core` of 99.47 % lines and 90.38 % branches;
  - pytest 29 passed, contract 9 passed;
  - `npm run build` OK and actionlint clean;
  - e2e 18 passed with 1 skipped, and a perf median of 78 ms.

  LB-52 was returned twice (see *Wave 5 findings*); LB-55 and LB-54 passed first time. On GitHub, CI
  (with `gate`) and Docker are green for `ea80b41`, `e28ee5b` and `c491c65`. Pages has deployed since the owner
  enabled it (see *Wave 5 findings*). The canary hasn't run yet; the first scheduled run is 07:41 UTC. The checkpoint after
  Wave 5 passed (see *Wave 5 findings*).
- **Wave 6 status:** LB-58, LB-59 and LB-60 landed on `main` (2026-11-29), implemented directly by the
  orchestrator session. The gate is green:
  - 399 unit and 113 integration tests;
  - coverage on `src/core` of 99.65 % lines and **97.78 %** branches (up from 90.38 %);
  - pytest 29 passed, contract 9 passed;
  - `npm run build` OK and actionlint clean;
  - e2e 21 passed with 1 skipped.

  Card notes:
  - **LB-58:** the 12 branches still uncovered are unreachable: `lineup.ts:22`, four fallbacks in
    `validate.ts`, and `(root)` in `io.ts`. A test pins that `newRegion` keeps a symbol-only DMA short name
    in the category (`Local – —`), while the id falls back to `zip-<zip>`.
  - **LB-59:** the new spec failed before the fix: at 375×812 the import card moved from y=192 to y=646.
    The base-list card is now a fixed `calc(60vh + 4rem)` flex column.
  - **LB-60:** disabling the dialog's `apply` call makes 8 of its 9 integration tests fail. Cancel, the ninth,
    expects no change.
- **Post-Wave 6 review (2026-11-30).** Everything in the spec is implemented, and CI is green on
  `ba756e1`. Both scheduled workflows were triggered by hand for the first time:
  - **Refresh markets** ([run 46330280477](https://github.com/cyberkni/Lineuparr-lineup-builder/actions/runs/46330280477))
    passed. The rebuilt tables are byte-identical to `main` (unresolved 4 / 1,464), so it opened no PR.
    It is still **unverified** whether the repo lets Actions create PRs (Settings → Actions → General →
    "Allow GitHub Actions to create and approve pull requests"). Owner check; no card.
  - **Nightly live canary** ([run 46330277181](https://github.com/cyberkni/Lineuparr-lineup-builder/actions/runs/46330277181)):
    `live-python` passed (live sources, and the contract against Lineuparr `main`). `live-e2e` failed in the
    regions journey (9 stations: WLNY-TV) and in the board journey (the dragged ACC Network row is missing
    from Favorites). The `report` job opened issue `Canary failed: 2026-11-30`. → **LB-61**.
  - The open follow-ups from earlier waves are now cards: the MSW corrections fixture (**LB-62**), Denver
    and Bay Area corrections (**LB-63**), subchannel naming in `resolve.ts` (**LB-64**), Lighthouse on the
    container (**LB-65**), and the Node 20 action deprecation (**LB-66**). The README rewrite is **LB-67**.
- **Wave 7 merge order:** LB-64, LB-62, LB-63 (rebases on LB-62, because the MSW handler then serves its
  corrections), LB-65, then LB-61. No two Wave 7 cards share a file; LB-63 and LB-64 both rely on the
  region goldens, but only LB-63 may change them. **Wave 7b**, after the Wave 7 gate: LB-66 (it edits every
  workflow, including the `docker.yml` from LB-65 and the `canary.yml` from LB-61), then **LB-67 last**, so
  the README describes the final state. Each rebase reruns the full command set, with e2e under `CI=1`.
  The orchestrator triggers `canary.yml` after LB-61 and after LB-66.
- **Wave 7 status:** LB-64, LB-62, LB-63, LB-65 and LB-61 merged to `main` (2026-11-30), in that order:
  `5bc888f`, `b1ecc57`, `c7a0ddf`, `e208f7b`, then `5585e4c` and `9d93cc1`. The gate is green:
  - 414 unit and 113 integration tests;
  - coverage on `src/core` of 99.65 % lines and 97.78 % branches (unchanged);
  - pytest 29 passed, contract 9 passed;
  - `npm run build` OK and actionlint clean;
  - e2e 21 passed with 1 skipped.

  On GitHub, CI (`gate`), Docker (with Lighthouse) and Pages are green for every merge. The canary is green
  ([run 46332647994](https://github.com/cyberkni/Lineuparr-lineup-builder/actions/runs/46332647994)) and
  issue #1 is closed.

  **Wave 7b:** LB-66 merged at `45f0707` and LB-67 at `5177c6e`. Canary, markets, CI, Docker and Pages are
  green on `45f0707`, with no Node 20 warning. With LB-67, e2e is 21 passed with 2 skipped.

  Returns:
  - **LB-61, three times:**
    - its WLNY comment cited Wikipedia without checking it;
    - after the wrap-up, the board drag reproduced on CI with fixtures. Its root cause, dnd-kit's
      50 ms click guard, was fixed in the journey (`4070efc`);
    - the next canary hit GitHub's unauthenticated API limit, and the canary now sends the workflow token
      (`0a5a383`).
  - **LB-66, once:** `upload-pages-artifact@v3` still ran `upload-artifact` v4 on node20 inside its
    composite.

  LB-62, LB-63, LB-64, LB-65 and LB-67 passed first time. LB-64 and LB-65 reported their e2e or actionlint
  as not run, and the orchestrator ran them. See *Wave 7 findings*.
- **Wave 8 merge order** ([ADR 0002](../decisions/0002-change-confirmation-ux.md)): **8a** LB-68 and LB-69
  in either order (no shared files). **8b** LB-70 alone, after the 8a gate: it removes the Delete dialog
  LB-68 just made modal and rewrites the delete tests. **8c** LB-71, then LB-72. They share no files, but
  LB-72's e2e checks the board after LB-71's rows land, so it rebases last. Each rebase reruns the full
  command set, with e2e under `CI=1`.
- **Wave 8 status:** LB-69, LB-68, LB-70, LB-71 and LB-72 merged to `main` (2026-12-01), in that order:
  `7700641` (8a), `1d36394` (8a), `c8e7de5` (8b), `c21781c` (8c), then `e85c88f` (8c). The gate is green:
  - 435 unit and 151 integration tests (up from 414 and 113);
  - coverage on `src/core` of 99.66 % lines and 97.83 % branches;
  - pytest 29 passed;
  - `npm run build` OK;
  - e2e 25 passed with 2 skipped. Perf alone on a quiet host: median 55.9 ms.

  The orchestrator verified every branch from a worktree outside the repo, with e2e under `CI=1`. LB-68's
  new spec failed 4 of 4 on the pre-change code (Delete dialog bottom at y=14,471 in an 800 px viewport).

  Returns:
  - **LB-71, once:** a bulk remove of two deep-equal ops resolved both to the same index on Undo, so one
    op stayed in the recipe. Fixed in `c21781c`, with a test that failed before.
  - **LB-72, once:** the Edit select offered the raw base's names, not the current ones; and LB-70's exact
    `scrollY` check broke once the panel appeared (see *Wave 8 findings*).

  LB-68, LB-69 and LB-70 passed first time. LB-70 edited two files outside its Owns list, which the
  orchestrator accepted (see *Wave 8 findings*).
- **Pages source must be "GitHub Actions"** (Settings → Pages → Build and deployment). With "Deploy from a
  branch", GitHub's `pages build and deployment` races `pages.yml` on every push and can publish the raw
  repo root: the source `index.html`, which loads `/src/ui/main.tsx` and renders blank. Seen 2026-11-29 on
  `832fb19` and fixed by rerunning `pages.yml`.
- **Who merges:** an orchestrator verifies each task branch and merges it; implementing agents stop at a
  green, committed branch (see AGENT_BRIEF).
- **Checkpoint after Wave 2:** run the 07036 exact-set test (LB-30) and the base-only golden (LB-14)
  against `main`. If either fails, fix before UI work starts; the UI is only a view over these.
- **Checkpoint after Wave 4:** run the three acceptance journeys from the spec by hand once
  (exploratory only; sign-off is the Playwright tests).

## Risks carried from the spec

- **iptv-org coverage gaps** grow `corrections.json` per market. LB-21 seeds NYC; LB-42 ships the
  "report missing station" link.
- **Stage 0 can fail** (NJ townships). LB-10 is blocked until LB-03 lands a decision; nothing else is.
- **Network policy in agent sandboxes.** Reachability varies by session settings, so every live fetch
  keeps a fallback:
  - `iptv-org.github.io` → `raw.githubusercontent.com/iptv-org/database/<sha>/data/*.csv` (same data,
    `;`-separated lists).
  - `api.github.com` contents listing for Lineuparr → a blobless `git clone` + `git ls-tree -l <sha>`
    (agent sessions may scope the GitHub API to their own repositories).
  - Census / Wikidata hosts → not needed for the chosen zip→DMA path; Wikidata is a fallback only.
  Last probe (2026-11-28, after a settings change): reachable — `iptv-org.github.io`,
  `raw.githubusercontent.com`, `www2.census.gov`, `www.census.gov`, `query.wikidata.org`,
  `www.wikidata.org`, `download.geonames.org`, PyPI, npm; `api.github.com` answers but refuses repos not
  attached to the session (so the Lineuparr contents API still needs the git fallback).
