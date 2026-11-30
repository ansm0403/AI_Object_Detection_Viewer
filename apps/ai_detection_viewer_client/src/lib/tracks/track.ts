import * as THREE from 'three';
import type { Detection3D, Frame } from '@/lib/types';
import {
  egoToGlobal,
  egoToThree,
  globalToEgo,
  threeToEgo,
  type Pose,
  type Vec3,
} from '@/lib/geometry/transforms';

/**
 * The path of one object through a scene (F9).
 *
 * A TRACK is the same object's boxes, frame after frame — possible on nuScenes
 * because the object id (`Detection3D.id`, the `instance` token) is the same in
 * every frame. A PATH is that track drawn in ONE frame: where the box was in
 * each frame, as seen from where the car is now.
 *
 * Why this needs a conversion: every frame stores its boxes relative to the car
 * AT THAT MOMENT (`lib/nuscenes/box-views`). The car moves — up to 250 m over a
 * shipped scene — so a position taken from another frame as it is would be off
 * by the car's own movement (median 25 m, up to 96 m in the default scene,
 * measured 2026-11-30). Each position is therefore taken out to the GLOBAL
 * frame (fixed to the map) with its own frame's car pose, and brought back in
 * with the car pose of the frame on screen. The four steps are the existing
 * functions of `lib/geometry/transforms`; nothing new is derived here.
 *
 * What a path does and does not say (Immutable Rule #6): each POINT is a box
 * position that is in the data (or in the reviewer's edit of it). The LINE
 * between two points is drawn straight because nothing is known in between —
 * keyframes are about 0.5 s apart. It is not the way the object went.
 *
 * Pure (Immutable Rule #3): no React, no store.
 */

/** Where one box of the track is. */
export type TrackPoint = {
  /** Position of the frame in the scene's frame list (0-based). */
  frameIndex: number;
  frameId: string;
  /** The box's bottom centre in the GLOBAL frame, metres. */
  global: Vec3;
};

/** One object's boxes over a scene, in frame order. */
export type Track = {
  objectId: string;
  points: TrackPoint[];
};

/** Past, present or future, relative to the frame on screen. */
export type PathTime = 'past' | 'current' | 'future';

export type PathPoint = {
  frameIndex: number;
  frameId: string;
  /** Position in the render frame of the frame on screen. */
  position: Vec3;
  time: PathTime;
};

/** Two neighbouring frames of the object, joined. Indices into `Path.points`. */
export type PathSegment = {
  from: number;
  to: number;
  /** `past` up to the frame on screen, `future` after it. */
  time: Exclude<PathTime, 'current'>;
};

/** A track as one frame shows it. */
export type Path = {
  objectId: string;
  points: PathPoint[];
  segments: PathSegment[];
};

const IDENTITY: readonly [number, number, number, number] = [0, 0, 0, 1];
const scratchUp = new THREE.Vector3();
const scratchQuat = new THREE.Quaternion();

/**
 * The centre of the box's bottom face, in the render frame the box is in.
 *
 * The centre of the box, moved down half its height along the box's OWN
 * vertical axis (its local z: `nuSizeToLocal` lays length, width, height along
 * local x, y, z). No assumption about which way that axis points in the frame
 * — the car is not always level, and an edited box is handled like any other.
 * The path is drawn through these points so that it lies under the boxes, on
 * what they stand on, instead of running through their middles.
 */
export function bottomCentreOf(bbox3D: Detection3D['bbox3D']): Vec3 {
  const [cx, cy, cz] = bbox3D.center;
  const half = bbox3D.size[2] / 2;
  const r = bbox3D.rotation ?? IDENTITY;
  scratchUp.set(0, 0, 1).applyQuaternion(scratchQuat.set(r[0], r[1], r[2], r[3]));
  return [cx - scratchUp.x * half, cy - scratchUp.y * half, cz - scratchUp.z * half];
}

/**
 * The track of one object: its box in every frame that has it, in frame order.
 *
 * A frame without a car pose (COCO, unknown formats) cannot place its boxes on
 * the map and contributes nothing — on such data every track is empty. A frame
 * the object is not in is simply skipped; `frameIndex` then jumps, and
 * `pathOf` does not join across the jump.
 */
export function trackOf(frames: readonly Frame[], objectId: string): Track {
  const points: TrackPoint[] = [];
  frames.forEach((frame, frameIndex) => {
    if (!frame.egoPose) return;
    const box = frame.detections3D.find((detection) => detection.id === objectId);
    if (!box) return;
    points.push({
      frameIndex,
      frameId: frame.id,
      global: egoToGlobal(threeToEgo(bottomCentreOf(box.bbox3D)), frame.egoPose),
    });
  });
  return { objectId, points };
}

/**
 * The point of the track that is nearest in time to a frame: the object's box
 * in that frame if it has one, else in the closest frame it is in (the earlier
 * one on a tie). `null` for an empty track.
 */
export function nearestPoint(track: Track, frameIndex: number): TrackPoint | null {
  let best: TrackPoint | null = null;
  for (const point of track.points) {
    if (best === null || Math.abs(point.frameIndex - frameIndex) < Math.abs(best.frameIndex - frameIndex)) {
      best = point;
    }
  }
  return best;
}

/** A global point in the render frame of the frame whose car pose is `egoPose`. */
export function globalToRender(global: Vec3, egoPose: Pose): Vec3 {
  return egoToThree(globalToEgo(global, egoPose));
}

/**
 * The track as the frame on screen shows it.
 *
 * @param egoPose       The car pose of the frame on screen.
 * @param currentIndex  That frame's position in the scene's frame list. Splits
 *                      the path into what lies behind (`past`) and ahead
 *                      (`future`). The object does not have to be in that
 *                      frame: the whole path is then past, or future.
 *
 * Only NEIGHBOURING frames are joined. If the object is missing from a frame
 * in between, the path has a gap there — a line across it would claim a
 * position for a frame that has none.
 */
export function pathOf(track: Track, egoPose: Pose, currentIndex: number): Path {
  const points: PathPoint[] = track.points.map((point) => ({
    frameIndex: point.frameIndex,
    frameId: point.frameId,
    position: globalToRender(point.global, egoPose),
    time:
      point.frameIndex < currentIndex ? 'past' : point.frameIndex > currentIndex ? 'future' : 'current',
  }));
  const segments: PathSegment[] = [];
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].frameIndex !== points[i - 1].frameIndex + 1) continue;
    segments.push({ from: i - 1, to: i, time: points[i].frameIndex <= currentIndex ? 'past' : 'future' });
  }
  return { objectId: track.objectId, points, segments };
}
