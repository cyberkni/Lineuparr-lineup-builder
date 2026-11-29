import { assembleLineup, buildNotes, buildSource, exportLineup } from "../core/export/lineup.ts";
import type { Issue } from "../core/export/validate.ts";
import { validateLineup } from "../core/export/validate.ts";
import { firstNumber, toWorking } from "../core/lineup.ts";
import { applyOps } from "../core/recipe/apply.ts";
import { findNumberOverlaps } from "../core/regions/channels.ts";
import { resolveRegion } from "../core/regions/resolve.ts";
import type { NumberOverlap, RegionData, RegionResult } from "../core/regions/types.ts";
import type {
  Category,
  Corrections,
  DmaInfo,
  IptvChannel,
  IptvFeed,
  Lineup,
  Recipe,
  Region,
  StaleOp,
  WorkingLineup,
} from "../core/types.ts";

export type Derived = {
  lineup: WorkingLineup;
  stale: StaleOp[];
  regions: RegionResult[];
  exported: Lineup | null;
  validation: { errors: Issue[]; warnings: Issue[] };
  overlaps: NumberOverlap[];
};

export type IptvState = {
  channels: IptvChannel[];
  feeds: IptvFeed[];
  fetchedAt: number;
  fromCache: boolean;
  offline: boolean;
};

export type StaticState = {
  zipDma: Record<string, number>;
  dmas: Record<string, DmaInfo>;
  corrections: Corrections;
};

export type DeriveInput = {
  recipe: Recipe | null;
  base: Lineup | null;
  baseSha?: string | undefined;
  iptv: IptvState | null;
  staticData: StaticState | null;
};

type CacheEntry = { iptv: IptvState; staticData: StaticState; result: RegionResult };

/** Memoizes resolveRegion per region (JSON of the region) and data identity. */
export type RegionCache = Map<string, CacheEntry>;

export function createRegionCache(): RegionCache {
  return new Map();
}

export const EMPTY_DERIVED: Derived = {
  lineup: { header: {}, categories: [] },
  stale: [],
  regions: [],
  exported: null,
  validation: { errors: [], warnings: [] },
  overlaps: [],
};

/** Local calendar date as YYYY-MM-DD. */
export function localToday(now: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

function emptyResult(region: Region): RegionResult {
  return { regionId: region.id, dma: null, dmaName: null, rows: [], channels: [] };
}

function resolveCached(
  region: Region,
  iptv: IptvState,
  staticData: StaticState,
  cache: RegionCache,
  used: Set<string>,
): RegionResult {
  const key = JSON.stringify(region);
  used.add(key);
  const hit = cache.get(key);
  if (hit && hit.iptv === iptv && hit.staticData === staticData) return hit.result;
  const data: RegionData = {
    zipDma: staticData.zipDma,
    dmas: staticData.dmas,
    feeds: iptv.feeds,
    channels: iptv.channels,
    corrections: staticData.corrections,
  };
  let result: RegionResult;
  try {
    result = resolveRegion(region, data);
  } catch {
    result = emptyResult(region);
  }
  cache.set(key, { iptv, staticData, result });
  return result;
}

/** First number of every channel in a lineup. */
export function baseNumbersOf(w: WorkingLineup): number[] {
  const out: number[] = [];
  for (const c of w.categories) {
    for (const ch of c.channels) {
      const n = firstNumber(ch.number);
      if (Number.isFinite(n)) out.push(n);
    }
  }
  return out;
}

/** Everything the UI shows, derived from the recipe, the base and the loaded data. Pure apart from the cache. */
export function deriveState(
  input: DeriveInput,
  opts: { today: string; cache?: RegionCache },
): Derived {
  const { recipe, base, iptv, staticData } = input;
  if (!recipe || !base) return EMPTY_DERIVED;
  const cache = opts.cache ?? createRegionCache();

  const { lineup, stale } = applyOps(toWorking(base), recipe.ops);

  let regions: RegionResult[] = [];
  const dataReady = iptv !== null && staticData !== null;
  if (dataReady) {
    const used = new Set<string>();
    regions = recipe.regions.map((r) => resolveCached(r, iptv, staticData, cache, used));
    for (const k of [...cache.keys()]) if (!used.has(k)) cache.delete(k);
  }
  const regionCategories: Category[] = dataReady
    ? recipe.regions.map((r, i) => ({ name: r.category, channels: regions[i]!.channels }))
    : [];

  const exportInput = {
    lineup,
    regionCategories,
    placement: recipe.regionPlacement,
    meta: recipe.meta,
    source: buildSource({
      base: recipe.base,
      ...(input.baseSha !== undefined ? { baseSha: input.baseSha } : {}),
      zips: recipe.regions.map((r) => r.zip),
      iptvDate: iptv ? new Date(iptv.fetchedAt).toISOString().slice(0, 10) : null,
    }),
    notes: buildNotes(recipe.regions),
    today: opts.today,
  };
  const assembled = assembleLineup(exportInput);
  // Regions that cannot be resolved yet would silently vanish from the file, so there is no export.
  const exported = recipe.regions.length > 0 && !dataReady ? null : exportLineup(exportInput);
  const validation = validateLineup(assembled, recipe.meta.fileName);

  const overlaps = dataReady
    ? findNumberOverlaps(
        recipe.regions.map((r, i) => ({
          id: r.id,
          start: r.numberStart,
          count: regions[i]!.channels.length,
        })),
        baseNumbersOf(lineup),
      )
    : [];

  return { lineup, stale, regions, exported, validation, overlaps };
}
