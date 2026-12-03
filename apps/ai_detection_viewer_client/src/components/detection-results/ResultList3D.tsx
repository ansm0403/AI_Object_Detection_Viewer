'use client';

import { useLang, useTr } from '@/components/language';
import { RESULT_KINDS, countRows, type ResultKind, type ResultRow } from '@/lib/detection3d';
import { OUTCOME_LABEL, outcomeChipTitle } from '@/lib/evaluation';
import { getClassColor } from '@/lib/ui/class-colors';
import { classLabel } from '@/lib/ui/class-label';
import { displayId } from '@/lib/ui/display-id';
import { OutcomeIcon } from '@/components/evaluation';
import { PANEL_CLASS, PanelHeader, useScrollSelectedIntoView } from '@/components/workspace';

type Props = {
  /** Every result of the frame, in list order; `null` = the file has no entry for this frame. */
  rows: readonly ResultRow[] | null;
  /** The rows the chips keep (what is listed). */
  shownRows: readonly ResultRow[];
  /** Outcome chips that are on (empty = all). */
  kinds: ReadonlySet<ResultKind>;
  onToggleKind: (kind: ResultKind) => void;
  /** The id of the selected ROW (a found pair is one row), or null. */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** e.g. "J / K to step". */
  stepHint?: string;
  /** The file is still being compared with the labels (a moment after an upload). */
  pending?: boolean;
};

/**
 * (F10 step B) The list while uploaded 3D results are on screen: one row per
 * RESULT of the frame — labels the file missed first, then its false alarms,
 * then what it found, then what the rules leave out.
 *
 * The same two behaviours as the 2D result list: a click selects through the
 * single `selectedObjectId`, and the outcome chips are this list's own filter.
 * The rows are of the whole FRAME (3D boxes), not of one photo.
 */
export function ResultList3D({ rows, shownRows, kinds, onToggleKind, selectedId, onSelect, stepHint, pending = false }: Props) {
  const lang = useLang();
  const t = useTr();
  const selectedIndex = shownRows.findIndex((row) => row.id === selectedId);
  const selectedRef = useScrollSelectedIntoView(selectedId, String(selectedIndex));
  const counts = rows ? countRows(rows) : null;
  const allKinds = kinds.size === 0;

  const empty = pending
    ? t('Comparing the file with the labels…', '파일을 라벨과 비교하는 중…')
    : rows === null
      ? t('The result file has no entry for this frame.', '결과 파일에 이 프레임이 없습니다.')
      : rows.length === 0
        ? t('Nothing to compare in this frame.', '이 프레임에는 비교할 것이 없습니다.')
        : shownRows.length === 0
          ? t('No result of the chosen kind and class.', '고른 종류와 클래스의 결과가 없습니다.')
          : null;

  return (
    <div className={`flex flex-col h-full ${PANEL_CLASS}`} onClick={() => onSelect(null)}>
      <div onClick={(event) => event.stopPropagation()}>
        <PanelHeader title="Results" count={rows === null ? undefined : rows.length}>
          <span
            className="shrink-0 whitespace-nowrap rounded px-1 py-px text-[11px] font-semibold text-zinc-300 ring-1 ring-inset ring-zinc-700"
            title={t(
              "The results of the whole frame: its labels against the model's 3D boxes — not one photo's. Columns: distance from the car, the model's score, id.",
              '프레임 전체의 라벨과 모델의 3D 박스를 비교한 결과입니다. 사진 한 장의 결과가 아닙니다. 오른쪽 칸은 거리, 모델 점수, id입니다.',
            )}
          >
            frame · 3D
          </span>
        </PanelHeader>
        {counts && (
          <div
            role="group"
            aria-label="Outcomes to show"
            className="shrink-0 flex items-center gap-1.5 h-7 px-3 border-b border-zinc-800 text-[11px] text-zinc-500"
          >
            <span className="whitespace-nowrap">Show only</span>
            {RESULT_KINDS.map((kind) => {
              const active = allKinds || kinds.has(kind);
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${OUTCOME_LABEL[kind]}: ${counts[kind]}`}
                  title={outcomeChipTitle(OUTCOME_LABEL[kind], { allShown: allKinds, active }, lang)}
                  onClick={(event) => {
                    onToggleKind(kind);
                    if (event.detail > 0) event.currentTarget.blur();
                  }}
                  className={[
                    'inline-flex items-center gap-1 h-5 px-1.5 rounded-full ring-1 ring-inset tabular-nums transition-colors',
                    active
                      ? 'text-zinc-200 ring-zinc-600 hover:ring-zinc-400'
                      : 'text-zinc-600 ring-zinc-800 opacity-60 hover:opacity-100',
                  ].join(' ')}
                >
                  <OutcomeIcon kind={kind} size={12} />
                  {counts[kind]}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {empty ? (
        <div className="flex-1 flex items-center justify-center px-4 text-center">
          <p className="text-sm text-zinc-500">{empty}</p>
        </div>
      ) : (
        <ul className="flex-1 overflow-y-auto divide-y divide-zinc-800/70">
          {shownRows.map((row) => {
            const isSelected = row.id === selectedId;
            const modelOnly = row.labelId === null;
            return (
              <li
                key={row.id}
                ref={isSelected ? selectedRef : undefined}
                data-selected={isSelected ? 'true' : undefined}
                data-kind={row.kind}
                onClick={(event) => {
                  event.stopPropagation();
                  onSelect(row.id);
                }}
                className={[
                  'flex items-center gap-1.5 min-[1400px]:gap-2 px-3 h-8 cursor-pointer select-none',
                  'transition-colors duration-100',
                  isSelected ? 'bg-sky-400/10 ring-1 ring-inset ring-sky-400/60' : 'hover:bg-zinc-800/60',
                ].join(' ')}
              >
                <OutcomeIcon kind={row.kind} />
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: getClassColor(row.class) }} />
                <span
                  title={modelOnly ? t(`Model box: ${row.class}`, `모델 박스: ${row.class}`) : row.class}
                  className="flex-1 min-w-0 text-sm text-zinc-100 truncate"
                >
                  {classLabel(row.class)}
                </span>
                <span
                  title={t('Distance from the car, over the ground', '우리 차에서 땅 위로 잰 거리입니다')}
                  className="text-[11px] text-zinc-500 tabular-nums w-9 text-right shrink-0"
                >
                  {Math.round(row.distance)} m
                </span>
                <span
                  title={
                    row.score === null
                      ? t('No model box counted for this label', '이 라벨과 짝지어진 모델 박스가 없습니다')
                      : t('The model’s score for its box', '모델이 그 박스에 매긴 점수입니다')
                  }
                  className={`text-[11px] tabular-nums w-7 text-right shrink-0 ${row.score === null ? 'text-zinc-600' : 'text-zinc-300'}`}
                >
                  {row.score === null ? '—' : row.score.toFixed(2)}
                </span>
                <span
                  title={row.id}
                  className="hidden min-[1400px]:inline shrink-0 w-12 text-right font-mono text-[11px] text-zinc-500"
                >
                  {modelOnly ? 'model' : displayId(row.id)}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {rows !== null && (
        <p
          className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-t border-zinc-800 text-[11px] text-zinc-500"
          onClick={(event) => event.stopPropagation()}
        >
          <span className="min-w-0 truncate tabular-nums" title={t('Results listed, of all results of this frame', '이 프레임의 전체 결과 중 목록에 보이는 개수입니다')}>
            {shownRows.length} of {rows.length} results
          </span>
          {stepHint && shownRows.length > 0 && (
            <span data-part="step-hint" className="shrink-0 whitespace-nowrap">
              {stepHint}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
