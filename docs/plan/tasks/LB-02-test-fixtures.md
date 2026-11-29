# LB-02 · Test fixtures + `tools/refresh_fixtures.py`

**Wave 0 · Haiku · Depends on: nothing** · **Status: merged (`c3e0770`); corrected by [LB-04](LB-04-fixture-followups.md).**

## Goal

Produce the offline fixture set that every test in the project uses, and a uv script that
regenerates it reproducibly.

## Read

- Spec: *Testing strategy → Fixtures, not the network*; *Data findings* (NYC table).

## Owns

`tests/fixtures/**`, `tools/refresh_fixtures.py`.

## Output files (exact paths)

```
tests/fixtures/
  SOURCE.json                          # what was fetched, from where, when, at which SHA
  lineuparr/US_Verizon-FIOS_lineup.json
  lineuparr/US_Verizon-FIOS-All-11743_lineup.json
  lineuparr/contents.json              # GitHub contents API response for /Lineuparr, trimmed (see below)
  iptv/channels.json                   # API shape, subset
  iptv/feeds.json                      # API shape, subset
  markets/zip-dma.json                 # hand-authored
  markets/dmas.json                    # hand-authored
```

## Steps

1. Write `tools/refresh_fixtures.py` with PEP 723 inline metadata (`# /// script` …
   `requires-python = ">=3.12"`, `dependencies = []`; use only `urllib`, `json`, `csv`).
   Run it as `uv run tools/refresh_fixtures.py`. It must be deterministic: sorted keys where the
   source order does not matter, `indent=2`, trailing newline.
2. **Lineuparr files.** Pin commit `e747053211255019612e31b5393bac243de27b60` of
   `PiratesIRC/Dispatcharr-Lineuparr-Plugin` (constant at top of the script). Download the two lineup
   files from `https://raw.githubusercontent.com/PiratesIRC/Dispatcharr-Lineuparr-Plugin/<sha>/Lineuparr/<file>`
   and save them **byte-for-byte** (do not re-serialize).
3. **contents.json.** Fetch `https://api.github.com/repos/PiratesIRC/Dispatcharr-Lineuparr-Plugin/contents/Lineuparr?ref=<sha>`
   and keep only entries whose name ends in `_lineup.json`, each trimmed to `{name, path, sha, size, download_url, type}`.
   If `api.github.com` refuses (agent sessions may scope it to their own repos), build the same entries
   from a blobless clone: `git ls-tree -l <sha> Lineuparr/` gives name/path/sha/size, `type = "file"`,
   `download_url` = the raw URL pattern from step 2. Record `lineuparrListingSource` in `SOURCE.json`.
4. **iptv-org subset.** (Superseded by LB-04: read the CSVs at a **pinned** `iptv-org/database` SHA,
   never `master` or the unpinnable API.) Read `https://raw.githubusercontent.com/iptv-org/database/<sha>/data/feeds.csv`
   and `channels.csv` and convert to API shape: split `alt_names`, `broadcast_area`, `timezones`,
   `languages`, `owners`, `categories` on `;` into arrays (empty string → `[]`); `is_main`/`is_nsfw`
   `"TRUE"/"FALSE"` → booleans; empty `network`/`format` → `null`. Record the SHA in `SOURCE.json`.
   Keep a feed if any `broadcast_area` entry is `ct/<code>` for a code in this list:
   - DMA 501 New York: `USNYC USEWR USNBJ USUYK USLDJ USJEC USPAT USUXO`
   - DMA 751 Denver: `USDEN USLNG USWBU USCSK USBJC USAUC USQTS USLUE USFNL USGXY USLOV USSTK`
   - DMA 807 San Francisco: `USSFO USSJC USPAO USSRU` (+ `USOAK` if it exists in `cities.csv`)
   Keep every channel referenced by a kept feed, plus `CBS.us ABC.us NBC.us Fox.us PBS.us TheCW.us
   MNT.us Telemundo.us Univision.us UniMas.us` (`CW.us` / `MyNetworkTV.us` do not exist in iptv-org).
5. **markets/zip-dma.json** (hand-authored, keys are strings with leading zeros):
   `{"07302":501,"07036":501,"10001":501,"11743":501,"80205":751,"80301":751,"94040":807,"94105":807,"95112":807}`
6. **markets/dmas.json** (hand-authored, same city lists as step 4):
   `{"501":{"name":"New York","cities":[...],"states":["US-NY","US-NJ","US-CT","US-PA"]},
   "751":{"name":"Denver","cities":[...],"states":["US-CO","US-NE","US-WY"]},
   "807":{"name":"San Francisco-Oakland-San Jose","cities":[...],"states":["US-CA"]}}`
7. **SOURCE.json**: `{ lineuparrSha, lineuparrListingSource, iptvDatabaseSha, cityLists: {...} }` (no timestamps).
8. Add `tests/fixtures/README.md` (5–10 lines): what each file is, how to refresh, that changes must be
   reviewed as a diff.

## Tests (acceptance)

- Running `uv run tools/refresh_fixtures.py` twice in a row produces no `git diff`.
- Sanity assertions printed by the script and checked by you before committing:
  feeds subset contains `WCBS-TV`, `WNYW`, `WNET`, `WNJU`; `WXTV-DT` feeds exist only under `ct/USPAT` and
  none is `Univision.us` (the spec said WXTV was missing; it is not); `contents.json` lists 29 lineup
  files, 9 of them `US_`.
- Total fixture size under 3 MB.

## Out of scope

Real `public/data/*` files (LB-10, LB-21). MSW handlers (LB-19).
