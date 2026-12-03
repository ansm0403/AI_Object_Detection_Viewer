'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import type { EditMap, EditScope } from '@/lib/editing';
import {
  describeReviewImport,
  describeReviewImportDone,
  parseReviewExport,
  planReviewImport,
  readJsonExport,
  reviewImportBlock,
  type ImportDialogModel,
  type ImportMode,
  type ParsedReviewFile,
  type ReviewMap,
} from '@/lib/review';
import type { Frame } from '@/lib/types';
import { useLang, useTr } from '@/components/language';
import { useEditStore, useReviewStore } from '@/store';

/** What `ImportDialog` is given (the same shape for the review and the sample check). */
export type ImportDialogState = {
  fileName: string;
  model: ImportDialogModel | null;
  error: string | null;
  done: string | null;
  onImport: (mode: ImportMode) => void;
  onClose: () => void;
};

type Options = {
  /** The record set on screen: real or practice (reviews and edits share the name). */
  scope: EditScope;
  /** The data on screen is a practice set. */
  practice: boolean;
  sceneOnScreen: string | null;
  /** Every scene's boxes are in memory. */
  allScenesLoaded: boolean;
  /**
   * The scenes an export of this mode is built from, AS THE DATA HAS THEM —
   * rows of a file are checked against exactly these boxes.
   */
  scenes: readonly { name: string; frames: readonly Frame[] }[];
  /** How many scenes this mode's records can cover (to say when a file covers fewer). */
  sceneTotal: number;
  reviews: ReviewMap;
  edits: EditMap;
};

type Chosen = {
  fileName: string;
  /** The parsed file; `null` when it could not be read. */
  file: ParsedReviewFile | null;
  error: string | null;
  /** After the import was applied: what happened, and the counts as they were before it. */
  applied: { message: string; model: ImportDialogModel } | null;
};

/**
 * Reading a review export back (label review): from the chosen file to the
 * dialog that shows what importing it would do, to the two store writes.
 *
 * All decisions are in `lib/review/import` (pure, tested); this only reads the
 * file's text, keeps which file is on the table, and — on "Import" — hands the
 * planned record sets to the stores. Nothing is written before that.
 */
export function useReviewImport({
  scope,
  practice,
  sceneOnScreen,
  allScenesLoaded,
  scenes,
  sceneTotal,
  reviews,
  edits,
}: Options): { dialog: ImportDialogState | null; openFile: (file: File) => void } {
  const lang = useLang();
  const t = useTr();
  const [chosen, setChosen] = useState<Chosen | null>(null);
  // Only the latest chosen file may answer (reading a file is asynchronous).
  const request = useRef(0);

  const openFile = useCallback((file: File) => {
    const id = (request.current += 1);
    const fail = (error: string) => setChosen({ fileName: file.name, file: null, error, applied: null });
    file.text().then(
      (text) => {
        if (id !== request.current) return;
        const json = readJsonExport(text, lang);
        if (!json.ok) return fail(json.message);
        if (/false-alarm-sample@/.test(json.format)) {
          return fail(
            t(
              'This is a sample-check export (verdicts on model boxes). Import it in Evaluate → Sample check → Export.',
              '표본 검수에서 내보낸 파일입니다(모델 박스에 대한 판정). Evaluate → Sample check → Export에서 불러오세요.',
            ),
          );
        }
        const parsed = parseReviewExport(json.data, lang);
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
  // Why this file cannot go into the records on screen (practice vs real, scenes loading).
  const block = useMemo(
    () => (file ? reviewImportBlock(file, { practice, sceneOnScreen, allScenesLoaded }, lang) : null),
    [file, practice, sceneOnScreen, allScenesLoaded, lang],
  );
  // What importing would do, against what the browser holds right now.
  const live = useMemo(
    () =>
      file && !block
        ? describeReviewImport(file, planReviewImport(file, { reviews, edits }, scenes), sceneTotal, lang)
        : null,
    [file, block, reviews, edits, scenes, sceneTotal, lang],
  );

  const apply = useCallback(
    (mode: ImportMode) => {
      if (!file || block || !live) return;
      // Plan again from the stores themselves: the records to write must be
      // built from what is stored at this very moment.
      const current = {
        reviews: useReviewStore.getState().reviews[scope],
        edits: useEditStore.getState().edits[scope],
      };
      const outcome = planReviewImport(file, current, scenes).outcome[mode];
      useReviewStore.getState().replaceScope(scope, outcome.reviews);
      useEditStore.getState().replaceScope(scope, outcome.edits);
      const after = {
        reviews: Object.keys(useReviewStore.getState().reviews[scope]).length,
        edits: Object.keys(useEditStore.getState().edits[scope]).length,
      };
      setChosen((now) =>
        now && now.file === file
          ? { ...now, applied: { message: describeReviewImportDone(mode, outcome, after, practice, lang), model: live } }
          : now,
      );
    },
    [file, block, live, scope, scenes, practice, lang],
  );

  const dialog = useMemo<ImportDialogState | null>(() => {
    if (!chosen) return null;
    return {
      fileName: chosen.fileName,
      // Once applied, the table keeps showing the counts the choice was made on.
      model: chosen.applied?.model ?? live,
      error: chosen.error ?? block,
      done: chosen.applied?.message ?? null,
      onImport: apply,
      onClose: close,
    };
  }, [chosen, live, block, apply, close]);

  return { dialog, openFile };
}
