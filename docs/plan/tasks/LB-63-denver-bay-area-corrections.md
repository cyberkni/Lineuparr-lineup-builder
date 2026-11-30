# LB-63 · Corrections for Denver (751) and the Bay Area (807)

**Wave 7 · Sonnet · Depends on: LB-21, LB-30, LB-62 (merge after it)**

## Goal

`corrections.json` only covers NYC. With no corrections and A→Z dedupe, the Denver and Bay Area goldens
lock in known-wrong stations (Wave 2 findings):

| Market | Station | Now | Expected (verify) |
| --- | --- | --- | --- |
| Denver | KCDO-TV | kept as ABC | not ABC; **KMGH-TV** is the ABC affiliate |
| Denver | KBDI | kept as PBS | **KRMA-TV** is the main PBS station |
| Bay Area | KTVU | labelled `"The CW"` | Fox O&O |
| Bay Area | KRON-TV | has an `ABC.us` feed | The CW since 2023; **KGO-TV** is ABC |
| Bay Area | KDTV-DT | no network | Univision, `spa` |

Fix them with verified corrections so that a user who adds 80205 or 94040 gets the real big-network
stations, one per network.

## Owns

`public/data/corrections.json`, `docs/corrections.md` (evidence table), `src/core/corrections.test.ts`
(new cases), and the goldens `tests/goldens/region-denver.json`, `region-bay-area.json`,
`region-all-three.json` (only through `npm run test:unit -- --update`).

## Behavior

- **Verify every fact before writing it.** Use Wikipedia (and the FCC if reachable), and record source URL
  and date in the evidence table, as LB-21 did. The table above is a starting point, not evidence.
- Use the smallest correction that works, in the same style as the NYC entries: `dropFeeds` for a bogus
  feed, `addFeeds` with `primary: true` when the right network feed is missing, `primaryChannel` to pick
  an existing feed, `network` and `languages` when only labels are wrong. Never `add` for a callsign
  that already has feeds.
- Every corrected station whose primary comes from `addFeeds` sets `languages` (Wave 1 findings rule;
  `corrections.test.ts` enforces it).
- Once the table is fixed, review the full kept list for 751 and 807 in the fixtures. Correct any other
  big-network station (ABC, CBS, NBC, Fox, PBS, CW, MNT, ION, Univision, Telemundo, UniMás) that is
  clearly wrong. List anything you leave alone in the report with the reason.

## Tests (acceptance)

- `corrections.test.ts`, per market, through `resolveRegion` on the fixtures plus the real file:
  - Denver: the ABC dedupe keeps KMGH, the PBS dedupe keeps KRMA, and KCDO isn't labelled ABC.
  - Bay Area: KTVU is Fox, KRON is The CW, KGO is ABC, and KDTV is Univision with `spa`. The No Spanish
    preset excludes KDTV.
- The three goldens change with `-u`. The commit message names each golden and the stations that changed.
- `uv run --project tools pytest -m contract` still passes (the goldens are staged into Lineuparr's loader).
- `npm run build && CI=1 PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e -- --trace off`:
  the regions journey (80205 and 94040, no alerts, no overlap text) still passes.

## Out of scope

Other markets. NYC entries, unless a Denver/Bay Area fix forces a change. The live drift (LB-61).
