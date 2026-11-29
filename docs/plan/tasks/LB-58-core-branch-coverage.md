# LB-58 · Core branch coverage: tie-breaks and fallbacks

**Wave 6 · Sonnet · Depends on: LB-55**

## Goal

Raise branch coverage on `src/core` well above LB-55's 90 % gate, which it cleared by only 0.38 points
at the Wave 5 merge (90.38 %). Test the paths that were never exercised, most of them the deterministic
tie-breaks that Decision 12 makes binding.

## Owns

Test files only: `src/core/**/*.test.ts`. No source changes under `src/core/`, no `/* v8 ignore */` or
`istanbul ignore` comments, and no threshold changes in `vitest.config.ts`.

## Uncovered branches at the start (from `npm run coverage`)

- `regions/channels.ts`:
  - `compareStations` tie-breaks: same callsign, so ordered by display, then network (with `null`), then
    primary key (with `null`).
  - `findNumberOverlaps`: ties on block id; a block that holds several base numbers given out of order;
    the result sort falling through to `b`, `from` and `to`.
  - `newRegion`: a DMA name that slugs to `""`; an id whose `-2` suffix is already taken.
- `regions/correct.ts`:
  - The feed sort tie on `channelId`.
  - Duplicate channel ids and folded names in the lookup maps.
  - An unknown channel id.
  - A `primaryChannel` correction naming a feed the station doesn't have.
  - The fallback loop finding no feed.
- `regions/resolve.ts`: a zip that isn't 5 digits; `dmaOverride`; a DMA with no `dmas` entry, so no
  cities and `dmaName: null`; a callsign-shaped subchannel name with no channel name.
- `export/validate.ts`: a schema failure at the top level (empty path), and a failure without a message.
- `recipe/io.ts`:
  - The key-order fallbacks for non-object `meta` / region entries and a non-array `regions` list.
  - A thrown non-`Error`.
  - A root-level parse issue (`(root)`).
  - Explicit storage passed in; no storage available.
- `lineup.ts:22` (`?? ""` after `split`) is unreachable: `String.prototype.split` always returns at least
  one element. Leave it uncovered and say so in the report.

## Tests (acceptance)

- Every branch listed above that can be reached gets a test asserting behaviour, not just execution. Tie-breaks
  give the same output for both input orders.
- `npm run coverage` passes, with `src/core` branches at **≥ 95 %** (lines stay ≥ 99 %).
- `npm run ci` is green.

## Out of scope

Changing any core behaviour. If a test exposes a bug, report it instead of fixing it.
