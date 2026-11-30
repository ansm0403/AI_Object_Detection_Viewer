/**
 * (F10) 3D detection results — the shapes that do NOT know which dataset they
 * came from.
 *
 * A "result" is what a 3D detector wrote for a set of frames: boxes in space,
 * each with a class name and a score. Everything in this folder works on the
 * shapes below; reading a particular file format into them is somebody else's
 * job (nuScenes: `lib/nuscenes/results`).
 *
 * Pure (Immutable Rule #3): no React, no store.
 */

export type Vec3 = [number, number, number];
/** A quaternion with the scalar part FIRST: [w, x, y, z]. */
export type QuatWXYZ = [number, number, number, number];

/**
 * One box a model reported.
 *
 * The geometry is in the WORLD frame — the frame fixed to the map that the
 * dataset's own labels are written in (right-handed, z up, metres) — exactly as
 * the result file gives it. Nothing is converted when the file is read:
 *  - drawing takes the box into the frame on screen when it is drawn, with the
 *    same functions that place the labels, so a model box and a label can never
 *    be converted differently;
 *  - scoring measures its distances in this frame, like the benchmark does.
 */
export type ModelBox3D = {
  /** `det3d:<frame id>:<position in the file's list for that frame>` — see `modelBoxId`. */
  id: string;
  frameId: string;
  /** The class the model named, in the result format's own vocabulary. */
  class: string;
  /** The model's score for this box. Higher = more confident. */
  score: number;
  /** Centre of the box. */
  center: Vec3;
  /** [width, length, height] in metres. */
  size: Vec3;
  /** Orientation, a unit quaternion. */
  rotation: QuatWXYZ;
  /** Speed over the ground [vx, vy] in m/s, or `null` when the file gives none. */
  velocity: [number, number] | null;
  /** The attribute the model named ("vehicle.parked"), or `null` for none. */
  attribute: string | null;
};

/** Every box of one result, by frame. A frame the file does not cover has no entry. */
export type DetectionResults = {
  byFrame: ReadonlyMap<string, readonly ModelBox3D[]>;
};
