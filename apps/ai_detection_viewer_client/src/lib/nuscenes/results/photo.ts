import type { ModelBox3D } from '@/lib/detection3d';
import type { Frame } from '@/lib/types';
import { boxInCamera } from '../box-views';

/**
 * (F10 step B) The frame with ONE model box added to its photos.
 *
 * A model box is a 3D box; to see what is really at that spot it is projected
 * into each camera's photo — with `boxInCamera`, the function that projects
 * the labels, and each photo's own calibration. The result is an ordinary 2D
 * box under the model box's own id (Immutable Rule #1: same object, same id),
 * so everything that already works for a selected label works for it: the
 * photo switches to the camera that sees it, zooms on it, draws its projected
 * 3D box, and the thumbnails mark where it is.
 *
 * Only the selected box is added (the photo is the supporting view — Rule #5;
 * all the model's boxes are in the 3D view). A camera that does not see the
 * box gets nothing; a view without calibration is left as it is.
 */
export function frameWithModelBox(frame: Frame, box: ModelBox3D): Frame {
  if (!frame.cameras) return frame;
  const geometry = { translation: box.center, size: box.size, rotation: box.rotation };
  const cameras = frame.cameras.map((view) => {
    if (!view.calibration) return view;
    const projected = boxInCamera(geometry, {
      egoPose: view.calibration.egoPose,
      sensor: view.calibration.sensor,
      intrinsic: view.calibration.intrinsic,
      imageWidth: view.imageWidth,
      imageHeight: view.imageHeight,
    });
    if (!projected) return view;
    return {
      ...view,
      detections2D: [...view.detections2D, { id: box.id, class: box.class, confidence: box.score, ...projected }],
    };
  });
  // The top-level fields ARE the default camera's view (`Frame.cameras` invariant).
  return { ...frame, cameras, detections2D: cameras[0].detections2D };
}
