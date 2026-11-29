'use client';

import { useMemo } from 'react';
import { describeNoPath, pathOf, pathStatusOf, trackOf, type Path, type PathStatus } from '@/lib/tracks';
import type { Frame } from '@/lib/types';

type Input = {
  /** The switch. Off → nothing is computed. */
  enabled: boolean;
  /**
   * The scene's frames AS THE MODE DRAWS THEM: with the reviewer's box edits
   * laid over in review mode, the dataset's own boxes in evaluate and explore.
   * The path therefore goes where the boxes on screen are — no rule of its own.
   */
  frames: readonly Frame[] | null;
  /**
   * The frame on screen as it is drawn right now. While a box is being dragged
   * in the top view this is NOT the element of `frames` (the drag is laid over
   * it), and the path follows the drag.
   */
  currentFrame: Frame | null;
  /** Whose path: the one selection of the app (Immutable Rule #2). */
  selectedObjectId: string | null;
};

/**
 * (F9) The path of the selected object in the frame on screen, and what to say
 * about it. Only wiring: the track and the conversion are `lib/tracks`
 * (Immutable Rule #3).
 */
export function useSelectedPath({ enabled, frames, currentFrame, selectedObjectId }: Input): {
  status: PathStatus;
  path: Path | null;
  /** Why there is no path although the switch is on; `null` when there is one, or the switch is off. */
  note: string | null;
} {
  const track = useMemo(() => {
    if (!enabled || !frames || !currentFrame || selectedObjectId === null) return null;
    // The frame on screen stands in for its stored version (same id).
    const shown = frames.includes(currentFrame)
      ? frames
      : frames.map((frame) => (frame.id === currentFrame.id ? currentFrame : frame));
    return trackOf(shown, selectedObjectId);
  }, [enabled, frames, currentFrame, selectedObjectId]);

  const status = useMemo(() => pathStatusOf(selectedObjectId, track), [selectedObjectId, track]);

  const currentId = currentFrame?.id ?? null;
  const egoPose = currentFrame?.egoPose;
  const path = useMemo(() => {
    if (!track || status.kind !== 'shown' || !frames || currentId === null || !egoPose) return null;
    const currentIndex = frames.findIndex((frame) => frame.id === currentId);
    return currentIndex < 0 ? null : pathOf(track, egoPose, currentIndex);
  }, [track, status, frames, currentId, egoPose]);

  return { status, path, note: enabled ? describeNoPath(status) : null };
}
