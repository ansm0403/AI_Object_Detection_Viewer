'use client';

import type { MouseEvent, ReactNode } from 'react';
import {
  NOTE_MAX_LENGTH,
  REJECT_REASONS,
  SHORTCUT_KEYS,
  type RejectReason,
  type ReviewBlock,
  type ReviewRecord,
  type Verdict,
  queueDoneText,
} from '@/lib/review';
import { EvidenceStrip, type BoxEvidence } from './EvidenceStrip';
import { REJECT_REASON_LABELS, REVIEW_BLOCK_MESSAGES, VERDICT_LABELS } from './labels';
import { useLang, useTr } from '@/components/language';

type Props = {
  /** The review of the selected box in the current frame, if it has one. */
  record: ReviewRecord | undefined;
  /** Why a verdict cannot be given right now; `null` = it can. */
  blocked: ReviewBlock | null;
  /** Dataset facts about the selected box; `null` when no box is selected. */
  evidence: BoxEvidence | null;
  onVerdict: (verdict: Verdict) => void;
  onClear: () => void;
  /**
   * True when the queue (this frame's visible boxes) has no unreviewed box
   * left. The panel then offers the jump to the next unfinished frame.
   */
  queueDone: boolean;
  /** Jump to the next frame with unreviewed boxes; absent when there is none. */
  onNextFrame?: () => void;
  /**
   * Unreviewed boxes that exist but are not reachable right now because the
   * filters hide them. Only shown when the queue is done and there is no frame
   * to jump to — so the panel never claims "all done" while boxes remain.
   */
  hiddenUnreviewed: number;
  /**
   * Unreviewed boxes of THIS frame that the filters hide. With a frame to jump
   * to, the green line then says the list is done, not the frame (finding #21).
   */
  hiddenInFrame?: number;
  /**
   * (F8) The way into the top-view editor for the selected box. Absent on data
   * whose boxes cannot be edited. `edited`: the box already carries an edit.
   * The button is disabled by the same conditions that block a verdict.
   */
  edit?: { edited: boolean; onEdit: () => void };
};

/**
 * Verdict buttons for the selected box (F4). Sits at the top of the details
 * panel, OUTSIDE its scroll area, so the buttons never scroll away.
 *
 * Controlled and stateless: which box it acts on is decided by the page from
 * `selectedFrameId` + `selectedObjectId` (Immutable Rule #2) — this component
 * only reports clicks. The reject reasons and the note are `ReviewReasons`
 * (below), which the page puts at the top of the panel's scrolling area.
 */
export function ReviewControls({
  record,
  blocked,
  evidence,
  onVerdict,
  onClear,
  queueDone,
  onNextFrame,
  hiddenUnreviewed,
  hiddenInFrame = 0,
  edit,
}: Props) {
  const lang = useLang();
  const t = useTr();
  const verdict = record?.verdict;
  const disabled = blocked !== null;
  const needsReason = verdict === 'rejected' && record?.reasons.length === 0;

  return (
    <div className="shrink-0 flex flex-col gap-2 px-3 py-2 border-b border-zinc-800">
      <EvidenceStrip evidence={evidence} />
      <div className="flex gap-2">
        <VerdictButton
          tone="approve"
          active={verdict === 'approved'}
          dimmed={verdict !== undefined && verdict !== 'approved'}
          disabled={disabled}
          shortcut={SHORTCUT_KEYS.approve}
          onClick={() => onVerdict('approved')}
        >
          <span aria-hidden="true">✓</span>
          {verdict === 'approved' ? 'Approved' : 'Approve'}
        </VerdictButton>
        <VerdictButton
          tone="reject"
          active={verdict === 'rejected'}
          dimmed={verdict !== undefined && verdict !== 'rejected'}
          disabled={disabled}
          shortcut={SHORTCUT_KEYS.reject}
          onClick={() => onVerdict('rejected')}
        >
          <span aria-hidden="true">✕</span>
          {verdict === 'rejected' ? 'Rejected' : 'Reject'}
        </VerdictButton>
        <VerdictButton
          tone="unsure"
          active={verdict === 'unsure'}
          dimmed={verdict !== undefined && verdict !== 'unsure'}
          disabled={disabled}
          shortcut={SHORTCUT_KEYS.unsure}
          title={t('Looked at it, but this view cannot settle it', '봤지만 이 화면만으로는 판단할 수 없습니다')}
          onClick={() => onVerdict('unsure')}
        >
          Unsure
        </VerdictButton>
      </div>

      {/* (usage finding #16) The reject reasons and the note are no longer
          here: they are `ReviewReasons` below, placed by the page at the top
          of the panel's SCROLLING area. */}
      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 min-h-4">
        <span className="flex items-center gap-2 min-w-0">
          {blocked ? (
            <span>{REVIEW_BLOCK_MESSAGES[blocked][lang]}</span>
          ) : (
            <span className={needsReason ? 'text-amber-300/90' : ''}>
              {verdict
                ? needsReason
                  ? t('Rejected · add a reason', '이유를 고르세요')
                  : VERDICT_LABELS[verdict]
                : t('Not reviewed', '아직 검수하지 않았습니다')}
            </span>
          )}
          {/* (F8) Any box that can be judged can be edited — not only a rejected
              one. An edit never changes the verdict. */}
          {edit && !blocked && (
            <button
              type="button"
              aria-keyshortcuts={SHORTCUT_KEYS.edit}
              title={
                edit.edited
                  ? t(
                      'This box has been edited. Open it in the top view to change or revert the edit.',
                      '고친 박스입니다. 편집 화면에서 다시 고치거나 되돌릴 수 있습니다.',
                    )
                  : t(
                      'Change this box in the top view: position, size, heading; height by number',
                      '편집 화면에서 이 박스의 위치, 크기, 방향을 고칩니다.',
                    )
              }
              onClick={(e) => {
                edit.onEdit();
                blurAfterMouseClick(e);
              }}
              className={[
                'shrink-0 inline-flex items-center gap-1 h-5 px-1.5 rounded border text-[11px] whitespace-nowrap transition-colors',
                edit.edited
                  ? 'border-amber-400/45 text-amber-200 hover:border-amber-300/70'
                  : 'border-sky-400/45 text-sky-200 hover:border-sky-300/70 hover:bg-sky-500/10',
              ].join(' ')}
            >
              <span aria-hidden="true">✎</span>
              {edit.edited ? 'Edited · edit' : 'Edit box'}
              <Kbd>{SHORTCUT_KEYS.edit}</Kbd>
            </button>
          )}
        </span>
        <span className="flex items-center gap-2.5 shrink-0">
          <KeyHint keys={SHORTCUT_KEYS.previous}>prev</KeyHint>
          <KeyHint keys={SHORTCUT_KEYS.next}>next</KeyHint>
          {verdict && !blocked && (
            <button
              type="button"
              onClick={(e) => {
                onClear();
                blurAfterMouseClick(e);
              }}
              className="inline-flex items-center gap-1 hover:text-zinc-200"
            >
              <Kbd>{SHORTCUT_KEYS.clear}</Kbd>
              clear
            </button>
          )}
        </span>
      </div>

      {queueDone && (
        <div className="flex items-center justify-between gap-2 rounded-md bg-emerald-400/10 px-2.5 py-1.5 text-[11px] text-emerald-200 ring-1 ring-inset ring-emerald-400/25">
          <span>
            {queueDoneText(
              {
                hasNextFrame: onNextFrame !== undefined,
                hiddenInFrame,
                hiddenInScene: hiddenUnreviewed,
              },
              lang,
            )}
          </span>
          {onNextFrame && (
            <button
              type="button"
              onClick={(e) => {
                onNextFrame();
                blurAfterMouseClick(e);
              }}
              className="inline-flex items-center gap-1.5 font-semibold hover:text-white"
            >
              Next frame
              <Kbd>{SHORTCUT_KEYS.nextFrame}</Kbd>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

type ReasonsProps = {
  /** The review of the selected box in the current frame, if it has one. */
  record: ReviewRecord | undefined;
  /** Why a verdict cannot be given right now; `null` = it can. */
  blocked: ReviewBlock | null;
  onToggleReason: (reason: RejectReason) => void;
  onNote: (note: string) => void;
};

/**
 * (usage finding #16) The reject reasons (for a rejected box) and the note
 * (for a rejected or unsure box). Until this round they were part of
 * `ReviewControls`, i.e. pinned above the panel's scrolling area — and on a
 * 1536×700 window they used all of the panel's height: the scrolling area of a
 * rejected box was 0 px tall, so its "Selected" facts could not be reached at
 * all (measured; 32 px at 1280×720).
 *
 * Now they are the first thing INSIDE the scrolling area. What is on screen
 * right after a reject is the same — the verdict buttons, the status line, the
 * reasons, the note — and scrolling down reaches the facts. The number keys
 * 1 – 6 toggle a reason wherever the chips are.
 *
 * Renders nothing for a box that is not rejected or unsure. Stateless.
 */
export function ReviewReasons({ record, blocked, onToggleReason, onNote }: ReasonsProps) {
  const t = useTr();
  const verdict = record?.verdict;
  const disabled = blocked !== null;
  const showReasons = verdict === 'rejected';
  const showNote = verdict === 'rejected' || verdict === 'unsure';
  if (!showReasons && !showNote) return null;
  return (
    // Paddings and gaps are measured, not chosen: two rows of chips and the
    // note are 93 px with these, and the scrolling area of the 1536×700 window
    // is 97 px.
    <div data-part="review-reasons" className="flex flex-col gap-1 px-3 py-1 border-b border-zinc-800">
      {showReasons && (
        <div role="group" aria-label="Reject reasons" className="flex flex-wrap gap-x-1.5 gap-y-1">
          {REJECT_REASONS.map((reason, index) => {
            const on = record?.reasons.includes(reason) ?? false;
            return (
              <button
                key={reason}
                type="button"
                aria-pressed={on}
                disabled={disabled}
                onClick={(e) => {
                  onToggleReason(reason);
                  blurAfterMouseClick(e);
                }}
                className={[
                  'h-6 pl-1.5 pr-2.5 rounded-full text-[11px] inline-flex items-center gap-1.5 transition-colors',
                  'disabled:opacity-40 disabled:cursor-not-allowed',
                  on
                    ? 'bg-rose-400/15 text-rose-300 ring-1 ring-inset ring-rose-400/55'
                    : 'text-zinc-400 ring-1 ring-inset ring-zinc-700 hover:text-zinc-200 hover:ring-zinc-500',
                ].join(' ')}
              >
                {/* The number key that toggles this reason. */}
                <span aria-hidden="true" className="font-mono text-[10px] font-semibold opacity-60 w-3 text-center">
                  {index + 1}
                </span>
                {REJECT_REASON_LABELS[reason]}
              </button>
            );
          })}
        </div>
      )}

      {showNote && (
        <input
          type="text"
          aria-label="Review note"
          placeholder={t('Note (optional)', '메모 (선택)')}
          value={record?.note ?? ''}
          maxLength={NOTE_MAX_LENGTH}
          disabled={disabled}
          onChange={(e) => onNote(e.target.value)}
          // Enter / Escape hand the keyboard back to the shortcuts.
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
          }}
          className="h-7 w-full rounded-md bg-zinc-950 px-2.5 text-xs text-zinc-200 placeholder:text-zinc-600 ring-1 ring-inset ring-zinc-800 focus:outline-none focus:ring-sky-400/60 disabled:opacity-40"
        />
      )}
    </div>
  );
}

/**
 * A verdict advances the selection to the next box. A button clicked with the
 * mouse keeps keyboard focus, so a later Space / Enter would "click" it again —
 * silently giving the SAME verdict to the next box, one nobody looked at. So a
 * mouse click drops focus. A keyboard activation (`detail === 0`) keeps it:
 * that user is deliberately operating the button.
 */
function blurAfterMouseClick(e: MouseEvent<HTMLButtonElement>) {
  if (e.detail > 0) e.currentTarget.blur();
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-[3px] border border-current font-mono text-[10px] font-semibold leading-none opacity-70">
      {children}
    </kbd>
  );
}

function KeyHint({ keys, children }: { keys: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Kbd>{keys}</Kbd>
      {children}
    </span>
  );
}

const TONES = {
  approve: {
    idle: 'bg-emerald-400/10 text-emerald-300 ring-1 ring-inset ring-emerald-400/40 hover:bg-emerald-400/20',
    active: 'bg-emerald-400 text-zinc-950',
  },
  reject: {
    idle: 'bg-rose-400/10 text-rose-300 ring-1 ring-inset ring-rose-400/40 hover:bg-rose-400/20',
    active: 'bg-rose-400 text-zinc-950',
  },
  unsure: {
    idle: 'bg-zinc-800 text-zinc-300 ring-1 ring-inset ring-zinc-700 hover:bg-zinc-700',
    active: 'bg-zinc-300 text-zinc-950',
  },
} as const;

function VerdictButton({
  tone,
  active,
  dimmed,
  disabled,
  shortcut,
  title,
  onClick,
  children,
}: {
  tone: keyof typeof TONES;
  active: boolean;
  /** Another verdict is set — still clickable (to change it), shown quieter. */
  dimmed: boolean;
  disabled: boolean;
  shortcut: string;
  title?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-keyshortcuts={shortcut}
      disabled={disabled}
      title={title}
      onClick={(e) => {
        onClick();
        blurAfterMouseClick(e);
      }}
      className={[
        'h-8 rounded-md text-[13px] font-semibold inline-flex items-center justify-center gap-1.5',
        'transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
        // Approve / Reject share the width; Unsure is the narrower third option.
        tone === 'unsure' ? 'px-2.5 font-medium' : 'flex-1',
        active ? TONES[tone].active : TONES[tone].idle,
        dimmed && !disabled ? 'opacity-60 hover:opacity-100' : '',
      ].join(' ')}
    >
      {children}
      <Kbd>{shortcut}</Kbd>
    </button>
  );
}
