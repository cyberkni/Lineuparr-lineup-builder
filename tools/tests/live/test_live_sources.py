"""Nightly live canary: catch drift in iptv-org data, the corrections file and Lineuparr's lineups.

Every test is marked `live` and needs the network. They are deselected by default and run with
`uv run --project tools pytest -m live`. Nothing here falls back for the Lineuparr listing: a
refusal from api.github.com is a canary failure and is reported as one.
"""

from __future__ import annotations

import csv
import io
import json
import os
import re
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

import pytest

pytestmark = pytest.mark.live

REPO_ROOT = Path(__file__).resolve().parents[3]
CORRECTIONS = REPO_ROOT / "public" / "data" / "corrections.json"

IPTV_API = "https://iptv-org.github.io/api"
IPTV_DB = "https://raw.githubusercontent.com/iptv-org/database/main/data"
LINEUPARR_LISTING = (
    "https://api.github.com/repos/PiratesIRC/Dispatcharr-Lineuparr-Plugin/contents/Lineuparr?ref=main"
)
MIN_US_LINEUPS = 9  # the count at the LB-02 pin
TIMEOUT_SECONDS = 60
USER_AGENT = "lineup-builder-live-canary"

# IptvFeed and IptvChannel from docs/plan/README.md (Frozen contracts). IptvChannel has more
# fields; only the ones the app reads are required here.
FEED_KEYS = {
    "channel",
    "id",
    "name",
    "alt_names",
    "is_main",
    "broadcast_area",
    "timezones",
    "languages",
    "format",
}
CHANNEL_KEYS = {"id", "name", "alt_names", "network", "owners", "country", "categories"}

NYC_CALLSIGNS = {"WCBS", "WABC", "WNYW"}
CALLSIGN_SUFFIX_RE = re.compile(r"-(TV|DT|LD|CD|D)$")
US_LINEUP_RE = re.compile(r"US_.+_lineup\.json")


def _host(url: str) -> str:
    return urllib.parse.urlsplit(url).hostname or url


def _get(url: str, headers: dict[str, str] | None = None) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, **(headers or {})})
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        return response.read()


def _csv_rows(text: str, kind: str) -> list[dict[str, Any]]:
    """Database CSV to the API shape: `;`-separated lists become arrays, empty cells become null."""
    list_columns = {
        "feeds": {"alt_names", "broadcast_area", "timezones", "languages"},
        "channels": {"alt_names", "owners", "categories"},
    }[kind]
    rows: list[dict[str, Any]] = []
    for raw in csv.DictReader(io.StringIO(text)):
        row: dict[str, Any] = {}
        for key, value in raw.items():
            if key in list_columns:
                row[key] = [part for part in (value or "").split(";") if part]
            elif key == "is_main":
                row[key] = (value or "").strip().upper() == "TRUE"
            else:
                row[key] = value if value not in (None, "") else None
        rows.append(row)
    return rows


def _load_iptv(kind: str) -> list[dict[str, Any]]:
    """Read `<kind>.json` from the iptv-org API; on failure read the database CSV instead."""
    api_url = f"{IPTV_API}/{kind}.json"
    try:
        data = json.loads(_get(api_url))
    except (OSError, ValueError) as api_error:
        db_url = f"{IPTV_DB}/{kind}.csv"
        try:
            return _csv_rows(_get(db_url).decode("utf-8"), kind)
        except (OSError, ValueError) as db_error:
            pytest.fail(
                f"{kind}: API host {_host(api_url)} failed ({api_error}); "
                f"database fallback host {_host(db_url)} also failed ({db_error})"
            )
    if not isinstance(data, list):
        pytest.fail(f"{kind}: {_host(api_url)} returned {type(data).__name__}, not a list")
    return data


def _check_keys(items: list[dict[str, Any]], keys: set[str], kind: str) -> None:
    assert items, f"{kind}: the download is empty"
    for index, item in enumerate(items):
        missing = keys - set(item)
        assert not missing, f"{kind}[{index}] (id {item.get('id')!r}) lacks keys {sorted(missing)}"


def _callsign(feed_name: str) -> str:
    """"WCBS-TV" -> "WCBS", the name half of the app's normalizeCallsign."""
    return CALLSIGN_SUFFIX_RE.sub("", feed_name.strip().upper())


@pytest.fixture(scope="module")
def feeds() -> list[dict[str, Any]]:
    return _load_iptv("feeds")


@pytest.fixture(scope="module")
def channels() -> list[dict[str, Any]]:
    return _load_iptv("channels")


@pytest.fixture(scope="module")
def lineuparr_listing() -> list[dict[str, Any]]:
    """The Lineuparr `main` contents listing. No fallback: a refusal fails the test."""
    headers = {"Accept": "application/vnd.github+json"}
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        listing = json.loads(_get(LINEUPARR_LISTING, headers))
    except (OSError, ValueError) as exc:
        pytest.fail(f"Lineuparr contents listing: host {_host(LINEUPARR_LISTING)} failed: {exc}")
    if not isinstance(listing, list):
        pytest.fail(f"Lineuparr contents listing: {_host(LINEUPARR_LISTING)} did not return a list")
    return listing


def test_iptv_feeds_download_and_have_keys(feeds: list[dict[str, Any]]) -> None:
    _check_keys(feeds, FEED_KEYS, "feeds")


def test_iptv_channels_download_and_have_keys(channels: list[dict[str, Any]]) -> None:
    _check_keys(channels, CHANNEL_KEYS, "channels")


def test_nyc_still_resolves(feeds: list[dict[str, Any]]) -> None:
    nyc = {
        _callsign(feed["name"])
        for feed in feeds
        if "ct/USNYC" in (feed.get("broadcast_area") or [])
    }
    missing = NYC_CALLSIGNS - nyc
    assert not missing, f"feeds with ct/USNYC no longer include {sorted(missing)}"


def test_corrections_channel_ids_exist(channels: list[dict[str, Any]]) -> None:
    corrections = json.loads(CORRECTIONS.read_text(encoding="utf-8"))
    referenced: list[tuple[str, str, str]] = []
    for station, rule in corrections.get("stations", {}).items():
        for channel_id in rule.get("dropFeeds", []):
            referenced.append((station, "dropFeeds", channel_id))
        for add in rule.get("addFeeds", []):
            referenced.append((station, "addFeeds.channel", add["channel"]))
        if rule.get("primaryChannel"):
            referenced.append((station, "primaryChannel", rule["primaryChannel"]))
    assert referenced, "corrections.json names no channel ids, so the check would prove nothing"

    known = {channel["id"] for channel in channels}
    missing = [f"{station} {field}: {cid}" for station, field, cid in referenced if cid not in known]
    assert not missing, f"corrections name channel ids missing from channels.json: {missing}"


def test_lineuparr_main_lists_nine_us_lineups(lineuparr_listing: list[dict[str, Any]]) -> None:
    us = [entry["name"] for entry in lineuparr_listing if US_LINEUP_RE.fullmatch(entry.get("name", ""))]
    assert len(us) >= MIN_US_LINEUPS, (
        f"Lineuparr main lists {len(us)} US_*_lineup.json files, expected at least {MIN_US_LINEUPS}"
    )


def test_lineuparr_main_us_lineups_parse(lineuparr_listing: list[dict[str, Any]]) -> None:
    entries = [e for e in lineuparr_listing if US_LINEUP_RE.fullmatch(e.get("name", ""))]
    assert entries, "no US_*_lineup.json files in the Lineuparr main listing"
    problems = []
    for entry in entries:
        url = entry["download_url"]
        try:
            data = json.loads(_get(url))
        except (OSError, ValueError) as exc:
            problems.append(f"{entry['name']}: {_host(url)} failed: {exc}")
            continue
        if not isinstance(data.get("categories"), dict):
            problems.append(f"{entry['name']}: no categories object")
    assert not problems, "; ".join(problems)
