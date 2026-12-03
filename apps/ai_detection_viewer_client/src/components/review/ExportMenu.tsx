'use client';

import type { ResetWording, ReviewExportFileType } from '@/lib/review';
import { RecordsMenu } from './RecordsMenu';
import { useTr } from '@/components/language';

type Props = {
  /**
   * Review records the menu acts on — what an export contains and what a reset
   * deletes. (F7) With scenes this is EVERY scene's records, not the count of
   * the scene on screen: both actions cover all scenes (Edge_F#7 Case 2).
   */
  reviewedCount: number;
  /**
   * (F8) Box edits of the same scope. They are written into the same file, so
   * a download is possible when there are edits and no reviews. "Delete all
   * reviews" does not delete them (an edit is taken back in the editor).
   */
  editedCount?: number;
  /** (F7) What the count covers, e.g. "in all scenes". Shown next to it. */
  scope?: string;
  /**
   * What a downloaded FILE covers, in a few words (`exportReach`): "all 10
   * scenes", "this scene only" on the practice set. Shown on the download
   * items — the first line counts records, not what the file holds (finding #47).
   */
  reach?: string;
  /** (F7) A caveat about the export, e.g. scenes that are not loaded yet. */
  exportNote?: string;
  onExport: (type: ReviewExportFileType) => void;
  /**
   * A JSON export was chosen to be read back. The page shows what importing it
   * would do (`ImportDialog`) and writes nothing until that is confirmed.
   */
  onImportFile: (file: File) => void;
  /**
   * What the delete item says (`resetWording`, lib/review): its name, how far
   * it reaches, and — once armed — which records go and which stay.
   */
  reset: ResetWording;
  /** Delete every review of the current scope. */
  onReset: () => void;
};

/**
 * The "Export" menu in the top bar (F4): download the reviews as JSON or CSV,
 * read a JSON export back, or delete the reviews. The menu itself
 * (`RecordsMenu`) is shared with the sample check; this only says what its
 * lines are for the label review.
 *
 * The delete item is named for what it does ("Delete all reviews…") and shows
 * its reach ("all scenes") before any click: the top bar beside it counts ONE
 * scene.
 */
export function ExportMenu({
  reviewedCount,
  editedCount = 0,
  scope,
  reach,
  exportNote,
  onExport,
  onImportFile,
  reset,
  onReset,
}: Props) {
  const t = useTr();
  const noReviews = reviewedCount === 0;
  // Nothing to write into a file: no review and no edit.
  const empty = noReviews && editedCount === 0;
  const editedText =
    editedCount > 0 ? t(`${editedCount} box${editedCount === 1 ? '' : 'es'} edited`, `고친 박스 ${editedCount}개`) : '';
  const head = noReviews
    ? `${t('Nothing reviewed yet', '아직 검수한 것이 없습니다')}${editedText ? ` · ${editedText}` : ''}`
    : t(
        `${reviewedCount} reviewed box${reviewedCount === 1 ? '' : 'es'}${scope ? ` ${scope}` : ''}${editedText ? ` · ${editedText}` : ''} · saved in this browser`,
        `${scope ? `${scope} ` : ''}검수한 박스 ${reviewedCount}개${editedText ? ` · ${editedText}` : ''} · 이 브라우저에 저장됨`,
      );

  const withReach = (purpose: string) => (reach ? `${reach} · ${purpose}` : purpose);

  return (
    <RecordsMenu
      ariaLabel="Export reviews"
      buttonClassName="h-[26px] inline-flex items-center gap-1.5 rounded-md bg-zinc-800 px-2.5 text-xs text-zinc-200 ring-1 ring-inset ring-zinc-700 hover:bg-zinc-700"
      head={head}
      note={exportNote && !empty ? exportNote : undefined}
      downloads={[
        { label: 'Download JSON', hint: withReach(t('for tools', '프로그램용')), disabled: empty, onSelect: () => onExport('json') },
        { label: 'Download CSV', hint: withReach(t('for spreadsheets', '표 프로그램용')), disabled: empty, onSelect: () => onExport('csv') },
      ]}
      importItem={{ hint: t('a file exported here', '여기서 내보낸 파일'), onFile: onImportFile }}
      reset={reset}
      resetDisabled={noReviews}
      onReset={onReset}
    />
  );
}
