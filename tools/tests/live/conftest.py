"""Keep the live canary out of offline runs.

tools/pyproject.toml deselects `live` through addopts, but pytest only reads that when the rootdir is
tools/. From the repo root (`uv run --project tools pytest`) it is not read, so this file does the
same job: live tests are deselected unless -m was given.
"""

from __future__ import annotations

import pytest


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line("markers", "live: hits real upstream")


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    if config.option.markexpr:
        return
    kept = [i for i in items if "live" not in i.keywords]
    deselected = [i for i in items if "live" in i.keywords]
    if deselected:
        config.hook.pytest_deselected(items=deselected)
        items[:] = kept
