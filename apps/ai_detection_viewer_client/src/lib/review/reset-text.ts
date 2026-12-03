import { tr, type Lang } from '@/lib/i18n';

/**
 * What the "delete every review" item of the export menu says.
 *
 * The action deletes every record of ONE record set (the real reviews, or the
 * practice reviews) in EVERY scene, and nothing else. Before this the item was
 * called "Reset reviews…" and only the small print after the first click said
 * "in all scenes" — while the top bar next to it counts the scene on screen.
 * Which record set goes, and what stays, was not on screen at all.
 *
 * The wording is built here, as data, so that what the screen promises is
 * tested next to the code that decides it.
 */
export type ResetWording = {
  /** The menu item before the first click. */
  label: string;
  /** Shown beside the label from the start: how far the delete reaches. */
  reach: string;
  /** The three lines of the armed item (after the first click). */
  armed: {
    /** What a second click does, with the number of records. */
    action: string;
    /** Which record set, in how many scenes, and that it cannot be undone. */
    what: string;
    /** What the delete does NOT touch. */
    kept: string;
  };
};

export type ResetWordingInput = {
  /** True when the records are those of the practice set. */
  practice: boolean;
  /** How many records a second click deletes. */
  count: number;
  /** Scenes in the catalog; 0 / unknown → "in all scenes" without a number. */
  sceneCount?: number;
};

export function resetWording(
  { practice, count, sceneCount = 0 }: ResetWordingInput,
  lang: Lang = 'en',
): ResetWording {
  const scenes = sceneCount > 1 ? `in all ${sceneCount} scenes` : 'in all scenes';
  const scenesKo = sceneCount > 1 ? `장면 ${sceneCount}개 전부` : '모든 장면';
  return {
    label: 'Delete all reviews…',
    reach: tr(lang, 'all scenes', '모든 장면'),
    armed: {
      action: tr(
        lang,
        count === 1 ? 'Click again to delete 1 review' : `Click again to delete all ${count} reviews`,
        `한 번 더 누르면 검수 기록 ${count}개를 지웁니다`,
      ),
      what: tr(
        lang,
        `${practice ? 'practice reviews' : 'your real reviews'} · ${scenes} · no undo`,
        `${practice ? '연습 검수 기록' : '실제 검수 기록'} · ${scenesKo} · 되돌릴 수 없습니다`,
      ),
      kept: tr(
        lang,
        `kept: ${practice ? 'your real reviews' : 'practice reviews'} · sample-check verdicts · box edits`,
        `남는 것: ${practice ? '실제 검수 기록' : '연습 검수 기록'} · 표본 검수 판정 · 고친 박스`,
      ),
    },
  };
}
