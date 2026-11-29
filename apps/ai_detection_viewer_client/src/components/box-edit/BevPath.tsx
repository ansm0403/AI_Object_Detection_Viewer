'use client';

import type { Path, PathPoint } from '@/lib/tracks';

type Props = {
  /** The selected object's path in the render frame of the frame on screen (`lib/tracks`). */
  path: Path;
  /** Metres per pixel of the top view: the dots keep their size on screen when zooming. */
  metresPerPixel: number;
};

/** Radius of a dot on screen, in pixels. */
const DOT_RADIUS_PX = 2.5;
/** Behind the box: as bright as the box itself. Ahead of it: dim. */
const BEHIND_OPACITY = 0.95;
const AHEAD_OPACITY = 0.4;

/** A render-frame position in the top view: its (X, Z) — see `lib/editing/bev`. */
const at = (point: PathPoint) => `${point.position[0].toFixed(3)} ${point.position[2].toFixed(3)}`;

/**
 * (F9) The path of the box being edited, in the top view: the same `Path` the
 * 3D view draws, seen from above.
 *
 * The dots are box positions; the lines only join neighbouring frames
 * (Immutable Rule #6 — the editor's legend says so). The frame on screen gets
 * no dot: the box itself is there, and while it is dragged the path bends with
 * it — the line straightening out is a hint that the box is back in line with
 * its neighbours.
 *
 * Takes no pointer events: a drag that starts on the path grabs what is under
 * it (the box, a handle, or the background).
 */
export function BevPath({ path, metresPerPixel }: Props) {
  if (path.segments.length === 0) return null;
  const line = (time: 'past' | 'future') =>
    path.segments
      .filter((segment) => segment.time === time)
      .map((segment) => `M${at(path.points[segment.from])}L${at(path.points[segment.to])}`)
      .join('');
  return (
    <g data-part="path" pointerEvents="none" fill="none" stroke="#ffffff" strokeWidth={1.5}>
      <path
        data-part="path-behind"
        d={line('past')}
        strokeOpacity={BEHIND_OPACITY}
        vectorEffect="non-scaling-stroke"
      />
      <path
        data-part="path-ahead"
        d={line('future')}
        strokeOpacity={AHEAD_OPACITY}
        vectorEffect="non-scaling-stroke"
      />
      {path.points
        .filter((point) => point.time !== 'current')
        .map((point) => (
          <circle
            key={point.frameIndex}
            data-part="path-dot"
            data-time={point.time}
            cx={point.position[0].toFixed(3)}
            cy={point.position[2].toFixed(3)}
            r={DOT_RADIUS_PX * metresPerPixel}
            fill="#ffffff"
            fillOpacity={point.time === 'past' ? BEHIND_OPACITY : AHEAD_OPACITY}
            stroke="none"
          />
        ))}
    </g>
  );
}
