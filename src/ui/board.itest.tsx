import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clear } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RegionResult } from "../core/regions/types.ts";
import type { BaseRef, Lineup, Op } from "../core/types.ts";
import { resetStore, setClock, useStore } from "../state/store.ts";
import { lineuparrFileText } from "../test/msw/fixtures.ts";
import { resetOverrides, setLatestSha, setRawOverride } from "../test/msw/handlers.ts";
import { LineupBoard } from "./LineupBoard.tsx";

const resolveRegion = vi.hoisted(() => vi.fn());
vi.mock("../core/regions/resolve.ts", () => ({ resolveRegion }));

const FILE = "US_Verizon-FIOS_lineup.json";
const ref: BaseRef = {
  kind: "repo",
  repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
  path: `Lineuparr/${FILE}`,
  ref: "main",
};
// The shipped fixture has no aliases, so serve a copy where one channel in News has two.
const fixture = JSON.parse(lineuparrFileText(FILE)!) as Lineup;
fixture.categories[Object.keys(fixture.categories)[0]!]![1]!.aliases = ["CNBC US", "Consumer News"];
const cats = Object.keys(fixture.categories);
const [NEWS, SPORTS, REGIONAL, MOVIES] = [cats[0]!, cats[1]!, cats[2]!, cats[3]!];
const SPANISH = "Spanish";
const first = fixture.categories[NEWS]![0]!; // AccuWeather
const FIRST = first.name;
const withAliases = { cat: NEWS, c: fixture.categories[NEWS]![1]! };
const ORIGINAL_ACTIONS = (() => {
  const { applyOp, applyOps, updateRegion } = useStore.getState();
  return { applyOp, applyOps, updateRegion };
})();

class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  clear(): void {
    this.m.clear();
  }
}

/** Replace the store actions with spies that still call through. */
function spy() {
  const orig = ORIGINAL_ACTIONS;
  // applyOp delegates to applyOps inside the store; call the original batch directly so a single
  // op is seen once, by applyOp only.
  const applyOp = vi.fn((op: Op) => orig.applyOps([op]));
  const applyOps = vi.fn(orig.applyOps);
  const updateRegion = vi.fn(orig.updateRegion);
  useStore.setState({ applyOp, applyOps, updateRegion });
  return { applyOp, applyOps, updateRegion };
}

const names = (): string[] =>
  screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent ?? "");
const row = (cat: string, name: string): HTMLElement =>
  screen.getByTestId(`channel-${cat}-${name}`);
const rowMenu = async (u: ReturnType<typeof userEvent.setup>, cat: string, name: string) => {
  await u.click(within(row(cat, name)).getByTestId(`menu-${cat}-${name}`));
  return within(row(cat, name));
};

let u: ReturnType<typeof userEvent.setup>;

beforeEach(async () => {
  vi.stubGlobal("localStorage", new MemoryStorage());
  await clear();
  resetStore();
  setClock(() => "2026-03-04");
  resolveRegion.mockReset();
  resolveRegion.mockImplementation((r: { id: string; numberStart: number }): RegionResult => ({
    regionId: r.id,
    dma: 501,
    dmaName: "New York",
    rows: [],
    channels: [
      { name: "Region One", number: r.numberStart },
      { name: "Region Two", number: r.numberStart + 1 },
    ],
  }));
  u = userEvent.setup();
  setLatestSha("aliased");
  setRawOverride("aliased", `Lineuparr/${FILE}`, fixture);
  await useStore.getState().startFromBase(ref);
  render(<LineupBoard />);
});

afterEach(() => {
  cleanup();
  useStore.setState(ORIGINAL_ACTIONS);
  resetStore();
  resetOverrides();
  vi.unstubAllGlobals();
});

describe("LineupBoard rendering", () => {
  it("renders every category in order with counts, and does not crash without a base", () => {
    expect(names()).toEqual(cats);
    expect(screen.getByTestId(`count-${NEWS}`)).toHaveTextContent(
      `${fixture.categories[NEWS]!.length} channels`,
    );
    cleanup();
    resetStore();
    render(<LineupBoard />);
    expect(screen.getByTestId("LineupBoard")).toBeInTheDocument();
  });

  it("collapses and expands a section", async () => {
    expect(row(NEWS, FIRST)).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: `Collapse ${NEWS}` }));
    expect(screen.queryByTestId(`channel-${NEWS}-${FIRST}`)).not.toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: `Expand ${NEWS}` }));
    expect(row(NEWS, FIRST)).toBeInTheDocument();
  });
});

describe("category actions", () => {
  it("rename: Enter saves with one renameCategory op", async () => {
    const { applyOp } = spy();
    await u.click(screen.getByRole("button", { name: `Rename ${NEWS}` }));
    const input = screen.getByLabelText(`New name for ${NEWS}`);
    await u.clear(input);
    await u.type(input, "Headlines{Enter}");
    expect(applyOp.mock.calls).toEqual([[{ op: "renameCategory", from: NEWS, to: "Headlines" }]]);
    expect(names()[0]).toBe("Headlines");
  });

  it("rename: Esc cancels and emits nothing", async () => {
    const { applyOp, applyOps, updateRegion } = spy();
    await u.click(screen.getByRole("button", { name: `Rename ${NEWS}` }));
    await u.type(screen.getByLabelText(`New name for ${NEWS}`), "xyz{Escape}");
    expect(applyOp).not.toHaveBeenCalled();
    expect(applyOps).not.toHaveBeenCalled();
    expect(updateRegion).not.toHaveBeenCalled();
    expect(names()[0]).toBe(NEWS);
  });

  it("rename to an existing name shows an error and emits nothing", async () => {
    const { applyOp } = spy();
    await u.click(screen.getByRole("button", { name: `Rename ${NEWS}` }));
    const input = screen.getByLabelText(`New name for ${NEWS}`);
    await u.clear(input);
    await u.type(input, `${SPORTS}{Enter}`);
    expect(screen.getByRole("alert")).toHaveTextContent(/already exists/);
    expect(applyOp).not.toHaveBeenCalled();
    expect(screen.getByLabelText(`New name for ${NEWS}`)).toBeInTheDocument();
    expect(screen.getByTestId(`category-${NEWS}`)).toBeInTheDocument();
  });

  it("add category at the top inserts at index 0", async () => {
    const { applyOp } = spy();
    await u.click(screen.getByTestId("add-category-top"));
    await u.type(screen.getByLabelText("Category name"), "Fresh{Enter}");
    expect(applyOp.mock.calls).toEqual([[{ op: "addCategory", name: "Fresh", index: 0 }]]);
    expect(names()[0]).toBe("Fresh");
  });

  it("add category at the bottom appends", async () => {
    const { applyOp } = spy();
    await u.click(screen.getByTestId("add-category-bottom"));
    await u.type(screen.getByLabelText("Category name"), "Last");
    await u.click(screen.getByRole("button", { name: "Add" }));
    expect(applyOp.mock.calls).toEqual([[{ op: "addCategory", name: "Last" }]]);
    expect(names().at(-1)).toBe("Last");
  });

  it("add category with an existing name is rejected", async () => {
    const { applyOp } = spy();
    await u.click(screen.getByTestId("add-category-top"));
    await u.type(screen.getByLabelText("Category name"), `${NEWS}{Enter}`);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(applyOp).not.toHaveBeenCalled();
  });

  it("reorder: down and up emit moveCategory, the ends are disabled", async () => {
    const { applyOp } = spy();
    expect(screen.getByRole("button", { name: `Move ${NEWS} up` })).toBeDisabled();
    expect(screen.getByRole("button", { name: `Move ${cats.at(-1)!} down` })).toBeDisabled();
    await u.click(screen.getByRole("button", { name: `Move ${NEWS} down` }));
    expect(names().slice(0, 2)).toEqual([SPORTS, NEWS]);
    await u.click(screen.getByRole("button", { name: `Move ${REGIONAL} up` }));
    expect(applyOp.mock.calls).toEqual([
      [{ op: "moveCategory", name: NEWS, index: 1 }],
      [{ op: "moveCategory", name: REGIONAL, index: 1 }],
    ]);
  });

  it("🗑 emits one removeCategory delete op, and an undo row shows", async () => {
    const { applyOp } = spy();
    const n = fixture.categories[SPORTS]!.length;
    await u.click(screen.getByRole("button", { name: `Delete ${SPORTS}` }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(applyOp.mock.calls).toEqual([
      [{ op: "removeCategory", name: SPORTS, channels: "delete" }],
    ]);
    expect(names()).not.toContain(SPORTS);
    expect(screen.getByTestId("UndoRow")).toHaveTextContent(`${SPORTS} deleted · ${n} channels`);
  });

  it("pick a target in the row's select emits replaceOp with moveTo", async () => {
    const { applyOp } = spy();
    const replaceOp = vi.fn(useStore.getState().replaceOp);
    useStore.setState({ replaceOp });
    await u.click(screen.getByRole("button", { name: `Delete ${SPORTS}` }));
    await u.selectOptions(screen.getByLabelText(`Move channels of ${SPORTS} to`), MOVIES);
    expect(replaceOp.mock.calls).toEqual([
      [0, { op: "removeCategory", name: SPORTS, channels: { moveTo: MOVIES } }],
    ]);
    expect(applyOp).toHaveBeenCalledTimes(1);
    expect(names()).not.toContain(SPORTS);
    expect(screen.getByTestId("UndoRow")).toHaveTextContent(`moved to ${MOVIES}`);
  });

  it("Dismiss changes nothing", async () => {
    const { applyOp, applyOps } = spy();
    await u.click(screen.getByRole("button", { name: `Delete ${SPORTS}` }));
    const ops = JSON.stringify(useStore.getState().recipe?.ops);
    applyOp.mockClear();
    await u.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("UndoRow")).not.toBeInTheDocument();
    expect(applyOp).not.toHaveBeenCalled();
    expect(applyOps).not.toHaveBeenCalled();
    expect(JSON.stringify(useStore.getState().recipe?.ops)).toBe(ops);
    expect(names()).not.toContain(SPORTS);
  });

  it("Remove Spanish: confirm lists the matches, one applyOps batch", async () => {
    act(() => useStore.getState().applyOp({ op: "addCategory", name: "Latino Hits" }));
    const { applyOp, applyOps } = spy();
    await u.click(screen.getByTestId("remove-spanish"));
    const dialog = within(screen.getByTestId("remove-spanish-dialog"));
    expect(dialog.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      SPANISH,
      "Latino Hits",
    ]);
    await u.click(dialog.getByRole("button", { name: "Remove 2 categories" }));
    expect(applyOps.mock.calls).toEqual([
      [
        [
          { op: "removeCategory", name: SPANISH, channels: "delete" },
          { op: "removeCategory", name: "Latino Hits", channels: "delete" },
        ] satisfies Op[],
      ],
    ]);
    expect(applyOp).not.toHaveBeenCalled();
    expect(names()).not.toContain(SPANISH);
    expect(screen.getByTestId("remove-spanish")).toBeDisabled();
    expect(screen.getAllByTestId("UndoRow")).toHaveLength(2);
  });
});

describe("channel menu", () => {
  it("Move to… emits moveChannel with the full ref", async () => {
    const { applyOp } = spy();
    const m = await rowMenu(u, NEWS, FIRST);
    await u.click(m.getByRole("menuitem", { name: "Move to…" }));
    await u.click(m.getByRole("menuitem", { name: SPORTS }));
    expect(applyOp.mock.calls).toEqual([
      [{ op: "moveChannel", ch: { cat: NEWS, name: FIRST, number: first.number }, to: SPORTS }],
    ]);
    expect(screen.queryByTestId(`channel-${NEWS}-${FIRST}`)).not.toBeInTheDocument();
    expect(row(SPORTS, FIRST)).toBeInTheDocument();
  });

  it("Copy to… emits copyChannel and the current category is not a target", async () => {
    const { applyOp } = spy();
    const m = await rowMenu(u, NEWS, FIRST);
    await u.click(m.getByRole("menuitem", { name: "Copy to…" }));
    expect(m.queryByRole("menuitem", { name: NEWS })).not.toBeInTheDocument();
    await u.click(m.getByRole("menuitem", { name: SPORTS }));
    expect(applyOp.mock.calls).toEqual([
      [{ op: "copyChannel", ch: { cat: NEWS, name: FIRST, number: first.number }, to: SPORTS }],
    ]);
    expect(row(NEWS, FIRST)).toBeInTheDocument();
    expect(row(SPORTS, FIRST)).toBeInTheDocument();
  });

  it("Remove emits removeChannel", async () => {
    const { applyOp } = spy();
    const m = await rowMenu(u, NEWS, FIRST);
    await u.click(m.getByRole("menuitem", { name: "Remove" }));
    expect(applyOp.mock.calls).toEqual([
      [{ op: "removeChannel", ch: { cat: NEWS, name: FIRST, number: first.number } }],
    ]);
    expect(screen.queryByTestId(`channel-${NEWS}-${FIRST}`)).not.toBeInTheDocument();
  });

  it("a target that already has the channel name is disabled with a tooltip", async () => {
    act(() =>
      useStore.getState().applyOp({
        op: "copyChannel",
        ch: { cat: NEWS, name: FIRST, number: first.number },
        to: SPORTS,
      }),
    );
    const { applyOp } = spy();
    const m = await rowMenu(u, NEWS, FIRST);
    await u.click(m.getByRole("menuitem", { name: "Move to…" }));
    const dup = m.getByRole("menuitem", { name: SPORTS });
    expect(dup).toBeDisabled();
    expect(dup).toHaveAttribute("title", "already has a channel with this name");
    expect(m.getByRole("menuitem", { name: MOVIES })).toBeEnabled();
    await u.click(dup);
    expect(applyOp).not.toHaveBeenCalled();
  });

  it("shows the alias count badge", () => {
    const n = withAliases.c.aliases!.length;
    expect(
      screen.getByTestId(`aliases-${withAliases.cat}-${withAliases.c.name}`),
    ).toHaveTextContent(String(n));
  });
});

describe("x-N chip", () => {
  it("appears after a copy, updates when a copy is removed, and highlights copies", async () => {
    const ch = { cat: NEWS, name: FIRST, number: first.number };
    expect(screen.queryByTestId(`dup-${NEWS}-${FIRST}`)).not.toBeInTheDocument();

    for (const to of [SPORTS, MOVIES]) {
      const m = await rowMenu(u, NEWS, FIRST);
      await u.click(m.getByRole("menuitem", { name: "Copy to…" }));
      await u.click(m.getByRole("menuitem", { name: to }));
    }
    expect(screen.getByTestId(`dup-${NEWS}-${FIRST}`)).toHaveTextContent("×3");
    expect(screen.getByTestId(`dup-${MOVIES}-${FIRST}`)).toHaveTextContent("×3");

    await u.click(screen.getByTestId(`dup-${SPORTS}-${FIRST}`));
    for (const cat of [NEWS, SPORTS, MOVIES]) {
      expect(row(cat, FIRST)).toHaveAttribute("data-highlighted", "true");
    }
    expect(row(NEWS, fixture.categories[NEWS]![1]!.name)).toHaveAttribute(
      "data-highlighted",
      "false",
    );

    const { applyOp } = spy();
    const m = await rowMenu(u, MOVIES, FIRST);
    await u.click(m.getByRole("menuitem", { name: "Remove" }));
    expect(applyOp.mock.calls).toEqual([[{ op: "removeChannel", ch: { ...ch, cat: MOVIES } }]]);
    expect(screen.getByTestId(`dup-${NEWS}-${FIRST}`)).toHaveTextContent("×2");
  });
});

describe("search", () => {
  it("filters by name, case-insensitively, collapsing categories with no match", async () => {
    await u.type(screen.getByTestId("SearchBox"), FIRST.toUpperCase());
    expect(row(NEWS, FIRST)).toBeInTheDocument();
    expect(screen.getByTestId(`count-${SPORTS}`)).toHaveTextContent("0 matches");
    expect(
      screen.queryByTestId(`channel-${SPORTS}-${fixture.categories[SPORTS]![0]!.name}`),
    ).toBeNull();
  });

  it("filters by alias", async () => {
    const alias = withAliases.c.aliases![0]!;
    await u.type(screen.getByTestId("SearchBox"), alias.toLowerCase());
    expect(row(withAliases.cat, withAliases.c.name)).toBeInTheDocument();
    expect(screen.queryByTestId(`channel-${NEWS}-${FIRST}`)).toBeNull();
  });
});

describe("region categories", () => {
  it("shows 📍, has read-only rows and renames through updateRegion", async () => {
    act(() => useStore.getState().addRegion("07036"));
    const region = useStore.getState().recipe!.regions[0]!;
    const { applyOp, applyOps, updateRegion } = spy();
    const section = within(screen.getByTestId(`category-${region.category}`));

    expect(section.getByText("📍")).toBeInTheDocument();
    expect(names().at(-1)).toBe(region.category);
    const r = screen.getByTestId(`channel-${region.category}-Region One`);
    expect(within(r).queryByRole("button")).not.toBeInTheDocument();
    expect(section.queryByRole("button", { name: /^Delete/ })).not.toBeInTheDocument();
    expect(section.queryByRole("button", { name: /^Move .* (up|down)$/ })).not.toBeInTheDocument();

    await u.click(section.getByRole("button", { name: `Rename ${region.category}` }));
    const input = screen.getByLabelText(`New name for ${region.category}`);
    await u.clear(input);
    await u.type(input, "NYC Locals{Enter}");
    expect(updateRegion.mock.calls).toEqual([[region.id, { category: "NYC Locals" }]]);
    expect(applyOp).not.toHaveBeenCalled();
    expect(applyOps).not.toHaveBeenCalled();
    expect(useStore.getState().recipe!.ops.some((o) => o.op === "renameCategory")).toBe(false);
    expect(screen.getByTestId("category-NYC Locals")).toBeInTheDocument();
  });

  it("is placed after the category named by regionPlacement", () => {
    act(() => useStore.getState().addRegion("07036"));
    const region = useStore.getState().recipe!.regions[0]!;
    act(() => useStore.getState().setRegionPlacement({ after: NEWS }));
    expect(names().slice(0, 3)).toEqual([NEWS, region.category, SPORTS]);
  });
});
