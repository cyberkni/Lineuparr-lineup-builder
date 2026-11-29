# 0001 · zip→DMA source and city-code→DMA resolution

Status: accepted (LB-03 Stage 0 spike), 2026-11-28. **Decision: GO.**
Licence question closed by the owner on 2026-11-28: use BritCrit as-is, with attribution in
`build-meta.json`. Source re-verified that day (reachable, sha256 unchanged).
Numbers below are the spike's; the shipped build differs slightly — see
[Update after LB-10](#update-after-lb-10-2026-11-29).

## Context

Lineup Builder needs zip→DMA (to turn a user's zip into a market) and iptv-org city code→DMA (to find
every `ct/` city code in that market). iptv-org has neither. The spec's Stage 0 asks us to pick a
source, prove 07036/80205/94040 resolve to DMAs 501/751/807, prove the NYC and Bay Area city sets, and
report how many `ct/` cities cannot be resolved (no-go at 5 % or more).

Sandbox constraint during the spike: `iptv-org.github.io`, `www2.census.gov`, `www.census.gov`,
`query.wikidata.org`, `www.wikidata.org`, `download.geonames.org`, `nominatim`, `huduser.gov` and
gist hosts were all unreachable (proxy refused). Reachable: `raw.githubusercontent.com` (any public
repo, if the path is known), `pypi.org` and `registry.npmjs.org`. So the Census gazetteers and Wikidata
steps of the card could not be run; the evidence below uses reachable substitutes (see Evidence).
Re-verify the Census path from a network that can reach it before LB-10 if you want it as the fallback.

## Options

| | A. BritCrit zip→county→DMA table (direct) | B. Census ZCTA→county + county→DMA list | C. Zip-polygon / geo join |
| --- | --- | --- | --- |
| URL | `https://raw.githubusercontent.com/BritCrit/dma_county_zip/02f847923bd218c30a8c5488d561eca42ecf3614/dma_county_zip_data_set.csv` | ZCTA rel: `https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_county20_natl.txt` (unreachable here); county→DMA: `https://raw.githubusercontent.com/alex-patton/US-TVDMA-BY-COUNTY/7f254b8c1843c62ec976a71c40d366d45f6f29cd/usa-tvdma-county.csv` | `jaredadler/Zip-Codes-Nielsen-DMAs` |
| Licence / terms | Repo has **no licence file** (all rights reserved by default). Content is a compilation of Nielsen DMA assignments. | Census file is public domain. The county→DMA CSV has **no licence** and says "use at your own risk". | none; needs polygon files not in the repo |
| Vintage | Repo pushed 2021-12-27 | Census 2020 (ZCTA); DMA list compiled Feb 2017, corrected up to 2026-03-09 | 2015 |
| Rows | 41,535 zips, 3,141 counties, 210 DMA codes (incl. code 0, "non-DMA counties", 192 zips) | Census ~46k ZCTA-county rows; DMA list 3,149 counties, 207 DMA names | n/a |
| Format | CSV `fips,county,st,dma_code,dma_name,zipcode` | tab file + CSV `STATE,STATE_AB,COUNTY,TVDMA,...` | geojson |
| zip→DMA | **Direct**, one DMA per zip, has Nielsen **numeric DMA codes** | needs zip→county→DMA, and the DMA list has names only, **no codes** (needs a separate name→code table) | geometry |
| Stable fetch for CI | yes, pinned commit on raw.githubusercontent.com | Census URL stable; DMA list pinned commit | no |
| Quirks | Leading zeros are lost in `zipcode` and `fips` (`7036`, `1001`): left-pad to 5. | Names not FIPS (needs gazetteer join); trailing `*` on some DMA names | n/a |

Cross-check between A and B (run in the spike): joining B's county rows to A's counties by state and
county name, 3,014 of 3,097 counties (97.3 %) carry the same DMA as the modal A code for that DMA name.
The ~2.7 % gap is border counties and county-name join misses, not evidence that either list is wrong.

## Decision

**GO.** Use **Option A** as the single source of zip→DMA, and derive `dmas.json` names from its
`dma_name` / `dma_code` columns. It is the only candidate that gives zip→DMA with real DMA codes in one
file, so the build needs no ZCTA join and no name→code table. Option B is the documented fallback if A
disappears: pin the Census ZCTA→county file and the county→DMA list, and add a DMA name→code table.

City codes (1,464 US `ct/` codes) resolve by: city name + state → zips → DMA, taking the majority DMA
of the city's zips. Unresolved: **3 of 1,464 = 0.20 %** (threshold 5 %). Twelve more cities have zips in
more than one DMA and need a human look (below); four of them are exact ties in the spike's count
(three under the final DMA-0 rule; see the update at the end).
Output is deterministic (verified byte-identical with `PYTHONHASHSEED=1` and `=2`).

## Evidence

All of this is the output of `uv run docs/decisions/spike/spike.py` (saved in
`docs/decisions/spike/output.txt`; it lists every city code per test DMA).

```text
[A] BritCrit rows=41535 unique_zips=41535 dmas=210 counties=3141 zip-with-dma0(non-DMA)=192
07036 -> 501 (NEW YORK) expected 501 OK
80205 -> 751 (DENVER) expected 751 OK
94040 -> 807 (SAN FRANCISCO-OAKLAND-SAN JOSE) expected 807 OK
[B] patton rows=3149 joined=3097 agreeing-with-modal-A-code=3014/3097 (97.3%)
iptv-org: US cities=13815, US city codes with ct/ feeds=1464
DMA 501: 51 city codes, required USNYC USEWR USNBJ USUYK USLDJ all present
DMA 807: 23 city codes, required USSFO USSJC both present
DMA 751: 45 city codes
Unresolved 3 / 1464 = 0.20 %
  USDEW DeWitt, NY   USFPK Forest Park, OH   USP43 Priceville, AL
Split across DMAs (majority vote used): 12
  USBIH Bishop CA {803:2, 811:1}   USCPR Casper WY {751:1, 767:8}   USDSI Destin FL {656:1, 686:2}
  USFAI Fairbanks AK {0:1, 745:14}  USGWK Girdwood AK {0:1, 743:1} tie   USHR6 Harlan KY {531:1, 557:1} tie
  USLRM Laurel MD {511:5, 512:2}   USLXX Los Gatos CA {807:3, 828:1}  USRWL Rawlins WY {751:1, 767:1} tie
  USSZG Sebastian FL {534:1, 548:2}  USTCC Tucumcari NM {634:1, 790:1} tie  USVLO Vallejo CA {807:1, 862:4}
acceptance checks: PASS
```

Substitutes used because the card's sources were blocked, and why they are acceptable:

- Census place / county-subdivision gazetteer → the `zipcodes` PyPI package (USPS zip, city, acceptable
  cities, state, county; MIT). City name + state → zips was enough for NJ townships such as USUYK
  (Secaucus), USNBJ (New Brunswick), USLDJ (Linden) without a county-subdivision file.
- Wikidata P131 fallback → not run (host blocked). With only 3 unresolved, it is not needed to pass.
- Census gazetteer place files have no county column anyway, so a place→county step would have needed
  another relationship file; the zip route avoids that.

Caveats the numbers hide: a 1:1 tie (Harlan, Rawlins, Tucumcari; Girdwood only before DMA 0 was ignored) is resolved by the rule below, not by evidence, and a majority can be
wrong (Vallejo CA votes 862 Sacramento because its zips sit in Solano County; the Bay Area stations
may serve it, so confirm before trusting). Alaska zips in non-DMA counties come back as DMA `0`.

## Consequences

LB-10 (`tools/build_markets.py`) must:

- Fetch the pinned BritCrit CSV, left-pad `zipcode` and `fips` to 5 digits, build `zip-dma.json`
  (`{"07036": 501, ...}`), skip DMA code 0 (or keep it out of the picker), and write `dmas.json`
  names from `dma_name` (title-case it; it is upper case, e.g. `SAN FRANCISCO-OAKLAND-SAN JOSE`).
- Record source URL, commit and fetch date in `build-meta.json`, plus the unresolved count.
- Resolve cities as the spike does. Prefer the Census place / county-subdivision + Wikidata path from the
  spec if reachable in CI (GitHub Actions can reach census.gov and wikidata.org); otherwise keep the
  zip-city route with `zipcodes` pinned. Either way write unresolved and split cities to `build-meta.json`.
- Treat a split city (zips in more than one DMA) as needing review: take the majority DMA but let
  `cityDma` override it. Use this exact, deterministic rule: sort the city's zips, count DMA votes,
  ignore DMA 0 (non-DMA) unless it is the only vote, pick the DMA with the most votes, break ties by
  the **lowest DMA code**, and record the city as a "tie" in `build-meta.json`. Never depend on set or
  dict iteration order.
- Fail the build, or warn loudly, if unresolved exceeds 5 % of cities with `ct/` feeds.

Expected `cityDma` manual entries in `corrections.json` (spike estimate, about 15; **superseded** by the
update below, which needs at most 8 and none for the three test markets):

- Unresolved: `USDEW` (DeWitt NY, Syracuse area, DMA 555), `USFPK` (Forest Park OH, Cincinnati area,
  DMA 515), `USP43` (Priceville AL, Huntsville area, DMA 691). DMA numbers here are my reading of the
  geography, to be checked against the table.
- Split cities to confirm: Vallejo, Laurel, Los Gatos, Harlan, Rawlins, Tucumcari, Sebastian, Destin,
  Bishop, Girdwood; the four ties (Girdwood, Harlan, Rawlins, Tucumcari) are the priority. Casper and Fairbanks are already right on the majority.

Risks to carry into the licence conversation: neither BritCrit nor the county list has a licence, and
DMA assignments are Nielsen's. We publish only derived zip→integer facts and credit the source in
`build-meta.json`; if that is not acceptable, the same pipeline can be fed from a different pinned file.
The data is from late 2021, so new zips and DMA changes since then are missing; the per-region DMA
override in the UI is the escape hatch.

### Exact sources LB-10 will hard-code

| Purpose | URL | Licence note |
| --- | --- | --- |
| zip→DMA | `https://raw.githubusercontent.com/BritCrit/dma_county_zip/02f847923bd218c30a8c5488d561eca42ecf3614/dma_county_zip_data_set.csv` (sha256 `c931c30cef1b5d2997e1a181dfaa91ecd71516e85813889ad2988424528cf8fe`) | no licence in repo; Nielsen-derived; attribute |
| cross-check / fallback county→DMA | `https://raw.githubusercontent.com/alex-patton/US-TVDMA-BY-COUNTY/7f254b8c1843c62ec976a71c40d366d45f6f29cd/usa-tvdma-county.csv` (sha256 `2e2cd00265a8d7040d8aa44ae779f2d5e595fcf3fa4633bca682a1f43622fd5c`) | no licence; "use at your own risk" |
| city names | `https://raw.githubusercontent.com/iptv-org/database/master/data/cities.csv`, `.../feeds.csv` | iptv-org database, Unlicense (public domain) |
| zip→city (substitute) | PyPI `zipcodes==1.3.0` | MIT |
| Census ZCTA→county (fallback B) | `https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_county20_natl.txt` | public domain; not fetched in the spike |
| Census gazetteers (spec path) | `https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/2023_Gaz_place_national.zip`, `..._cousubs_national.zip` | public domain; not fetched in the spike |

## Update after LB-10 (2026-11-29)

The real build (`tools/build_markets.py`, merged in LB-10 at `3d4db4f`) applies the rule above exactly
and adds the Wikidata P131 fallback, which was reachable this time. Its output, `public/data/build-meta.json`,
is the source of truth; it is byte-identical under `PYTHONHASHSEED=1` and `=2`.

| | Spike | LB-10 build |
| --- | --- | --- |
| Cities with `ct/` feeds | 1,464 | 1,464 |
| Resolved by zip / Wikidata / `cityDma` | 1,461 / – / – | 1,457 / 3 / 0 |
| Unresolved | 3 (0.20 %): USDEW, USFPK, USP43 | **4 (0.27 %): USADQ, USDJN, USKAE, USSIT** |
| Split cities | 12 | 12 (same list) |
| Exact ties | 4 | **3: Harlan (531), Rawlins (751), Tucumcari (634)** |
| DMA 501 / 751 / 807 city codes | 51 / 45 / 23 | 51 / 45 / 23 |
| `zip-dma.json` zips (DMA 0 dropped) | – | 41,343 of 41,535; 209 DMAs |

Why the numbers moved:

- **The spike's three unresolved cities are resolved by Wikidata**, to the DMAs guessed above: USDEW
  DeWitt NY → 555, USFPK Forest Park OH → 515, USP43 Priceville AL → 691. They need no `cityDma` entry.
- **DMA-0-only cities are now unresolved.** The spike counted a city whose only zips are in non-DMA
  counties as resolved to DMA 0. Under the rule ("ignore DMA 0 unless it is the only vote", and DMA 0 is
  not a market) they are unresolved. These are four Alaska cities: USADQ, USDJN, USKAE, USSIT. Wikidata
  does not help, because their counties are non-DMA. Leave them unresolved unless someone wants them in
  a market.
- **Girdwood is not a tie.** Its votes are `{0:1, 743:1}`; ignoring DMA 0 leaves a plain 743 win.

`cityDma` review list (not scheduled in any card; none affects the NYC, Denver or Bay Area tests):

- Exact ties, decided by the lowest-code rule, not evidence: **Harlan KY** (531 vs 557),
  **Rawlins WY** (751 vs 767), **Tucumcari NM** (634 vs 790).
- Majority picks worth a look: **Vallejo CA** (862 Sacramento; Bay Area stations may serve it),
  Girdwood AK (743), Laurel MD (511), Los Gatos CA (807), Sebastian FL (548), Destin FL (686),
  Bishop CA (803). Casper WY and Fairbanks AK are right on the majority.
