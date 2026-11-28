import { describe, expect, it } from "vitest";
import { toWorking } from "../lineup.ts";
import type { Lineup, WorkingLineup } from "../types.ts";
import { validateLineup } from "./validate.ts";

const OK_NAME = "US_Dan-Custom_lineup.json";

/** Build a working lineup from category -> channels, with a valid header. */
function wl(cats: Record<string, { name: string; number: number | string }[]>): WorkingLineup {
  return {
    header: { package: "Test" },
    categories: Object.entries(cats).map(([name, channels]) => ({ name, channels })),
  };
}

function codes(issues: { code: string }[]): string[] {
  return issues.map((i) => i.code);
}

describe("validateLineup: BAD_FILE_NAME", () => {
  it.each(["us_x_lineup.json", "US_Dan Custom_lineup.json", "US_Dan_lineup.JSON"])(
    "flags %s",
    (name) => {
      const { errors } = validateLineup(wl({ A: [{ name: "X", number: 1 }] }), name);
      expect(codes(errors)).toEqual(["BAD_FILE_NAME"]);
    },
  );

  it("accepts a valid name", () => {
    const { errors } = validateLineup(wl({ A: [{ name: "X", number: 1 }] }), OK_NAME);
    expect(codes(errors)).not.toContain("BAD_FILE_NAME");
  });
});

describe("validateLineup: DUPLICATE_CATEGORY", () => {
  it("reports one error per extra occurrence with category set", () => {
    const w: WorkingLineup = {
      header: {},
      categories: [
        { name: "News", channels: [{ name: "A", number: 1 }] },
        { name: "News", channels: [{ name: "B", number: 2 }] },
        { name: "News", channels: [{ name: "C", number: 3 }] },
      ],
    };
    const { errors } = validateLineup(w, OK_NAME);
    const dup = errors.filter((e) => e.code === "DUPLICATE_CATEGORY");
    expect(dup).toHaveLength(2);
    expect(dup[0]?.category).toBe("News");
  });

  it("does not flag distinct category names", () => {
    const { errors } = validateLineup(
      wl({ News: [{ name: "A", number: 1 }], Sport: [{ name: "B", number: 2 }] }),
      OK_NAME,
    );
    expect(codes(errors)).not.toContain("DUPLICATE_CATEGORY");
  });
});

describe("validateLineup: EMPTY_CATEGORY", () => {
  it("flags a category with no channels", () => {
    const { errors } = validateLineup(wl({ Favorites: [] }), OK_NAME);
    expect(errors).toEqual([
      {
        code: "EMPTY_CATEGORY",
        message: 'Category "Favorites" is empty. Add a channel or delete the category.',
        category: "Favorites",
      },
    ]);
  });

  it("does not flag a non-empty category", () => {
    const { errors } = validateLineup(wl({ Favorites: [{ name: "A", number: 1 }] }), OK_NAME);
    expect(codes(errors)).not.toContain("EMPTY_CATEGORY");
  });
});

describe("validateLineup: DUPLICATE_CHANNEL", () => {
  it("flags the same name twice in one category, with category and channel set", () => {
    const { errors } = validateLineup(
      wl({
        News: [
          { name: "CBS", number: 2 },
          { name: "CBS", number: 3 },
        ],
      }),
      OK_NAME,
    );
    const dup = errors.filter((e) => e.code === "DUPLICATE_CHANNEL");
    expect(dup).toHaveLength(1);
    expect(dup[0]).toMatchObject({ category: "News", channel: "CBS" });
  });

  it("allows the same name in different categories", () => {
    const { errors } = validateLineup(
      wl({
        News: [{ name: "CBS", number: 2 }],
        Local: [{ name: "CBS", number: 2 }],
      }),
      OK_NAME,
    );
    expect(codes(errors)).not.toContain("DUPLICATE_CHANNEL");
  });
});

describe("validateLineup: BAD_NUMBER", () => {
  it.each([
    ["reversed range", "946-923"],
    ["negative integer", -1],
    ["non-integer", 1.5],
    ["non-numeric string", "abc"],
    ["range with spaces", "1 - 2"],
  ])("flags %s", (_label, number) => {
    const { errors } = validateLineup(wl({ News: [{ name: "X", number }] }), OK_NAME);
    expect(codes(errors)).toContain("BAD_NUMBER");
    expect(errors.find((e) => e.code === "BAD_NUMBER")).toMatchObject({
      category: "News",
      channel: "X",
    });
  });

  it.each([
    ["range", "923-946"],
    ["single string", "923"],
    ["integer", 923],
    ["zero", 0],
    ["equal range bounds", "5-5"],
  ])("accepts %s", (_label, number) => {
    const { errors } = validateLineup(wl({ News: [{ name: "X", number }] }), OK_NAME);
    expect(codes(errors)).not.toContain("BAD_NUMBER");
  });
});

describe("validateLineup: DUPLICATE_NUMBER", () => {
  it("warns when one number is used by different channel names", () => {
    const { warnings, errors } = validateLineup(
      wl({
        News: [{ name: "CBS", number: 2 }],
        Local: [{ name: "WXYZ", number: 2 }],
      }),
      OK_NAME,
    );
    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.code).toBe("DUPLICATE_NUMBER");
    expect(warnings[0]?.message).toContain("2");
  });

  it("warns on a range whose first number collides with another channel", () => {
    const { warnings } = validateLineup(
      wl({
        News: [{ name: "CBS", number: "923-946" }],
        Local: [{ name: "WXYZ", number: 923 }],
      }),
      OK_NAME,
    );
    expect(codes(warnings)).toEqual(["DUPLICATE_NUMBER"]);
  });

  it("does not warn when the same channel is copied into two categories with one number", () => {
    const { warnings } = validateLineup(
      wl({
        News: [{ name: "CBS", number: 2 }],
        Local: [{ name: "CBS", number: 2 }],
      }),
      OK_NAME,
    );
    expect(codes(warnings)).not.toContain("DUPLICATE_NUMBER");
  });

  it("emits one warning per number even when several channels share it", () => {
    const { warnings } = validateLineup(
      wl({
        News: [
          { name: "A", number: 7 },
          { name: "B", number: 7 },
          { name: "C", number: 7 },
        ],
      }),
      OK_NAME,
    );
    expect(warnings.filter((w) => w.code === "DUPLICATE_NUMBER")).toHaveLength(1);
  });
});

describe("validateLineup: NUMERIC_CATEGORY_NAME", () => {
  it.each(["2024", "0", "12"])("warns on numeric category name %s", (name) => {
    const { warnings, errors } = validateLineup(
      wl({ [name]: [{ name: "X", number: 1 }] }),
      OK_NAME,
    );
    expect(errors).toEqual([]);
    expect(warnings).toEqual([
      {
        code: "NUMERIC_CATEGORY_NAME",
        message: `Category "${name}" has a numeric name, which Lineuparr may reorder on load. Rename it.`,
        category: name,
      },
    ]);
  });

  it.each(["02", "2024a", "Sports 2024"])("does not warn on %s", (name) => {
    const { warnings } = validateLineup(wl({ [name]: [{ name: "X", number: 1 }] }), OK_NAME);
    expect(codes(warnings)).not.toContain("NUMERIC_CATEGORY_NAME");
  });
});

describe("validateLineup: SCHEMA", () => {
  it("flags a channel with an empty name via the Lineup schema", () => {
    const { errors } = validateLineup(wl({ News: [{ name: "", number: 1 }] }), OK_NAME);
    expect(codes(errors)).toEqual(["SCHEMA"]);
    expect(errors[0]?.message).toContain("categories.News.0.name");
  });

  it("does not flag a valid lineup", () => {
    const { errors } = validateLineup(wl({ News: [{ name: "X", number: 1 }] }), OK_NAME);
    expect(codes(errors)).not.toContain("SCHEMA");
  });
});

describe("validateLineup: collects every issue", () => {
  it("reports several independent problems in one call, in check order", () => {
    const { errors, warnings } = validateLineup(
      wl({
        "2024": [],
        News: [
          { name: "CBS", number: "946-923" },
          { name: "CBS", number: 4 },
        ],
      }),
      "bad name.json",
    );
    expect(codes(errors)).toEqual([
      "BAD_FILE_NAME",
      "EMPTY_CATEGORY",
      "DUPLICATE_CHANNEL",
      "BAD_NUMBER",
    ]);
    expect(codes(warnings)).toEqual(["NUMERIC_CATEGORY_NAME"]);
  });
});

// Fixture read through Vite (no Node types in the app tsconfig). Offline, from tests/fixtures/.
const fixtures = import.meta.glob<string>("../../../tests/fixtures/lineuparr/*.json", {
  eager: true,
  query: "?raw",
  import: "default",
});

describe("validateLineup: real fixture", () => {
  it("the Verizon FIOS lineup from Lineuparr has zero errors", () => {
    const key = Object.keys(fixtures).find((k) => k.endsWith("/US_Verizon-FIOS_lineup.json"));
    const raw = key === undefined ? undefined : fixtures[key];
    expect(raw).toBeDefined();
    const lineup = JSON.parse(raw ?? "{}") as Lineup;
    const { errors } = validateLineup(toWorking(lineup), "US_Verizon-FIOS_lineup.json");
    expect(errors).toEqual([]);
  });
});
