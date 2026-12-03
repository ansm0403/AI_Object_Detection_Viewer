'use client';

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { REJECTED_TITLE, REJECTED_TITLE_KO, type ResultDialogModel } from '@/lib/nuscenes/results';
import { useTr } from '@/components/language';

/** A file that was read and cannot be used: what the dialog shows of it. */
export type RejectedFile = {
  fileName: string;
  /** "3.1 MB" */
  fileSize: string;
  /** Why (one sentence, from `describeRejection`). */
  message: string;
  /** What the upload DOES accept (`describeAccepted`). */
  accepts: string;
};

type Props = {
  /** A file that was read and can be used: the question. `null` → no question. */
  confirm: ResultDialogModel | null;
  /** A file that was read and cannot be used. `null` → none. */
  rejected: RejectedFile | null;
  onUse: () => void;
  onCancel: () => void;
  onDismiss: () => void;
};

/** How long clicks are swallowed after a dialog was closed with the pointer. */
const SHIELD_MS = 400;

/**
 * (F10 step C) The two dialogs of the upload.
 *
 *  - "Use these 3D results?" — after a file was read and before anything on
 *    screen changes: what the file holds, how much of it this app can use, what
 *    is odd about it. An upload can replace results that are being looked at,
 *    so it is never applied on selection (the same reasoning as `ImportDialog`).
 *  - "This file cannot be used" — the reason, and what would work.
 *
 * Presentation only: every sentence and number arrives in `confirm` /
 * `rejected` (built by `lib/nuscenes/results/dialog-text`, tested there).
 *
 * Keyboard: while a dialog is open the keys are its own. Escape closes it and
 * goes no further — it must not also drop the selection behind it — and no key
 * reaches the window-level shortcuts (a stray "J" must not move the list).
 *
 * The click shield: "Use these results" closes the dialog at once, so the
 * second click of a double click would land on whatever was BEHIND the button
 * — the 3D view, where a click selects or deselects a box. For 0.4 s after a
 * dialog was closed by pointer an invisible layer takes the clicks (the lesson
 * of the import dialog, Edge_usage-fixes Case 1).
 */
export function ResultFileDialogs({ confirm, rejected, onUse, onCancel, onDismiss }: Props) {
  const t = useTr();
  const [shield, setShield] = useState(false);
  useEffect(() => {
    if (!shield) return;
    const timer = setTimeout(() => setShield(false), SHIELD_MS);
    return () => clearTimeout(timer);
  }, [shield]);

  /**
   * Run `action`, and — when the click came from the pointer — raise the
   * shield. A click made with Enter or Space has `detail` 0: no second click
   * can follow it.
   */
  const closing = (action: () => void) => (event: MouseEvent) => {
    if (event.detail > 0) setShield(true);
    action();
  };

  if (confirm) {
    return (
      <Frame title={confirm.title} onEscape={onCancel} onBackdrop={() => { setShield(true); onCancel(); }}>
        <FileLine name={confirm.fileName} facts={confirm.fileFacts} />
        <p data-part="file-kind" className="mt-0.5 text-[11px] leading-4 text-zinc-400">
          {confirm.kind}
        </p>

        <dl className="mt-3 grid grid-cols-[auto_auto_1fr] gap-x-3 gap-y-1.5 text-xs leading-4 tabular-nums">
          {confirm.rows.map((row) => (
            <Row key={row.term} {...row} />
          ))}
        </dl>

        {confirm.notices.map((notice) => (
          <p
            key={notice.part}
            data-part={`notice-${notice.part}`}
            data-tone={notice.tone}
            className={`mt-3 rounded-md px-3 py-2 text-[11px] leading-4 ring-1 ring-inset ${
              notice.tone === 'warn'
                ? 'bg-amber-400/10 text-amber-100 ring-amber-400/35'
                : 'bg-sky-400/10 text-sky-100 ring-sky-400/35'
            }`}
          >
            {notice.text}
          </p>
        ))}

        {confirm.replaces && (
          <p data-part="replaces" className="mt-3 break-words text-[11px] leading-4 text-zinc-300">
            {confirm.replaces}
          </p>
        )}
        <p data-part="kept" className="mt-2 text-[11px] leading-4 text-zinc-500">
          {confirm.kept}
        </p>

        <Buttons>
          <button
            type="button"
            onClick={closing(onCancel)}
            className="h-7 rounded-md px-3.5 text-xs text-zinc-300 ring-1 ring-inset ring-zinc-700 hover:text-zinc-100 hover:ring-zinc-500"
          >
            {confirm.cancel}
          </button>
          <button
            type="button"
            autoFocus
            onClick={closing(onUse)}
            className="h-7 rounded-md bg-sky-500 px-3.5 text-xs font-semibold text-sky-950 hover:bg-sky-400"
          >
            {confirm.confirm}
          </button>
        </Buttons>
      </Frame>
    );
  }

  if (rejected) {
    return (
      <Frame title={t(REJECTED_TITLE, REJECTED_TITLE_KO)} onEscape={onDismiss} onBackdrop={() => { setShield(true); onDismiss(); }}>
        <FileLine name={rejected.fileName} facts={rejected.fileSize} />
        <p
          role="alert"
          className="mt-3 rounded-md bg-rose-500/10 px-3 py-2 text-xs leading-[18px] text-rose-100 ring-1 ring-inset ring-rose-500/35"
        >
          {rejected.message}
        </p>
        <p data-part="accepts" className="mt-3 text-[11px] leading-4 text-zinc-400">
          <span className="font-semibold text-zinc-200">{t('What this accepts.', '받을 수 있는 파일:')}</span> {rejected.accepts}
        </p>
        <Buttons>
          <button
            type="button"
            autoFocus
            onClick={closing(onDismiss)}
            className="h-7 rounded-md bg-sky-500 px-3.5 text-xs font-semibold text-sky-950 hover:bg-sky-400"
          >
            Close
          </button>
        </Buttons>
      </Frame>
    );
  }

  // Nothing to ask: only the shield, for the moment after a dialog closed.
  return shield ? <div aria-hidden="true" data-part="click-shield" className="fixed inset-0 z-50" /> : null;
}

/** The backdrop, the panel and the keys — what both dialogs share. */
function Frame({
  title,
  onEscape,
  onBackdrop,
  children,
}: {
  title: string;
  onEscape: () => void;
  onBackdrop: () => void;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onEscape();
      // Tab stays INSIDE the dialog. Without this the focus walked out to the
      // buttons behind the backdrop, and Enter then pressed one of them — the
      // mode switch, under an open question (found with a probe, Edge_F#10
      // Case 18). From the last button it goes to the first, and back.
      if (event.key === 'Tab') {
        const buttons = [...(panelRef.current?.querySelectorAll<HTMLElement>('button') ?? [])];
        if (buttons.length > 0) {
          const at = buttons.indexOf(document.activeElement as HTMLElement);
          const next = event.shiftKey
            ? buttons[at <= 0 ? buttons.length - 1 : at - 1]
            : buttons[at === -1 || at === buttons.length - 1 ? 0 : at + 1];
          event.preventDefault();
          next.focus();
        }
      }
      // The keyboard is the dialog's: nothing reaches the window-level
      // shortcuts. Enter / Space keep their default on the focused button.
      event.stopPropagation();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onEscape]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onBackdrop();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-part="result-dialog"
        className="flex max-h-full w-[560px] max-w-full flex-col rounded-lg bg-zinc-900 text-zinc-200 shadow-2xl shadow-black/60 ring-1 ring-zinc-700"
      >
        <div className="min-h-0 overflow-y-auto px-5 pb-1 pt-4">
          <h2 className="text-sm font-semibold text-zinc-100">{title}</h2>
          {children}
        </div>
      </div>
    </div>
  );
}

function FileLine({ name, facts }: { name: string; facts: string }) {
  return (
    <p data-part="file-line" className="mt-2.5 text-xs leading-4">
      <span className="break-all font-mono font-semibold text-zinc-100">{name}</span>{' '}
      <span className="whitespace-nowrap text-zinc-400">· {facts}</span>
    </p>
  );
}

function Row({ term, value, note, tone }: { term: string; value: string; note: string; tone?: 'strong' | 'warn' }) {
  return (
    <>
      <dt className={`whitespace-nowrap ${tone === 'warn' ? 'text-amber-300' : 'text-zinc-400'}`}>{term}</dt>
      <dd
        data-row={term}
        className={`whitespace-nowrap text-right font-semibold ${tone === 'warn' ? 'text-amber-300' : 'text-zinc-100'}`}
      >
        {value}
      </dd>
      <dd data-row-note={term} className={`min-w-0 text-[11px] ${tone === 'warn' ? 'text-amber-300/85' : 'text-zinc-400'}`}>
        {note}
      </dd>
    </>
  );
}

/** The button row. Sticky at the bottom of the scrolling body, so it is reachable in a short window. */
function Buttons({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 -mx-5 mt-3 flex justify-end gap-2 bg-zinc-900 px-5 pb-3 pt-3">{children}</div>
  );
}
