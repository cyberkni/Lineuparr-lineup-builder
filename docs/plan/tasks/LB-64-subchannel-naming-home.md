# LB-64 · Move subchannel naming next to `regionChannels`

**Wave 7 · Haiku · Depends on: LB-18, LB-30**

## Goal

The step that gives a subchannel its iptv-org channel name ("WPIX" feed → "Antenna TV", so the row is
`WPIX Antenna TV`) lives privately in `src/core/regions/resolve.ts` (`nameSubchannels`). It belongs with
the other naming code in `channels.ts` (Wave 2 findings). This is a refactor: **no output changes.**

## Owns

`src/core/regions/channels.ts`, `src/core/regions/resolve.ts`, `src/core/regions/channels.test.ts`.

## Behavior

- Move `nameSubchannels` and the callsign regex it uses into `channels.ts` as a **new exported helper**
  (`nameSubchannels(stations: Station[], channels: IptvChannel[]): Station[]`). `regionChannels` keeps its
  frozen signature (`(rows, region)`); `resolveRegion` calls the helper as before.
- Keep the JSDoc explaining why, and reference decision 13.

## Tests (acceptance)

- New unit tests in `channels.test.ts`:
  - a callsign-shaped feed name takes the channel name;
  - a descriptive feed name is kept;
  - a feed whose channel id is unknown is kept;
  - the primary feed is untouched.
- No golden changes. `git diff --stat tests/goldens` is empty after `npm run test:unit`.
- `src/core` coverage stays at or above its Wave 6 level (99.65 % lines, 97.78 % branches).

## Out of scope

Any change to naming rules.
