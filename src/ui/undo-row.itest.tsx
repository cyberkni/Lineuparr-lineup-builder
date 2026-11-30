// LB-70: the undo row that replaces a deleted base category (ADR 0002), through the real store.
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clear } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BaseRef, Lineup, Op } from "../core/types.ts";
import { resetStore, setClock, useStore } from "../state/store.ts";
import { lineuparrFileText } from "../test/msw/fixtures.ts";
import { resetOverrides, setLatestSha, setRawOverride } from "../test/msw/handlers.ts";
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
const [NEWS, SPORTS, REGIONAL, MOVIES] = [cats[0]!, cats[1]!, cats[2]!, cats[3]!];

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

const headings = (): string[] =>
  screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent ?? "");
const del = (cat: string) => u.click(screen.getByRole("button", { name: `Delete ${cat}` }));
const undo = (cat: string) => u.click(screen.getByRole("button", { name: `Undo delete ${cat}` }));
const rowEls = (): HTMLElement[] => screen.queryAllByTestId("UndoRow");
const ops = (): Op[] => useStore.getState().recipe?.ops ?? [];

let u: ReturnType<typeof userEvent.setup>;

beforeEach(async () => {
  vi.stubGlobal("localStorage", new MemoryStorage());
  await clear();
  resetStore();
  setClock(() => "2026-03-04");
  u = userEvent.setup();
  setLatestSha("undo-row");
  setRawOverride("undo-row", `Lineuparr/${FILE}`, fixture);
  await useStore.getState().startFromBase(ref);
  render(<LineupBoard />);
});

afterEach(() => {
  cleanup();
  resetStore();
  resetOverrides();
  vi.unstubAllGlobals();
});

describe("UndoRow placement and focus", () => {
  it("renders right after the previous base category", async () => {
    await del(SPORTS);
    const row = screen.getByTestId("UndoRow");
    expect(row.previousElementSibling).toBe(screen.getByTestId(`category-${NEWS}`));
    expect(row.nextElementSibling).toBe(screen.getByTestId(`category-${REGIONAL}`));
  });

  it("renders first when the deleted category was first", async () => {
    await del(NEWS);
    const row = screen.getByTestId("UndoRow");
    expect(row.nextElementSibling).toBe(screen.getByTestId(`category-${SPORTS}`));
    const board = screen.getByTestId("LineupBoard");
    const before = Array.from(board.querySelectorAll('[data-testid^="category-"]')).filter(
      (c) => row.compareDocumentPosition(c) === Node.DOCUMENT_POSITION_PRECEDING,
    );
    expect(before).toEqual([]);
  });

  it("is a polite status region with the count, and focus lands on Undo", async () => {
    await del(SPORTS);
    const row = screen.getByTestId("UndoRow");
    expect(row).toHaveAttribute("role", "status");
    expect(row).toHaveAttribute("aria-live", "polite");
    expect(row).toHaveTextContent(
      `${SPORTS} deleted · ${fixture.categories[SPORTS]!.length} channels`,
    );
    expect(document.activeElement).toBe(
      within(row).getByRole("button", { name: `Undo delete ${SPORTS}` }),
    );
  });
});

describe("UndoRow actions", () => {
  it("Undo after another, unrelated edit restores the category and keeps the other edit", async () => {
    await del(SPORTS);
    act(() => useStore.getState().applyOp({ op: "renameCategory", from: NEWS, to: "Headlines" }));
    await undo(SPORTS);
    expect(headings()).toEqual(cats.map((c) => (c === NEWS ? "Headlines" : c)));
    expect(ops()).toEqual([{ op: "renameCategory", from: NEWS, to: "Headlines" }]);
    expect(rowEls()).toHaveLength(0);
  });

  it("the global undo removes the row", async () => {
    await del(SPORTS);
    expect(rowEls()).toHaveLength(1);
    act(() => useStore.getState().undo());
    expect(rowEls()).toHaveLength(0);
    expect(headings()).toEqual(cats);
  });

  it("two deletes give two rows, and each Undo restores only its own category", async () => {
    await del(SPORTS);
    await del(MOVIES);
    expect(rowEls()).toHaveLength(2);
    await undo(SPORTS);
    expect(rowEls()).toHaveLength(1);
    expect(headings()).toContain(SPORTS);
    expect(headings()).not.toContain(MOVIES);
    expect(ops()).toEqual([{ op: "removeCategory", name: MOVIES, channels: "delete" }]);
    await undo(MOVIES);
    expect(headings()).toEqual(cats);
    expect(ops()).toEqual([]);
  });

  it("Move then back to Delete channels leaves a channels: delete op, and the row stays", async () => {
    await del(SPORTS);
    const select = screen.getByLabelText(`Move channels of ${SPORTS} to`);
    await u.selectOptions(select, MOVIES);
    expect(ops()).toEqual([{ op: "removeCategory", name: SPORTS, channels: { moveTo: MOVIES } }]);
    await u.selectOptions(select, "Delete channels");
    expect(ops()).toEqual([{ op: "removeCategory", name: SPORTS, channels: "delete" }]);
    expect(rowEls()).toHaveLength(1);
    await undo(SPORTS);
    expect(ops()).toEqual([]);
  });

  it("Dismiss removes only the row", async () => {
    await del(SPORTS);
    await u.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(rowEls()).toHaveLength(0);
    expect(headings()).not.toContain(SPORTS);
    expect(ops()).toHaveLength(1);
  });
});

describe("UndoRow lifetime and Remove Spanish", () => {
  it("Remove Spanish with two matches gives two rows; undoing one leaves the other deleted", async () => {
    act(() => useStore.getState().applyOp({ op: "addCategory", name: "Latino Hits" }));
    await u.click(screen.getByTestId("remove-spanish"));
    await u.click(screen.getByRole("button", { name: "Remove 2 categories" }));
    expect(rowEls()).toHaveLength(2);
    const before = ops().length;
    await undo("Latino Hits");
    expect(rowEls()).toHaveLength(1);
    expect(ops()).toHaveLength(before - 1);
    expect(headings()).toContain("Latino Hits");
    expect(headings()).not.toContain("Spanish");
  });

  it("startFromBase clears all rows", async () => {
    await del(SPORTS);
    await del(MOVIES);
    expect(rowEls()).toHaveLength(2);
    await act(() => useStore.getState().startFromBase(ref));
    expect(rowEls()).toHaveLength(0);
  });
});
