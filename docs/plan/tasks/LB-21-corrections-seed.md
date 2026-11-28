# LB-21 · Seed and verify `public/data/corrections.json`

**Wave 1 · Sonnet · Depends on: LB-01**

## Goal

Ship the first real corrections file for the New York market, with every entry verified against a
current public source, plus a test that keeps the file well-formed.

## Read

- Spec: *Data findings* (NYC table and "What this means"); *Data model → corrections.json*;
  *Risks* (last bullet: the example corrections are illustrative and must be verified).
- Plan README: `Corrections` type.

## Owns

`public/data/corrections.json`, `docs/corrections.md`, `src/core/corrections.test.ts`.

## Steps

1. Pull current iptv-org data for NYC (`feeds.csv`, `channels.csv`, `cities.csv` from
   `https://raw.githubusercontent.com/iptv-org/database/master/data/`, or the API JSON) and re-check
   each row of the spec's NYC table. Note what has changed since 2026-11-28.
2. Verify each station's real-world facts (network affiliation, city of licence, language, virtual
   channel) from a primary or well-maintained source: FCC LMS / FCC TV query, the station's own site,
   or Wikipedia's station article with its citation. Record the URL and date for every fact you use.
3. Write `public/data/corrections.json` with the entries the evidence supports. Expected (verify, do not
   copy blindly): WPIX (drop the bogus ABC feed, correct network), WNBC (add NBC feed as primary, drop
   Telemundo feed), WNJU (languages `spa`), WXTV (add, DMA 501, correct city code), `cityDma` for any
   NYC-market city codes LB-10 reports as unresolved (`USUYK` at minimum if needed).
4. `docs/corrections.md`: what corrections are for, the JSON format (copy from the spec), how to add one
   (with a worked example), and an **evidence table**: callsign · field · value · source URL · checked date.
5. `src/core/corrections.test.ts`: the shipped file parses with `CorrectionsSchema`; every station key is
   callsign-shaped; every `dropFeeds`/`addFeeds.channel` id ends in `.us`; every `add.dma` and `cityDma`
   value is a 3-digit DMA code; and with the LB-02 fixtures, each `dropFeeds` id actually exists on that
   station's feeds (so a stale correction is caught when fixtures refresh).

## Acceptance

- Tests pass. Evidence table has a source for every non-trivial value.
- If verification contradicts the spec's examples (e.g., WPIX's current network), follow the evidence and
  call it out in your report, since LB-30's 07036 test asserts the **callsign set**, not the network names.

## Out of scope

Applying corrections (LB-16). Any market other than NYC (future additions use `docs/corrections.md`).
