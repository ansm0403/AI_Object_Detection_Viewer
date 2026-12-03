import {
  boxDistance,
  getEdit,
  labelValuesOf,
  valuesOfEdit,
  type BoxDistance,
  type BoxValues,
  type EditMap,
} from '@/lib/editing';
import type { Frame } from '@/lib/types';
import type { PlantedError, PracticeErrorKind } from './practice';

/**
 * (F8) Practice mode: how close did an edit bring a box to the REAL label?
 *
 * The practice set is the real sample with a few boxes deliberately made
 * wrong (`practice.ts`). The app still has the real boxes in memory, so an
 * edit made on the practice set can be measured against them — the one place
 * in this tool where an edit can be scored at all. (On the real data there is
 * nothing to score an edit against: the label is the thing being questioned.)
 *
 * One row per EDITED box of the frame:
 *  - `before`: how far the box was from the real label as the practice set
 *    showed it — the planted error itself (all zero when nothing was planted
 *    on this box, or when only its class was swapped);
 *  - `after`: how far the box is from the real label now, with the edit.
 *
 * Pure (Immutable Rule #3). It reads boxes only; ids are untouched (Rule #1).
 */
export type EditCloseness = {
  objectId: string;
  /** What was planted on this box; `null` = nothing (the box was the real label). */
  planted: PracticeErrorKind | null;
  before: BoxDistance;
  after: BoxDistance;
};

/**
 * @param realFrame      The frame with the dataset's own boxes.
 * @param practiceFrame  The same frame of the practice set (same frame id, same
 *                       object ids), WITHOUT the edits laid over.
 * @param edits          The edits of the practice scope.
 * @param planted        The answer key (any frames; only this frame's lines are read).
 * @returns Rows in the practice frame's box order. A box that is missing from
 *          either frame, or a frame boxes cannot be measured in, gives no row.
 */
export function editCloseness(
  realFrame: Frame,
  practiceFrame: Frame,
  edits: EditMap,
  planted: readonly PlantedError[],
): EditCloseness[] {
  if (realFrame.id !== practiceFrame.id) return [];
  const kinds = new Map<string, PracticeErrorKind>();
  for (const error of planted) {
    if (error.frameId === practiceFrame.id) kinds.set(error.objectId, error.kind);
  }
  const rows: EditCloseness[] = [];
  for (const box of practiceFrame.detections3D) {
    const edit = getEdit(edits, practiceFrame.id, box.id);
    if (!edit) continue;
    const row = measure(realFrame, practiceFrame, box.id, valuesOfEdit(edit), kinds.get(box.id) ?? null);
    if (row) rows.push(row);
  }
  return rows;
}

function measure(
  realFrame: Frame,
  practiceFrame: Frame,
  objectId: string,
  values: BoxValues,
  planted: PracticeErrorKind | null,
): EditCloseness | null {
  const real = labelValuesOf(realFrame, objectId);
  const shown = labelValuesOf(practiceFrame, objectId);
  if (!real || !shown) return null;
  return { objectId, planted, before: boxDistance(shown, real), after: boxDistance(values, real) };
}

/**
 * (usage finding #28) The same measure for ONE box as it is on screen now —
 * `values` may be a box being dragged, which no stored edit holds yet. What the
 * editor shows while the answers are revealed. `null` when the box is missing
 * from either frame or the frames differ.
 */
export function boxCloseness(
  realFrame: Frame,
  practiceFrame: Frame,
  objectId: string,
  values: BoxValues,
  planted: readonly PlantedError[],
): EditCloseness | null {
  if (realFrame.id !== practiceFrame.id) return null;
  const kind = planted.find((p) => p.frameId === practiceFrame.id && p.objectId === objectId)?.kind ?? null;
  return measure(realFrame, practiceFrame, objectId, values, kind);
}

/** Did a measure get closer to the real label? Compared AS PRINTED, so "0.12 → 0.12" is "same". */
export type DistanceTone = 'closer' | 'further' | 'same';

export function distanceTone(before: number, after: number, digits: number): DistanceTone {
  const from = Number(before.toFixed(digits));
  const to = Number(after.toFixed(digits));
  return to < from ? 'closer' : to > from ? 'further' : 'same';
}

/** One measure of the editor's line: its name, and "before → after" or just the value. */
export type ClosenessPart = {
  name: 'centre' | 'size' | 'heading';
  /** The distance as the practice set showed the box; `null` = not shown (it was 0). */
  from: string | null;
  to: string;
  unit: 'm' | '°';
  tone: DistanceTone;
};

const MEASURES = [
  { name: 'centre', digits: 2, unit: 'm' },
  { name: 'size', digits: 2, unit: 'm' },
  { name: 'heading', digits: 1, unit: '°' },
] as const;

/**
 * (usage finding #28) The line the top view shows while practising with the
 * answers revealed: how far the box on screen is from the real label.
 *
 * A measure the practice set had moved away from the label (its "before" is
 * not 0 as printed) is written "1.29 → 0.42", the others as just the value —
 * so which measure the planted error was about stays visible, and the line
 * does not change shape during a drag. The tone compares with "before".
 */
export function closenessParts(row: EditCloseness): ClosenessPart[] {
  return MEASURES.map(({ name, digits, unit }) => {
    const before = row.before[name];
    const after = row.after[name];
    const from = before.toFixed(digits);
    return {
      name,
      from: Number(from) === 0 ? null : from,
      to: after.toFixed(digits),
      unit,
      tone: distanceTone(before, after, digits),
    };
  });
}
