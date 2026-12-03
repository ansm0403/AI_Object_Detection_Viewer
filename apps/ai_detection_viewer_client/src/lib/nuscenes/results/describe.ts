import { tr, type Lang } from '@/lib/i18n';
import { BOX_PROBLEMS, type BoxProblem } from './read-box';
import type { ResultFileSummary, ResultInputs } from './read-file';

/**
 * (F10) What the screen says about an uploaded result file. Wording as data
 * (the convention of `lib/review/import-text` and friends): tested, and the
 * same sentence wherever it is shown.
 *
 * None of these sentences is about a model's quality. They say what is IN THE
 * FILE and how much of it this app can use.
 */

const number = (n: number) => n.toLocaleString('en-US');

/** "214 MB", "5.6 MB", "812 KB", "1.1 GB" — decimal units, as file managers on the web show them. */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1000) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 999.5 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value >= 99.5 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** "0.8 s", "3.6 s", "45 ms". */
export function formatReadTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  return ms < 100 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/**
 * How much of the app the file covers, in one line:
 * "162 of 404 frames · 4 of 10 scenes".
 */
export function describeCoverage(summary: ResultFileSummary, lang: Lang = 'en'): string {
  const frames = summary.scenes.reduce((sum, scene) => sum + scene.frames, 0);
  const covered = summary.scenes.filter((scene) => scene.framesUsed > 0).length;
  return tr(
    lang,
    `${number(summary.framesUsed)} of ${number(frames)} frames · ${covered} of ${summary.scenes.length} scenes`,
    `프레임 ${number(frames)}개 중 ${number(summary.framesUsed)}개 · 장면 ${summary.scenes.length}개 중 ${covered}개`,
  );
}

const INPUT_NAMES: Record<keyof ResultInputs, string> = {
  camera: 'camera',
  lidar: 'LiDAR',
  radar: 'radar',
  map: 'map',
  external: 'external data',
};

/**
 * What the file's `meta` says the model used: "LiDAR only", "camera + LiDAR",
 * or — when it carries no flag, or says no to all of them — that it does not
 * say. It is the FILE's statement, never the app's: the caller prefixes it
 * with "the file says".
 */
export function describeInputs(inputs: ResultInputs, lang: Lang = 'en'): string | null {
  const used = (Object.keys(INPUT_NAMES) as (keyof ResultInputs)[]).filter((key) => inputs[key] === true);
  if (used.length === 0) return null;
  if (used.length === 1) return tr(lang, `${INPUT_NAMES[used[0]]} only`, `${INPUT_NAMES[used[0]]}만`);
  return used.map((key) => INPUT_NAMES[key]).join(' + ');
}

/** "0.10 – 1.00", or "—" when no box was read. */
export function describeScoreRange(summary: ResultFileSummary): string {
  if (summary.scoreMin === null || summary.scoreMax === null) return '—';
  return `${summary.scoreMin.toFixed(2)} – ${summary.scoreMax.toFixed(2)}`;
}

const PROBLEM_TEXT: Record<BoxProblem, string> = {
  'not-an-object': 'not a box',
  position: 'no usable translation',
  size: 'no usable size',
  rotation: 'no usable rotation',
  class: 'unknown detection_name',
  score: 'no detection_score',
};

const PROBLEM_TEXT_KO: Record<BoxProblem, string> = {
  'not-an-object': '박스가 아님',
  position: '쓸 수 있는 translation 없음',
  size: '쓸 수 있는 size 없음',
  rotation: '쓸 수 있는 rotation 없음',
  class: '모르는 detection_name',
  score: 'detection_score 없음',
};

/**
 * Why boxes were left out, most frequent first: "3 unknown detection_name ·
 * 1 no usable size". `null` when none was.
 */
export function describeLeftOut(summary: ResultFileSummary, lang: Lang = 'en'): string | null {
  if (summary.boxesLeftOut === 0) return null;
  return BOX_PROBLEMS.filter((problem) => summary.leftOutBy[problem] > 0)
    .sort((a, b) => summary.leftOutBy[b] - summary.leftOutBy[a])
    .map((problem) =>
      tr(
        lang,
        `${number(summary.leftOutBy[problem])} ${PROBLEM_TEXT[problem]}`,
        `${PROBLEM_TEXT_KO[problem]} ${number(summary.leftOutBy[problem])}`,
      ),
    )
    .join(' · ');
}

/** The tag and the sentence for a file that says it is not a model's output. */
export const SYNTHETIC_RESULT = {
  tag: 'synthetic',
  title:
    'This file says it is synthetic: made from the labels (moved, dropped, invented boxes), not written by a model. Nothing about it says how a detector performs.',
  titleKo:
    '파일에 합성이라고 적혀 있습니다. 모델의 결과가 아니라, 라벨을 옮기고 빼고 지어내서 만든 파일입니다. 이 파일로 탐지 모델의 성능을 알 수 없습니다.',
} as const;

/** Where an uploaded result lives. */
export const RESULT_KEPT = 'kept until this tab is reloaded';
export const RESULT_KEPT_KO = '이 탭을 새로 고치면 사라집니다';
