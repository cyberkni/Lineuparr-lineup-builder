import { RECIPE_SCHEMA_ID, RecipeSchema } from "../schemas.ts";
import type { Recipe } from "../types.ts";

export const AUTOSAVE_KEY = "lineup-builder:recipe";

const RECIPE_SCHEMA_PREFIX = "lineup-builder/recipe@";

/** Top-level and meta key order; any other key follows, sorted. */
const TOP_ORDER = ["schema", "meta", "base", "ops", "regions", "regionPlacement"] as const;
const META_ORDER = ["package", "description", "fileName"] as const;
/** Field order of the Region type in the design spec (showLowPower added last). */
const REGION_ORDER = [
  "id",
  "zip",
  "dmaOverride",
  "category",
  "numberStart",
  "rules",
  "preferNetwork",
  "dedupeByNetwork",
  "includeSubchannels",
  "excludeStations",
  "showLowPower",
] as const;

type Plain = Record<string, unknown>;

function isPlainObject(v: unknown): v is Plain {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Recursively sort object keys and drop undefined values, so output never depends on input order. */
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (isPlainObject(v)) {
    const out: Plain = {};
    for (const k of Object.keys(v).sort()) {
      if (v[k] !== undefined) out[k] = canonical(v[k]);
    }
    return out;
  }
  return v;
}

/**
 * Emit the listed keys first (in order, when present), then any other keys sorted.
 * Each value is canonicalized unless `custom` supplies its own rendering for that key.
 */
function ordered(
  obj: Plain,
  order: readonly string[],
  custom: Record<string, (v: unknown) => unknown> = {},
): Plain {
  const render = (k: string): unknown =>
    custom[k] ? custom[k](obj[k]) : canonical(obj[k]);
  const out: Plain = {};
  for (const k of order) {
    if (obj[k] !== undefined) out[k] = render(k);
  }
  for (const k of Object.keys(obj).sort()) {
    if (!(k in out) && obj[k] !== undefined) out[k] = render(k);
  }
  return out;
}

export function serializeRecipe(r: Recipe): string {
  const src = r as unknown as Plain;
  const renderRegion = (reg: unknown): unknown =>
    isPlainObject(reg) ? ordered(reg, REGION_ORDER) : canonical(reg);
  const top = ordered(src, TOP_ORDER, {
    meta: (m) => (isPlainObject(m) ? ordered(m, META_ORDER) : canonical(m)),
    regions: (list) => (Array.isArray(list) ? list.map(renderRegion) : canonical(list)),
  });
  return JSON.stringify(top, null, 2) + "\n";
}

/** Fill defaults for fields older or hand-written files may omit. Never mutates the input. */
function withDefaults(raw: Plain): Plain {
  const regions = raw.regions === undefined ? [] : raw.regions;
  const regionsWithDefaults = Array.isArray(regions)
    ? regions.map((reg) => {
        if (!isPlainObject(reg)) return reg;
        const r: Plain = { ...reg };
        if (r.dedupeByNetwork === undefined) r.dedupeByNetwork = true;
        if (r.rules === undefined) r.rules = [];
        if (r.includeSubchannels === undefined) r.includeSubchannels = [];
        if (r.excludeStations === undefined) r.excludeStations = [];
        if (r.preferNetwork === undefined) r.preferNetwork = {};
        if (r.showLowPower === undefined) r.showLowPower = false;
        return r;
      })
    : regions;
  return {
    ...raw,
    ops: raw.ops === undefined ? [] : raw.ops,
    regions: regionsWithDefaults,
    regionPlacement: raw.regionPlacement === undefined ? "end" : raw.regionPlacement,
  };
}

const NOT_A_RECIPE = "This file is not a Lineup Builder recipe.";

export function parseRecipe(
  text: string,
): { ok: true; recipe: Recipe } | { ok: false; error: string } {
  try {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { ok: false, error: `This file is not valid JSON (${msg}).` };
    }

    if (!isPlainObject(raw) || raw.schema === undefined) {
      return { ok: false, error: NOT_A_RECIPE };
    }
    const schema = raw.schema;
    if (typeof schema !== "string") {
      return { ok: false, error: NOT_A_RECIPE };
    }
    if (schema.startsWith(RECIPE_SCHEMA_PREFIX) && schema !== RECIPE_SCHEMA_ID) {
      return {
        ok: false,
        error: `This recipe uses format ${schema}, which this version of Lineup Builder cannot read.`,
      };
    }
    if (schema !== RECIPE_SCHEMA_ID) {
      return { ok: false, error: NOT_A_RECIPE };
    }

    const result = RecipeSchema.safeParse(withDefaults(raw));
    if (!result.success) {
      const parts = result.error.issues.slice(0, 3).map((issue) => {
        const path = issue.path.map((p) => String(p)).join(".") || "(root)";
        return `${path}: ${issue.message}`;
      });
      return { ok: false, error: `The recipe is damaged: ${parts.join("; ")}` };
    }
    return { ok: true, recipe: result.data };
  } catch {
    return { ok: false, error: NOT_A_RECIPE };
  }
}

function resolveStorage(s?: Storage): Storage | undefined {
  if (s) return s;
  try {
    return (globalThis as { localStorage?: Storage }).localStorage;
  } catch {
    return undefined;
  }
}

export function loadAutosave(s?: Storage): Recipe | null {
  try {
    const store = resolveStorage(s);
    if (!store) return null;
    const text = store.getItem(AUTOSAVE_KEY);
    if (text === null) return null;
    const parsed = parseRecipe(text);
    return parsed.ok ? parsed.recipe : null;
  } catch {
    return null;
  }
}

export function saveAutosave(r: Recipe, s?: Storage): void {
  const text = serializeRecipe(r);
  try {
    resolveStorage(s)?.setItem(AUTOSAVE_KEY, text);
  } catch {
    // Quota or security errors: the recipe file is the durable copy.
  }
}

/** "?recipe=https%3A..." -> URL */
export function recipeUrlFromSearch(search: string): string | null {
  const value = new URLSearchParams(search).get("recipe");
  if (value === null) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}
