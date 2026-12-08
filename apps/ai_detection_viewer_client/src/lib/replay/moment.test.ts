import { describe, expect, it } from 'vitest';
import { frameAfterStream, frameTimeUs, nearestFrameId, type TimedFrame } from './moment';

// Two real values of scene-0916, the same on both sides: where the stream starts, and the label
// of frame 9 (shown as 3.90 s on the stream's time bar).
const STREAM_START = 1538984233512470;
const FRAME_9 = 1538984237446737;
const SECOND = 1_000_000;

/**
 * 41 frames; the 9th carries the real value. The others are made up: exactly half a second apart
 * around it (the real labels come about twice a second, not exactly).
 */
function sceneFrames(): TimedFrame[] {
  const first = FRAME_9 - 8 * 500_000;
  return Array.from({ length: 41 }, (_, i) => ({ id: `f${i + 1}`, timestamp: i === 8 ? FRAME_9 : first + i * 500_000 }));
}

describe('frameTimeUs', () => {
  it('is the frame’s own time, unchanged: both sides read the same clock', () => {
    expect(frameTimeUs({ id: 'f9', timestamp: FRAME_9 })).toBe(FRAME_9);
  });

  it('is null for a frame without a usable time (COCO frames have none)', () => {
    expect(frameTimeUs({ id: 'coco-1' })).toBeNull();
    expect(frameTimeUs({ id: 'bad', timestamp: Number.NaN })).toBeNull();
    expect(frameTimeUs(null)).toBeNull();
    expect(frameTimeUs(undefined)).toBeNull();
  });
});

describe('nearestFrameId', () => {
  const frames = sceneFrames();

  it('a label’s own moment gives that frame', () => {
    expect(nearestFrameId(frames, FRAME_9)).toBe('f9');
  });

  it('a moment between two labels gives the nearer one', () => {
    expect(nearestFrameId(frames, FRAME_9 + 200_000)).toBe('f9');
    expect(nearestFrameId(frames, FRAME_9 + 300_000)).toBe('f10');
    expect(nearestFrameId(frames, FRAME_9 - 300_000)).toBe('f8');
  });

  it('exactly halfway, the earlier label wins', () => {
    expect(nearestFrameId(frames, FRAME_9 + 250_000)).toBe('f9');
    // …whatever order the frames come in.
    expect(nearestFrameId([...frames].reverse(), FRAME_9 + 250_000)).toBe('f9');
  });

  it('before the first label (the stream starts 35 ms earlier) gives the first frame', () => {
    expect(nearestFrameId(frames, STREAM_START)).toBe('f1');
    expect(nearestFrameId(frames, 0)).toBe('f1');
  });

  it('after the last label (the stream stopped at its end) gives the last frame', () => {
    expect(nearestFrameId(frames, STREAM_START + 20 * SECOND)).toBe('f41');
    expect(nearestFrameId(frames, STREAM_START + 3600 * SECOND)).toBe('f41');
  });

  it('skips frames that have no time', () => {
    const mixed: TimedFrame[] = [{ id: 'no-time' }, { id: 'a', timestamp: 100 }, { id: 'b', timestamp: 200 }];
    expect(nearestFrameId(mixed, 0)).toBe('a');
    expect(nearestFrameId(mixed, 190)).toBe('b');
  });

  it('is null when there is nothing to choose from or no moment to look for', () => {
    expect(nearestFrameId([], FRAME_9)).toBeNull();
    expect(nearestFrameId(null, FRAME_9)).toBeNull();
    expect(nearestFrameId([{ id: 'coco-1' }, { id: 'coco-2' }], FRAME_9)).toBeNull();
    expect(nearestFrameId(frames, null)).toBeNull();
    expect(nearestFrameId(frames, undefined)).toBeNull();
    expect(nearestFrameId(frames, Number.NaN)).toBeNull();
  });

  it('keeps microsecond precision at nuScenes magnitudes (1.5e15)', () => {
    const close: TimedFrame[] = [
      { id: 'a', timestamp: FRAME_9 },
      { id: 'b', timestamp: FRAME_9 + 3 },
    ];
    expect(nearestFrameId(close, FRAME_9 + 1)).toBe('a');
    expect(nearestFrameId(close, FRAME_9 + 2)).toBe('b');
  });
});

describe('frameAfterStream — Stream → keyframe view', () => {
  const frames = sceneFrames();
  const same = { frames, frameScene: 'scene-0916', streamScene: 'scene-0916' };

  it('the frame nearest to the sweep on screen', () => {
    // 12.3 s into the stream: between the labels at 11.9 s (frame 25) and 12.4 s (frame 26).
    expect(frameAfterStream({ ...same, shownUs: STREAM_START + 12_300_000 })).toBe('f26');
  });

  it('going over and straight back is the same frame', () => {
    expect(frameAfterStream({ ...same, shownUs: frameTimeUs(frames[8]) })).toBe('f9');
  });

  it('stopped at the end: the last frame', () => {
    expect(frameAfterStream({ ...same, shownUs: STREAM_START + 19_900_000 })).toBe('f41');
  });

  it('null (stay where you were) when the stream showed another scene', () => {
    expect(frameAfterStream({ ...same, streamScene: 'scene-0061', shownUs: STREAM_START + 5 * SECOND })).toBeNull();
    expect(frameAfterStream({ ...same, streamScene: null, shownUs: STREAM_START + 5 * SECOND })).toBeNull();
    expect(frameAfterStream({ ...same, frameScene: null, streamScene: null, shownUs: STREAM_START })).toBeNull();
  });

  it('null when nothing was drawn (no server, or left before the first sweep)', () => {
    expect(frameAfterStream({ ...same, shownUs: null })).toBeNull();
  });

  it('null when the keyframe view holds no frames', () => {
    expect(frameAfterStream({ ...same, frames: null, shownUs: STREAM_START })).toBeNull();
  });
});
