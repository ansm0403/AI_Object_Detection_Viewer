'use client';

import { useEffect, useRef, useState } from 'react';
import type { ResetWording } from '@/lib/review';

export type RecordsMenuItem = {
  label: string;
  /** Small text at the right of the item ("for tools"). */
  hint: string;
  disabled?: boolean;
  onSelect: () => void;
};

type Props = {
  /** Accessible name of the menu, e.g. "Export reviews". */
  ariaLabel: string;
  /** The whole menu is unavailable (nothing to act on yet). */
  disabled?: boolean;
  /** Tooltip of the button. */
  title?: string;
  /** Classes of the button that opens the menu (the two bars style it differently). */
  buttonClassName: string;
  /** First line: what the menu acts on ("33 reviewed boxes in all scenes · saved in this browser"). */
  head: string;
  /** A caveat about the files, shown in amber under the head. */
  note?: string;
  /** The download items. */
  downloads: RecordsMenuItem[];
  /**
   * The "Import JSON…" item: reading an exported file back. The chosen file is
   * only handed over — the caller shows what importing it would do and writes
   * nothing until that is confirmed.
   */
  importItem?: { hint: string; onFile: (file: File) => void };
  /** What the delete item says (name, reach, and the three armed lines). */
  reset: ResetWording;
  /** Nothing to delete. */
  resetDisabled: boolean;
  onReset: () => void;
};

/**
 * The menu behind "Export ▾": get the records out (download), bring them back
 * (import), or delete them. Shared by the label review (top bar) and the
 * sample check (its bar), so the two read and behave alike.
 *
 * Deleting cannot be undone (there is no server copy), so it takes two clicks
 * inside the menu — the first only arms the item and says how many records
 * would go, of which record set, and what is kept.
 */
export function RecordsMenu({
  ariaLabel,
  disabled = false,
  title,
  buttonClassName,
  head,
  note,
  downloads,
  importItem,
  reset,
  resetDisabled,
  onReset,
}: Props) {
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const close = () => {
    setOpen(false);
    setArmed(false);
  };

  // Close on a click outside the menu or on Escape.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      // While the menu is open the keyboard belongs to it: stop the event before
      // it reaches the window-level review shortcuts (a stray "A" must not
      // approve a box behind an open menu). Tab / Enter still do their default.
      e.stopPropagation();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const item =
    'w-full flex items-center justify-between gap-4 px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        title={title}
        onClick={() => (open ? close() : setOpen(true))}
        className={buttonClassName}
      >
        Export
        <span aria-hidden="true" className="text-[8px] text-zinc-500">
          ▼
        </span>
      </button>
      {/* Outside the menu on purpose: it must still be there when the menu has
          closed and the browser's file picker returns. */}
      {importItem && (
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          aria-label="Import a JSON export"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Reset, so choosing the SAME file again fires `change` again.
            e.target.value = '';
            if (file) importItem.onFile(file);
          }}
        />
      )}
      {open && (
        <div
          role="menu"
          aria-label={ariaLabel}
          className="absolute right-0 top-full z-30 mt-1.5 w-[300px] overflow-hidden rounded-md bg-zinc-900 py-1 shadow-xl shadow-black/50 ring-1 ring-zinc-700"
        >
          <p className="px-3 pt-1 pb-1.5 text-[11px] text-zinc-500">{head}</p>
          {note && <p className="px-3 pb-1.5 text-[11px] text-amber-300/90">{note}</p>}
          {downloads.map((download) => (
            <button
              key={download.label}
              type="button"
              role="menuitem"
              disabled={download.disabled}
              className={item}
              onClick={() => {
                download.onSelect();
                close();
              }}
            >
              {download.label}
              <span className="text-[10px] text-zinc-500">{download.hint}</span>
            </button>
          ))}
          {importItem && (
            <>
              <div className="my-1 border-t border-zinc-800" />
              <button
                type="button"
                role="menuitem"
                className={item}
                onClick={() => {
                  fileRef.current?.click();
                  close();
                }}
              >
                Import JSON…
                <span className="text-[10px] text-zinc-500">{importItem.hint}</span>
              </button>
            </>
          )}
          <div className="my-1 border-t border-zinc-800" />
          <button
            type="button"
            role="menuitem"
            disabled={resetDisabled}
            // flex-wrap: the armed item is three lines (what a second click does,
            // which records go, what is kept); each takes a full row and may
            // wrap inside it — a warning must never be cut off.
            className={`${item} flex-wrap gap-y-0.5 ${armed ? 'bg-rose-500/15 text-rose-200 hover:bg-rose-500/25' : 'text-rose-300'}`}
            onClick={() => {
              if (!armed) {
                setArmed(true);
                return;
              }
              onReset();
              close();
            }}
          >
            <span className="whitespace-nowrap">{armed ? reset.armed.action : reset.label}</span>
            {!armed && (
              <span className="whitespace-nowrap text-[10px] text-rose-300/70">{reset.reach}</span>
            )}
            {armed && (
              <>
                <span className="basis-full text-[10px] text-rose-300/80">{reset.armed.what}</span>
                <span className="basis-full text-[10px] text-rose-300/80">{reset.armed.kept}</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
