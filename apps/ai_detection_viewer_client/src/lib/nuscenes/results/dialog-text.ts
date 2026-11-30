import {
  SYNTHETIC_RESULT,
  describeInputs,
  describeLeftOut,
  describeScoreRange,
  formatFileSize,
  formatReadTime,
} from './describe';
import type { ResultFileSummary } from './read-file';

/**
 * (F10 step C) What the two dialogs of the upload say — the one that asks
 * before a file is used, and the one that says why a file cannot be.
 *
 * Wording as data, like `describe.ts`: every sentence and number of the
 * dialogs is built here, from the reader's summary, and tested. The component
 * only lays them out.
 *
 * As everywhere in this feature the sentences are about THE FILE and what this
 * app can do with it. None of them says how good a model is.
 */

const number = (n: number) => n.toLocaleString('en-US');
/** "1 frame", "2 frames"; nouns that do not just take an "s" pass their plural ("box", "boxes"). */
const plural = (n: number, noun: string, many = `${noun}s`) => `${number(n)} ${n === 1 ? noun : many}`;

/** The dataset split a scene belongs to, as the data says it; `null` = the data does not say. */
export type SceneSplit = 'train' | 'val' | null;
export type SplitOf = (scene: string) => SceneSplit;

/** The mark next to a scene's name, and what it means. */
export const SPLIT_TEXT: Record<'train' | 'val', { tag: string; name: string; title: string }> = {
  val: {
    tag: 'val',
    name: 'validation',
    title: 'This scene is in nuScenes’ validation split — the scenes a model is not trained on.',
  },
  train: {
    tag: 'train',
    name: 'training',
    title:
      'This scene is in nuScenes’ training split. A model trained on that split has seen this scene; what the file was trained on is not in the file.',
  },
};

export type SplitNote = {
  text: string;
  /** `warn` as soon as a scene of the training split is covered. */
  tone: 'info' | 'warn';
  /** Covered scenes per split. */
  val: number;
  train: number;
  unknown: number;
};

/**
 * Which splits the scenes the file covers belong to, in one or two sentences.
 * `null` when the file covers no scene.
 *
 * The app does not know what a model was trained on — a result file names no
 * model. It says what the DATA says (the scene's split) and what follows IF the
 * model was trained on that split; it never says "this model has seen it".
 */
export function describeSplits(summary: ResultFileSummary, splitOf: SplitOf): SplitNote | null {
  const covered = summary.scenes.filter((scene) => scene.framesUsed > 0);
  if (covered.length === 0) return null;
  let val = 0;
  let train = 0;
  let unknown = 0;
  for (const scene of covered) {
    const split = splitOf(scene.scene);
    if (split === 'val') val += 1;
    else if (split === 'train') train += 1;
    else unknown += 1;
  }
  const total = covered.length;
  const subject = (count: number) =>
    count === total
      ? total === 1
        ? 'The scene the file covers is'
        : `All ${total} scenes the file covers are`
      : `${count} of the ${total} scenes the file covers ${count === 1 ? 'is' : 'are'}`;

  const sentences: string[] = [];
  if (train > 0) {
    sentences.push(
      `${subject(train)} in nuScenes’ training split. A model trained on that split has seen ${train === 1 ? 'that scene' : 'those scenes'}${
        val > 0 ? ', so the training and the validation scenes are scored apart' : ''
      }.`,
    );
  } else if (val > 0) {
    sentences.push(`${subject(val)} in nuScenes’ validation split.`);
  }
  if (unknown > 0) {
    sentences.push(
      `This app’s data does not say which split ${unknown === total ? (total === 1 ? 'the scene' : `the ${total} scenes`) : `${unknown} of the ${total} scenes`} belong${unknown === 1 ? 's' : ''} to.`,
    );
  }
  return { text: sentences.join(' '), tone: train > 0 ? 'warn' : 'info', val, train, unknown };
}

/**
 * A file with a frame over the benchmark's box limit: what that means here.
 * `null` when no frame is over it.
 */
export function describeBoxLimit(summary: ResultFileSummary): string | null {
  if (summary.framesOverBoxLimit === 0) return null;
  return `${plural(summary.framesOverBoxLimit, 'frame')} of the file ${summary.framesOverBoxLimit === 1 ? 'holds' : 'hold'} more than ${number(summary.boxLimit)} boxes (the most: ${number(summary.maxBoxesInFrame)}). The benchmark’s own tool, nuscenes-devkit, refuses such a file; here it is read and scored as it is.`;
}

/**
 * Scores outside the format's 0 … 1: how many, and what is done with them.
 * `null` when there is none.
 */
export function describeScoreOutliers(summary: ResultFileSummary): string | null {
  if (summary.scoresOutOfRange === 0) return null;
  const one = summary.scoresOutOfRange === 1;
  const range =
    summary.scoreMin === null || summary.scoreMax === null
      ? ''
      : ` (the file’s scores run from ${summary.scoreMin.toFixed(2)} to ${summary.scoreMax.toFixed(2)})`;
  return `${plural(summary.scoresOutOfRange, 'box', 'boxes')} score${one ? 's' : ''} outside 0 … 1${range}. The format says 0 … 1, but the benchmark’s tool does not check it: the scores are used as they are, and the MIN SCORE slider follows the file’s range.`;
}

/**
 * A file of which only a part could be read: one sentence with the counts.
 * `null` when everything of the used frames was read.
 */
export function describePartialRead(summary: ResultFileSummary): string | null {
  const parts: string[] = [];
  if (summary.boxesLeftOut > 0) {
    parts.push(
      `${number(summary.boxesLeftOut)} of the ${number(summary.boxesRead + summary.boxesLeftOut)} boxes of the used frames ${summary.boxesLeftOut === 1 ? 'was' : 'were'} left out`,
    );
  }
  if (summary.framesUnreadable > 0) {
    parts.push(`${plural(summary.framesUnreadable, 'frame')} of this app could not be read`);
  }
  if (parts.length === 0) return null;
  return `Only part of this file could be read: ${parts.join(', and ')}. What is drawn and scored is the part that was read.`;
}

export type ResultDialogRow = {
  term: string;
  value: string;
  note: string;
  /** `strong`: what will be used. `warn`: something of the file that could not be. */
  tone?: 'strong' | 'warn';
};

export type ResultDialogNotice = {
  /** Which notice this is (also the `data-part` of its element). */
  part: 'synthetic' | 'partial' | 'box-limit' | 'score-range' | 'scope';
  tone: 'info' | 'warn';
  text: string;
};

export type ResultDialogModel = {
  title: string;
  fileName: string;
  /** "214 MB · read in 0.8 s" */
  fileFacts: string;
  /** What kind of file this is, and what it says about itself. */
  kind: string;
  rows: ResultDialogRow[];
  notices: ResultDialogNotice[];
  /** The results this file would replace, said in a sentence; `null` when nothing is in use. */
  replaces: string | null;
  /** Where the results live. */
  kept: string;
  confirm: string;
  cancel: string;
};

/** The dialog's last line: where an uploaded result lives. */
export const RESULT_KEPT_SENTENCE = 'Kept in this tab only: a reload removes it. Nothing is uploaded to a server.';

/**
 * The dialog that asks before a file is used: what is in the file, how much of
 * it this app can use, and what is odd about it.
 *
 * @param input.inUse  The name of the uploaded file in use now (it would be
 *                     replaced), or `null`.
 */
export function describeResultFile(input: {
  fileName: string;
  fileSize: number;
  readMs: number;
  summary: ResultFileSummary;
  splitOf: SplitOf;
  inUse: string | null;
}): ResultDialogModel {
  const { summary } = input;
  const inputs = describeInputs(summary.inputs);
  const covered = summary.scenes.filter((scene) => scene.framesUsed > 0);
  const incomplete = summary.scenes.filter((scene) => scene.framesUsed < scene.frames).length;
  const leftOut = describeLeftOut(summary);

  const rows: ResultDialogRow[] = [
    { term: 'Frames in the file', value: number(summary.framesInFile), note: '' },
    {
      term: 'Used',
      value: number(summary.framesUsed),
      note: `frames of this app · ${covered.map((scene) => `${scene.scene} ${scene.framesUsed}/${scene.frames}`).join(' · ')}`,
      tone: 'strong',
    },
    {
      term: 'Skipped',
      value: number(summary.framesSkipped),
      note:
        summary.framesSkipped > 0
          ? `frames of scenes this app does not hold (it holds ${plural(summary.scenes.length, 'scene')} of nuScenes)`
          : 'the file holds no frame of a scene this app does not have',
    },
    {
      term: 'Not covered',
      value: number(summary.framesNotCovered),
      note:
        summary.framesNotCovered > 0
          ? `frames of this app the file has no entry for (in ${plural(incomplete, 'scene')}) — they stay unscored`
          : 'the file has an entry for every frame of this app',
    },
  ];
  if (summary.framesUnreadable > 0) {
    rows.push({
      term: 'Unreadable',
      value: number(summary.framesUnreadable),
      note: 'frames of this app whose entry is not a list of boxes',
      tone: 'warn',
    });
  }
  rows.push({
    term: 'Boxes read',
    value: number(summary.boxesRead),
    note: `${plural(summary.classes.length, 'class', 'classes')} · score ${describeScoreRange(summary)}`,
    tone: 'strong',
  });
  if (leftOut) {
    rows.push({ term: 'Left out', value: number(summary.boxesLeftOut), note: leftOut, tone: 'warn' });
  }

  const notices: ResultDialogNotice[] = [];
  if (summary.synthetic) notices.push({ part: 'synthetic', tone: 'warn', text: SYNTHETIC_RESULT.title });
  const partial = describePartialRead(summary);
  if (partial) notices.push({ part: 'partial', tone: 'warn', text: partial });
  const boxLimit = describeBoxLimit(summary);
  if (boxLimit) notices.push({ part: 'box-limit', tone: 'warn', text: boxLimit });
  const outliers = describeScoreOutliers(summary);
  if (outliers) notices.push({ part: 'score-range', tone: 'warn', text: outliers });
  const splits = describeSplits(summary, input.splitOf);
  notices.push({
    part: 'scope',
    tone: splits?.tone ?? 'info',
    text: `${splits ? `${splits.text} ` : ''}The numbers compare this file with this app’s labels by the nuScenes detection benchmark’s rules — ${plural(summary.framesUsed, 'frame')}. They are not a statement about the model.`,
  });

  return {
    title: 'Use these 3D results?',
    fileName: input.fileName,
    fileFacts: `${formatFileSize(input.fileSize)} · read in ${formatReadTime(input.readMs)}`,
    kind: `nuScenes detection results · ${inputs ? `the file says: ${inputs}` : 'the file does not say what the model used'} · no model name in the file`,
    rows,
    notices,
    replaces: input.inUse === null ? null : `These results replace ${input.inUse}, the uploaded file in use now.`,
    kept: RESULT_KEPT_SENTENCE,
    confirm: 'Use these results',
    cancel: 'Cancel',
  };
}

/** The title of the dialog for a file that cannot be used. */
export const REJECTED_TITLE = 'This file cannot be used';

/**
 * What the upload accepts — shown under the reason a file was refused, so the
 * dialog also says what WOULD work. The three tools were read to write this
 * format (design doc 2.3).
 */
export function describeAccepted(sceneCount: number): string {
  return `A nuScenes detection result file — {"meta": …, "results": {sample_token: [boxes]}}, as nuscenes-devkit, MMDetection3D or OpenPCDet write it — with results for at least one frame of the ${plural(sceneCount, 'scene')} of nuScenes shown here. This app cannot take in a new dataset.`;
}
