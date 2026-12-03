'use client';

import { useTr } from '@/components/language';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RESULT_KEPT, RESULT_KEPT_KO, SYNTHETIC_RESULT, formatFileSize } from '@/lib/nuscenes/results';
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
  /**
   * (step C) The practice file that ships with the app: where it is, its name
   * and its size as text ("1.3 MB"). Omitted → no "Download sample results".
   */
  sample?: { href: string; fileName: string; size: string };
};

/** The menu's width, and how close to the window's edge it may come. */
const MENU_WIDTH = 330;
const MENU_MARGIN = 8;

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
  sample,
}: Props) {
  // `null` = closed. Open: where the menu's left edge sits, in px from the
  // chip's left edge. The menu hangs right-aligned under the chip when there is
  // room for it; in a narrow window, where the chip is at the left, that would
  // put most of the menu off screen (390 px: 249 px of it — step C's probe), so
  // the edge is kept inside the window. Measured when the menu opens.
  const t = useTr();
  const syntheticTitle = t(SYNTHETIC_RESULT.title, SYNTHETIC_RESULT.titleKo);
  const [menuLeft, setMenuLeft] = useState<number | null>(null);
  const open = menuLeft !== null;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const close = () => setMenuLeft(null);
  const toggle = () => {
    if (open) {
      close();
      return;
    }
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(MENU_WIDTH, window.innerWidth - 2 * MENU_MARGIN);
    const left = Math.max(MENU_MARGIN, Math.min(rect.right - width, window.innerWidth - width - MENU_MARGIN));
    setMenuLeft(left - rect.left);
  };
  // (step C) A file that was read is answered by a dialog — the question
  // before it is used, or the reason it cannot be (`ResultFileDialogs`). The
  // menu only shows that a file is being read.

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setMenuLeft(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuLeft(null);
      event.stopPropagation();
    };
    // The position was measured for this window size.
    const onResize = () => setMenuLeft(null);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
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
            ? t(
                'Uploaded 3D detection results are on screen. Click to switch back to the shipped camera detector, or to upload another file.',
                '올린 3D 결과를 보고 있습니다. 누르면 기본 카메라 모델로 돌아가거나 다른 파일을 올릴 수 있습니다.',
              )
            : t(
                'The model whose answers are on screen. Click to upload a 3D detection result file.',
                '지금 채점 중인 모델입니다. 누르면 3D 탐지 결과 파일을 올릴 수 있습니다.',
              )
        }
        onClick={(event) => {
          toggle();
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
        {showingUpload && uploaded.synthetic && tag(SYNTHETIC_RESULT.tag.toUpperCase(), 'amber', syntheticTitle)}
        {reading && (
          <span role="status" className="whitespace-nowrap tabular-nums text-sky-300">
            {t('reading', '읽는 중')} {Math.round(reading.progress * 100)}%
          </span>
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
          className="absolute top-full z-30 mt-1.5 rounded-lg bg-zinc-900 p-1.5 text-left shadow-xl shadow-black/50 ring-1 ring-zinc-700"
          style={{ left: menuLeft, width: `min(${MENU_WIDTH}px, calc(100vw - ${2 * MENU_MARGIN}px))` }}
        >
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
                close();
              }}
            >
              {radio(active === 'uploaded')}
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-100">
                  <span className="min-w-0 break-all">{uploaded.fileName}</span>
                  {tag('3D', 'sky')}
                  {tag('UPLOADED', 'zinc')}
                  {uploaded.synthetic && tag(SYNTHETIC_RESULT.tag.toUpperCase(), 'amber', syntheticTitle)}
                </span>
                <span className="block text-[11px] leading-[15px] text-zinc-400">
                  {uploaded.coverage} · {t(RESULT_KEPT, RESULT_KEPT_KO)}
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
              close();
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
              close();
            }}
          >
            <span className="min-w-0">
              <span className="block text-xs text-zinc-100">Upload 3D results…</span>
              <span className="block text-[11px] leading-[15px] text-zinc-500">
                {t(
                  <>
                    a nuScenes detection result file (.json) — read in this browser, not sent anywhere
                  </>,
                  <>
                    nuScenes 탐지 결과 파일(.json). 이 브라우저에서만 읽고 서버로 보내지 않습니다
                  </>,
                )}
              </span>
            </span>
          </button>
          {sample && (
            // A plain link with `download`: the browser saves the shipped file
            // under its own name. Then "Upload 3D results…" takes it — the two
            // sit next to each other so that the way in can be tried at once.
            <a
              role="menuitem"
              href={sample.href}
              download={sample.fileName}
              data-part="download-sample"
              className={row}
              onClick={() => close()}
            >
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-100">
                  Download sample results
                  {tag(SYNTHETIC_RESULT.tag.toUpperCase(), 'amber', syntheticTitle)}
                </span>
                <span className="block text-[11px] leading-[15px] text-zinc-500">
                  {t(
                    <>
                      a practice file made from this app’s labels ({sample.size}) — not a model’s output
                    </>,
                    <>
                      이 앱의 라벨로 만든 연습용 파일({sample.size}). 모델의 결과가 아닙니다
                    </>,
                  )}
                </span>
              </span>
            </a>
          )}
          {uploaded && (
            <button
              type="button"
              role="menuitem"
              className={row}
              onClick={() => {
                onRemove();
                close();
              }}
            >
              <span className="min-w-0">
                <span className="block text-xs text-rose-300">Remove uploaded results</span>
                <span className="block text-[11px] leading-[15px] text-zinc-500">
                  {t(
                    <>
                      back to the shipped camera detector
                    </>,
                    <>
                      기본 카메라 모델로 돌아갑니다
                    </>,
                  )}
                </span>
              </span>
            </button>
          )}
          {/* Where a REAL result file comes from. Text, not a link: the address
              starts a 437 MB download. */}
          <p
            data-part="public-results"
            className="mx-1 mt-1.5 border-t border-zinc-800 px-1.5 pb-1 pt-2 text-[11px] leading-[15px] text-zinc-500"
          >
            {t('Results of a real model — nuScenes publishes some:', '실제 모델의 결과는 nuScenes가 공개한 파일로 볼 수 있습니다:')}
            {/* On a line of its own: broken in the middle ("nus / cenes.org") it cannot be read or copied. */}
            <span className="block select-all whitespace-nowrap font-mono text-zinc-400">{PUBLIC_RESULTS_ADDRESS}</span>
            {t(
              <>
                437 MB; unzip it and upload its <span className="whitespace-nowrap font-mono text-zinc-400">megvii_val.json</span>.
              </>,
              <>
                437 MB입니다. 압축을 풀고 안의{' '}
                <span className="whitespace-nowrap font-mono text-zinc-400">megvii_val.json</span>을 올리세요.
              </>,
            )}
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * The public archive of result files this upload was built and checked
 * against (linked from nuscenes-devkit's tracking README; fetched 2026-11-30).
 * It is not shipped: it carries no terms that allow redistribution.
 */
const PUBLIC_RESULTS_ADDRESS = 'nuscenes.org/data/detection-megvii.zip';
