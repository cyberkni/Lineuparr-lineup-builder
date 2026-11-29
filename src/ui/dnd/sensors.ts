import { useEffect, useRef, type MutableRefObject } from "react";
import {
  closestCenter,
  type CollisionDetection,
  type DroppableContainer,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";

/** Data attached to every draggable and droppable, read back from `event.active/over.data.current`. */
export type DragData =
  | { kind: "row"; cat: string; index: number }
  | { kind: "category"; name: string }
  | { kind: "sec"; name: string; empty: boolean };

/**
 * Which droppables a drag can land on. A row lands on another row, or on a category that shows no
 * rows (empty, collapsed or filtered out). A category lands on another (base) category section.
 */
function eligible(
  activeKind: DragData["kind"] | undefined,
  containers: DroppableContainer[],
): DroppableContainer[] {
  return containers.filter((c) => {
    const d = c.data.current as DragData | undefined;
    if (!d) return false;
    if (activeKind === "category") return d.kind === "sec";
    return d.kind === "row" || (d.kind === "sec" && d.empty);
  });
}

export const collisionDetection: CollisionDetection = (args) =>
  closestCenter({
    ...args,
    droppableContainers: eligible(
      (args.active.data.current as DragData | undefined)?.kind,
      args.droppableContainers,
    ),
  });

/**
 * Arrow Up/Down step the lifted item to the next/previous drop target on screen. The default
 * getter moves by a fixed distance, which skips targets of different heights.
 */
export const coordinateGetter: KeyboardCoordinateGetter = (
  event,
  { context: { active, collisionRect, droppableRects, droppableContainers } },
) => {
  const down = event.code === "ArrowDown";
  if (!down && event.code !== "ArrowUp") return undefined;
  event.preventDefault();
  if (!active || !collisionRect) return undefined;
  const cy = collisionRect.top + collisionRect.height / 2;
  const spots = eligible(
    (active.data.current as DragData | undefined)?.kind,
    droppableContainers.getEnabled(),
  )
    .map((c) => droppableRects.get(c.id))
    .filter((r): r is NonNullable<typeof r> => r !== undefined)
    .map((r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const next = down ? spots.find((s) => s.y > cy + 0.5) : spots.findLast((s) => s.y < cy - 0.5);
  if (!next) return undefined;
  return { x: next.x - collisionRect.width / 2, y: next.y - collisionRect.height / 2 };
};

/**
 * Tracks whether Alt is held, from the latest keyboard or pointer event. Alt at the moment of the
 * drop turns a move into a copy; `DragEndEvent` carries no modifier state of its own.
 */
export function useAltKey(): MutableRefObject<boolean> {
  const alt = useRef(false);
  useEffect(() => {
    const track = (e: Event): void => {
      alt.current = (e as KeyboardEvent | PointerEvent).altKey === true;
    };
    const names = ["keydown", "keyup", "pointerdown", "pointermove", "pointerup"] as const;
    for (const n of names) window.addEventListener(n, track, true);
    return () => {
      for (const n of names) window.removeEventListener(n, track, true);
    };
  }, []);
  return alt;
}
