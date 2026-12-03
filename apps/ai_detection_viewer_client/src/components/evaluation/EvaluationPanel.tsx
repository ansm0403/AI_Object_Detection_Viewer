'use client';

import { tr, type Lang } from '@/lib/i18n';
import { useLang, useTr } from '@/components/language';
import type { ReactNode } from 'react';
import {
  BENCHMARK_IOU,
  EVAL_KINDS,
  IOU_THRESHOLD,
  countOf,
  describeModelConditions,
  describeScoreScope,
  describeWeights,
  formatPercent,
  outcomeCountLabel,
  ratio,
  type DatasetEvaluation,
  type EvaluationRules,
  type FrameCamerasEvaluation,
  type PredictionModelInfo,
  type ScenesEvaluation,
} from '@/lib/evaluation';
import { cameraShortName } from '@/lib/cameras';
import { getClassColor } from '@/lib/ui/class-colors';
import { classLabel } from '@/lib/ui/class-label';
import { PANEL_CLASS, PanelHeader, SECTION_TITLE_CLASS } from '@/components/workspace';
import { OutcomeIcon } from './icons';
import { SceneScores } from './SceneScores';

type Props = {
  /** State of the predictions file. Anything but `ready` shows a message instead of numbers. */
  status: 'ready' | 'loading' | 'failed';
  error?: string | null;
  /** All frames. `null` unless `status` is `ready`. */
  evaluation: DatasetEvaluation | null;
  /** The current frame, all its photos; `null` when the model was not run on it. */
  frameEvaluation: FrameCamerasEvaluation | null;
  /** 1-based position of the current frame. */
  frameIndex: number;
  /** How many 3D boxes the current frame has in total. */
  frameBoxCount: number;
  model?: PredictionModelInfo;
  /** The rules the numbers were computed with — always shown next to them. */
  rules: EvaluationRules;
  /** A block pinned above the scrolling area (the selected result). */
  pinned?: ReactNode;
  /**
   * (F7) Set when the photos on screen are reduced copies: what the model
   * actually looked at, e.g. "the original 1600×900 photos (shown here: 960×540 copies)".
   */
  photoNote?: string;
  /**
   * (F7) What `evaluation` covers, e.g. "scene-0916". The headline numbers are
   * one scene's; the scope is written next to them so they are not read as
   * "the dataset" or "the model".
   */
  scope?: string;
  /** A class filter is on: the headline numbers say they are not narrowed by it. */
  classFilterOn?: boolean;
  /** (F7) Every scene's score, for the "All scenes" block. Omitted / `null` → no block. */
  scenes?: ScenesEvaluation | null;
  /** (F7) Scenes in the catalog (more than `scenes` covers while some are loading). */
  scenesTotal?: number;
  /** (F7) `scenes` is catching up with the score slider. */
  scenesStale?: boolean;
  onOpenScene?: (scene: string) => void;
  /** (F7.5) Opens the evaluation report. */
  onOpenReport?: () => void;
};

/**
 * The details panel in evaluate mode (F5): how well the camera detector did
 * against the labels — overall, in this frame, by distance, by camera and by
 * class. (F6) Every count is PER PHOTO: each camera's photo is scored on its own
 * and the counts are added, so an object two cameras see counts twice. The one
 * per-object number (found by at least one camera) is labelled as such.
 *
 * Pure presentation. Every number arrives computed by `lib/evaluation`; this
 * only lays them out. Two things are always on screen with the numbers, because
 * without them the numbers mislead (Immutable Rule #6):
 *  - what they were measured with (model, camera, score, IoU, how many frames);
 *  - that a label's 2D box is a projected 3D box, i.e. approximate.
 */
export function EvaluationPanel({
  status,
  error,
  evaluation,
  frameEvaluation,
  frameIndex,
  frameBoxCount,
  model,
  rules,
  pinned,
  scope,
  classFilterOn = false,
  scenes,
  scenesTotal = 0,
  scenesStale = false,
  onOpenScene,
  onOpenReport,
  photoNote,
}: Props) {
  const lang = useLang();
  const t = useTr();
  // The file only holds predictions down to the score it was written with
  // (`model.minScore`). A slider setting below that cannot bring in anything
  // more, so the panel states the score that is ACTUALLY in effect rather than
  // echoing a threshold the data cannot honour (Edge_F#5 Case 2).
  const fileMinScore =
    model?.minScore !== undefined && rules.minScore < model.minScore ? model.minScore : null;
  const cameras = evaluation?.byCamera ?? [];
  // The header says WHAT was scored (cameras, photos); HOW it was scored is the
  // conditions line below it (F7.5).
  const photos = evaluation?.evaluatedPhotos ?? 0;
  const basis = [
    cameras.length === 1 ? cameras[0].camera : cameras.length > 1 ? t(`${cameras.length} cameras`, `카메라 ${cameras.length}대`) : null,
    photos > 0
      ? t(`${photos.toLocaleString('en-US')} photo${photos === 1 ? '' : 's'}`, `사진 ${photos.toLocaleString('en-US')}장`)
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <aside className={`flex flex-col h-full ${PANEL_CLASS}`}>
      <PanelHeader title="Evaluation">
        {status === 'ready' && (
          <span className="text-[11px] text-zinc-500 tabular-nums truncate" title={basis}>
            {basis}
          </span>
        )}
      </PanelHeader>
      {status === 'ready' && evaluation ? (
        <>
          {pinned}
          <ConditionsLine model={model} rules={rules} fileMinScore={fileMinScore} />
          <div className="flex-1 min-h-0 overflow-y-auto">
            <Scores evaluation={evaluation} scope={scope} classFilterOn={classFilterOn} />
            <FrameCounts frameEvaluation={frameEvaluation} frameIndex={frameIndex} />
            {scenes && scenes.scenes.length > 0 && (
              <SceneScores
                evaluation={scenes}
                scenesTotal={scenesTotal}
                stale={scenesStale}
                currentScene={scope}
                onOpenScene={onOpenScene}
                onOpenReport={onOpenReport}
              />
            )}
            <RecallBars
              title="Recall by distance"
              note={sampleNote(evaluation, lang, scope)}
              empty={t('No scored label in the camera image.', '이 사진에는 채점 대상 라벨이 없습니다.')}
              rows={evaluation.summary.byDistance.map((bin) => ({
                key: String(bin.from),
                label: `${bin.from}–${bin.to} m`,
                found: bin.found,
                total: bin.total,
              }))}
            />
            {cameras.length > 1 && (
              <RecallBars
                title="Recall by camera"
                empty={t('No scored label in any photo.', '어느 사진에도 채점 대상 라벨이 없습니다.')}
                rows={cameras.map((c) => ({
                  key: c.camera,
                  label: cameraShortName(c.camera),
                  title: t(
                    `${c.camera} · ${c.photos} photo${c.photos === 1 ? '' : 's'} · ${c.summary.falseAlarm} ${outcomeCountLabel('false-alarm', c.summary.falseAlarm)}`,
                    `${c.camera} · 사진 ${c.photos}장 · 헛짚음 ${c.summary.falseAlarm}`,
                  ),
                  found: c.summary.found,
                  total: c.summary.found + c.summary.missed,
                }))}
                footer={<ObjectLine objects={evaluation.objects} />}
              />
            )}
            <RecallBars
              title="Recall by class"
              empty={t('No scored label in the camera image.', '이 사진에는 채점 대상 라벨이 없습니다.')}
              rows={evaluation.summary.byClass.map((c) => ({
                key: c.class,
                label: classLabel(c.class),
                title: c.class,
                found: c.found,
                total: c.total,
                color: getClassColor(c.class),
              }))}
            />
            <Notes
              rules={rules}
              fileMinScore={fileMinScore}
              frameEvaluation={frameEvaluation}
              frameBoxCount={frameBoxCount}
              framesWithoutPredictions={evaluation.framesWithoutPredictions}
              photosWithoutPredictions={evaluation.photosWithoutPredictions}
              ignored={evaluation.ignored}
              multiCamera={cameras.length > 1}
              photoNote={photoNote}
            />
          </div>
        </>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
          {status === 'loading' ? (
            <p className="text-sm text-zinc-500">{t('Loading predictions…', '모델 예측을 불러오는 중…')}</p>
          ) : (
            <>
              <p className="text-sm text-amber-300">{t('Predictions unavailable', '모델 예측을 쓸 수 없습니다')}</p>
              {error && <p className="text-xs text-zinc-600 font-mono break-all">{error}</p>}
              <p className="text-xs text-zinc-500">
                {t(
                  <>
                    Nothing can be scored without the model&apos;s predictions. Review mode is not
                    affected.
                  </>,
                  <>
                    모델 예측이 없으면 채점할 수 없습니다. Review 모드는 그대로 쓸 수 있습니다.
                  </>,
                )}
              </p>
            </>
          )}
        </div>
      )}
    </aside>
  );
}

/**
 * (F7.5) What the numbers were measured with, in one line that is always on
 * screen with them: model, training, input size, score, IoU. Without it a
 * recall of 56 % reads as "the model's recall"; it is the recall of the
 * smallest YOLOv8, not trained on this data, at these two thresholds.
 *
 * Every phrase comes from the predictions file or the rules in effect —
 * "no fine-tuning" only when the weights file is a known release
 * (`describeWeights`); otherwise the file name is shown and nothing is claimed.
 * The line wraps rather than being cut.
 */
function ConditionsLine({
  model,
  rules,
  fileMinScore,
}: {
  model?: PredictionModelInfo;
  rules: EvaluationRules;
  fileMinScore: number | null;
}) {
  const t = useTr();
  const origin = describeWeights(model?.weights);
  const parts = describeModelConditions(model);
  const title = [
    origin
      ? t(
          `Weights ${model?.weights} as released (trained on ${origin.trainedOn}); not trained on nuScenes.`,
          `공개된 가중치 ${model?.weights}를 그대로 썼습니다(학습 데이터: ${origin.trainedOn}). nuScenes로는 학습하지 않았습니다.`,
        )
      : model?.weights
        ? t(
            `Weights file ${model.weights}; how it was trained is not recorded.`,
            `가중치 파일: ${model.weights}. 어떤 데이터로 학습했는지는 기록에 없습니다.`,
          )
        : null,
    model?.imageSize
      ? t(
          `Photos were resized so their longer side is ${model.imageSize} px before the model saw them.`,
          `사진의 긴 변을 ${model.imageSize} px로 맞춰 모델에 넣었습니다.`,
        )
      : null,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <p
      aria-label="Conditions"
      title={title || undefined}
      className="shrink-0 px-3 py-1 border-b border-zinc-800 text-[11px] leading-snug text-zinc-400 tabular-nums"
    >
      {parts.map((part) => (
        <span key={part}>
          <span className={part === 'no fine-tuning' || part.startsWith('input ') ? 'text-zinc-200' : undefined}>
            {part}
          </span>
          {' · '}
        </span>
      ))}
      <span className="whitespace-nowrap">
        score ≥ {(fileMinScore ?? rules.minScore).toFixed(2)}
        {fileMinScore !== null && t(' (file minimum)', ' (파일의 최솟값)')}
      </span>
      {' · '}
      <span className={`whitespace-nowrap ${rules.iouThreshold === IOU_THRESHOLD ? '' : 'text-amber-300'}`}>
        IoU ≥ {rules.iouThreshold}
      </span>
    </p>
  );
}

// What the breakdowns below cover. One scene is ~20 s of one drive: more photos
// of the same moments are not more evidence about the model, so the note names
// the scope ("one scene") rather than suggesting a large sample.
const sampleNote = (evaluation: DatasetEvaluation, lang: Lang, scope?: string): string => {
  const size =
    evaluation.evaluatedPhotos > evaluation.evaluatedFrames
      ? tr(
          lang,
          `${evaluation.evaluatedPhotos} photos of ${evaluation.evaluatedFrames} frames`,
          `프레임 ${evaluation.evaluatedFrames}개의 사진 ${evaluation.evaluatedPhotos}장`,
        )
      : tr(
          lang,
          `${evaluation.evaluatedFrames} frame${evaluation.evaluatedFrames === 1 ? '' : 's'}`,
          `프레임 ${evaluation.evaluatedFrames}개`,
        );
  const one = tr(lang, 'one scene', '장면 하나');
  return scope ? `${scope} · ${size} · ${one}` : `${size} · ${one}`;
};

/** Precision and Recall over every evaluated frame, each with the counts behind it. */
function Scores({
  evaluation,
  scope,
  classFilterOn,
}: {
  evaluation: DatasetEvaluation;
  scope?: string;
  classFilterOn: boolean;
}) {
  const lang = useLang();
  const t = useTr();
  const scoreScope = describeScoreScope(classFilterOn, lang);
  const { summary } = evaluation;
  const reported = summary.found + summary.falseAlarm;
  const scored = summary.found + summary.missed;
  // (F6) With several cameras a label is counted once per photo it is in.
  const perPhoto = evaluation.byCamera.length > 1;
  return (
    <section className="px-3 pt-2 pb-1.5">
      {scope && (
        <p className="mb-0.5 text-[11px] text-zinc-500">
          This scene <span className="text-zinc-300 tabular-nums">{scope}</span>
          {/* The class chips narrow the list and the photo, never these two
              numbers; said always, and in amber while a class filter is on
              (usage finding #7). */}
          <span data-part="score-scope" className={scoreScope.warn ? 'text-amber-300' : undefined}>
            {' '}
            · {scoreScope.text}
            {scoreScope.warn && ` — ${scoreScope.warn}`}
          </span>
        </p>
      )}
      <dl className="grid grid-cols-[auto_auto_1fr] items-baseline gap-x-3 gap-y-0.5">
        <dt
          className={SECTION_TITLE_CLASS}
          title={t(
            'Precision = found ÷ (found + false alarms): of the boxes the model reported, how many matched a label',
            'Precision(정밀도): 모델 박스 중 라벨과 맞은 비율입니다. 찾음 ÷ (찾음 + 헛짚음).',
          )}
        >
          Precision
        </dt>
        <dd className="text-base font-semibold text-zinc-100 tabular-nums text-right">
          {formatPercent(summary.precision)}
        </dd>
        <dd className="text-[11px] text-zinc-500 tabular-nums truncate">
          {reported > 0
            ? t(
                `${summary.found} of ${reported} model boxes matched a label`,
                `모델 박스 ${reported}개 중 ${summary.found}개가 라벨과 맞음`,
              )
            : t('the model reported no box at this score', '이 점수에서는 모델 박스가 없음')}
        </dd>
        <dt
          className={SECTION_TITLE_CLASS}
          title={
            perPhoto
              ? t(
                  'Recall = found ÷ (found + missed), counted per photo: an object that two cameras see is two labels',
                  'Recall(재현율): 라벨 중 모델이 찾은 비율입니다. 찾음 ÷ (찾음 + 놓침). 사진마다 세므로, 카메라 두 대에 보이는 물체는 라벨 2개입니다.',
                )
              : t(
                  'Recall = found ÷ (found + missed): of the labelled objects, how many the model found',
                  'Recall(재현율): 라벨이 있는 물체 중 모델이 찾은 비율입니다. 찾음 ÷ (찾음 + 놓침).',
                )
          }
        >
          Recall
        </dt>
        <dd className="text-base font-semibold text-zinc-100 tabular-nums text-right">
          {formatPercent(summary.recall)}
        </dd>
        <dd className="text-[11px] text-zinc-500 tabular-nums truncate">
          {scored > 0
            ? perPhoto
              ? t(
                  `${summary.found} of ${scored} labels in ${evaluation.evaluatedPhotos} photos were found`,
                  `사진 ${evaluation.evaluatedPhotos}장의 라벨 ${scored}개 중 ${summary.found}개를 찾음`,
                )
              : t(
                  `${summary.found} of ${scored} labelled objects were found`,
                  `라벨이 있는 물체 ${scored}개 중 ${summary.found}개를 찾음`,
                )
            : t('no scored label in the camera image', '이 사진에는 채점 대상 라벨이 없음')}
        </dd>
      </dl>
    </section>
  );
}

/** The four outcome counts of the current frame. */
function FrameCounts({
  frameEvaluation,
  frameIndex,
}: {
  frameEvaluation: FrameCamerasEvaluation | null;
  frameIndex: number;
}) {
  const t = useTr();
  const photos = frameEvaluation?.byCamera.size ?? 0;
  return (
    <section className="flex items-center flex-wrap gap-x-3 gap-y-1 px-3 pb-2 text-[11px] text-zinc-400 tabular-nums">
      <span
        className="text-zinc-500"
        title={photos > 1
            ? t(
                `Added over this frame's ${photos} photos (the list shows one photo)`,
                `이 프레임의 사진 ${photos}장을 더한 개수입니다. 왼쪽 목록은 사진 한 장의 결과입니다.`,
              )
            : undefined}
      >
        Frame {frameIndex}
      </span>
      {frameEvaluation ? (
        EVAL_KINDS.map((kind) => (
          <span key={kind} className="inline-flex items-center gap-1">
            <OutcomeIcon kind={kind} size={13} />
            <span className="text-zinc-200">{countOf(frameEvaluation.counts, kind)}</span>
            {/* "not scored" keeps its icon and number only (the words are in the
                icon's tooltip and for screen readers): with all four spelled
                out the row wraps, and in the 275px-tall panel at 1536×700 that
                pushes the distance bars out of view. */}
            <span className={kind === 'not-scored' ? 'sr-only' : undefined}>
              {outcomeCountLabel(kind, countOf(frameEvaluation.counts, kind))}
            </span>
          </span>
        ))
      ) : (
        // Not "0 found": the model was never run on this frame.
        <span className="text-amber-300/90">{t('no predictions for this frame — not evaluated', '이 프레임은 모델 예측이 없어 채점하지 않았습니다')}</span>
      )}
    </section>
  );
}

type BarRow = {
  key: string;
  label: string;
  /** Tooltip of the label; defaults to the label itself. */
  title?: string;
  found: number;
  total: number;
  color?: string;
};

/** Recall as rows of "label · bar · percentage · found/total". Hand-made bars (no chart library). */
function RecallBars({
  title,
  note,
  rows,
  empty,
  footer,
}: {
  title: string;
  note?: string;
  rows: BarRow[];
  empty: string;
  /** A line under the bars. */
  footer?: ReactNode;
}) {
  return (
    <section className="px-3 py-2 border-t border-zinc-800">
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <h3 className={SECTION_TITLE_CLASS}>{title}</h3>
        {note && <span className="text-[11px] text-zinc-600">{note}</span>}
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-zinc-500">{empty}</p>
      ) : (
        <ul className="space-y-0.5">
          {rows.map((row) => {
            const value = ratio(row.found, row.total);
            return (
              <li key={row.key} className="flex items-center gap-2 text-xs tabular-nums">
                <span title={row.title ?? row.label} className="w-20 shrink-0 truncate text-zinc-300">
                  {row.label}
                </span>
                <span className="flex-1 h-1.5 rounded bg-zinc-800 overflow-hidden">
                  <span
                    className="block h-full rounded bg-sky-400"
                    style={{
                      width: `${(value ?? 0) * 100}%`,
                      ...(row.color ? { backgroundColor: row.color } : {}),
                    }}
                  />
                </span>
                <span className="w-9 shrink-0 text-right text-zinc-100">{formatPercent(value)}</span>
                {/* The counts stay next to every percentage: 0% of 40 and 0% of 2
                    are not the same finding. */}
                <span className="w-12 shrink-0 text-right text-[11px] text-zinc-500">
                  {row.found}/{row.total}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {footer}
    </section>
  );
}

/**
 * (F6) The per-OBJECT view — what the 3D boxes are coloured by: how many
 * objects at least one camera found. Kept apart from precision / recall, which
 * are per photo.
 */
function ObjectLine({ objects }: { objects: DatasetEvaluation['objects'] }) {
  const scored = objects.found + objects.missed;
  const t = useTr();
  if (scored === 0) return null;
  return (
    <p
      className="mt-1.5 text-[11px] text-zinc-500 tabular-nums"
      title={t(
        "Per object, not per photo: an object counts as found when at least one camera's photo found it. This is what the colours in the 3D view show.",
        '사진이 아니라 물체를 기준으로 셉니다. 카메라 한 대라도 찾았으면 찾은 것입니다. 3D 화면의 색이 이 기준입니다.',
      )}
    >
      {t(
        <>
          By object: <span className="text-zinc-300">{objects.found} of {scored}</span> found by at
          least one camera ({formatPercent(ratio(objects.found, scored))}) — the 3D view&apos;s colours.
        </>,
        <>
          물체 기준: <span className="text-zinc-300">{scored}개 중 {objects.found}개</span>를 카메라 한 대 이상이 찾았습니다(
          {formatPercent(ratio(objects.found, scored))}). 3D 화면의 색이 이 기준입니다.
        </>,
      )}
    </p>
  );
}

/** What the numbers do and do not mean. Always rendered with them. */
function Notes({
  rules,
  fileMinScore,
  frameEvaluation,
  frameBoxCount,
  framesWithoutPredictions,
  photosWithoutPredictions,
  ignored,
  multiCamera,
  photoNote,
}: {
  photoNote?: string;
  rules: EvaluationRules;
  /** Set when the slider is below what the predictions file contains. */
  fileMinScore: number | null;
  frameEvaluation: FrameCamerasEvaluation | null;
  frameBoxCount: number;
  framesWithoutPredictions: number;
  /** Photos of evaluated frames that the model was not run on. */
  photosWithoutPredictions: number;
  /** Model boxes left out as being in a bicycle rack. */
  ignored: number;
  multiCamera: boolean;
}) {
  const t = useTr();
  return (
    <section className="px-3 py-2.5 border-t border-zinc-800 space-y-1.5 text-[11px] leading-relaxed text-zinc-500">
      <p>
        {t(
          <>
            <span className="text-zinc-400">Label boxes are approximate:</span> each is a nuScenes 3D
            box projected into the photo, not a hand-drawn 2D box, and is looser than the object.
          </>,
          <>
            <span className="text-zinc-400">라벨 박스는 대략적인 위치입니다.</span> nuScenes의 3D 박스를 사진에 투영한
            것이라 실제 물체보다 넉넉합니다. 사람이 사진 위에 직접 그린 박스가 아닙니다.
          </>,
        )}
      </p>
      <p>
        {t(
          <>
            Found = a model box of the same class, scoring ≥{' '}
            {(fileMinScore ?? rules.minScore).toFixed(2)}, overlapping the label with IoU ≥{' '}
            {rules.iouThreshold}. Labels less than 40% visible are not scored — as rated by nuScenes for
            the object as a whole, over all six cameras, not for one photo.
          </>,
          <>
            찾음의 기준: 클래스가 같고, 점수가 {(fileMinScore ?? rules.minScore).toFixed(2)} 이상이고, 라벨과의 IoU가{' '}
            {rules.iouThreshold} 이상인 모델 박스가 있어야 합니다. 40%보다 적게 보이는 라벨은 채점하지 않습니다. 이 비율은
            nuScenes가 카메라 6대를 합쳐 매긴 값이고, 사진 한 장의 값이 아닙니다.
          </>,
        )}
      </p>
      {rules.iouThreshold === BENCHMARK_IOU && (
        <p className="text-amber-300/80">
          {t(
            <>
              IoU {BENCHMARK_IOU} is the usual benchmark value. Here the labels are projected 3D boxes, looser
              than the object, so some correct detections fall short of it and count as a miss plus a false
              alarm. This tool&apos;s default is {IOU_THRESHOLD}.
            </>,
            <>
              IoU {BENCHMARK_IOU}는 흔히 쓰는 벤치마크 값입니다. 여기서는 라벨 박스가 물체보다 넉넉해서, 제대로 찾은 박스도
              이 기준에 못 미칠 수 있습니다. 그러면 놓침 1개와 헛짚음 1개로 세어집니다. 이 도구의 기본값은{' '}
              {IOU_THRESHOLD}입니다.
            </>,
          )}
        </p>
      )}
      {photoNote && (
        <p>
          {t(
            <>
              <span className="text-zinc-400">The model was run on {photoNote}.</span> Box coordinates
              are in the original photo&apos;s pixels either way.
            </>,
            <>
              <span className="text-zinc-400">모델에 넣은 것: {photoNote}.</span> 박스 좌표는 언제나 원본 사진의 픽셀 기준입니다.
            </>,
          )}
        </p>
      )}
      {multiCamera && (
        <p>
          {t(
            <>
              <span className="text-zinc-400">Each photo is scored on its own.</span> An object two
              cameras see is two labels, and is often cut off by the image edge in one of them — a miss
              there does not mean no camera found it (see &quot;By object&quot; and the 3D view).
            </>,
            <>
              <span className="text-zinc-400">사진마다 따로 채점합니다.</span> 카메라 두 대에 보이는 물체는 라벨
              2개입니다. 한쪽 사진에서는 가장자리에 잘린 경우가 많습니다. 한 사진에서 놓쳤어도 다른 카메라는 찾았을 수
              있으니, &quot;물체 기준&quot; 줄과 3D 화면을 함께 보세요.
            </>,
          )}
        </p>
      )}
      {ignored > 0 && (
        <p>
          {t(
            <>
              {ignored} bicycle / motorcycle model box{ignored === 1 ? '' : 'es'} inside a bicycle rack{' '}
              {ignored === 1 ? 'is' : 'are'} not counted: nuScenes labels a rack as one box, not the bikes
              in it.
            </>,
            <>
              자전거 거치대 안의 bicycle / motorcycle 모델 박스 {ignored}개는 세지 않습니다. nuScenes가 거치대 전체를 박스
              하나로 표시하고, 안의 자전거에는 라벨을 붙이지 않기 때문입니다.
            </>,
          )}
        </p>
      )}
      {fileMinScore !== null && (
        <p className="text-amber-300/80">
          {t(
            <>
              The predictions file only holds boxes scoring ≥ {fileMinScore.toFixed(2)}. A lower Min
              score changes nothing.
            </>,
            <>
              모델 예측 파일에는 점수가 {fileMinScore.toFixed(2)} 이상인 박스만 있습니다. Min score를 더 낮춰도 결과는
              같습니다.
            </>,
          )}
        </p>
      )}
      {frameEvaluation && frameEvaluation.notEvaluated > 0 && (
        <p>
          {t(
            <>
              {frameEvaluation.notEvaluated} of this frame&apos;s {frameBoxCount} boxes are{' '}
              {multiCamera ? 'seen by no camera' : 'outside the camera image'} or of a class the model
              cannot name — not evaluated.
            </>,
            <>
              이 프레임의 박스 {frameBoxCount}개 중 {frameEvaluation.notEvaluated}개는 채점하지 않았습니다.{' '}
              {multiCamera ? '어느 카메라에도 보이지 않거나' : '카메라 사진 밖에 있거나'}, 모델이 모르는 클래스입니다.
            </>,
          )}
        </p>
      )}
      {photosWithoutPredictions > 0 && (
        <p className="text-amber-300/80">
          {t(
            <>
              {photosWithoutPredictions} photo{photosWithoutPredictions === 1 ? ' has' : 's have'} no
              predictions in the file and {photosWithoutPredictions === 1 ? 'is' : 'are'} left out of the
              totals.
            </>,
            <>
              사진 {photosWithoutPredictions}장은 모델 예측이 없어 합계에서 뺐습니다.
            </>,
          )}
        </p>
      )}
      {framesWithoutPredictions > 0 && (
        <p className="text-amber-300/80">
          {t(
            <>
              {framesWithoutPredictions} frame{framesWithoutPredictions === 1 ? ' has' : 's have'} no
              predictions in the file and {framesWithoutPredictions === 1 ? 'is' : 'are'} left out of
              the totals.
            </>,
            <>
              프레임 {framesWithoutPredictions}개는 모델 예측이 없어 합계에서 뺐습니다.
            </>,
          )}
        </p>
      )}
    </section>
  );
}
