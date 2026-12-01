// LB-71: the per-category undo row after a channel Remove (ADR 0002), through the real store.
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clear } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BaseRef, Lineup } from "../core/types.ts";
import { resetStore, setClock, useStore } from "../state/store.ts";
import { lineuparrFileText } from "../test/msw/fixtures.ts";
import { resetOverrides, setLatestSha, setRawOverride } from "../test/msw/handlers.ts";
import { LineupBoard } from "./LineupBoard.tsx";
import { VIRTUAL_THRESHOLD } from "./VirtualRows.tsx";

const FILE = "US_Verizon-FIOS_lineup.json";
const ref: BaseRef = {
  kind: "repo",
  repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
  path: `Lineuparr/${FILE}`,
  ref: "main",
};
const fixture = JSON.parse(lineuparrFileText(FILE)!) as Lineup;
const cats = Object.keys(fixture.categories);
const [NEWS, SPORTS] = [cats[0]!, cats[1]!];
const newsRows = fixture.categories[NEWS]!;
const sportsRows = fixture.categories[SPORTS]!;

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

let u: ReturnType<typeof userEvent.setup>;
const row = (cat: string, name: string): HTMLElement =>
  screen.getByTestId(`channel-${cat}-${name}`);
const section = (cat: string): HTMLElement => screen.getByTestId(`category-${cat}`);
const names = (cat: string): string[] =>
  useStore
    .getState()
    .derived.lineup.categories.find((c) => c.name === cat)!
    .channels.map((c) => c.name);
const removeOne = async (cat: string, name: string): Promise<void> => {
  await u.click(within(row(cat, name)).getByTestId(`menu-${cat}-${name}`));
  await u.click(within(row(cat, name)).getByRole("menuitem", { name: "Remove" }));
};
const bulkRemove = (): Promise<void> =>
  u.click(within(screen.getByTestId("BulkBar")).getByRole("button", { name: "Remove" }));

async function start(lineup: Lineup): Promise<void> {
  cleanup();
  resetStore();
  setLatestSha("channel-undo");
  setRawOverride("channel-undo", `Lineuparr/${FILE}`, lineup);
  await useStore.getState().startFromBase(ref);
  render(<LineupBoard />);
}

beforeEach(async () => {
  vi.stubGlobal("localStorage", new MemoryStorage());
  await clear();
  setClock(() => "2026-03-04");
  u = userEvent.setup();
  await start(fixture);
});

afterEach(() => {
  cleanup();
  resetStore();
  resetOverrides();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("channel undo row", () => {
  it("a single Remove shows the row in that category, and Undo puts the channel back at its index", async () => {
    const target = newsRows[1]!;
    await removeOne(NEWS, target.name);
    const r = within(section(NEWS)).getByTestId("UndoRow");
    expect(r).toHaveTextContent(`Removed "${target.name}" from ${NEWS}`);
    expect(document.activeElement).toBe(
      within(r).getByRole("button", { name: `Undo remove in ${NEWS}` }),
    );
    expect(names(NEWS)).not.toContain(target.name);

    await u.click(within(r).getByRole("button", { name: `Undo remove in ${NEWS}` }));
    expect(screen.queryByTestId("UndoRow")).not.toBeInTheDocument();
    expect(names(NEWS)).toEqual(newsRows.map((c) => c.name));
    expect(useStore.getState().recipe?.ops).toEqual([]);
  });

  it("a bulk remove across two categories shows two rows, and undoing one restores only that category", async () => {
    await u.click(row(NEWS, newsRows[0]!.name));
    await u.keyboard("{Control>}");
    await u.click(row(NEWS, newsRows[1]!.name));
    await u.click(row(SPORTS, sportsRows[0]!.name));
    await u.keyboard("{/Control}");
    await bulkRemove();
    expect(within(section(NEWS)).getByTestId("UndoRow")).toHaveTextContent(
      `Removed 2 channels from ${NEWS}`,
    );
    expect(within(section(SPORTS)).getByTestId("UndoRow")).toHaveTextContent(
      `Removed 1 channel from ${SPORTS}`,
    );
    // Bulk: focus stays where it was.
    expect(document.activeElement).not.toBe(
      within(section(NEWS)).getByRole("button", { name: `Undo remove in ${NEWS}` }),
    );

    await u.click(within(section(NEWS)).getByRole("button", { name: `Undo remove in ${NEWS}` }));
    expect(names(NEWS)).toEqual(newsRows.map((c) => c.name));
    expect(names(SPORTS)).not.toContain(sportsRows[0]!.name);
    expect(within(section(SPORTS)).getByTestId("UndoRow")).toBeInTheDocument();
    expect(useStore.getState().recipe?.ops).toHaveLength(1);
  });

  it("a collapsed category still shows its row", async () => {
    await removeOne(NEWS, newsRows[0]!.name);
    await u.click(screen.getByRole("button", { name: `Collapse ${NEWS}` }));
    expect(screen.queryByTestId(`channel-${NEWS}-${newsRows[1]!.name}`)).not.toBeInTheDocument();
    expect(within(section(NEWS)).getByTestId("UndoRow")).toBeVisible();
  });

  it("in a virtualized category the row renders outside the scroll wrapper", async () => {
    const big = Array.from({ length: VIRTUAL_THRESHOLD + 20 }, (_, i) => ({
      name: `Big ${i}`,
      number: String(9000 + i),
    }));
    // jsdom has no layout: give the virtual scroller a height so it mounts rows.
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
    await start({ ...fixture, categories: { ...fixture.categories, BIGCAT: big } } as Lineup);
    await removeOne("BIGCAT", "Big 0");
    const r = within(section("BIGCAT")).getByTestId("UndoRow");
    expect(r).toHaveTextContent(`Removed "Big 0" from BIGCAT`);
    const list = section("BIGCAT").querySelector("ul")!;
    expect(list.parentElement!.contains(r)).toBe(false);
    expect(r.parentElement).toBe(section("BIGCAT"));
  });

  it("the global Undo removes the row", async () => {
    await removeOne(NEWS, newsRows[0]!.name);
    expect(screen.getByTestId("UndoRow")).toBeInTheDocument();
    act(() => useStore.getState().undo());
    expect(screen.queryByTestId("UndoRow")).not.toBeInTheDocument();
  });

  it("a second remove in the same category replaces the row", async () => {
    const [a, b] = [newsRows[0]!, newsRows[1]!];
    await removeOne(NEWS, a.name);
    await removeOne(NEWS, b.name);
    const rows = within(section(NEWS)).getAllByTestId("UndoRow");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(`Removed "${b.name}" from ${NEWS}`);
    await u.click(within(rows[0]!).getByRole("button", { name: `Undo remove in ${NEWS}` }));
    // The older removal stays, and the global Undo still covers it.
    expect(names(NEWS)).not.toContain(a.name);
    expect(names(NEWS)).toContain(b.name);
    expect(useStore.getState().recipe?.ops).toHaveLength(1);
    // Undoing the row was itself a step; two more steps reach the state before the first remove.
    for (let i = 0; i < 3; i++) act(() => useStore.getState().undo());
    expect(names(NEWS)).toContain(a.name);
  });

  it("Dismiss changes nothing else, and a deleted category takes its channel row with it", async () => {
    await removeOne(NEWS, newsRows[0]!.name);
    await u.click(within(section(NEWS)).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("UndoRow")).not.toBeInTheDocument();
    expect(names(NEWS)).not.toContain(newsRows[0]!.name);

    await removeOne(NEWS, newsRows[1]!.name);
    await u.click(screen.getByRole("button", { name: `Delete ${NEWS}` }));
    const rows = screen.getAllByTestId("UndoRow");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(`${NEWS} deleted`);
  });

  it("Undo drops both of two deep-equal ops from one bulk remove", async () => {
    const dup = { name: "Twin", number: "9001" };
    const first = newsRows[0]!;
    await start({
      ...fixture,
      categories: { ...fixture.categories, [NEWS]: [first, dup, dup] },
    } as Lineup);
    const twins = screen.getAllByTestId(`channel-${NEWS}-Twin`);
    expect(twins).toHaveLength(2);
    await u.click(twins[0]!);
    await u.keyboard("{Control>}");
    await u.click(twins[1]!);
    await u.keyboard("{/Control}");
    await bulkRemove();
    // Two identical refs are ambiguous to applyOps (stale), but both ops are recorded.
    expect(useStore.getState().recipe?.ops).toHaveLength(2);

    await u.click(within(section(NEWS)).getByRole("button", { name: `Undo remove in ${NEWS}` }));
    expect(names(NEWS)).toEqual([first.name, "Twin", "Twin"]);
    expect(useStore.getState().recipe?.ops).toEqual([]);
  });
});
