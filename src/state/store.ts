import { create } from "zustand";
import { toWorking } from "../core/lineup.ts";
import { compactOps } from "../core/recipe/compact.ts";
import { sameOp } from "../core/recipe/locate.ts";
import {
  AUTOSAVE_KEY,
  loadAutosave,
  parseRecipe,
  recipeUrlFromSearch,
  saveAutosave,
  serializeRecipe,
} from "../core/recipe/io.ts";
import { newRegion } from "../core/regions/channels.ts";
import { RECIPE_SCHEMA_ID } from "../core/schemas.ts";
import type { BaseRef, Lineup, Op, Recipe, Region } from "../core/types.ts";
import {
  fetchBase,
  fetchRecipeUrl,
  loadIptv,
  loadStaticData,
} from "../data/sources.ts";
import {
  EMPTY_DERIVED,
  baseNumbersOf,
  createRegionCache,
  deriveState,
  localToday,
  type Derived,
  type IptvState,
  type StaticState,
} from "./derive.ts";

export type { Derived } from "./derive.ts";

export const BACKUP_KEY = `${AUTOSAVE_KEY}:backup`;
export const HISTORY_LIMIT = 100;
export const AUTOSAVE_DELAY_MS = 300;

export type AppState = {
  status: "idle" | "loading" | "ready" | "error";
  error?: string;
  recipe: Recipe | null;
  base: Lineup | null;
  baseSha?: string;
  latestSha?: string;
  iptv: IptvState | null;
  staticData: StaticState | null;
  /** Set when iptv-org data could not be loaded; the board stays usable without regions. */
  iptvError?: string;
  /** Set when the zip/market tables could not be loaded. */
  staticError?: string;
  derived: Derived;
  canUndo: boolean;
  canRedo: boolean;
  // actions
  /** autosave -> ?recipe= -> start screen */
  init(opts?: { search?: string }): Promise<void>;
  startFromBase(ref: BaseRef): Promise<void>;
  /** keep ops + regions, replay on new base */
  changeBase(ref: BaseRef): Promise<void>;
  applyOp(op: Op): void;
  /** batch = one undo step */
  applyOps(ops: Op[]): void;
  undo(): void;
  redo(): void;
  setMeta(patch: Partial<Recipe["meta"]>): void;
  addRegion(zip: string): void;
  updateRegion(id: string, patch: Partial<Region>): void;
  removeRegion(id: string): void;
  /** reorder recipe.regions; one undo step; toIndex clamped */
  moveRegion(id: string, toIndex: number): void;
  setRegionPlacement(p: Recipe["regionPlacement"]): void;
  importRecipe(text: string): Promise<{ ok: true } | { ok: false; error: string }>;
  exportRecipeText(): string;
  /** same as removeOps([index]) */
  dropStaleOp(index: number): void;
  /** same as replaceOp(index, op) */
  retargetStaleOp(index: number, op: Op): void;
  /** remove ops by index as one undo step; out-of-range and duplicate indices are ignored (LB-69) */
  removeOps(indices: number[]): void;
  /** replace recipe.ops[index] as one undo step; no-op when out of range or equal (LB-69) */
  replaceOp(index: number, op: Op): void;
  /** re-pin base.sha to latest */
  acceptBaseUpdate(): Promise<void>;
  /** go back to the pinned sha */
  usePinnedBase(): Promise<void>;
  /** retry loading the iptv-org and market data after a failure (added by LB-52; additive) */
  reloadData(): Promise<void>;
};

// ---- module-level machinery ------------------------------------------------------------------

let clock: () => string = () => localToday();
/** Inject the date used for the exported header (tests). */
export function setClock(fn: () => string): void {
  clock = fn;
}

const regionCache = createRegionCache();
let past: Recipe[] = [];
let future: Recipe[] = [];
let generation = 0;
let autosaveTimer: ReturnType<typeof setTimeout> | undefined;

type Data = {
  recipe: Recipe | null;
  base: Lineup | null;
  baseSha?: string | undefined;
  iptv: IptvState | null;
  staticData: StaticState | null;
};

function derive(d: Data): Derived {
  return deriveState(d, { today: clock(), cache: regionCache });
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Last path segment of a base ref, when it looks like a Lineuparr file name. */
function baseFile(ref: BaseRef): string | null {
  const last = (ref.kind === "repo" ? ref.path : ref.kind === "url" ? ref.url : "")
    .split(/[?#]/)[0]!
    .split("/")
    .pop();
  return last && last.endsWith("_lineup.json") ? last : null;
}

function labelOf(ref: BaseRef, lineup: Lineup): string {
  const file = baseFile(ref);
  if (file) {
    const us = file.indexOf("_");
    return file.slice(us + 1, -"_lineup.json".length).replaceAll("-", " ");
  }
  return lineup.package ?? "Custom";
}

function customFileName(ref: BaseRef, lineup: Lineup): string {
  const file = baseFile(ref);
  if (file) return file.replace(/_lineup\.json$/, "-Custom_lineup.json");
  const slug = (lineup.package ?? "Custom").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `US_${slug || "Custom"}-Custom_lineup.json`;
}

type LoadedBase = { base: Lineup; baseSha?: string; latestSha?: string };

/**
 * Fetch the base for a recipe. Repo bases come at the latest sha so ops replay against upstream; a
 * differing pin is reported as `latestSha`.
 */
async function loadBaseFor(ref: BaseRef): Promise<LoadedBase> {
  if (ref.kind !== "repo") {
    const { lineup } = await fetchBase(ref);
    return { base: lineup };
  }
  const { lineup, sha } = await fetchBase({ ...ref, sha: undefined });
  const pinned = ref.sha;
  if (pinned !== undefined && sha !== undefined && sha !== pinned) {
    return { base: lineup, baseSha: pinned, latestSha: sha };
  }
  return { base: lineup, ...(sha !== undefined ? { baseSha: sha } : {}) };
}

function readStorage(): Storage | undefined {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage;
  } catch {
    return undefined;
  }
}

function backupAutosave(): void {
  try {
    const s = readStorage();
    const raw = s?.getItem(AUTOSAVE_KEY);
    if (s && raw !== null && raw !== undefined) s.setItem(BACKUP_KEY, raw);
  } catch {
    // Storage may be blocked; the backup is best-effort.
  }
}

/** Ops compacted against the current base, for saving and export. */
function compacted(recipe: Recipe, base: Lineup | null): Recipe {
  return base ? { ...recipe, ops: compactOps(toWorking(base), recipe.ops) } : recipe;
}

export const useStore = create<AppState>()((set, get) => {
  /** Apply a patch and re-derive; history flags always match the stacks. */
  const commit = (patch: Partial<AppState>): void => {
    set((s) => {
      const next = { ...s, ...patch };
      return {
        ...patch,
        derived: derive(next),
        canUndo: past.length > 0,
        canRedo: future.length > 0,
      };
    });
  };

  /** Replace the recipe as one undo step. No-op when nothing changed. */
  const change = (next: Recipe, extra: Partial<AppState> = {}): void => {
    const prev = get().recipe;
    if (!prev || sameJson(prev, next)) return;
    past.push(prev);
    if (past.length > HISTORY_LIMIT) past.shift();
    future = [];
    commit({ recipe: next, ...extra });
  };

  const loadData = async (gen: number): Promise<void> => {
    const [iptv, staticData] = await Promise.allSettled([loadIptv(), loadStaticData()]);
    if (gen !== generation) return;
    const patch: Partial<AppState> = {};
    if (iptv.status === "fulfilled") {
      patch.iptv = iptv.value;
      patch.iptvError = undefined;
    } else {
      patch.iptvError = message(iptv.reason);
    }
    if (staticData.status === "fulfilled") {
      patch.staticData = staticData.value;
      patch.staticError = undefined;
    } else {
      patch.staticError = message(staticData.reason);
    }
    commit(patch);
  };

  /** Install a recipe + freshly fetched base, then load the region data. */
  const open = async (recipe: Recipe, loaded: LoadedBase, gen: number): Promise<void> => {
    commit({
      status: "ready",
      recipe,
      base: loaded.base,
      baseSha: loaded.baseSha,
      latestSha: loaded.latestSha,
      error: undefined,
    });
    if (!get().iptv || !get().staticData) await loadData(gen);
  };

  /** After undo/redo to a recipe with a different base, bring the fetched base back in step. */
  const resync = async (from: Recipe, to: Recipe): Promise<void> => {
    if (sameJson(from.base, to.base)) return;
    const gen = ++generation;
    try {
      const loaded = await loadBaseFor(to.base);
      if (gen !== generation || get().recipe !== to) return;
      commit({ base: loaded.base, baseSha: loaded.baseSha, latestSha: loaded.latestSha });
    } catch (e) {
      if (gen === generation) commit({ error: message(e) });
    }
  };

  const step = (from: Recipe[], to: Recipe[]): void => {
    const cur = get().recipe;
    const target = from.pop();
    if (!cur || !target) return;
    to.push(cur);
    commit({ recipe: target });
    void resync(cur, target);
  };

  return {
    status: "idle",
    recipe: null,
    base: null,
    iptv: null,
    staticData: null,
    derived: EMPTY_DERIVED,
    canUndo: false,
    canRedo: false,

    async init(opts) {
      const gen = ++generation;
      const search =
        opts?.search ?? (globalThis as { location?: { search?: string } }).location?.search ?? "";
      const url = recipeUrlFromSearch(search);
      try {
        let recipe: Recipe | null = null;
        if (url) {
          commit({ status: "loading" });
          const parsed = parseRecipe(await fetchRecipeUrl(url));
          if (!parsed.ok) throw new Error(parsed.error);
          recipe = parsed.recipe;
          backupAutosave();
        } else if (get().recipe) {
          commit({ status: "ready" });
          return;
        } else {
          recipe = loadAutosave();
        }
        if (!recipe) {
          commit({ status: "ready" });
          return;
        }
        commit({ status: "loading" });
        const loaded = await loadBaseFor(recipe.base);
        if (gen !== generation) return;
        past = [];
        future = [];
        await open(recipe, loaded, gen);
      } catch (e) {
        if (gen === generation) commit({ status: "error", error: message(e) });
      }
    },

    async startFromBase(ref) {
      const gen = ++generation;
      try {
        const { lineup, sha } = await fetchBase(ref);
        if (gen !== generation) return;
        const pinned: BaseRef = ref.kind === "repo" && sha ? { ...ref, sha } : ref;
        const label = labelOf(ref, lineup);
        const recipe: Recipe = {
          schema: RECIPE_SCHEMA_ID,
          meta: {
            package: lineup.package ?? label,
            fileName: customFileName(ref, lineup),
            ...(lineup.description !== undefined ? { description: lineup.description } : {}),
          },
          base: pinned,
          ops: [],
          regions: [],
          regionPlacement: "end",
        };
        past = [];
        future = [];
        await open(recipe, { base: lineup, ...(sha !== undefined ? { baseSha: sha } : {}) }, gen);
      } catch (e) {
        if (gen === generation) commit({ error: message(e) });
      }
    },

    async changeBase(ref) {
      const cur = get().recipe;
      if (!cur) return;
      const gen = ++generation;
      try {
        const { lineup, sha } = await fetchBase(ref);
        if (gen !== generation) return;
        const base: BaseRef = ref.kind === "repo" && sha ? { ...ref, sha } : ref;
        change(
          { ...cur, base },
          {
            base: lineup,
            baseSha: sha,
            latestSha: undefined,
            error: undefined,
          },
        );
      } catch (e) {
        if (gen === generation) commit({ error: message(e) });
      }
    },

    applyOp(op) {
      get().applyOps([op]);
    },

    applyOps(ops) {
      const cur = get().recipe;
      if (!cur || ops.length === 0) return;
      change({ ...cur, ops: [...cur.ops, ...ops] });
    },

    undo() {
      step(past, future);
    },

    redo() {
      step(future, past);
    },

    setMeta(patch) {
      const cur = get().recipe;
      if (cur) change({ ...cur, meta: { ...cur.meta, ...patch } });
    },

    addRegion(zip) {
      const { recipe, staticData, derived } = get();
      if (!recipe || !/^\d{5}$/.test(zip)) return;
      const dma = staticData?.zipDma[zip];
      const dmaName = dma !== undefined ? (staticData?.dmas[String(dma)]?.name ?? null) : null;
      const region = newRegion(zip, {
        existing: recipe.regions,
        baseNumbers: baseNumbersOf(derived.lineup),
        dmaName,
      });
      change({ ...recipe, regions: [...recipe.regions, region] });
    },

    updateRegion(id, patch) {
      const cur = get().recipe;
      if (!cur) return;
      change({
        ...cur,
        regions: cur.regions.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      });
    },

    removeRegion(id) {
      const cur = get().recipe;
      if (cur) change({ ...cur, regions: cur.regions.filter((r) => r.id !== id) });
    },

    moveRegion(id, toIndex) {
      const cur = get().recipe;
      if (!cur) return;
      const from = cur.regions.findIndex((r) => r.id === id);
      if (from < 0) return;
      const to = Math.max(0, Math.min(Math.trunc(toIndex) || 0, cur.regions.length - 1));
      if (to === from) return;
      const next = [...cur.regions];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved!);
      change({ ...cur, regions: next });
    },

    setRegionPlacement(p) {
      const cur = get().recipe;
      if (cur) change({ ...cur, regionPlacement: p });
    },

    async importRecipe(text) {
      const parsed = parseRecipe(text);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      const gen = ++generation;
      try {
        const loaded = await loadBaseFor(parsed.recipe.base);
        if (gen !== generation) return { ok: false, error: "Another load started first." };
        const prev = get().recipe;
        if (prev) {
          past.push(prev);
          if (past.length > HISTORY_LIMIT) past.shift();
        }
        future = [];
        await open(parsed.recipe, loaded, gen);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: message(e) };
      }
    },

    exportRecipeText() {
      const { recipe, base } = get();
      return recipe ? serializeRecipe(compacted(recipe, base)) : "";
    },

    removeOps(indices) {
      const cur = get().recipe;
      if (!cur) return;
      const drop = new Set(indices.filter((i) => Number.isInteger(i) && i >= 0 && i < cur.ops.length));
      if (drop.size === 0) return;
      change({ ...cur, ops: cur.ops.filter((_, i) => !drop.has(i)) });
    },

    replaceOp(index, op) {
      const cur = get().recipe;
      if (!cur || !Number.isInteger(index) || index < 0 || index >= cur.ops.length) return;
      if (sameOp(cur.ops[index]!, op)) return;
      change({ ...cur, ops: cur.ops.map((o, i) => (i === index ? op : o)) });
    },

    dropStaleOp(index) {
      get().removeOps([index]);
    },

    retargetStaleOp(index, op) {
      get().replaceOp(index, op);
    },

    async acceptBaseUpdate() {
      const { recipe, latestSha } = get();
      if (!recipe || !latestSha || recipe.base.kind !== "repo") return;
      change(
        { ...recipe, base: { ...recipe.base, sha: latestSha } },
        { baseSha: latestSha, latestSha: undefined },
      );
    },

    async reloadData() {
      if (!get().recipe) return;
      await loadData(generation);
    },

    async usePinnedBase() {
      const { recipe, latestSha } = get();
      if (!recipe || recipe.base.kind !== "repo" || !recipe.base.sha || !latestSha) return;
      const gen = ++generation;
      try {
        const { lineup } = await fetchBase(recipe.base);
        if (gen !== generation) return;
        commit({ base: lineup, baseSha: recipe.base.sha, latestSha: undefined });
      } catch (e) {
        if (gen === generation) commit({ error: message(e) });
      }
    },
  };
});

// ---- autosave --------------------------------------------------------------------------------

useStore.subscribe((s, prev) => {
  if (s.recipe === prev.recipe) return;
  clearTimeout(autosaveTimer);
  if (!s.recipe) return;
  autosaveTimer = setTimeout(() => {
    const { recipe, base } = useStore.getState();
    if (recipe) saveAutosave(compacted(recipe, base));
  }, AUTOSAVE_DELAY_MS);
});

/** Return the store to its initial state and drop history and pending saves (tests). */
export function resetStore(): void {
  clearTimeout(autosaveTimer);
  past = [];
  future = [];
  generation++;
  regionCache.clear();
  useStore.setState(
    {
      status: "idle",
      recipe: null,
      base: null,
      iptv: null,
      staticData: null,
      derived: EMPTY_DERIVED,
      canUndo: false,
      canRedo: false,
    },
    false,
  );
  useStore.setState({
    error: undefined,
    baseSha: undefined,
    latestSha: undefined,
    iptvError: undefined,
    staticError: undefined,
  });
}
