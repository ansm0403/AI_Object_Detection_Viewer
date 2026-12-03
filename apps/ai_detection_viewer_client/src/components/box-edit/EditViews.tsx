'use client';

import { useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  EDIT_VIEWS_GAP,
  ELEVATION_KINDS,
  arrangeEditViews,
  type ElevationHandle,
  type ElevationKind,
} from '@/lib/editing';
import { BevEditor } from './BevEditor';
import { ElevationView } from './ElevationView';

type Props = Omit<ComponentProps<typeof BevEditor>, 'embedded'> & {
  /** (F11) The top, the bottom or the box itself was grabbed in the side / front view. */
  onElevationDragStart: (handle: ElevationHandle) => boolean;
  /** The pointer is now this many metres above where it grabbed. */
  onElevationDrag: (metresUp: number) => void;
  onElevationDragEnd: () => void;
  /** (usage finding #25) The side / front view the arrow keys work in; null = the top view. */
  keyView?: ElevationKind | null;
  /** The pointer came into / left a side or front view. */
  onPointerInView?: (kind: ElevationKind, here: boolean) => void;
};

/**
 * (F11) The three views of the box editor in one cell: the top view, and next
 * to it the side view and the front view of the box being edited.
 *
 * WHERE the two new views sit is `arrangeEditViews` (pure, measured): in a
 * column on the right while the cell is wide, in a strip below when it is
 * narrow (the 3D view next to the editor, or a narrow window). This frame only
 * measures its own element and lays the views out accordingly.
 *
 * The views are re-created when the arrangement flips between column and
 * strip: their cells change shape completely then, and each view fits itself
 * to the box when it is first sized. Nothing else is remounted — and the 3D
 * canvas is not part of this frame at all.
 */
export function EditViews({
  onElevationDragStart,
  onElevationDrag,
  onElevationDragEnd,
  keyView = null,
  onPointerInView,
  ...bev
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const read = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const arrangement = size.width > 0 ? arrangeEditViews(size.width, size.height) : null;
  const column = arrangement?.kind === 'column';

  return (
    <div
      ref={rootRef}
      data-part="edit-views"
      data-arrangement={arrangement?.kind}
      className={`bev-grow flex h-full w-full min-h-0 min-w-0 ${column ? 'flex-row' : 'flex-col'}`}
      style={{
        gap: EDIT_VIEWS_GAP,
        transformOrigin: bev.growFrom ?? '0 50%',
      }}
    >
      {arrangement && (
        <>
          {/* Narrow windows stack the zones and this frame has no height of its
              own there: the top view keeps the height it gives itself. */}
          <div className={`relative min-h-0 min-w-0 ${column ? 'flex-1' : 'flex-none lg:flex-1'}`}>
            <div className="lg:absolute lg:inset-0">
              <BevEditor key={arrangement.kind} {...bev} embedded />
            </div>
          </div>
          <div
            key={arrangement.kind}
            className={`flex flex-none min-h-0 min-w-0 ${column ? 'flex-col' : 'flex-row'}`}
            style={{
              gap: EDIT_VIEWS_GAP,
              ...(column ? { width: arrangement.viewsExtent } : { height: arrangement.viewsExtent }),
            }}
          >
            {ELEVATION_KINDS.map((kind) => (
              <div key={kind} className="relative flex-1 min-h-0 min-w-0">
                <ElevationView
                  kind={kind}
                  target={bev.target}
                  points={bev.points}
                  locked={bev.locked}
                  onDragStart={onElevationDragStart}
                  onDrag={onElevationDrag}
                  onDragEnd={onElevationDragEnd}
                  onDragCancel={bev.onDragCancel}
                  keysHere={keyView === kind}
                  sizeLit={bev.sizeShown === (kind === 'side' ? 'length' : 'width')}
                  onPointerHere={onPointerInView}
                />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
