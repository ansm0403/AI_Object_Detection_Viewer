'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  countOutcomes,
  countsByFrame,
  filterRows,
  frameOutcomes,
  matchFramesInSteps,
  resultRows,
  rowOfSelection,
  scoreMatching,
  type CountSummary,
  type DetectionResults,
  type FrameOutcomes,
  type Matching,
  type OutcomeCounts,
  type ResultKind,
  type ResultRow,
  type Scores,
  type ScoringFrame,
  type ScoringRules,
} from '@/lib/detection3d';
import { OUTCOME_COLOR } from '@/lib/evaluation';
import { NUSCENES_DETECTION_RULES, scoringFramesOf, type SceneSplit } from '@/lib/nuscenes/results';
import type { Frame } from '@/lib/types';
import type { LoadedResults } from './useDetectionResults';
import type { FrameModelBox } from './useFrameModelBoxes';

/** One scene of the app, as far as the uploaded file is concerned. */
export type SceneResult = {
  scene: string;
  /** (step C) The dataset split the scene belongs to, as the data says it; `null` = it does not say. */
  split: SceneSplit;
  /** Frames the app holds of it. */
  frames: number;
  /** The counts over the frames the file covers; `null` = the file has no entry for any of them. */
  counts: CountSummary | null;
};

/**
 * (step C) The scenes of ONE split that the file covers, scored together.
 * Present only when the file covers a scene of the training split: a model
 * trained on that split has seen those scenes, so one total over both kinds
 * would mix what it was trained on with what it was not.
 */
export type SplitResult = {
  split: 'train' | 'val';
  /** Scenes of the split the file covers. */
  scenes: number;
  counts: CountSummary;
  scores: Scores;
};

export type DetectionScoring = {
  rules: ScoringRules;
  /** The match distance in use (one of the rules' thresholds) and the minimum score. */
  threshold: number;
  minScore: number;
  /** The scene on screen: its counts and its scores; `null` = not in the file. */
  scene: { counts: CountSummary; scores: Scores } | null;
  /** Every frame the file covers. */
  file: { counts: CountSummary; scores: Scores };
  scenes: SceneResult[];
  /** Per split, when a training scene is covered; otherwise empty (see `SplitResult`). */
  splits: SplitResult[];
  /** Counts per frame (for the timeline). A frame the file does not cover has no entry. */
  byFrame: ReadonlyMap<string, OutcomeCounts>;
  /** The frame on screen: `null` = not in the file. */
  frame: FrameOutcomes | null;
  /** Every result of the frame on screen, in list order. */
  rows: ResultRow[];
  /** The rows the outcome and class chips keep — what the list shows and J / K walk. */
  shownRows: ResultRow[];
  /** The row the selection belongs to (a found pair is one row). */
  selectedRow: ResultRow | null;
  /** Wire colour of every label of the frame, by its outcome. */
  labelColors: Map<string, string>;
  /** The model boxes the 3D view draws: the listed boxes the outcome chips keep, in outcome colours. */
  viewBoxes: (FrameModelBox & { color: string })[];
};

const NO_ROWS: ResultRow[] = [];
/** How long one slice of the matching may run before the page gets a turn. */
const SLICE_MS = 8;

/** A loaded scene: its frames as the dataset has them, and the split the catalog gives it. */
export type ScoringScene = { name: string; frames: readonly Frame[]; split?: SceneSplit };

type Prepared = {
  results: DetectionResults;
  scenes: readonly ScoringScene[];
  matching: Matching;
  byId: Map<string, ScoringFrame>;
};
const ground = (center: readonly number[], ego: readonly number[]) =>
  Math.hypot(center[0] - ego[0], center[1] - ego[1]);

/**
 * (F10 step B) The uploaded results scored against the labels — every number
 * and colour the panes show while 3D results are on screen.
 *
 * What is computed when:
 *  - the MATCHING (every class at every threshold, all frames of the file):
 *    once per file. It does not depend on the score slider or the chips;
 *  - AP, mAP, the errors, NDS: per scope (the file, the scene on screen), from
 *    the matching. They do not depend on the slider either;
 *  - the COUNTS (found / missed / false alarm): read off the matching again on
 *    every slider step — one pass over the matched lists (under a millisecond
 *    for 162 frames).
 *
 * Only connects: the scoring is `lib/detection3d` (which does not know
 * nuScenes); the rule table and the conversion of this app's frames are
 * `lib/nuscenes/results`.
 */
export function useDetectionScoring(input: {
  /** The results on screen; `null` → nothing is computed. */
  loaded: LoadedResults | null;
  /** Every loaded scene's frames AS THE DATASET HAS THEM, in catalog order. */
  scenes: readonly ScoringScene[];
  currentScene: string | null;
  frame: Frame | null;
  threshold: number;
  minScore: number;
  /** Outcome chips (empty = all) and class chips (empty = all). */
  kinds: ReadonlySet<ResultKind>;
  classes: ReadonlySet<string>;
  selectedObjectId: string | null;
  /** The frame's model boxes at the filter bar's score and classes (as the list had them in step A). */
  shownBoxes: readonly FrameModelBox[];
}): DetectionScoring | null {
  const { loaded, scenes, currentScene, frame, threshold, minScore, kinds, classes, selectedObjectId, shownBoxes } = input;
  const rules = NUSCENES_DETECTION_RULES;
  const results = loaded?.results ?? null;

  // The matching of a whole file takes about 0.15 s. In one go on the page's
  // thread that was a visible hitch right after an upload (measured: the page
  // stood still for 0.2 s), so it is done in slices of a few milliseconds with
  // the page free to draw in between. Until it is there the panes say so.
  const [done, setDone] = useState<Prepared | null>(null);
  useEffect(() => {
    if (!results) return;
    let cancelled = false;
    let steps: Generator<void, Matching, void> | null = null;
    let byId: Map<string, ScoringFrame> | null = null;
    const run = () => {
      if (cancelled) return;
      if (!steps) {
        // First slice: this app's frames in the scorer's terms.
        const scoringFrames = scoringFramesOf(scenes.map((scene) => scene.frames), results);
        byId = new Map(scoringFrames.map((item) => [item.id, item]));
        steps = matchFramesInSteps(scoringFrames, rules);
        setTimeout(run, 0);
        return;
      }
      const started = performance.now();
      for (;;) {
        const step = steps.next();
        if (step.done) {
          setDone({ results, scenes, matching: step.value, byId: byId as Map<string, ScoringFrame> });
          return;
        }
        if (performance.now() - started >= SLICE_MS) break;
      }
      setTimeout(run, 0);
    };
    const timer = setTimeout(run, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [results, scenes, rules]);
  // Only a matching of THESE results and scenes counts; an older one is not shown for a moment.
  const prepared = done && done.results === results && done.scenes === scenes ? done : null;

  const frameIdsOf = useMemo(
    () => new Map(scenes.map((scene) => [scene.name, new Set(scene.frames.map((item) => item.id))])),
    [scenes],
  );

  // Scores: independent of the slider.
  const fileScores = useMemo(() => (prepared ? scoreMatching(prepared.matching) : null), [prepared]);
  const sceneScores = useMemo(() => {
    const ids = currentScene === null ? undefined : frameIdsOf.get(currentScene);
    return prepared && ids ? scoreMatching(prepared.matching, ids) : null;
  }, [prepared, currentScene, frameIdsOf]);

  // (step C) Scores per split — only when the file covers a scene of the
  // training split (the public validation file does not: nothing is computed).
  const splitScores = useMemo(() => {
    if (!prepared) return [];
    const covered = (scene: ScoringScene) => scene.frames.some((item) => prepared.results.byFrame.has(item.id));
    if (!scenes.some((scene) => scene.split === 'train' && covered(scene))) return [];
    return (['val', 'train'] as const).flatMap((split) => {
      const inSplit = scenes.filter((scene) => scene.split === split && covered(scene));
      if (inSplit.length === 0) return [];
      const ids = new Set(inSplit.flatMap((scene) => scene.frames.map((item) => item.id)));
      return [{ split, scenes: inSplit.length, ids, scores: scoreMatching(prepared.matching, ids) }];
    });
  }, [prepared, scenes]);

  // Counts: one pass per slider step.
  const byFrame = useMemo(
    () => (prepared ? countsByFrame(prepared.matching, threshold, minScore) : null),
    [prepared, threshold, minScore],
  );

  const frameView = useMemo(() => {
    const scoringFrame = prepared && frame ? prepared.byId.get(frame.id) : undefined;
    if (!prepared || !frame || !scoringFrame) return null;
    const outcomes = frameOutcomes(prepared.matching, frame.id, threshold, minScore, scoringFrame.boxes);
    if (!outcomes) return null;
    const labelById = new Map(scoringFrame.labels.map((label) => [label.id, label]));
    const rows = resultRows(
      outcomes,
      frame.detections3D.flatMap((detection) => {
        const label = labelById.get(detection.id);
        return label
          ? [{ id: detection.id, class: detection.class, detectionClass: label.class, distance: ground(label.center, scoringFrame.ego) }]
          : [];
      }),
      scoringFrame.boxes
        .filter((box) => box.score >= minScore)
        .map((box) => ({ id: box.id, class: box.class, score: box.score, distance: ground(box.center, scoringFrame.ego) })),
    );
    return { outcomes, rows };
  }, [prepared, frame, threshold, minScore]);

  return useMemo(() => {
    if (!prepared || !fileScores || !byFrame) return null;
    const rows = frameView?.rows ?? NO_ROWS;
    const outcomes = frameView?.outcomes ?? null;
    const sceneIds = currentScene === null ? undefined : frameIdsOf.get(currentScene);
    const sceneCounts = sceneIds ? countOutcomes(byFrame, sceneIds) : null;

    const labelColors = new Map<string, string>();
    if (outcomes) {
      for (const [id, outcome] of outcomes.labels) labelColors.set(id, OUTCOME_COLOR[outcome.kind]);
    }
    const viewBoxes: (FrameModelBox & { color: string })[] = [];
    for (const box of shownBoxes) {
      const outcome = outcomes?.boxes.get(box.id);
      if (!outcome) continue;
      const kind: ResultKind = outcome.kind === 'matched' ? 'found' : outcome.kind;
      if (kinds.size > 0 && !kinds.has(kind)) continue;
      viewBoxes.push({ ...box, color: OUTCOME_COLOR[kind] });
    }

    return {
      rules,
      threshold,
      minScore,
      scene: sceneScores && sceneCounts && sceneCounts.frames > 0 ? { counts: sceneCounts, scores: sceneScores } : null,
      file: { counts: countOutcomes(byFrame), scores: fileScores },
      scenes: scenes.map((scene) => {
        const counts = countOutcomes(byFrame, frameIdsOf.get(scene.name));
        return {
          scene: scene.name,
          split: scene.split ?? null,
          frames: scene.frames.length,
          counts: counts.frames > 0 ? counts : null,
        };
      }),
      splits: splitScores.map(({ split, scenes: count, ids, scores }) => ({
        split,
        scenes: count,
        counts: countOutcomes(byFrame, ids),
        scores,
      })),
      byFrame,
      frame: outcomes,
      rows,
      shownRows: filterRows(rows, kinds, classes),
      selectedRow: rowOfSelection(rows, selectedObjectId),
      labelColors,
      viewBoxes,
    };
  }, [prepared, fileScores, sceneScores, splitScores, byFrame, frameView, currentScene, frameIdsOf, scenes, rules, threshold, minScore, kinds, classes, selectedObjectId, shownBoxes]);
}
