// By file, not through the folder's index: this module is in the Worker's chunk,
// and the index also exports the whole scorer.
import { modelBoxId } from '@/lib/detection3d/ids';
import type { ModelBox3D } from '@/lib/detection3d/types';

/**
 * (F10) One box of a nuScenes result file → the app's `ModelBox3D`, or the
 * reason it cannot be used.
 *
 * A box of the file (nuscenes-devkit `eval/detection/README.md`):
 *   translation      [x, y, z]      centre in the GLOBAL frame, metres
 *   size             [w, l, h]      width, length, height, metres
 *   rotation         [w, x, y, z]   orientation in the global frame
 *   velocity         [vx, vy]       m/s
 *   detection_name   one of the ten detection classes
 *   detection_score  the model's score
 *   attribute_name   an attribute, or ""
 *   sample_token     the frame (repeats the key the box is listed under)
 *
 * The values are kept AS WRITTEN: the app's `ModelBox3D` uses the same frame,
 * the same size order and the same quaternion order, so reading a box is
 * checking it — no coordinate is converted here (that happens where a box is
 * drawn, with the functions that place the labels). The one touch: the
 * rotation is scaled to length 1 (a file with rounded numbers is off by a few
 * 1e-6), which is what every use of a quaternion as a rotation assumes.
 *
 * What makes a box unusable is, with one exception, what makes the official
 * loader refuse it (devkit `EvalBox` / `DetectionBox`): position, size and
 * rotation of the right length and without NaN, a known class name, a numeric
 * score. The devkit REFUSES THE WHOLE FILE over one such box; here that box is
 * left out and counted (Error Defaults), so the caller can say how many.
 * The exception: a size that is not positive, or a rotation of length zero, is
 * also left out — there is no box to draw from it.
 *
 * A missing or non-finite `velocity` does not make a box unusable (the devkit
 * allows NaN there too): it is read as "no velocity".
 */

/** Why a box of the file was left out — the first thing wrong with it. */
export type BoxProblem = 'not-an-object' | 'position' | 'size' | 'rotation' | 'class' | 'score';

export const BOX_PROBLEMS: readonly BoxProblem[] = [
  'not-an-object',
  'position',
  'size',
  'rotation',
  'class',
  'score',
];

export type BoxReading = { ok: true; box: ModelBox3D } | { ok: false; problem: BoxProblem };

const finiteList = (value: unknown, length: number): value is number[] =>
  Array.isArray(value) &&
  value.length === length &&
  value.every((n) => typeof n === 'number' && Number.isFinite(n));

/**
 * @param frameId  The key the box is listed under in `results`. It — not the
 *                 box's own `sample_token` — says which frame the box belongs
 *                 to, as in the devkit (`EvalBoxes.deserialize`).
 * @param index    The box's position in that list (part of its id).
 * @param classes  The class names the result format allows.
 */
export function readResultBox(
  raw: unknown,
  frameId: string,
  index: number,
  classes: ReadonlySet<string>,
): BoxReading {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, problem: 'not-an-object' };
  }
  const value = raw as Record<string, unknown>;

  const translation = value.translation;
  if (!finiteList(translation, 3)) return { ok: false, problem: 'position' };

  const size = value.size;
  if (!finiteList(size, 3) || !size.every((n) => n > 0)) return { ok: false, problem: 'size' };

  const rotation = value.rotation;
  if (!finiteList(rotation, 4)) return { ok: false, problem: 'rotation' };
  const norm = Math.hypot(rotation[0], rotation[1], rotation[2], rotation[3]);
  if (!(norm > 1e-6)) return { ok: false, problem: 'rotation' };

  const name = value.detection_name;
  if (typeof name !== 'string' || !classes.has(name)) return { ok: false, problem: 'class' };

  const score = value.detection_score;
  if (typeof score !== 'number' || !Number.isFinite(score)) return { ok: false, problem: 'score' };

  const velocity = value.velocity;
  const attribute = value.attribute_name;
  return {
    ok: true,
    box: {
      id: modelBoxId(frameId, index),
      frameId,
      class: name,
      score,
      center: [translation[0], translation[1], translation[2]],
      size: [size[0], size[1], size[2]],
      rotation: [rotation[0] / norm, rotation[1] / norm, rotation[2] / norm, rotation[3] / norm],
      velocity: finiteList(velocity, 2) ? [velocity[0], velocity[1]] : null,
      attribute: typeof attribute === 'string' && attribute !== '' ? attribute : null,
    },
  };
}
