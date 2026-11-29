/** Multi-select state for board rows. Pure: no React, no store. */
export type RowId = { cat: string; index: number };
export type Selection = { items: readonly RowId[]; anchor: RowId | null };
export type ClickMods = { shift: boolean; toggle: boolean };

export const EMPTY_SELECTION: Selection = { items: [], anchor: null };

const same = (a: RowId, b: RowId): boolean => a.cat === b.cat && a.index === b.index;

export const rowKey = (r: RowId): string => `${r.cat}\u0000${r.index}`;

export const isSelected = (s: Selection, r: RowId): boolean => s.items.some((i) => same(i, r));

/**
 * Apply a click on `target`.
 * - plain click selects only that row;
 * - Shift selects the contiguous range from the anchor to `target`, only inside one category
 *   (`visible(cat)` lists the row indexes shown for it, in order); with no usable anchor it
 *   behaves like a plain click;
 * - Ctrl/Cmd toggles that row and moves the anchor to it.
 */
export function clickRow(
  s: Selection,
  target: RowId,
  mods: ClickMods,
  visible: (cat: string) => readonly number[],
): Selection {
  if (mods.toggle) {
    const items = isSelected(s, target)
      ? s.items.filter((i) => !same(i, target))
      : [...s.items, target];
    return { items, anchor: target };
  }
  if (mods.shift && s.anchor !== null && s.anchor.cat === target.cat) {
    const order = visible(target.cat);
    const a = order.indexOf(s.anchor.index);
    const b = order.indexOf(target.index);
    if (a >= 0 && b >= 0) {
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      const items = order.slice(lo, hi + 1).map((index) => ({ cat: target.cat, index }));
      return { items, anchor: s.anchor };
    }
  }
  return { items: [target], anchor: target };
}

/** Esc clears the selection. */
export const clearSelection = (): Selection => EMPTY_SELECTION;

/** The selected rows in board order (`catOrder` lists category names), then row index. */
export function sortedRows(s: Selection, catOrder: readonly string[]): RowId[] {
  const pos = (c: string): number => catOrder.indexOf(c);
  return [...s.items].sort((a, b) => pos(a.cat) - pos(b.cat) || a.index - b.index);
}
