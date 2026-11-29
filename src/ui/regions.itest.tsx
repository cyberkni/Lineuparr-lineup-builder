import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clear } from "idb-keyval";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTOSAVE_KEY, serializeRecipe } from "../core/recipe/io.ts";
import type { Corrections, Recipe } from "../core/types.ts";
import { source } from "../test/msw/fixtures.ts";
import { server } from "../test/msw/server.ts";
import { resetStore, setClock, useStore } from "../state/store.ts";
import { LineupBoard } from "./LineupBoard.tsx";
import { RegionsDrawer } from "./RegionsDrawer.tsx";
import { REPORT_ISSUE_URL } from "./RegionCard.tsx";

const correctionFiles = import.meta.glob<string>("../../public/data/corrections.json", {
  query: "?raw",
  import: "default",
  eager: true,
});
const realCorrections = JSON.parse(Object.values(correctionFiles)[0]!) as Corrections;

const recipe: Recipe = {
  schema: "lineup-builder/recipe@1",
  meta: { package: "Mine", fileName: "US_Mine_lineup.json" },
  base: {
    kind: "repo",
    repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
    path: "Lineuparr/US_Verizon-FIOS_lineup.json",
    ref: "main",
    sha: source.lineuparrSha,
  },
  ops: [],
  regions: [],
  regionPlacement: "end",
};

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
const storage = new MemoryStorage();

const regions = () => useStore.getState().recipe!.regions;
const nyc = () => useStore.getState().derived.regions[0]!;
const rowOf = (callsign: string) => screen.getByRole("row", { name: new RegExp(`^\\S*\\s*${callsign}\\b`) });

async function openApp(): Promise<void> {
  storage.setItem(AUTOSAVE_KEY, serializeRecipe(recipe));
  await useStore.getState().init({ search: "" });
}

async function addNyc(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole("button", { name: "+ Add region" }));
  await user.type(screen.getByLabelText("Zip code"), "07036");
  expect(screen.getByTestId("ZipResult")).toHaveTextContent("New York (501)");
  await user.click(screen.getByRole("button", { name: "Confirm" }));
}

beforeEach(async () => {
  vi.stubGlobal("localStorage", storage);
  storage.clear();
  await clear();
  resetStore();
  setClock(() => "2026-03-04");
  server.use(http.get("*/data/corrections.json", () => HttpResponse.json(realCorrections)));
});

afterEach(() => {
  cleanup();
  resetStore();
  vi.unstubAllGlobals();
});

describe("RegionsDrawer", () => {
  it("renders with only a recipe set and no loaded data", () => {
    useStore.setState({ recipe });
    render(<RegionsDrawer />);
    expect(screen.getByTestId("RegionsDrawer")).toBeInTheDocument();
  });

  it("shows a loading state while station data is not loaded", () => {
    useStore.setState({ recipe: { ...recipe, regions: [{ ...regionDefaults("r1", "07036") }] } });
    render(<RegionsDrawer />);
    expect(screen.getByText("Loading market data…")).toBeInTheDocument();
  });

  it("adds 07036, applies No Spanish, and shows rule exclusions", async () => {
    const user = userEvent.setup();
    await openApp();
    render(<RegionsDrawer />);
    await addNyc(user);

    const card = screen.getByTestId("RegionCard");
    expect(within(card).getByRole("heading", { name: "New York (501)" })).toBeInTheDocument();
    expect(regions()).toHaveLength(1);
    expect(within(card).getByText("Report missing station")).toHaveAttribute(
      "href",
      expect.stringContaining(REPORT_ISSUE_URL),
    );

    await user.click(within(card).getByRole("button", { name: "No Spanish" }));
    expect(regions()[0]!.rules.length).toBeGreaterThan(0);
    expect(nyc().rows.find((r) => r.station.callsign === "WNJU")!.status).toEqual({
      kind: "excluded",
      reason: { by: "rule", ruleIndex: 0 },
    });
    expect(within(rowOf("WNJU")).getByText("excluded: rule 1")).toBeInTheDocument();
    expect(within(rowOf("WABC")).getByText("kept")).toBeInTheDocument();
  });

  it("writes preferNetwork from the PBS radio group", async () => {
    const user = userEvent.setup();
    await openApp();
    useStore.getState().addRegion("07036");
    render(<RegionsDrawer />);

    await user.click(screen.getByRole("radio", { name: "Prefer WNET for PBS" }));
    expect(regions()[0]!.preferNetwork).toEqual({ PBS: "WNET" });
    expect(within(rowOf("WNJB")).getByText("excluded: dedupe → WNET")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Prefer WNJB for PBS" }));
    expect(regions()[0]!.preferNetwork).toEqual({ PBS: "WNJB" });
    expect(within(rowOf("WNET")).getByText("excluded: dedupe → WNJB")).toBeInTheDocument();
  });

  it("unchecking WWOR excludes it manually; re-checking restores it", async () => {
    const user = userEvent.setup();
    await openApp();
    useStore.getState().addRegion("07036");
    render(<RegionsDrawer />);

    await user.click(screen.getByRole("checkbox", { name: "Include WWOR" }));
    expect(regions()[0]!.excludeStations).toContain("WWOR");
    expect(within(rowOf("WWOR")).getByText("excluded: manual")).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Include WWOR" }));
    expect(regions()[0]!.excludeStations).not.toContain("WWOR");
    expect(within(rowOf("WWOR")).getByText("kept")).toBeInTheDocument();
  });

  it("opts in a WPIX subchannel and the exported lineup gets it", async () => {
    const user = userEvent.setup();
    await openApp();
    useStore.getState().addRegion("07036");
    render(
      <>
        <LineupBoard />
        <RegionsDrawer />
      </>,
    );
    const boardRow = () =>
      screen.queryByTestId(`channel-${regions()[0]!.category}-WPIX Antenna TV`);

    const names = () =>
      Object.values(useStore.getState().derived.exported!.categories)
        .flat()
        .map((c) => c.name);
    expect(names()).not.toContain("WPIX Antenna TV");
    expect(boardRow()).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Subchannels of WPIX" }));
    await user.click(screen.getByRole("checkbox", { name: "WPIX Antenna TV" }));
    expect(regions()[0]!.includeSubchannels).toContain("WPIX/AntennaTV.us");
    expect(names()).toContain("WPIX Antenna TV");
    expect(boardRow()).toBeInTheDocument();
  });

  it("offers a market override for an unknown zip", async () => {
    const user = userEvent.setup();
    await openApp();
    render(<RegionsDrawer />);

    await user.click(screen.getByRole("button", { name: "+ Add region" }));
    await user.type(screen.getByLabelText("Zip code"), "99999");
    expect(screen.getByText("Unknown zip code")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Override market"), "501");
    await user.click(screen.getByRole("button", { name: "Confirm" }));

    expect(regions()[0]!.dmaOverride).toBe(501);
    const card = screen.getByTestId("RegionCard");
    expect(within(card).getByRole("heading", { name: "New York (501)" })).toBeInTheDocument();
  });

  it("warns on both cards when number blocks overlap", async () => {
    await openApp();
    useStore.getState().addRegion("07036");
    useStore.getState().addRegion("07036");
    const [a, b] = regions();
    useStore.getState().updateRegion(b!.id, { numberStart: a!.numberStart });
    render(<RegionsDrawer />);

    const cards = screen.getAllByTestId("RegionCard");
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(within(card).getByRole("alert")).toHaveTextContent(/Numbers \d+–\d+ overlap /);
    }
  });

  it("reorders regions with the up and down buttons", async () => {
    const user = userEvent.setup();
    await openApp();
    useStore.getState().addRegion("07036");
    useStore.getState().addRegion("80205");
    const [a, b] = regions() as [Recipe["regions"][number], Recipe["regions"][number]];
    const orig = useStore.getState().moveRegion;
    const moveRegion = vi.fn(orig);
    useStore.setState({ moveRegion });
    render(<RegionsDrawer />);

    const titles = () => screen.getAllByTestId("RegionCard").map((c) => c.getAttribute("aria-label"));
    expect(titles()).toEqual([`Region ${a.category}`, `Region ${b.category}`]);
    expect(screen.getByRole("button", { name: `Move ${a.category} up` })).toBeDisabled();
    expect(screen.getByRole("button", { name: `Move ${a.category} down` })).toBeEnabled();
    expect(screen.getByRole("button", { name: `Move ${b.category} up` })).toBeEnabled();
    expect(screen.getByRole("button", { name: `Move ${b.category} down` })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: `Move ${a.category} down` }));
    expect(moveRegion.mock.calls).toEqual([[a.id, 1]]);
    expect(regions().map((r) => r.id)).toEqual([b.id, a.id]);
    expect(titles()).toEqual([`Region ${b.category}`, `Region ${a.category}`]);

    useStore.getState().undo();
    expect(regions().map((r) => r.id)).toEqual([a.id, b.id]);
    expect(await screen.findAllByTestId("RegionCard")).toHaveLength(2);
    expect(titles()).toEqual([`Region ${a.category}`, `Region ${b.category}`]);
  });

  it("shows the cached-data notice when offline", async () => {
    await openApp();
    useStore.getState().addRegion("07036");
    const iptv = useStore.getState().iptv!;
    useStore.setState({ iptv: { ...iptv, offline: true, fetchedAt: Date.now() - 3 * 24 * 3600 * 1000 } });
    render(<RegionsDrawer />);
    expect(screen.getByText("Station data is from 3 d ago (offline)")).toBeInTheDocument();
  });

  it("sets region placement", async () => {
    const user = userEvent.setup();
    await openApp();
    render(<RegionsDrawer />);
    const first = useStore.getState().derived.lineup.categories[0]!.name;
    await user.selectOptions(screen.getByLabelText("Placement"), `after:${first}`);
    expect(useStore.getState().recipe!.regionPlacement).toEqual({ after: first });
  });
});

function regionDefaults(id: string, zip: string) {
  return {
    id,
    zip,
    category: "Local",
    numberStart: 2000,
    rules: [],
    preferNetwork: {},
    dedupeByNetwork: true,
    includeSubchannels: [],
    excludeStations: [],
  };
}
