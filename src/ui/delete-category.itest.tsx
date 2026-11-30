// LB-60: the 🗑 Delete button on a base category, end to end through the real store. It must remove the
// category from the board, from the final lineup (derived.exported, what Download writes) and record the
// removal in the exported recipe so a replay removes it again.
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clear } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BaseRef, Channel, Lineup, Op } from "../core/types.ts";
import { resetStore, setClock, useStore } from "../state/store.ts";
import { lineuparrFileText } from "../test/msw/fixtures.ts";
import { resetOverrides } from "../test/msw/handlers.ts";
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
const TODAY = "2026-03-04";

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
const rowsOf = (cat: string): HTMLElement[] =>
  screen.queryAllByTestId((id) => id.startsWith(`channel-${cat}-`));
const exported = (): Lineup => {
  const l = useStore.getState().derived.exported;
  if (!l) throw new Error("no exported lineup");
  return l;
};
const recipeOps = (): Op[] => (JSON.parse(useStore.getState().exportRecipeText()) as { ops: Op[] }).ops;
const names = (chs: Channel[]): string[] => chs.map((c) => c.name);

/** The base's categories minus `cat`, in base order: what the export must keep untouched. */
const othersUnchanged = (cat: string, except: string[] = []): void => {
  const out = exported().categories;
  for (const name of cats) {
    if (name === cat || except.includes(name)) continue;
    expect(names(out[name] ?? []), name).toEqual(names(fixture.categories[name]!));
  }
};

let u: ReturnType<typeof userEvent.setup>;

async function deleteCategory(cat: string, moveTo?: string): Promise<void> {
  await u.click(screen.getByRole("button", { name: `Delete ${cat}` }));
  if (moveTo !== undefined) {
    await u.selectOptions(screen.getByLabelText(`Move channels of ${cat} to`), moveTo);
  }
}

beforeEach(async () => {
  vi.stubGlobal("localStorage", new MemoryStorage());
  await clear();
  resetStore();
  setClock(() => TODAY);
  u = userEvent.setup();
  await useStore.getState().startFromBase(ref);
  render(<LineupBoard />);
});

afterEach(() => {
  cleanup();
  resetStore();
  resetOverrides();
  vi.unstubAllGlobals();
});

describe("Delete (🗑) a base category: delete", () => {
  it("removes the section, its count and its rows from the board", async () => {
    expect(rowsOf(SPORTS).length).toBe(fixture.categories[SPORTS]!.length);
    await deleteCategory(SPORTS);
    expect(screen.queryByTestId(`category-${SPORTS}`)).not.toBeInTheDocument();
    expect(screen.queryByTestId(`count-${SPORTS}`)).not.toBeInTheDocument();
    expect(rowsOf(SPORTS)).toEqual([]);
    expect(headings()).toEqual(cats.filter((c) => c !== SPORTS));
  });

  it("removes it from the final lineup and leaves every other category untouched", async () => {
    await deleteCategory(SPORTS);
    expect(Object.keys(exported().categories)).toEqual(cats.filter((c) => c !== SPORTS));
    othersUnchanged(SPORTS);
  });

  it("records exactly one removeCategory op in the exported recipe", async () => {
    await deleteCategory(SPORTS);
    expect(recipeOps()).toEqual([{ op: "removeCategory", name: SPORTS, channels: "delete" }]);
  });
});

describe("Delete (🗑) a base category, then move its channels from the row", () => {
  it("removes the category and appends its channels to the target, skipping names it already has", async () => {
    await deleteCategory(SPORTS, MOVIES);
    expect(screen.queryByTestId(`category-${SPORTS}`)).not.toBeInTheDocument();

    const target = names(fixture.categories[MOVIES]!);
    const moved = names(fixture.categories[SPORTS]!).filter((n) => !target.includes(n));
    const out = exported().categories;
    expect(Object.keys(out)).toEqual(cats.filter((c) => c !== SPORTS));
    expect(names(out[MOVIES]!)).toEqual([...target, ...moved]);
    for (const n of moved) expect(rowsOf(MOVIES).map((r) => r.dataset.testid)).toContain(`channel-${MOVIES}-${n}`);
    othersUnchanged(SPORTS, [MOVIES]);
  });

  it("records the move target in the exported recipe", async () => {
    await deleteCategory(SPORTS, MOVIES);
    expect(recipeOps()).toEqual([{ op: "removeCategory", name: SPORTS, channels: { moveTo: MOVIES } }]);
  });
});

describe("Delete (🗑): recipe replay, undo from the row, global undo", () => {
  it("replaying the exported recipe in a fresh store rebuilds the same lineup without the category", async () => {
    await deleteCategory(NEWS);
    const before = JSON.stringify(exported());
    const text = useStore.getState().exportRecipeText();

    cleanup();
    resetStore();
    setClock(() => TODAY);
    const result = await useStore.getState().importRecipe(text);
    expect(result).toEqual({ ok: true });
    render(<LineupBoard />);

    expect(screen.queryByTestId(`category-${NEWS}`)).not.toBeInTheDocument();
    expect(JSON.stringify(exported())).toBe(before);
  });

  it("Undo from the row puts the board, the lineup and the recipe back", async () => {
    const before = JSON.stringify(exported());
    await deleteCategory(SPORTS);
    expect(headings()).not.toContain(SPORTS);
    await u.click(screen.getByRole("button", { name: `Undo delete ${SPORTS}` }));
    expect(headings()).toEqual(cats);
    expect(JSON.stringify(exported())).toBe(before);
    expect(recipeOps()).toEqual([]);
    expect(useStore.getState().recipe?.ops).toEqual([]);
    expect(screen.queryByTestId("UndoRow")).not.toBeInTheDocument();
  });

  it("undo restores the category in place and empties the recipe; redo removes it again", async () => {
    const before = JSON.stringify(exported());
    await deleteCategory(SPORTS);
    act(() => useStore.getState().undo());
    expect(headings()).toEqual(cats);
    expect(JSON.stringify(exported())).toBe(before);
    expect(recipeOps()).toEqual([]);

    act(() => useStore.getState().redo());
    expect(headings()).not.toContain(SPORTS);
    expect(recipeOps()).toEqual([{ op: "removeCategory", name: SPORTS, channels: "delete" }]);
  });

  it("deleting a category added in this session leaves no ops: compactOps cancels the pair", async () => {
    act(() => useStore.getState().applyOp({ op: "addCategory", name: "Temp" }));
    expect(headings()).toContain("Temp");
    await deleteCategory("Temp");
    expect(headings()).toEqual(cats);
    expect(useStore.getState().recipe?.ops).toHaveLength(2); // raw history keeps both
    expect(recipeOps()).toEqual([]); // the exported recipe is compacted
    expect(Object.keys(exported().categories)).toEqual(cats);
  });
});
