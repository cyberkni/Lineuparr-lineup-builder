# Test fixtures

Offline data for every test. PR tests make no network calls; MSW and Playwright fail on any unmocked request.

- `SOURCE.json`: what was fetched, from where, at which Lineuparr commit, and which fallbacks were used.
- `lineuparr/`: two US base lineups at a pinned commit (byte-for-byte), plus `contents.json`, the trimmed file listing.
- `iptv/`: iptv-org `channels.json` and `feeds.json` in API shape, subset to DMAs 501, 751 and 807.
- `markets/`: hand-authored zip-to-DMA and DMA metadata tables.

Refresh with `uv run tools/refresh_fixtures.py`. Output is deterministic, so the only expected change on a re-run is `iptvFetchedAt`. Review any other change as a normal diff.
