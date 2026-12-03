'use client';

import { useLang, useTr } from '@/components/language';
import { Fragment, type ReactNode } from 'react';
import { describeRow, type CountSummary, type ErrorName, type Scores } from '@/lib/detection3d';
import { OUTCOME_COLOR, OUTCOME_LABEL, formatPercent } from '@/lib/evaluation';
import {
  NUSCENES_COMBINED_SCORE,
  NUSCENES_ERROR_NAMES,
  RESULT_KEPT,
  SPLIT_TEXT,
  SYNTHETIC_RESULT,
  describeBoxLimit,
  describeInputs,
  describeLeftOut,
  describePartialRead,
  describeScoreOutliers,
  describeScoreRange,
  describeSplits,
  formatFileSize,
  formatReadTime,
} from '@/lib/nuscenes/results';
import { getClassColor } from '@/lib/ui/class-colors';
import { classLabel } from '@/lib/ui/class-label';
import { OutcomeIcon } from '@/components/evaluation';
import { PANEL_CLASS, PanelHeader, SECTION_TITLE_CLASS } from '@/components/workspace';
import type { DetectionScoring } from './useDetectionScoring';
import type { LoadedResults } from './useDetectionResults';

type Props = {
  loaded: LoadedResults;
  scoring: DetectionScoring;
  /** 1-based position of the frame on screen. */
  frameIndex: number;
  currentScene?: string | null;
  onOpenScene?: (scene: string) => void;
  /** A class filter is on: the scores say they are not narrowed by it. */
  classFilterOn?: boolean;
};

const number = (n: number) => n.toLocaleString('en-US');
/** A score between 0 and 1 the way the benchmark prints it: three decimals. */
const score3 = (value: number | null) => (value === null || Number.isNaN(value) ? '—' : value.toFixed(3));

/**
 * (F10 step B) The details panel while uploaded 3D results are on screen: the
 * selected result and why it is what it is, then the numbers — this scene,
 * this frame, per class, per scene — and what the file holds.
 *
 * Pure presentation: every number arrives computed (`useDetectionScoring` →
 * `lib/detection3d`). Next to the numbers there is always WHAT was compared
 * with what, by which rule (Immutable Rule #6): the file's name, the minimum
 * score, the match distance, how many frames. They are counts and means of one
 * file against this app's labels — the panel never calls them a model's quality.
 */
export function DetectionResultsPanel({ loaded, scoring, frameIndex, currentScene, onOpenScene, classFilterOn = false }: Props) {
  const lang = useLang();
  const t = useTr();
  const { summary } = loaded;
  const { rules, threshold, minScore, selectedRow } = scoring;
  const inputs = describeInputs(summary.inputs, lang);
  const leftOut = describeLeftOut(summary, lang);
  // (step C) Which split the covered scenes belong to — the scene's split comes
  // from the data (`scenes.json`), never from a list in the code.
  const splitNote = describeSplits(
    summary,
    (name) => scoring.scenes.find((scene) => scene.scene === name)?.split ?? null,
    lang,
  );

  let headline: ReactNode;
  let detail: string;
  if (selectedRow) {
    headline = (
      <>
        <OutcomeIcon kind={selectedRow.kind} />
        <span className="font-semibold" style={{ color: OUTCOME_COLOR[selectedRow.kind] }}>
          {OUTCOME_LABEL[selectedRow.kind]}
        </span>
        <span className="text-zinc-200">
          {selectedRow.labelId === null ? t('model box: ', '모델 박스: ') : ''}
          {classLabel(selectedRow.class)} · {Math.round(selectedRow.distance)} m
          {selectedRow.score !== null ? ` · ${t('score', '점수')} ${selectedRow.score.toFixed(2)}` : ''}
        </span>
      </>
    );
    detail = describeRow(selectedRow, rules, threshold, minScore, lang);
  } else {
    headline = <span className="text-zinc-500">{t('No result selected', '고른 결과가 없습니다')}</span>;
    detail = t(
      'Select a row, or a box in the 3D view, to see why it was scored that way.',
      '목록의 줄이나 3D 화면의 박스를 고르면 왜 그렇게 채점됐는지 나옵니다.',
    );
  }

  return (
    <aside className={`flex flex-col h-full ${PANEL_CLASS}`}>
      <PanelHeader title="Evaluation">
        <span className="text-[11px] text-zinc-500 tabular-nums truncate">
          {scoring.scene
            ? t(`${scoring.scene.counts.frames} frames · 3D boxes`, `프레임 ${scoring.scene.counts.frames}개 · 3D 박스`)
            : t('this scene is not in the file', '이 장면은 파일에 없습니다')}
        </span>
      </PanelHeader>

      <div className="shrink-0 px-3 py-1.5 border-b border-zinc-800 bg-zinc-950/40">
        <div
          data-part="selected-result-3d"
          className="flex items-center gap-1.5 h-4 text-xs leading-4 tabular-nums whitespace-nowrap overflow-hidden"
        >
          {headline}
        </div>
        <p data-part="selected-detail-3d" className="mt-0.5 h-12 overflow-hidden text-[11px] leading-4 text-zinc-400 tabular-nums" title={detail}>
          {detail}
        </p>
      </div>

      <p
        aria-label="Conditions"
        title={t(
          "What every number below was computed from: this file, compared with this app's labels by the nuScenes detection benchmark's rules. The counts use the minimum score and the match distance; AP, mAP, the errors and NDS use every score in the file and all four distances.",
          '아래 숫자는 모두 이 파일을 이 앱의 라벨과 비교해 nuScenes 벤치마크 규칙으로 채점한 값입니다. 찾음, 놓침, 헛짚음의 개수는 Min score와 Match within을 따릅니다. AP, mAP, 오차, NDS는 두 설정과 상관없이 모든 점수와 네 거리를 씁니다.',
        )}
        className="shrink-0 px-3 py-1.5 border-b border-zinc-800 text-[11px] leading-4 text-zinc-400 tabular-nums"
      >
        <span className="break-all font-mono text-zinc-300">{loaded.fileName}</span>
        {summary.synthetic && (
          <span
            title={t(SYNTHETIC_RESULT.title, SYNTHETIC_RESULT.titleKo)}
            className="ml-1.5 rounded-[3px] px-1 text-[9px] font-semibold uppercase leading-[14px] tracking-wider text-amber-300 ring-1 ring-inset ring-amber-400/40"
          >
            {SYNTHETIC_RESULT.tag}
          </span>
        )}{' '}
        · <span className="text-zinc-200">3D boxes</span> ·{' '}
        <span className="whitespace-nowrap">score ≥ {minScore.toFixed(2)}</span> ·{' '}
        <span className="whitespace-nowrap">centre &lt; {threshold} m</span>
      </p>

      <div className="flex-1 min-h-0 overflow-y-auto">
        {summary.synthetic && (
          <p data-part="synthetic-note" className="px-3 pt-2 text-[11px] leading-4 text-amber-300">
            {t(
              <>
                This file is synthetic — made from the labels, not a model’s output. Its numbers say nothing about any detector.
              </>,
              <>
                합성 파일입니다. 라벨로 만든 것이지 모델의 결과가 아닙니다. 이 숫자로 모델의 성능을 알 수 없습니다.
              </>,
            )}
          </p>
        )}
        {scoring.scene ? (
          <SceneScores name={currentScene ?? 'this scene'} counts={scoring.scene.counts} scores={scoring.scene.scores} classFilterOn={classFilterOn} threshold={threshold} />
        ) : (
          <p className="px-3 py-2 text-xs text-zinc-500">
            {t(
              <>
                The file has no entry for any frame of this scene: nothing was compared here.
              </>,
              <>
                파일에 이 장면의 프레임이 없어 비교하지 않았습니다.
              </>,
            )}
          </p>
        )}
        <FrameLine scoring={scoring} frameIndex={frameIndex} />
        {scoring.scene && <ClassTable scores={scoring.scene.scores} threshold={rules.errorThreshold} />}

        <section className="px-3 py-2 border-t border-zinc-800">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <h3 className={SECTION_TITLE_CLASS}>Scenes in this file</h3>
            <span className="text-[11px] text-zinc-600 tabular-nums">{t('recall · labels found', 'Recall · 찾은 라벨')}</span>
          </div>
          {scoring.splits.length === 0 ? (
            <Totals part="file-scores" counts={scoring.file.counts} scores={scoring.file.scores} />
          ) : (
            // (step C) The file covers scenes of the training split: one total
            // over everything would mix scenes a model may have been trained on
            // with scenes it was not. Each split gets its own line instead.
            <div data-part="split-scores" className="space-y-1.5">
              {scoring.splits.map((entry) => (
                <Totals
                  key={entry.split}
                  part={`split-scores-${entry.split}`}
                  split={{ split: entry.split, scenes: entry.scenes }}
                  counts={entry.counts}
                  scores={entry.scores}
                />
              ))}
            </div>
          )}
          {splitNote && (
            <p
              data-part="split-note"
              data-tone={splitNote.tone}
              className={`mt-1 text-[11px] leading-4 ${splitNote.tone === 'warn' ? 'text-amber-300' : 'text-zinc-500'}`}
            >
              {splitNote.text}
            </p>
          )}
          <ul className="mt-1.5 space-y-0.5" aria-label="Scenes in this file">
            {scoring.scenes.map((scene) => {
              const current = scene.scene === currentScene;
              const counts = scene.counts;
              return (
                <li key={scene.scene}>
                  <button
                    type="button"
                    disabled={!onOpenScene || current}
                    onClick={() => onOpenScene?.(scene.scene)}
                    title={
                      counts
                        ? t(
                            `Open ${scene.scene}: ${number(counts.found)} of ${number(counts.labels)} scored labels found in ${counts.frames} frames, ${number(counts.falseAlarm)} false alarms`,
                            `${scene.scene} 열기 · 라벨 ${number(counts.labels)}개 중 ${number(counts.found)}개 찾음 · 헛짚음 ${number(counts.falseAlarm)}개 (프레임 ${counts.frames}개)`,
                          )
                        : t(
                            `Open ${scene.scene}: the file has no entry for any of its frames`,
                            `${scene.scene} 열기: 파일에 이 장면의 프레임이 없습니다`,
                          )
                    }
                    className={`w-full flex items-center gap-2 rounded px-1 text-left text-[11px] leading-5 tabular-nums enabled:hover:bg-zinc-800/60 ${current ? 'bg-zinc-800/40' : ''}`}
                  >
                    <span className={`w-[5.2rem] shrink-0 ${counts ? 'text-zinc-200' : 'text-zinc-600'}`}>{scene.scene}</span>
                    <span className="w-9 shrink-0">{scene.split && <SplitTag split={scene.split} dim={!counts} />}</span>
                    {counts ? (
                      <>
                        <span className="flex-1 h-1.5 rounded bg-zinc-800 overflow-hidden">
                          <span className="block h-full rounded bg-sky-400" style={{ width: `${(counts.recall ?? 0) * 100}%` }} />
                        </span>
                        <span className="w-9 shrink-0 text-right text-zinc-100">{formatPercent(counts.recall)}</span>
                        <span className="w-[4.6rem] shrink-0 text-right text-zinc-500">
                          {number(counts.found)}/{number(counts.labels)}
                        </span>
                      </>
                    ) : (
                      <span className="flex-1 text-right text-zinc-600">{t('not in the file', '파일에 없음')}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="px-3 py-2 border-t border-zinc-800">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <h3 className={SECTION_TITLE_CLASS}>File</h3>
            <span className="text-[11px] text-zinc-600 tabular-nums whitespace-nowrap">
              {formatFileSize(loaded.fileSize)} ·{' '}
              {t(`read in ${formatReadTime(loaded.readMs)}`, `읽는 데 ${formatReadTime(loaded.readMs)}`)}
            </span>
          </div>
          <dl className="grid grid-cols-[auto_auto_1fr] gap-x-3 gap-y-0.5 text-[11px] leading-4 tabular-nums">
            <Row term="Frames in the file" value={number(summary.framesInFile)} />
            <Row term="Used" value={number(summary.framesUsed)} note={t('frames of this app', '이 앱에 있는 프레임')} tone="strong" />
            <Row term="Skipped" value={number(summary.framesSkipped)} note={t('frames of scenes this app does not hold', '이 앱에 없는 장면의 프레임')} />
            <Row term="Not covered" value={number(summary.framesNotCovered)} note={t('frames of this app the file has no entry for', '이 앱에는 있지만 파일에 없는 프레임')} />
            {summary.framesUnreadable > 0 && (
              <Row term="Unreadable" value={number(summary.framesUnreadable)} note={t('frames of this app whose entry is not a list of boxes', '박스 목록을 읽을 수 없는 프레임')} tone="warn" />
            )}
            <Row
              term="Boxes read"
              value={number(summary.boxesRead)}
              note={t(
                `score ${describeScoreRange(summary)} · ${summary.classes.length} class${summary.classes.length === 1 ? '' : 'es'}`,
                `점수 ${describeScoreRange(summary)} · 클래스 ${summary.classes.length}개`,
              )}
              tone="strong"
            />
            {leftOut && <Row term="Left out" value={number(summary.boxesLeftOut)} note={leftOut} tone="warn" />}
          </dl>
          {/* (step C) What is odd about the file stays next to its numbers for
              as long as they are on screen — the dialog said it once. */}
          {[
            ['partial-note', describePartialRead(summary, lang)] as const,
            ['box-limit-note', describeBoxLimit(summary, lang)] as const,
            ['score-range-note', describeScoreOutliers(summary, lang)] as const,
          ].map(
            ([part, text]) =>
              text && (
                <p key={part} data-part={part} className="mt-1.5 text-[11px] leading-4 text-amber-300">
                  {text}
                </p>
              ),
          )}
          <p className="mt-1.5 text-[11px] leading-4 text-zinc-500">
            {t(
              <>
                {inputs ? `The file says: ${inputs}. ` : 'The file does not say what the model used. '}
                It names no model. {RESULT_KEPT.charAt(0).toUpperCase() + RESULT_KEPT.slice(1)}; nothing was sent to a
                server.
              </>,
              <>
                {inputs ? `모델이 쓴 입력(파일에 적힌 것): ${inputs}. ` : '모델이 쓴 입력은 파일에 적혀 있지 않습니다. '}
                모델 이름은 파일에 없습니다. 이 결과는 새로 고치면 사라지고, 서버로 보내지 않았습니다.
              </>,
            )}
          </p>
        </section>
      </div>
    </aside>
  );
}

/** `val` / `train` next to a scene — the dataset split the scene belongs to. Amber for the training split. */
function SplitTag({ split, dim = false }: { split: 'train' | 'val'; dim?: boolean }) {
  const t = useTr();
  const text = SPLIT_TEXT[split];
  return (
    <span
      data-split={split}
      title={t(text.title, text.titleKo)}
      className={`mr-1.5 inline-block rounded-[3px] px-1 text-[9px] font-semibold leading-[14px] ring-1 ring-inset ${
        dim
          ? 'text-zinc-600 ring-zinc-800'
          : split === 'train'
            ? 'text-amber-300 ring-amber-400/40'
            : 'text-zinc-400 ring-zinc-600'
      }`}
    >
      {text.tag}
    </span>
  );
}

/**
 * Totals of a set of frames: precision · recall · mAP · the combined score ·
 * frames. With `split` the set is the covered scenes of one dataset split, and
 * a first line says which and how many.
 *
 * A name and its number never part: each pair is one unbreakable piece, so in
 * a narrow panel the line breaks BETWEEN pairs (the first build broke "mAP" /
 * "0.591" across two lines at 1024 px — seen in the capture, Edge_F#10 Case 16).
 */
function Totals({
  part,
  split,
  counts,
  scores,
}: {
  part: string;
  split?: { split: 'train' | 'val'; scenes: number };
  counts: CountSummary;
  scores: Scores;
}) {
  const t = useTr();
  const frames = t(`${number(counts.frames)} frames`, `프레임 ${number(counts.frames)}개`);
  const pairs: [string, string][] = [
    ['Precision', formatPercent(counts.precision)],
    ['Recall', formatPercent(counts.recall)],
    ['mAP', score3(scores.meanAp)],
    [NUSCENES_COMBINED_SCORE, score3(scores.combined)],
  ];
  return (
    <p className="text-xs leading-[18px] tabular-nums text-zinc-300" data-part={part}>
      {split && (
        <span className="block">
          <SplitTag split={split.split} />
          <span className="text-[11px] text-zinc-500">
            {t(`${split.scenes} scene${split.scenes === 1 ? '' : 's'}`, `장면 ${split.scenes}개`)}
            <span className="mx-1.5 text-zinc-700">·</span>
            {frames}
          </span>
        </span>
      )}
      {pairs.map(([name, value], index) => (
        <Fragment key={name}>
          <span data-pair={name} className="whitespace-nowrap">
            {name} <span className="font-semibold text-zinc-100">{value}</span>
            {index < pairs.length - 1 && <span className="ml-1.5 text-zinc-700">·</span>}
          </span>
          {/* A real space BETWEEN the pieces: without it the unbreakable pieces
              form one unbreakable line, and it ran out of the panel at 1024 px. */}{' '}
        </Fragment>
      ))}
      {!split && <span className="whitespace-nowrap text-[11px] text-zinc-500">{frames}</span>}
    </p>
  );
}

/** Precision, recall, mAP and the combined score of the scene on screen. */
function SceneScores({
  name,
  counts,
  scores,
  classFilterOn,
  threshold,
}: {
  name: string;
  counts: CountSummary;
  scores: Scores;
  classFilterOn: boolean;
  threshold: number;
}) {
  const t = useTr();
  const unlabelled = scores.classes.filter((c) => c.labels === 0).map((c) => c.class);
  return (
    <section className="px-3 pt-2 pb-1.5" data-part="scene-scores">
      <p className="mb-0.5 text-[11px] text-zinc-500">
        This scene <span className="text-zinc-300 tabular-nums">{name}</span>
        <span data-part="score-scope" className={classFilterOn ? 'text-amber-300' : undefined}>
          {' '}
          · {t('all classes', '모든 클래스')}
          {classFilterOn ? t(' — not filtered', ' — 클래스 필터와 무관') : ''}
        </span>
      </p>
      <dl className="grid grid-cols-[auto_auto_1fr] items-baseline gap-x-3 gap-y-0.5">
        <dt className={SECTION_TITLE_CLASS} title={t(
            'Precision = found ÷ (found + false alarms): of the model boxes at or above the minimum score, how many matched a label',
            'Precision(정밀도): 모델 박스 중 라벨과 맞은 비율입니다. 찾음 ÷ (찾음 + 헛짚음). Min score 이상인 박스만 셉니다.',
          )}>
          Precision
        </dt>
        <dd className="text-base font-semibold text-zinc-100 tabular-nums text-right">{formatPercent(counts.precision)}</dd>
        <dd className="min-w-0 text-[11px] leading-4 text-zinc-500 tabular-nums">
          {counts.boxes > 0
            ? t(
                `${number(counts.found)} of ${number(counts.boxes)} model boxes matched a label`,
                `모델 박스 ${number(counts.boxes)}개 중 ${number(counts.found)}개가 라벨과 맞음`,
              )
            : t('no model box at this score', '이 점수에서는 모델 박스가 없음')}
        </dd>
        <dt className={SECTION_TITLE_CLASS} title={t(
            'Recall = found ÷ (found + missed): of the scored labels, how many a model box matched',
            'Recall(재현율): 채점 대상 라벨 중 모델이 찾은 비율입니다. 찾음 ÷ (찾음 + 놓침).',
          )}>
          Recall
        </dt>
        <dd className="text-base font-semibold text-zinc-100 tabular-nums text-right">{formatPercent(counts.recall)}</dd>
        <dd className="min-w-0 text-[11px] leading-4 text-zinc-500 tabular-nums">
          {t(
            `${number(counts.found)} of ${number(counts.labels)} labels in ${counts.frames} frames were found`,
            `프레임 ${counts.frames}개의 라벨 ${number(counts.labels)}개 중 ${number(counts.found)}개를 찾음`,
          )}
        </dd>
        <dt
          className={SECTION_TITLE_CLASS}
          title={t(
            `mAP by the benchmark's rule: AP averaged over the four match distances, then over all ${scores.classes.length} classes. A class with no scored label here counts as 0. It uses every score in the file — the minimum score and the ${threshold} m choice do not move it.`,
            `벤치마크 방식의 mAP입니다. 네 거리의 AP를 평균하고, 다시 클래스 ${scores.classes.length}개로 평균합니다. 이 장면에 채점 대상 라벨이 없는 클래스는 0으로 들어갑니다. Min score나 Match within(지금 ${threshold} m)을 바꿔도 이 값은 그대로입니다.`,
          )}
        >
          mAP
        </dt>
        <dd className="text-base font-semibold text-zinc-100 tabular-nums text-right">{score3(scores.meanAp)}</dd>
        <dd className="min-w-0 text-[11px] leading-4 text-zinc-500 tabular-nums" title={unlabelled.length > 0 ? t(`No scored label here: ${unlabelled.join(', ')} — each counts as 0 in mAP.`, `이 장면에 채점 대상 라벨이 없는 클래스: ${unlabelled.join(', ')}. mAP에 0으로 들어갑니다.`) : undefined}>
          {scores.labelledClasses < scores.classes.length
            ? t(
                `${score3(scores.meanApLabelled)} over the ${scores.labelledClasses} classes labelled here`,
                `라벨이 있는 클래스 ${scores.labelledClasses}개만 평균하면 ${score3(scores.meanApLabelled)}`,
              )
            : t(`all ${scores.classes.length} classes are labelled here`, `클래스 ${scores.classes.length}개 모두 라벨이 있음`)}
        </dd>
        <dt
          className={SECTION_TITLE_CLASS}
          title={t(
            `${NUSCENES_COMBINED_SCORE} = (5 × mAP + the five error scores) ÷ 10, where an error score is 1 − error, not below 0. The benchmark's combined score.`,
            `${NUSCENES_COMBINED_SCORE} 는 벤치마크의 종합 점수입니다. (5 × mAP + 오차 점수 5개) ÷ 10. 오차 점수는 1 − 오차이고, 가장 낮으면 0입니다.`,
          )}
        >
          {NUSCENES_COMBINED_SCORE}
        </dt>
        <dd className="text-base font-semibold text-zinc-100 tabular-nums text-right">{score3(scores.combined)}</dd>
        <dd className="min-w-0 text-[11px] leading-4 text-zinc-500 tabular-nums" data-part="error-means">
          {scores.classes.length > 0 &&
            (Object.keys(NUSCENES_ERROR_NAMES) as ErrorName[])
              .map((name) => `${NUSCENES_ERROR_NAMES[name].short} ${score3(scores.errors[name])}`)
              .join(' · ')}
        </dd>
      </dl>
    </section>
  );
}

/** The frame on screen: its four counts. */
function FrameLine({ scoring, frameIndex }: { scoring: DetectionScoring; frameIndex: number }) {
  const t = useTr();
  const frame = scoring.frame;
  return (
    <section className="px-3 py-1.5 border-t border-zinc-800" data-part="frame-counts">
      {frame ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-zinc-400 tabular-nums">
          <span className="text-zinc-300">Frame {frameIndex}</span>
          {(
            [
              ['missed', frame.counts.missed],
              ['false-alarm', frame.counts.falseAlarm],
              ['found', frame.counts.found],
              ['not-scored', frame.labelsNotScored + frame.boxesNotScored],
            ] as const
          ).map(([kind, count]) => (
            <span key={kind} className="inline-flex items-center gap-1" title={OUTCOME_LABEL[kind]}>
              <OutcomeIcon kind={kind} size={12} />
              <span className="text-zinc-200">{count}</span>
            </span>
          ))}
        </p>
      ) : (
        <p className="text-xs text-zinc-500">Frame {frameIndex} · {t('not in the file', '파일에 없음')}</p>
      )}
    </section>
  );
}

/** AP and the errors per class, with the label count next to every number. */
function ClassTable({ scores, threshold }: { scores: Scores; threshold: number }) {
  const error = (value: number, digits = 2) => (Number.isNaN(value) ? '—' : value.toFixed(digits));
  const t = useTr();
  const unlabelled = scores.classes.filter((c) => c.labels === 0);
  return (
    <section className="px-3 py-2 border-t border-zinc-800" data-part="class-table">
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <h3 className={SECTION_TITLE_CLASS}>AP by class</h3>
        <span className="text-[11px] text-zinc-600" title={t(
            `AP: mean over the four match distances. Centre error (ATE), size error (ASE) and heading error (AOE) are measured on the pairs matched within ${threshold} m. Labels: scored labels of the class in this scene.`,
            `AP는 네 거리의 평균입니다. 중심(ATE), 크기(ASE), 방향(AOE) 오차는 ${threshold} m 안에서 짝지은 박스로 잽니다. 라벨은 이 장면의 채점 대상 개수입니다.`,
          )}>
          {t('AP · centre · size · heading · labels', 'AP · 중심 · 크기 · 방향 · 라벨')}
        </span>
      </div>
      <ul className="space-y-0.5">
        {scores.classes
          .filter((c) => c.labels > 0)
          .map((c) => (
            <li key={c.class} data-class={c.class} className="flex items-center gap-2 text-xs tabular-nums">
              <span title={c.class} className="w-[5.2rem] shrink-0 truncate text-zinc-300">
                {c.class}
              </span>
              <span className="flex-1 h-1.5 rounded bg-zinc-800 overflow-hidden">
                <span className="block h-full rounded" style={{ width: `${c.meanAp * 100}%`, backgroundColor: getClassColor(c.class) }} />
              </span>
              <span className="w-9 shrink-0 text-right text-zinc-100">{c.meanAp.toFixed(3)}</span>
              <span className="w-10 shrink-0 text-right text-[11px] text-zinc-400" title={t('Centre error (ATE), metres', '중심 오차(ATE), m')}>
                {error(c.errors.trans)} m
              </span>
              <span className="w-7 shrink-0 text-right text-[11px] text-zinc-500" title={t('Size error (ASE), 1 − IoU', '크기 오차(ASE), 1 − IoU')}>
                {error(c.errors.scale)}
              </span>
              <span className="w-7 shrink-0 text-right text-[11px] text-zinc-500" title={t('Heading error (AOE), radians', '방향 오차(AOE), 라디안')}>
                {error(c.errors.orient)}
              </span>
              <span className="w-9 shrink-0 text-right text-[11px] text-zinc-500" title={t('Scored labels of this class in this scene', '이 장면에서 채점 대상인 이 클래스의 라벨 수입니다')}>
                {number(c.labels)}
              </span>
            </li>
          ))}
      </ul>
      {unlabelled.length > 0 && (
        <p className="mt-1 text-[11px] leading-4 text-zinc-500" data-part="unlabelled-classes">
          {t(
            <>
              No scored label in this scene: {unlabelled.map((c) => c.class).join(', ')}. The benchmark counts each as AP 0, which is
              why mAP is below every bar above.
            </>,
            <>
              이 장면에 채점 대상 라벨이 없는 클래스: {unlabelled.map((c) => c.class).join(', ')}.
              벤치마크는 AP를 0으로 계산합니다. 그래서 mAP가 위의 막대보다 낮습니다.
            </>,
          )}
        </p>
      )}
    </section>
  );
}

function Row({ term, value, note, tone }: { term: string; value: string; note?: string; tone?: 'strong' | 'warn' }) {
  return (
    <>
      <dt className="text-zinc-400 whitespace-nowrap">{term}</dt>
      <dd
        className={`text-right whitespace-nowrap ${tone === 'warn' ? 'text-amber-300' : tone === 'strong' ? 'font-semibold text-zinc-100' : 'text-zinc-200'}`}
      >
        {value}
      </dd>
      <dd className={tone === 'warn' ? 'text-amber-300/80' : 'text-zinc-500'}>{note ?? ''}</dd>
    </>
  );
}
