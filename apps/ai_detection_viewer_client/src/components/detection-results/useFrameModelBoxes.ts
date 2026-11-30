'use client';

import { useMemo } from 'react';
import { selectModelBoxes, type DetectionResults, type ModelBox3D } from '@/lib/detection3d';
import { placeModelBoxes } from '@/lib/nuscenes/results';
import type { Detection3D, Frame } from '@/lib/types';

/** One model box of the frame on screen, ready for the list, the panel and the 3D view. */
export type FrameModelBox = {
  id: string;
  class: string;
  score: number;
  /** Where the box is drawn (the render frame of the frame on screen). */
  bbox3D: Detection3D['bbox3D'];
  /** Metres from the car — measured the way the label list measures a label. */
  distance: number;
  /** The box as the file gives it. */
  box: ModelBox3D;
};

export type FrameModelBoxes = {
  /**
   * How many boxes the file has for this frame, whatever their score;
   * `null` = the file has no entry for this frame (not "zero boxes").
   */
  inFile: number | null;
  /** The boxes that pass the score and class filters, highest score first. */
  shown: FrameModelBox[];
};

const NONE: FrameModelBoxes = { inFile: null, shown: [] };

/**
 * (F10) The uploaded model's boxes for the frame on screen.
 *
 * Only this one frame is placed (a few dozen boxes), when the frame or a filter
 * changes — the file's other frames stay as they were read.
 */
export function useFrameModelBoxes(input: {
  /** `null` → the uploaded results are not in use: nothing is computed. */
  results: DetectionResults | null;
  frame: Frame | null;
  minScore: number;
  /** Detection class names to keep; empty = all. */
  classes: ReadonlySet<string>;
}): FrameModelBoxes {
  const { results, frame, minScore, classes } = input;
  return useMemo(() => {
    if (!results || !frame) return NONE;
    const all = results.byFrame.get(frame.id);
    if (!all) return NONE;
    const placed = placeModelBoxes(selectModelBoxes(all, { minScore, classes }), frame);
    return {
      inFile: all.length,
      shown: placed.map(({ box, bbox3D }) => ({
        id: box.id,
        class: box.class,
        score: box.score,
        bbox3D,
        // `detectionDistance`'s rule for a label: the length of the centre in
        // the frame of the car (the render frame is a rotation of it).
        distance: Math.hypot(bbox3D.center[0], bbox3D.center[1], bbox3D.center[2]),
        box,
      })),
    };
  }, [results, frame, minScore, classes]);
}
