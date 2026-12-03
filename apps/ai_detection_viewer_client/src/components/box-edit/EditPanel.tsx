'use client';

import { useEffect, useRef, useState } from 'react';
import {
  BOX_FIELDS,
  FIELD_STEPS,
  formatFieldValue,
  parseFieldText,
  readBoxField,
  stepFieldValue,
  type BevProjector,
  type BoxField,
  type SizeField,
} from '@/lib/editing';
import type { ReviewRecord } from '@/lib/review';
import { REJECT_REASON_LABELS, VERDICT_LABELS } from '@/components/review/labels';
import { displayId } from '@/lib/ui/display-id';
import { classLabel } from '@/lib/ui/class-label';
import { PANEL_CLASS, PanelHeader } from '@/components/workspace';
import { labelNameOf } from './labels';
import { useLang, useTr } from '@/components/language';
import type { Lang } from '@/lib/i18n';
import type { EditTarget } from './useBoxEditor';

type Props = {
  target: EditTarget | null;
  projector: BevProjector | null;
  frameIndex: number;
  /** What the points are doing — the count "in view" can only be shown when they are there. */
  pointsStatus: 'inline' | 'loading' | 'ready' | 'failed';
  /** The review of this box, if it has one. An edit never changes it. */
  record: ReviewRecord | undefined;
  /** Shown instead of the numbers when there is no box to edit. */
  emptyMessage: string;
  /** Why the box cannot be changed right now; the number fields are then read-only. */
  locked: string | null;
  /** A number was entered for one of the fields. */
  onSetField: (field: BoxField, value: number) => void;
  /**
   * Show what a number would do without storing it (`null` = stop showing it).
   * Returns the value the field will have, after the limits of a box.
   */
  onPreviewField: (field: BoxField, value: number | null) => number | null;
  /** The browser is not storing the edits. */
  notSaved?: boolean;
  /** The boxes are the practice set's (deliberately modified), not the dataset's. */
  practice?: boolean;
  /**
   * (usage finding #26) The Length / Width field was hovered or focused
   * (`field`), or left (`null`): the views light the edges of that size.
   */
  onShowSize?: (source: 'hover' | 'focus', field: SizeField | null) => void;
};

const FIELD_LABELS: Record<BoxField, string> = {
  length: 'Length',
  width: 'Width',
  height: 'Height',
  heading: 'Heading',
  lift: 'Up/down',
};
const FIELD_UNITS: Record<BoxField, string> = {
  length: 'm',
  width: 'm',
  height: 'm',
  heading: '°',
  lift: 'm',
};
// (usage finding #26) Length and Width are the box's own: front to back and
// left to right, whichever way it faces — the top view lights their edges.
const FIELD_TITLES: Record<BoxField, { en: string; ko: string }> = {
  length: {
    en: 'Length of the box, metres: from its back to its front — the edges that run back from the sky (front) edge. Typing a number keeps the centre where it is.',
    ko: '박스의 길이(m), 뒤에서 앞까지입니다. 하늘색 변이 앞쪽입니다. 값을 바꿔도 중심은 그대로입니다.',
  },
  width: {
    en: 'Width of the box, metres: from its left side to its right — as long as the sky (front) edge. Typing a number keeps the centre where it is.',
    ko: '박스의 폭(m), 왼쪽에서 오른쪽까지입니다. 하늘색 변의 길이와 같습니다. 값을 바꿔도 중심은 그대로입니다.',
  },
  height: {
    en: 'Height of the box, metres. Changing it keeps the bottom of the box where it is.',
    ko: '박스의 높이(m)입니다. 바꿔도 박스의 바닥은 그대로입니다.',
  },
  heading: {
    en: 'Where the front of the box points, in degrees from the front of the car (0° = the same way as the car, +90° = to its left)',
    ko: '박스의 앞이 향하는 방향입니다. 우리 차와 같은 방향이면 0°, 우리 차의 왼쪽을 향하면 +90°입니다.',
  },
  lift: {
    en: 'How far the bottom of the box is above (+) or below (−) the bottom of the label it was made from, metres',
    ko: '박스 바닥의 높이 차이(m)입니다. 원래 라벨의 바닥보다 높으면 +, 낮으면 −입니다.',
  },
};

const format = formatFieldValue;

/**
 * How long after the last key a typed number is shown on the box. Long enough
 * that "12.5" typed in one go does not flash through "1" and "12"; short
 * enough that the box follows as soon as the typing stops.
 */
export const PREVIEW_DELAY_MS = 200;

// Keys and numbers only: the same in both languages.
const stepHint = (field: BoxField) =>
  field === 'heading'
    ? ` ↑ / ↓: ${FIELD_STEPS[field][0]}° (Shift: ${FIELD_STEPS[field][1]}°).`
    : ` ↑ / ↓: ${FIELD_STEPS[field][0] * 100} cm (Shift: ${FIELD_STEPS[field][1] * 100} cm).`;

/**
 * (F8) The details slot while a box is being edited: the numbers of the box,
 * what was changed from the dataset's label, and the facts a reviewer checks
 * the box against.
 *
 * The top view changes position, length, width and heading by dragging; the
 * HEIGHT and how high the box sits can only be set here, by number — a view
 * from above cannot show them. Every field can be typed into.
 *
 * Wording (Rule #6): the dataset's box is "the label", the box on screen is
 * "edited". Nothing here calls an edit correct — it is one reviewer's judgement.
 */
export function EditPanel({
  target,
  projector,
  frameIndex,
  pointsStatus,
  record,
  emptyMessage,
  locked,
  onSetField,
  onPreviewField,
  notSaved = false,
  practice = false,
  onShowSize,
}: Props) {
  const lang = useLang();
  const t = useTr();
  const verdictText = record
    ? [VERDICT_LABELS[record.verdict], ...record.reasons.map((r) => REJECT_REASON_LABELS[r].toLowerCase())].join(' · ')
    : null;
  return (
    <aside aria-label="Edit box" className={`flex flex-col h-full ${PANEL_CLASS}`}>
      <PanelHeader title="Edit box">
        {/* `truncate`: the title row also holds the "Hide photo" switch. */}
        <span className="min-w-0 truncate text-[11px] text-zinc-500 tabular-nums">
          Frame {frameIndex}
          {target && (
            <>
              {' '}
              · {classLabel(target.className)}{' '}
              <span className="font-mono" title={target.objectId}>
                {displayId(target.objectId)}
              </span>
            </>
          )}
        </span>
      </PanelHeader>

      {!target || !projector ? (
        <p className="px-3 py-3 text-xs text-zinc-400">{emptyMessage}</p>
      ) : (
        <>
          {/* What the box is checked against. Two different counts, named differently:
              the dataset's (original sweep, original box) and this view's (the
              thinned points this app carries, the box as it is now). */}
          <div className="shrink-0 flex items-center justify-between gap-3 h-7 px-3 border-b border-zinc-800 text-[11px] text-zinc-400 tabular-nums whitespace-nowrap">
            <span
              title={t(
                'LiDAR points nuScenes counted inside ITS box, on the original sweep. It does not change when the box is edited.',
                'nuScenes가 원본 스캔에서 센 LiDAR 점의 수입니다. nuScenes의 박스 기준이라 박스를 고쳐도 바뀌지 않습니다.',
              )}
            >
              <span className="text-zinc-500">LiDAR</span>{' '}
              <span className="text-zinc-200">
                {target.labelLidarPoints === undefined ? '—' : `${target.labelLidarPoints} pts`}
              </span>{' '}
              {/* Practice: the count is of the box nuScenes annotated, not of the
                  (possibly modified) practice box the edit started from. */}
              <span className="text-zinc-600">{practice ? t('in the original', '원래 라벨 기준') : t('in the label', '라벨 기준')}</span>
            </span>
            <span
              title={t(
                'Of the points drawn in the top view (a thinned copy of the sweep), how many are inside the box as it is now.',
                '지금 박스 안에 있는 점의 수입니다. 위에서 본 화면에 그린 점만 셉니다(원본 스캔의 일부).',
              )}
            >
              <span className="text-zinc-500">In view</span>{' '}
              {target.pointsInView === null ? (
                <span className="text-amber-300">
                  {pointsStatus === 'failed'
                    ? t('points unavailable', '점을 쓸 수 없음')
                    : t('loading…', '불러오는 중…')}
                </span>
              ) : (
                <>
                  <span data-part="points-in-view" className="text-yellow-300">
                    {target.pointsInView} pts
                  </span>{' '}
                  <span className="text-zinc-600">{t('inside the box', '박스 안')}</span>
                </>
              )}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto">
            {/* Two columns: in three, the 360 px panel (windows below 1400 px) left
                43 px for a value and cut "171.5". The whole block still fits the
                shortest panel (232 px at 1536×700) without scrolling. */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 px-3 pt-2 pb-1.5">
              {BOX_FIELDS.map((field) => {
                const context = { projector, label: target.label };
                const value = readBoxField(target.values, field, context);
                const original = readBoxField(target.label, field, context);
                return (
                  <NumberField
                    key={field}
                    lang={lang}
                    field={field}
                    text={format(field, value)}
                    changed={format(field, value) !== format(field, original)}
                    disabled={locked !== null}
                    onCommit={(next) => onSetField(field, next)}
                    onPreview={(next) => onPreviewField(field, next)}
                    onShowSize={field === 'length' || field === 'width' ? onShowSize : undefined}
                  />
                );
              })}
            </div>
            <p data-part="change" className="px-3 pb-2 text-[11px] leading-4">
              <span className="text-zinc-500">{t('Changed from the label: ', '라벨에서 바뀐 것: ')}</span>
              {target.changeText.length > 0 ? (
                <span className="text-amber-200">{target.changeText.join(' · ')}</span>
              ) : (
                <span className="text-zinc-500">
                  {t(
                    `nothing — the box is the ${labelNameOf(practice, lang)}`,
                    `없음 — 박스가 ${labelNameOf(practice, lang)} 그대로입니다`,
                  )}
                </span>
              )}
            </p>
            <p
              data-part="verdict"
              className="px-3 py-1.5 border-t border-zinc-800 text-[11px] leading-4 text-zinc-500"
            >
              {verdictText ? (
                <>
                  {t('The verdict stays ', '판정은 그대로입니다: ')}
                  <span className="text-zinc-300">{verdictText}</span>
                  {/* (usage finding #24) A corrected box stays rejected, but it is
                      no longer counted as work left. */}
                  {record?.verdict === 'rejected' && target.edited && (
                    <span data-part="verdict-done">
                      {t(' · edited, so not counted as left', ' · 고쳤으므로 남은 개수에서 뺍니다')}
                    </span>
                  )}
                </>
              ) : (
                t('Not reviewed yet — an edit does not set a verdict', '아직 검수하지 않았습니다. 박스를 고쳐도 판정은 따로 해야 합니다')
              )}
              {notSaved && (
                <span className="block text-amber-300">
                  {t(
                    'Not saved: this browser is not storing the edits. They will be lost on reload.',
                    '저장되지 않았습니다: 이 브라우저가 고친 박스를 저장하지 못합니다. 새로 고치면 사라집니다.',
                  )}
                </span>
              )}
            </p>
          </div>
        </>
      )}
    </aside>
  );
}

/**
 * One number of the box. It shows the box's value; while it is being typed
 * into, it shows the text. Enter or leaving the field takes the number; Escape
 * puts the value back.
 *
 * While a number is being typed the box already shows it (`onPreview`, a
 * moment after the last key) — nothing is stored until Enter. ↑ / ↓ change
 * the number by one step and show it at once.
 *
 * A text that is not a number, or one that reads the same as what is shown, is
 * not taken — so clicking into "4.27" and leaving does not round a box that
 * really is 4.268 m long.
 */
function NumberField({
  lang,
  field,
  text,
  changed,
  disabled,
  onCommit,
  onPreview,
  onShowSize,
}: {
  lang: Lang;
  field: BoxField;
  /** The box's value, formatted. */
  text: string;
  /** The value differs from the label's. */
  changed: boolean;
  disabled: boolean;
  onCommit: (value: number) => void;
  onPreview: (value: number | null) => number | null;
  /** (#26) Only for Length / Width: report hover / focus so the views light the edges. */
  onShowSize?: (source: 'hover' | 'focus', field: SizeField | null) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  // (#26) A field that goes away while hovered or focused (the box left the
  // frame) sends no "leave": it takes back what it reported itself.
  const shownRef = useRef<{ hover: boolean; focus: boolean; report?: typeof onShowSize }>({ hover: false, focus: false });
  useEffect(() => {
    shownRef.current.report = onShowSize;
  });
  useEffect(() => {
    const state = shownRef.current;
    return () => {
      if (state.hover) state.report?.('hover', null);
      if (state.focus) state.report?.('focus', null);
    };
  }, []);
  const reportSize = (source: 'hover' | 'focus', on: boolean) => {
    if (!onShowSize || (field !== 'length' && field !== 'width')) return;
    shownRef.current[source] = on;
    onShowSize(source, on ? field : null);
  };
  // Escape leaves the field too (blur) — and that leave must not take the text.
  const discard = useRef(false);
  // What the field showed when it was entered. `text` follows the preview
  // while typing, so "did the number change?" is asked against this.
  const shownAtFocus = useRef(text);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewing = useRef(false);
  const cancelTimer = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  const show = (value: number | null): number | null => {
    previewing.current = value !== null;
    return onPreview(value);
  };
  // A pending preview must not fire after the field is gone.
  useEffect(() => cancelTimer, []);

  const finish = () => {
    const entered = typed;
    setTyped(null);
    cancelTimer();
    const value = discard.current || entered === null ? null : parseFieldText(entered);
    discard.current = false;
    if (value === null || format(field, value) === shownAtFocus.current) {
      // Nothing to take: whatever was being shown goes away.
      if (previewing.current) show(null);
      return;
    }
    previewing.current = false;
    onCommit(value); // ends the preview in the same update
  };

  return (
    <label
      className="flex items-center gap-1.5 min-w-0"
      title={FIELD_TITLES[field][lang] + stepHint(field)}
      onPointerEnter={() => reportSize('hover', true)}
      onPointerLeave={() => reportSize('hover', false)}
    >
      <span className="shrink-0 w-12 text-[11px] text-zinc-500">{FIELD_LABELS[field]}</span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        aria-label={FIELD_LABELS[field]}
        data-field={field}
        data-changed={changed ? 'true' : undefined}
        disabled={disabled}
        value={typed ?? text}
        onChange={(event) => {
          const entered = event.target.value;
          setTyped(entered);
          cancelTimer();
          timer.current = setTimeout(() => {
            timer.current = null;
            show(parseFieldText(entered));
          }, PREVIEW_DELAY_MS);
        }}
        onFocus={(event) => {
          shownAtFocus.current = text;
          event.currentTarget.select();
          reportSize('focus', true);
        }}
        onBlur={() => {
          reportSize('focus', false);
          finish();
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            // One step from the number in the field, shown on the box at once.
            event.preventDefault();
            const from = parseFieldText(typed ?? text) ?? parseFieldText(text);
            if (from === null) return;
            cancelTimer();
            const stepped = stepFieldValue(field, from, event.key === 'ArrowUp' ? 1 : -1, event.shiftKey);
            // The field shows what the box takes (a size stops at its limits).
            setTyped(format(field, show(stepped) ?? stepped));
            return;
          }
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') {
            discard.current = true;
            event.currentTarget.blur();
            // The editor's own Escape (close) must not also act on this press.
            event.stopPropagation();
          }
        }}
        className={[
          'flex-1 min-w-0 h-6 rounded bg-zinc-950 px-1.5 text-right font-mono text-xs tabular-nums',
          'ring-1 ring-inset focus:outline-none focus:ring-sky-400/60 disabled:opacity-50',
          changed ? 'text-amber-200 ring-amber-400/60' : 'text-zinc-200 ring-zinc-800',
        ].join(' ')}
      />
      <span className="shrink-0 w-2 text-[11px] text-zinc-600">{FIELD_UNITS[field]}</span>
    </label>
  );
}
