import { useRef, type ReactNode } from "react";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";

/** Categories with more rows than this render through the virtualizer. */
export const VIRTUAL_THRESHOLD = 150;
/** Every virtualized row is exactly this tall (layout.css sets the same height). */
export const ROW_HEIGHT = 34;

type Props = {
  count: number;
  /** Row positions that must stay mounted (rows being dragged), even when scrolled out of view. */
  pinned: readonly number[];
  render: (index: number, top: number) => ReactNode;
};

/**
 * Scrolling window over a long category. Rows are absolutely positioned, so they keep dnd-kit's
 * transform while dragged, and every mounted row is still its own drop target.
 */
export function VirtualRows({ count, pinned, render }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
    rangeExtractor: (range) => {
      const wanted = new Set(defaultRangeExtractor(range));
      for (const i of pinned) if (i >= 0 && i < count) wanted.add(i);
      return [...wanted].sort((a, b) => a - b);
    },
  });
  return (
    <div ref={scroller}>
      <ul style={{ height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map((item) => render(item.index, item.start))}
      </ul>
    </div>
  );
}
