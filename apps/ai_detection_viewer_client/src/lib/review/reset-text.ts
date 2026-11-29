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

export function resetWording({ practice, count, sceneCount = 0 }: ResetWordingInput): ResetWording {
  const scenes = sceneCount > 1 ? `in all ${sceneCount} scenes` : 'in all scenes';
  return {
    label: 'Delete all reviews…',
    reach: 'all scenes',
    armed: {
      action:
        count === 1 ? 'Click again to delete 1 review' : `Click again to delete all ${count} reviews`,
      what: `${practice ? 'practice reviews' : 'your real reviews'} · ${scenes} · no undo`,
      kept: `kept: ${practice ? 'your real reviews' : 'practice reviews'} · sample-check verdicts · box edits`,
    },
  };
}
