import type { Issue, WorkingLineup } from "../types.ts";

export type { Issue };

export const FILE_NAME_RE = /^[A-Z]{2}_[A-Za-z0-9-]+_lineup\.json$/;

export function validateLineup(
  _w: WorkingLineup,
  _fileName: string,
): { errors: Issue[]; warnings: Issue[] } {
  throw new Error("not implemented: validateLineup");
}
