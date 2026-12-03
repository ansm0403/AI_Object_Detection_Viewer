import { tr, type Lang } from '@/lib/i18n';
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
export const SPLIT_TEXT: Record<'train' | 'val', { tag: string; name: string; title: string; titleKo: string }> = {
  val: {
    tag: 'val',
    name: 'validation',
    title: 'This scene is in nuScenes’ validation split — the scenes a model is not trained on.',
    titleKo: 'nuScenes의 검증용(validation) 장면입니다. 모델 학습에 쓰지 않는 장면입니다.',
  },
  train: {
    tag: 'train',
    name: 'training',
    title:
      'This scene is in nuScenes’ training split. A model trained on that split has seen this scene; what the file was trained on is not in the file.',
    titleKo:
      'nuScenes의 학습용(training) 장면입니다. 학습용 장면으로 학습한 모델은 이 장면을 이미 봤습니다. 무엇으로 학습했는지는 파일에 없습니다.',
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
export function describeSplits(
  summary: ResultFileSummary,
  splitOf: SplitOf,
  lang: Lang = 'en',
): SplitNote | null {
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
  const subjectKo = (count: number) =>
    count === total
      ? total === 1
        ? '파일에 든 장면은'
        : `파일에 든 장면 ${total}개는 모두`
      : `파일에 든 장면 ${total}개 중 ${count}개는`;
  const sentencesKo: string[] = [];
  if (train > 0) {
    sentencesKo.push(
      `${subjectKo(train)} nuScenes의 학습용(training) 장면입니다. 학습용 장면으로 학습한 모델이라면 이미 본 장면입니다.${
        val > 0 ? ' 그래서 학습용과 검증용을 따로 채점합니다.' : ''
      }`,
    );
  } else if (val > 0) {
    sentencesKo.push(`${subjectKo(val)} nuScenes의 검증용(validation) 장면입니다.`);
  }
  if (unknown > 0) {
    sentencesKo.push(
      `${unknown === total ? (total === 1 ? '이 장면이' : `장면 ${total}개가`) : `장면 ${total}개 중 ${unknown}개가`} 학습용인지 검증용인지는 이 앱의 데이터에 없습니다.`,
    );
  }
  return {
    text: tr(lang, sentences, sentencesKo).join(' '),
    tone: train > 0 ? 'warn' : 'info',
    val,
    train,
    unknown,
  };
}

/**
 * A file with a frame over the benchmark's box limit: what that means here.
 * `null` when no frame is over it.
 */
export function describeBoxLimit(summary: ResultFileSummary, lang: Lang = 'en'): string | null {
  if (summary.framesOverBoxLimit === 0) return null;
  return tr(
    lang,
    `${plural(summary.framesOverBoxLimit, 'frame')} of the file ${summary.framesOverBoxLimit === 1 ? 'holds' : 'hold'} more than ${number(summary.boxLimit)} boxes (the most: ${number(summary.maxBoxesInFrame)}). The benchmark’s own tool, nuscenes-devkit, refuses such a file; here it is read and scored as it is.`,
    `파일의 프레임 ${number(summary.framesOverBoxLimit)}개에 박스가 ${number(summary.boxLimit)}개보다 많습니다(최대 ${number(summary.maxBoxesInFrame)}개). 벤치마크 도구(nuscenes-devkit)는 이런 파일을 거절하지만, 여기서는 그대로 읽고 채점합니다.`,
  );
}

/**
 * Scores outside the format's 0 … 1: how many, and what is done with them.
 * `null` when there is none.
 */
export function describeScoreOutliers(summary: ResultFileSummary, lang: Lang = 'en'): string | null {
  if (summary.scoresOutOfRange === 0) return null;
  const one = summary.scoresOutOfRange === 1;
  const range =
    summary.scoreMin === null || summary.scoreMax === null
      ? ''
      : ` (the file’s scores run from ${summary.scoreMin.toFixed(2)} to ${summary.scoreMax.toFixed(2)})`;
  const rangeKo =
    summary.scoreMin === null || summary.scoreMax === null
      ? ''
      : `(파일의 점수는 ${summary.scoreMin.toFixed(2)}부터 ${summary.scoreMax.toFixed(2)}까지입니다)`;
  return tr(
    lang,
    `${plural(summary.scoresOutOfRange, 'box', 'boxes')} score${one ? 's' : ''} outside 0 … 1${range}. The format says 0 … 1, but the benchmark’s tool does not check it: the scores are used as they are, and the MIN SCORE slider follows the file’s range.`,
    `박스 ${number(summary.scoresOutOfRange)}개의 점수가 0 ~ 1을 벗어납니다${rangeKo}. 형식은 0 ~ 1이지만 벤치마크 도구가 검사하지 않으므로, 여기서도 점수를 그대로 씁니다. MIN SCORE 슬라이더도 파일의 범위에 맞춥니다.`,
  );
}

/**
 * A file of which only a part could be read: one sentence with the counts.
 * `null` when everything of the used frames was read.
 */
export function describePartialRead(summary: ResultFileSummary, lang: Lang = 'en'): string | null {
  const parts: string[] = [];
  const partsKo: string[] = [];
  if (summary.boxesLeftOut > 0) {
    parts.push(
      `${number(summary.boxesLeftOut)} of the ${number(summary.boxesRead + summary.boxesLeftOut)} boxes of the used frames ${summary.boxesLeftOut === 1 ? 'was' : 'were'} left out`,
    );
    partsKo.push(
      `쓴 프레임의 박스 ${number(summary.boxesRead + summary.boxesLeftOut)}개 중 ${number(summary.boxesLeftOut)}개를 뺐습니다`,
    );
  }
  if (summary.framesUnreadable > 0) {
    parts.push(`${plural(summary.framesUnreadable, 'frame')} of this app could not be read`);
    partsKo.push(`이 앱의 프레임 ${number(summary.framesUnreadable)}개를 읽지 못했습니다`);
  }
  if (parts.length === 0) return null;
  return tr(
    lang,
    `Only part of this file could be read: ${parts.join(', and ')}. What is drawn and scored is the part that was read.`,
    `이 파일은 일부만 읽었습니다: ${partsKo.join('. ')}. 화면에 보이고 채점되는 것은 읽은 부분뿐입니다.`,
  );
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
export const RESULT_KEPT_SENTENCE_KO = '이 탭에만 남습니다. 새로 고치면 사라집니다. 서버로 보내는 것은 없습니다.';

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
  lang?: Lang;
}): ResultDialogModel {
  const { summary, lang = 'en' } = input;
  const inputs = describeInputs(summary.inputs, lang);
  const covered = summary.scenes.filter((scene) => scene.framesUsed > 0);
  const incomplete = summary.scenes.filter((scene) => scene.framesUsed < scene.frames).length;
  const leftOut = describeLeftOut(summary, lang);

  const rows: ResultDialogRow[] = [
    { term: 'Frames in the file', value: number(summary.framesInFile), note: '' },
    {
      term: 'Used',
      value: number(summary.framesUsed),
      note: `${tr(lang, 'frames of this app', '이 앱에 있는 프레임')} · ${covered.map((scene) => `${scene.scene} ${scene.framesUsed}/${scene.frames}`).join(' · ')}`,
      tone: 'strong',
    },
    {
      term: 'Skipped',
      value: number(summary.framesSkipped),
      note:
        summary.framesSkipped > 0
          ? tr(
              lang,
              `frames of scenes this app does not hold (it holds ${plural(summary.scenes.length, 'scene')} of nuScenes)`,
              `이 앱에 없는 장면의 프레임(이 앱에는 nuScenes의 장면 ${summary.scenes.length}개가 있습니다)`,
            )
          : tr(lang, 'the file holds no frame of a scene this app does not have', '이 앱에 없는 장면은 파일에 들어 있지 않습니다'),
    },
    {
      term: 'Not covered',
      value: number(summary.framesNotCovered),
      note:
        summary.framesNotCovered > 0
          ? tr(
              lang,
              `frames of this app the file has no entry for (in ${plural(incomplete, 'scene')}) — they stay unscored`,
              `이 앱에는 있지만 파일에 없는 프레임(장면 ${incomplete}개). 채점하지 않습니다`,
            )
          : tr(lang, 'the file has an entry for every frame of this app', '이 앱의 모든 프레임이 파일에 있습니다'),
    },
  ];
  if (summary.framesUnreadable > 0) {
    rows.push({
      term: 'Unreadable',
      value: number(summary.framesUnreadable),
      note: tr(lang, 'frames of this app whose entry is not a list of boxes', '박스 목록을 읽을 수 없는 프레임'),
      tone: 'warn',
    });
  }
  rows.push({
    term: 'Boxes read',
    value: number(summary.boxesRead),
    note: tr(
      lang,
      `${plural(summary.classes.length, 'class', 'classes')} · score ${describeScoreRange(summary)}`,
      `클래스 ${summary.classes.length}개 · 점수 ${describeScoreRange(summary)}`,
    ),
    tone: 'strong',
  });
  if (leftOut) {
    rows.push({ term: 'Left out', value: number(summary.boxesLeftOut), note: leftOut, tone: 'warn' });
  }

  const notices: ResultDialogNotice[] = [];
  if (summary.synthetic) notices.push({ part: 'synthetic', tone: 'warn', text: tr(lang, SYNTHETIC_RESULT.title, SYNTHETIC_RESULT.titleKo) });
  const partial = describePartialRead(summary, lang);
  if (partial) notices.push({ part: 'partial', tone: 'warn', text: partial });
  const boxLimit = describeBoxLimit(summary, lang);
  if (boxLimit) notices.push({ part: 'box-limit', tone: 'warn', text: boxLimit });
  const outliers = describeScoreOutliers(summary, lang);
  if (outliers) notices.push({ part: 'score-range', tone: 'warn', text: outliers });
  const splits = describeSplits(summary, input.splitOf, lang);
  notices.push({
    part: 'scope',
    tone: splits?.tone ?? 'info',
    text: `${splits ? `${splits.text} ` : ''}${tr(
      lang,
      `The numbers compare this file with this app’s labels by the nuScenes detection benchmark’s rules — ${plural(summary.framesUsed, 'frame')}. They are not a statement about the model.`,
      `이 파일을 이 앱의 라벨과 비교해 nuScenes 탐지 벤치마크 규칙으로 채점합니다(프레임 ${number(summary.framesUsed)}개). 모델에 대한 평가가 아닙니다.`,
    )}`,
  });

  return {
    title: tr(lang, 'Use these 3D results?', '이 3D 결과를 쓸까요?'),
    fileName: input.fileName,
    fileFacts: `${formatFileSize(input.fileSize)} · ${tr(lang, `read in ${formatReadTime(input.readMs)}`, `읽는 데 ${formatReadTime(input.readMs)}`)}`,
    kind: tr(
      lang,
      `nuScenes detection results · ${inputs ? `the file says: ${inputs}` : 'the file does not say what the model used'} · no model name in the file`,
      `nuScenes 탐지 결과 파일 · ${inputs ? `모델 입력: ${inputs}(파일에 적힌 것)` : '모델 입력: 파일에 없음'} · 모델 이름: 파일에 없음`,
    ),
    rows,
    notices,
    replaces:
      input.inUse === null
        ? null
        : tr(
            lang,
            `These results replace ${input.inUse}, the uploaded file in use now.`,
            `지금 쓰고 있는 파일(${input.inUse})을 이 결과로 바꿉니다.`,
          ),
    kept: tr(lang, RESULT_KEPT_SENTENCE, RESULT_KEPT_SENTENCE_KO),
    confirm: 'Use these results',
    cancel: 'Cancel',
  };
}

/** The title of the dialog for a file that cannot be used. */
export const REJECTED_TITLE = 'This file cannot be used';
export const REJECTED_TITLE_KO = '이 파일은 쓸 수 없습니다';

/**
 * What the upload accepts — shown under the reason a file was refused, so the
 * dialog also says what WOULD work. The three tools were read to write this
 * format (design doc 2.3).
 */
export function describeAccepted(sceneCount: number, lang: Lang = 'en'): string {
  return tr(
    lang,
    `A nuScenes detection result file — {"meta": …, "results": {sample_token: [boxes]}}, as nuscenes-devkit, MMDetection3D or OpenPCDet write it — with results for at least one frame of the ${plural(sceneCount, 'scene')} of nuScenes shown here. This app cannot take in a new dataset.`,
    `nuScenes 탐지 결과 파일입니다. 모양은 {"meta": …, "results": {sample_token: [boxes]}}이고, nuscenes-devkit, MMDetection3D, OpenPCDet이 이 형식으로 저장합니다. 이 앱에 있는 nuScenes 장면 ${sceneCount}개의 프레임이 하나 이상 들어 있어야 합니다. 새 데이터셋은 열 수 없습니다.`,
  );
}
