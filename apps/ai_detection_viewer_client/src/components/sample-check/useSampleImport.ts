'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import type { ImportDialogModel, ImportMode, ReviewMap, ReviewScope } from '@/lib/review';
import { readJsonExport } from '@/lib/review';
import {
  describeSampleImport,
  describeSampleImportDone,
  parseSampleExport,
  planSampleImport,
  type ParsedSampleFile,
  type SampleKey,
} from '@/lib/sampling';
import { useReviewStore } from '@/store';
import type { ImportDialogState } from '@/components/review';

type Options = {
  /** The review scope the sample-check verdicts live in. */
  scope: ReviewScope;
  /**
   * Every box a verdict can be about: the app's drawn order (the whole shuffled
   * population). Empty until the sample can be drawn.
   */
  order: readonly SampleKey[];
  /** The sample exists (every scene is loaded). */
  ready: boolean;
  /** The stored verdicts of the sample check. */
  records: ReviewMap;
};

type Chosen = {
  fileName: string;
  file: ParsedSampleFile | null;
  error: string | null;
  applied: { message: string; model: ImportDialogModel } | null;
};

/**
 * Reading a sample-check export back: the chosen file → the dialog that shows
 * what importing it would do → one store write. The decisions are in
 * `lib/sampling/import` (pure, tested); nothing is written before "Import".
 */
export function useSampleImport({ scope, order, ready, records }: Options): {
  dialog: ImportDialogState | null;
  openFile: (file: File) => void;
} {
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const request = useRef(0);

  const openFile = useCallback((file: File) => {
    const id = (request.current += 1);
    const fail = (error: string) => setChosen({ fileName: file.name, file: null, error, applied: null });
    file.text().then(
      (text) => {
        if (id !== request.current) return;
        const json = readJsonExport(text);
        if (!json.ok) return fail(json.message);
        if (/\/review@/.test(json.format)) {
          return fail('This is a label-review export (verdicts on labels). Import it in Review → Export.');
        }
        const parsed = parseSampleExport(json.data);
        if (!parsed.ok) return fail(parsed.message);
        setChosen({ fileName: file.name, file: parsed.file, error: null, applied: null });
      },
      () => {
        if (id === request.current) fail('The file could not be read.');
      },
    );
  }, []);

  const close = useCallback(() => {
    request.current += 1;
    setChosen(null);
  }, []);

  const file = chosen?.file ?? null;
  const block = file && !ready ? 'The sample is not drawn yet (scenes are still loading). Try again in a moment.' : null;
  const live = useMemo(
    () => (file && ready ? describeSampleImport(file, planSampleImport(file, records, order)) : null),
    [file, ready, records, order],
  );

  const apply = useCallback(
    (mode: ImportMode) => {
      if (!file || !ready || !live) return;
      // Plan again from the store itself: built from what is stored right now.
      const current = useReviewStore.getState().reviews[scope];
      const outcome = planSampleImport(file, current, order).outcome[mode];
      useReviewStore.getState().replaceScope(scope, outcome.records);
      const after = Object.keys(useReviewStore.getState().reviews[scope]).length;
      setChosen((now) =>
        now && now.file === file
          ? { ...now, applied: { message: describeSampleImportDone(mode, outcome, after), model: live } }
          : now,
      );
    },
    [file, ready, live, scope, order],
  );

  const dialog = useMemo<ImportDialogState | null>(() => {
    if (!chosen) return null;
    return {
      fileName: chosen.fileName,
      model: chosen.applied?.model ?? live,
      error: chosen.error ?? block,
      done: chosen.applied?.message ?? null,
      onImport: apply,
      onClose: close,
    };
  }, [chosen, live, block, apply, close]);

  return { dialog, openFile };
}
