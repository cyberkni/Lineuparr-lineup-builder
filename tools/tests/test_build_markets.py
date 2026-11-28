"""Offline tests for tools/build_markets.py. Inputs: tools/tests/data/ and the committed public/data/."""
from __future__ import annotations

import gzip
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

import build_markets as bm

TOOLS = Path(__file__).resolve().parent.parent
DATA = Path(__file__).resolve().parent / "data"
COMMITTED = TOOLS.parent / "public" / "data"


def text(name: str) -> str:
    return (DATA / name).read_text(encoding="utf-8")


def fake_wikidata(qid: str):
    return {"Q9": "01005"}.get(qid)  # Barbour County AL -> DMA 698 in the mini dataset


def mini_build(corrections=None, wikidata=fake_wikidata):
    return bm.build(
        brit_text=text("brit.csv"),
        cities_text=text("cities.csv"),
        feeds_text=text("feeds.csv"),
        zip_records=json.loads(text("zipcodes.json")),
        corrections=corrections if corrections is not None else {},
        wikidata=wikidata,
        sources=[{"name": "test"}],
    )


# --- zip parsing ---------------------------------------------------------------------------------


def test_zip_keeps_leading_zeros():
    zip_dma, _, _ = mini_build()
    assert zip_dma["07036"] == 501
    assert "7036" not in zip_dma
    assert all(len(k) == 5 for k in zip_dma)


@pytest.mark.parametrize("raw", ["7036", 7036, 7036.0, "7036.0", "07036"])
def test_pad5_numeric_sources(raw):
    assert bm.pad5(raw) == "07036"


def test_fips_zero_padded():
    parsed = bm.parse_zip_dma(bm.read_csv(text("brit.csv")))
    assert parsed["zip_fips"]["36005"] == "01005"
    assert "01005" in parsed["fips_dma"] and "1005" not in parsed["fips_dma"]


def test_dma_zero_excluded():
    zip_dma, dmas, _ = mini_build()
    assert "99501" not in zip_dma and "99502" not in zip_dma
    assert zip_dma["99503"] == 743
    assert "0" not in dmas


def test_dma_names_titlecased_and_states():
    _, dmas, _ = mini_build()
    assert dmas["807"]["name"] == "San Francisco-Oakland-San Jose"
    assert dmas["501"]["name"] == "New York"
    assert dmas["501"]["states"] == ["US-NJ", "US-NY"]


# --- city -> DMA ---------------------------------------------------------------------------------


def split_by_code(meta):
    return {s["code"]: s for s in meta["split"]}


def test_clear_majority_and_nj_township_via_zips():
    _, dmas, meta = mini_build()
    assert "USUYK" in dmas["501"]["cities"]  # Secaucus resolved through the zip route
    assert "USNYC" in dmas["501"]["cities"]
    assert "USDEN" in dmas["751"]["cities"] and "USSFO" in dmas["807"]["cities"]
    assert meta["resolvedBy"]["zip"] >= 5


def test_vote_clear_majority():
    zd = {"1": 10, "2": 10, "3": 20}
    v = bm.vote(["3", "2", "1"], zd)
    assert v == {"votes": {10: 2, 20: 1}, "chosen": 10, "tie": False}


def test_tie_lowest_code_and_marked():
    _, dmas, meta = mini_build()
    s = split_by_code(meta)
    for code in ("USSPL", "USTIE"):
        assert s[code]["votes"] == {"630": 1, "698": 1}
        assert s[code]["chosen"] == 630 and s[code]["tie"] is True
        assert code in dmas["630"]["cities"]


def test_dma0_loses_to_real_dma():
    _, dmas, meta = mini_build()
    s = split_by_code(meta)["USMIX"]
    assert s["votes"] == {"0": 1, "743": 1}
    assert s["chosen"] == 743 and s["tie"] is False
    assert "USMIX" in dmas["743"]["cities"]


def test_dma0_only_is_unresolved():
    _, dmas, meta = mini_build()
    assert "USADK" in meta["unresolved"]
    assert all("USADK" not in d["cities"] for d in dmas.values())


def test_wikidata_fallback_resolves_city_without_zips():
    _, dmas, meta = mini_build()
    assert "USNOZ" in dmas["698"]["cities"]
    assert meta["resolvedBy"]["wikidata"] == 1


def test_wikidata_unreachable_leaves_unresolved():
    _, dmas, meta = mini_build(wikidata=lambda q: None)
    assert "USNOZ" in meta["unresolved"]
    assert meta["resolvedBy"]["wikidata"] == 0


def test_city_without_wikidata_id_and_non_us_ignored():
    _, _, meta = mini_build()
    assert "USNOW" in meta["unresolved"]
    assert meta["citiesWithFeeds"] == 11  # CATOR and c/US are not US ct/ codes


def test_corrections_override_wins():
    _, dmas, meta = mini_build(corrections={"USOVR": 698, "USUYK": 807})
    assert "USOVR" in dmas["698"]["cities"]
    assert "USUYK" in dmas["807"]["cities"] and "USUYK" not in dmas["501"]["cities"]
    assert meta["resolvedBy"]["cityDma"] == 2
    # without it, USOVR (Prattville) votes 630
    _, dmas2, _ = mini_build()
    assert "USOVR" in dmas2["630"]["cities"]


def test_load_corrections_file():
    assert bm.load_corrections(DATA / "corrections.json") == {"USOVR": 698}
    assert bm.load_corrections(DATA / "missing.json") == {}
    assert bm.load_corrections(None) == {}


def test_outputs_are_sorted_lists():
    _, dmas, meta = mini_build()
    for d in dmas.values():
        assert d["cities"] == sorted(d["cities"]) and d["states"] == sorted(d["states"])
    assert meta["unresolved"] == sorted(meta["unresolved"])
    assert [s["code"] for s in meta["split"]] == sorted(s["code"] for s in meta["split"])


# --- wikidata + cache --------------------------------------------------------------------------------


def entity(qid, p131=(), p882=None):
    claims = {}
    if p131:
        claims["P131"] = [{"mainsnak": {"datavalue": {"value": {"id": i}}}} for i in p131]
    if p882:
        claims["P882"] = [{"mainsnak": {"datavalue": {"value": p882}}}]
    return json.dumps({"entities": {qid: {"claims": claims}}}).encode()


def test_wikidata_county_fips_walks_p131_and_caches(tmp_path):
    pages = {"Q1": entity("Q1", p131=["Q2"]), "Q2": entity("Q2", p882="1005")}
    calls = []

    def getter(url):
        calls.append(url)
        return pages[url.rsplit("/", 1)[1].split(".")[0]]

    assert bm.wikidata_county_fips("Q1", tmp_path, getter) == "01005"
    assert len(calls) == 2

    def boom(url):
        raise AssertionError("network used with warm cache")

    assert bm.wikidata_county_fips("Q1", tmp_path, boom) == "01005"


def test_wikidata_unreachable_returns_none(tmp_path):
    def getter(url):
        raise OSError("blocked")

    assert bm.wikidata_county_fips("Q1", tmp_path, getter) is None


def test_cached_fetch_warm_cache_no_network(tmp_path):
    assert bm.cached_fetch("http://x/a", tmp_path, lambda u: b"hi") == b"hi"

    def boom(u):
        raise AssertionError("network")

    assert bm.cached_fetch("http://x/a", tmp_path, boom) == b"hi"


# --- determinism ---------------------------------------------------------------------------------


def test_write_outputs_byte_identical(tmp_path):
    a, b = tmp_path / "a", tmp_path / "b"
    bm.write_outputs(a, *mini_build())
    bm.write_outputs(b, *mini_build())
    for name in ("zip-dma.json", "dmas.json", "build-meta.json"):
        assert (a / name).read_bytes() == (b / name).read_bytes()
        assert (a / name).read_text().endswith("}\n")


RUNNER = """
import json, sys
from pathlib import Path
import build_markets as bm
d = Path(sys.argv[1]); out = Path(sys.argv[2])
t = lambda n: (d / n).read_text(encoding="utf-8")
res = bm.build(brit_text=t("brit.csv"), cities_text=t("cities.csv"), feeds_text=t("feeds.csv"),
    zip_records=json.loads(t("zipcodes.json")), corrections=bm.load_corrections(d / "corrections.json"),
    wikidata=lambda q: {"Q9": "01005"}.get(q), sources=[{"name": "test"}])
bm.write_outputs(out, *res)
"""


def test_hash_seed_independent(tmp_path):
    outs = []
    for seed in ("1", "2"):
        out = tmp_path / f"seed{seed}"
        env = {**os.environ, "PYTHONHASHSEED": seed, "PYTHONPATH": str(TOOLS)}
        subprocess.run([sys.executable, "-c", RUNNER, str(DATA), str(out)], check=True, env=env)
        outs.append(out)
    for name in ("zip-dma.json", "dmas.json", "build-meta.json"):
        assert (outs[0] / name).read_bytes() == (outs[1] / name).read_bytes()


# --- committed output (offline) --------------------------------------------------------------------


@pytest.fixture(scope="module")
def committed():
    return {n: json.loads((COMMITTED / f"{n}.json").read_text(encoding="utf-8")) for n in ("zip-dma", "dmas", "build-meta")}


def test_committed_known_zips(committed):
    z = committed["zip-dma"]
    assert z["07036"] == 501 and z["80205"] == 751 and z["94040"] == 807
    assert all(len(k) == 5 for k in z) and "0" not in {str(v) for v in z.values()}


def test_committed_city_sets(committed):
    d = committed["dmas"]
    assert {"USNYC", "USEWR", "USNBJ", "USUYK", "USLDJ"} <= set(d["501"]["cities"])
    assert {"USSFO", "USSJC"} <= set(d["807"]["cities"])
    assert "0" not in d


def test_committed_unresolved_under_5_percent(committed):
    m = committed["build-meta"]
    assert m["unresolvedCities"] == len(m["unresolved"])
    assert m["unresolvedCities"] / m["citiesWithFeeds"] < 0.05
    assert "generatedAt" not in m and all(s["licence"] for s in m["sources"])


def test_committed_zip_dma_gzip_size():
    raw = (COMMITTED / "zip-dma.json").read_bytes()
    assert len(gzip.compress(raw)) < 600 * 1024
