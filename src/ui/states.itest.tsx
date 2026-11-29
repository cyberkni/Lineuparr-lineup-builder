import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clear } from "idb-keyval";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BaseRef, Recipe } from "../core/types.ts";
import { URLS } from "../data/sources.ts";
import { resetStore, setClock, useStore } from "../state/store.ts";
import { source } from "../test/msw/fixtures.ts";
import { resetOverrides, setLatestSha, setRawOverride } from "../test/msw/handlers.ts";
import { server } from "../test/msw/server.ts";
import { BasePicker } from "./BasePicker.tsx";
import { LineupBoard } from "./LineupBoard.tsx";
import { RegionsDrawer } from "./RegionsDrawer.tsx";
import { StartScreen } from "./StartScreen.tsx";
import { EmptyState, ErrorState, Loading } from "./states/index.tsx";
import { formatAge, plural } from "./states/format.ts";

const REPO = "PiratesIRC/Dispatcharr-Lineuparr-Plugin";
const FIOS: BaseRef = {
  kind: "repo",
  repo: REPO,
  path: "Lineuparr/US_Verizon-FIOS_lineup.json",
  ref: "main",
};

const recipe: Recipe = {
  schema: "lineup-builder/recipe@1",
  meta: { package: "Mine", fileName: "US_Mine_lineup.json" },
  base: { ...FIOS, sha: source.lineuparrSha },
  ops: [],
  regions: [
    {
      id: "r1",
      zip: "07036",
      category: "Local",
      numberStart: 2000,
      rules: [],
      preferNetwork: {},
      dedupeByNetwork: true,
      includeSubchannels: [],
      excludeStations: [],
    },
  ],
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

const original = useStore.getState();

beforeEach(async () => {
  vi.stubGlobal("localStorage", new MemoryStorage());
  await clear();
  resetStore();
  setClock(() => "2026-03-04");
});

afterEach(() => {
  cleanup();
  useStore.setState({
    init: original.init,
    startFromBase: original.startFromBase,
    reloadData: original.reloadData,
    changeBase: original.changeBase,
  });
  resetStore();
  resetOverrides();
  server.resetHandlers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("shared states", () => {
  it("Loading, EmptyState and ErrorState render their messages", async () => {
    const onRetry = vi.fn();
    render(
      <>
        <Loading />
        <EmptyState title="Nothing here" hint="Add something." />
        <ErrorState message="It broke." hint="Try again." onRetry={onRetry} />
      </>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(screen.getByTestId("EmptyState")).toHaveTextContent("Nothing here");
    expect(screen.getByTestId("EmptyState")).toHaveTextContent("Add something.");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("It broke.");
    expect(alert).toHaveTextContent("Try again.");
    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("plural and formatAge", () => {
    expect(plural(1, "channel")).toBe("1 channel");
    expect(plural(0, "channel")).toBe("0 channels");
    expect(plural(2, "stale op")).toBe("2 stale ops");
    expect(formatAge(0, 30 * 60 * 1000)).toBe("<1 h");
    expect(formatAge(0, 5 * 3600 * 1000)).toBe("5 h");
    expect(formatAge(0, 3 * 24 * 3600 * 1000)).toBe("3 d");
  });
});

describe("start screen", () => {
  it("shows Loading while a base is being fetched", async () => {
    let release: () => void = () => {};
    const startFromBase = vi.fn(() => new Promise<void>((r) => (release = r)));
    useStore.setState({ startFromBase });
    render(<StartScreen />);
    await userEvent.click(await screen.findByRole("button", { name: "US Verizon FIOS" }));
    expect(screen.getByRole("status")).toHaveTextContent("Loading the base lineup…");
    release();
    expect(await screen.findByRole("button", { name: "US Verizon FIOS" })).toBeInTheDocument();
  });

  it("a failed base load shows the error, and Retry starts the same base again", async () => {
    setLatestSha("gone");
    server.use(
      http.get(`${URLS.rawBase}/:sha/Lineuparr/:file`, () => new HttpResponse("nope", { status: 500 })),
    );
    const user = userEvent.setup();
    render(<StartScreen />);
    await user.click(await screen.findByRole("button", { name: "US Verizon FIOS" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("HTTP 500");

    const startFromBase = vi.fn(async () => {});
    useStore.setState({ startFromBase });
    await user.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(startFromBase).toHaveBeenCalledWith(FIOS);
  });

  it("a failed listing offers Retry and Enter a URL instead", async () => {
    server.use(http.get(URLS.githubContents, () => HttpResponse.error()));
    const user = userEvent.setup();
    const prompt = vi.spyOn(window, "prompt").mockReturnValue("https://example.test/x_lineup.json");
    const startFromBase = vi.fn(async () => {});
    useStore.setState({ startFromBase });
    render(<StartScreen />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not list base lineups");
    await user.click(within(alert).getByRole("button", { name: "Enter a URL instead" }));
    expect(startFromBase).toHaveBeenCalledWith({ kind: "url", url: "https://example.test/x_lineup.json" });

    server.resetHandlers();
    await user.click(await within(await screen.findByRole("alert")).findByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "US Verizon FIOS" })).toBeInTheDocument();
    expect(prompt).toHaveBeenCalledTimes(1);
  });
});

describe("base picker", () => {
  it("a failed listing shows the error and the URL fallback", async () => {
    server.use(http.get(URLS.githubContents, () => HttpResponse.error()));
    useStore.setState({ recipe });
    render(<BasePicker />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not list base lineups");
    expect(within(alert).getByRole("button", { name: "Enter a URL instead" })).toBeInTheDocument();
    expect(within(alert).getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("regions drawer", () => {
  it("station data failure shows the error, and Retry calls reloadData", async () => {
    const reloadData = vi.fn(async () => {});
    useStore.setState({
      recipe,
      reloadData,
      iptvError: "Could not reach the network while loading the iptv-org channel list.",
      staticData: { zipDma: {}, dmas: {}, corrections: { stations: {}, networks: {} } as never },
    });
    render(<RegionsDrawer />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Station data failed to load");
    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(reloadData).toHaveBeenCalledTimes(1);
  });

  it("market data failure uses the same retry", async () => {
    const reloadData = vi.fn(async () => {});
    useStore.setState({ recipe, reloadData, staticError: "HTTP 500" });
    render(<RegionsDrawer />);
    expect(screen.getByRole("alert")).toHaveTextContent("Market data failed to load: HTTP 500");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(reloadData).toHaveBeenCalledTimes(1);
  });

  it("shows Loading while the station data is on its way", () => {
    useStore.setState({ recipe });
    render(<RegionsDrawer />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading market data…");
  });

  it("reloadData fills the store again once the network is back", async () => {
    server.use(
      http.get(URLS.iptvChannels, () => HttpResponse.error()),
      http.get(URLS.iptvFeeds, () => HttpResponse.error()),
    );
    useStore.setState({ recipe });
    await useStore.getState().reloadData();
    expect(useStore.getState().iptv).toBeNull();
    expect(useStore.getState().iptvError).toContain("Could not reach the network");

    server.resetHandlers();
    await useStore.getState().reloadData();
    expect(useStore.getState().iptv).not.toBeNull();
    expect(useStore.getState().iptvError).toBeUndefined();
  });

  it("an offline cache shows a non-blocking notice with its age", async () => {
    useStore.setState({
      recipe,
      iptv: {
        channels: [],
        feeds: [],
        fetchedAt: Date.now() - 5 * 3600 * 1000,
        fromCache: true,
        offline: true,
      },
    });
    render(<RegionsDrawer />);
    expect(screen.getByText("Station data is from 5 h ago (offline)")).toBeInTheDocument();
  });
});

describe("board", () => {
  it("an empty lineup shows an empty state and keeps its root", async () => {
    setLatestSha("empty");
    setRawOverride("empty", "Lineuparr/US_Verizon-FIOS_lineup.json", { package: "Empty", categories: {} });
    await useStore.getState().startFromBase(FIOS);
    render(<LineupBoard />);
    expect(screen.getByTestId("LineupBoard")).toBeInTheDocument();
    expect(screen.getByTestId("EmptyState")).toHaveTextContent("no categories");
  });

  it("a category over 150 rows mounts a window of rows, with the count and first rows present", async () => {
    const rows = Array.from({ length: 300 }, (_, i) => ({ name: `Ch ${i}`, number: i + 1 }));
    setLatestSha("big");
    setRawOverride("big", "Lineuparr/US_Verizon-FIOS_lineup.json", {
      package: "Big",
      categories: { Big: rows, Small: [{ name: "One", number: 1 }] },
    });
    await useStore.getState().startFromBase(FIOS);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      top: 0, bottom: 400, left: 0, right: 300, width: 300, height: 400, x: 0, y: 0, toJSON: () => ({}),
    });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 400 });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 300 });
    render(<LineupBoard />);
    await waitFor(() => expect(screen.getByTestId("channel-Big-Ch 0")).toBeInTheDocument());
    const mounted = screen.getByTestId("category-Big").querySelectorAll('li[data-testid^="channel-"]');
    expect(mounted.length).toBeGreaterThan(0);
    expect(mounted.length).toBeLessThan(100);
    expect(screen.queryByTestId("channel-Big-Ch 299")).not.toBeInTheDocument();
    expect(screen.getByTestId("count-Big")).toHaveTextContent("300 channels");
    expect(screen.getByTestId("count-Small")).toHaveTextContent("1 channel");
    expect(screen.getByRole("button", { name: "Drag Ch 0" })).toBeInTheDocument();
    delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
    delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  });
});
