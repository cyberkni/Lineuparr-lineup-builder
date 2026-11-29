import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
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
const fixture = JSON.parse(lineuparrFileText(FILE)!) as Lineup;
const cats = Object.keys(fixture.categories);
const [NEWS, SPORTS, REGIONAL, MOVIES] = [cats[0]!, cats[1]!, cats[2]!, cats[3]!];
const newsRows = fixture.categories[NEWS]!;
const [N0, N1, N2] = [newsRows[0]!, newsRows[1]!, newsRows[2]!];
const ORIGINAL_ACTIONS = (() => {
  const { applyOp, applyOps } = useStore.getState();
  return { applyOp, applyOps };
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

/** Spies that still call through. applyOp wraps the original batch so each op is seen once. */
function spy() {
  const applyOp = vi.fn((op: Op) => ORIGINAL_ACTIONS.applyOps([op]));
  const applyOps = vi.fn(ORIGINAL_ACTIONS.applyOps);
  useStore.setState({ applyOp, applyOps });
  return { applyOp, applyOps };
}

// jsdom has no layout. Stack every category section and row, in document order, 40px apart so
// dnd-kit's keyboard sensor has distinct positions to step through.
const SELECTOR = '[data-testid^="category-"], [data-testid^="channel-"]';
function mockLayout(): void {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const i = [...document.querySelectorAll(SELECTOR)].indexOf(this);
    const top = i < 0 ? 0 : i * 40;
    return {
      top,
      bottom: top + 30,
      left: 0,
      right: 200,
      width: 200,
      height: 30,
      x: 0,
      y: top,
      toJSON: () => ({}),
    };
  });
  HTMLElement.prototype.scrollIntoView = vi.fn();
}

const row = (cat: string, name: string): HTMLElement =>
  screen.getByTestId(`channel-${cat}-${name}`);
const section = (cat: string): HTMLElement => screen.getByTestId(`category-${cat}`);
const handle = (name: string): HTMLElement => screen.getByRole("button", { name: `Drag ${name}` });
const tick = (): Promise<void> => act(async () => {});
const names = (): string[] =>
  screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent ?? "");
const ch = (cat: string, c: { name: string; number?: string | number }) => ({
  cat,
  name: c.name,
  number: c.number,
});

let u: ReturnType<typeof userEvent.setup>;

/** Lift with Space, press ArrowDown/Up `steps` times, leave the drag open. */
async function lift(el: HTMLElement, steps: number): Promise<void> {
  act(() => el.focus());
  await u.keyboard(" ");
  await tick();
  for (let i = 0; i < Math.abs(steps); i++) {
    await u.keyboard(steps > 0 ? "{ArrowDown}" : "{ArrowUp}");
    await tick();
  }
}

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
  setLatestSha("dnd");
  setRawOverride("dnd", `Lineuparr/${FILE}`, fixture);
  await useStore.getState().startFromBase(ref);
  mockLayout();
  render(<LineupBoard />);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useStore.setState(ORIGINAL_ACTIONS);
  resetStore();
  resetOverrides();
  vi.unstubAllGlobals();
});

describe("selection", () => {
  it("click, shift and ctrl select rows; BulkBar shows from two; Esc clears", async () => {
    const bar = screen.getByTestId("BulkBar");
    expect(bar).toBeInTheDocument();
    expect(bar).toBeEmptyDOMElement();
    expect(bar).toHaveAttribute("hidden");

    await u.click(row(NEWS, N0.name));
    expect(row(NEWS, N0.name)).toHaveAttribute("data-selected", "true");
    expect(row(NEWS, N1.name)).toHaveAttribute("data-selected", "false");
    expect(bar).toHaveAttribute("hidden");

    await u.keyboard("{Shift>}");
    await u.click(row(NEWS, N2.name));
    await u.keyboard("{/Shift}");
    for (const c of [N0, N1, N2]) {
      expect(row(NEWS, c.name)).toHaveAttribute("data-selected", "true");
    }
    expect(bar).not.toHaveAttribute("hidden");
    expect(within(bar).getByText("3 selected")).toBeInTheDocument();

    await u.keyboard("{Control>}");
    await u.click(row(NEWS, N1.name));
    await u.keyboard("{/Control}");
    expect(row(NEWS, N1.name)).toHaveAttribute("data-selected", "false");
    expect(within(bar).getByText("2 selected")).toBeInTheDocument();

    await u.keyboard("{Escape}");
    expect(row(NEWS, N0.name)).toHaveAttribute("data-selected", "false");
    expect(bar).toHaveAttribute("hidden");
  });

  it("clicking a menu button does not change the selection", async () => {
    await u.click(row(NEWS, N0.name));
    await u.click(screen.getByTestId(`menu-${NEWS}-${N1.name}`));
    expect(row(NEWS, N1.name)).toHaveAttribute("data-selected", "false");
    expect(row(NEWS, N0.name)).toHaveAttribute("data-selected", "true");
  });
});

describe("keyboard drag and drop", () => {
  it("moves a row to another category: one moveChannel, with drag and drop markers", async () => {
    const { applyOp } = spy();
    await u.click(screen.getByRole("button", { name: `Collapse ${SPORTS}` }));
    await waitFor(() => expect(row(NEWS, N0.name)).toHaveAttribute("data-dragging", "false"));
    await waitFor(() => expect(section(SPORTS)).not.toHaveAttribute("data-drop"));

    await lift(handle(N0.name), newsRows.length);
    await waitFor(() => expect(row(NEWS, N0.name)).toHaveAttribute("data-dragging", "true"));
    await waitFor(() => expect(section(SPORTS)).toHaveAttribute("data-drop", "ok"));
    expect(applyOp).not.toHaveBeenCalled();

    await u.keyboard(" ");
    await tick();
    await waitFor(() => expect(applyOp).toHaveBeenCalledTimes(1));
    expect(applyOp).toHaveBeenCalledWith({
      op: "moveChannel",
      ch: ch(NEWS, N0),
      to: SPORTS,
    });
    expect(useStore.getState().derived.lineup.categories[1]!.channels.at(-1)!.name).toBe(N0.name);
    expect(useStore.getState().derived.lineup.categories[0]!.channels).toHaveLength(
      newsRows.length - 1,
    );
    await waitFor(() => expect(section(SPORTS)).not.toHaveAttribute("data-drop"));
  });

  it("Alt held at the drop copies instead of moving", async () => {
    const { applyOp } = spy();
    await u.click(screen.getByRole("button", { name: `Collapse ${SPORTS}` }));
    await lift(handle(N0.name), newsRows.length);
    await u.keyboard("{Alt>}{ }{/Alt}");
    await tick();
    await waitFor(() => expect(applyOp).toHaveBeenCalledTimes(1));
    expect(applyOp).toHaveBeenCalledWith({
      op: "copyChannel",
      ch: ch(NEWS, N0),
      to: SPORTS,
    });
    const lineup = useStore.getState().derived.lineup.categories;
    expect(lineup[0]!.channels).toHaveLength(newsRows.length);
    expect(lineup[1]!.channels.at(-1)!.name).toBe(N0.name);
  });

  it("reorders within a category with one reorderChannel at the target index", async () => {
    const { applyOp } = spy();
    await lift(handle(N0.name), 2);
    await waitFor(() => expect(section(NEWS)).toHaveAttribute("data-drop", "ok"));
    await u.keyboard(" ");
    await tick();
    await waitFor(() => expect(applyOp).toHaveBeenCalledTimes(1));
    expect(applyOp).toHaveBeenCalledWith({ op: "reorderChannel", ch: ch(NEWS, N0), index: 2 });
    expect(
      useStore
        .getState()
        .derived.lineup.categories[0]!.channels.slice(0, 3)
        .map((c) => c.name),
    ).toEqual([N1.name, N2.name, N0.name]);
  });

  it("dropping a row where it started emits nothing; Esc cancels", async () => {
    const { applyOp, applyOps } = spy();
    await lift(handle(N0.name), 0);
    await u.keyboard(" ");
    await tick();
    await lift(handle(N0.name), 1);
    await u.keyboard("{Escape}");
    await tick();
    expect(applyOp).not.toHaveBeenCalled();
    expect(applyOps).not.toHaveBeenCalled();
    await waitFor(() => expect(row(NEWS, N0.name)).toHaveAttribute("data-dragging", "false"));
  });

  it("reorders a category header with one moveCategory", async () => {
    const { applyOp } = spy();
    const handleOf = screen.getByRole("button", { name: `Drag category ${NEWS}` });
    await lift(handleOf, 0);
    // Collapse nothing: category targets are the sections, listed in order.
    await u.keyboard("{ArrowDown}");
    await tick();
    await waitFor(() => expect(section(NEWS)).toHaveAttribute("data-dragging", "true"));
    await waitFor(() => expect(section(SPORTS)).toHaveAttribute("data-drop", "ok"));
    await u.keyboard(" ");
    await tick();
    await waitFor(() => expect(applyOp).toHaveBeenCalledTimes(1));
    expect(applyOp).toHaveBeenCalledWith({ op: "moveCategory", name: NEWS, index: 1 });
    expect(names().slice(0, 3)).toEqual([SPORTS, NEWS, REGIONAL]);
  });

  it("refuses a drop onto a category that already has that name and emits nothing", async () => {
    useStore.getState().applyOp({ op: "copyChannel", ch: ch(NEWS, N0), to: SPORTS });
    const { applyOp, applyOps } = spy();
    await u.click(screen.getByRole("button", { name: `Collapse ${SPORTS}` }));
    await lift(handle(N0.name), newsRows.length);
    await waitFor(() => expect(section(SPORTS)).toHaveAttribute("data-drop", "refused"));
    await u.keyboard(" ");
    await tick();
    expect(applyOp).not.toHaveBeenCalled();
    expect(applyOps).not.toHaveBeenCalled();
    await waitFor(() => expect(section(SPORTS)).not.toHaveAttribute("data-drop"));
    await waitFor(() => expect(row(NEWS, N0.name)).toHaveAttribute("data-dragging", "false"));
  });

  it("dragging a selected row drags the whole selection as one batch", async () => {
    const { applyOp, applyOps } = spy();
    await u.click(row(NEWS, N0.name));
    await u.keyboard("{Control>}");
    await u.click(row(NEWS, N1.name));
    await u.keyboard("{/Control}");
    await u.click(screen.getByRole("button", { name: `Collapse ${MOVIES}` }));
    await u.click(screen.getByRole("button", { name: `Collapse ${SPORTS}` }));
    await u.click(screen.getByRole("button", { name: `Collapse ${REGIONAL}` }));
    await lift(handle(N0.name), newsRows.length + 2);
    await waitFor(() => expect(row(NEWS, N1.name)).toHaveAttribute("data-dragging", "true"));
    await waitFor(() => expect(section(MOVIES)).toHaveAttribute("data-drop", "ok"));
    await u.keyboard(" ");
    await tick();
    await waitFor(() => expect(applyOp).toHaveBeenCalledTimes(0));
    await waitFor(() => expect(applyOps).toHaveBeenCalledTimes(1));
    expect(applyOps.mock.calls[0]![0]).toEqual([
      { op: "moveChannel", ch: ch(NEWS, N0), to: MOVIES },
      { op: "moveChannel", ch: ch(NEWS, N1), to: MOVIES },
    ]);
  });
});

describe("region categories", () => {
  it("have no drag handles on the header or rows", async () => {
    act(() => useStore.getState().addRegion("07036"));
    await waitFor(() => expect(screen.getByTestId(/^category-.*Local|^category-📍/)).toBeTruthy());
    const region = document.querySelector('[data-region="true"]') as HTMLElement;
    expect(region).not.toBeNull();
    expect(within(region).queryAllByRole("button", { name: /^Drag/ })).toHaveLength(0);
    const rows = region.querySelectorAll("li");
    expect(rows.length).toBeGreaterThan(0);
    for (const li of rows) {
      expect(li).toHaveAttribute("data-selected", "false");
      await u.click(li);
      expect(li).toHaveAttribute("data-selected", "false");
    }
    expect(screen.getAllByRole("button", { name: /^Drag category/ })).toHaveLength(cats.length);
  });
});

describe("BulkBar", () => {
  it("Move to… moves three selected rows as one batch and one undo step", async () => {
    const { applyOp, applyOps } = spy();
    await u.click(row(NEWS, N0.name));
    await u.keyboard("{Shift>}");
    await u.click(row(NEWS, N2.name));
    await u.keyboard("{/Shift}");
    const bar = screen.getByTestId("BulkBar");
    await u.click(within(bar).getByRole("button", { name: "Move to…" }));
    await u.click(within(bar).getByRole("menuitem", { name: MOVIES }));
    expect(applyOp).not.toHaveBeenCalled();
    await waitFor(() => expect(applyOps).toHaveBeenCalledTimes(1));
    expect(applyOps.mock.calls[0]![0]).toEqual(
      [N0, N1, N2].map((c) => ({ op: "moveChannel", ch: ch(NEWS, c), to: MOVIES })),
    );
    const moved = (): number =>
      useStore.getState().derived.lineup.categories.find((c) => c.name === MOVIES)!.channels.length;
    const before = fixture.categories[MOVIES]!.length;
    expect(moved()).toBe(before + 3);
    expect(bar).toHaveAttribute("hidden");

    act(() => useStore.getState().undo());
    expect(moved()).toBe(before);
    expect(useStore.getState().canUndo).toBe(false);
    expect(useStore.getState().derived.lineup.categories[0]!.channels).toHaveLength(
      newsRows.length,
    );
  });

  it("Copy to… copies and Remove deletes the selection, each in one batch", async () => {
    const { applyOps } = spy();
    await u.click(row(NEWS, N0.name));
    await u.keyboard("{Control>}");
    await u.click(row(NEWS, N1.name));
    await u.keyboard("{/Control}");
    const bar = screen.getByTestId("BulkBar");
    await u.click(within(bar).getByRole("button", { name: "Copy to…" }));
    await u.click(within(bar).getByRole("menuitem", { name: MOVIES }));
    expect(applyOps.mock.calls[0]![0]).toEqual(
      [N0, N1].map((c) => ({ op: "copyChannel", ch: ch(NEWS, c), to: MOVIES })),
    );

    await u.click(row(NEWS, N0.name));
    await u.keyboard("{Control>}");
    await u.click(row(NEWS, N1.name));
    await u.keyboard("{/Control}");
    await u.click(within(screen.getByTestId("BulkBar")).getByRole("button", { name: "Remove" }));
    expect(applyOps).toHaveBeenCalledTimes(2);
    expect(applyOps.mock.calls[1]![0]).toEqual(
      [N0, N1].map((c) => ({ op: "removeChannel", ch: ch(NEWS, c) })),
    );
    expect(
      useStore.getState().derived.lineup.categories[0]!.channels.map((c) => c.name),
    ).not.toContain(N0.name);
  });

  it("disables targets that already hold a selected name", async () => {
    useStore.getState().applyOp({ op: "copyChannel", ch: ch(NEWS, N1), to: MOVIES });
    await u.click(row(NEWS, N0.name));
    await u.keyboard("{Control>}");
    await u.click(row(NEWS, N1.name));
    await u.keyboard("{/Control}");
    const bar = screen.getByTestId("BulkBar");
    await u.click(within(bar).getByRole("button", { name: "Move to…" }));
    expect(within(bar).getByRole("menuitem", { name: MOVIES })).toBeDisabled();
    expect(within(bar).getByRole("menuitem", { name: SPORTS })).toBeEnabled();
  });
});
