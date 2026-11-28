import { describe, expect, it } from "vitest";
import fixtureText from "../../../tests/fixtures/lineuparr/US_Verizon-FIOS-All-11743_lineup.json?raw";
import { toWorking } from "../lineup.ts";
import type { Category, Lineup, Region } from "../types.ts";
import { assembleLineup, buildNotes, buildSource, exportLineup, type ExportInput } from "./lineup.ts";

const base = JSON.parse(fixtureText) as Lineup;

function input(over: Partial<ExportInput> = {}): ExportInput {
  return {
    lineup: toWorking(base),
    regionCategories: [],
    placement: "end",
    meta: { package: base.package as string, fileName: "US_Test_lineup.json" },
    source: "SRC",
    notes: "NOTES",
    today: "2026-01-01",
    ...over,
  };
}

const region = (over: Partial<Region> = {}): Region => ({
  id: "nyc",
  zip: "07036",
  category: "Local – New York",
  numberStart: 2000,
  rules: [],
  preferNetwork: {},
  dedupeByNetwork: true,
  includeSubchannels: [],
  excludeStations: [],
  ...over,
});

describe("base-only golden", () => {
  it("matches the golden file", async () => {
    const out = exportLineup(input());
    await expect(JSON.stringify(out, null, 2) + "\n").toMatchFileSnapshot(
      "../../../tests/goldens/base-only.json",
    );
  });

  it("equals the fixture apart from date/source/notes", () => {
    const out = exportLineup(input()) as Record<string, unknown>;
    expect(out.date).toBe("2026-01-01");
    expect(out.source).toBe("SRC");
    expect(out.notes).toBe("NOTES");
    const strip = (o: Record<string, unknown>) => {
      const { date: _d, source: _s, notes: _n, ...rest } = o;
      return rest;
    };
    expect(strip(out)).toEqual(strip(base as Record<string, unknown>));
  });
});

describe("placement", () => {
  const regs: Category[] = [
    { name: "R1", channels: [{ name: "A", number: 1 }] },
    { name: "R2", channels: [{ name: "B", number: 2 }] },
  ];
  const names = (i: Partial<ExportInput>) =>
    assembleLineup(input({ regionCategories: regs, ...i })).categories.map((c) => c.name);
  const baseNames = Object.keys(base.categories);

  it("end appends in order", () => {
    expect(names({})).toEqual([...baseNames, "R1", "R2"]);
  });
  it("after inserts right after the named category", () => {
    const first = baseNames[0] as string;
    expect(names({ placement: { after: first } })).toEqual([
      first,
      "R1",
      "R2",
      ...baseNames.slice(1),
    ]);
  });
  it("after-missing appends at end", () => {
    expect(names({ placement: { after: "Nope" } })).toEqual([...baseNames, "R1", "R2"]);
  });
});

describe("header and pass-through", () => {
  const lineup = toWorking({
    package: "Old",
    date: "2020-01-01",
    description: "Base desc",
    custom: { x: 1 },
    categories: {
      Z: [{ number: "923-946", name: "Chan", extra: true, aliases: ["a"] }],
    },
  } as Lineup);

  it("orders header keys and keeps unknown keys", () => {
    const out = exportLineup(
      input({ lineup, meta: { package: "New", fileName: "US_X_lineup.json" } }),
    );
    expect(Object.keys(out)).toEqual([
      "package",
      "date",
      "description",
      "source",
      "notes",
      "custom",
      "categories",
    ]);
    expect(out.package).toBe("New");
    expect(out.description).toBe("Base desc");
  });

  it("meta description wins; omitted when neither", () => {
    const withMeta = exportLineup(
      input({ lineup, meta: { package: "N", description: "Mine", fileName: "f" } }),
    );
    expect(withMeta.description).toBe("Mine");
    const none = exportLineup(
      input({
        lineup: toWorking({ categories: {} } as Lineup),
        meta: { package: "N", fileName: "f" },
      }),
    );
    expect("description" in none).toBe(false);
  });

  it("preserves channel fields, key order and range numbers", () => {
    const out = exportLineup(input({ lineup }));
    const ch = out.categories.Z![0]!;
    expect(Object.keys(ch)).toEqual(["number", "name", "extra", "aliases"]);
    expect(ch).toEqual({ number: "923-946", name: "Chan", extra: true, aliases: ["a"] });
  });
});

describe("buildSource", () => {
  const repo = (sha?: string) =>
    ({
      kind: "repo",
      repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
      path: "Lineuparr/US_A_lineup.json",
      ref: "main",
      sha,
    }) as const;

  it("repo with sha", () => {
    expect(
      buildSource({
        base: repo(),
        baseSha: "0123456789abcdef",
        zips: ["07036", "80205"],
        iptvDate: "2026-11-28",
      }),
    ).toBe(
      "Lineup Builder: base Lineuparr/US_A_lineup.json@0123456; regions 07036, 80205; iptv-org 2026-11-28",
    );
  });
  it("repo sha from base ref", () => {
    expect(buildSource({ base: repo("abcdef123"), zips: ["1"], iptvDate: null })).toBe(
      "Lineup Builder: base Lineuparr/US_A_lineup.json@abcdef1; regions 1",
    );
  });
  it("repo without sha uses ref", () => {
    expect(buildSource({ base: repo(), zips: [], iptvDate: null })).toBe(
      "Lineup Builder: base Lineuparr/US_A_lineup.json@main; regions none",
    );
  });
  it("url and embedded", () => {
    expect(
      buildSource({
        base: { kind: "url", url: "https://x.test/a.json" },
        zips: ["07036"],
        iptvDate: "2026-01-02",
      }),
    ).toBe("Lineup Builder: base https://x.test/a.json; regions 07036; iptv-org 2026-01-02");
    expect(
      buildSource({
        base: { kind: "embedded", lineup: { categories: {} } },
        zips: [],
        iptvDate: null,
      }),
    ).toBe("Lineup Builder: base uploaded; regions none");
  });
});

describe("buildNotes", () => {
  it("no regions", () => {
    expect(buildNotes([])).toBe("Built with Lineup Builder (recipe@1).");
  });
  it("regions with rules, override, dedupe off, en-dash name", () => {
    const text = buildNotes([
      region({
        dmaOverride: 501,
        rules: [
          { action: "exclude", field: "network", match: ["Telemundo", "Univision"] },
          { action: "exclude", field: "language", match: ["spa"] },
        ],
      }),
      region({ id: "den", zip: "80205", category: "Local – Denver", dedupeByNetwork: false }),
    ]);
    expect(text.split("\n")).toEqual([
      "Built with Lineup Builder (recipe@1).",
      "Local – New York: zip 07036, DMA 501; rules: exclude network Telemundo,Univision | exclude language spa; dedupe on",
      "Local – Denver: zip 80205; rules: none; dedupe off",
    ]);
  });
});
