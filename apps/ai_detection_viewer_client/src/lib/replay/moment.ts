/**
 * F14 follow-up — carrying the MOMENT between the keyframe view (Review,
 * Evaluate, Explore) and Stream.
 *
 * Both sides read the same clock: a frame's `timestamp` and the stream's label
 * times are the same nuScenes value in microseconds (frame 9 of scene-0916 is
 * 1538984237446737 on both sides). So nothing is converted here:
 *
 *   keyframe view → Stream   the frame's own time is where the stream opens
 *   Stream → keyframe view   the frame whose time is nearest to the sweep on screen
 *
 * Not a selection and not a state: these are plain functions the page calls at
 * the moment the mode changes (Immutable Rules #2 and #3).
 *
 * This file imports nothing, like `types.ts`.
 */

/** The part of a frame this module reads. `timestamp` is microseconds; COCO frames have none. */
export type TimedFrame = { id: string; timestamp?: number };

/** The moment of a frame (µs), or null when the frame carries no usable time. */
export function frameTimeUs(frame: TimedFrame | null | undefined): number | null {
  const time = frame?.timestamp;
  return typeof time === 'number' && Number.isFinite(time) ? time : null;
}

/**
 * The frame whose moment is nearest to `timeUs`, or null when no frame has a
 * time. Exactly halfway between two frames, the EARLIER one wins (the first
 * found, so the result does not depend on rounding). A time before the first
 * frame gives the first, a time after the last gives the last — the stream
 * starts a little before the first label and ends a little after the last.
 * The frames need not be sorted.
 */
export function nearestFrameId(frames: readonly TimedFrame[] | null | undefined, timeUs: number | null | undefined): string | null {
  if (!frames || typeof timeUs !== 'number' || !Number.isFinite(timeUs)) return null;
  let best: string | null = null;
  let bestGap = Infinity;
  let bestTime = Infinity;
  for (const frame of frames) {
    const time = frameTimeUs(frame);
    if (time === null) continue;
    const gap = Math.abs(time - timeUs);
    if (gap < bestGap || (gap === bestGap && time < bestTime)) {
      best = frame.id;
      bestGap = gap;
      bestTime = time;
    }
  }
  return best;
}

/**
 * The frame the keyframe view should show when Stream is left, or null for
 * "leave it where it was". Null when the stream showed another scene than the
 * keyframe view holds (its times mean nothing there), and when nothing was ever
 * drawn (no server, or left before the first sweep).
 */
export function frameAfterStream(args: {
  /** The keyframe view's frames (the scene it holds). */
  frames: readonly TimedFrame[] | null | undefined;
  /** The scene those frames belong to. */
  frameScene: string | null | undefined;
  /** The scene the stream has open. */
  streamScene: string | null | undefined;
  /** Time of the sweep on screen (µs), or null before the first one. */
  shownUs: number | null | undefined;
}): string | null {
  if (!args.frameScene || args.frameScene !== args.streamScene) return null;
  return nearestFrameId(args.frames, args.shownUs);
}
