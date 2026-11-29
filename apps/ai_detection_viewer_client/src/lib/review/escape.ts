/**
 * What the Escape key acts on, as data (usage findings #15 and #10).
 *
 * One press does ONE thing. Escape already closes the box editor, the menus,
 * the dialogs and the report — each of those handles its own Escape and keeps
 * it from travelling further (or, for the report, the review shortcuts are
 * switched off while it is open). What is left over reaches the review
 * shortcuts, and this function says what that press is for:
 *
 *  1. while a box is being edited: nothing here — the editor's own handler
 *     closes it, and the box must stay selected afterwards;
 *  2. in the sample check: leave it (there is no "nothing selected" there —
 *     the selection IS the sampled box being judged);
 *  3. otherwise: drop the selection, if there is one. Until now the only way
 *     to deselect was a click on an empty spot of the 3D view.
 *
 * Pure: the page passes what is on screen, and does what comes back.
 */
export type EscapeTarget = 'exit-sample-check' | 'deselect' | null;

export type EscapeState = {
  /** The top-view box editor is open. */
  editing: boolean;
  /** The sample check is on screen. */
  sampleCheck: boolean;
  /** A box / result is selected. */
  hasSelection: boolean;
};

export function escapeTarget({ editing, sampleCheck, hasSelection }: EscapeState): EscapeTarget {
  if (editing) return null;
  if (sampleCheck) return 'exit-sample-check';
  return hasSelection ? 'deselect' : null;
}

/**
 * What the 3D view's key hints say Escape does ("Esc · deselect"), or `null`
 * when Escape means something else that is written on its own button ("Done
 * Esc" in the editor, "Exit sample check Esc"). It does not depend on whether
 * something is selected right now: a hint that comes and goes is harder to
 * learn than one that stays.
 */
export function escapeHint(state: Pick<EscapeState, 'editing' | 'sampleCheck'>): string | null {
  return state.editing || state.sampleCheck ? null : 'deselect';
}
