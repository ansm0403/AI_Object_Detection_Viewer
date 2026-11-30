import { labelKey, type Matching, type PairErrors } from './match';
import type { Exclusion } from './prepare';

/**
 * (F10 step B) What became of each box at ONE distance threshold and ONE
 * minimum score — the counts a person reads ("found 43, missed 7, 6 false
 * alarms") and the per-box answers the list, the 3D view and the panel show.
 *
 * Read off the matching, never re-matched: boxes are matched best score first,
 * so the boxes at or above a minimum score are the head of the list and their
 * matches do not depend on anything below it.
 *  - a model box at or above the score: matched a label → that label is FOUND;
 *    matched none → a FALSE ALARM;
 *  - a label whose box scores below the minimum, or that no box took: MISSED;
 *  - a box the rules leave out: NOT SCORED, with the reason.
 * AP and the errors do NOT depend on the minimum score (they use every score).
 */

export type LabelOutcome =
  | { kind: 'found'; boxId: string; score: number; errors: PairErrors }
  /**
   * `below`: a model box DID take this label, but it scores under the minimum
   * score — the label is one slider step away from found, not unseen.
   */
  | { kind: 'missed'; below?: { boxId: string; score: number } }
  | { kind: 'not-scored'; why: Exclusion };

export type BoxOutcome =
  | { kind: 'matched'; labelId: string; errors: PairErrors }
  /** No free label of its class within the threshold. `nearest…`: the closest one that was free, if any. */
  | { kind: 'false-alarm'; nearestLabelId: string | null; nearestDistance: number }
  | { kind: 'not-scored'; why: Exclusion };

export type OutcomeCounts = {
  found: number;
  missed: number;
  falseAlarm: number;
};

export type FrameOutcomes = {
  /** Every label of the frame (scored or not), by its own id. */
  labels: Map<string, LabelOutcome>;
  /** The model boxes at or above the minimum score (scored or not), by id. */
  boxes: Map<string, BoxOutcome>;
  counts: OutcomeCounts;
  /** Labels / shown model boxes that the rules leave out. */
  labelsNotScored: number;
  boxesNotScored: number;
};

/** The label's own id out of a matching key (`labelKey`). */
const ownLabelId = (key: string) => key.slice(key.indexOf('|') + 1);

/**
 * One frame. `null` when the frame is not part of the matching (the file has
 * no entry for it): nothing was compared there, which is not "0 found".
 *
 * @param allBoxes  Every model box of the frame with its score (the file's list, whatever the score).
 */
export function frameOutcomes(
  matching: Matching,
  frameId: string,
  threshold: number,
  minScore: number,
  allBoxes: readonly { id: string; score: number }[],
): FrameOutcomes | null {
  const frame = matching.frames.find((item) => item.id === frameId);
  const byBox = matching.byBox.get(threshold);
  const byLabel = matching.byLabel.get(threshold);
  if (!frame || !byBox || !byLabel) return null;

  const labels = new Map<string, LabelOutcome>();
  const counts: OutcomeCounts = { found: 0, missed: 0, falseAlarm: 0 };
  for (const label of frame.labels) {
    const record = byLabel.get(labelKey(frameId, label.id));
    if (record && record.score >= minScore && record.errors) {
      labels.set(label.id, { kind: 'found', boxId: record.boxId, score: record.score, errors: record.errors });
      counts.found += 1;
    } else {
      labels.set(
        label.id,
        record ? { kind: 'missed', below: { boxId: record.boxId, score: record.score } } : { kind: 'missed' },
      );
      counts.missed += 1;
    }
  }
  for (const [id, why] of frame.labelExclusions) labels.set(id, { kind: 'not-scored', why });

  const boxes = new Map<string, BoxOutcome>();
  let boxesNotScored = 0;
  for (const box of allBoxes) {
    if (box.score < minScore) continue;
    const why = frame.boxExclusions.get(box.id);
    if (why) {
      boxes.set(box.id, { kind: 'not-scored', why });
      boxesNotScored += 1;
      continue;
    }
    const record = byBox.get(box.id);
    if (!record) continue; // not a box of this matching (cannot happen for the frame's own boxes)
    if (record.labelId !== null && record.errors) {
      boxes.set(box.id, { kind: 'matched', labelId: ownLabelId(record.labelId), errors: record.errors });
    } else {
      boxes.set(box.id, {
        kind: 'false-alarm',
        nearestLabelId: record.nearestLabelId === null ? null : ownLabelId(record.nearestLabelId),
        nearestDistance: record.nearestDistance,
      });
      counts.falseAlarm += 1;
    }
  }
  return { labels, boxes, counts, labelsNotScored: frame.labelExclusions.size, boxesNotScored };
}

export type CountSummary = OutcomeCounts & {
  /** Scored labels (= found + missed). */
  labels: number;
  /** Scored model boxes at or above the minimum score (= found + falseAlarm). */
  boxes: number;
  /** found / (found + falseAlarm); `null` when no box is counted. */
  precision: number | null;
  /** found / (found + missed); `null` when there is no scored label. */
  recall: number | null;
  /** Frames counted. */
  frames: number;
};

const summarize = (counts: OutcomeCounts, frames: number): CountSummary => ({
  ...counts,
  labels: counts.found + counts.missed,
  boxes: counts.found + counts.falseAlarm,
  precision: counts.found + counts.falseAlarm > 0 ? counts.found / (counts.found + counts.falseAlarm) : null,
  recall: counts.found + counts.missed > 0 ? counts.found / (counts.found + counts.missed) : null,
  frames,
});

/**
 * The counts of every frame of the matching, at one threshold and minimum
 * score — one pass over the matched lists. Frames the file does not cover are
 * not in the result.
 */
export function countsByFrame(
  matching: Matching,
  threshold: number,
  minScore: number,
): Map<string, OutcomeCounts> {
  const out = new Map<string, OutcomeCounts>();
  for (const frame of matching.frames) {
    // every scored label starts as missed; a match at or above the score moves it to found
    out.set(frame.id, { found: 0, missed: frame.labels.length, falseAlarm: 0 });
  }
  for (const records of matching.byThreshold.get(threshold)?.values() ?? []) {
    for (const record of records) {
      if (record.score < minScore) continue;
      const counts = out.get(record.frameId);
      if (!counts) continue;
      if (record.labelId !== null) {
        counts.found += 1;
        counts.missed -= 1;
      } else {
        counts.falseAlarm += 1;
      }
    }
  }
  return out;
}

/** The counts added over frames: all of the matching, or the frames in `frameIds`. */
export function countOutcomes(
  byFrame: ReadonlyMap<string, OutcomeCounts>,
  frameIds?: ReadonlySet<string>,
): CountSummary {
  const total: OutcomeCounts = { found: 0, missed: 0, falseAlarm: 0 };
  let frames = 0;
  for (const [frameId, counts] of byFrame) {
    if (frameIds && !frameIds.has(frameId)) continue;
    total.found += counts.found;
    total.missed += counts.missed;
    total.falseAlarm += counts.falseAlarm;
    frames += 1;
  }
  return summarize(total, frames);
}
