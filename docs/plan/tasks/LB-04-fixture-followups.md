# LB-04 · Fixture follow-ups: pin iptv-org, fix network channel ids

**Wave 0b · Haiku · Depends on: LB-02 (merged). Must merge before Wave 1 starts.**

## Goal

Make the LB-02 fixtures fully reproducible and correct the channel ids LB-02's card got wrong, before
any Wave 1 task writes tests against them.

## Read

- Plan `README.md`: decision 9, **Wave 0 findings that override the spec**, *Risks → Network policy*.
- `tests/fixtures/README.md`, `tests/fixtures/SOURCE.json`, `tools/refresh_fixtures.py` (current state).

## Owns

`tools/refresh_fixtures.py`, `tests/fixtures/**`.

## Steps

1. **Pin iptv-org.** Add a constant `IPTV_DATABASE_SHA = "53ecc4b8ebd5e19a7d5a51585ef212071d8d676d"` and
   read `feeds.csv`, `channels.csv`, `cities.csv` from
   `https://raw.githubusercontent.com/iptv-org/database/<IPTV_DATABASE_SHA>/data/<file>`. This is now the
   **only** iptv-org source for fixtures (the API cannot be pinned). Remove the API path.
2. **SOURCE.json:** replace `iptvSource`/`iptvFetchedAt` with `"iptvDatabaseSha": "<sha>"`. Keep
   `lineuparrSha`, `lineuparrListingSource`, `cityLists`. No timestamps anywhere, so a re-run is a
   zero-byte diff. Remove `networkChannelsAbsent`.
3. **Must-keep channel list** becomes: `CBS.us ABC.us NBC.us Fox.us PBS.us TheCW.us MNT.us Telemundo.us
   Univision.us UniMas.us`. The script **fails** (non-zero exit, clear message) if any is missing.
4. **Sanity assertions** (script fails if any is false):
   - feeds include names `WCBS-TV`, `WNYW`, `WNET`, `WNJU`, `WWOR-TV`, `WPIX`, `WABC-TV`;
   - `WXTV-DT` feeds exist, every one has `broadcast_area == ["ct/USPAT"]`, and none has channel `Univision.us`
     (LB-21 corrects WXTV; if this assertion ever fails, LB-21's correction must be re-checked);
   - `WNBC` has no `NBC.us` feed (LB-21 adds it);
   - `WRNN-TV`, `WPXN-TV`, `WTBY-TV`, `WFUT-DT` are present (LB-21 and LB-30 rely on them);
   - `contents.json` lists exactly 29 lineup files, 9 of them `US_*`.
5. Update `tests/fixtures/README.md`: pinned SHAs, how to bump them (change the constant, re-run, review
   the diff), and that bumping is a reviewed change because LB-15/LB-21/LB-30 tests depend on contents.

## Tests (acceptance)

- `uv run tools/refresh_fixtures.py` run twice → `git diff --exit-code tests/fixtures` passes after the
  second run (zero diff, no timestamp exception).
- Same output with `PYTHONHASHSEED=1` and `PYTHONHASHSEED=2`.
- Your report lists the fixture diff versus `main` in summary form (feeds/channels added or removed by id).
- Total fixture size under 3 MB. `npm run ci` and `uv run --project tools pytest` still green.

## Out of scope

Any file outside `tests/fixtures/**` and `tools/refresh_fixtures.py`. The hand-authored market fixtures
(`markets/*.json`) keep their current content.
