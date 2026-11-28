import type { Lineup, WorkingLineup } from "./types.ts";

/** Convert a parsed lineup into the ordered-array working model. */
export function toWorking(l: Lineup): WorkingLineup {
  const { categories, ...header } = l;
  return {
    header,
    categories: Object.entries(categories).map(([name, channels]) => ({ name, channels })),
  };
}

/** Convert the working model back to a lineup (header fields first, categories last). */
export function fromWorking(w: WorkingLineup): Lineup {
  const categories: Lineup["categories"] = {};
  for (const c of w.categories) categories[c.name] = c.channels;
  return { ...w.header, categories };
}

/** First channel number of a number or range string: "923-946" -> 923. */
export function firstNumber(n: number | string): number {
  if (typeof n === "number") return n;
  return parseInt(n.split("-")[0] ?? "", 10);
}
