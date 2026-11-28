import { firstNumber, fromWorking } from "../lineup.ts";
import { LineupSchema } from "../schemas.ts";
import type { Issue, WorkingLineup } from "../types.ts";

export type { Issue };

export const FILE_NAME_RE = /^[A-Z]{2}_[A-Za-z0-9-]+_lineup\.json$/;

const NUMERIC_CATEGORY_RE = /^(0|[1-9]\d*)$/;
const RANGE_RE = /^(\d+)(?:-(\d+))?$/;

/** A channel number is a non-negative integer, or a string "a" or "a-b" with a <= b. */
function isValidNumber(n: number | string): boolean {
  if (typeof n === "number") return Number.isInteger(n) && n >= 0;
  const m = RANGE_RE.exec(n);
  if (!m) return false;
  if (m[2] === undefined) return true;
  return Number(m[1]) <= Number(m[2]);
}

/**
 * Pre-download validation. Collects every issue; never stops at the first.
 * Errors block the download, warnings are shown but allowed.
 */
export function validateLineup(
  w: WorkingLineup,
  fileName: string,
): { errors: Issue[]; warnings: Issue[] } {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];

  if (!FILE_NAME_RE.test(fileName)) {
    errors.push({
      code: "BAD_FILE_NAME",
      message: `File name "${fileName}" must look like CC_Provider_lineup.json, for example US_Dan-Custom_lineup.json.`,
    });
  }

  // DUPLICATE_CATEGORY: one issue per extra occurrence of a name.
  const seenCategories = new Set<string>();
  for (const c of w.categories) {
    if (seenCategories.has(c.name)) {
      errors.push({
        code: "DUPLICATE_CATEGORY",
        message: `Category "${c.name}" appears more than once. Rename or merge the duplicates.`,
        category: c.name,
      });
    }
    seenCategories.add(c.name);
  }

  for (const c of w.categories) {
    if (c.channels.length === 0) {
      errors.push({
        code: "EMPTY_CATEGORY",
        message: `Category "${c.name}" is empty. Add a channel or delete the category.`,
        category: c.name,
      });
    }
  }

  // DUPLICATE_CHANNEL: same name twice within one category. Across categories is fine.
  for (const c of w.categories) {
    const seen = new Set<string>();
    for (const ch of c.channels) {
      if (seen.has(ch.name)) {
        errors.push({
          code: "DUPLICATE_CHANNEL",
          message: `Channel "${ch.name}" appears more than once in category "${c.name}". Remove the extra copy.`,
          category: c.name,
          channel: ch.name,
        });
      }
      seen.add(ch.name);
    }
  }

  for (const c of w.categories) {
    for (const ch of c.channels) {
      if (!isValidNumber(ch.number)) {
        errors.push({
          code: "BAD_NUMBER",
          message: `Channel "${ch.name}" in category "${c.name}" has an invalid number ${JSON.stringify(ch.number)}. Use a whole number or a range like "923-946".`,
          category: c.name,
          channel: ch.name,
        });
      }
    }
  }

  // DUPLICATE_NUMBER: one warning per first number used by channels with different names.
  const namesByNumber = new Map<number, Set<string>>();
  for (const c of w.categories) {
    for (const ch of c.channels) {
      if (!isValidNumber(ch.number)) continue;
      const n = firstNumber(ch.number);
      const names = namesByNumber.get(n) ?? new Set<string>();
      names.add(ch.name);
      namesByNumber.set(n, names);
    }
  }
  for (const n of [...namesByNumber.keys()].sort((a, b) => a - b)) {
    const names = [...(namesByNumber.get(n) ?? [])].sort();
    if (names.length > 1) {
      warnings.push({
        code: "DUPLICATE_NUMBER",
        message: `Number ${n} is used by different channels (${names.join(", ")}). Lineuparr may renumber one of them.`,
      });
    }
  }

  // NUMERIC_CATEGORY_NAME: JS object key order would change a numeric name on export.
  for (const c of w.categories) {
    if (NUMERIC_CATEGORY_RE.test(c.name)) {
      warnings.push({
        code: "NUMERIC_CATEGORY_NAME",
        message: `Category "${c.name}" has a numeric name, which Lineuparr may reorder on load. Rename it.`,
        category: c.name,
      });
    }
  }

  // SCHEMA: the exported lineup must round-trip through the Zod Lineup schema.
  const parsed = LineupSchema.safeParse(fromWorking(w));
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const path = first?.path.map(String).join(".") ?? "";
    const where = path === "" ? "the top level" : path;
    errors.push({
      code: "SCHEMA",
      message: `The lineup does not match the Lineuparr format at ${where}: ${first?.message ?? "invalid data"}.`,
    });
  }

  return { errors, warnings };
}
