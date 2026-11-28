# /// script
# requires-python = ">=3.12"
# dependencies = []
# ///
"""Regenerate the offline test fixtures under tests/fixtures/.

Run with: uv run tools/refresh_fixtures.py

Sources, and which one was actually used, are recorded in tests/fixtures/SOURCE.json:
- Lineuparr base lineups: raw.githubusercontent.com at a pinned commit, saved byte-for-byte.
- Lineuparr file listing: GitHub contents API. If api.github.com is unreachable, the same listing is
  rebuilt from a git clone of the plugin repo at the pinned commit (git ls-tree -l).
- iptv-org channels/feeds: iptv-org.github.io JSON API. If that host is unreachable, the database
  CSVs on raw.githubusercontent.com are converted to the API shape.
"""

from __future__ import annotations

import csv
import io
import json
import subprocess
import sys
import tempfile
import urllib.request
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "tests" / "fixtures"

LINEUPARR_REPO = "PiratesIRC/Dispatcharr-Lineuparr-Plugin"
LINEUPARR_SHA = "e747053211255019612e31b5393bac243de27b60"
LINEUPARR_DIR = "Lineuparr"
LINEUPARR_LINEUPS = [
    "US_Verizon-FIOS_lineup.json",
    "US_Verizon-FIOS-All-11743_lineup.json",
]

IPTV_API = "https://iptv-org.github.io/api/{name}.json"
IPTV_CSV = "https://raw.githubusercontent.com/iptv-org/database/master/data/{name}.csv"

# iptv-org city codes per DMA. A feed is kept if its broadcast_area is ct/<code> for any of these.
DMA_CITY_CODES: dict[int, list[str]] = {
    501: ["USNYC", "USEWR", "USNBJ", "USUYK", "USLDJ", "USJEC", "USPAT", "USUXO"],
    751: ["USDEN", "USLNG", "USWBU", "USCSK", "USBJC", "USAUC", "USQTS", "USLUE", "USFNL",
          "USGXY", "USLOV", "USSTK"],
    807: ["USSFO", "USSJC", "USPAO", "USSRU"],
}
# Added to a DMA only when the code exists in iptv-org cities.csv.
OPTIONAL_CITY_CODES: dict[str, int] = {"USOAK": 807}

# Channels kept regardless of feeds, so network-based rules and corrections have their targets.
NETWORK_CHANNELS = [
    "CBS.us", "ABC.us", "NBC.us", "Fox.us", "PBS.us", "CW.us",
    "MyNetworkTV.us", "Telemundo.us", "Univision.us", "UniMas.us",
]

SPLIT_LIST_FIELDS = {"alt_names", "broadcast_area", "timezones", "languages", "owners", "categories"}
BOOL_FIELDS = {"is_main", "is_nsfw"}

# Hand-authored market tables. Keys are strings so leading zeros survive.
ZIP_DMA: dict[str, int] = {
    "07302": 501, "07036": 501, "10001": 501, "11743": 501,
    "80205": 751, "80301": 751,
    "94040": 807, "94105": 807, "95112": 807,
}
DMA_NAMES: dict[int, dict] = {
    501: {"name": "New York", "states": ["US-NY", "US-NJ", "US-CT", "US-PA"]},
    751: {"name": "Denver", "states": ["US-CO", "US-NE", "US-WY"]},
    807: {"name": "San Francisco-Oakland-San Jose", "states": ["US-CA"]},
}


def fetch_bytes(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "lineup-builder-fixtures"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def fetch_text(url: str) -> str:
    return fetch_bytes(url).decode("utf-8")


def write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(value, indent=2, sort_keys=True, ensure_ascii=False) + "\n"
    path.write_text(text, encoding="utf-8")


def run_git(args: list[str]) -> str:
    result = subprocess.run(["git", *args], check=True, capture_output=True, text=True)
    return result.stdout


# --- Lineuparr file listing -------------------------------------------------------------------

def listing_via_api() -> list[dict]:
    url = f"https://api.github.com/repos/{LINEUPARR_REPO}/contents/{LINEUPARR_DIR}?ref={LINEUPARR_SHA}"
    entries = json.loads(fetch_text(url))
    return [
        {
            "name": e["name"],
            "path": e["path"],
            "sha": e["sha"],
            "size": e["size"],
            "download_url": e["download_url"],
            "type": e["type"],
        }
        for e in entries
    ]


def listing_via_git() -> list[dict]:
    """Rebuild the contents listing from a blobless clone; same fields the contents API returns."""
    with tempfile.TemporaryDirectory(prefix="lineuparr-clone-") as tmp:
        repo = Path(tmp) / "repo"
        run_git(["clone", "--quiet", "--filter=blob:none", "--no-checkout",
                 f"https://github.com/{LINEUPARR_REPO}", str(repo)])
        tree = run_git(["-C", str(repo), "ls-tree", "-l", LINEUPARR_SHA, f"{LINEUPARR_DIR}/"])
    entries = []
    for line in tree.splitlines():
        meta, path = line.split("\t", 1)
        _mode, kind, sha, size = meta.split()
        if kind != "blob":
            continue
        entries.append({
            "name": path.rsplit("/", 1)[-1],
            "path": path,
            "sha": sha,
            "size": int(size),
            "download_url": f"https://raw.githubusercontent.com/{LINEUPARR_REPO}/{LINEUPARR_SHA}/{path}",
            "type": "file",
        })
    return entries


def load_lineuparr_listing() -> tuple[list[dict], str]:
    try:
        entries, source = listing_via_api(), "api"
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f"contents API unavailable ({exc}); rebuilding listing from git", file=sys.stderr)
        entries, source = listing_via_git(), "git-ls-tree"
    lineups = [e for e in entries if e["name"].endswith("_lineup.json")]
    lineups.sort(key=lambda e: e["name"])
    return lineups, source


# --- iptv-org channels and feeds --------------------------------------------------------------

def convert_csv_row(row: dict[str, str]) -> dict:
    out: dict[str, object] = {}
    for key, raw in row.items():
        if key in SPLIT_LIST_FIELDS:
            out[key] = [v for v in raw.split(";") if v] if raw else []
        elif key in BOOL_FIELDS:
            out[key] = raw == "TRUE"
        else:
            out[key] = raw if raw != "" else None
    return out


def read_csv(name: str) -> list[dict]:
    text = fetch_text(IPTV_CSV.format(name=name))
    return [convert_csv_row(row) for row in csv.DictReader(io.StringIO(text))]


def load_iptv() -> tuple[str, list[dict], list[dict]]:
    try:
        channels = json.loads(fetch_text(IPTV_API.format(name="channels")))
        feeds = json.loads(fetch_text(IPTV_API.format(name="feeds")))
        return "api", channels, feeds
    except (OSError, ValueError) as exc:
        print(f"iptv-org API unavailable ({exc}); converting database CSVs", file=sys.stderr)
    return "csv", read_csv("channels"), read_csv("feeds")


def known_city_codes() -> set[str]:
    text = fetch_text(IPTV_CSV.format(name="cities"))
    return {row["code"] for row in csv.DictReader(io.StringIO(text))}


def resolve_city_lists(known: set[str]) -> dict[int, list[str]]:
    lists = {dma: list(codes) for dma, codes in DMA_CITY_CODES.items()}
    for code, dma in OPTIONAL_CITY_CODES.items():
        if code in known:
            lists[dma].append(code)
    return lists


def in_markets(feed: dict, codes: set[str]) -> bool:
    return any(area.startswith("ct/") and area[3:] in codes for area in feed["broadcast_area"])


# --- main -------------------------------------------------------------------------------------

def main() -> int:
    lineups, listing_source = load_lineuparr_listing()
    lineup_names = {e["name"] for e in lineups}
    assert set(LINEUPARR_LINEUPS) <= lineup_names, "pinned lineup missing from listing"
    us_lineups = [e for e in lineups if e["name"].startswith("US_")]
    # The card says 10; at the pinned commit the plugin has 9 US_ lineups (29 lineups in total,
    # matching the spec's "29 bundled files"). The pin stays; this count is what the tree contains.
    assert len(us_lineups) == 9, f"expected 9 US_ lineups at the pinned commit, found {len(us_lineups)}"

    for name in LINEUPARR_LINEUPS:
        raw_url = f"https://raw.githubusercontent.com/{LINEUPARR_REPO}/{LINEUPARR_SHA}/{LINEUPARR_DIR}/{name}"
        (FIXTURES / "lineuparr" / name).parent.mkdir(parents=True, exist_ok=True)
        (FIXTURES / "lineuparr" / name).write_bytes(fetch_bytes(raw_url))

    write_json(
        FIXTURES / "lineuparr" / "contents.json",
        [{k: e[k] for k in ("name", "path", "sha", "size", "download_url", "type")} for e in lineups],
    )

    known = known_city_codes()
    city_lists = resolve_city_lists(known)
    all_codes = {code for codes in city_lists.values() for code in codes}

    iptv_source, channels, feeds = load_iptv()
    kept_feeds = sorted(
        (f for f in feeds if in_markets(f, all_codes)),
        key=lambda f: (f["channel"], f["id"]),
    )
    channel_ids = {c["id"] for c in channels}
    # Network channels the card lists but iptv-org no longer has are recorded, not invented.
    networks_absent = sorted(set(NETWORK_CHANNELS) - channel_ids)
    if networks_absent:
        print(f"warning: network channels absent from iptv-org: {networks_absent}", file=sys.stderr)
    wanted_channels = {f["channel"] for f in kept_feeds} | (set(NETWORK_CHANNELS) & channel_ids)
    kept_channels = sorted((c for c in channels if c["id"] in wanted_channels), key=lambda c: c["id"])

    # Sanity assertions from the card.
    feed_names = {f["name"] for f in kept_feeds}
    for required in ("WCBS-TV", "WNYW", "WNET", "WNJU"):
        assert required in feed_names, f"feeds subset is missing {required}"
    # The card and spec say no WXTV* feed exists. The data has WXTV-DT feeds under ct/USPAT
    # (Paterson, NJ, DMA 501), which the market filter keeps. Fixtures stay faithful to the source;
    # assert the observed state instead: they exist only under that city code, none under NYC codes.
    wxtv = [f for f in kept_feeds if f["name"].startswith("WXTV")]
    assert wxtv and all(f["broadcast_area"] == ["ct/USPAT"] for f in wxtv), (
        f"unexpected WXTV feeds: {[(f['channel'], f['broadcast_area']) for f in wxtv]}"
    )
    kept_ids = {c["id"] for c in kept_channels}
    missing = wanted_channels - kept_ids
    assert not missing, f"channels referenced but absent from source: {sorted(missing)}"

    write_json(FIXTURES / "iptv" / "channels.json", kept_channels)
    write_json(FIXTURES / "iptv" / "feeds.json", kept_feeds)

    write_json(FIXTURES / "markets" / "zip-dma.json", ZIP_DMA)
    write_json(
        FIXTURES / "markets" / "dmas.json",
        {
            str(dma): {"name": info["name"], "cities": city_lists[dma], "states": info["states"]}
            for dma, info in DMA_NAMES.items()
        },
    )

    write_json(
        FIXTURES / "SOURCE.json",
        {
            "cityLists": {str(dma): codes for dma, codes in city_lists.items()},
            "iptvFetchedAt": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "iptvSource": iptv_source,
            "lineuparrListingSource": listing_source,
            "lineuparrSha": LINEUPARR_SHA,
            "networkChannelsAbsent": networks_absent,
        },
    )

    total = sum(p.stat().st_size for p in FIXTURES.rglob("*") if p.is_file())
    assert total < 3_000_000, f"fixtures total {total} bytes, must be under 3 MB"

    print(f"iptv source: {iptv_source}; lineuparr listing: {listing_source}")
    print(f"feeds kept: {len(kept_feeds)}; channels kept: {len(kept_channels)}")
    print(f"US_ lineups listed: {len(us_lineups)}; fixtures total: {total} bytes")
    print("sanity assertions: ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
