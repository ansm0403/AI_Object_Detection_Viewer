/**
 * F14 — what the screen's thread and the Web Worker say to each other.
 *
 * The worker owns the WebSocket and does the decoding and the point math; the
 * screen's thread only draws. `Photo` is `ImageBitmap` in the browser (decoded in
 * the worker, handed over without copying); it is a type parameter so the logic
 * can be tested with plain values.
 */
import type { ConnectionState } from './connection';
import type { Pose, ReplayBox, SceneInfo, ServerErrorReason } from './types';

/** Screen → worker. */
export type ToWorker =
  | { type: 'start'; url: string }
  | { type: 'stop' }
  | { type: 'open'; scene: string }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; timeUs: number }
  | { type: 'speed'; speed: number }
  /** The screen is done with a sweep: its two buffers come back to be filled again. */
  | { type: 'recycle'; positions: ArrayBuffer; colors: ArrayBuffer }
  /** The screen is done with a photo (it may send the next one). */
  | { type: 'photoDone' };

export type SweepMessage = {
  type: 'sweep';
  epoch: number;
  timeUs: number;
  /** The car at the moment of this sweep. The points are in this car's frame (render axes). */
  egoPose: Pose;
  /** Points in the buffers (the buffers are larger: a fixed capacity). */
  count: number;
  isKeyFrame: boolean;
  /** Float32, x y z per point, render frame. Transferred: the worker no longer has it. */
  positions: ArrayBuffer;
  /** Bytes, r g b per point. Transferred. */
  colors: ArrayBuffer;
  /** Points that did not fit the buffers. 0 in normal use. */
  truncated: number;
  /** ms the worker spent decoding + transforming this sweep. */
  workMs: number;
};

export type WorkerStats = {
  type: 'stats';
  /** Arrivals per second over the last second. */
  lidarPerSecond: number;
  cameraPerSecond: number;
  bytesPerSecond: number;
  /** Sweeps / photos THIS side replaced with a newer one because the screen had not given a buffer back. */
  droppedLidar: number;
  droppedCamera: number;
  /** Messages of an epoch that was already left (after a seek). */
  stale: number;
  /** Buffer pairs free in the worker right now, of `poolPairs`. */
  poolFree: number;
  poolPairs: number;
  /** Bytes the pool holds in total — the fixed cost of the point buffers. */
  poolBytes: number;
  /** ms per sweep in the worker (decode + transform), mean of the last second. */
  workMs: number;
};

/** Worker → screen. */
export type FromWorker<Photo> =
  | { type: 'state'; state: ConnectionState }
  /** A new epoch started (open / seek / reconnect): forget what is shown of the older one. */
  | { type: 'epoch'; epoch: number }
  | { type: 'scene'; epoch: number; info: SceneInfo }
  | SweepMessage
  | { type: 'photo'; epoch: number; timeUs: number; egoPose: Pose; photo: Photo }
  | { type: 'boxes'; epoch: number; timeUs: number; boxes: ReplayBox[] }
  | {
      type: 'clock';
      epoch: number;
      timeUs: number;
      playing: boolean;
      speed: number;
      /** Left out by the SERVER for this connection. */
      serverDroppedLidar: number;
      serverDroppedCamera: number;
    }
  | { type: 'end'; epoch: number }
  | { type: 'error'; epoch: number; message: string; reason?: ServerErrorReason }
  | WorkerStats;
