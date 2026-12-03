'use client';

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ELEVATION_NOTE_MIN_WIDTH,
  elevationKeysLine,
  elevationRectOf,
  elevationSilhouetteOf,
  elevationSizeLine,
  fitElevation,
  panView,
  slabPoints,
  viewBoxOf,
  zoomView,
  type BevView,
  type ElevationHandle,
  type ElevationKind,
  type PixelSize,
  type SlabPoints,
} from '@/lib/editing';
import type { Point3D } from '@/lib/types';
import { ViewerLabel } from '@/components/workspace';
import { useLang, useTr } from '@/components/language';
import { INSIDE_COLOR } from './BevPoints';
import { SIZE_EDGE_COLOR } from './BevEditor';
import type { EditTarget } from './useBoxEditor';

type Props = {
  kind: ElevationKind;
  /** The box being edited; `null` when no box is selected or it is not in this frame. */
  target: EditTarget | null;
  /** The frame's LiDAR points, when they have arrived. */
  points: readonly Point3D[] | null;
  /** Why the box cannot be changed right now (the handles do not react); `null` = it can. */
  locked: string | null;
  /**
   * The top, the bottom or the box itself was grabbed. Returns false when the
   * drag is not accepted; the pointer then pans the view.
   */
  onDragStart: (handle: ElevationHandle) => boolean;
  /** The pointer is now this many metres ABOVE where it grabbed (at most once per painted frame). */
  onDrag: (metresUp: number) => void;
  /** The pointer was released: the change is taken. */
  onDragEnd: () => void;
  /** The drag was interrupted (the browser took the pointer away): the change is dropped. */
  onDragCancel: () => void;
  /**
   * (usage finding #25) The arrow keys move the box as THIS view shows it
   * (the pointer is over it). The view then says so: a sky border and the
   * keys' line above the size line.
   */
  keysHere?: boolean;
  /** The pointer came into (`true`) or left (`false`) this view. */
  onPointerHere?: (kind: ElevationKind, here: boolean) => void;
  /**
   * (usage finding #26) The size this view shows across (side: Length, front:
   * Width) is the field the reviewer is on: its top and bottom edges — each as
   * long as that size — are lit, and so is the size line.
   */
  sizeLit?: boolean;
};

const NAMES: Record<ElevationKind, string> = { side: 'Side view', front: 'Front view' };
/** What a view is, for assistive technology and for the check scripts. */
const ARIA: Record<ElevationKind, string> = {
  side: 'Side view of the box',
  front: 'Front view of the box',
};
const TITLES: Record<ElevationHandle, { en: string; ko: string }> = {
  top: {
    en: 'Drag: the height of the box. Its bottom stays where it is.',
    ko: '끌면 박스의 높이가 바뀝니다. 바닥은 그대로입니다.',
  },
  bottom: {
    en: 'Drag: the bottom of the box. Its top stays where it is.',
    ko: '끌면 박스의 바닥이 움직입니다. 윗면은 그대로입니다.',
  },
  lift: {
    en: 'Drag: the whole box up or down. Its size stays.',
    ko: '끌면 박스 전체가 위아래로 움직입니다. 크기는 그대로입니다.',
  },
};
/** (#25) What the arrow keys do while the pointer is over the view — said in the tooltip of the box. */
const KEY_TITLES: Record<ElevationKind, { en: string; ko: string }> = {
  side: {
    en: 'Arrow keys, while the pointer is here: ← → the box\'s back / front, ↑ ↓ up / down (Shift: 50 cm).',
    ko: '포인터가 여기 있으면 화살표 키로 움직입니다. ← → 박스의 뒤 / 앞, ↑ ↓ 위 / 아래. Shift를 함께 누르면 50 cm씩 움직입니다.',
  },
  front: {
    en: 'Arrow keys, while the pointer is here: ← → the box\'s right / left (this view faces the box, so its right side is on your left), ↑ ↓ up / down (Shift: 50 cm).',
    ko: '포인터가 여기 있으면 화살표 키로 움직입니다. ← → 박스의 오른쪽 / 왼쪽, ↑ ↓ 위 / 아래. 박스를 마주 보는 화면이라 좌우가 반대입니다. Shift를 함께 누르면 50 cm씩 움직입니다.',
  },
};

/** The square drawn in the middle of the top and of the bottom edge, px. */
const HANDLE_PX = 8;
/** How tall the band along an edge is that grabs it, px — never more than a third of the box. */
const HIT_PX = 14;
/** Below this height on screen (px) the two edges are too close to tell apart: only the box itself is grabbed. */
const MIN_BOX_PX_FOR_HANDLES = 18;
/** Points outside the box: the same quiet sky tone as in the top view. */
const POINT_COLOR = 'rgba(125, 211, 252, 0.6)';

/**
 * (F11) The side view or the front view of the ONE box being edited.
 *
 * A top view cannot show height; this view can. The box is an upright white
 * rectangle (in the side view its FRONT edge is sky), the dataset's own box a
 * dashed outline once the two differ, and the LiDAR points of a slab as thick
 * as the box are painted underneath — the ones inside the box in yellow.
 *
 * What can be dragged is what the top view cannot change: the top edge
 * (height), the bottom edge, and the box itself up or down. Wheel = zoom about
 * the pointer, dragging the background = pan, as in the top view. This
 * component draws and reports; what a drag DOES to the box is `lib/editing`
 * (Immutable Rule #3).
 */
export function ElevationView({
  kind,
  target,
  points,
  locked,
  onDragStart,
  onDrag,
  onDragEnd,
  onDragCancel,
  keysHere = false,
  onPointerHere,
  sizeLit = false,
}: Props) {
  const lang = useLang();
  const t = useTr();
  const rootRef = useRef<HTMLDivElement>(null);

  // (#25) A view that goes away under the pointer (the arrangement flipped)
  // sends no "left": it says so itself, or the keys would stay with a view
  // that is not there.
  const hereRef = useRef<{ here: boolean; report?: Props['onPointerHere'] }>({ here: false });
  useEffect(() => {
    hereRef.current.report = onPointerHere;
  });
  useEffect(() => {
    const state = hereRef.current;
    return () => {
      if (state.here) state.report?.(kind, false);
    };
  }, [kind]);
  const pointerHere = (here: boolean) => {
    hereRef.current.here = here;
    onPointerHere?.(kind, here);
  };
  const [size, setSize] = useState<PixelSize>({ width: 0, height: 0 });

  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const read = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const rect = useMemo(
    () => (target ? elevationRectOf(target.values, kind, target.label) : null),
    [target, kind],
  );
  const labelRect = useMemo(
    () =>
      target?.edited ? elevationSilhouetteOf(target.label, target.values, kind, target.label) : null,
    [target, kind],
  );
  // The points of the slab, relative to the centre of the box as it is drawn.
  const slab: SlabPoints | null = useMemo(
    () => (target && points && points.length > 0 ? slabPoints(points, target.shown.bbox3D, kind) : null),
    [target, points, kind],
  );
  // How far the centre of the box is above the view's origin (the label's centre).
  const centreUp = target ? target.values.translation[2] - target.label.translation[2] : 0;

  // Fitted to the box whenever ANOTHER box becomes the target (or the first
  // size is known). Editing the box, zooming and panning leave the view alone:
  // a view that re-centred while its box is dragged would run away from the
  // pointer. Same "derive from props, keep the previous value" as the top view.
  const targetKey = target ? `${target.frameId}/${target.objectId}` : 'none';
  const sized = size.width > 0 && size.height > 0;
  const [fitted, setFitted] = useState<{ key: string; view: BevView } | null>(null);
  if (sized && rect && fitted?.key !== targetKey) {
    setFitted({ key: targetKey, view: fitElevation(rect, size) });
  }
  const view = sized && rect && fitted?.key === targetKey ? fitted.view : null;

  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const anchor: [number, number] = [event.clientX - box.left, event.clientY - box.top];
      const factor = Math.exp(event.deltaY * 0.0015);
      setFitted((current) =>
        current
          ? {
              key: current.key,
              view: zoomView(
                current.view,
                { width: element.clientWidth, height: element.clientHeight },
                factor,
                anchor,
              ),
            }
          : current,
      );
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  // One pointer gesture at a time: a handle (or the box) being dragged, or the
  // background being dragged to pan the view. Moves are applied once per frame.
  const gesture = useRef<
    { kind: 'box'; y: number; metresPerPixel: number } | { kind: 'pan'; x: number; y: number } | null
  >(null);
  const pending = useRef<number | null>(null);
  const scheduled = useRef(0);
  const flush = () => {
    scheduled.current = 0;
    const metresUp = pending.current;
    pending.current = null;
    if (metresUp !== null) onDrag(metresUp);
  };
  useEffect(() => () => cancelAnimationFrame(scheduled.current), []);
  // (F11) A view that goes away while its handle is held (the arrangement
  // flipped because the window was resized) ends that drag: its release would
  // never arrive, and the editor would wait for it for ever.
  const cancelRef = useRef(onDragCancel);
  useEffect(() => {
    cancelRef.current = onDragCancel;
  });
  useEffect(
    () => () => {
      if (gesture.current?.kind === 'box') cancelRef.current();
    },
    [],
  );

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || gesture.current || !view) return;
    // A number still being typed in the panel is taken first (see `BevEditor`).
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    const handle = (event.target as Element).closest('[data-handle]')?.getAttribute('data-handle');
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* no capture: the drag simply ends at the edge */
    }
    if (handle && onDragStart(handle as ElevationHandle)) {
      // The scale is taken at the press: the view does not move during a drag.
      gesture.current = { kind: 'box', y: event.clientY, metresPerPixel: view.metresPerPixel };
      return;
    }
    gesture.current = { kind: 'pan', x: event.clientX, y: event.clientY };
  };
  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const current = gesture.current;
    if (!current) return;
    if (current.kind === 'box') {
      // Up on screen is a smaller y.
      pending.current = (current.y - event.clientY) * current.metresPerPixel;
      if (scheduled.current === 0) scheduled.current = requestAnimationFrame(flush);
      return;
    }
    const delta: [number, number] = [event.clientX - current.x, event.clientY - current.y];
    gesture.current = { kind: 'pan', x: event.clientX, y: event.clientY };
    setFitted((state) => (state ? { key: state.key, view: panView(state.view, delta) } : state));
  };
  const onPointerUp = () => {
    const current = gesture.current;
    gesture.current = null;
    if (current?.kind !== 'box') return;
    cancelAnimationFrame(scheduled.current);
    flush();
    onDragEnd();
  };
  const onPointerCancel = () => {
    const current = gesture.current;
    gesture.current = null;
    cancelAnimationFrame(scheduled.current);
    scheduled.current = 0;
    pending.current = null;
    if (current?.kind === 'box') onDragCancel();
  };

  const box = view ? viewBoxOf(view, size) : null;
  const px = view ? view.metresPerPixel : 0;
  const heightPx = rect && px > 0 ? (rect.bottom - rect.top) / px : 0;
  const handlesShown = heightPx >= MIN_BOX_PX_FOR_HANDLES;
  const hit = Math.min(HIT_PX, heightPx / 3) * px;
  const middle = rect ? (rect.left + rect.right) / 2 : 0;
  const roomy = size.width >= ELEVATION_NOTE_MIN_WIDTH;
  // The keys are shown as this view's only when they would do something here.
  const keysShown = keysHere && target !== null && !locked && view !== null;

  return (
    <div
      ref={rootRef}
      data-part="elevation"
      data-kind={kind}
      data-points={slab ? slab.inside.length : 0}
      data-inside={slab ? slab.insideCount : 0}
      data-keys={keysShown ? 'true' : undefined}
      onPointerEnter={() => pointerHere(true)}
      onPointerLeave={() => pointerHere(false)}
      className={`absolute inset-0 overflow-hidden rounded-lg border bg-neutral-950 select-none ${
        keysShown ? 'border-sky-400/70' : 'border-zinc-800'
      }`}
    >
      {view && slab && (
        <SlabCanvas slab={slab} centreUp={centreUp} view={view} size={size} />
      )}
      {view && box && rect && (
        <svg
          role="img"
          aria-label={ARIA[kind]}
          width={size.width}
          height={size.height}
          viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
          className="absolute inset-0 touch-none cursor-grab active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          {labelRect && (
            <rect
              data-part="elevation-label"
              x={labelRect.left}
              y={labelRect.top}
              width={labelRect.right - labelRect.left}
              height={labelRect.bottom - labelRect.top}
              fill="none"
              stroke="#a1a1aa"
              strokeWidth={1.5}
              strokeDasharray="5 4"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          )}
          <g data-part="elevation-target" data-locked={locked ? 'true' : undefined}>
            <rect
              data-part="elevation-box"
              data-handle="lift"
              x={rect.left}
              y={rect.top}
              width={rect.right - rect.left}
              height={rect.bottom - rect.top}
              fill="rgba(255,255,255,0.07)"
              stroke="#ffffff"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              style={{ cursor: locked ? 'not-allowed' : 'ns-resize' }}
            >
              <title>{locked ?? `${TITLES.lift[lang]} ${KEY_TITLES[kind][lang]}`}</title>
            </rect>
            {/* The front of the box: its right edge in the side view. (The front
                view looks AT the front — the whole rectangle is the front face.) */}
            {kind === 'side' && (
              <line
                data-part="elevation-front"
                x1={rect.right}
                y1={rect.top}
                x2={rect.right}
                y2={rect.bottom}
                stroke="#38bdf8"
                strokeWidth={4}
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            )}
            {/* (#26) The size field the reviewer is on: the edges as long as it. */}
            {sizeLit && (
              <g data-part="size-edges" pointerEvents="none">
                {[rect.top, rect.bottom].map((y) => (
                  <line
                    key={y}
                    x1={rect.left}
                    y1={y}
                    x2={rect.right}
                    y2={y}
                    stroke={SIZE_EDGE_COLOR}
                    strokeWidth={4}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </g>
            )}
            {handlesShown && (
              <g opacity={locked ? 0.35 : 1}>
                {(['top', 'bottom'] as const).map((edge) => {
                  const y = edge === 'top' ? rect.top : rect.bottom;
                  return (
                    <g key={edge}>
                      <rect
                        x={middle - (HANDLE_PX / 2) * px}
                        y={y - (HANDLE_PX / 2) * px}
                        width={HANDLE_PX * px}
                        height={HANDLE_PX * px}
                        fill="#e4e4e7"
                        stroke="#18181b"
                        strokeWidth={1}
                        vectorEffect="non-scaling-stroke"
                        pointerEvents="none"
                      />
                      {/* What is grabbed is the whole edge, not only the square. */}
                      <rect
                        data-handle={edge}
                        x={rect.left}
                        y={y - hit / 2}
                        width={rect.right - rect.left}
                        height={hit}
                        fill="transparent"
                        style={{ cursor: locked ? 'not-allowed' : 'row-resize' }}
                      >
                        <title>{locked ?? TITLES[edge][lang]}</title>
                      </rect>
                    </g>
                  );
                })}
              </g>
            )}
          </g>
        </svg>
      )}

      <ViewerLabel>{NAMES[kind]}</ViewerLabel>
      {kind === 'side' && roomy && target && (
        <span
          data-part="elevation-note"
          className="absolute top-2 right-2 z-10 pointer-events-none rounded px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 bg-zinc-950/70 ring-1 ring-zinc-700 whitespace-nowrap"
        >
          {t('front of the box →', '박스의 앞쪽 →')}
        </span>
      )}
      {target && !locked && view && !handlesShown && (
        <span
          data-part="elevation-zoom-hint"
          className="absolute top-9 left-2 z-10 max-w-[calc(100%-1rem)] pointer-events-none rounded px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 bg-zinc-950/80 ring-1 ring-zinc-700 whitespace-nowrap"
        >
          {t('Zoom in for the edges', '확대하면 변이 나옵니다')}
        </span>
      )}
      {keysShown && (
        <span
          data-part="elevation-keys"
          title={KEY_TITLES[kind][lang]}
          className="absolute bottom-8 left-2 z-10 max-w-[calc(100%-1rem)] pointer-events-none rounded px-1.5 py-0.5 text-[10px] leading-4 text-sky-200 bg-zinc-950/80 ring-1 ring-sky-400/45 whitespace-nowrap"
        >
          {elevationKeysLine(kind, size.width, lang)}
        </span>
      )}
      {target && (
        <span
          data-part="elevation-size"
          data-lit={sizeLit ? 'true' : undefined}
          className={`absolute bottom-2 left-2 z-10 max-w-[calc(100%-1rem)] pointer-events-none rounded px-1.5 py-0.5 text-[10px] leading-4 bg-zinc-950/70 ring-1 whitespace-nowrap tabular-nums ${
            sizeLit ? 'text-amber-200 ring-amber-400/60' : 'text-zinc-400 ring-zinc-700'
          }`}
        >
          {elevationSizeLine(
            kind,
            kind === 'side' ? target.values.size[1] : target.values.size[0],
            target.values.size[2],
            size.width,
          )}
        </span>
      )}
    </div>
  );
}

/**
 * The points of the slab, on one canvas under the SVG (as `BevPoints` does for
 * the top view). A slab point is `[across, up]` from the box's centre; the view
 * is in metres down from the label's centre, hence `centreUp`.
 */
function SlabCanvas({
  slab,
  centreUp,
  view,
  size,
}: {
  slab: SlabPoints;
  centreUp: number;
  view: BevView;
  size: PixelSize;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || size.width === 0 || size.height === 0) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.width * ratio);
    canvas.height = Math.round(size.height * ratio);
    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, size.width, size.height);

    const box = viewBoxOf(view, size);
    const scale = 1 / view.metresPerPixel;
    const { coords, inside } = slab;
    // Two passes, so the points inside the box are never painted over.
    context.fillStyle = POINT_COLOR;
    const marked: number[] = [];
    for (let i = 0; i < inside.length; i += 1) {
      const x = (coords[i * 2] - box.x) * scale;
      const y = (-(coords[i * 2 + 1] + centreUp) - box.y) * scale;
      if (x < -2 || y < -2 || x > size.width + 2 || y > size.height + 2) continue;
      if (inside[i]) {
        marked.push(x, y);
        continue;
      }
      context.fillRect(x - 1, y - 1, 2, 2);
    }
    context.fillStyle = INSIDE_COLOR;
    for (let i = 0; i < marked.length; i += 2) {
      context.fillRect(marked[i] - 1.5, marked[i + 1] - 1.5, 3, 3);
    }
  }, [slab, centreUp, view, size]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none"
      style={{ width: size.width, height: size.height }}
    />
  );
}
