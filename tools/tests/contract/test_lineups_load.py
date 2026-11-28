"""Every lineup we produce (or ship as a fixture) must load in Lineuparr's own code."""

from __future__ import annotations

import json
import os
import re
import shutil
from pathlib import Path

import pytest

pytestmark = pytest.mark.contract

REPO_ROOT = Path(__file__).resolve().parents[3]


def _lineup_files() -> list[Path]:
    dirs = [REPO_ROOT / "tests" / "goldens", REPO_ROOT / "tests" / "fixtures" / "lineuparr"]
    extra = os.environ.get("CONTRACT_DIR")
    if extra:
        dirs.append(Path(extra))
    files: list[Path] = []
    for d in dirs:
        files.extend(sorted(p for p in d.glob("*.json") if p.name != "contents.json"))
    return files


LINEUP_FILES = _lineup_files()


def _expected_country(name: str) -> str:
    return name.split("_", 1)[0]


def _raw_channels(data: dict) -> list:
    return [entry for channels in data["categories"].values() for entry in channels]


@pytest.mark.parametrize("path", LINEUP_FILES, ids=lambda p: f"{p.parent.name}/{p.name}")
def test_lineup_loads_in_lineuparr(path: Path, plugin, plugin_dir: Path, recording_logger) -> None:
    # Filename. Fixtures and CONTRACT_DIR files must already have a name the plugin
    # accepts. Goldens have names fixed by other tasks (e.g. base-only.json) that are
    # not in {CC}_{Provider}_lineup.json form, so a rejected golden is staged under a
    # derived name: base-only.json -> US_Golden-base-only_lineup.json. The derived name
    # must be accepted, and every load check then runs on the staged copy.
    staged_name = path.name
    country, provider = plugin._parse_lineup_filename(path.name)
    if path.parent.name == "goldens" and country is None:
        safe = re.sub(r"[^A-Za-z0-9-]+", "-", path.stem).strip("-") or "lineup"
        staged_name = f"US_Golden-{safe}_lineup.json"
        country, provider = plugin._parse_lineup_filename(staged_name)
    assert country is not None and provider, (
        f"{staged_name}: Lineuparr's _parse_lineup_filename rejects this name "
        "(expected {CC}_{Provider}_lineup.json)"
    )
    assert country == _expected_country(staged_name), (
        f"{staged_name}: Lineuparr parsed country {country!r}, expected {_expected_country(staged_name)!r}"
    )

    # Load as the plugin does for a user-selected file.
    shutil.copyfile(path, plugin_dir / staged_name)
    try:
        plugin._lineup_cache = None
        plugin._lineup_cache_file = None
        loaded = plugin._load_lineup({"lineup_file": staged_name}, recording_logger)
    finally:
        (plugin_dir / staged_name).unlink(missing_ok=True)

    problems = recording_logger.problems()
    assert not problems, f"{staged_name}: Lineuparr logged warnings/errors: {problems}"

    expected = _raw_channels(json.loads(path.read_text(encoding="utf-8")))
    loaded_channels = _raw_channels(loaded)
    assert len(loaded_channels) == len(expected), (
        f"{staged_name}: Lineuparr loaded {len(loaded_channels)} channels, file has {len(expected)}"
    )

    # Every number must parse through the plugin's own number handling. The plugin
    # hands unparseable values back unchanged, so anything that is not an int failed.
    bad = []
    for entry in loaded_channels:
        parsed = plugin._parse_channel_number(entry.get("number"))
        if not isinstance(parsed, int) or isinstance(parsed, bool):
            bad.append(f"{entry.get('name')!r}: number {entry.get('number')!r}")
    assert not bad, f"{staged_name}: channel numbers Lineuparr cannot parse: {bad[:10]}"
