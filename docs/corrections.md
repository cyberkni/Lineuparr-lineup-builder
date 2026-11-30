# Corrections

`public/data/corrections.json` patches iptv-org data that is wrong or missing. The app applies it after
loading iptv-org feeds and before any rules run (spec: *Regional resolution pipeline*, step 5). A recipe
never edits corrections. Corrections are edited in git, one reviewed change per fix.

## Format

```json
{
  "cityDma":  { "USUYK": 501 },
  "stations": {
    "<CALLSIGN>": {
      "network": "Univision",
      "languages": ["spa"],
      "primaryChannel": "NBC.us",
      "dropFeeds": ["Telemundo.us"],
      "addFeeds": [{ "channel": "NBC.us", "primary": true, "name": "optional" }],
      "add": { "dma": 501, "cityCode": "USPAT", "network": "Univision", "display": "WXTV-DT", "languages": ["spa"] }
    }
  }
}
```

- Station keys are base callsigns without suffix (`WNBC`, `WXTV`). Channel ids are iptv-org channel ids
  and end in `.us`.
- `dropFeeds` removes feeds by channel id. `addFeeds` adds feeds; `primary: true` makes that feed the
  station's primary. `primaryChannel` picks an existing feed as primary (`null` means none).
- `network` overrides the network name. Without it the network is the name of the primary feed's channel
  (`TheCW.us` gives `"The CW"`).
- `languages` replaces the station's language tags (iptv-org tags Spanish stations `eng`).
- `add` creates a station iptv-org lacks entirely. Never use it for a callsign that already has feeds
  (WXTV does, so it uses `addFeeds`).
- `cityDma` maps an iptv-org city code to a DMA for cities the build step could not resolve.

## How to add a correction

1. Find the problem in the iptv-org data (`https://iptv-org.github.io/api/feeds.json`, `channels.json`).
2. Verify the real-world fact from a primary or well-maintained source and note URL and date.
3. Add the entry to `corrections.json`. Example: WPIX carries a bogus `ABC.us` feed and no CW feed:

   ```json
   "WPIX": { "addFeeds": [{ "channel": "TheCW.us", "primary": true }], "dropFeeds": ["ABC.us"] }
   ```

4. Add a row to the evidence table below.
5. Run `npm run test:unit`. `src/core/corrections.test.ts` checks the file against the fixtures.

## Evidence

Checked 2026-11-28. iptv-org data was checked against the pinned fixtures and the live API
(`https://iptv-org.github.io/api/feeds.json`); the live feeds for these callsigns matched the fixtures.
FCC LMS and the FCC TV query were not consulted; Wikipedia articles were used.

| Callsign | Field | Value | Source | Checked |
| --- | --- | --- | --- | --- |
| WPIX | dropFeeds | ABC.us (WPIX is not ABC; WABC-TV is) | https://en.wikipedia.org/wiki/WPIX | 2026-11-28 |
| WPIX | addFeeds | TheCW.us primary (The CW, virtual 11, New York NY) | https://en.wikipedia.org/wiki/WPIX | 2026-11-28 |
| WNBC | addFeeds | NBC.us primary (NBC O&O, virtual 4) | https://en.wikipedia.org/wiki/WNBC | 2026-11-28 |
| WNBC | dropFeeds | Telemundo.us (Telemundo is WNJU, Linden NJ, virtual 47) | https://en.wikipedia.org/wiki/WNBC , https://en.wikipedia.org/wiki/WNJU | 2026-11-28 |
| WNJU | languages | spa (Telemundo, Spanish-language) | https://en.wikipedia.org/wiki/WNJU | 2026-11-28 |
| WXTV | addFeeds, network | Univision.us primary, "Univision" (virtual 41, Paterson NJ) | https://en.wikipedia.org/wiki/WXTV-DT | 2026-11-28 |
| WXTV | languages | spa | https://en.wikipedia.org/wiki/WXTV-DT | 2026-11-28 |
| WXTV | dropFeeds | UniMas.us (UniMás is WFUT-DT, virtual 68; WXTV's feeds are a copy of WFUT's) | https://en.wikipedia.org/wiki/WFUT-DT | 2026-11-28 |
| WFUT | languages | spa (UniMás outlet, Newark NJ; language inferred from the network) | https://en.wikipedia.org/wiki/WFUT-DT | 2026-11-28 |
| WFUT | (none) | keeps UniMas.us as primary | https://en.wikipedia.org/wiki/WFUT-DT | 2026-11-28 |
| WRNN | dropFeeds | MNT.us, Buzzr.us, HeroesIcons.us (copied from WWOR; WRNN-TV is Shop LC, virtual 48, with Roar on 48.2) | https://en.wikipedia.org/wiki/WRNN-TV | 2026-11-28 |
| WRNN | addFeeds | ShopLC.us primary | https://en.wikipedia.org/wiki/WRNN-TV | 2026-11-28 |
| WNBC | languages | eng (NBC, English-language; iptv-org feeds tagged eng) | https://en.wikipedia.org/wiki/WNBC | 2026-11-29 |
| WPIX | languages | eng (The CW, English-language; iptv-org feeds tagged eng) | https://en.wikipedia.org/wiki/WPIX | 2026-11-29 |
| WRNN | languages | eng (Shop LC, English-language; iptv-org feeds tagged eng) | https://en.wikipedia.org/wiki/WRNN-TV | 2026-11-29 |
| WWOR | (none) | network resolves to "MNT" (name of MNT.us); left as is. Independent with MyNetworkTV secondary, Secaucus NJ, virtual 9 | https://en.wikipedia.org/wiki/WWOR-TV | 2026-11-28 |
| WPXN | (none) | ION, New York NY, virtual 31; IONTV.us correct | https://en.wikipedia.org/wiki/WPXN-TV | 2026-11-28 |
| WTBY | (none) | TBN, Jersey City NJ, virtual 54; TBN.us correct | https://en.wikipedia.org/wiki/WTBY-TV | 2026-11-28 |
| KCDO | dropFeeds, primaryChannel | ABC.us dropped, primary none (KCDO-TV, Sterling CO, virtual 3, is an independent station, "The Spot"; ABC is KMGH-TV) | https://en.wikipedia.org/wiki/KCDO-TV , https://en.wikipedia.org/wiki/KMGH-TV | 2026-11-30 |
| KBDI | primaryChannel | null (KBDI-TV, Broomfield CO, is a PBS member but the market's secondary "beta" PBS station; KRMA-TV, Rocky Mountain PBS, is the main one, so KBDI no longer competes in PBS dedupe) | https://en.wikipedia.org/wiki/KBDI-TV , https://en.wikipedia.org/wiki/Rocky_Mountain_PBS | 2026-11-30 |
| KWGN | addFeeds, dropFeeds, languages | TheCW.us primary, NBC.us dropped, eng (KWGN-TV, Denver, virtual 2, is The CW; NBC is KUSA) | https://en.wikipedia.org/wiki/KWGN-TV | 2026-11-30 |
| KTVU | addFeeds, dropFeeds, languages | Fox.us primary, TheCW.us dropped, eng (Fox O&O, Oakland CA, virtual 2) | https://en.wikipedia.org/wiki/KTVU | 2026-11-30 |
| KRON | addFeeds, dropFeeds, languages | TheCW.us primary, ABC.us dropped, eng (KRON-TV, San Francisco, virtual 4, is the CW outlet; ABC is KGO-TV) | https://en.wikipedia.org/wiki/KRON-TV , https://en.wikipedia.org/wiki/KGO-TV | 2026-11-30 |
| KDTV | addFeeds, languages | Univision.us primary, spa (KDTV-DT, San Francisco, virtual 14, Univision O&O) | https://en.wikipedia.org/wiki/KDTV-DT | 2026-11-30 |
| KSTS | primaryChannel, languages | Telemundo.us, spa (KSTS, San Jose, virtual 48, Telemundo O&O; iptv-org lists NBC.us first, copied from sister KNTV) | https://en.wikipedia.org/wiki/KSTS | 2026-11-30 |
| KOFY | addFeeds, languages | EstrellaTV.us primary, spa (KOFY-TV, San Francisco, virtual 20, is an Estrella TV affiliate; iptv-org says LATV) | https://en.wikipedia.org/wiki/KOFY-TV | 2026-11-30 |
| (cityDma) | none | all NYC city codes resolved by the build | docs/decisions/0001-zip-dma-source.md | 2026-11-28 |

Not corrected: WNBC's `TeleXitos.us` feed (TeleXitos is carried by WNJU, 47.2) and the three non-primary
feeds WXTV copies from WFUT. They are non-major subchannels and affect no dedupe.

Denver (751) and Bay Area (807) rows were checked 2026-11-30 against the pinned fixtures and Wikipedia
(FCC LMS was not consulted). Left alone after reviewing every kept station for both markets:

- KMHC (Steamboat Springs, now Outside TV) still carries a stale `Telemundo.us` feed from its
  1995-2006 Telemundo days. It loses the Telemundo dedupe to KDEN, so it never reaches a default lineup;
  fixing it would add an unlabelled station.
- KTVD (Denver) and KICU-TV (San Jose) are independents with a secondary MyNetworkTV affiliation, like
  WWOR; `MNT.us` stays.
- KFCT (satellite of KDVR), KQEH (secondary PBS, loses to KQED) and KSTS's sister KNTV need no change.
- KCNS, KMTP-TV, KPYX, KTSF, KTLN-TV, KPJR-TV and KRMT are independents or religious stations with no
  major-network feed; KCEC, KDEN, KETD, KPXC-TV, KUSA, KCNC-TV, KDVR, KGO-TV, KPIX-TV, KNTV, KKPX-TV
  and KQED match their networks.
