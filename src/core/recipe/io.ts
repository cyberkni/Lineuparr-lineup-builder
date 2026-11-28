import type { Recipe } from "../types.ts";

export const AUTOSAVE_KEY = "lineup-builder:recipe";

export function serializeRecipe(_r: Recipe): string {
  throw new Error("not implemented: serializeRecipe");
}

export function parseRecipe(
  _text: string,
): { ok: true; recipe: Recipe } | { ok: false; error: string } {
  throw new Error("not implemented: parseRecipe");
}

export function loadAutosave(_s?: Storage): Recipe | null {
  throw new Error("not implemented: loadAutosave");
}

export function saveAutosave(_r: Recipe, _s?: Storage): void {
  throw new Error("not implemented: saveAutosave");
}

/** "?recipe=https%3A..." -> URL */
export function recipeUrlFromSearch(_search: string): string | null {
  throw new Error("not implemented: recipeUrlFromSearch");
}
