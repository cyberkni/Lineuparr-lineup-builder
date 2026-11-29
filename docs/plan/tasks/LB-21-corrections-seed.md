# LB-21 · Seed and verify `public/data/corrections.json`

> **Merged (Wave 1).** Follow-up owned by LB-30: WNBC, WPIX and WRNN take their primary from
> `addFeeds` but have no `languages`, so they resolve to `[]`. LB-30 adds `languages: ["eng"]` and a test
> (README *Wave 1 findings*).

**Wave 1 · Sonnet · Depends on: LB-01**

## Goal

Ship the first real corrections file for the New York market, with every entry verified against a
current public source, plus a test that keeps the file well-formed.

## Read

- Spec: *Data findings* (NYC table and "What this means"); *Data model → corrections.json*;
  *Risks* (last bullet: the example corrections are illustrative and must be verified).
- Plan README: `Corrections` type; **Wave 0 findings that override the spec** (WXTV present, `TheCW.us`,
  `MNT.us`, `is_main` all false, Spanish stations tagged `eng`).

## Owns

`public/data/corrections.json`, `docs/corrections.md`, `src/core/corrections.test.ts`.

## Steps

1. Use the LB-04 fixtures (pinned iptv-org SHA) as the reference data, and also check current upstream
   (`https://iptv-org.github.io/api/*.json`, falling back to the database CSVs). Re-check each row of the
   spec's NYC table. Note anything that changed since 2026-11-28.
2. Verify each station's real-world facts (network affiliation, city of licence, language, virtual
   channel) from a primary or well-maintained source: FCC LMS / FCC TV query, the station's own site,
   or Wikipedia's station article with its citation. Record the URL and date for every fact you use.
3. Write `public/data/corrections.json` with the entries the evidence supports. Expected (verify, do not
   copy blindly):
   - **WPIX:** `dropFeeds: ["ABC.us"]`. For the network, prefer `addFeeds [{channel: "TheCW.us",
     primary: true}]` over the spec's `network: "CW", primaryChannel: null`, so WPIX's network reads
     `"The CW"` like every other CW affiliate (decision 4) and dedupes with them. Use the spec form only
     if the evidence says WPIX is not a CW station.
   - **WNBC:** `addFeeds [{channel: "NBC.us", primary: true}]`, `dropFeeds: ["Telemundo.us"]`.
   - **WNJU:** `languages: ["spa"]` (iptv-org tags it `eng`).
   - **WXTV:** **not `add`** — the station already exists in iptv-org (`WXTV-DT` under `ct/USPAT`,
     no Univision feed, all `eng`). Use `addFeeds [{channel: "Univision.us", primary: true}]`,
     `network: "Univision"`, `languages: ["spa"]`. Check whether the `UniMas.us` feed really belongs to
     WXTV (NYC's UniMás station is usually WFUT); if not, `dropFeeds: ["UniMas.us"]`.
   - **WWOR:** its network resolves to `"MNT"` (iptv-org's name for `MNT.us`). Add `network: "MyNetworkTV"`
     only if you judge the display name matters; say which you chose.
   - **WRNN** (`ct/USUXO`): its feeds are an exact copy of WWOR's, including `MNT.us`. Left alone, it wins
     MNT dedupe over WWOR. Verify what WRNN-TV actually carries and drop the copied feeds (at least
     `MNT.us`), or set its real network. *(Done: WRNN is Shop LC; `ShopLC.us` is its primary.)*
   - **WFUT / WXTV:** both carry the same four feeds. WFUT is normally NYC's UniMás station; keep
     `UniMas.us` on whichever station the evidence supports and drop it from the other.
   - **WPXN** (`IONTV.us`) and **WTBY** (TBN): verify and record. No correction is expected.
   - `cityDma` only for NYC-market city codes LB-10 reports as unresolved. The LB-03 spike resolved all
     of NYC (including `USUYK`), so expect none.
4. `docs/corrections.md`: what corrections are for, the JSON format (copy from the spec), how to add one
   (with a worked example), and an **evidence table**: callsign · field · value · source URL · checked date.
5. `src/core/corrections.test.ts`: the shipped file parses with `CorrectionsSchema`; every station key is
   callsign-shaped; every `dropFeeds`/`addFeeds.channel` id ends in `.us`; every `add.dma` and `cityDma`
   value is a 3-digit DMA code; with the LB-04 fixtures, each `dropFeeds` id actually exists on that
   station's feeds, every `addFeeds.channel` and string `primaryChannel` id exists in the fixture
   `channels.json`, and no `add` entry names a callsign that already has feeds in the fixtures (that
   mistake is exactly what the spec's WXTV example would have made); and no two NYC fixture stations
   share a major-network primary feed after corrections except the PBS pair (WNET, WNJB).

## Acceptance

- Tests pass. Evidence table has a source for every non-trivial value.
- If verification contradicts the spec's examples (e.g., WPIX's current network), follow the evidence and
  call it out in your report, since LB-30's 07036 test asserts the **callsign set**, not the network names.

## Out of scope

Applying corrections (LB-16). Any market other than NYC (future additions use `docs/corrections.md`).
