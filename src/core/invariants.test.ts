import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { assembleLineup, type ExportInput } from "./export/lineup.ts";
import { validateLineup } from "./export/validate.ts";
import { toWorking } from "./lineup.ts";
import { applyOps } from "./recipe/apply.ts";
import { compactOps } from "./recipe/compact.ts";
import { parseRecipe, serializeRecipe } from "./recipe/io.ts";
import { opsArb } from "./test/arbitraries.ts";
import type { Lineup, Op, Recipe, WorkingLineup } from "./types.ts";

const raws = import.meta.glob<string>("../../tests/fixtures/lineuparr/US_*.json", {
  eager: true,
  query: "?raw",
  import: "default",
});

const bases = Object.entries(raws)
  .map(([path, text]) => ({
    fileName: path.slice(path.lastIndexOf("/") + 1),
    lineup: JSON.parse(text) as Lineup,
  }))
  .sort((a, b) => a.fileName.localeCompare(b.fileName));

/** Fixed seed; override with `FC_SEED=123 npm run test:unit -- invariants`. */
const envSeed = (import.meta.env as Record<string, string | undefined>).FC_SEED;
const SEED = envSeed !== undefined && envSeed !== "" ? Number(envSeed) : 31;
const params = { seed: SEED, numRuns: 200 };

const TODAY = "2026-01-01";

function exportInput(lineup: WorkingLineup, fileName: string): ExportInput {
  return {
    lineup,
    regionCategories: [],
    placement: "end",
    meta: { package: "Prop Test", fileName },
    source: "SRC",
    notes: "NOTES",
    today: TODAY,
  };
}

const staleByContent = (stale: { op: Op }[]): string[] =>
  stale.map((s) => JSON.stringify(s.op)).sort();

it("runs against two fixture bases", () => {
  expect(bases.length).toBe(2);
});

describe.each(bases)("invariants on $fileName", ({ fileName, lineup }) => {
  const base = toWorking(lineup);
  const note = `seed ${SEED}, override with FC_SEED`;

  it(`applyOps never throws (${note})`, () => {
    fc.assert(
      fc.property(opsArb(base), (ops) => {
        const { lineup: out, stale } = applyOps(base, ops);
        expect(Array.isArray(out.categories)).toBe(true);
        expect(stale.length).toBeLessThanOrEqual(ops.length);
      }),
      params,
    );
  });

  it(`export has no errors except EMPTY_CATEGORY, and none once empties are removed (${note})`, () => {
    fc.assert(
      fc.property(opsArb(base), (ops) => {
        const { lineup: out } = applyOps(base, ops);
        const assembled = assembleLineup(exportInput(out, fileName));
        const { errors } = validateLineup(assembled, fileName);
        expect(errors.filter((e) => e.code !== "EMPTY_CATEGORY")).toEqual([]);
        const trimmed = {
          ...assembled,
          categories: assembled.categories.filter((c) => c.channels.length > 0),
        };
        expect(validateLineup(trimmed, fileName).errors).toEqual([]);
      }),
      params,
    );
  });

  it(`compaction preserves the lineup and the stale set (${note})`, () => {
    fc.assert(
      fc.property(opsArb(base), (ops) => {
        const full = applyOps(base, ops);
        const compact = applyOps(base, compactOps(base, ops));
        expect(compact.lineup).toEqual(full.lineup);
        expect(staleByContent(compact.stale)).toEqual(staleByContent(full.stale));
      }),
      params,
    );
  });

  it(`recipe round trip exports byte-identical JSON (${note})`, () => {
    fc.assert(
      fc.property(opsArb(base), (ops) => {
        const recipe: Recipe = {
          schema: "lineup-builder/recipe@1",
          meta: { package: "Prop Test", fileName },
          base: { kind: "url", url: "https://example.invalid/base.json" },
          ops,
          regions: [],
          regionPlacement: "end",
        };
        const parsed = parseRecipe(serializeRecipe(recipe));
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) return;
        const exportText = (r: Recipe): string =>
          JSON.stringify(
            assembleLineup(exportInput(applyOps(base, r.ops).lineup, r.meta.fileName)),
            null,
            2,
          );
        expect(exportText(parsed.recipe)).toBe(exportText(recipe));
      }),
      params,
    );
  });

  it(`channels no op references come out field-for-field identical (${note})`, () => {
    fc.assert(
      fc.property(opsArb(base), (ops) => {
        const touchedCats = new Set<string>();
        const referenced = new Set<string>();
        for (const op of ops) {
          // A rename can feed a later removal, so any category a rename names counts as touched.
          if (op.op === "removeCategory") touchedCats.add(op.name);
          if (op.op === "renameCategory") {
            touchedCats.add(op.from);
            touchedCats.add(op.to);
          }
          if ("ch" in op) referenced.add(`${op.ch.cat}\u0000${op.ch.name}`);
        }
        const { lineup: out } = applyOps(base, ops);
        const outChannels = out.categories.flatMap((c) => c.channels.map((ch) => JSON.stringify(ch)));
        for (const cat of base.categories) {
          if (touchedCats.has(cat.name)) continue;
          for (const ch of cat.channels) {
            if (referenced.has(`${cat.name}\u0000${ch.name}`)) continue;
            expect(outChannels).toContain(JSON.stringify(ch));
          }
        }
      }),
      params,
    );
  });
});
