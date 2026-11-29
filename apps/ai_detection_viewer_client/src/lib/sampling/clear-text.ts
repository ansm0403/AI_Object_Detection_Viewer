import type { ResetWording } from '@/lib/review';

/**
 * What the "clear every verdict" item of the sample check's menu says — the
 * same three-line shape as the label review's delete item
 * (`resetWording`, lib/review), so the two menus read alike.
 *
 * It clears the verdicts of the sample check and nothing else: the label
 * reviews (real and practice) and the box edits are different record sets.
 */
export function clearWording(count: number): ResetWording {
  return {
    label: 'Clear all verdicts…',
    reach: 'this sample check',
    armed: {
      action:
        count === 1 ? 'Click again to clear 1 verdict' : `Click again to clear all ${count} verdicts`,
      what: 'sample-check verdicts · no undo',
      kept: 'kept: your reviews · practice reviews · box edits',
    },
  };
}
