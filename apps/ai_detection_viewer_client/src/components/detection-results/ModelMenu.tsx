'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RESULT_KEPT, SYNTHETIC_RESULT, formatFileSize } from '@/lib/nuscenes/results';
import type { UploadState } from './useDetectionResults';

type Props = {
  /** The shipped 2D model: its name ("yolov8n"), or undefined when its predictions are unavailable. */
  shippedName?: string;
  /** One line about it: "camera detector · boxes on the 6 photos · 404 frames". */
  shippedDetail: string;
  /** The uploaded 3D results, or `null`. */
  uploaded: { fileName: string; coverage: string; synthetic: boolean } | null;
  /** Which of the two Evaluate is showing. */
  active: 'shipped' | 'uploaded';
  onSelect: (which: 'shipped' | 'uploaded') => void;
  upload: UploadState;
  /** A file was chosen in the file picker. */
  onFile: (file: File) => void;
  onRemove: () => void;
  /** Close the message about a rejected file. */
  onDismiss: () => void;
};

const TAG = 'rounded-[3px] px-1 text-[9px] font-semibold leading-[14px] tracking-wider ring-1 ring-inset';
const tag = (text: string, tone: 'sky' | 'zinc' | 'amber', title?: string): ReactNode => (
  <span
    title={title}
    className={`${TAG} ${
      tone === 'sky'
        ? 'text-sky-300 ring-sky-400/40'
        : tone === 'amber'
          ? 'text-amber-300 ring-amber-400/40'
          : 'text-zinc-400 ring-zinc-600'
    }`}
  >
    {text}
  </span>
);

/**
 * (F10) The model chip of Evaluate's top bar, as a menu: WHICH model's answers
 * are on screen (the shipped camera detector, or a 3D result that was
 * uploaded), and the way in for such a result.
 *
 * A menu on the chip rather than a fourth mode: the chip already says "this is
 * the model", there is room for it at 1024 px, and no other mode has to learn
 * about a new one.
 *
 * Keyboard: while the menu is open it owns the keys, like the Export menu —
 * Escape closes it and goes no further (it must not also drop the selection),
 * and a stray "J" does not move the list behind it.
 */
export function ModelMenu({
  shippedName,
  shippedDetail,
  uploaded,
  active,
  onSelect,
  upload,
  onFile,
  onRemove,
  onDismiss,
}: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // A rejected file must be SEEN: the picker closed the menu, so it opens again
  // on the message. (State adjusted while rendering — the pattern for
  // "something changed in the props, follow it once".)
  const rejected = upload.status === 'rejected' ? upload : null;
  const [shownRejection, setShownRejection] = useState<typeof rejected>(null);
  if (rejected !== shownRejection) {
    setShownRejection(rejected);
    if (rejected) setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
      event.stopPropagation();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const reading = upload.status === 'reading' ? upload : null;
  const showingUpload = active === 'uploaded' && uploaded !== null;
  const chipName = showingUpload ? uploaded.fileName : (shippedName ?? 'camera detector');

  const row =
    'w-full flex items-start gap-2 rounded px-2.5 py-1.5 text-left hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed';
  const radio = (on: boolean) => (
    <span
      aria-hidden="true"
      className={`mt-[3px] inline-flex h-[11px] w-[11px] shrink-0 items-center justify-center rounded-full ring-[1.5px] ring-inset ${on ? 'ring-sky-400' : 'ring-zinc-500'}`}
    >
      {on && <span className="h-[5px] w-[5px] rounded-full bg-sky-400" />}
    </span>
  );

  return (
    // title="": the bar around the chip carries a long tooltip about the
    // numbers; it must not pop up over the menu.
    <div ref={rootRef} className="relative" title="">
      <button
        type="button"
        data-part="model-menu"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Model: ${chipName}`}
        title={
          showingUpload
            ? 'Uploaded 3D detection results are on screen. Click to switch back to the shipped camera detector, or to upload another file.'
            : 'The model whose answers are on screen. Click to upload a 3D detection result file.'
        }
        onClick={(event) => {
          setOpen((was) => !was);
          if (event.detail > 0) event.currentTarget.blur();
        }}
        className={[
          'inline-flex max-w-[15rem] items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] ring-1 ring-inset transition-colors',
          showingUpload
            ? 'bg-sky-400/10 text-zinc-100 ring-sky-400/45 hover:ring-sky-300/70'
            : 'text-zinc-300 ring-zinc-700 hover:text-zinc-100 hover:ring-zinc-500',
        ].join(' ')}
      >
        {showingUpload && (
          <span aria-hidden="true" className="text-[9px] font-semibold tracking-wider text-sky-300">
            3D
          </span>
        )}
        <span className="truncate">{chipName}</span>
        {showingUpload && uploaded.synthetic && tag(SYNTHETIC_RESULT.tag.toUpperCase(), 'amber', SYNTHETIC_RESULT.title)}
        {reading && (
          <span role="status" className="whitespace-nowrap tabular-nums text-sky-300">
            reading {Math.round(reading.progress * 100)}%
          </span>
        )}
        {rejected && !open && (
          <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
        )}
        {/* Drawn, not typed: the bar's text stays "yolov8n This scene …". */}
        <svg aria-hidden="true" viewBox="0 0 8 5" className="h-[5px] w-2 shrink-0 fill-zinc-500">
          <path d="M0 0h8L4 5z" />
        </svg>
      </button>
      {/* Outside the menu on purpose: it must still be there when the menu has
          closed and the browser's file picker returns. */}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        aria-label="Upload 3D detection results"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Reset, so choosing the SAME file again fires `change` again.
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
      {open && (
        <div
          role="menu"
          aria-label="Model"
          className="absolute right-0 top-full z-30 mt-1.5 w-[330px] rounded-lg bg-zinc-900 p-1.5 text-left shadow-xl shadow-black/50 ring-1 ring-zinc-700"
        >
          {rejected && (
            <div
              role="alert"
              className="mb-1.5 rounded-md bg-rose-500/10 px-2.5 py-2 text-[11px] leading-4 text-rose-200 ring-1 ring-inset ring-rose-500/30"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 break-all font-mono text-zinc-200">
                  {rejected.fileName}{' '}
                  <span className="whitespace-nowrap text-zinc-500">· {formatFileSize(rejected.fileSize)}</span>
                </span>
                <button
                  type="button"
                  aria-label="Dismiss"
                  onClick={onDismiss}
                  className="-mr-1 -mt-0.5 shrink-0 rounded px-1 text-zinc-400 hover:text-zinc-100"
                >
                  ×
                </button>
              </div>
              <p className="mt-1">This file cannot be used. {rejected.message}</p>
            </div>
          )}
          {reading && (
            <div role="status" className="mb-1.5 rounded-md bg-sky-400/10 px-2.5 py-2 text-[11px] text-sky-100">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate font-mono">{reading.fileName}</span>
                <span className="shrink-0 tabular-nums text-sky-300">
                  {formatFileSize(reading.fileSize)} · {Math.round(reading.progress * 100)}%
                </span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded bg-zinc-800">
                <div className="h-full bg-sky-400" style={{ width: `${Math.round(reading.progress * 100)}%` }} />
              </div>
            </div>
          )}

          <p className="px-2.5 pb-0.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Model to score
          </p>
          {uploaded && (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={active === 'uploaded'}
              className={`${row} ${active === 'uploaded' ? 'bg-sky-400/10' : ''}`}
              onClick={() => {
                onSelect('uploaded');
                setOpen(false);
              }}
            >
              {radio(active === 'uploaded')}
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-100">
                  <span className="min-w-0 break-all">{uploaded.fileName}</span>
                  {tag('3D', 'sky')}
                  {tag('UPLOADED', 'zinc')}
                  {uploaded.synthetic && tag(SYNTHETIC_RESULT.tag.toUpperCase(), 'amber', SYNTHETIC_RESULT.title)}
                </span>
                <span className="block text-[11px] leading-[15px] text-zinc-400">
                  {uploaded.coverage} · {RESULT_KEPT}
                </span>
              </span>
            </button>
          )}
          <button
            type="button"
            role="menuitemradio"
            aria-checked={active === 'shipped'}
            className={`${row} ${active === 'shipped' ? 'bg-sky-400/10' : ''}`}
            onClick={() => {
              onSelect('shipped');
              setOpen(false);
            }}
          >
            {radio(active === 'shipped')}
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-xs text-zinc-100">
                {shippedName ?? 'camera detector'}
                {tag('2D', 'zinc')}
                {tag('SHIPPED', 'zinc')}
              </span>
              <span className="block text-[11px] leading-[15px] text-zinc-400">{shippedDetail}</span>
            </span>
          </button>

          <div className="mx-1 my-1.5 border-t border-zinc-800" />
          <button
            type="button"
            role="menuitem"
            className={row}
            onClick={() => {
              fileRef.current?.click();
              setOpen(false);
            }}
          >
            <span className="min-w-0">
              <span className="block text-xs text-zinc-100">Upload 3D results…</span>
              <span className="block text-[11px] leading-[15px] text-zinc-500">
                a nuScenes detection result file (.json) — read in this browser, not sent anywhere
              </span>
            </span>
          </button>
          {uploaded && (
            <button
              type="button"
              role="menuitem"
              className={row}
              onClick={() => {
                onRemove();
                setOpen(false);
              }}
            >
              <span className="min-w-0">
                <span className="block text-xs text-rose-300">Remove uploaded results</span>
                <span className="block text-[11px] leading-[15px] text-zinc-500">
                  back to the shipped camera detector
                </span>
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
