'use client';

import type { ReactNode } from 'react';
import type { Frame } from '@/lib/types';
import { useTr } from '@/components/language';
import { GuideLink } from './GuideLink';

export type DatasetId = 'coco' | 'nuscenes';

type HeaderProps = {
  frameIndex: number;
  frameCount: number;
  /**
   * (F14) Hide "Frame n/m · k boxes": Stream mode shows moments of a recording,
   * not the keyframes that counter is about. `children` are still shown.
   */
  hideFrameMeta?: boolean;
  detectionCount: number;
  // (F2-A) Active dataset + switcher. The dataset is an app-level mode, so it
  // lives in the Header (not the per-frame Filters). Since COCO was hidden only
  // one dataset is offered and the bar shows its name instead of a switcher
  // (see DATASETS below).
  datasetId: DatasetId;
  onSelectDataset: (id: DatasetId) => void;
  // (F2-A) Provenance of the current frame's 3D data, surfaced as an
  // Estimated/Measured badge so depth source is never misrepresented
  // (Immutable Rule #6). Optional/absent → no badge.
  source?: Frame['source'];
  // (F4) Extra content at the right of the bar, after the frame meta (the page
  // passes the review progress on nuScenes). The Header does not know what it
  // is — it stays presentation-only and reads no store.
  children?: ReactNode;
  // (F4-F) Practice mode. `practiceActive` = the data on screen IS the practice
  // set (some boxes deliberately modified): the provenance badge then says so
  // and never reads "Measured" (Immutable Rule #6). `practiceRequested` drives
  // the toggle's pressed state (it leads `practiceActive` by one data load).
  // The toggle is rendered only when `onTogglePractice` is passed (nuScenes).
  practiceActive?: boolean;
  practiceRequested?: boolean;
  onTogglePractice?: () => void;
  // (F5) A control placed after the provenance badge (the page passes the
  // Review | Evaluate switch on nuScenes). Like `children`, the Header does not
  // know what it is.
  modeSwitch?: ReactNode;
};

// The datasets OFFERED in the bar. (2026-11-29) COCO — the MVP's estimated-3D
// mode — is hidden: its parser, estimator, tests and sample data are all kept
// and the page can still render it, but it is not listed, so nothing on screen
// leads to it. With a single entry there is nothing to choose, and the bar
// shows the dataset's name as plain text rather than a one-button control.
// Listing `{ id: 'coco', label: 'COCO' }` here again brings the switcher back.
const DATASETS: { id: DatasetId; label: string }[] = [
  { id: 'nuscenes', label: 'nuScenes' },
];

export function Header({
  frameIndex,
  frameCount,
  hideFrameMeta = false,
  detectionCount,
  datasetId,
  onSelectDataset,
  source,
  children,
  practiceActive = false,
  practiceRequested = false,
  onTogglePractice,
  modeSwitch,
}: HeaderProps) {
  const t = useTr();
  const datasetLabel = DATASETS.find((d) => d.id === datasetId)?.label;
  const measured = source === 'nuscenes-measured';
  // Only render a badge when we know the provenance.
  const badge = practiceActive
    ? {
        // The LiDAR and the photos are still measured, but the BOXES on screen
        // are not the dataset's annotations any more — say that, in the amber
        // used for "not the real thing".
        text: 'Practice · labels modified',
        // (F5) With the mode switch in the bar, the full text no longer fits
        // one line below 1280px. The short form still says the one thing that
        // matters there — this is NOT "Measured"; the tooltip has the rest.
        shortText: 'Practice',
        className: 'bg-amber-500/15 text-amber-300 ring-amber-500/40',
        title: t(
          'Practice set — some boxes were deliberately changed. These are NOT the original nuScenes annotations.',
          '연습용 데이터입니다. 박스 몇 개를 일부러 바꿨습니다. nuScenes의 원래 라벨이 아닙니다.',
        ),
      }
    : source
    ? {
        text: measured ? 'Measured' : 'Estimated',
        shortText: undefined,
        // Measured = real sensor 3D (emerald); Estimated = inferred from 2D (amber).
        className: measured
          ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30'
          : 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
        title: measured
          ? t('Measured 3D — real nuScenes sensor annotations', '실측 3D — nuScenes가 실제 센서 데이터로 만든 라벨입니다')
          : t('Estimated 3D — inferred from 2D bounding boxes', '추정 3D — 2D 박스에서 어림한 값입니다'),
      }
    : null;

  return (
    // (F3) A flush app bar across the top of the workspace (not a floating card).
    <header className="flex items-center justify-between flex-wrap gap-x-4 gap-y-2 h-full bg-zinc-900 border-b border-zinc-800 px-4 py-2">
      {/* (F5) flex-wrap: with the mode switch this group is wider than a phone
          screen (500px at 390px wide) and pushed the page sideways. On the
          supported desktop widths (≥ 1024px) it still fits one line, so nothing
          wraps there (Edge_F#5 Case 4). */}
      <div className="flex items-center flex-wrap gap-x-3 gap-y-1.5">
        {/* Hidden below 1280px on the fixed (lg) layout: with three mode buttons
            and a four-digit box total the bar no longer fits one line there, and
            its slot has a fixed height, so a wrapped line painted over the filter
            bar (measured at 1024px: wraps; at 1040px: wraps once the reviewed
            count has four digits). Of the things that could yield, only the
            name frees enough room for the widest case — every box reviewed plus
            the "Not saved" warning (42px to spare at 1024px; 119px since the
            dataset switcher gave way to the dataset's name). Below lg the bar
            may wrap, so the name is shown again. The page title still carries it.
            (F8) On the practice set the badge is about 92px wider ("Practice ·
            labels modified"), and the bar wrapped at 1280–1320px: the name then
            comes back at 1400px instead of 1280px.
            (F13) In Review (where the Practice toggle is) the name comes back
            only from 1600px: the guide link "가이드" / "Guide" next to Practice
            is 21–25px wider than the "?" it replaced, and the Review bar wrapped
            at 1280 / 1400 / 1440 / 1536px in its widest states. The name gives
            about 140px; the user chose this over showing fewer counts
            (2026-12-04). Evaluate and Explore keep the name from 1280px. */}
        <span
          className={`text-sm font-semibold text-zinc-100 tracking-tight lg:hidden ${
            onTogglePractice ? 'min-[1600px]:inline' : 'xl:inline'
          }`}
        >
          AI Detection Viewer
        </span>

        {DATASETS.length > 1 ? (
          // Dataset switcher (segmented control) — only when there is a choice.
          <div
            role="group"
            aria-label="Dataset"
            className="flex items-center rounded-md bg-zinc-800 p-0.5"
          >
            {DATASETS.map((d) => {
              const active = d.id === datasetId;
              return (
                <button
                  key={d.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectDataset(d.id)}
                  className={[
                    'px-2.5 py-1 text-xs rounded transition-colors',
                    active
                      ? 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/40'
                      : 'text-zinc-400 hover:text-zinc-200',
                  ].join(' ')}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        ) : (
          // One dataset: its name, not a control. It still says what the
          // provenance badge next to it is about ("nuScenes · Measured").
          datasetLabel && (
            // (F14) Hidden on the fixed layout below 1280 px, and in Review (where the Practice
            // toggle is) below 1400 px — the same pattern as the app title above. The fourth
            // mode button (Stream, 58 px) made three bars wrap, all found by the regression:
            // the widest Review bar at 1024–1040 px (fix-usage-2 A-28 / A-29), the practice bar
            // at 1280 px (F8 `e.js`), and Evaluate with 3D results on screen at 1024 px (F13
            // `edge.js` E-05). The name is 51 px + a 12 px gap, and the badge next to it still
            // says which data this is in its tooltip ("… nuScenes …").
            <span
              title="Dataset"
              className={`text-xs font-medium text-zinc-300 lg:hidden ${
                onTogglePractice ? 'min-[1400px]:inline' : 'xl:inline'
              }`}
            >
              {datasetLabel}
            </span>
          )
        )}

        {badge && (
          <span
            title={badge.title}
            className={`text-[10px] font-medium uppercase tracking-wide px-2 py-0.5 rounded ring-1 ring-inset ${badge.className}`}
          >
            {badge.shortText ? (
              <>
                <span className="xl:hidden">{badge.shortText}</span>
                <span className="hidden xl:inline">{badge.text}</span>
              </>
            ) : (
              badge.text
            )}
          </span>
        )}

        {modeSwitch}

        {onTogglePractice && (
          <button
            type="button"
            aria-pressed={practiceRequested}
            title={t(
              'Practice set: the same scene with a few boxes deliberately made wrong, to practise catching errors. Reviews are kept separately.',
              '연습용 데이터: 같은 장면에서 박스 몇 개를 일부러 틀리게 만들어 오류 찾기를 연습합니다. 검수 기록은 따로 저장됩니다.',
            )}
            onClick={(e) => {
              onTogglePractice();
              if (e.detail > 0) e.currentTarget.blur();
            }}
            className={[
              'inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-[11px] transition-colors',
              practiceRequested
                ? 'bg-amber-400 text-zinc-950 font-semibold hover:bg-amber-300'
                : 'text-zinc-400 ring-1 ring-inset ring-zinc-700 hover:text-zinc-200 hover:ring-zinc-500',
            ].join(' ')}
          >
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full ${practiceRequested ? 'bg-zinc-950' : 'bg-zinc-600'}`}
            />
            Practice
          </button>
        )}

        {/* (F13) The guide link ("Guide" / "가이드") sits with the controls on
            the left — after Practice in Review, after the mode switch
            elsewhere, also while loading. It was first a "?" at the right end
            of the bar, where the user did not find it (2026-12-04). */}
        <GuideLink />
      </div>

      {/* (F3) The header is also shown while loading / on error (so a dataset
          switcher, when there is one, stays usable); there is no frame meta to
          show then. */}
      <div className="flex items-center flex-wrap gap-x-3.5 gap-y-1">
        {frameCount > 0 && (
          <>
            {!hideFrameMeta && (
            <span className="text-xs text-zinc-400 tabular-nums">
              Frame {frameIndex}/{frameCount}
              {/* (F4) With the review progress next to it, the bar does not fit
                  one line below 1280px: the box count yields (it is also the
                  "OBJECTS n" title of the list). Without review content it stays. */}
              <span className={children ? 'hidden xl:inline' : undefined}>
                {' '}
                {/* nuScenes boxes are labels a person drew, not what a model
                    detected — "detections" is kept for COCO, whose boxes are
                    model output (usage finding #2). */}
                · {detectionCount} {datasetId === 'coco' ? 'detections' : 'boxes'}
              </span>
            </span>
            )}
            {/* (F4) Review progress / actions for datasets that are reviewed. */}
            {children && (
              <>
                {!hideFrameMeta && <span aria-hidden="true" className="hidden lg:block w-px h-5 bg-zinc-800" />}
                {children}
              </>
            )}
          </>
        )}
      </div>
    </header>
  );
}
