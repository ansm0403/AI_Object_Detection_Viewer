import { tr, type Lang } from '@/lib/i18n';

/**
 * What the review queue says about how much is left, as data (usage finding
 * #21).
 *
 * The queue is the FILTERED list. With a distance or class filter on, "0 to
 * review" and "No unreviewed boxes left in this list" were true of the list and
 * read as "this frame is done" — while the frame still had unreviewed boxes the
 * filters hid. Both sentences now carry that number. Pure: the page counts, this
 * words it.
 */
export type QueueCounts = {
  /** Unreviewed boxes in the list (what J / K walk). */
  remaining: number;
  /** Unreviewed boxes of the frame on screen that the filters hide. */
  hiddenInFrame: number;
};

/** The count at the right of the bar under the list title: "5 to review", and "35 hidden" beside it. */
export function queueRemainingText({ remaining, hiddenInFrame }: QueueCounts, lang: Lang = 'en'): {
  text: string;
  /** The part to set apart (amber), or `null` when the filters hide nothing unreviewed. */
  hidden: string | null;
  title: string;
} {
  const many = hiddenInFrame !== 1;
  return {
    text: `${remaining} to review`,
    hidden: hiddenInFrame > 0 ? `${hiddenInFrame} hidden` : null,
    title:
      hiddenInFrame > 0
        ? tr(
            lang,
            `Unreviewed boxes in this list (after filters). ${hiddenInFrame} more unreviewed box${many ? 'es' : ''} of this frame ${many ? 'are' : 'is'} hidden by the filters.`,
            `이 목록에서 검수할 박스의 수입니다. 필터에 가려진 미검수 박스가 이 프레임에 ${hiddenInFrame}개 더 있습니다.`,
          )
        : tr(
            lang,
            'Unreviewed boxes in this list (after filters)',
            '이 목록에서 검수할 박스의 수입니다(필터 적용)',
          ),
  };
}

/**
 * The green line shown when the list has nothing left to review.
 *
 *  - another frame still has unreviewed boxes the filters show → the line sits
 *    next to "Next frame"; it says whether THIS frame is done or only its list;
 *  - no such frame → it says whether everything is reviewed, or only what the
 *    filters show (`hiddenInScene`: unreviewed boxes of the whole scene).
 */
export function queueDoneText(
  options: {
    hasNextFrame: boolean;
    hiddenInFrame: number;
    hiddenInScene: number;
  },
  lang: Lang = 'en',
): string {
  const { hasNextFrame, hiddenInFrame, hiddenInScene } = options;
  if (hasNextFrame) {
    return hiddenInFrame > 0
      ? tr(lang, `List done · ${hiddenInFrame} hidden by filters`, `이 목록은 끝났습니다 · 필터에 가려진 박스 ${hiddenInFrame}개`)
      : tr(lang, 'No unreviewed boxes left in this list', '이 목록에 검수할 박스가 남지 않았습니다');
  }
  return hiddenInScene > 0
    ? tr(
        lang,
        `Nothing left with these filters · ${hiddenInScene} unreviewed hidden`,
        `보이는 박스는 모두 검수했습니다 · 필터에 가려진 미검수 박스 ${hiddenInScene}개`,
      )
    : tr(lang, 'Every box is reviewed', '모든 박스를 검수했습니다');
}
