import { fromWorking } from "../lineup.ts";
import type { BaseRef, Category, Lineup, Recipe, Region, WorkingLineup } from "../types.ts";

export type ExportInput = {
  lineup: WorkingLineup;
  regionCategories: Category[];
  placement: Recipe["regionPlacement"];
  meta: Recipe["meta"];
  source: string;
  notes: string;
  today: string; // YYYY-MM-DD
};

/** Header set, regions placed. */
export function assembleLineup(input: ExportInput): WorkingLineup {
  const { lineup, regionCategories, placement, meta, source, notes, today } = input;

  const description = meta.description ?? (lineup.header.description as string | undefined);
  const header: WorkingLineup["header"] = { package: meta.package, date: today };
  if (description !== undefined) header.description = description;
  header.source = source;
  header.notes = notes;
  const owned = new Set(["package", "date", "description", "source", "notes"]);
  for (const [k, v] of Object.entries(lineup.header)) {
    if (!owned.has(k)) header[k] = v;
  }

  const categories = [...lineup.categories];
  let at = categories.length;
  if (placement !== "end") {
    const i = categories.findIndex((c) => c.name === placement.after);
    if (i >= 0) at = i + 1;
  }
  categories.splice(at, 0, ...regionCategories);

  return { header, categories };
}

/** = fromWorking(assembleLineup(input)) */
export function exportLineup(input: ExportInput): Lineup {
  return fromWorking(assembleLineup(input));
}

export function buildSource(args: {
  base: BaseRef;
  baseSha?: string;
  zips: string[];
  iptvDate: string | null;
}): string {
  const { base, zips, iptvDate } = args;
  let baseText: string;
  if (base.kind === "repo") {
    const sha = args.baseSha ?? base.sha;
    baseText = `base ${base.path}@${sha ? sha.slice(0, 7) : base.ref}`;
  } else if (base.kind === "url") {
    baseText = `base ${base.url}`;
  } else {
    baseText = "base uploaded";
  }
  const parts = [baseText, `regions ${zips.length ? zips.join(", ") : "none"}`];
  if (iptvDate) parts.push(`iptv-org ${iptvDate}`);
  return `Lineup Builder: ${parts.join("; ")}`;
}

export function buildNotes(regions: Region[]): string {
  const lines = ["Built with Lineup Builder (recipe@1)."];
  for (const r of regions) {
    const rules = r.rules.length
      ? r.rules.map((x) => `${x.action} ${x.field} ${x.match.join(",")}`).join(" | ")
      : "none";
    const dma = r.dmaOverride !== undefined ? `, DMA ${r.dmaOverride}` : "";
    lines.push(
      `${r.category}: zip ${r.zip}${dma}; rules: ${rules}; dedupe ${r.dedupeByNetwork ? "on" : "off"}`,
    );
  }
  return lines.join("\n");
}
