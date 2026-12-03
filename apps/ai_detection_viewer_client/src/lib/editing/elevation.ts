import * as THREE from 'three';
import type { Detection3D, Point3D } from '@/lib/types';
import type { BevPoint } from './bev';
import { isValidBoxValues, normalizeAngle, type BoxValues } from './box';
import { MAX_BOX_SIZE, MAX_LIFT, MIN_BOX_SIZE } from './gestures';
import { MAX_METRES_PER_PIXEL, MIN_METRES_PER_PIXEL, type BevView, type PixelSize } from './view';

/**
 * The side view and the front view of the box being edited (F11).
 *
 * A top view cannot show height. These two views can: like the elevations next
 * to a floor plan, they look at the ONE box from its side and from its front.
 *
 *  - side view:  seen from the box's right-hand side. Across = the box's
 *                LENGTH, its front to the right.
 *  - front view: facing the front of the box. Across = the box's WIDTH, its
 *                left side to the right (as an oncoming car is seen).
 *  - up is up in both: the height of the box.
 *
 * The views follow the BOX's own axes, not the screen's: a box that stands at
 * an angle is still an upright rectangle here, and "across" is exactly its
 * length or its width. A nuScenes box is turned about the vertical axis only
 * (measured: `box.ts`), so its "up" is gravity's and one number — metres up —
 * is all a drag in these views has to report.
 *
 * A point of a view is `[x, y]` in metres like a top-view point (`BevPoint`),
 * so the zoom / pan / viewBox math of `view.ts` is shared:
 *   x = metres across, from the centre of the box;
 *   y = metres DOWN from the centre of the REFERENCE box (the dataset's label)
 *       — down, because the screen's y grows downwards.
 * The vertical origin is the label, not the box being edited: the box then
 * moves in the view when it is lifted, instead of the world moving around it.
 *
 * Pure math (Immutable Rule #3): no React, no store, no DOM.
 */
export type ElevationKind = 'side' | 'front';

export const ELEVATION_KINDS: readonly ElevationKind[] = ['side', 'front'];

/** A rectangle of a view, in view points (so `top < bottom`: y grows downwards). */
export type ElevationRect = { left: number; right: number; top: number; bottom: number };

/**
 * How far beyond the box, along the direction a view looks, a point may be and
 * still be drawn (metres, each way). The view draws a SLAB as thick as the box:
 * without it the parked car next door and the wall behind would lie on top of
 * the box. The margin keeps the points on the box's own surface when the box
 * is a little too narrow for the object.
 */
export const SLAB_MARGIN = 0.3;

/**
 * The rectangle the box makes in a view.
 * @param reference The box the vertical origin is taken from (the label).
 */
export function elevationRectOf(
  values: BoxValues,
  kind: ElevationKind,
  reference: BoxValues,
): ElevationRect {
  const [width, length, height] = values.size;
  const half = (kind === 'side' ? length : width) / 2;
  const up = values.translation[2] - reference.translation[2];
  return { left: -half, right: half, top: -(up + height / 2), bottom: -(up - height / 2) };
}

/**
 * The outline ANOTHER box (the label the edit started from) makes in the view
 * of `values`.
 *
 * The view is laid along the axes of `values`. A box that sits elsewhere, or is
 * turned differently, is seen at an angle: what shows is its silhouette — still
 * an upright rectangle, because both boxes share the vertical axis — whose
 * width is the extent of its turned footprint along the view's "across" axis.
 * For a box with the same place and heading this is `elevationRectOf`.
 */
export function elevationSilhouetteOf(
  other: BoxValues,
  values: BoxValues,
  kind: ElevationKind,
  reference: BoxValues,
): ElevationRect {
  const [width, length, height] = other.size;
  const ax = Math.cos(values.yaw);
  const ay = Math.sin(values.yaw);
  const dx = other.translation[0] - values.translation[0];
  const dy = other.translation[1] - values.translation[1];
  // Where the other box's centre is along the view's "across" axis:
  // the box's front for the side view, its left for the front view.
  const centre = kind === 'side' ? dx * ax + dy * ay : -dx * ay + dy * ax;
  const turn = normalizeAngle(other.yaw - values.yaw);
  const c = Math.abs(Math.cos(turn));
  const s = Math.abs(Math.sin(turn));
  const half = kind === 'side' ? (c * length + s * width) / 2 : (s * length + c * width) / 2;
  const up = other.translation[2] - reference.translation[2];
  return {
    left: centre - half,
    right: centre + half,
    top: -(up + height / 2),
    bottom: -(up - height / 2),
  };
}

/** The LiDAR points a view draws, relative to the CENTRE of the box as it is drawn. */
export type SlabPoints = {
  /** Pairs `[across, up]`, metres from the centre of the box (up is positive upwards). */
  coords: number[];
  /** Per point: is it inside the box? (Those are drawn in another colour.) */
  inside: boolean[];
  /** How many are inside — the same count as `countInside` for the same box. */
  insideCount: number;
};

/**
 * The points of a frame that a view of this box draws: the slab as thick as
 * the box (plus `margin`) along the direction the view looks, brought into
 * the box's own axes.
 *
 * Both the points and the box are in the render frame; the box's rotation
 * there already holds the tilt of the car, so its third axis is the box's own
 * "up" whatever the road does. The same per-point math as `makeInsideTest`,
 * keeping the coordinates instead of only comparing them.
 *
 * `reach` bounds how far across and how far up or down a point may be
 * (metres from the box's faces) — a view never shows more than its
 * surroundings, and a frame has thousands of points.
 */
export function slabPoints(
  points: readonly Point3D[],
  bbox3D: Detection3D['bbox3D'],
  kind: ElevationKind,
  { margin = SLAB_MARGIN, reach = 30 }: { margin?: number; reach?: number } = {},
): SlabPoints {
  const [cx, cy, cz] = bbox3D.center;
  const [length, width, height] = bbox3D.size;
  const r = bbox3D.rotation ?? [0, 0, 0, 1];
  const e = new THREE.Matrix4().makeRotationFromQuaternion(
    new THREE.Quaternion(r[0], r[1], r[2], r[3]).invert(),
  ).elements;
  const hx = length / 2;
  const hy = width / 2;
  const hz = height / 2;
  // side view: looks along the box's left axis, shows its front axis;
  // front view: looks along the front axis, shows the left axis.
  const side = kind === 'side';
  const depthLimit = (side ? hy : hx) + margin;
  const acrossLimit = (side ? hx : hy) + reach;
  const upLimit = hz + reach;
  const coords: number[] = [];
  const inside: boolean[] = [];
  let insideCount = 0;
  for (const point of points) {
    const dx = point.x - cx;
    const dy = point.y - cy;
    const dz = point.z - cz;
    // Column-major 4×4: row i of the rotation is (e[i], e[i + 4], e[i + 8]).
    const front = e[0] * dx + e[4] * dy + e[8] * dz;
    const left = e[1] * dx + e[5] * dy + e[9] * dz;
    if (Math.abs(side ? left : front) > depthLimit) continue;
    const across = side ? front : left;
    if (Math.abs(across) > acrossLimit) continue;
    const up = e[2] * dx + e[6] * dy + e[10] * dz;
    if (Math.abs(up) > upLimit) continue;
    const isInside = Math.abs(front) <= hx && Math.abs(left) <= hy && Math.abs(up) <= hz;
    coords.push(across, up);
    inside.push(isInside);
    if (isInside) insideCount += 1;
  }
  return { coords, inside, insideCount };
}

/**
 * Metres kept free around the box when a view is fitted to it: a third of its
 * larger side, but never less than half a metre (a pedestrian is not left as a
 * dot) nor more than 1.5 m (a bus does not shrink to a line).
 */
const FIT_MARGIN_MIN_METRES = 0.5;
const FIT_MARGIN_MAX_METRES = 1.5;
/** Pixels of a view's height that its name tag and its size line take: the box is fitted into the rest. */
export const ELEVATION_RESERVED_PX = 56;

const clampScale = (value: number) =>
  Math.min(MAX_METRES_PER_PIXEL, Math.max(MIN_METRES_PER_PIXEL, value));

/** A view centred on a rectangle (the box), with room around it to see what it stands on. */
export function fitElevation(rect: ElevationRect, size: PixelSize): BevView {
  const across = rect.right - rect.left;
  const up = rect.bottom - rect.top;
  const margin = Math.min(
    FIT_MARGIN_MAX_METRES,
    Math.max(FIT_MARGIN_MIN_METRES, 0.3 * Math.max(across, up)),
  );
  const width = Math.max(1, size.width);
  const height = Math.max(40, size.height - ELEVATION_RESERVED_PX);
  const centre: BevPoint = [(rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2];
  return {
    centre,
    metresPerPixel: clampScale(Math.max((across + 2 * margin) / width, (up + 2 * margin) / height)),
  };
}

/**
 * What can be grabbed in a side / front view. These views change what a top
 * view cannot show, and nothing else:
 *  - `top`:    the top face follows the pointer; the BOTTOM stays (height).
 *  - `bottom`: the bottom face follows the pointer; the TOP stays (height, and
 *              how high the box sits).
 *  - `lift`:   the whole box moves up or down; its size stays.
 */
export type ElevationHandle = 'top' | 'bottom' | 'lift';

export const ELEVATION_HANDLES: readonly ElevationHandle[] = ['top', 'bottom', 'lift'];

const clampSize = (value: number) => Math.min(MAX_BOX_SIZE, Math.max(MIN_BOX_SIZE, value));

/**
 * The box after dragging `handle` by `metresUp` (positive = up) in a side or
 * front view.
 *
 * `start` is the box as it was when the drag BEGAN, as in `dragBox`: dragging
 * back to where it started gives the start box back exactly. The limits are
 * the ones the number fields have — a height of 0.1 … 50 m, and a bottom no
 * further than 20 m above or below the bottom of `label`. x, y, width, length
 * and yaw are never changed here.
 */
export function dragElevation(
  start: BoxValues,
  handle: ElevationHandle,
  metresUp: number,
  label: BoxValues,
): BoxValues {
  if (!Number.isFinite(metresUp)) return start;
  const [x, y, z] = start.translation;
  const [width, length, height] = start.size;
  const labelBottom = label.translation[2] - label.size[2] / 2;
  const lowest = labelBottom - MAX_LIFT;
  const highest = labelBottom + MAX_LIFT;
  const bottom = z - height / 2;
  const top = z + height / 2;

  let newBottom = bottom;
  let newTop = top;
  if (handle === 'top') {
    newTop = bottom + clampSize(height + metresUp);
  } else if (handle === 'bottom') {
    // The bottom may not leave the ±20 m band, and the box may not become
    // thinner than the smallest box or taller than the largest.
    const wanted = Math.min(highest, Math.max(lowest, bottom + metresUp));
    newBottom = top - clampSize(top - wanted);
  } else {
    newBottom = Math.min(highest, Math.max(lowest, bottom + metresUp));
    newTop = newBottom + height;
  }
  const newHeight = newTop - newBottom;
  const next: BoxValues = {
    translation: [x, y, (newTop + newBottom) / 2],
    size: [width, length, newHeight],
    yaw: start.yaw,
  };
  return isValidBoxValues(next) ? next : start;
}

/**
 * (usage finding #25) The box moved by an arrow key pressed while the pointer
 * is over a side / front view: `delta` is AS THAT VIEW SHOWS IT (metres; x
 * right, y down), the way `nudgeBox` takes a step as the top view shows it.
 *
 *  - across: the side view's right is the box's FRONT; the front view's right
 *    is the box's LEFT (it faces the box, as an oncoming car is seen).
 *  - up / down: the whole box, within the same ±20 m band as dragging it
 *    (`dragElevation` with `lift`).
 *
 * Size and heading never change; a step that would leave the band is not taken.
 */
export function nudgeInElevation(
  values: BoxValues,
  kind: ElevationKind,
  delta: BevPoint,
  label: BoxValues,
): BoxValues {
  const [across, down] = delta;
  if (!Number.isFinite(across) || !Number.isFinite(down)) return values;
  const ax = Math.cos(values.yaw);
  const ay = Math.sin(values.yaw);
  // The view's "right" in the world: the box's front, or its left.
  const [ux, uy] = kind === 'side' ? [ax, ay] : [-ay, ax];
  const [x, y, z] = values.translation;
  const moved: BoxValues = { ...values, translation: [x + across * ux, y + across * uy, z] };
  return down === 0 ? moved : dragElevation(moved, 'lift', -down, label);
}
