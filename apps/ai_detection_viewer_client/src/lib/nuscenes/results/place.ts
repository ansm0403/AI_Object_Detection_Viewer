import type { ModelBox3D } from '@/lib/detection3d';
import type { Detection3D, Frame } from '@/lib/types';
import { boxInFrame } from '../box-views';

/**
 * (F10) A model box, placed in a frame of this app so it can be drawn.
 *
 * `boxInFrame` is THE function that places a label (the parser calls it for
 * every annotation, box editing for every edited box). A model box of a
 * nuScenes result file is written in the same terms as a label — global
 * frame, [w, l, h], [w, x, y, z] — so it goes through the same function with
 * the same frame pose, and lands in the same render frame. A model box that
 * agrees with a label is drawn exactly on it; whatever gap is on screen is the
 * model's error, never a difference in conversion.
 */
export type PlacedModelBox = {
  box: ModelBox3D;
  /** The box in the frame's render frame — what `Detection3D.bbox3D` is for a label. */
  bbox3D: Detection3D['bbox3D'];
};

/**
 * Place the model boxes of ONE frame. Returns `[]` when the frame has no pose
 * to place them with (COCO frames, unknown formats): nothing is guessed.
 *
 * The pose is `frame.egoPose` — the one the frame's labels and LiDAR points
 * are drawn with. (Scoring measures a box's distance from the car at LiDAR
 * time, `frame.lidarEgoPose`; that is a different question from where to draw.)
 */
export function placeModelBoxes(boxes: readonly ModelBox3D[], frame: Frame): PlacedModelBox[] {
  const pose = frame.egoPose;
  if (!pose) return [];
  return boxes.map((box) => ({
    box,
    bbox3D: boxInFrame({ translation: box.center, size: box.size, rotation: box.rotation }, pose),
  }));
}
