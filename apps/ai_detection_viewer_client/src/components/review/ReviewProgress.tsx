'use client';

import { describeProgress, type ReviewCounts } from '@/lib/review';
import { useLang, useTr } from '@/components/language';

type Props = {
  counts: ReviewCounts;
  /**
   * True when the browser refused to store the reviews (storage blocked or
   * full). They still work for this visit but will be gone after a reload, so
   * the bar says so instead of letting the reviewer find out later.
   */
  notSaved?: boolean;
  /**
   * (F8) Boxes of the scene on screen that carry an edit. Shown from 1440px
   * and always in the tooltip. 0 / absent → nothing is shown.
   */
  edited?: number;
  /**
   * The other half of the top bar is wider than usual: the practice badge
   * ("Practice · labels modified") takes about 92px more than "Measured". Some
   * of the counts then appear later, so the bar still fits on one line.
   */
  tight?: boolean;
  /**
   * (F8) Go to the next rejected box, in whatever frame or scene it is. With
   * it, the "N rejected" count is a button; absent (nothing rejected anywhere,
   * or none that the filters show) it is plain text.
   *
   * The count itself is of the scene on screen (like the rest of the bar); the
   * walk covers every scene, so the button also works at "0 rejected" when
   * another scene has some. `rejectedEverywhere` is that total, for the tooltip.
   */
  onNextRejected?: () => void;
  rejectedEverywhere?: number;
  /**
   * (usage finding #24) Rejected boxes of the scene that carry no edit yet —
   * still to be corrected. Shown as "· N left" after the rejected count while
   * anything is rejected; green at 0. `rejectedLeftEverywhere`: all scenes, for
   * the tooltip. An edit does not change the verdict: a corrected box is still
   * counted as rejected, just no longer as left.
   */
  rejectedLeft?: number;
  rejectedLeftEverywhere?: number;
};

// From which width "· this scene" is shown: the whole fixed layout. Measured on
// the running app with the widest content the bar can hold (four-digit counts,
// "88 edited", "Not saved"; real annotations and practice set) at 13 widths
// from 1024 to 1536 px: one line everywhere, at least 54 px to spare
// (`docs/plan-feature/assets/fix-usage-2/checks/a.js`, A-28 / A-29). Below lg
// the bar wraps anyway and the words are in the tooltip.
const SCOPE_FROM = 'lg:inline';

/**
 * Overall review progress for the top bar (F4): reviewed / total across every
 * frame, a thin bar split by verdict, and the counts that need attention.
 * Pure presentation — the numbers come from `summarizeProgress`.
 */
export function ReviewProgress({
  counts,
  notSaved = false,
  edited = 0,
  tight = false,
  onNextRejected,
  rejectedEverywhere,
  rejectedLeft,
  rejectedLeftEverywhere,
}: Props) {
  const lang = useLang();
  const t = useTr();
  const pct = (n: number) => (counts.total > 0 ? (n / counts.total) * 100 : 0);
  // A sliver stays visible even at 1 of 583.
  const width = (n: number) => (n > 0 ? `${Math.max(pct(n), 1.5)}%` : '0%');
  // The top bar must stay on ONE line (it sits right above the filter bar),
  // so what is shown depends on the window width AND on what else is in the
  // bar. Measured on the running app over 18 widths (1024–1536px):
  //  - the two counts fit from 1280px; with the "Not saved" note from 1400px
  //    (the bar wrapped at 1280–1320px);
  //  - the "N edited" count fits from 1440px;
  //  - with the practice badge (`tight`; the Header then also holds the app
  //    name back until 1400px): the counts with "Not saved" from 1536px, and
  //    "N edited" from 1536px.
  // Whatever is not shown is in the tooltip.
  const countsFrom = !notSaved
    ? 'xl:inline'
    : tight
      ? 'min-[1536px]:inline'
      : 'min-[1400px]:inline';
  const editedFrom = tight ? 'min-[1536px]:inline' : 'min-[1440px]:inline';
  const scopeFrom = SCOPE_FROM;

  return (
    <div
      className="flex items-center gap-2 text-xs text-zinc-400 tabular-nums"
      // The two counts below are hidden under 1280px (the top bar must stay on
      // one line); the tooltip keeps them reachable there.
      title={describeProgress(counts, edited, rejectedLeft, lang)}
    >
      <span>
        Reviewed <span className="font-semibold text-zinc-100">{counts.reviewed}</span> /{' '}
        {counts.total}
        {/* The denominator is the scene on screen, not all the data: the Export
            menu next to it counts "all scenes" (usage finding #1). Shown when
            the bar has the room for it — see SCOPE_FROM. */}
        <span data-part="progress-scope" className={`hidden ${scopeFrom} text-zinc-500`}>
          {' '}
          · this scene
        </span>
      </span>
      <span
        role="progressbar"
        aria-label="Review progress"
        aria-valuemin={0}
        aria-valuemax={counts.total}
        aria-valuenow={counts.reviewed}
        // (F13) 40px, not 80px: the guide's "?" at the end of the top bar takes
        // 38px (24px + the group's gap), and the widths above were measured
        // without it. The 2026-12-04 regression found the bar wrapping at
        // 1280px with "2 edited" (F8 d) until this gave the room back.
        className="flex w-10 h-1 rounded-full bg-zinc-800 overflow-hidden"
      >
        <span className="bg-emerald-400" style={{ width: width(counts.approved) }} />
        <span className="bg-zinc-400" style={{ width: width(counts.unsure) }} />
        <span className="bg-rose-400" style={{ width: width(counts.rejected) }} />
      </span>
      {onNextRejected ? (
        // The same text, the same width: only the element changes, so the bar's
        // measured widths hold.
        <button
          type="button"
          data-part="next-rejected"
          title={t(
            `${counts.rejected} rejected in this scene${
              rejectedEverywhere !== undefined ? `, ${rejectedEverywhere} in all scenes` : ''
            }${
              rejectedLeftEverywhere !== undefined
                ? `; ${rejectedLeftEverywhere} of them not edited yet`
                : ''
            }. Click: go to the next rejected box that has no edit yet (scene, frame, then list order; boxes hidden by the filters are skipped).`,
            `이 장면에서 반려한 박스 ${counts.rejected}개${
              rejectedEverywhere !== undefined ? `, 모든 장면에서 ${rejectedEverywhere}개` : ''
            }${
              rejectedLeftEverywhere !== undefined ? `. 그중 ${rejectedLeftEverywhere}개는 아직 고치지 않았습니다` : ''
            }. 누르면 아직 고치지 않은 다음 반려 박스로 갑니다. 필터에 가려진 박스는 건너뜁니다.`,
          )}
          onClick={(event) => {
            onNextRejected();
            // A mouse click must not leave the focus here: Space / Enter would
            // jump again while the reviewer is judging the box.
            if (event.detail > 0) event.currentTarget.blur();
          }}
          className={`hidden ${countsFrom} ${
            counts.rejected > 0 ? 'text-rose-300' : 'text-zinc-400'
          } underline decoration-current/40 decoration-dotted underline-offset-2 hover:decoration-solid hover:text-rose-200`}
        >
          {counts.rejected} rejected
        </button>
      ) : (
        <span className={`hidden ${countsFrom} ${counts.rejected > 0 ? 'text-rose-300' : 'text-zinc-600'}`}>
          {counts.rejected} rejected
        </span>
      )}
      {/* (#24) Its own element, right after the count (a space, not the bar's
          gap): the count's text and width stay what they were. */}
      {rejectedLeft !== undefined && counts.rejected > 0 && (
        <span
          data-part="rejected-left"
          title={t(
            `${rejectedLeft} of the ${counts.rejected} rejected boxes of this scene have no edit yet. A box counts as done once it carries an edit; its verdict stays rejected.`,
            `반려한 박스 ${counts.rejected}개 중 ${rejectedLeft}개를 아직 고치지 않았습니다(이 장면). 고치면 이 숫자에서 빠지고, 판정은 반려로 남습니다.`,
          )}
          className={`hidden ${countsFrom} -ml-1 ${rejectedLeft === 0 ? 'text-emerald-300' : 'text-zinc-400'}`}
        >
          · {rejectedLeft} left
        </span>
      )}
      <span className={`hidden ${countsFrom} ${counts.unsure > 0 ? 'text-zinc-300' : 'text-zinc-600'}`}>
        {counts.unsure} unsure
      </span>
      {edited > 0 && (
        <span data-part="edited-count" className={`hidden ${editedFrom} text-amber-300`}>
          {edited} edited
        </span>
      )}
      {notSaved && (
        <span
          role="status"
          title={t(
            'This browser is not storing the reviews and box edits (storage is blocked or full). They will be lost when the page is reloaded — export them to keep a copy.',
            '이 브라우저가 검수 기록과 고친 박스를 저장하지 못하고 있습니다(저장이 막혔거나 가득 찼습니다). 새로 고치면 사라집니다. Export로 내보내 두세요.',
          )}
          className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-500/40"
        >
          Not saved
        </span>
      )}
    </div>
  );
}
