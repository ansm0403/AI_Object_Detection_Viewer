/**
 * F14 (streaming replay) — the plain shapes the receiving side works with.
 *
 * The generated Protobuf classes (`./gen`) stop at `codec.ts`: everything after
 * it sees these types, with times as plain numbers (microseconds; nuScenes
 * timestamps are about 1.5e15, exactly representable in a JS number).
 *
 * This file imports nothing, so the Web Worker can use it without pulling
 * three.js into its bundle.
 */

export type Vec3 = [number, number, number];

/**
 * A position + orientation relative to a parent frame. Rotation is a quaternion
 * in nuScenes order [w, x, y, z]. Same shape as `Pose` in
 * `lib/geometry/transforms`, declared here so this file stays import-free.
 */
export type Pose = {
  translation: Vec3;
  rotation: [number, number, number, number];
};

export type SceneInfo = {
  name: string;
  description: string;
  startTimeUs: number;
  endTimeUs: number;
  lidar: {
    channel: string;
    /** One int16 step in metres (0.01 = 1 cm): the points were rounded to this. */
    unitM: number;
    /** The LiDAR in the car's frame. */
    calibratedSensor: Pose;
    sweeps: number;
  };
  camera: {
    channel: string;
    format: string;
    width: number;
    height: number;
    sourceWidth: number;
    sourceHeight: number;
    calibratedSensor: Pose;
    /** 3x3, row by row, in source pixels. */
    intrinsic: number[];
    photos: number;
  };
  /** The moments that have hand-made labels. Boxes are MEASURED only at these. */
  keyframeTimesUs: number[];
};

/** One labelled box as nuScenes writes it: global (map) frame, size = [width, length, height]. */
export type ReplayBox = {
  /** The object's instance token — the same id the rest of the app uses (Immutable Rule #1). */
  id: string;
  category: string;
  translation: Vec3;
  size: Vec3;
  rotation: [number, number, number, number];
};

/** A message from the server, decoded. `epoch` says which Open / Seek it answers. */
export type Incoming =
  | { kind: 'scene'; epoch: number; info: SceneInfo }
  | {
      kind: 'lidar';
      epoch: number;
      timeUs: number;
      egoPose: Pose;
      pointCount: number;
      /** pointCount x 3 little-endian int16 (x, y, z) in the LiDAR sensor frame. */
      points: Uint8Array;
      isKeyFrame: boolean;
    }
  | { kind: 'camera'; epoch: number; timeUs: number; egoPose: Pose; data: Uint8Array; isKeyFrame: boolean }
  | { kind: 'boxes'; epoch: number; timeUs: number; sampleToken: string; boxes: ReplayBox[] }
  | {
      kind: 'clock';
      epoch: number;
      timeUs: number;
      playing: boolean;
      speed: number;
      /** Messages the SERVER left out because this connection could not take them in time. */
      droppedLidar: number;
      droppedCamera: number;
    }
  | { kind: 'end'; epoch: number }
  | { kind: 'error'; epoch: number; message: string; reason?: ServerErrorReason };

/**
 * Why the server refused, for the cases the screen says in its own words (the server's `message`
 * is English text for logs). Absent: nothing more specific than the text.
 *  - `daily-limit`: the server has sent all it may send in one day; no sweeps or photos until tomorrow.
 */
export type ServerErrorReason = 'daily-limit';

/** A command to the server. Open and Seek start a new epoch. */
export type Command =
  | { type: 'open'; scene: string; epoch: number }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; timeUs: number; epoch: number }
  | { type: 'speed'; speed: number };
