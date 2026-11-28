# LB-03 · Stage 0 spike: zip→DMA source decision

**Wave 0 · Sonnet · Depends on: nothing** · **Status: merged (`e71457a`), decision GO** — see
[`0001-zip-dma-source.md`](../../decisions/0001-zip-dma-source.md). Census and Wikidata were blocked during
the spike; it used the `zipcodes` PyPI package for city→zips instead, which became the chosen method.

## Goal

Decide, with evidence, where zip→DMA and county→DMA data comes from, and prove that city-code→DMA
resolution works for the three test markets. This is a go/no-go: LB-10 cannot start without it.

## Read

- Spec: *Data findings*, *Architecture → Build time*, *Staged build plan → Stage 0*, *Risks*.

## Owns

`docs/decisions/0001-zip-dma-source.md`, `docs/decisions/spike/` (throwaway script + output, kept for
reference only; nothing under `src/` or `tools/`).

## Steps

1. Evaluate at least two candidate sources and record for each: URL, licence/terms note, date or
   vintage, row count, format, and whether it maps zip→DMA directly or needs zip→county→DMA.
   Candidates from the spec: a community zip→DMA TSV/gist; Census ZCTA→county relationship file joined
   to a county→DMA list. Prefer sources with a stable URL that a CI job can fetch.
2. Write `docs/decisions/spike/spike.py` (uv inline metadata, run with `uv run`). It:
   - loads the chosen zip→DMA path;
   - loads iptv-org `cities.csv` + `feeds.csv` (from
     `https://raw.githubusercontent.com/iptv-org/database/master/data/`) and Census place + county
     subdivision gazetteer files;
   - resolves every US city code that has at least one `ct/` feed: city name + state → Census place or
     county subdivision → county FIPS → DMA; fallback Wikidata P131 county for the city's `wikidata_id`;
   - is deterministic: sorted inputs, explicit tie rule, byte-identical output under two `PYTHONHASHSEED`s;
   - prints: DMA for 07036, 80205, 94040; the city-code set for DMAs 501, 751, 807; and
     `unresolved / total` for cities with `ct/` feeds, listing the unresolved codes.
3. Write the decision record `0001-zip-dma-source.md`: Context, Options (table), Decision, Evidence
   (paste the script output), Consequences (what LB-10 must implement, which `cityDma` manual entries
   are expected), and the exact source URLs + licence notes that LB-10 will hard-code.

## Acceptance (from spec Stage 0)

- 07036 → 501, 80205 → 751, 94040 → 807.
- NYC city set includes `USNYC USEWR USNBJ USUYK USLDJ`; Bay Area set includes `USSFO USSJC`.
- Unresolved count is reported. If it is ≥ 5 % of cities with feeds, the record says **no-go** and
  proposes the fallback (more Wikidata, or a manual `cityDma` list size estimate).

## Out of scope

Production code, tests, CI. The script is throwaway and is not run by CI.
