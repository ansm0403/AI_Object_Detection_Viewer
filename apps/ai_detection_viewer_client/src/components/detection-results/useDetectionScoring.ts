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

/** 올린 파일의 관점에서 본, 앱의 장면 하나. */
export type SceneResult = {
  scene: string;
  /** (step C) 데이터에 적힌, 이 장면이 속한 데이터셋 split. `null` = 적혀 있지 않음. */
  split: SceneSplit;
  /** 이 장면에서 앱이 가지고 있는 프레임 수. */
  frames: number;
  /** 파일이 다루는 프레임들의 집계. `null` = 파일에 이 장면의 프레임이 하나도 없음. */
  counts: CountSummary | null;
};

/**
 * (step C) 파일이 다루는 장면 중 한 split에 속한 것만 모아
 * 함께 채점한 결과. 파일이 학습 split의 장면을 다룰 때만 있다.
 * 그 split으로 학습한 모델은 그 장면들을 이미 봤으므로, 둘을
 * 합친 총계 하나는 학습한 것과 학습하지 않은 것을 섞게 된다.
 */
export type SplitResult = {
  split: 'train' | 'val';
  /** 이 split에서 파일이 다루는 장면 수. */
  scenes: number;
  counts: CountSummary;
  scores: Scores;
};

export type DetectionScoring = {
  rules: ScoringRules;
  /** 지금 쓰는 짝짓기 거리(규칙의 기준값 중 하나)와 최소 점수. */
  threshold: number;
  minScore: number;
  /** 화면에 있는 장면의 집계와 점수. `null` = 파일에 없음. */
  scene: { counts: CountSummary; scores: Scores } | null;
  /** 파일이 다루는 모든 프레임. */
  file: { counts: CountSummary; scores: Scores };
  scenes: SceneResult[];
  /** 학습 장면을 다룰 때 split마다의 결과. 아니면 비어 있다(`SplitResult` 참고). */
  splits: SplitResult[];
  /** 프레임별 집계(타임라인용). 파일이 다루지 않는 프레임은 항목이 없다. */
  byFrame: ReadonlyMap<string, OutcomeCounts>;
  /** 화면에 있는 프레임. `null` = 파일에 없음. */
  frame: FrameOutcomes | null;
  /** 화면에 있는 프레임의 모든 결과. 목록 순서. */
  rows: ResultRow[];
  /** 결과 칩과 클래스 칩을 통과한 행. 목록에 보이고 J / K로 오가는 행이다. */
  shownRows: ResultRow[];
  /** 선택이 속한 행(찾은 짝은 한 행이다). */
  selectedRow: ResultRow | null;
  /** 프레임의 모든 라벨의 선 색. 결과에 따라 정한다. */
  labelColors: Map<string, string>;
  /** 3D 화면이 그리는 모델 박스: 목록의 박스 중 결과 칩을 통과한 것. 결과 색으로 그린다. */
  viewBoxes: (FrameModelBox & { color: string })[];
};

const NO_ROWS: ResultRow[] = [];
/** 페이지에 차례를 넘기기 전에 짝짓기 한 조각이 돌 수 있는 시간. */
const SLICE_MS = 8;

/** 불러온 장면: 데이터셋에 있는 그대로의 프레임과, 카탈로그가 정한 split. */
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
 * (F10 step B) 올린 결과를 라벨과 대조해 채점한다. 3D 결과가 화면에
 * 있는 동안 패널들이 보여 주는 모든 숫자와 색이 여기서 나온다.
 *
 * 무엇을 언제 계산하는지:
 *  - 짝짓기(모든 클래스 × 모든 기준값, 파일의 모든 프레임):
 *    파일마다 한 번. 점수 슬라이더나 칩에 좌우되지 않는다.
 *  - AP, mAP, 오차, NDS: 범위(파일 전체, 화면에 있는 장면)마다
 *    짝짓기에서 계산한다. 이것도 슬라이더에 좌우되지 않는다.
 *  - 집계(찾음 / 놓침 / 헛짚음): 슬라이더가 움직일
 *    때마다 짝짓기에서 다시 읽는다. 짝지은 목록을 한
 *    번 훑으면 된다(162프레임에 1밀리초 미만).
 *
 * 이 훅은 연결만 한다. 채점은 `lib/detection3d`가
 * 하고(nuScenes를 모른다), 규칙표와 이 앱의 프레임을
 * 변환하는 일은 `lib/nuscenes/results`가 한다.
 */
export function useDetectionScoring(input: {
  /** 화면에 있는 결과. `null` → 아무것도 계산하지 않는다. */
  loaded: LoadedResults | null;
  /** 불러온 모든 장면의 프레임. 데이터셋에 있는 그대로이고, 카탈로그 순서다. */
  scenes: readonly ScoringScene[];
  currentScene: string | null;
  frame: Frame | null;
  threshold: number;
  minScore: number;
  /** 결과 칩(비어 있으면 전체)과 클래스 칩(비어 있으면 전체). */
  kinds: ReadonlySet<ResultKind>;
  classes: ReadonlySet<string>;
  selectedObjectId: string | null;
  /** 필터 막대의 점수와 클래스를 적용한 프레임의 모델 박스(step A에서 목록이 쓰던 그대로). */
  shownBoxes: readonly FrameModelBox[];
}): DetectionScoring | null {
  const { loaded, scenes, currentScene, frame, threshold, minScore, kinds, classes, selectedObjectId, shownBoxes } = input;
  const rules = NUSCENES_DETECTION_RULES;
  const results = loaded?.results ?? null;

  // 파일 전체의 짝짓기에는 약 0.15초가 걸린다. 페이지의 스레드에서 한 번에
  // 하면 올린 직후에 화면이 눈에 띄게 멈췄다(측정: 페이지가 0.2초 동안
  // 멈춤). 그래서 몇 밀리초짜리 조각으로 나눠서 하고, 그 사이에 페이지가
  // 화면을 그릴 수 있게 한다. 끝날 때까지는 패널들이 그렇다고 알린다.
  const [done, setDone] = useState<Prepared | null>(null);
  useEffect(() => {
    if (!results) return;
    let cancelled = false;
    let steps: Generator<void, Matching, void> | null = null;
    let byId: Map<string, ScoringFrame> | null = null;
    const run = () => {
      if (cancelled) return;
      if (!steps) {
        // 첫 조각: 이 앱의 프레임을 채점기가 쓰는 형태로 바꾼다.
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
  // 지금의 결과와 장면으로 만든 짝짓기만 인정한다. 이전 것은 한순간도 보여 주지 않는다.
  const prepared = done && done.results === results && done.scenes === scenes ? done : null;

  const frameIdsOf = useMemo(
    () => new Map(scenes.map((scene) => [scene.name, new Set(scene.frames.map((item) => item.id))])),
    [scenes],
  );

  // 점수: 슬라이더와 무관하다.
  const fileScores = useMemo(() => (prepared ? scoreMatching(prepared.matching) : null), [prepared]);
  const sceneScores = useMemo(() => {
    const ids = currentScene === null ? undefined : frameIdsOf.get(currentScene);
    return prepared && ids ? scoreMatching(prepared.matching, ids) : null;
  }, [prepared, currentScene, frameIdsOf]);

  // (step C) split별 점수. 파일이 학습 split의 장면을 다룰 때만
  // 계산한다(공개된 검증용 파일은 해당하지 않으므로 아무것도 계산하지 않는다).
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

  // 집계: 슬라이더가 움직일 때마다 한 번 훑는다.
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
