# Test fixtures

Offline data for every test. PR tests make no network calls; MSW and Playwright fail on any unmocked request.

- `SOURCE.json`: the pins and fallbacks used. `lineuparrSha` (Lineuparr plugin commit),
  `iptvDatabaseSha` (iptv-org/database commit), `lineuparrListingSource` (`api` or `git-ls-tree`),
  and `cityLists` (iptv-org city codes per DMA). It has no timestamps.
- `lineuparr/`: two US base lineups at `lineuparrSha` (byte-for-byte), plus `contents.json`, the file
  listing for all 29 lineups (9 of them `US_*`).
- `iptv/`: iptv-org `channels.json` and `feeds.json` in API shape, converted from the database CSVs at
  `iptvDatabaseSha`. Feeds are subset to DMAs 501, 751 and 807. Channels are the ones those feeds
  reference plus the must-keep networks (`CBS.us ABC.us NBC.us Fox.us PBS.us TheCW.us MNT.us
  Telemundo.us Univision.us UniMas.us`). The script fails if any must-keep channel is missing.
- `markets/`: hand-authored zip-to-DMA and DMA metadata tables. Not generated; the refresh script
  leaves them unchanged.

## Refresh

```bash
uv run tools/refresh_fixtures.py
```

Output is deterministic: sorted keys, sorted lists, no timestamps. A re-run with unchanged pins
produces zero diff. Any diff after a re-run is a bug in the script, not an expected change.

The script also checks sanity assertions against the pinned data (named feeds present, `WXTV-DT`
only under `ct/USPAT` with no `Univision.us`, no `NBC.us` feed for `WNBC`, `WRNN-TV`/`WPXN-TV`/
`WTBY-TV`/`WFUT-DT` present, 29 lineup files with 9 `US_*`). If one fails, the script exits non-zero
with a message naming it.

## Network sources and fallbacks

- iptv-org: the database CSVs on `raw.githubusercontent.com` at `iptvDatabaseSha`. This is the only
  iptv-org source; the iptv-org API is not used because it cannot be pinned.
- Lineuparr file listing: the GitHub contents API. If `api.github.com` is unreachable or refuses the
  repository, the listing is rebuilt from a blobless `git clone` plus `git ls-tree -l` at `lineuparrSha`.
  `lineuparrListingSource` records which one was used. Both return the same fields per file.

## Bumping a pin

1. Change `IPTV_DATABASE_SHA` (or `LINEUPARR_SHA`) in `tools/refresh_fixtures.py`.
2. Run `uv run tools/refresh_fixtures.py`. Fix the script only if a sanity assertion fails for a
   reason the new data explains, and say so in the commit message.
3. Review the diff under `tests/fixtures/` as a normal change. Pay attention to `contents.json`
   and the `iptv/` files.

A pin bump is a reviewed change. LB-15, LB-21 and LB-30 tests depend on the exact contents of these
fixtures, so a bump can change their expectations and needs their owners' review.
