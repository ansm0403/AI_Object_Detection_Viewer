'use client';

import { useLang, useTr } from '@/components/language';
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
  const lang = useLang();
  const t = useTr();
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const request = useRef(0);

  const openFile = useCallback((file: File) => {
    const id = (request.current += 1);
    const fail = (error: string) => setChosen({ fileName: file.name, file: null, error, applied: null });
    file.text().then(
      (text) => {
        if (id !== request.current) return;
        const json = readJsonExport(text, lang);
        if (!json.ok) return fail(json.message);
        if (/\/review@/.test(json.format)) {
          return fail(
            t(
              'This is a label-review export (verdicts on labels). Import it in Review → Export.',
              '라벨 검수에서 내보낸 파일입니다(라벨에 대한 판정). Review → Export에서 불러오세요.',
            ),
          );
        }
        const parsed = parseSampleExport(json.data, lang);
        if (!parsed.ok) return fail(parsed.message);
        setChosen({ fileName: file.name, file: parsed.file, error: null, applied: null });
      },
      () => {
        if (id === request.current) fail(t('The file could not be read.', '파일을 읽지 못했습니다.'));
      },
    );
  }, [lang, t]);

  const close = useCallback(() => {
    request.current += 1;
    setChosen(null);
  }, []);

  const file = chosen?.file ?? null;
  const block =
    file && !ready
      ? t(
          'The sample is not drawn yet (scenes are still loading). Try again in a moment.',
          '표본을 아직 뽑지 못했습니다(장면을 불러오는 중). 잠시 뒤에 다시 해 보세요.',
        )
      : null;
  const live = useMemo(
    () => (file && ready ? describeSampleImport(file, planSampleImport(file, records, order), lang) : null),
    [file, ready, records, order, lang],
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
          ? { ...now, applied: { message: describeSampleImportDone(mode, outcome, after, lang), model: live } }
          : now,
      );
    },
    [file, ready, live, scope, order, lang],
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
