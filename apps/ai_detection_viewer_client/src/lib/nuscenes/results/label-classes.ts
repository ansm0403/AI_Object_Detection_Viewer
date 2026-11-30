import type { Detection3D } from '@/lib/types';
import { detectionClassOfLabel } from './classes';

/**
 * (F10) The labels that belong to the chosen DETECTION classes.
 *
 * While 3D results are on screen the class chips carry the ten detection names
 * (a model box is named "pedestrian", a label "person"). One chip must act on
 * both: a model box is kept by its own name, a label by the detection class it
 * counts as. A label of a class the task leaves out (a bicycle rack, an animal)
 * belongs to no chip, so it is hidden as soon as any chip is chosen.
 *
 * @param classes  Detection class names; EMPTY = every class (the store's
 *                 convention) → every label, also those the task leaves out.
 */
export function selectLabelIdsOfClasses(
  detections: readonly Pick<Detection3D, 'id' | 'class'>[],
  classes: ReadonlySet<string>,
): Set<string> {
  const ids = new Set<string>();
  const every = classes.size === 0;
  for (const detection of detections) {
    if (every) {
      ids.add(detection.id);
      continue;
    }
    const name = detectionClassOfLabel(detection.class);
    if (name !== null && classes.has(name)) ids.add(detection.id);
  }
  return ids;
}
