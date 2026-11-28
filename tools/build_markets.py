# /// script
# requires-python = ">=3.12"
# dependencies = ["zipcodes==1.3.0"]
# ///
"""Build the market tables the app ships with (LB-10).

Run:
    uv run tools/build_markets.py --out public/data --cache-dir tools/.cache \
        --corrections public/data/corrections.json

Outputs (public/data): zip-dma.json, dmas.json, build-meta.json. Deterministic: sorted keys, compact
separators, no timestamps, every "pick one of several" step sorts its inputs and states its tie rule.

Method: docs/decisions/0001-zip-dma-source.md. zip -> DMA from the pinned BritCrit CSV; city -> DMA by
city name + state -> zips (`zipcodes` package) -> majority DMA, with a Wikidata P131 -> county FIPS
fallback and `cityDma` corrections on top.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import sys
import urllib.error
import urllib.request
from collections import Counter
from pathlib import Path
from typing import Callable, Iterable

RAW = "https://raw.githubusercontent.com"
BRIT_REPO = "https://github.com/BritCrit/dma_county_zip"
BRIT_SHA = "02f847923bd218c30a8c5488d561eca42ecf3614"
BRIT_URL = f"{RAW}/BritCrit/dma_county_zip/{BRIT_SHA}/dma_county_zip_data_set.csv"
BRIT_SHA256 = "c931c30cef1b5d2997e1a181dfaa91ecd71516e85813889ad2988424528cf8fe"
IPTV_SHA = "53ecc4b8ebd5e19a7d5a51585ef212071d8d676d"
IPTV_URL = f"{RAW}/iptv-org/database/{IPTV_SHA}/data/{{name}}.csv"
WIKIDATA_ENTITY_URL = "https://www.wikidata.org/wiki/Special:EntityData/{qid}.json"
MAX_UNRESOLVED_PCT = 5.0

BRIT_LICENCE = (
    f"No licence file in {BRIT_REPO} (all rights reserved by default); content is a compilation of "
    f"Nielsen DMA assignments. Used as-is with the owner's acceptance (decision 0001); only derived "
    f"zip->DMA integers are published. Attribution: {BRIT_REPO} at commit {BRIT_SHA}."
)

Fetch = Callable[[str], bytes]


# --- download + cache ------------------------------------------------------------------------------


def http_get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "lineup-builder-build-markets"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def cached_fetch(url: str, cache_dir: Path, getter: Fetch = http_get) -> bytes:
    """Return the bytes of `url`, using `cache_dir/<sha1(url)>.bin` so a warm cache makes no network call."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    p = cache_dir / (hashlib.sha1(url.encode()).hexdigest() + ".bin")
    if p.exists():
        return p.read_bytes()
    data = getter(url)
    p.write_bytes(data)
    return data


# --- zip -> DMA ---------------------------------------------------------------------------------


def pad5(value: object) -> str:
    """Zero-pad a zip or FIPS code to 5 characters. Accepts "7036", 7036 and 7036.0 (numeric export)."""
    s = str(value).strip()
    if re.fullmatch(r"\d+\.0+", s):
        s = s.split(".")[0]
    return s.zfill(5)


def parse_zip_dma(rows: Iterable[dict]) -> dict:
    """Parse BritCrit rows (columns fips,county,st,dma_code,dma_name,zipcode).

    Returns {"zip_dma": {zip: dma incl. 0}, "zip_fips": {zip: fips}, "fips_dma": {fips: dma},
    "dma_name": {dma: UPPER NAME}, "dma_states": {dma: {"US-XX"}}}.
    """
    zip_dma: dict[str, int] = {}
    zip_fips: dict[str, str] = {}
    fips_dma: dict[str, int] = {}
    dma_name: dict[int, str] = {}
    dma_states: dict[int, set[str]] = {}
    for r in rows:
        z = pad5(r["zipcode"])
        fips = pad5(r["fips"])
        dma = int(float(str(r["dma_code"]).strip()))
        zip_dma[z] = dma
        zip_fips[z] = fips
        fips_dma[fips] = dma
        dma_name[dma] = r["dma_name"].strip()
        dma_states.setdefault(dma, set()).add("US-" + r["st"].strip())
    return {
        "zip_dma": zip_dma,
        "zip_fips": zip_fips,
        "fips_dma": fips_dma,
        "dma_name": dma_name,
        "dma_states": dma_states,
    }


def read_csv(text: str) -> list[dict]:
    return list(csv.DictReader(io.StringIO(text)))


# --- city -> DMA ---------------------------------------------------------------------------------


def norm(s: str) -> str:
    s = s.lower()
    s = re.sub(r"\(.*?\)", " ", s)
    s = re.sub(r"\b(city|town|village|township|borough|twp|cdp|municipality|city and borough)\b( of)?", " ", s)
    s = re.sub(r"\bof\b", " ", s)
    s = re.sub(r"\bsaint\b", "st", s)
    s = re.sub(r"\bmount\b", "mt", s)
    s = re.sub(r"\bfort\b", "ft", s)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return s.strip()


def build_city_index(zip_records: Iterable[dict]) -> dict[tuple[str, str], list[str]]:
    """(state, normalised city) -> sorted zips, from primary and acceptable city names."""
    tmp: dict[tuple[str, str], set[str]] = {}
    for z in zip_records:
        for name in [z["city"], *(z.get("acceptable_cities") or [])]:
            tmp.setdefault((z["state"], norm(name)), set()).add(z["zip_code"])
    return {k: sorted(v) for k, v in tmp.items()}


def vote(zips: Iterable[str], zip_dma: dict[str, int]) -> dict | None:
    """DMA vote over `zips`. DMA 0 (non-DMA) never beats a real DMA and only counts when it is the only
    vote (then the result is None: not a market). Most votes wins; ties go to the lowest DMA code.
    Returns {"votes", "chosen", "tie"} or None when nothing usable."""
    votes = Counter(zip_dma[z] for z in sorted(set(zips)) if z in zip_dma)
    real = {d: n for d, n in votes.items() if d != 0}
    if not real:
        return None
    top = max(real.values())
    leaders = sorted(d for d, n in real.items() if n == top)
    return {"votes": dict(sorted(votes.items())), "chosen": leaders[0], "tie": len(leaders) > 1}


def wikidata_county_fips(qid: str, cache_dir: Path, getter: Fetch = http_get, max_hops: int = 4) -> str | None:
    """Walk P131 (located in) from `qid` until an entity with P882 (FIPS code) is found. None if not found or
    Wikidata is unreachable (logged, never raises)."""

    def entity(q: str) -> dict | None:
        url = WIKIDATA_ENTITY_URL.format(qid=q)
        try:
            data = json.loads(cached_fetch(url, cache_dir, getter))
        except (urllib.error.URLError, OSError, ValueError) as e:
            print(f"wikidata: cannot fetch {q}: {e}", file=sys.stderr)
            return None
        return data.get("entities", {}).get(q)

    def claim_values(ent: dict, prop: str) -> list:
        out = []
        for c in ent.get("claims", {}).get(prop, []):
            v = c.get("mainsnak", {}).get("datavalue", {}).get("value")
            if v is not None:
                out.append(v)
        return out

    frontier = [qid]
    seen: set[str] = set()
    for _ in range(max_hops):
        nxt: list[str] = []
        for q in frontier:
            if q in seen:
                continue
            seen.add(q)
            ent = entity(q)
            if not ent:
                continue
            fips = [v for v in claim_values(ent, "P882") if isinstance(v, str)]
            if fips:
                return pad5(sorted(fips)[0])
            nxt.extend(sorted(v["id"] for v in claim_values(ent, "P131") if isinstance(v, dict) and "id" in v))
        frontier = nxt
        if not frontier:
            break
    return None


def resolve_city(
    city: dict | None,
    code: str,
    *,
    zip_dma: dict[str, int],
    fips_dma: dict[str, int],
    city_index: dict[tuple[str, str], list[str]],
    corrections: dict[str, int],
    wikidata: Callable[[str], str | None],
) -> dict:
    """Resolve one city code. Returns {"dma": int|None, "by": "cityDma"|"zip"|"wikidata"|None, "votes", "tie"}."""
    if code in corrections:
        return {"dma": int(corrections[code]), "by": "cityDma", "votes": None, "tie": False}
    if city is None:
        return {"dma": None, "by": None, "votes": None, "tie": False}
    state = city["subdivision"].split("-")[-1]
    zips = city_index.get((state, norm(city["name"])), [])
    saw_votes = any(z in zip_dma for z in zips)
    v = vote(zips, zip_dma)
    if v:
        return {"dma": v["chosen"], "by": "zip", "votes": v["votes"], "tie": v["tie"]}
    if not saw_votes and city.get("wikidata_id"):
        fips = wikidata(city["wikidata_id"])
        dma = fips_dma.get(fips) if fips else None
        if dma:  # DMA 0 is not a market
            return {"dma": dma, "by": "wikidata", "votes": None, "tie": False}
    return {"dma": None, "by": None, "votes": None, "tie": False}


def us_city_codes_with_feeds(feed_rows: Iterable[dict]) -> list[str]:
    codes: set[str] = set()
    for f in feed_rows:
        for a in f["broadcast_area"].split(";"):
            if a.startswith("ct/US"):
                codes.add(a[3:])
    return sorted(codes)


# --- outputs ---------------------------------------------------------------------------------------


def build_dmas(parsed: dict, city_dma: dict[str, int | None]) -> dict:
    cities: dict[int, list[str]] = {}
    for code in sorted(city_dma):
        d = city_dma[code]
        if d:
            cities.setdefault(d, []).append(code)
    out = {}
    for dma in sorted(parsed["dma_name"]):
        if dma == 0:
            continue
        out[str(dma)] = {
            "name": parsed["dma_name"][dma].title(),
            "cities": cities.get(dma, []),
            "states": sorted(parsed["dma_states"][dma]),
        }
    return out


def dump(obj: object) -> str:
    return json.dumps(obj, indent=None, separators=(",", ":"), sort_keys=True, ensure_ascii=False) + "\n"


def write_outputs(out_dir: Path, zip_dma: dict, dmas: dict, meta: dict) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "zip-dma.json").write_text(dump(zip_dma), encoding="utf-8", newline="\n")
    (out_dir / "dmas.json").write_text(dump(dmas), encoding="utf-8", newline="\n")
    (out_dir / "build-meta.json").write_text(dump(meta), encoding="utf-8", newline="\n")


def build(
    *,
    brit_text: str,
    cities_text: str,
    feeds_text: str,
    zip_records: Iterable[dict],
    corrections: dict[str, int],
    wikidata: Callable[[str], str | None],
    sources: list[dict],
) -> tuple[dict, dict, dict]:
    """Pure build: returns (zip_dma_json, dmas_json, build_meta_json)."""
    parsed = parse_zip_dma(read_csv(brit_text))
    zip_dma_json = {z: d for z, d in sorted(parsed["zip_dma"].items()) if d != 0}
    cities = {c["code"]: c for c in read_csv(cities_text) if c["country"] == "US"}
    codes = us_city_codes_with_feeds(read_csv(feeds_text))
    index = build_city_index(zip_records)

    results = {
        code: resolve_city(
            cities.get(code),
            code,
            zip_dma=parsed["zip_dma"],
            fips_dma=parsed["fips_dma"],
            city_index=index,
            corrections=corrections,
            wikidata=wikidata,
        )
        for code in codes
    }
    city_dma = {c: r["dma"] for c, r in results.items()}
    unresolved = sorted(c for c, r in results.items() if r["dma"] is None)
    split = [
        {"code": c, "votes": {str(d): n for d, n in r["votes"].items()}, "chosen": r["dma"], "tie": r["tie"]}
        for c, r in sorted(results.items())
        if r["votes"] and len(r["votes"]) > 1
    ]
    resolved_by = Counter(r["by"] for r in results.values() if r["by"])
    meta = {
        "sources": sources,
        "citiesWithFeeds": len(codes),
        "unresolvedCities": len(unresolved),
        "unresolved": unresolved,
        "split": split,
        "resolvedBy": {k: resolved_by.get(k, 0) for k in ("cityDma", "zip", "wikidata")},
    }
    return zip_dma_json, build_dmas(parsed, city_dma), meta


def load_corrections(path: Path | None) -> dict[str, int]:
    if path and path.exists():
        return {k: int(v) for k, v in json.loads(path.read_text(encoding="utf-8")).get("cityDma", {}).items()}
    return {}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--cache-dir", type=Path, default=Path("tools/.cache"))
    ap.add_argument("--corrections", type=Path, default=None)
    args = ap.parse_args(argv)

    import zipcodes  # imported late so the pure functions are importable without it

    brit = cached_fetch(BRIT_URL, args.cache_dir)
    got = hashlib.sha256(brit).hexdigest()
    if got != BRIT_SHA256:
        raise SystemExit(f"sha256 mismatch for {BRIT_URL}: got {got}, expected {BRIT_SHA256}")
    cities = cached_fetch(IPTV_URL.format(name="cities"), args.cache_dir)
    feeds = cached_fetch(IPTV_URL.format(name="feeds"), args.cache_dir)

    sources = [
        {
            "name": "BritCrit/dma_county_zip",
            "url": BRIT_URL,
            "sha": BRIT_SHA,
            "sha256": got,
            "vintage": "repo last pushed 2021-12-27",
            "licence": BRIT_LICENCE,
        },
        {
            "name": "iptv-org/database cities.csv",
            "url": IPTV_URL.format(name="cities"),
            "sha": IPTV_SHA,
            "sha256": hashlib.sha256(cities).hexdigest(),
            "vintage": f"database commit {IPTV_SHA[:7]}",
            "licence": "Unlicense (public domain)",
        },
        {
            "name": "iptv-org/database feeds.csv",
            "url": IPTV_URL.format(name="feeds"),
            "sha": IPTV_SHA,
            "sha256": hashlib.sha256(feeds).hexdigest(),
            "vintage": f"database commit {IPTV_SHA[:7]}",
            "licence": "Unlicense (public domain)",
        },
        {
            "name": "zipcodes (PyPI)",
            "url": "https://pypi.org/project/zipcodes/1.3.0/",
            "sha": "zipcodes==1.3.0",
            "sha256": "",
            "vintage": "1.3.0",
            "licence": "MIT",
        },
    ]
    zip_dma, dmas, meta = build(
        brit_text=brit.decode("utf-8"),
        cities_text=cities.decode("utf-8"),
        feeds_text=feeds.decode("utf-8"),
        zip_records=zipcodes.list_all(),
        corrections=load_corrections(args.corrections),
        wikidata=lambda q: wikidata_county_fips(q, args.cache_dir),
        sources=sources,
    )
    pct = 100 * meta["unresolvedCities"] / max(1, meta["citiesWithFeeds"])
    print(f"unresolved {meta['unresolvedCities']} / {meta['citiesWithFeeds']} = {pct:.2f}%", file=sys.stderr)
    if pct >= MAX_UNRESOLVED_PCT:
        raise SystemExit(f"FAIL: {pct:.2f}% of cities with feeds are unresolved (limit {MAX_UNRESOLVED_PCT}%)")
    write_outputs(args.out, zip_dma, dmas, meta)
    return 0


if __name__ == "__main__":
    sys.exit(main())
