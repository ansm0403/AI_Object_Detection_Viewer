'use client';

import {
  distanceTone,
  type EditCloseness,
  type PlantedError,
  type PracticeErrorKind,
  type PracticeScore,
} from '@/lib/review';
import { displayId } from '@/lib/ui/display-id';
import { SECTION_TITLE_CLASS } from '@/components/workspace';
import { useTr } from '@/components/language';

const KIND_LABELS: Record<PracticeErrorKind, string> = {
  position: 'position',
  size: 'size',
  heading: 'heading',
  class: 'class',
};

// The name at the start of each score row; a fixed width so the two rows align.
const SCORE_ROW_LABEL = 'w-[4.25rem] shrink-0 text-[11px] text-zinc-400';

type Props = {
  /**
   * The answer key is on screen. (usage finding #28) Held by the page, so that
   * it stays revealed while the box editor (which replaces this panel) is open.
   */
  revealed: boolean;
  onToggleReveal: () => void;
  /** Score of the current frame. */
  frameScore: PracticeScore;
  /** Score across every frame. */
  overallScore: PracticeScore;
  /** The answer key for the current frame (shown only after "Reveal"). */
  plantedInFrame: PlantedError[];
  /**
   * (F8) The edited boxes of the current frame, measured against the REAL
   * label. Part of the answer key: shown only after "Reveal" — while a box is
   * being edited these numbers would say which way to drag it.
   */
  closeness?: EditCloseness[];
  onSelect: (objectId: string) => void;
};

/**
 * Practice-mode score (F4-F): how many of the deliberately planted errors the
 * reviewer has caught. Shown only while the practice set is loaded, in the
 * amber tone used everywhere for "this is not the real annotation data".
 *
 * The answer key stays hidden until the reviewer asks for it — revealing it is
 * a temporary view state the page keeps, reset when the frame changes.
 */
export function PracticeScoreCard({
  revealed,
  onToggleReveal,
  frameScore,
  overallScore,
  plantedInFrame,
  closeness = [],
  onSelect,
}: Props) {
  const t = useTr();
  return (
    <section className="px-3 py-2.5 border-b border-zinc-800 bg-amber-500/[0.06]">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <h3 className={`${SECTION_TITLE_CLASS} !text-amber-300`}>Practice score</h3>
        <button
          type="button"
          aria-pressed={revealed}
          onClick={(e) => {
            onToggleReveal();
            if (e.detail > 0) e.currentTarget.blur();
          }}
          className="rounded px-1.5 py-0.5 text-[11px] text-zinc-300 ring-1 ring-inset ring-zinc-700 hover:ring-zinc-500"
        >
          {revealed ? 'Hide answers' : 'Reveal answers'}
        </button>
      </div>
      {/* Two rows, each named for what it counts. They used to be three numbers
          followed by "This frame · all frames 0 / 242 found", which read as one
          sentence (usage finding #22). */}
      <div className="flex flex-col gap-y-0.5 text-xs text-zinc-400 tabular-nums">
        <div data-part="score-frame" className="flex items-baseline gap-x-3">
          <span className={SCORE_ROW_LABEL}>This frame</span>
          <dl className="flex flex-wrap gap-x-4 gap-y-0.5">
            <Stat label="Found" title={t('Planted errors of this frame that you rejected', '이 프레임에 심어 둔 오류 중 반려해서 찾아낸 개수입니다')}>
              {frameScore.found} / {frameScore.planted}
            </Stat>
            <Stat label="Missed" title={t('Planted errors of this frame that you approved', '이 프레임에 심어 둔 오류 중 승인해서 놓친 개수입니다')}>
              {frameScore.missed}
            </Stat>
            <Stat
              label="False alarms"
              title={t(
                'Boxes of this frame you rejected that were not planted errors',
                '이 프레임에서 반려했지만 심어 둔 오류가 아닌 박스의 개수입니다',
              )}
            >
              {frameScore.falseAlarms}
            </Stat>
          </dl>
        </div>
        <div data-part="score-scene" className="flex items-baseline gap-x-3">
          <span className={SCORE_ROW_LABEL}>All frames</span>
          <dl className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
            <Stat label="Found" title={t('Planted errors you rejected, in every frame of this scene', '이 장면 전체에 심어 둔 오류 중 반려해서 찾아낸 개수입니다')}>
              {overallScore.found} / {overallScore.planted}
            </Stat>
          </dl>
          {overallScore.found > 0 && (
            <span className="text-[11px] text-zinc-500">
              {t(
                `${overallScore.foundWithReason} with the matching reason`,
                `그중 ${overallScore.foundWithReason}개는 이유도 맞음`,
              )}
            </span>
          )}
        </div>
      </div>
      <p className="mt-0.5 text-[11px] text-zinc-600">
        {t(
          'LiDAR and visibility values still describe the original labels.',
          'LiDAR와 Visible 값은 원래 라벨 기준입니다.',
        )}
      </p>
      {revealed && (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {plantedInFrame.length === 0 && (
            <li className="text-[11px] text-zinc-500">{t('No planted errors in this frame.', '이 프레임에는 심은 오류가 없습니다.')}</li>
          )}
          {plantedInFrame.map((error) => (
            <li key={error.objectId}>
              <button
                type="button"
                title={`${error.detail} — ${t('click to select', '누르면 고릅니다')}`}
                onClick={(e) => {
                  onSelect(error.objectId);
                  if (e.detail > 0) e.currentTarget.blur();
                }}
                className="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] text-amber-200 bg-amber-500/10 ring-1 ring-inset ring-amber-500/30 hover:bg-amber-500/20"
              >
                <span className="font-mono">{displayId(error.objectId)}</span>
                {KIND_LABELS[error.kind]}
              </button>
            </li>
          ))}
        </ul>
      )}
      {revealed && (
        <div data-part="closeness" className="mt-2">
          <h4
            className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/90"
            title={t(
              'How far each box you edited is from the nuScenes label it was made from: as the practice set showed it → with your edit. 0 = the same as the nuScenes label.',
              '고친 박스와 진짜 nuScenes 라벨의 차이입니다. 화살표 왼쪽은 고치기 전, 오른쪽은 고친 뒤입니다. 0이면 라벨과 같습니다.',
            )}
          >
            {t('Your edits · distance to the real label', '고친 박스 · 진짜 라벨까지의 거리')}
          </h4>
          {closeness.length === 0 ? (
            <p className="mt-0.5 text-[11px] text-zinc-500">
              {t(
                'No box of this frame has been edited. Select one and press E.',
                '이 프레임에는 고친 박스가 없습니다. 박스를 고르고 E를 누르세요.',
              )}
            </p>
          ) : (
            <table className="mt-0.5 w-full text-[11px] tabular-nums">
              <thead>
                <tr className="text-zinc-500">
                  <th className="text-left font-normal">shown → edited</th>
                  <th className="text-right font-normal">centre m</th>
                  <th className="text-right font-normal">size m</th>
                  <th className="text-right font-normal">heading °</th>
                </tr>
              </thead>
              <tbody>
                {closeness.map((row) => (
                  <tr key={row.objectId} data-closeness={row.objectId}>
                    <td className="py-0.5 pr-1 whitespace-nowrap">
                      <button
                        type="button"
                        title={t('Click to select', '누르면 고릅니다')}
                        onClick={(e) => {
                          onSelect(row.objectId);
                          if (e.detail > 0) e.currentTarget.blur();
                        }}
                        className="font-mono text-amber-200 hover:underline"
                      >
                        {displayId(row.objectId)}
                      </button>{' '}
                      <span className="text-zinc-500">
                        {row.planted ? KIND_LABELS[row.planted] : 'not planted'}
                      </span>
                    </td>
                    <Distance before={row.before.centre} after={row.after.centre} digits={2} />
                    <Distance before={row.before.size} after={row.after.size} digits={2} />
                    <Distance before={row.before.heading} after={row.after.heading} digits={1} />
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}

const TONE_CLASS = { closer: 'text-emerald-300', further: 'text-rose-300', same: 'text-zinc-300' } as const;

/**
 * One measure of a row: the distance as the practice set showed the box, an
 * arrow, and the distance with the edit — green when the edit came closer to
 * the real label, rose when it went further away. Compared as the numbers
 * are printed, so "0.12 → 0.12" is never coloured.
 */
function Distance({ before, after, digits }: { before: number; after: number; digits: number }) {
  const from = before.toFixed(digits);
  const to = after.toFixed(digits);
  const tone = TONE_CLASS[distanceTone(before, after, digits)];
  return (
    <td className="py-0.5 pl-1 text-right whitespace-nowrap text-zinc-500">
      {from} → <span className={tone}>{to}</span>
    </td>
  );
}

function Stat({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline gap-1.5" title={title}>
      <dt>{label}</dt>
      <dd className="font-semibold text-zinc-100">{children}</dd>
    </div>
  );
}
