# LB-10 · `tools/build_markets.py` + pytest

**Wave 1 · Sonnet · Depends on: LB-03 (decision record must say "go")**

## Goal

Production version of the Stage 0 spike: a deterministic uv script that emits the market tables the
app ships with, plus the committed output.

## Read

- `docs/decisions/0001-zip-dma-source.md` (LB-03): sources, URLs, sha256s, licences, method, tie rule.
  **Where it and the spec's *Architecture → Build time* disagree, the decision record wins** (it is
  newer and evidence-based; see the plan README's *Wave 0 findings*).
- `docs/decisions/spike/spike.py`: the reference implementation of the method. Port it; do not reinvent it.
- Spec: *Architecture → Build time*, *Staged build plan → Stage 1*, *Testing strategy* (Python rows).
- Plan README decision 7 (Python layout).

## Owns

`tools/build_markets.py`, `tools/tests/test_build_markets.py`, `tools/tests/data/**` (tiny hand-made
inputs), `public/data/zip-dma.json`, `public/data/dmas.json`, `public/data/build-meta.json`,
`tools/uv.lock` (commit it; you are its owner).
You may add runtime deps to `tools/pyproject.toml` `[project].dependencies` **only** with
`uv add --project tools <pkg>`, and must mirror them in the script's inline metadata.

## Interface

```bash
uv run tools/build_markets.py --out public/data --cache-dir tools/.cache --corrections public/data/corrections.json
```

- `--corrections` is optional; when the file exists, its `cityDma` entries override computed city→DMA.
  (LB-21 creates the real file in parallel; your tests use `tools/tests/data/corrections.json`.)
- Downloads go to `--cache-dir` keyed by URL; a second run with a warm cache makes **no** network calls.
- Structure the code as pure functions (`parse_zip_dma`, `resolve_city`, `build_dmas`, `write_outputs`)
  that take parsed data, so tests never touch the network.

## Inputs and method (from decision 0001)

- **zip→DMA:** the BritCrit CSV pinned at commit `02f847923bd218c30a8c5488d561eca42ecf3614`
  (exact URL and sha256 in the decision record). Verify the sha256 after download; mismatch = hard
  failure. Columns `fips,county,st,dma_code,dma_name,zipcode`.
  - **Left-pad `zipcode` and `fips` to 5 digits**: the CSV drops leading zeros (`7036` → `"07036"`).
  - **DMA code `0`** means "non-DMA county": omit those zips from `zip-dma.json` (the app then shows
    "unknown zip" and the user can set a DMA override) and never create a `"0"` entry in `dmas.json`.
  - `dmas.json` names come from `dma_name`, which is upper case: convert with Python `str.title()`
    (`SAN FRANCISCO-OAKLAND-SAN JOSE` → `San Francisco-Oakland-San Jose`). `states` = sorted `US-<st>`
    over the DMA's rows.
- **iptv-org:** `cities.csv` and `feeds.csv` from `raw.githubusercontent.com/iptv-org/database/<sha>/data/`,
  with the database SHA as a constant (record it in `build-meta.json`). Cities "with feeds" = US city
  codes appearing in any feed's `ct/<code>` broadcast area.
- **city→DMA** for each such city, in this order:
  1. `cityDma` from `--corrections` (wins over everything).
  2. City name + subdivision → zips via the `zipcodes` package pinned to `==1.3.0` (MIT; add it with
     `uv add --project tools zipcodes==1.3.0` and mirror it in the inline metadata). Match on the
     primary city and its acceptable-city names, case-insensitive.
  3. Vote: **sort the zips**, look each up in zip→DMA, count DMA votes, ignore DMA 0 unless it is the
     only vote, pick the most votes, **break ties by lowest DMA code** (decision 12).
  4. No zips or no votes → Wikidata fallback: the city's `wikidata_id` → P131 (located in) → county
     FIPS (P882) → DMA via the BritCrit `fips` column. Behind a function you can mock; cache responses
     in `--cache-dir`. If Wikidata is unreachable, log it and leave the city unresolved (not a crash).
  5. Still nothing → unresolved.
- The Census place / county-subdivision gazetteers from the spec are **not** used.

## Outputs (all `indent=None`, `separators=(",", ":")`, `sort_keys=True`, trailing newline)

- `zip-dma.json`: `{"07036": 501, ...}`; keys are 5-character strings (leading zeros kept).
- `dmas.json`: `{"501": {"name": "New York", "cities": [sorted codes], "states": [sorted "US-XX"]}}`.
  `states` = subdivisions of the DMA's counties.
- `build-meta.json`: `{"sources": [{"name", "url", "sha", "sha256", "vintage", "licence"}],
  "citiesWithFeeds": n, "unresolvedCities": m, "unresolved": [sorted codes],
  "split": [{"code", "votes": {"<dma>": n}, "chosen", "tie": bool}] (sorted by code),
  "resolvedBy": {"cityDma": n, "zip": n, "wikidata": n}}`. **No run timestamp** (determinism).
- **Licence gate:** neither zip→DMA source has a licence (decision record). Build and commit the outputs,
  but put the licence note verbatim in `build-meta.json` and flag it in your report; the plan owner
  decides before deploy (LB-53).

## Tests (`uv run --project tools pytest`)

- Zip parsing keeps leading zeros (`"07036"` never becomes `7036`), including when the source column is numeric.
- Zero-padding of `fips` as well as `zipcode`; DMA-0 zips absent from `zip-dma.json`; no `"0"` DMA.
- Title-casing of DMA names.
- City → zips → DMA vote on the mini dataset: clear majority; **1:1 tie → lowest code, `tie: true`**;
  DMA 0 loses to a real DMA but wins when it is the only vote (then the city is unresolved, since DMA 0
  is not a market); NJ township (`USUYK` Secaucus) resolves through the zip route;
  Wikidata fallback (mocked) resolves a city with no zips; `cityDma` override wins over computed value.
- Determinism: run `write_outputs` twice into two temp dirs, files byte-identical; and run the whole
  build on the mini dataset in a subprocess under `PYTHONHASHSEED=1` and `=2`, outputs byte-identical.
- Against the **committed** `public/data/` files (offline):
  07036 → 501, 80205 → 751, 94040 → 807; `dmas["501"].cities ⊇ {USNYC, USEWR, USNBJ, USUYK, USLDJ}`;
  `dmas["807"].cities ⊇ {USSFO, USSJC}`; `unresolvedCities / citiesWithFeeds < 0.05`.
  The decision record's numbers (NYC 51, Denver 45, Bay Area 23 codes; 3 unresolved) are the expected
  ballpark with the same iptv-org SHA; explain any large difference in your report.
- `zip-dma.json` gzipped size < 600 KB (spec estimate ≈ 400 KB).

## Out of scope

The scheduled workflow (LB-11). Editing `corrections.json` (LB-21); if you need `cityDma` entries to
get under 5 %, list them in your report for LB-21's owner, and use a local test copy meanwhile.
The decision record's non-NYC review list (USDEW, USFPK, USP43, and the tie cities Girdwood, Harlan,
Rawlins, Tucumcari) is **not** yours to fix: list them in `build-meta.json` and your report.
