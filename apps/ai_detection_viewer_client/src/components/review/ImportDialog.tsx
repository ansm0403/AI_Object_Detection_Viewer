'use client';

import { useEffect, useRef, useState } from 'react';
import { lookedLongEnough, type ImportDialogModel, type ImportMode } from '@/lib/review';
import { useTr } from '@/components/language';

type Props = {
  /** Name of the chosen file, as the browser reports it. */
  fileName: string;
  /**
   * What the file holds and what importing it would do
   * (`describeReviewImport` / `describeSampleImport`); `null` when the file
   * could not be read or cannot be imported here — then `error` says why.
   */
  model: ImportDialogModel | null;
  error: string | null;
  /** Set once the import was applied: what happened. The dialog then only closes. */
  done: string | null;
  /** Apply the import. Nothing is written before this is called. */
  onImport: (mode: ImportMode) => void;
  onClose: () => void;
};

/**
 * The step between choosing a file and changing the stored records.
 *
 * An import can delete records, so a file is never applied on selection: this
 * dialog first shows what the browser holds, what the file holds and what each
 * way of bringing it in does — in numbers — and writes nothing until "Import".
 * Presentation only: every sentence and number comes in through `model`.
 */
export function ImportDialog({ fileName, model, error, done, onImport, onClose }: Props) {
  const t = useTr();
  const choices = model?.choices ?? [];
  const [picked, setPicked] = useState<ImportMode | null>(null);
  // The first choice is the safe one ("add"); it is the default.
  const mode = picked ?? choices[0]?.mode ?? null;
  const canImport = !done && !error && mode !== null;

  // While the dialog is open the keyboard belongs to it: Escape closes, and no
  // key reaches the window-level review shortcuts (a stray "A" must not
  // approve the box behind the dialog). Tab / Enter / Space keep their default.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      e.stopPropagation();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // A double click on "Import" must not close the dialog before its result
  // could be read. After the import the dialog is shorter and re-centred, so
  // the second click lands wherever "Import" used to be — on "Close", or
  // outside the dialog (which closes it too). Every close BY POINTER therefore
  // waits for the same moment a verdict does (0.4 s) after an import. The time
  // is taken in the click itself: the second click arrives before an effect of
  // the re-render would have run.
  const importedAt = useRef<number | null>(null);
  const closeAfterResult = () => {
    if (importedAt.current !== null && !lookedLongEnough(importedAt.current, performance.now())) return;
    onClose();
  };

  const title = model?.title ?? 'Import';
  // nowrap: a column head that wraps ("IN THIS / BROWSER") reads as two things.
  const head =
    'whitespace-nowrap px-2.5 py-1.5 text-right text-[10px] font-normal uppercase tracking-wider text-zinc-500';
  const numberCell = 'px-2.5 py-1.5 text-right text-xs font-semibold tabular-nums text-zinc-100';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) closeAfterResult();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-full w-[600px] max-w-full flex-col rounded-lg bg-zinc-900 text-zinc-200 shadow-2xl shadow-black/60 ring-1 ring-zinc-700"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-200">{title}</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={closeAfterResult}
            className="-mr-1 rounded px-1.5 text-sm text-zinc-500 hover:text-zinc-200"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 overflow-y-auto px-4 py-3.5">
          <p className="break-all font-mono text-xs text-zinc-100">{fileName}</p>
          {model && <p className="mt-0.5 text-[11px] text-zinc-400">{model.meta}</p>}

          {error && (
            <p role="alert" className="mt-3.5 rounded-md bg-rose-500/10 px-3 py-2.5 text-xs leading-relaxed text-rose-200 ring-1 ring-inset ring-rose-500/40">
              {t('Nothing was imported.', '아무것도 불러오지 않았습니다.')} {error}
            </p>
          )}

          {model && !error && (
            <>
              <table className="mt-3 w-full border-collapse">
                <thead>
                  <tr>
                    <th scope="col" className="w-[26%]" />
                    <th scope="col" className={head}>
                      In this browser
                    </th>
                    <th scope="col" className={head}>
                      In the file
                    </th>
                    <th scope="col" />
                  </tr>
                </thead>
                <tbody>
                  {model.rows.map((row) => (
                    <tr key={row.label} className="border-t border-zinc-800">
                      <th scope="row" className="px-2.5 py-1.5 text-left text-xs font-normal text-zinc-400">
                        {row.label}
                      </th>
                      <td className={numberCell}>{row.here}</td>
                      <td className={numberCell}>{row.file}</td>
                      <td className="px-2.5 py-1.5 text-[11px] text-zinc-500">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {model.footnote && <p className="mt-2 text-[11px] text-zinc-500">{model.footnote}</p>}

              {done ? (
                <p role="status" className="mt-3.5 rounded-md bg-emerald-500/10 px-3 py-2.5 text-xs leading-relaxed text-emerald-200 ring-1 ring-inset ring-emerald-500/35">
                  {done}
                </p>
              ) : model.nothing ? (
                <p className="mt-3.5 rounded-md bg-zinc-800/60 px-3 py-2.5 text-xs leading-relaxed text-zinc-300 ring-1 ring-inset ring-zinc-700">
                  {model.nothing}
                </p>
              ) : (
                <fieldset className="mt-3.5">
                  <legend className="text-[10px] uppercase tracking-wider text-zinc-500">
                    {choices.length > 1
                      ? t('How to bring it in', '어떻게 불러올까요')
                      : t('What Import does', 'Import를 누르면')}
                  </legend>
                  {choices.map((choice) => {
                    const on = choice.mode === mode;
                    return (
                      <label
                        key={choice.mode}
                        className={[
                          'mt-1.5 flex cursor-pointer items-start gap-2.5 rounded-md px-3 py-2 ring-1 ring-inset',
                          on ? 'bg-sky-500/10 ring-sky-400/50' : 'ring-zinc-700 hover:ring-zinc-500',
                        ].join(' ')}
                      >
                        <input
                          type="radio"
                          name="import-mode"
                          value={choice.mode}
                          checked={on}
                          onChange={() => setPicked(choice.mode)}
                          className="mt-0.5 accent-sky-400"
                        />
                        <span>
                          <span
                            className={`block text-xs font-semibold ${choice.danger ? 'text-rose-300' : 'text-zinc-100'}`}
                          >
                            {choice.title}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-relaxed text-zinc-400">
                            {choice.body}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-zinc-800 px-4 py-3">
          {canImport ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-7 rounded-md px-3.5 text-xs text-zinc-300 ring-1 ring-inset ring-zinc-700 hover:text-zinc-100 hover:ring-zinc-500"
              >
                Cancel
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  if (!mode) return;
                  importedAt.current = performance.now();
                  onImport(mode);
                }}
                className="h-7 rounded-md bg-sky-500 px-3.5 text-xs font-semibold text-sky-950 hover:bg-sky-400"
              >
                Import
              </button>
            </>
          ) : (
            <button
              type="button"
              autoFocus
              onClick={closeAfterResult}
              className="h-7 rounded-md bg-sky-500 px-3.5 text-xs font-semibold text-sky-950 hover:bg-sky-400"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
