"""Fixtures for the contract tests: run lineup files through Lineuparr's own loader.

The plugin is fetched once at a pinned commit (override with env LINEUPARR_REF) into
tools/.cache/lineuparr-<ref>/. This one-time clone is the only network access in the
Python test suite and only happens for `-m contract`.
"""

from __future__ import annotations

import importlib
import logging
import os
import shutil
import subprocess
import sys
from pathlib import Path
from unittest.mock import MagicMock

import pytest

PLUGIN_REPO = "https://github.com/PiratesIRC/Dispatcharr-Lineuparr-Plugin.git"
PINNED_SHA = "e747053211255019612e31b5393bac243de27b60"

REPO_ROOT = Path(__file__).resolve().parents[3]
CACHE_DIR = REPO_ROOT / "tools" / ".cache"

# Same module list as the plugin's own tests/conftest.py, which stubs Django and
# Dispatcharr with MagicMock before importing the plugin.
_STUBBED_MODULES = [
    "django",
    "django.db",
    "django.db.transaction",
    "apps",
    "apps.channels",
    "apps.channels.models",
    "apps.m3u",
    "apps.m3u.models",
    "apps.epg",
    "apps.epg.models",
    "core",
    "core.utils",
]


def _git(*args: str, cwd: Path | None = None) -> None:
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, text=True)


def _fetch_plugin(ref: str) -> Path:
    dest = CACHE_DIR / f"lineuparr-{ref}"
    if (dest / "Lineuparr" / "plugin.py").is_file():
        return dest
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    if dest.exists():
        shutil.rmtree(dest)
    try:
        _git("clone", "--quiet", "--filter=blob:none", PLUGIN_REPO, str(dest))
        _git("checkout", "--quiet", ref, cwd=dest)
    except (subprocess.CalledProcessError, OSError) as exc:
        detail = getattr(exc, "stderr", "") or str(exc)
        shutil.rmtree(dest, ignore_errors=True)
        pytest.fail(f"could not fetch Lineuparr at {ref}: {detail}")
    return dest


@pytest.fixture(scope="session")
def lineuparr_ref() -> str:
    return os.environ.get("LINEUPARR_REF") or PINNED_SHA


@pytest.fixture(scope="session")
def lineuparr_src(lineuparr_ref: str) -> Path:
    return _fetch_plugin(lineuparr_ref)


@pytest.fixture(scope="session")
def plugin_dir(lineuparr_src: Path, tmp_path_factory: pytest.TempPathFactory) -> Path:
    """A throwaway copy of the plugin package.

    `_load_lineup` only reads files inside the plugin's own directory (it rejects
    paths that escape it), so each lineup under test is copied next to plugin.py.
    The cached checkout stays untouched.
    """
    root = tmp_path_factory.mktemp("lineuparr")
    shutil.copytree(
        lineuparr_src / "Lineuparr",
        root / "Lineuparr",
        ignore=shutil.ignore_patterns("*_lineup.json", "__pycache__"),
    )
    return root / "Lineuparr"


@pytest.fixture(scope="session")
def plugin_module(plugin_dir: Path):
    saved = {name: sys.modules.get(name) for name in _STUBBED_MODULES}
    for name in _STUBBED_MODULES:
        sys.modules.setdefault(name, MagicMock())
    sys.path.insert(0, str(plugin_dir.parent))
    try:
        return importlib.import_module("Lineuparr.plugin")
    finally:
        sys.path.remove(str(plugin_dir.parent))
        for name, mod in saved.items():
            if mod is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = mod


@pytest.fixture(scope="session")
def plugin(plugin_module):
    return plugin_module.Plugin()


class RecordingLogger(logging.Logger):
    """Logger that keeps every record so tests can assert on warnings and errors."""

    def __init__(self) -> None:
        super().__init__("contract")
        self.records: list[logging.LogRecord] = []
        handler = logging.Handler()
        handler.emit = self.records.append  # type: ignore[method-assign]
        self.addHandler(handler)
        self.setLevel(logging.DEBUG)

    def problems(self) -> list[str]:
        return [r.getMessage() for r in self.records if r.levelno >= logging.WARNING]


@pytest.fixture
def recording_logger() -> RecordingLogger:
    return RecordingLogger()


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line("markers", "contract: runs Lineuparr's own loader")


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    """Deselect contract tests unless -m was given.

    tools/pyproject.toml does the same through addopts, but pytest only reads it when
    the rootdir is tools/. Run from the repo root (`uv run --project tools pytest`) it
    is not read, so the default run would otherwise clone the plugin.
    """
    if config.option.markexpr:
        return
    kept = [i for i in items if "contract" not in i.keywords]
    deselected = [i for i in items if "contract" in i.keywords]
    if deselected:
        config.hook.pytest_deselected(items=deselected)
        items[:] = kept
