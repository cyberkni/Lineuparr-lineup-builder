import { describe, expect, it } from "vitest";
import correctionsRaw from "../../../public/data/corrections.json?raw";
import channelsRaw from "../../../tests/fixtures/iptv/channels.json?raw";
import feedsRaw from "../../../tests/fixtures/iptv/feeds.json?raw";
import verizonRaw from "../../../tests/fixtures/lineuparr/US_Verizon-FIOS-All-11743_lineup.json?raw";
import dmasRaw from "../../../tests/fixtures/markets/dmas.json?raw";
import zipDmaRaw from "../../../tests/fixtures/markets/zip-dma.json?raw";
import { exportLineup, type ExportInput } from "../export/lineup.ts";
import { toWorking } from "../lineup.ts";
import type { Category, Corrections, DmaInfo, IptvChannel, IptvFeed, Lineup, Region } from "../types.ts";
import { findNumberOverlaps, newRegion } from "./channels.ts";
import { expandPresets } from "./filter.ts";
import { resolveRegion } from "./resolve.ts";
import type { RegionData } from "./types.ts";

const data: RegionData = {
  zipDma: JSON.parse(zipDmaRaw) as Record<string, number>,
  dmas: JSON.parse(dmasRaw) as Record<string, DmaInfo>,
  feeds: JSON.parse(feedsRaw) as IptvFeed[],
  channels: JSON.parse(channelsRaw) as IptvChannel[],
  corrections: JSON.parse(correctionsRaw) as Corrections,
};

const base = JSON.parse(verizonRaw) as Lineup;
const baseWorking = toWorking(base);
const baseNumbers = baseWorking.categories
  .flatMap((c) => c.channels)
  .map((c) => Number(String(c.number).split("-")[0]));

const nyc: Region = {
  ...newRegion("07036", { existing: [], baseNumbers, dmaName: "New York" }),
  rules: expandPresets("no-spanish"),
  preferNetwork: { PBS: "WNET" },
  excludeStations: ["WTBY", "WRNN"],
};
const denver: Region = newRegion("80205", { existing: [nyc], baseNumbers, dmaName: "Denver" });
const bay: Region = newRegion("94040", {
  existing: [nyc, denver],
  baseNumbers,
  dmaName: "San Francisco-Oakland-San Jose",
});

function build(regions: Region[]): { json: string; cats: Category[] } {
  const cats: Category[] = regions.map((r) => ({
    name: r.category,
    channels: resolveRegion(r, data).channels,
  }));
  const input: ExportInput = {
    lineup: baseWorking,
    regionCategories: cats,
    placement: "end",
    meta: { package: base.package as string, fileName: "US_Test_lineup.json" },
    source: "SRC",
    notes: "NOTES",
    today: "2026-01-01",
  };
  return { json: JSON.stringify(exportLineup(input), null, 2) + "\n", cats };
}

describe("region goldens", () => {
  it("NYC 07036", async () => {
    await expect(build([nyc]).json).toMatchFileSnapshot("../../../tests/goldens/region-nyc.json");
  });

  it("Denver 80205 defaults", async () => {
    await expect(build([denver]).json).toMatchFileSnapshot("../../../tests/goldens/region-denver.json");
  });

  it("Bay Area 94040 defaults", async () => {
    await expect(build([bay]).json).toMatchFileSnapshot("../../../tests/goldens/region-bay-area.json");
  });

  it("all three regions, in order, with no number overlaps", async () => {
    const regions = [nyc, denver, bay];
    const { json, cats } = build(regions);
    await expect(json).toMatchFileSnapshot("../../../tests/goldens/region-all-three.json");

    const out = JSON.parse(json) as Lineup;
    expect(Object.keys(out.categories).slice(-3)).toEqual(regions.map((r) => r.category));
    const blocks = regions.map((r, i) => ({
      id: r.id,
      start: r.numberStart,
      count: cats[i]?.channels.length ?? 0,
    }));
    expect(findNumberOverlaps(blocks, baseNumbers)).toEqual([]);
  });

  it("every region resolves to at least one channel", () => {
    for (const r of [nyc, denver, bay]) {
      expect(resolveRegion(r, data).channels.length, r.id).toBeGreaterThan(0);
    }
  });
});
