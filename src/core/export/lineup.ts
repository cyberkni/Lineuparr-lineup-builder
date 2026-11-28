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
export function assembleLineup(_input: ExportInput): WorkingLineup {
  throw new Error("not implemented: assembleLineup");
}

/** = fromWorking(assembleLineup(input)) */
export function exportLineup(_input: ExportInput): Lineup {
  throw new Error("not implemented: exportLineup");
}

export function buildSource(_args: {
  base: BaseRef;
  baseSha?: string;
  zips: string[];
  iptvDate: string | null;
}): string {
  throw new Error("not implemented: buildSource");
}

export function buildNotes(_regions: Region[]): string {
  throw new Error("not implemented: buildNotes");
}
