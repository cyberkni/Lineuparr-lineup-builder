import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clear } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseRecipe, serializeRecipe } from "../core/recipe/io.ts";
import type { BaseRef, Lineup, Op, Recipe } from "../core/types.ts";
import { EMPTY_DERIVED } from "../state/derive.ts";
import { resetStore, setClock, useStore } from "../state/store.ts";
import { lineuparrFileText, source } from "../test/msw/fixtures.ts";
import { setLatestSha } from "../test/msw/handlers.ts";
import { BaseUpdatedBanner } from "./BaseUpdatedBanner.tsx";
import { NeedsAttention } from "./NeedsAttention.tsx";
import { StartScreen } from "./StartScreen.tsx";
import { StatusChips } from "./StatusChips.tsx";

const FILE = "US_Verizon-FIOS_lineup.json";
const REPO = "PiratesIRC/Dispatcharr-Lineuparr-Plugin";
const SHA = source.lineuparrSha;
const OLD = "a".repeat(40);
const NEW = "b".repeat(40);

const repo = (sha?: string): BaseRef => ({
  kind: "repo",
  repo: REPO,
  path: `Lineuparr/${FILE}`,
  ref: "main",
  ...(sha ? { sha } : {}),
});

const fixture = JSON.parse(lineuparrFileText(FILE)!) as Lineup;
const firstCat = Object.keys(fixture.categories)[0]!;
const firstChannel = fixture.categories[firstCat]![0]!;

const recipeOf = (over: Partial<Recipe> = {}): Recipe => ({
  schema: "lineup-builder/recipe@1",
  meta: { package: "Mine", fileName: "US_Mine-Custom_lineup.json" },
  base: repo(SHA),
  ops: [],
  regions: [],
  regionPlacement: "end",
  ...over,
});

/** Two ops whose targets do not exist in the base, so both are stale. */
const STALE_OPS: Op[] = [
  { op: "removeChannel", ch: { cat: "Nope", name: "ESPN" } },
  { op: "renameCategory", from: "Nope", to: "Other" },
];

/** Load a recipe through the real store path (base fetched, derive run). */
async function importRecipe(recipe: Recipe): Promise<void> {
  const r = await useStore.getState().importRecipe(serializeRecipe(recipe));
  if (!r.ok) throw new Error(r.error);
}

const real = useStore.getState();

beforeEach(async () => {
  await clear();
  resetStore();
  setClock(() => "2026-03-04");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useStore.setState({
    init: real.init,
    startFromBase: real.startFromBase,
    importRecipe: real.importRecipe,
  });
  resetStore();
});

describe("StartScreen", () => {
  it("shows Loading while the store loads", () => {
    useStore.setState({ status: "loading" });
    render(<StartScreen />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByText("Start from a base lineup")).not.toBeInTheDocument();
  });

  it("shows the error and a Start over button that calls init", async () => {
    const init = vi.fn(async () => {});
    useStore.setState({ status: "error", error: "Could not read the recipe.", init });
    render(<StartScreen />);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not read the recipe.");
    await userEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(init).toHaveBeenCalledWith({ search: "" });
  });

  it("starts from the base lineup that was clicked", async () => {
    const startFromBase = vi.fn(async () => {});
    useStore.setState({ startFromBase });
    render(<StartScreen />);
    await userEvent.click(await screen.findByRole("button", { name: "US Verizon FIOS" }));
    expect(startFromBase).toHaveBeenCalledWith({
      kind: "repo",
      repo: REPO,
      path: `Lineuparr/${FILE}`,
      ref: "main",
    });
  });

  it("shows the import error and leaves the store unchanged", async () => {
    const expected = parseRecipe("not json");
    if (expected.ok) throw new Error("expected a parse error");
    render(<StartScreen />);
    const input = screen.getByLabelText("Recipe file");
    fireEvent.change(input, { target: { files: [new File(["not json"], "r.json")] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(expected.error);
    expect(useStore.getState().recipe).toBeNull();
  });
});

describe("BaseUpdatedBanner", () => {
  it("is hidden when the pinned and latest shas are equal", () => {
    useStore.setState({ recipe: recipeOf({ base: repo(SHA) }), latestSha: SHA });
    render(<BaseUpdatedBanner />);
    expect(screen.getByTestId("BaseUpdatedBanner")).toBeEmptyDOMElement();
  });

  it("is hidden when there is no latest sha", () => {
    useStore.setState({ recipe: recipeOf({ base: repo(SHA) }) });
    render(<BaseUpdatedBanner />);
    expect(screen.getByTestId("BaseUpdatedBanner")).toBeEmptyDOMElement();
  });

  it("shows short shas and the stale count after a real upstream change", async () => {
    setLatestSha(NEW);
    await importRecipe(recipeOf({ base: repo(OLD), ops: STALE_OPS }));
    expect(useStore.getState().latestSha).toBe(NEW);
    expect(useStore.getState().derived.stale).toHaveLength(2);

    render(<BaseUpdatedBanner />);
    const banner = screen.getByTestId("BaseUpdatedBanner");
    expect(banner).toHaveTextContent("The base lineup changed upstream (aaaaaaa → bbbbbbb).");
    expect(banner).toHaveTextContent("Your edits were replayed on the new version.");
    expect(banner).toHaveTextContent("2 edits need attention.");
  });

  it("Keep new version re-pins the base to the latest sha", async () => {
    setLatestSha(NEW);
    await importRecipe(recipeOf({ base: repo(OLD) }));
    render(<BaseUpdatedBanner />);
    await userEvent.click(screen.getByRole("button", { name: "Keep new version" }));
    await waitFor(() => expect(useStore.getState().latestSha).toBeUndefined());
    expect(useStore.getState().recipe?.base).toEqual(repo(NEW));
    expect(screen.getByTestId("BaseUpdatedBanner")).toBeEmptyDOMElement();
  });

  it("Use my pinned version keeps the pinned sha and clears the banner", async () => {
    setLatestSha(NEW);
    await importRecipe(recipeOf({ base: repo(OLD) }));
    render(<BaseUpdatedBanner />);
    await userEvent.click(screen.getByRole("button", { name: "Use my pinned version" }));
    await waitFor(() => expect(useStore.getState().latestSha).toBeUndefined());
    expect(useStore.getState().recipe?.base).toEqual(repo(OLD));
    expect(useStore.getState().baseSha).toBe(OLD);
    expect(screen.getByTestId("BaseUpdatedBanner")).toBeEmptyDOMElement();
  });
});

describe("NeedsAttention", () => {
  it("is hidden when no op is stale", () => {
    render(<NeedsAttention />);
    expect(screen.getByTestId("NeedsAttention")).toBeEmptyDOMElement();
  });

  it("describes each op type", () => {
    const ops: Op[] = [
      { op: "addCategory", name: "Gone" },
      { op: "renameCategory", from: "Gone", to: "Gone2" },
      { op: "removeCategory", name: "Gone", channels: "delete" },
      { op: "moveCategory", name: "Gone", index: 0 },
      { op: "moveChannel", ch: { cat: "Sports", name: "ESPN" }, to: "Favorites" },
      { op: "copyChannel", ch: { cat: "Sports", name: "ESPN" }, to: "Favorites" },
      { op: "removeChannel", ch: { cat: "Sports", name: "ESPN" } },
      { op: "reorderChannel", ch: { cat: "Sports", name: "ESPN" }, index: 0 },
    ];
    const stale = ops.map((op, index) => ({ index, op, reason: "missing" }));
    useStore.setState({ recipe: recipeOf({ ops }), derived: { ...EMPTY_DERIVED, stale } });
    render(<NeedsAttention />);
    expect(screen.getByRole("heading", { name: "Needs attention (8)" })).toBeInTheDocument();
    for (const text of [
      'Add category "Gone"',
      'Rename category "Gone" to "Gone2"',
      'Delete category "Gone" and its channels',
      'Move category "Gone" to position 1',
      'Move "ESPN" from Sports to Favorites',
      'Copy "ESPN" from Sports to Favorites',
      'Remove "ESPN" from Sports',
      'Move "ESPN" to position 1 in Sports',
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it("Delete drops the stale op", async () => {
    setLatestSha(SHA);
    await importRecipe(recipeOf({ ops: STALE_OPS }));
    render(<NeedsAttention />);
    expect(screen.getByRole("heading", { name: "Needs attention (2)" })).toBeInTheDocument();
    const [first] = screen.getAllByRole("button", { name: "Delete" });
    await userEvent.click(first!);
    expect(useStore.getState().recipe?.ops).toEqual([STALE_OPS[1]]);
  });

  it("Retarget saves a new op of the same type through retargetStaleOp", async () => {
    await importRecipe(recipeOf({ ops: STALE_OPS }));
    render(<NeedsAttention />);
    const [first] = screen.getAllByRole("button", { name: "Retarget…" });
    await userEvent.click(first!);
    const form = screen.getByRole("button", { name: "Save" }).closest("form")!;
    const scoped = within(form);
    expect(scoped.getByLabelText("Category")).toHaveValue(firstCat);
    await userEvent.click(scoped.getByRole("button", { name: "Save" }));
    expect(useStore.getState().recipe?.ops[0]).toEqual({
      op: "removeChannel",
      ch: { cat: firstCat, name: firstChannel.name, number: firstChannel.number },
    });
    expect(useStore.getState().recipe?.ops[1]).toEqual(STALE_OPS[1]);
  });
});

describe("StatusChips", () => {
  it("is hidden when there is nothing to show", () => {
    render(<StatusChips />);
    expect(screen.getByTestId("StatusChips")).toBeEmptyDOMElement();
  });

  it.each([
    [30 * 60 * 1000, "iptv-org cache <1 h"],
    [3 * 60 * 60 * 1000, "iptv-org cache 3 h"],
    [2 * 24 * 60 * 60 * 1000, "iptv-org cache 2 d"],
  ])("formats a cache age of %i ms as %s", (ageMs, text) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-04T12:00:00Z"));
    useStore.setState({
      iptv: { channels: [], feeds: [], fetchedAt: Date.now() - ageMs, fromCache: false, offline: false },
    });
    render(<StatusChips />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("adds the offline suffix when iptv-org could not be reached", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-04T12:00:00Z"));
    useStore.setState({
      iptv: {
        channels: [],
        feeds: [],
        fetchedAt: Date.now() - 3 * 60 * 60 * 1000,
        fromCache: true,
        offline: true,
      },
    });
    render(<StatusChips />);
    expect(screen.getByText("iptv-org cache 3 h · offline")).toBeInTheDocument();
  });

  it("shows the base and stale chips, and the stale chip scrolls to Needs attention", async () => {
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      setLatestSha(NEW);
      await importRecipe(recipeOf({ base: repo(OLD), ops: STALE_OPS }));
      render(
        <>
          <StatusChips />
          <NeedsAttention />
        </>,
      );
      expect(screen.getByText("Base updated upstream")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "2 stale ops" }));
      expect(scrollIntoView).toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});
