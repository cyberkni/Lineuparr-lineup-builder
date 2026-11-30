# Lineup Builder

Edit a Lineuparr lineup file in your browser, add your local TV stations by zip code, and download a
validated lineup JSON.

**Use it now: <https://cyberkni.github.io/Lineuparr-lineup-builder/>**

- [Overview](#overview)
- [How to use the site](#how-to-use-the-site)
- [Contributor Guide](#contributor-guide)

## Overview

### What it works with

[Dispatcharr](https://github.com/Dispatcharr/Dispatcharr) is an open-source IPTV manager. It organises
streams, EPG data and channels, and it can be extended with plugins.

The [Lineuparr plugin](https://github.com/PiratesIRC/Dispatcharr-Lineuparr-Plugin) runs inside
Dispatcharr. You pick a real provider lineup, such as DIRECTV Premier or Verizon FiOS, and the plugin
builds that provider's channel groups and channels in Dispatcharr, in the provider's order and with the
provider's channel numbers. It then attaches your own streams to those channels by matching stream names
and aliases. The lineup is a JSON file named `{CC}_{Provider}_lineup.json`.

### The problem

The lineups that ship with the plugin are fixed provider lineups. Editing their JSON by hand is
error-prone: one stray comma or a duplicate name breaks the file. Local broadcast channels also depend on
where you live, and the iptv-org data that describes them has gaps and mistakes.

### What Lineup Builder does

- Starts from a bundled lineup (or a URL, or a file you upload).
- Lets you reshape categories and channels on a board.
- Adds local over-the-air channels for any zip code, with rules to filter them.
- Records every edit in a recipe that can be replayed on a newer version of the base lineup.
- Exports a validated `{CC}_{Provider}_lineup.json` for Lineuparr.

It runs entirely in your browser and has no server. Its data comes from the Lineuparr repository on
GitHub (the base lineups), [iptv-org](https://github.com/iptv-org/database) (stations and feeds), and two
sets of data bundled with the app: zip-to-DMA tables and a list of corrections to iptv-org
([`docs/corrections.md`](docs/corrections.md)).

![The lineup board with the regions drawer open, showing zip 07036 with the No Spanish preset](docs/screenshot.png)

## How to use the site

Open <https://cyberkni.github.io/Lineuparr-lineup-builder/>.

### 1. Pick a base

The start screen lists the lineups in the Lineuparr repository under **Start from a base lineup**. Click
one. To resume a saved recipe instead, use **Import recipe** and choose its file.

Once the board is open, the **Base lineup** menu in the top bar changes the base. Your edits are replayed
on the new base. Choose **From URL…** to use any lineup file at a web address, or **Upload…** to use a
file from your computer. If the list of lineups cannot load, **Enter a URL instead** does the same job.

### 2. Edit the board

- **Rename** a category with the pencil button, then press Enter.
- **Add** one with **+ Add category**.
- **Delete** one with the trash button. You choose whether its channels are deleted or moved.
- **Reorder** categories with the up and down arrows or by dragging the handle. Drag channels the same
  way inside a category.
- **Move or copy** a channel with its `⋯` menu (**Move to…**, **Copy to…**, **Remove**). Dragging a
  channel to another category moves it; hold Alt while dropping to copy.
- **Multi-select** channels with Shift-click (a range) or Ctrl/Cmd-click (toggle). The bulk bar then offers
  **Move to…**, **Copy to…**, **Remove** and **Clear selection**.
- **Search** with the **Search channels or aliases** box.
- **Remove Spanish categories** lists the categories whose names look Spanish and removes them after you
  confirm.
- **Undo** and **Redo** are in the top bar.

A channel marked `×2` or higher exists in more than one category. Click the badge to highlight every copy.

### 3. Add local channels by region

In the **Regions** panel:

1. Click **+ Add region**, type a five-digit zip code and click **Confirm**. The market (DMA) appears
   under the box. If the zip is unknown, choose a market with **Override market**.
2. The region becomes a category of local stations. Rename it in **Category** and set where its channel
   numbers begin in **Number start**.
3. Narrow the list with **Rules**. **Add rule** makes an include or exclude rule on callsign, network,
   language or status. The **No Spanish** preset adds the usual Spanish-language exclusions.
4. Uncheck a station in the **Include** column to drop it.
5. If two stations carry the same network, **Dedupe by network** keeps one. Pick the one you want in the
   **Pick** column.
6. Open **Subchannels (n)** on a station to opt in to its subchannels. **Show low-power** lists low-power
   stations.
7. **Placement** sets where the regions sit on the board. Use the arrows on a region to reorder regions.

Each region needs its own block of channel numbers. If two blocks overlap, the card says so; change
**Number start**.

### 4. Download

Click **Download lineup**. The dialog lists **Errors** and **Warnings**. Errors block the download.
With warnings only, the button reads **Download anyway**. **Copy JSON** puts the file on your clipboard.
Set the name of the file in **Output file name** (it must look like `US_Name_lineup.json`) and the
`package` field in **Package name**.

### Recipes

The recipe is a small JSON file of your edits and regions. It is not the lineup itself. It is what lets
you replay your work on a newer base.

- **Export recipe** saves it, **Import recipe** loads it.
- The site autosaves to your browser, so a reload picks up where you stopped. Clearing site data removes
  it, so export a recipe to keep one.
- Share a recipe by hosting the file and opening the site with `?recipe=<url>`, for example
  `https://cyberkni.github.io/Lineuparr-lineup-builder/?recipe=https%3A%2F%2Fexample.com%2Fmy-recipe.json`.
- When the base lineup changes upstream, a **Base updated upstream** banner appears. **Keep new version**
  re-pins your recipe to the new base. **Use my pinned version** stays on the old one.
- Edits that no longer fit the new base (a channel was renamed or removed upstream) are listed under
  **Needs attention**. Each one can be retargeted or dropped.

### Use the file in Lineuparr

1. In Dispatcharr open **Plugins** and install the Lineuparr plugin. See the
   [plugin README](https://github.com/PiratesIRC/Dispatcharr-Lineuparr-Plugin#install).
2. Put the downloaded `{CC}_{Provider}_lineup.json` in the plugin directory, `/data/plugins/lineuparr/`
   inside the Dispatcharr data volume. The plugin builds its **Lineup File** list from the
   `*_lineup.json` files there. The two-letter prefix is the country it uses to filter streams.
3. Reload the Plugins page, pick the file under **Lineup File**, and pick an **M3U Source**.
4. Run **Validate Settings**, then **Preview Stream Match**, before you commit anything. The
   [plugin's user guide](https://github.com/PiratesIRC/Dispatcharr-Lineuparr-Plugin/blob/main/docs/USER-GUIDE.md)
   covers every setting. Back up your Dispatcharr database first, as the plugin advises.

### Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Ctrl/Cmd+Z | Undo (not while typing in a text box) |
| Ctrl/Cmd+Shift+Z | Redo |
| Shift-click, Ctrl/Cmd-click | Select a range, toggle a channel |
| Alt while dropping | Copy instead of move |
| Escape | Clear the selection, or close a dialog |
| Enter | Save a rename or an add dialog |

### Troubleshooting

- **A local station is missing.** Use **Report missing station** on the region card; it opens a
  prefilled issue. A station that iptv-org lacks or mislabels is fixed in `public/data/corrections.json`;
  see [`docs/corrections.md`](docs/corrections.md).
- **"Station data is from … ago (offline)".** The site could not reach iptv-org and is showing its cached
  copy. Check your connection and use the retry button if one is shown.
- **The download says "Download anyway".** That is a warning, not an error. Some upstream bases, such as
  the real Verizon FiOS lineup, have two differently named channels on one number, so the warning is
  expected until the upstream file changes.
- **An unknown zip code.** Pick the market yourself with **Override market**.

## Contributor Guide

### Architecture

Four layers, each depending only on the one before it: a data layer (fetches and caches Lineuparr,
iptv-org and the bundled tables) feeds a pure core (recipe ops, region resolution, export and
validation; no DOM, no network), which a Zustand store wraps, which the React UI renders. The details are
in the [design spec](docs/design/lineup-builder-design-spec.md) and the
[implementation plan](docs/plan/README.md).

### Setup

You need Node 22 (see `.nvmrc`) and [uv](https://docs.astral.sh/uv/) for the Python tools. Use npm and uv
only: no pip and no venv.

```bash
npm ci
```

```bash
npm run dev
```

Open the printed local URL.

### Tests

The tests never touch the network. They use `tests/fixtures/`.

```bash
npm run ci
```

That runs lint, typecheck, unit and integration tests. For the browser journeys, build first, then:

```bash
npm run build
```

```bash
npm run test:e2e
```

To use an installed Chromium instead of Playwright's download:

```bash
PW_CHROMIUM_PATH=/path/to/chromium npm run test:e2e -- --trace off
```

Python tools, and the checks against Lineuparr's own loader:

```bash
uv run --project tools pytest
```

```bash
uv run --project tools pytest -m contract
```

To regenerate the README screenshot (it is skipped otherwise):

```bash
SCREENSHOT=1 npm run test:e2e -- e2e/screenshot.spec.ts --trace off
```

### Refresh market data and fixtures

The zip-to-DMA tables in `public/data/` come from an offline script. The method is in
[`docs/decisions/0001-zip-dma-source.md`](docs/decisions/0001-zip-dma-source.md).

```bash
uv run tools/build_markets.py --out public/data --cache-dir tools/.cache --corrections public/data/corrections.json
```

Test fixtures are refreshed only by their script:

```bash
uv run tools/refresh_fixtures.py
```

### Add a correction

When iptv-org is wrong or missing a station, verify the fact from a reliable source, add an entry to
`public/data/corrections.json`, add a row to the evidence table, and run `npm run test:unit`. The format
and examples are in [`docs/corrections.md`](docs/corrections.md).

### Deploy

**Docker** (nginx on port 8080):

```bash
docker build -t lineup-builder .
```

```bash
docker run -d -p 8080:8080 lineup-builder
```

**GitHub Pages.** In the repository settings, set Pages Source to **GitHub Actions**. The Pages workflow
then builds with `BASE_PATH=/<repo name>/` and deploys on each push to `main`.

**Local static build:**

```bash
npm run build && npx serve dist
```

### Workflows

- **CI** (`ci.yml`): the `gate` job needs lint, unit, integration, e2e, pytest and contract to pass.
- **Docker** (`docker.yml`): builds the image, curls it, runs the smoke spec and Lighthouse.
- **Pages** (`pages.yml`): deploys to GitHub Pages on each push to `main`.
- **Nightly live canary** (`canary.yml`): runs the live upstream tests and opens, or comments on, an issue
  labelled `canary` when they fail.
- **Refresh markets** (`markets.yml`): weekly, rebuilds the market tables and opens a pull request. For
  that, enable Settings, Actions, General, "Allow GitHub Actions to create and approve pull requests".

### Rules

The full text is in [`CONTRIBUTING.md`](CONTRIBUTING.md).

- Every bug fix ships with a test that failed before the fix.
- Goldens change only with `npm run test:unit -- --update`, and the commit says why.
- Fixtures change only through `tools/refresh_fixtures.py`, never by hand.
- Commit messages read `LB-XX: <imperative summary>`.
- `main` takes a change only when the `gate` job is green.
