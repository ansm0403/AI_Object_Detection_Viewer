import type { Lang } from '@/lib/i18n';
import type { DetectionResults, ModelBox3D } from '@/lib/detection3d/types';
import { DETECTION_CLASS_SET } from './classes';
import { NUSCENES_MAX_BOXES_PER_FRAME, NUSCENES_SCORE_RANGE } from './limits';
import { BOX_PROBLEMS, readResultBox, type BoxProblem } from './read-box';
import { createResultScanner, type ScanOutput } from './scanner';

/**
 * (F10) From the bytes of a file to "this is what the file holds, and whether
 * this app can use it".
 *
 * Three steps, each pure:
 *   1. `createResultScanner` — bytes → the lists of the wanted frames (raw).
 *   2. `readResultBox`       — each raw box → `ModelBox3D`, or why not.
 *   3. `buildResultFile`     — the verdict: accepted (boxes + a summary of
 *      what was used, skipped and left out) or rejected (with the reason).
 * `readResultStream` runs them over a stream; the Web Worker only calls it.
 *
 * Nothing here throws on a bad file: whatever the file is, the answer is a
 * value (Error Defaults — it comes from outside the app).
 */

/** The frames this app holds: frame id → the scene it belongs to. */
export type KnownFrames = ReadonlyMap<string, string>;

/** Why a file cannot be used at all. */
export type RejectReason =
  /** Zero bytes, or only white space. */
  | 'empty'
  /** Does not start like a JSON object. */
  | 'not-json'
  /** Starts like JSON but ends in the middle (cut off), or its brackets do not match. */
  | 'incomplete'
  /** One of this app's own files (a review export, a predictions file). */
  | 'own-file'
  /** A JSON object without a `results` member. */
  | 'no-results'
  /** `results` is not an object of frame id → list. */
  | 'results-not-map'
  /** `results` is empty. */
  | 'no-frames'
  /** The format is right, but none of its frames is a frame of this app. */
  | 'no-known-frame'
  /** Frames of this app are in the file, but not one of their boxes could be read. */
  | 'no-readable-box';

export type SceneCoverage = {
  scene: string;
  /** Frames of this scene the app holds. */
  frames: number;
  /** Of those, how many the file has a readable list for. */
  framesUsed: number;
  /** Boxes read for those frames. */
  boxes: number;
};

/** What `meta` says about the inputs the model used — only the flags that are present. */
export type ResultInputs = Partial<Record<'camera' | 'lidar' | 'radar' | 'map' | 'external', boolean>>;

export type ResultFileSummary = {
  /** Frames the file has an entry for. */
  framesInFile: number;
  /** Frames of this app with a readable list in the file. */
  framesUsed: number;
  /** Frames of the file that are not frames of this app. */
  framesSkipped: number;
  /** Frames of this app the file has an entry for that could not be read. */
  framesUnreadable: number;
  /** Frames of this app the file says nothing about. */
  framesNotCovered: number;
  /** Boxes in the whole file (counted while scanning; most belong to skipped frames). */
  boxesInFile: number;
  /** Boxes read for the used frames. */
  boxesRead: number;
  /** Boxes of the used frames that were left out, and why. */
  boxesLeftOut: number;
  leftOutBy: Record<BoxProblem, number>;
  /** Lowest and highest score among the boxes read; `null` when there is none. */
  scoreMin: number | null;
  scoreMax: number | null;
  /** The classes among the boxes read, with their counts, most frequent first. */
  classes: { name: string; boxes: number }[];
  /** The most boxes any frame of the FILE has (the benchmark allows 500). */
  maxBoxesInFrame: number;
  /** How many boxes the benchmark allows in one frame (`NUSCENES_MAX_BOXES_PER_FRAME`). */
  boxLimit: number;
  /**
   * (step C) Frames of the FILE that hold more than `boxLimit` boxes. The
   * benchmark's own tool refuses a file with even one; here the file is read
   * and scored as it is, and every screen that shows its numbers says so.
   */
  framesOverBoxLimit: number;
  /**
   * (step C) Boxes read whose score is outside the format's 0 … 1. They are
   * used as they are (the benchmark's tool does not check the range either).
   */
  scoresOutOfRange: number;
  /** Per scene of this app, in the order the scenes were given. */
  scenes: SceneCoverage[];
  inputs: ResultInputs;
  /**
   * The file says about itself that it is NOT a model's output
   * (`meta.synthetic === true`, written by `scripts/make_sample_results.py`).
   * Every screen that shows its boxes or numbers must say so.
   */
  synthetic: boolean;
};

export type ResultFileOutcome =
  | { status: 'accepted'; results: DetectionResults; summary: ResultFileSummary }
  | {
      status: 'rejected';
      reason: RejectReason;
      /** One sentence for the screen, in the language the read was asked for (F12). */
      message: string;
      /** What was counted before the file was given up on. */
      framesInFile: number;
    };

const OWN_FORMAT_PREFIX = 'ai-detection-viewer/';

/**
 * Step 3: decide what to do with a scanned file.
 *
 * @param scan    What the scanner found.
 * @param known   Every frame of this app (the scanner was given their ids).
 * @param classes The class names the format allows.
 */
export function buildResultFile(
  scan: ScanOutput,
  known: KnownFrames,
  classes: ReadonlySet<string> = DETECTION_CLASS_SET,
  lang: Lang = 'en',
): ResultFileOutcome {
  const reject = (reason: RejectReason): ResultFileOutcome => ({
    status: 'rejected',
    reason,
    message: describeRejection(reason, scan, known, lang),
    framesInFile: scan.framesInFile,
  });

  if (scan.root === 'empty') return reject('empty');
  if (scan.root !== 'object') return reject('not-json');
  // Checked before "incomplete": its own format line is at the very top, so
  // even a cut-off export of this app is recognised for what it is.
  if ((scan.topStrings.format ?? '').startsWith(OWN_FORMAT_PREFIX)) return reject('own-file');
  if (!scan.complete) return reject('incomplete');
  if (scan.results === 'missing') return reject('no-results');
  if (scan.results !== 'object') return reject('results-not-map');
  if (scan.framesInFile === 0) return reject('no-frames');

  const byFrame = new Map<string, ModelBox3D[]>();
  const leftOutBy = Object.fromEntries(BOX_PROBLEMS.map((p) => [p, 0])) as Record<BoxProblem, number>;
  const classCounts = new Map<string, number>();
  let framesUnreadable = scan.unreadableFrames.filter((id) => known.has(id)).length;
  let boxesRead = 0;
  let boxesLeftOut = 0;
  let scoreMin: number | null = null;
  let scoreMax: number | null = null;
  let scoresOutOfRange = 0;
  const [scoreLow, scoreHigh] = NUSCENES_SCORE_RANGE;

  for (const [frameId, raw] of scan.frames) {
    if (!known.has(frameId)) continue;
    if (!Array.isArray(raw)) {
      framesUnreadable += 1;
      continue;
    }
    const boxes: ModelBox3D[] = [];
    raw.forEach((rawBox, index) => {
      const reading = readResultBox(rawBox, frameId, index, classes);
      if (!reading.ok) {
        leftOutBy[reading.problem] += 1;
        boxesLeftOut += 1;
        return;
      }
      const { box } = reading;
      boxes.push(box);
      boxesRead += 1;
      classCounts.set(box.class, (classCounts.get(box.class) ?? 0) + 1);
      if (scoreMin === null || box.score < scoreMin) scoreMin = box.score;
      if (scoreMax === null || box.score > scoreMax) scoreMax = box.score;
      if (box.score < scoreLow || box.score > scoreHigh) scoresOutOfRange += 1;
    });
    // A frame whose list is empty is still covered: the model found nothing.
    byFrame.set(frameId, boxes);
  }

  if (byFrame.size === 0) return reject('no-known-frame');
  if (boxesRead === 0 && boxesLeftOut > 0) return reject('no-readable-box');

  // Error Defaults: what is skipped is skipped with a warning, never a throw.
  // ONE line per file — a file can have thousands of unusable boxes, and the
  // counts are also on screen (the summary).
  if (boxesLeftOut > 0 || framesUnreadable > 0) {
    console.warn(
      `[result file] left out ${boxesLeftOut} box(es) ${JSON.stringify(leftOutBy)} and ${framesUnreadable} unreadable frame(s).`,
    );
  }

  const sceneOrder: string[] = [];
  const perScene = new Map<string, SceneCoverage>();
  for (const [frameId, scene] of known) {
    let entry = perScene.get(scene);
    if (!entry) {
      entry = { scene, frames: 0, framesUsed: 0, boxes: 0 };
      perScene.set(scene, entry);
      sceneOrder.push(scene);
    }
    entry.frames += 1;
    const boxes = byFrame.get(frameId);
    if (boxes) {
      entry.framesUsed += 1;
      entry.boxes += boxes.length;
    }
  }

  const framesKnownInFile = byFrame.size + framesUnreadable;
  return {
    status: 'accepted',
    results: { byFrame },
    summary: {
      framesInFile: scan.framesInFile,
      framesUsed: byFrame.size,
      framesSkipped: Math.max(0, scan.framesInFile - framesKnownInFile),
      framesUnreadable,
      framesNotCovered: Math.max(0, known.size - framesKnownInFile),
      boxesInFile: scan.boxesInFile,
      boxesRead,
      boxesLeftOut,
      leftOutBy,
      scoreMin,
      scoreMax,
      classes: [...classCounts]
        .map(([name, boxes]) => ({ name, boxes }))
        .sort((a, b) => b.boxes - a.boxes || a.name.localeCompare(b.name)),
      maxBoxesInFrame: scan.maxBoxesInFrame,
      boxLimit: NUSCENES_MAX_BOXES_PER_FRAME,
      framesOverBoxLimit: scan.framesOverBoxLimit,
      scoresOutOfRange,
      scenes: sceneOrder.map((scene) => perScene.get(scene) as SceneCoverage),
      inputs: readInputs(scan.meta),
      synthetic: isRecord(scan.meta) && scan.meta.synthetic === true,
    },
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** The `use_*` flags of `meta`. A file may carry all five, two (MMDetection3D's default) or none. */
function readInputs(meta: unknown): ResultInputs {
  if (!isRecord(meta)) return {};
  const inputs: ResultInputs = {};
  const flags = [
    ['use_camera', 'camera'],
    ['use_lidar', 'lidar'],
    ['use_radar', 'radar'],
    ['use_map', 'map'],
    ['use_external', 'external'],
  ] as const;
  for (const [key, name] of flags) {
    if (typeof meta[key] === 'boolean') inputs[name] = meta[key] as boolean;
  }
  return inputs;
}

const count = (n: number, noun: string) =>
  `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`;

/** The sentence shown for a rejected file. Wording as data, so it is tested. */
export function describeRejection(
  reason: RejectReason,
  scan: ScanOutput,
  known: KnownFrames,
  lang: Lang = 'en',
): string {
  if (lang === 'ko') return describeRejectionKo(reason, scan, known);
  switch (reason) {
    case 'empty':
      return 'The file is empty.';
    case 'not-json':
      return 'This is not a JSON result file: it does not start with “{”.';
    case 'incomplete':
      return 'The file ends in the middle of its JSON (a download that was cut off?) or its brackets do not match.';
    case 'own-file':
      return `This is a file of this app (${scan.topStrings.format}), not a detection result. Review and sample-check exports are imported from their own menus.`;
    case 'no-results':
      return `The file has no “results” member${scan.topKeys.length > 0 ? ` (it has: ${scan.topKeys.slice(0, 6).join(', ')})` : ''}. A nuScenes detection result is {"meta": …, "results": {sample_token: [boxes]}}.`;
    case 'results-not-map':
      return '“results” is not an object of sample_token → list of boxes, which is what a nuScenes detection result holds.';
    case 'no-frames':
      return '“results” is empty: the file holds no frame.';
    case 'no-known-frame':
      return `None of the file’s ${count(scan.framesInFile, 'frame')} is a frame of this app. The app holds ${count(known.size, 'frame')} of nuScenes; results for other scenes or another dataset cannot be shown here.`;
    case 'no-readable-box':
      return 'The file covers frames of this app, but none of their boxes could be read (each needs translation, size, rotation, detection_name and detection_score).';
  }
}

function describeRejectionKo(reason: RejectReason, scan: ScanOutput, known: KnownFrames): string {
  const n = (value: number) => value.toLocaleString('en-US');
  switch (reason) {
    case 'empty':
      return '빈 파일입니다.';
    case 'not-json':
      return 'JSON 결과 파일이 아닙니다. “{”로 시작하지 않습니다.';
    case 'incomplete':
      return '파일이 중간에 잘렸거나 괄호의 짝이 맞지 않습니다. 내려받다 끊겼을 수 있습니다.';
    case 'own-file':
      return `이 앱의 파일(${scan.topStrings.format})이지 탐지 결과가 아닙니다. 검수와 표본 검수에서 내보낸 파일은 각자의 메뉴에서 불러옵니다.`;
    case 'no-results':
      return `파일에 “results”가 없습니다${scan.topKeys.length > 0 ? `(있는 것: ${scan.topKeys.slice(0, 6).join(', ')})` : ''}. nuScenes 탐지 결과의 모양은 {"meta": …, "results": {sample_token: [boxes]}}입니다.`;
    case 'results-not-map':
      return '“results”의 모양이 다릅니다. sample_token마다 박스 목록이 있어야 합니다.';
    case 'no-frames':
      return '“results”가 비어 있습니다. 파일에 프레임이 없습니다.';
    case 'no-known-frame':
      return `파일의 프레임 ${n(scan.framesInFile)}개가 모두 이 앱에 없는 프레임입니다. 이 앱에는 nuScenes 프레임 ${n(known.size)}개가 있고, 다른 장면이나 데이터셋의 결과는 볼 수 없습니다.`;
    case 'no-readable-box':
      return '이 앱의 프레임은 있지만 읽을 수 있는 박스가 없습니다. 박스마다 translation, size, rotation, detection_name, detection_score가 있어야 합니다.';
  }
}

/** How far a read has come. */
export type ReadProgress = { bytesRead: number; bytesTotal: number | null };

/**
 * Read a result file from a stream (a `File`'s `stream()` in the browser).
 *
 * @param onProgress  Called after every chunk; the caller decides how often to
 *                    pass it on.
 * @param bytesTotal  The file's size when known, only passed through.
 */
export async function readResultStream(
  stream: ReadableStream<Uint8Array>,
  known: KnownFrames,
  options: {
    bytesTotal?: number;
    onProgress?: (progress: ReadProgress) => void;
    classes?: ReadonlySet<string>;
    /** The language of the sentence a refused file is answered with. */
    lang?: Lang;
  } = {},
): Promise<ResultFileOutcome> {
  const scanner = createResultScanner(new Set(known.keys()), { boxLimit: NUSCENES_MAX_BOXES_PER_FRAME });
  const reader = stream.getReader();
  let bytesRead = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      scanner.push(value);
      bytesRead += value.length;
      options.onProgress?.({ bytesRead, bytesTotal: options.bytesTotal ?? null });
    }
  } finally {
    reader.releaseLock();
  }
  return buildResultFile(scanner.end(), known, options.classes, options.lang);
}
