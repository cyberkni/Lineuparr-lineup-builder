import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import type { Channel, Op } from "../core/types.ts";
import { useStore } from "../state/store.ts";
import {
  AddCategoryDialog,
  DeleteCategoryDialog,
  RemoveSpanishDialog,
} from "./CategoryDialogs.tsx";
import { BulkBar } from "./BulkBar.tsx";
import { CategorySection } from "./CategorySection.tsx";
import { ChannelRow, type Target } from "./ChannelRow.tsx";
import { SearchBox } from "./SearchBox.tsx";
import { EmptyState, markBoardReady } from "./states/index.tsx";
import { VIRTUAL_THRESHOLD, VirtualRows } from "./VirtualRows.tsx";
import {
  collisionDetection,
  coordinateGetter,
  planCategoryDrop,
  planRowDrop,
  planTransfer,
  refOf,
  useAltKey,
  type DragData,
  type DropPlan,
} from "./dnd/index.ts";
import {
  EMPTY_SELECTION,
  clickRow,
  isSelected,
  rowKey,
  sortedRows,
  type RowId,
  type Selection,
} from "./selection.ts";

const SPANISH = /spanish|español|latino/i;

type Entry = { name: string; channels: Channel[]; regionId: string | null };
type Dialog =
  | null
  | { kind: "add"; position: "top" | "bottom" }
  | { kind: "delete"; name: string }
  | { kind: "spanish" };

type Drag =
  | { kind: "row"; keys: ReadonlySet<string>; overCat: string | null; refused: boolean }
  | { kind: "category"; name: string; overCat: string | null; refused: boolean };
const apply = (op: Op): void => useStore.getState().applyOp(op);

export function LineupBoard() {
  const recipe = useStore((s) => s.recipe);
  const derived = useStore((s) => s.derived);
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [highlight, setHighlight] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [sel, setSel] = useState<Selection>(EMPTY_SELECTION);
  const [drag, setDrag] = useState<Drag | null>(null);
  const alt = useAltKey();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter }),
  );

  const base = derived.lineup.categories;
  const placement = recipe?.regionPlacement ?? "end";
  const regionList = recipe?.regions;

  // Final export order: base categories with region categories spliced in per the placement.
  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = base.map((c) => ({ name: c.name, channels: c.channels, regionId: null }));
    const regions: Entry[] = (regionList ?? []).map((r, i) => ({
      name: r.category,
      channels: derived.regions[i]?.channels ?? [],
      regionId: r.id,
    }));
    let at = out.length;
    if (placement !== "end") {
      const i = out.findIndex((c) => c.name === placement.after);
      if (i >= 0) at = i + 1;
    }
    out.splice(at, 0, ...regions);
    return out;
  }, [base, regionList, derived.regions, placement]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of entries) {
      for (const n of new Set(e.channels.map((c) => c.name))) m.set(n, (m.get(n) ?? 0) + 1);
    }
    return m;
  }, [entries]);

  const targets = useMemo<Target[]>(
    () => base.map((c) => ({ name: c.name, names: new Set(c.channels.map((ch) => ch.name)) })),
    [base],
  );
  const allNames = entries.map((e) => e.name);
  const spanish = base.filter((c) => SPANISH.test(c.name)).map((c) => c.name);
  const q = query.trim().toLowerCase();

  // Close the `board` performance measure once the board has committed with new base data.
  useLayoutEffect(() => {
    markBoardReady();
  }, [derived.lineup]);

  // Row indexes are positions in the current lineup and search results: any change drops the selection.
  useEffect(() => setSel(EMPTY_SELECTION), [derived.lineup, q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setSel(EMPTY_SELECTION);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const matchesQuery = (c: Channel): boolean =>
    q === "" ||
    c.name.toLowerCase().includes(q) ||
    (c.aliases ?? []).some((a) => a.toLowerCase().includes(q));

  const baseNames = base.map((c) => c.name);
  const selRows = sortedRows(sel, baseNames).filter(
    (r) => base.find((c) => c.name === r.cat)?.channels[r.index] !== undefined,
  );
  const visibleIdx = (cat: string): number[] => {
    const e = entries.find((x) => x.name === cat);
    return e ? e.channels.flatMap((c, i) => (matchesQuery(c) ? [i] : [])) : [];
  };
  const bulk = (kind: "move" | "copy", to: string): ReturnType<typeof planTransfer> =>
    planTransfer(
      base,
      selRows.filter((r) => r.cat !== to),
      to,
      kind,
    );

  /** What dropping `active` on `over` would do, given the current selection and Alt. */
  const evaluate = (
    a: DragData | undefined,
    o: DragData | undefined,
  ): { cat: string | null; plan: DropPlan } => {
    const none = { cat: null, plan: { kind: "noop" } as DropPlan };
    if (!a || !o) return none;
    if (a.kind === "category") {
      if (o.kind !== "sec") return none;
      return { cat: o.name, plan: planCategoryDrop(base, a.name, o.name) };
    }
    if (a.kind !== "row" || o.kind === "category") return none;
    const active: RowId = { cat: a.cat, index: a.index };
    const dragged = isSelected(sel, active) ? selRows : [active];
    const over = o.kind === "row" ? o : { kind: "sec" as const, cat: o.name };
    return { cat: over.cat, plan: planRowDrop(base, dragged, active, over, alt.current) };
  };

  const onDragStart = (e: DragStartEvent): void => {
    const a = e.active.data.current as DragData | undefined;
    if (a?.kind === "category") {
      setDrag({ kind: "category", name: a.name, overCat: null, refused: false });
    } else if (a?.kind === "row") {
      const active: RowId = { cat: a.cat, index: a.index };
      const rows = isSelected(sel, active) ? selRows : [active];
      setDrag({ kind: "row", keys: new Set(rows.map(rowKey)), overCat: null, refused: false });
    }
  };
  const onDragOver = (e: DragOverEvent): void => {
    const r = evaluate(
      e.active.data.current as DragData | undefined,
      e.over?.data.current as DragData | undefined,
    );
    setDrag((d) =>
      d === null
        ? d
        : {
            ...d,
            overCat: r.plan.kind === "noop" && d.kind === "row" ? null : r.cat,
            refused: d.kind === "row" && r.plan.kind === "refused",
          },
    );
  };
  const onDragEnd = (e: DragEndEvent): void => {
    const a = e.active.data.current as DragData | undefined;
    const { plan } = evaluate(a, e.over?.data.current as DragData | undefined);
    setDrag(null);
    if (plan.kind !== "ok") return;
    if (a?.kind === "row" && plan.ops.length > 1) useStore.getState().applyOps(plan.ops);
    else if (plan.ops[0]) apply(plan.ops[0]);
    setSel(EMPTY_SELECTION);
  };

  const toggle = (name: string): void =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const rename = (e: Entry, to: string): string | null => {
    const n = to.trim();
    if (n === e.name) return null;
    if (n === "") return "Enter a category name";
    if (allNames.includes(n)) return "A category with this name already exists";
    if (e.regionId !== null) useStore.getState().updateRegion(e.regionId, { category: n });
    else apply({ op: "renameCategory", from: e.name, to: n });
    return null;
  };

  const toolbar = (position: "top" | "bottom") => (
    <div>
      <button
        type="button"
        data-testid={`add-category-${position}`}
        onClick={() => setDialog({ kind: "add", position })}
      >
        + Add category
      </button>
      {position === "top" && (
        <button
          type="button"
          data-testid="remove-spanish"
          disabled={spanish.length === 0}
          onClick={() => setDialog({ kind: "spanish" })}
        >
          Remove Spanish categories
        </button>
      )}
    </div>
  );

  let deleteDialog = null;
  if (dialog?.kind === "delete") {
    const name = dialog.name;
    deleteDialog = (
      <DeleteCategoryDialog
        name={name}
        count={base.find((c) => c.name === name)?.channels.length ?? 0}
        targets={base.filter((c) => c.name !== name).map((c) => c.name)}
        onCancel={() => setDialog(null)}
        onConfirm={(channels) => {
          setDialog(null);
          apply({ op: "removeCategory", name, channels });
        }}
      />
    );
  }

  return (
    <section data-testid="LineupBoard">
      {toolbar("top")}
      <SearchBox value={query} onChange={setQuery} />
      <BulkBar
        count={selRows.length}
        targets={baseNames}
        canTarget={(kind, name) => bulk(kind, name) !== null}
        onMove={(to) => {
          const ops = bulk("move", to);
          if (ops) useStore.getState().applyOps(ops);
        }}
        onCopy={(to) => {
          const ops = bulk("copy", to);
          if (ops) useStore.getState().applyOps(ops);
        }}
        onRemove={() =>
          useStore.getState().applyOps(
            selRows.map((r): Op => ({
              op: "removeChannel",
              ch: refOf(r.cat, base.find((c) => c.name === r.cat)!.channels[r.index]!),
            })),
          )
        }
        onClear={() => setSel(EMPTY_SELECTION)}
      />
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDrag(null)}
      >
        {entries.length === 0 && (
          <EmptyState
            title="This lineup has no categories yet."
            hint="Use + Add category to start one, or pick a different base lineup."
          />
        )}
        {entries.map((e) => {
          const isRegion = e.regionId !== null;
          const baseIndex = base.findIndex((c) => c.name === e.name);
          const shown = e.channels.flatMap((c, index) => (matchesQuery(c) ? [{ c, index }] : []));
          const virtual = shown.length > VIRTUAL_THRESHOLD;
          const renderRow = (c: Channel, index: number, top?: number): ReactNode => {
            const id: RowId = { cat: e.name, index };
            return (
              <ChannelRow
                key={top === undefined ? `${c.name}:${index}` : index}
                cat={e.name}
                index={index}
                channel={c}
                top={top}
                selected={isSelected(sel, id)}
                dragging={drag?.kind === "row" && drag.keys.has(rowKey(id))}
                onSelect={(mods) => setSel((s) => clickRow(s, id, mods, visibleIdx))}
                readOnly={isRegion}
                targets={targets}
                dupCount={counts.get(c.name) ?? 1}
                highlighted={highlight === c.name}
                onToggleHighlight={() => setHighlight((h) => (h === c.name ? null : c.name))}
                onMove={(to) => apply({ op: "moveChannel", ch: refOf(e.name, c), to })}
                onCopy={(to) => apply({ op: "copyChannel", ch: refOf(e.name, c), to })}
                onRemove={() => apply({ op: "removeChannel", ch: refOf(e.name, c) })}
              />
            );
          };
          return (
            <CategorySection
              key={`${isRegion ? "r" : "b"}:${e.regionId ?? e.name}`}
              name={e.name}
              region={isRegion}
              empty={
                q !== "" ? shown.length === 0 : e.channels.length === 0 || collapsed.has(e.name)
              }
              dragging={drag?.kind === "category" && drag.name === e.name}
              drop={
                drag !== null && drag.overCat === e.name ? (drag.refused ? "refused" : "ok") : null
              }
              total={e.channels.length}
              virtual={virtual}
              matches={q === "" ? null : shown.length}
              collapsed={q !== "" ? shown.length === 0 : collapsed.has(e.name)}
              canMoveUp={baseIndex > 0}
              canMoveDown={baseIndex >= 0 && baseIndex < base.length - 1}
              onRename={(to) => rename(e, to)}
              onMove={(d) => apply({ op: "moveCategory", name: e.name, index: baseIndex + d })}
              onDelete={() => setDialog({ kind: "delete", name: e.name })}
              onToggle={() => toggle(e.name)}
            >
              {virtual ? (
                <VirtualRows
                  count={shown.length}
                  pinned={
                    drag?.kind === "row"
                      ? shown.flatMap((r, i) => (drag.keys.has(rowKey({ cat: e.name, index: r.index })) ? [i] : []))
                      : []
                  }
                  render={(i, top) => renderRow(shown[i]!.c, shown[i]!.index, top)}
                />
              ) : (
                shown.map((r) => renderRow(r.c, r.index))
              )}
            </CategorySection>
          );
        })}
      </DndContext>
      {toolbar("bottom")}

      {dialog?.kind === "add" && (
        <AddCategoryDialog
          position={dialog.position}
          existing={allNames}
          onCancel={() => setDialog(null)}
          onAdd={(name, position) => {
            setDialog(null);
            apply(
              position === "top"
                ? { op: "addCategory", name, index: 0 }
                : { op: "addCategory", name },
            );
          }}
        />
      )}
      {deleteDialog}
      {dialog?.kind === "spanish" && (
        <RemoveSpanishDialog
          names={spanish}
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            setDialog(null);
            useStore
              .getState()
              .applyOps(
                spanish.map((name): Op => ({ op: "removeCategory", name, channels: "delete" })),
              );
          }}
        />
      )}
    </section>
  );
}
