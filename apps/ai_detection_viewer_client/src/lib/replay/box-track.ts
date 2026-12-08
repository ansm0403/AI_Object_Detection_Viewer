/**
 * F14 — the boxes to draw at a moment of the stream.
 *
 * nuScenes has hand-made boxes only at keyframes, about twice a second. The
 * stream shows a LiDAR sweep 20 times a second. Between two keyframes there is NO
 * measured box — what is drawn there is filled in by this module:
 *
 *   t is exactly a keyframe       → that keyframe's boxes, `measured`
 *   t is between keyframes a and b → for each object that is in BOTH, the box
 *                                    partway from a to b, `interpolated`
 *   only a is known (b has not arrived, or the recording ends) → a's boxes,
 *                                    unchanged, `held`
 *
 * `interpolated` and `held` boxes are NOT measurements of that moment. Every box
 * carries its `source`, and the screen must draw the three differently and say so
 * (Immutable Rule #6). An object that is in only one of the two keyframes is not
 * filled in at all: it is drawn only at the keyframe it belongs to.
 *
 * The filling happens in the GLOBAL (map) frame, where a parked car stands still
 * no matter how the ego car moves; the result is then brought into the render
 * frame of the sweep being shown (`boxInSweepFrame`). (The keyframe view's tween,
 * `BBox3D`, blends two render-frame poses that belong to two different ego
 * poses; with an ego pose per sweep that shortcut is not needed here.)
 *
 * The server sends each keyframe's boxes one keyframe EARLY, which only a
 * recording allows — so `b` is normally known by the time it is needed.
 *
 * Pure (uses three.js math through lib/geometry, so it runs on the screen's
 * thread, not in the worker).
 */
import { lerpVec3, slerpQuat } from '@/lib/geometry';
import { boxInFrame, type GlobalBoxGeometry } from '@/lib/nuscenes/box-views';
import type { Detection3D } from '@/lib/types';
import type { Pose, ReplayBox } from './types';

/** Where a drawn box comes from. Only `measured` is a label of that very moment. */
export type BoxSource = 'measured' | 'interpolated' | 'held';

export type StreamBox = {
  /** The object's instance token — the id the rest of the app selects by (Rules #1, #2). */
  id: string;
  category: string;
  source: BoxSource;
  /** Global frame, nuScenes conventions. */
  geometry: GlobalBoxGeometry;
};

export type BoxesAt = {
  boxes: StreamBox[];
  /** What the boxes as a whole are: all three sources never mix at one moment. `none` = nothing to draw. */
  source: BoxSource | 'none';
  /** The keyframe(s) the boxes come from (microseconds). */
  fromUs: number | null;
  toUs: number | null;
};

/** Keyframes further apart than this are not bridged (nuScenes gaps are 0.4–0.6 s). */
const MAX_GAP_US = 1_200_000;
/** How many keyframes are remembered. Two are needed; a few more absorb early arrivals. */
const KEEP = 6;

type KeyframeSet = { timeUs: number; boxes: Map<string, ReplayBox> };

export class BoxTrack {
  private sets: KeyframeSet[] = [];

  /** Remembers one keyframe's boxes. A keyframe sent again (after a seek) replaces the old copy. */
  add(timeUs: number, boxes: readonly ReplayBox[]): void {
    const set: KeyframeSet = { timeUs, boxes: new Map(boxes.map((b) => [b.id, b])) };
    const at = this.sets.findIndex((s) => s.timeUs >= timeUs);
    if (at < 0) this.sets.push(set);
    else if (this.sets[at].timeUs === timeUs) this.sets[at] = set;
    else this.sets.splice(at, 0, set);
    while (this.sets.length > KEEP) this.sets.shift();
  }

  /** Forgets everything (a seek or a new scene: the keyframes around the new moment are sent again). */
  clear(): void {
    this.sets = [];
  }

  /** The keyframe times currently known, oldest first. */
  knownTimesUs(): number[] {
    return this.sets.map((s) => s.timeUs);
  }

  at(timeUs: number): BoxesAt {
    let a: KeyframeSet | null = null;
    let b: KeyframeSet | null = null;
    for (const set of this.sets) {
      if (set.timeUs <= timeUs) a = set;
      else {
        b = set;
        break;
      }
    }
    if (!a) return { boxes: [], source: 'none', fromUs: null, toUs: null };

    if (a.timeUs === timeUs) {
      return { boxes: all(a, 'measured'), source: 'measured', fromUs: a.timeUs, toUs: a.timeUs };
    }
    if (!b || b.timeUs - a.timeUs > MAX_GAP_US) {
      // Too far past the last label to bridge: keep it only while it is recent.
      if (timeUs - a.timeUs > MAX_GAP_US) return { boxes: [], source: 'none', fromUs: null, toUs: null };
      return { boxes: all(a, 'held'), source: 'held', fromUs: a.timeUs, toUs: null };
    }

    const u = (timeUs - a.timeUs) / (b.timeUs - a.timeUs);
    const boxes: StreamBox[] = [];
    for (const [id, from] of a.boxes) {
      const to = b.boxes.get(id);
      if (!to) continue; // in one keyframe only: not filled in
      boxes.push({ id, category: from.category, source: 'interpolated', geometry: between(from, to, u) });
    }
    return { boxes, source: 'interpolated', fromUs: a.timeUs, toUs: b.timeUs };
  }
}

function all(set: KeyframeSet, source: BoxSource): StreamBox[] {
  return [...set.boxes.values()].map((b) => ({
    id: b.id,
    category: b.category,
    source,
    geometry: { translation: b.translation, size: b.size, rotation: b.rotation },
  }));
}

/** The box a fraction `u` of the way from one keyframe's label to the next, in the global frame. */
function between(from: ReplayBox, to: ReplayBox, u: number): GlobalBoxGeometry {
  // slerpQuat takes [x, y, z, w]; nuScenes writes [w, x, y, z].
  const [fw, fx, fy, fz] = from.rotation;
  const [tw, tx, ty, tz] = to.rotation;
  const [x, y, z, w] = slerpQuat([fx, fy, fz, fw], [tx, ty, tz, tw], u);
  return {
    translation: lerpVec3(from.translation, to.translation, u),
    size: lerpVec3(from.size, to.size, u),
    rotation: [w, x, y, z],
  };
}

/**
 * A stream box in the render frame of the sweep being shown: global → that
 * sweep's ego pose → the y-up render frame. The same conversion the keyframe view
 * uses (`boxInFrame`), with the sweep's ego pose instead of the keyframe's.
 */
export function boxInSweepFrame(box: StreamBox, sweepEgoPose: Pose): Detection3D['bbox3D'] {
  return boxInFrame(box.geometry, sweepEgoPose);
}
