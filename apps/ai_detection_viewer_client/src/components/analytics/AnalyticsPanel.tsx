'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import type { Frame } from '@/lib/types';
import { SelectedObjectInfo } from '@/components/inspector';
import { ConfidenceHistogram, ClassCountBar } from '@/components/charts';
import { frameHasConfidence } from '@/lib/selectors';
import { PANEL_CLASS, PanelHeader } from '@/components/workspace';

type Props = {
  frame: Frame;
  selectedId: string | null;
  buckets: number[];
  threshold: number;
  counts: Map<string, number>;
  visibleClasses: Set<string>;
  onToggleClass: (className: string) => void;
  // (F4) The panel doubles as the review panel on measured frames. It stays
  // unaware of what a review is: the page passes a title, a right-hand header
  // note and a block of controls. `controls` is rendered ABOVE the scroll area
  // so it never scrolls out of reach. All three absent → the panel is exactly
  // the pre-F4 "Analytics" panel (COCO).
  title?: string;
  headerRight?: ReactNode;
  controls?: ReactNode;
  // (usage finding #16) Controls that are needed only now and then and may
  // scroll: the FIRST thing in the scrolling area (the reject reasons and the
  // note). Pinned with `controls` they took the whole height of a short panel —
  // at 1536×700 the scrolling area of a rejected box was 0 px tall.
  bodyFirst?: ReactNode;
  // When this changes to a new non-null value the scrolling area goes back to
  // its top, so `bodyFirst` is on screen the moment it appears (a reviewer who
  // had scrolled down and then rejects a box must see the reasons).
  bodyFirstKey?: string | null;
  // (F4-F) Extra content at the top of the SCROLLING area (the practice score).
  bodyTop?: ReactNode;
  // (F8) What was changed on the selected box, when it has been edited.
  editNote?: string;
};

export function AnalyticsPanel({
  frame,
  selectedId,
  buckets,
  threshold,
  counts,
  visibleClasses,
  onToggleClass,
  title = 'Analytics',
  headerRight,
  controls,
  bodyFirst,
  bodyFirstKey = null,
  bodyTop,
  editNote,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bodyFirstKey !== null && scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [bodyFirstKey]);

  return (
    <aside className={`flex flex-col h-full ${PANEL_CLASS}`}>
      <PanelHeader title={title}>{headerRight}</PanelHeader>
      {controls}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto">
        {bodyFirst}
        {bodyTop}
        <SelectedObjectInfo frame={frame} selectedId={selectedId} editNote={editNote} />
        {/* Measured (nuScenes) frames have no model scores — every box would
            land in the top bucket as a fake "100%" distribution (Rule #6), so
            there is no histogram. (usage finding #16) Nor a block that only
            says so: it took 66 px of a panel whose scrolling area is 97 px on
            a 1536×700 window. Estimated (COCO) frames keep the histogram. */}
        {frameHasConfidence(frame) && (
          <ConfidenceHistogram buckets={buckets} threshold={threshold} />
        )}
        <ClassCountBar
          counts={counts}
          visibleClasses={visibleClasses}
          onToggleClass={onToggleClass}
        />
      </div>
    </aside>
  );
}
