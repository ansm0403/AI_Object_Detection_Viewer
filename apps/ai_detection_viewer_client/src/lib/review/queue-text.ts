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
export function queueRemainingText({ remaining, hiddenInFrame }: QueueCounts): {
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
        ? `Unreviewed boxes in this list (after filters). ${hiddenInFrame} more unreviewed box${many ? 'es' : ''} of this frame ${many ? 'are' : 'is'} hidden by the filters.`
        : 'Unreviewed boxes in this list (after filters)',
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
export function queueDoneText(options: {
  hasNextFrame: boolean;
  hiddenInFrame: number;
  hiddenInScene: number;
}): string {
  const { hasNextFrame, hiddenInFrame, hiddenInScene } = options;
  if (hasNextFrame) {
    return hiddenInFrame > 0
      ? `List done · ${hiddenInFrame} hidden by filters`
      : 'No unreviewed boxes left in this list';
  }
  return hiddenInScene > 0
    ? `Nothing left with these filters · ${hiddenInScene} unreviewed hidden`
    : 'Every box is reviewed';
}
