// LB-72: the Edit history panel, through the real store.
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clear } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BaseRef, Lineup, Op } from "../core/types.ts";
import { resetStore, setClock, useStore } from "../state/store.ts";
import { lineuparrFileText } from "../test/msw/fixtures.ts";
import { resetOverrides } from "../test/msw/handlers.ts";
import { HistoryPanel } from "./HistoryPanel.tsx";
import { LineupBoard } from "./LineupBoard.tsx";

const FILE = "US_Verizon-FIOS_lineup.json";
const ref: BaseRef = {
  kind: "repo",
  repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
  path: `Lineuparr/${FILE}`,
  ref: "main",
};
const fixture = JSON.parse(lineuparrFileText(FILE)!) as Lineup;
const cats = Object.keys(fixture.categories);
const [NEWS, SPORTS, , MOVIES] = [cats[0]!, cats[1]!, cats[2]!, cats[3]!];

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

const ops = (): Op[] => useStore.getState().recipe!.ops;
const apply = (...list: Op[]): void => act(() => useStore.getState().applyOps(list));
const panel = (): HTMLElement => screen.getByTestId("HistoryPanel");
const rows = (): HTMLElement[] => within(panel()).queryAllByRole("listitem");
let u: ReturnType<typeof userEvent.setup>;

const open = async (): Promise<void> => {
  await u.click(within(panel()).getByText(/^Edit history/));
};

beforeEach(async () => {
  vi.stubGlobal("localStorage", new MemoryStorage());
  await clear();
  resetStore();
  setClock(() => "2026-03-04");
  u = userEvent.setup();
  await useStore.getState().startFromBase(ref);
  render(
    <>
      <HistoryPanel />
      <LineupBoard />
    </>,
  );
});

afterEach(() => {
  cleanup();
  resetStore();
  resetOverrides();
  vi.unstubAllGlobals();
});

describe("HistoryPanel", () => {
  it("is hidden with no ops", () => {
    expect(panel()).toHaveAttribute("hidden");
  });

  it("lists three edits newest first with their text", async () => {
    apply(
      { op: "removeCategory", name: SPORTS, channels: "delete" },
      { op: "renameCategory", from: NEWS, to: "Headlines" },
      { op: "moveCategory", name: MOVIES, index: 0 },
    );
    expect(panel()).not.toHaveAttribute("hidden");
    expect(within(panel()).getByText("Edit history (3 steps)")).toBeInTheDocument();
    await open();
    const text = rows().map((r) => r.textContent ?? "");
    expect(text[0]).toContain(`3Move category "${MOVIES}" to position 1`);
    expect(text[1]).toContain(`2Rename category "${NEWS}" to "Headlines"`);
    expect(text[2]).toContain(`1Delete category "${SPORTS}" and its channels`);
  });

  it("removes an independent step at once and the board updates", async () => {
    apply(
      { op: "removeCategory", name: SPORTS, channels: "delete" },
      { op: "renameCategory", from: NEWS, to: "Headlines" },
    );
    expect(screen.queryByTestId(`category-${SPORTS}`)).not.toBeInTheDocument();
    const spy = vi.spyOn(useStore.getState(), "removeOps");
    useStore.setState({ removeOps: spy });
    await open();
    await u.click(screen.getByRole("button", { name: /^Remove step 1:/ }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith([0]);
    expect(screen.getByTestId(`category-${SPORTS}`)).toBeInTheDocument();
    expect(ops()).toHaveLength(1);
  });

  describe("a depended-on step", () => {
    beforeEach(async () => {
      apply(
        { op: "renameCategory", from: NEWS, to: "Headlines" },
        { op: "moveCategory", name: "Headlines", index: 2 },
      );
      await open();
      await u.click(screen.getByRole("button", { name: /^Remove step 1:/ }));
    });

    it("warns inline, naming the later step; Cancel changes nothing", async () => {
      expect(within(panel()).getByText(/Removing this makes 1 later step need attention/)).toHaveTextContent(
        "step 2",
      );
      await u.click(within(panel()).getByRole("button", { name: "Cancel" }));
      expect(within(panel()).queryByText(/Removing this makes/)).not.toBeInTheDocument();
      expect(ops()).toHaveLength(2);
      expect(useStore.getState().derived.stale).toEqual([]);
    });

    it("Remove anyway removes it and the later step becomes stale with a chip", async () => {
      await u.click(within(panel()).getByRole("button", { name: "Remove anyway" }));
      expect(ops()).toEqual([{ op: "moveCategory", name: "Headlines", index: 2 }]);
      expect(useStore.getState().derived.stale.map((s) => s.index)).toEqual([0]);
      expect(within(panel()).getByText("Needs attention")).toHaveAttribute("title");
    });
  });

  it("editing a removeCategory to move into another category puts the channels there", async () => {
    apply({ op: "removeCategory", name: SPORTS, channels: "delete" });
    await open();
    await u.click(screen.getByRole("button", { name: "Edit step 1" }));
    await u.selectOptions(screen.getByLabelText(`Channels of ${SPORTS}`), MOVIES);
    expect(ops()).toEqual([{ op: "removeCategory", name: SPORTS, channels: { moveTo: MOVIES } }]);
    const out = useStore.getState().derived.exported!.categories;
    expect(Object.keys(out)).not.toContain(SPORTS);
    const moved = fixture.categories[SPORTS]!.map((c) => c.name);
    const names = out[MOVIES]!.map((c) => c.name);
    for (const n of moved) expect(names).toContain(n);
  });

  it("the removeCategory select offers current names: a renamed category, not its old name", async () => {
    apply(
      { op: "renameCategory", from: MOVIES, to: "Films" },
      { op: "removeCategory", name: SPORTS, channels: "delete" },
    );
    await open();
    await u.click(screen.getByRole("button", { name: "Edit step 2" }));
    const select = screen.getByLabelText(`Channels of ${SPORTS}`);
    const options = within(select).getAllByRole("option").map((o) => o.textContent);
    expect(options).toContain("Films");
    expect(options).not.toContain(MOVIES);
  });

  it("editing a rename to a duplicate name shows the error and changes nothing", async () => {
    apply({ op: "renameCategory", from: NEWS, to: "Headlines" });
    await open();
    await u.click(screen.getByRole("button", { name: "Edit step 1" }));
    const input = screen.getByLabelText("New name for step 1");
    await u.clear(input);
    await u.type(input, `${MOVIES}{Enter}`);
    expect(within(panel()).getByRole("alert")).toHaveTextContent("A category with this name already exists");
    expect(ops()).toEqual([{ op: "renameCategory", from: NEWS, to: "Headlines" }]);
  });

  it("editing a rename to a new name replaces the op", async () => {
    apply({ op: "renameCategory", from: NEWS, to: "Headlines" });
    await open();
    await u.click(screen.getByRole("button", { name: "Edit step 1" }));
    const input = screen.getByLabelText("New name for step 1");
    await u.clear(input);
    await u.type(input, "Top{Enter}");
    expect(ops()).toEqual([{ op: "renameCategory", from: NEWS, to: "Top" }]);
  });

  it("shows 50 rows of 60 ops, then all after Show all 60", async () => {
    const list: Op[] = [];
    for (let i = 0; i < 60; i++) list.push({ op: "moveCategory", name: NEWS, index: i % 2 });
    apply(...list);
    await open();
    expect(rows()).toHaveLength(50);
    await u.click(within(panel()).getByRole("button", { name: "Show all 60" }));
    expect(rows()).toHaveLength(60);
  });
});
