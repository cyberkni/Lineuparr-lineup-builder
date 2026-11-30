# LB-67 · Rewrite the README: Overview, How to use the site, Contributor Guide

**Wave 7b · Sonnet · Depends on: every other Wave 7 card (runs last, so it describes the final state)**

## Goal

The README is a developer quick-start with a screenshot placeholder. It doesn't say what Dispatcharr or
Lineuparr are, or how to use the hosted site. Rewrite it for three readers: someone deciding whether the
tool is for them, a user of the live site, and a contributor.

## Owns

`README.md`, the new `docs/screenshot.png` (and optionally `docs/screenshot-regions.png`), and the new
`e2e/screenshot.spec.ts`, which produces them. Link to `CONTRIBUTING.md` and `docs/corrections.md`
rather than editing them. If either is wrong, report it.

## Required sections, in this order

1. **Overview**
   - What [Dispatcharr](https://github.com/Dispatcharr/Dispatcharr) is (an IPTV stream and EPG manager),
     and what the [Lineuparr plugin](https://github.com/PiratesIRC/Dispatcharr-Lineuparr-Plugin) does
     with a lineup file: it builds Dispatcharr channels in a provider's order and numbering, matching
     streams by name and alias. Verify both from their READMEs before you describe them.
   - The problem: bundled lineups are fixed provider lineups, and editing their JSON by hand is
     error-prone. Local broadcast channels depend on your market, and iptv-org data has gaps.
   - What Lineup Builder does: it starts from a bundled lineup, reshapes categories and channels, adds
     local OTA channels by zip code, records every edit in a replayable recipe, and exports a validated
     `{CC}_{Provider}_lineup.json`.
   - It runs entirely in the browser and has no server. Name its data sources (Lineuparr on GitHub,
     iptv-org, and the bundled zip→DMA tables and corrections).
   - The screenshot.
2. **How to use the site**
   - The live URL: `https://cyberkni.github.io/Lineuparr-lineup-builder/`.
   - Step by step, with the UI's own labels:
     - pick a base, or start from a URL or an upload;
     - edit the board: rename, add, delete, reorder, move or copy, drag (Alt to copy), multi-select,
       search, Remove Spanish categories, undo/redo;
     - add a region by zip, override the market, add rules and the No Spanish preset, settle dedupe
       picks, opt in subchannels, set number blocks;
     - Download lineup (validation, Copy JSON).
   - Recipes: what the recipe is, Export/Import, autosave, sharing with `?recipe=<url>`, the
     base-updated banner, and the Needs attention panel for stale edits.
   - Getting the file into Lineuparr. Take the location and steps from the plugin's docs; don't guess.
   - Keyboard shortcuts, and a short troubleshooting list: a missing local station (link "report missing
     station" and `docs/corrections.md`), offline or cached station data, and the duplicate-number
     warning on some upstream bases.
3. **Contributor Guide**
   - The architecture in a few lines (data layer → pure core → store → UI), linking the design spec and
     the plan.
   - Setup: Node 22 (`.nvmrc`), `npm ci`, `npm run dev`, and uv for Python. No pip, no venv.
   - Tests: `npm run ci`, e2e (including `PW_CHROMIUM_PATH`), `uv run --project tools pytest`, and
     `-m contract`. Tests never touch the network.
   - Refreshing market data and fixtures. Adding a correction (short, linking `docs/corrections.md`).
   - Deploy: Docker, GitHub Pages (Source must be **GitHub Actions**), and a local static build.
   - Workflows: CI `gate`, Docker, Pages, the nightly canary (opens a `canary` issue), and the weekly
     markets PR. That PR needs Settings → Actions → General → "Allow GitHub Actions to create and approve
     pull requests".
   - The rules in `CONTRIBUTING.md`, summarised in one line each and linked: the bug-fix test, goldens via
     `-u`, fixtures via the script, and commit format.

Keep the prose plain and short. Every command goes in its own fenced `bash` block.

## Screenshot

`e2e/screenshot.spec.ts` skips unless `SCREENSHOT=1`, so it never runs in CI. It uses `mockUpstream` and
`startBoard`, adds 07036 with No Spanish, and captures the board with the regions drawer open at 1440×900
with `deviceScaleFactor: 2`. It writes `docs/screenshot.png`. Commit the PNG, and keep it under 500 KB.

## Tests (acceptance)

- Every relative link in `README.md` resolves to a file in the repo. Check this with a short script and
  report the command.
- Every command in the README was run once in the sandbox (except Docker, which has no daemon here, and
  deploy). Report the results.
- `npm run ci` and `npm run lint` green; `e2e/screenshot.spec.ts` skips in the normal e2e run.

## Out of scope

Changing app behaviour. Rewriting `CONTRIBUTING.md` or `docs/corrections.md`.
