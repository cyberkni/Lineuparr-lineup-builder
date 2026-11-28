# LB-22 · Contract test harness (Lineuparr's own loader)

**Wave 1 · Sonnet · Depends on: LB-01, LB-02**

## Goal

Prove that files we produce load in the real Lineuparr plugin: run every golden lineup through the
plugin's own lineup-loading and number-parsing code at a pinned commit.

## Read

- Spec: *Testing strategy → Test layers* (Contract row), *CI gates*.
- Lineuparr plugin at commit `e747053211255019612e31b5393bac243de27b60`: `Lineuparr/plugin.py`
  (`_load_lineup`, `_parse_lineup_filename`, number handling), `docs/LINEUP-FORMAT.md`,
  `tests/test_lineup_data.py`, `tests/conftest.py` (how *they* stub Dispatcharr/Django).

## Owns

`tools/tests/contract/**`, and the `contract` job in `.github/workflows/ci.yml` (only that job's steps).

## Steps

1. A session fixture fetches the plugin at the pinned SHA (overridable with env `LINEUPARR_REF`, which
   LB-54's canary sets to `main`) into `tools/.cache/lineuparr-<ref>/`
   (`git clone --filter=blob:none` + checkout, or the GitHub tarball via `urllib`). Skip download if present.
2. Import the plugin module with heavy dependencies stubbed exactly the way the plugin's own
   `tests/conftest.py` does (copy the approach, cite it in a comment). Do not modify plugin files.
3. Parametrize over every `*.json` in `tests/goldens/` plus `tests/fixtures/lineuparr/*.json` (so the
   harness is useful before goldens exist), and over an optional directory from env `CONTRACT_DIR`.
   For each file:
   - Load through the plugin's loader as the plugin would for a user-selected file
     (`settings` pointing at the file name; a logger that records warnings/errors).
   - Assert no errors were logged, the loaded channel count equals the number of channel objects in the
     JSON, and every channel's number parses via the plugin's own parsing (first number of a range).
   - Assert `_parse_lineup_filename` accepts the file name and yields the expected country code.
4. Mark all tests `@pytest.mark.contract`. LB-01 configured `addopts` to deselect `contract` by default.
5. CI: replace the placeholder in the `contract` job with `astral-sh/setup-uv@v5`, a cache for
   `tools/.cache`, and `uv run --project tools pytest -m contract`.

## Tests (acceptance)

- `uv run --project tools pytest -m contract` passes for both fixture lineups.
- A deliberately broken temp file (number `"abc"`) passed via `CONTRACT_DIR` fails with a clear message.
- The CI `contract` job runs and passes.

## Out of scope

Producing goldens (LB-14, LB-30, LB-51 add them; they are picked up automatically).
