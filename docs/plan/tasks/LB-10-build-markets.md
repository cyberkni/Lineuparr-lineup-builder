# LB-10 · `tools/build_markets.py` + pytest

**Wave 1 · Sonnet · Depends on: LB-03 (decision record must say "go")**

## Goal

Production version of the Stage 0 spike: a deterministic uv script that emits the market tables the
app ships with, plus the committed output.

## Read

- `docs/decisions/0001-zip-dma-source.md` (LB-03): sources, URLs, licences, join method.
- Spec: *Architecture → Build time*, *Staged build plan → Stage 1*, *Testing strategy* (Python rows).
- Plan README decision 7 (Python layout).

## Owns

`tools/build_markets.py`, `tools/tests/test_build_markets.py`, `tools/tests/data/**` (tiny hand-made
inputs), `public/data/zip-dma.json`, `public/data/dmas.json`, `public/data/build-meta.json`.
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

## Outputs (all `indent=None`, `separators=(",", ":")`, `sort_keys=True`, trailing newline)

- `zip-dma.json`: `{"07036": 501, ...}`; keys are 5-character strings (leading zeros kept).
- `dmas.json`: `{"501": {"name": "New York", "cities": [sorted codes], "states": [sorted "US-XX"]}}`.
  `states` = subdivisions of the DMA's counties.
- `build-meta.json`: `{"sources": [{"name", "url", "vintage", "licence"}], "citiesWithFeeds": n,
  "unresolvedCities": m, "unresolved": [sorted codes]}`. **No run timestamp** (determinism).

## Tests (`uv run --project tools pytest`)

- Zip parsing keeps leading zeros (`"07036"` never becomes `7036`), including when the source column is numeric.
- City → county → DMA join on the mini dataset; NJ township via county subdivision; Wikidata fallback
  (mock the lookup function); `cityDma` override wins over computed value.
- Determinism: run `write_outputs` twice into two temp dirs, files byte-identical.
- Against the **committed** `public/data/` files (offline):
  07036 → 501, 80205 → 751, 94040 → 807; `dmas["501"].cities ⊇ {USNYC, USEWR, USNBJ, USUYK, USLDJ}`;
  `dmas["807"].cities ⊇ {USSFO, USSJC}`; `unresolvedCities / citiesWithFeeds < 0.05`.
- `zip-dma.json` gzipped size < 600 KB (spec estimate ≈ 400 KB).

## Out of scope

The scheduled workflow (LB-11). Editing `corrections.json` (LB-21); if you need `cityDma` entries to
get under 5 %, list them in your report for LB-21's owner, and use a local test copy meanwhile.
