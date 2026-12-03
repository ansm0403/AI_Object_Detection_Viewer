'use client';

import { useLang, useTr } from '@/components/language';
import { useEffect, useRef } from 'react';
import {
  REPORT_RULES_HINT,
  REPORT_RULES_HINT_KO,
  describeModelConditions,
  ratio,
  type DistanceComparison,
  type DriveScore,
  type EvaluationRules,
  type PredictionModelInfo,
  type ScenesEvaluation,
} from '@/lib/evaluation';
import { describeEstimate, describeProgress, type SampleSummary } from '@/lib/sampling';
import { PANEL_CLASS, SECTION_TITLE_CLASS } from '@/components/workspace';
import { DayNightByDistance } from './DayNightByDistance';
import { DriveTable } from './DriveTable';

const number = (n: number) => n.toLocaleString('en-US');
const pct1 = (value: number | null) => (value === null ? '—' : `${(value * 100).toFixed(1)}%`);

/** The false alarms with no label nearby, at the sample check's FIXED rules. */
export type UnlabelledFacts = {
  status: 'loading' | 'ready' | 'unavailable';
  /** Why it is loading / unavailable. */
  message?: string;
  /** How many there are, and out of how many false alarms (both at the fixed rules). */
  count: number | null;
  falseAlarms: number | null;
  /** The fixed minimum score those two numbers were computed with. */
  minScore: number;
  iouThreshold: number;
  /** The sample check's verdicts so far; `null` until the sample exists. */
  summary: SampleSummary | null;
};

type Props = {
  /** Every scene's score at the rules in effect. */
  scenes: ScenesEvaluation;
  /** Scenes in the catalog (more than `scenes` covers while some are loading). */
  scenesTotal: number;
  /** The numbers are catching up with a rule change. */
  stale?: boolean;
  model?: PredictionModelInfo;
  rules: EvaluationRules;
  drives: readonly DriveScore[];
  comparison: DistanceComparison;
  unlabelled: UnlabelledFacts;
  onCheckSample: () => void;
  onClose: () => void;
};

/**
 * (F7.5) The evaluation report: everything a reader needs before quoting a
 * number, on one screen — the conditions first, then the totals, the drives
 * the totals rest on, day against night at the same distance, and the open
 * question of the false alarms that have no label nearby.
 *
 * It is laid over the list and the 3D view (which stays mounted underneath —
 * the canvas is not re-created) and closed with Esc. Pure presentation: every
 * number arrives computed by `lib/evaluation` and `lib/sampling`.
 */
export function EvaluationReport({
  scenes,
  scenesTotal,
  stale = false,
  model,
  rules,
  drives,
  comparison,
  unlabelled,
  onCheckSample,
  onClose,
}: Props) {
  const t = useTr();
  const rulesHint = t<{ full: string; short: string; title: string }>(REPORT_RULES_HINT, REPORT_RULES_HINT_KO);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const { total, day, night } = scenes;
  const labels = total.counts.found + total.counts.missed;
  const reported = total.counts.found + total.counts.falseAlarm;
  const pending = scenesTotal - scenes.scenes.length - scenes.notEvaluated.length;
  // The predictions file holds nothing below its own minimum score.
  const score = Math.max(rules.minScore, model?.minScore ?? 0);
  const conditions = [
    ...describeModelConditions(model),
    `score ≥ ${score.toFixed(2)}`,
    `IoU ≥ ${rules.iouThreshold}`,
  ];

  return (
    <div
      role="dialog"
      aria-label="Evaluation report"
      className={`flex flex-col h-full ${PANEL_CLASS} border-zinc-700 shadow-2xl shadow-black/60`}
    >
      {/* The title wraps on a narrow screen instead of being cut (Edge_F#7.5 Case 2). */}
      <div className="flex items-center justify-between gap-3 min-h-9 px-3.5 py-1.5 border-b border-zinc-800 shrink-0">
        <h2 className="min-w-0 flex flex-wrap items-baseline gap-x-2 text-xs font-semibold text-zinc-100">
          Evaluation report
          <span className="font-normal text-zinc-500">
            {t(
              <>
                {pending > 0
                  ? `${scenes.scenes.length} of ${scenesTotal} scenes loaded`
                  : `all ${scenes.scenes.length} scenes`}{' '}
                · {number(total.frames)} frames · {number(total.photos)} photos
              </>,
              <>
                {pending > 0
                ? `장면 ${scenesTotal}개 중 ${scenes.scenes.length}개를 불러옴`
                : `장면 ${scenes.scenes.length}개 전부`}{' '}
                · 프레임 {number(total.frames)}개 · 사진 {number(total.photos)}장
              </>,
            )}
          </span>
        </h2>
        <div className="shrink-0 flex items-center gap-3">
          {/* (usage finding #38) The two thresholds are changed in the filter
              bar above, which stays live while the report is open — the report
              has no control of its own, and until this line nothing said so.
              In the TITLE row, next to "Close": the conditions row below has no
              room to spare around 1200 – 1280 px, where a pointer at its end
              added a line (measured: 36 → 58 px). Here it fits at every width
              of the fixed layout — the short form below 1280 px, where the row
              is 640 px. Not shown on a phone, where the title already wraps. */}
          <span
            data-part="rules-hint"
            title={rulesHint.title}
            className="hidden sm:inline text-[11px] text-sky-300 whitespace-nowrap"
          >
            <span className="xl:hidden">{rulesHint.short}</span>
            <span className="hidden xl:inline">{rulesHint.full}</span>
          </span>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="shrink-0 inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-xs text-zinc-400 hover:text-zinc-100"
          >
            Close
            <kbd className="rounded-[3px] border border-current px-1 font-mono text-[10px] leading-4 opacity-70">Esc</kbd>
          </button>
        </div>
      </div>

      {/* The conditions come before any number. */}
      <div
        aria-label="Measured with"
        className="shrink-0 flex flex-wrap items-center gap-1.5 px-3.5 py-2 border-b border-zinc-800"
      >
        <span className="mr-0.5 text-[11px] text-zinc-500">Measured with</span>
        {conditions.map((condition) => (
          <span
            key={condition}
            className="rounded-full px-2 py-px text-[11px] text-zinc-200 ring-1 ring-inset ring-zinc-700 whitespace-nowrap tabular-nums"
          >
            {condition}
          </span>
        ))}
        <span className="rounded-full px-2 py-px text-[11px] text-zinc-400 ring-1 ring-inset ring-zinc-700 whitespace-nowrap">
          {t('labels = 3D boxes projected into the photo (approximate)', '라벨 = 사진에 투영한 3D 박스(대략적인 위치)')}
        </span>
      </div>

      <div
        className={`flex-1 min-h-0 overflow-y-auto transition-opacity ${stale ? 'opacity-60' : ''}`}
        aria-busy={stale}
      >
        {/* Three columns only where the drive table's rows fit (≥ 1536 px);
            two columns with the totals on top from 1280 px; one below that.
            The drive table gets the wider column: its rows hold more. */}
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] min-[1536px]:grid-cols-[17rem_minmax(0,1.25fr)_minmax(0,1fr)]">
          <div className="grid grid-cols-1 sm:grid-cols-2 min-[1536px]:grid-cols-1 gap-x-6 gap-y-3 content-start p-3.5 xl:col-span-2 min-[1536px]:col-span-1 border-b min-[1536px]:border-b-0 min-[1536px]:border-r border-zinc-800">
            <section aria-label="Total">
              <h3 className={`${SECTION_TITLE_CLASS} mb-1.5`}>Total</h3>
              <dl className="grid grid-cols-[auto_auto_1fr] items-baseline gap-x-3 gap-y-1 tabular-nums">
                <dt className="text-xs text-zinc-400">Precision</dt>
                <dd className="text-xl font-semibold leading-6 text-zinc-100">{pct1(total.precision)}</dd>
                <dd className="text-[11px] text-zinc-500">
                  {t(
                    `${number(total.counts.found)} of ${number(reported)} model boxes matched a label`,
                    `모델 박스 ${number(reported)}개 중 ${number(total.counts.found)}개가 라벨과 맞음`,
                  )}
                </dd>
                <dt className="text-xs text-zinc-400">Recall</dt>
                <dd className="text-xl font-semibold leading-6 text-zinc-100">{pct1(total.recall)}</dd>
                <dd className="text-[11px] text-zinc-500">
                  {t(
                    `${number(total.counts.found)} of ${number(labels)} labels were found`,
                    `라벨 ${number(labels)}개 중 ${number(total.counts.found)}개를 찾음`,
                  )}
                </dd>
              </dl>
              <p className="mt-2 text-[11px] leading-snug text-zinc-500">
                {t(
                  <>
                    The {number(labels)} labels are{' '}
                    <span className="text-zinc-300">{number(total.scoredObjects)} distinct objects</span> seen again and
                    again (frames are 0.5 s apart), in{' '}
                    <span className="text-zinc-300">
                      {total.drives} drive{total.drives === 1 ? '' : 's'}
                    </span>
                    . Observed on this data under these rules — not “the model’s performance”.
                  </>,
                  <>
                    라벨 {number(labels)}개는{' '}
                    <span className="text-zinc-300">서로 다른 물체 {number(total.scoredObjects)}개</span>가 0.5초 간격으로 여러
                    번 찍힌 것입니다. 모두 <span className="text-zinc-300">주행 {total.drives}번</span>에서 나왔습니다. 이 데이터와 이
                    규칙에서 나온 값이지 “모델의 성능”이 아닙니다.
                  </>,
                )}
              </p>
              {pending > 0 && (
                <p className="mt-1 text-[11px] text-sky-200">
                  {t(
                    <>
                      {pending} scene{pending === 1 ? ' is' : 's are'} not loaded (still on the way, or failed) — these
                      numbers do not cover {pending === 1 ? 'it' : 'them'}.
                    </>,
                    <>
                      장면 {pending}개는 불러오는 중이거나 불러오지 못했습니다. 이 숫자에는 빠져 있습니다.
                    </>,
                  )}
                </p>
              )}
              {scenes.notEvaluated.length > 0 && (
                <p className="mt-1 text-[11px] text-amber-300/90">
                  {t('Not evaluated (no predictions):', '채점하지 않음(모델 예측이 없음):')} {scenes.notEvaluated.join(', ')}
                </p>
              )}
            </section>
            <FalseAlarms facts={unlabelled} onCheckSample={onCheckSample} />
          </div>
          <div className="p-3.5 border-b xl:border-b-0 xl:border-r border-zinc-800">
            <DriveTable drives={drives} day={day} night={night} />
          </div>
          <div className="p-3.5">
            <DayNightByDistance comparison={comparison} day={day} night={night} />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The false alarms with no label nearby, and what is known about them: nothing
 * until a sample has been judged; afterwards the sample's estimate — worded by
 * `lib/sampling` so it can never read as a count of all of them.
 */
function FalseAlarms({ facts, onCheckSample }: { facts: UnlabelledFacts; onCheckSample: () => void }) {
  const lang = useLang();
  const t = useTr();
  const { summary } = facts;
  const share = facts.count !== null && facts.falseAlarms !== null ? ratio(facts.count, facts.falseAlarms) : null;
  const started = summary !== null && summary.judged > 0;
  return (
    <section aria-label="False alarms with no label nearby">
      <h3 className={`${SECTION_TITLE_CLASS} mb-1.5`}>False alarms</h3>
      {facts.status !== 'ready' || facts.count === null ? (
        <p className={`text-[11px] ${facts.status === 'unavailable' ? 'text-amber-300/90' : 'text-zinc-500'}`}>
          {facts.message ?? t('Counting the false alarms with no label nearby…', '근처에 라벨이 없는 헛짚음을 세는 중…')}
        </p>
      ) : (
        <>
          <p className="text-xs leading-snug text-zinc-300 tabular-nums">
            {t(
              <>
                <span className="font-semibold text-zinc-100">{number(facts.count)}</span>
                {facts.falseAlarms !== null && (
                  <>
                    {' '}
                    of {number(facts.falseAlarms)}
                    {share !== null && ` (${Math.round(share * 100)}%)`}
                  </>
                )}{' '}
                have no label of any class nearby.
              </>,
              <>
                {facts.falseAlarms !== null && `헛짚음 ${number(facts.falseAlarms)}개 중 `}
                <span className="font-semibold text-zinc-100">{number(facts.count)}</span>개
                {share !== null && `(${Math.round(share * 100)}%)`}는 근처에 어떤 라벨도 없습니다.
              </>,
            )}
          </p>
          <p className="mt-0.5 text-[10px] text-zinc-500 tabular-nums">
            {t(
              <>
                Counted at score ≥ {facts.minScore.toFixed(2)}, IoU ≥ {facts.iouThreshold} — the sample check&apos;s
                fixed rules.
              </>,
              <>
                기준: 점수 {facts.minScore.toFixed(2)} 이상, IoU {facts.iouThreshold} 이상. 표본 검수는 언제나 이 기준을
                씁니다.
              </>,
            )}
          </p>
          <div
            className={[
              'mt-2 rounded-md px-2.5 py-2 ring-1 ring-inset',
              started ? 'bg-zinc-800/50 ring-zinc-700' : 'bg-amber-400/[0.07] ring-amber-400/25',
            ].join(' ')}
          >
            {summary && started ? (
              <>
                <p className={`text-[11px] tabular-nums ${summary.complete ? 'text-zinc-300' : 'text-amber-300'}`}>
                  {t('Sample check:', '표본 검수:')} {describeProgress(summary, lang)}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                  {t(
                    <>
                      Real objects without a label:{' '}
                      <span className="text-zinc-200">
                        {describeEstimate(summary.estimates['real-object'], summary.population)}
                      </span>
                      . Model wrong: {summary.counts['model-wrong']}, unclear: {summary.counts.unclear}.
                    </>,
                    <>
                      라벨이 없는 진짜 물체:{' '}
                      <span className="text-zinc-200">
                      {describeEstimate(summary.estimates['real-object'], summary.population, lang)}
                      </span>
                      . 모델이 틀림: {summary.counts['model-wrong']}, 판단 불가: {summary.counts.unclear}.
                    </>,
                  )}
                </p>
                <p className="mt-1 text-[10px] leading-snug text-zinc-500">
                  {t(
                    <>
                      A sample estimate, judged by one person. Precision still counts all of them as false alarms —
                      nothing was re-scored.
                    </>,
                    <>
                      한 사람이 판정한 표본으로 추정한 값입니다. Precision은 다시 계산하지 않았고, 여전히 모두 헛짚음으로 셉니다.
                    </>,
                  )}
                </p>
              </>
            ) : (
              <>
                <p className="text-[11px] text-amber-300">{t('Not checked yet', '아직 확인하지 않았습니다')}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                  {t(
                    <>
                      Each is either a mistake of the model or a real object nuScenes did not label. Nobody has looked,
                      so precision may be understated by an unknown amount.
                    </>,
                    <>
                      모델의 실수일 수도 있고, nuScenes가 라벨을 붙이지 않은 진짜 물체일 수도 있습니다. 아직 아무도 확인하지
                      않았습니다. 그래서 실제 Precision은 더 높을 수 있지만, 얼마나 높은지는 모릅니다.
                    </>,
                  )}
                </p>
              </>
            )}
            <button
              type="button"
              onClick={onCheckSample}
              className="mt-1.5 rounded px-2 py-0.5 text-xs text-sky-200 ring-1 ring-inset ring-sky-400/40 hover:bg-sky-500/10"
            >
              {summary && started
                ? summary.complete
                  ? t('Open the sample check →', '표본 검수 열기 →')
                  : t('Continue the sample check →', '표본 검수 이어서 하기 →')
                : t(`Check a sample of ${summary?.size ?? 100} →`, `표본 ${summary?.size ?? 100}개 확인하기 →`)}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
