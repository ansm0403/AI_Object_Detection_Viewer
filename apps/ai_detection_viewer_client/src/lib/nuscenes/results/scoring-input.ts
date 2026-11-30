import type { DetectionResults, QuatWXYZ, Vec3 } from '@/lib/detection3d';
import type { BoxGeometry, ScoringFrame, ScoringLabel } from '@/lib/detection3d/rules';
import { BICYCLE_RACK_CLASS } from '@/lib/evaluation/classes';
import {
  egoQuatToGlobal,
  egoToGlobal,
  threeQuatToEgo,
  threeToEgo,
  type Pose,
} from '@/lib/geometry/transforms';
import type { Detection3D, Frame } from '@/lib/types';
import { detectionClassOfLabel } from './classes';

/**
 * (F10 step B) This app's frames → what the scorer takes (`ScoringFrame`).
 *
 * Four things the nuScenes benchmark does when it loads the labels are done
 * here (devkit `eval/common/loaders.py`: `load_gt`, `add_center_dist`):
 *
 *  1. GLOBAL frame. The benchmark compares boxes in the dataset's global frame.
 *     A model box is already written there. A label was taken into the frame
 *     of the car when it was parsed; it is taken back with the exact inverse
 *     functions (F8: 2.3e-13 m on the shipped data).
 *  2. The vehicle's position is the one at LIDAR time (`Frame.lidarEgoPose`) —
 *     a class's scoring distance is measured from there. Frames prepped before
 *     format 1.4 do not have it; the frame's own (camera-time) pose is then
 *     used, which moves a handful of boxes across a distance limit.
 *  3. Points = LiDAR points + radar points.
 *  4. A label's velocity is not in the dataset: it is the difference of the
 *     object's positions in the frames before and after (devkit
 *     `NuScenes.box_velocity`, ported in `labelVelocity`).
 */

const IDENTITY: [number, number, number, number] = [0, 0, 0, 1];

/** A label's box in the global frame — the inverse of `boxInFrame`. */
function worldGeometry(bbox3D: Detection3D['bbox3D'], pose: Pose): BoxGeometry {
  const [length, width, height] = bbox3D.size;
  return {
    center: egoToGlobal(threeToEgo(bbox3D.center), pose) as Vec3,
    size: [width, length, height],
    rotation: egoQuatToGlobal(threeQuatToEgo(bbox3D.rotation ?? IDENTITY), pose.rotation) as QuatWXYZ,
  };
}

/** Where one object is in one frame of its scene. */
type Sighting = { frameIndex: number; center: Vec3; time: number | undefined };

/**
 * A label's velocity over the ground, in m/s (devkit `box_velocity`):
 * - with the object in a frame before AND after: (after − before) / time,
 * - with only one of them: the difference to this frame,
 * - alone, or with more than 1.5 s between the two (3 s for before-and-after):
 *   unknown.
 * "Before" and "after" are the nearest frames the object is labelled in — the
 * dataset's `prev` / `next` links.
 *
 * @param sightings  The object's sightings in scene order.
 * @param at         Which of them is the label in question.
 */
export function labelVelocity(sightings: readonly Sighting[], at: number): [number, number] | null {
  const hasPrev = at > 0;
  const hasNext = at < sightings.length - 1;
  if (!hasPrev && !hasNext) return null;
  const first = sightings[hasPrev ? at - 1 : at];
  const last = sightings[hasNext ? at + 1 : at];
  if (first.time === undefined || last.time === undefined) return null;
  const seconds = 1e-6 * last.time - 1e-6 * first.time;
  const limit = hasPrev && hasNext ? 3 : 1.5;
  if (seconds > limit) return null;
  return [(last.center[0] - first.center[0]) / seconds, (last.center[1] - first.center[1]) / seconds];
}

/**
 * The frames to score: every frame of `scenes` that the result file has an
 * entry for, in the FILE's order (ties between equal scores are broken by that
 * order, as in the devkit).
 *
 * @param scenes  Each scene's frames in scene order. Velocities are computed
 *                within a scene; pass WHOLE scenes, not the covered frames only.
 */
export function scoringFramesOf(
  scenes: readonly (readonly Frame[])[],
  results: DetectionResults,
): ScoringFrame[] {
  const built = new Map<string, ScoringFrame>();
  for (const frames of scenes) {
    if (!frames.some((frame) => results.byFrame.has(frame.id))) continue;

    // Where each object is, frame by frame — for the velocities.
    const worldOf = new Map<Frame, Map<string, BoxGeometry>>();
    const sightings = new Map<string, Sighting[]>();
    frames.forEach((frame, frameIndex) => {
      const pose = frame.egoPose;
      if (!pose) return;
      const boxes = new Map<string, BoxGeometry>();
      for (const detection of frame.detections3D) {
        const geometry = worldGeometry(detection.bbox3D, pose);
        boxes.set(detection.id, geometry);
        const list = sightings.get(detection.id) ?? [];
        list.push({ frameIndex, center: geometry.center, time: frame.timestamp });
        sightings.set(detection.id, list);
      }
      worldOf.set(frame, boxes);
    });

    frames.forEach((frame, frameIndex) => {
      const boxes = results.byFrame.get(frame.id);
      const world = worldOf.get(frame);
      if (!boxes || !world) return;
      const labels: ScoringLabel[] = [];
      const regions: BoxGeometry[] = [];
      for (const detection of frame.detections3D) {
        const geometry = world.get(detection.id);
        if (!geometry) continue;
        if (detection.class === BICYCLE_RACK_CLASS) regions.push(geometry);
        const seen = sightings.get(detection.id) ?? [];
        const lidar = detection.annotation?.lidarPoints;
        const radar = detection.annotation?.radarPoints;
        labels.push({
          ...geometry,
          id: detection.id,
          class: detectionClassOfLabel(detection.class),
          velocity: labelVelocity(seen, seen.findIndex((s) => s.frameIndex === frameIndex)),
          attribute: detection.annotation?.attribute ?? null,
          points: lidar === undefined && radar === undefined ? null : (lidar ?? 0) + (radar ?? 0),
        });
      }
      const ego = (frame.lidarEgoPose ?? frame.egoPose) as Pose;
      built.set(frame.id, {
        id: frame.id,
        ego: [ego.translation[0], ego.translation[1]],
        labels,
        boxes,
        regions,
      });
    });
  }
  // The file's order.
  const ordered: ScoringFrame[] = [];
  for (const frameId of results.byFrame.keys()) {
    const frame = built.get(frameId);
    if (frame) ordered.push(frame);
  }
  return ordered;
}
