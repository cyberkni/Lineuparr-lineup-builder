# /// script
# requires-python = ">=3.11"
# dependencies = ["zipcodes==1.3.0"]
# ///
"""LB-03 Stage 0 spike (throwaway, not run by CI): zip->DMA source and city-code->DMA resolution.

Run:  uv run docs/decisions/spike/spike.py
Downloads are cached in $SPIKE_CACHE (default ~/.cache/lineup-spike), outside the repo.

Chosen zip->DMA path: BritCrit/dma_county_zip (zip -> county FIPS -> Nielsen DMA code), pinned commit.
Cross-check: alex-patton/US-TVDMA-BY-COUNTY (county -> DMA name), pinned commit.

City resolution. The card prescribes Census place / county-subdivision gazetteers plus Wikidata P131.
In the spike sandbox www2.census.gov and wikidata.org are blocked, so the substitute is the `zipcodes`
PyPI package (USPS zip -> city / acceptable city / state / county), reachable via PyPI:
  city name + state -> zips -> DMA (majority vote).
"""
from __future__ import annotations

import csv
import io
import os
import re
import sys
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

import zipcodes

RAW = "https://raw.githubusercontent.com"
BRIT_URL = f"{RAW}/BritCrit/dma_county_zip/02f847923bd218c30a8c5488d561eca42ecf3614/dma_county_zip_data_set.csv"
PATTON_URL = f"{RAW}/alex-patton/US-TVDMA-BY-COUNTY/7f254b8c1843c62ec976a71c40d366d45f6f29cd/usa-tvdma-county.csv"
IPTV = f"{RAW}/iptv-org/database/master/data"
CACHE = Path(os.environ.get("SPIKE_CACHE", Path.home() / ".cache" / "lineup-spike"))

TEST_ZIPS = {"07036": 501, "80205": 751, "94040": 807}
TEST_DMAS = {
    501: ["USNYC", "USEWR", "USNBJ", "USUYK", "USLDJ"],
    807: ["USSFO", "USSJC"],
    751: [],
}


def fetch(url: str, name: str) -> str:
    CACHE.mkdir(parents=True, exist_ok=True)
    p = CACHE / name
    if not p.exists():
        with urllib.request.urlopen(url, timeout=120) as r:
            p.write_bytes(r.read())
    return p.read_text(encoding="utf-8")


def rows(text: str):
    return list(csv.DictReader(io.StringIO(text)))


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


def main() -> int:
    # --- zip -> DMA (candidate A, direct) -----------------------------------------------------
    brit = rows(fetch(BRIT_URL, "brit.csv"))
    zip_dma: dict[str, int] = {}
    dma_name: dict[int, str] = {}
    zip_county: dict[str, str] = {}
    for r in brit:  # source drops leading zeros (numeric CSV export): pad zip to 5, fips to 5
        z = r["zipcode"].zfill(5)
        zip_dma[z] = int(r["dma_code"])
        zip_county[z] = r["fips"].zfill(5)
        dma_name[int(r["dma_code"])] = r["dma_name"]
    print(f"[A] BritCrit rows={len(brit)} unique_zips={len(zip_dma)} dmas={len(dma_name)} "
          f"counties={len(set(zip_county.values()))} zip-with-dma0(non-DMA)={sum(1 for v in zip_dma.values() if v == 0)}")

    print("\n== Test zips ==")
    ok = True
    for z, want in TEST_ZIPS.items():
        got = zip_dma.get(z)
        ok &= got == want
        print(f"{z} -> {got} ({dma_name.get(got)}) expected {want} {'OK' if got == want else 'FAIL'}")

    # --- cross-check B: county name -> DMA name (patton) vs A -----------------------------------
    patton = rows(fetch(PATTON_URL, "patton.csv"))
    brit_county = {}
    for r in brit:
        brit_county[(r["st"], norm(r["county"]))] = int(r["dma_code"])
    by_name: dict[str, Counter] = defaultdict(Counter)
    joined = 0
    for r in patton:
        k = (r["STATE_AB"], norm(r["COUNTY"]))
        if k in brit_county:
            by_name[r["TVDMA"].rstrip("*")][brit_county[k]] += 1
            joined += 1
    agree = sum(c.most_common(1)[0][1] for c in by_name.values())
    print(f"\n== Cross-check B (patton county->DMA name vs A) ==\npatton rows={len(patton)} "
          f"joined-to-A-by-name={joined} dma-names={len(by_name)} "
          f"counties-agreeing-with-name's-modal-A-code={agree}/{joined} ({100*agree/joined:.1f}%)")

    # --- city resolution ------------------------------------------------------------------------
    cities = [r for r in rows(fetch(f"{IPTV}/cities.csv", "cities.csv")) if r["country"] == "US"]
    feeds = rows(fetch(f"{IPTV}/feeds.csv", "feeds.csv"))
    ct_codes: set[str] = set()
    for f in feeds:
        for a in f["broadcast_area"].split(";"):
            if a.startswith("ct/US"):
                ct_codes.add(a[3:])
    by_code = {c["code"]: c for c in cities}
    print(f"\n== iptv-org == US cities={len(cities)} US city codes with ct/ feeds={len(ct_codes)} "
          f"(not in cities.csv: {len(ct_codes - set(by_code))})")

    # index: (state, normalized city) -> zips, from USPS primary + acceptable city names
    idx: dict[tuple[str, str], set[str]] = defaultdict(set)
    for z in zipcodes.list_all():
        for name in [z["city"], *z.get("acceptable_cities", [])]:
            idx[(z["state"], norm(name))].add(z["zip_code"])

    city_dma: dict[str, tuple[int | None, str]] = {}
    for code in sorted(ct_codes):
        c = by_code.get(code)
        if not c:
            city_dma[code] = (None, "not in cities.csv")
            continue
        st = c["subdivision"].split("-")[-1]
        zips = idx.get((st, norm(c["name"])), set())
        votes = Counter(zip_dma[z] for z in sorted(zips) if z in zip_dma)
        if not votes:
            city_dma[code] = (None, f"no zip match for {c['name']}, {st}")
        else:
            # Tie rule: DMA 0 (non-DMA) never wins over a real DMA; most votes wins; on a tie the lowest DMA code wins and the city is marked "tie".
            top = max(n for d, n in votes.items() if d or len(votes) == 1)
            dma = min(d for d, n in votes.items() if n == top and (d or len(votes) == 1))
            tie = sum(1 for d, n in votes.items() if n == top and (d or len(votes) == 1)) > 1
            shown = dict(sorted(votes.items()))
            note = "" if len(votes) == 1 else f"split {shown}" + (" tie" if tie else "")
            city_dma[code] = (dma, note)

    print("\n== City sets for test DMAs ==")
    for dma, must in TEST_DMAS.items():
        got = sorted(k for k, (d, _) in city_dma.items() if d == dma)
        miss = [m for m in must if m not in got]
        ok &= not miss
        print(f"DMA {dma} ({dma_name.get(dma)}): {len(got)} city codes; missing required: {miss or 'none'}")
        print("  " + " ".join(got))

    unresolved = sorted(k for k, (d, _) in city_dma.items() if d is None)
    total = len(city_dma)
    pct = 100 * len(unresolved) / total
    split = {k: n for k, (d, n) in city_dma.items() if d is not None and n}
    print(f"\n== Unresolved == {len(unresolved)} / {total} = {pct:.2f}%  (threshold 5%: "
          f"{'NO-GO' if pct >= 5 else 'GO'})")
    print(f"cities whose zips span >1 DMA (majority vote used): {len(split)}")
    for k, n in split.items():
        print(f"  split {k} {by_code[k]['name']}, {by_code[k]['subdivision']}: {n}")
    print("unresolved codes (code name, ST):")
    for k in unresolved:
        c = by_code.get(k, {})
        print(f"  {k} {c.get('name', '?')}, {c.get('subdivision', '?')}  [{city_dma[k][1]}]")
    print(f"\nacceptance checks (zips + NYC/Bay sets): {'PASS' if ok else 'FAIL'}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
