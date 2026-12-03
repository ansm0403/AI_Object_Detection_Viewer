'use client';

import { useMemo } from 'react';
import {
  describeNoPath,
  nearestPoint,
  pathOf,
  pathStatusOf,
  trackOf,
  type Path,
  type PathStatus,
} from '@/lib/tracks';
import type { Frame } from '@/lib/types';
import { useLang } from '@/components/language';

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
  /**
   * The ids of a frame's boxes that the 3D view draws (the class / distance
   * filters applied) — the page's own rule, so the path can never disagree
   * with the boxes about what is hidden.
   */
  visibleIdsOf: (frame: Frame) => ReadonlySet<string>;
};

/**
 * (F9) The path of the selected object in the frame on screen, and what to say
 * about it. Only wiring: the track and the conversion are `lib/tracks`
 * (Immutable Rule #3).
 */
export function useSelectedPath({
  enabled,
  frames,
  currentFrame,
  selectedObjectId,
  visibleIdsOf,
}: Input): {
  status: PathStatus;
  path: Path | null;
  /** Why there is no path although the switch is on; `null` when there is one, or the switch is off. */
  note: string | null;
} {
  const lang = useLang();
  // The frames with the frame on screen standing in for its stored version (same id).
  const shown = useMemo(() => {
    if (!enabled || !frames || !currentFrame) return null;
    return frames.includes(currentFrame)
      ? frames
      : frames.map((frame) => (frame.id === currentFrame.id ? currentFrame : frame));
  }, [enabled, frames, currentFrame]);
  const currentId = currentFrame?.id ?? null;
  const currentIndex = useMemo(
    () => (shown && currentId !== null ? shown.findIndex((frame) => frame.id === currentId) : -1),
    [shown, currentId],
  );

  const track = useMemo(
    () => (shown && selectedObjectId !== null ? trackOf(shown, selectedObjectId) : null),
    [shown, selectedObjectId],
  );

  // A selected box can be filtered out of the 3D view (the selection is kept).
  // Its path must then go too: a line with no box on it explains nothing. The
  // box that decides is the one on screen — or, in a frame the object is not
  // in, its box of the nearest frame it IS in.
  const hidden = useMemo(() => {
    if (!shown || !track || selectedObjectId === null) return false;
    const near = nearestPoint(track, currentIndex);
    if (!near) return false;
    return !visibleIdsOf(shown[near.frameIndex]).has(selectedObjectId);
  }, [shown, track, selectedObjectId, currentIndex, visibleIdsOf]);

  const status = useMemo(
    () => pathStatusOf(selectedObjectId, track, hidden),
    [selectedObjectId, track, hidden],
  );

  const egoPose = currentFrame?.egoPose;
  const path = useMemo(() => {
    if (!track || status.kind !== 'shown' || currentIndex < 0 || !egoPose) return null;
    return pathOf(track, egoPose, currentIndex);
  }, [track, status, currentIndex, egoPose]);

  return { status, path, note: enabled ? describeNoPath(status, lang) : null };
}
