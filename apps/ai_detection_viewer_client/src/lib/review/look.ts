/**
 * "Has this box been on screen long enough to be judged?"
 *
 * A verdict moves on to the next box at once, so a second key press that
 * follows within a fraction of a second — a double tap, or "A" then "R" typed
 * ahead — would land on a box nobody has looked at. First found in the sample
 * check (Edge_F#7.5 Case 1), where every verdict counts in an estimate; the
 * label review had the same gap (thirty quick "A" presses approved thirty
 * boxes, and "A" then "R" rejected the box that had just appeared).
 *
 * Both screens now ask this one question before they accept a verdict. A HELD
 * key is a different case and is stopped earlier, in `resolveShortcut`.
 */

/**
 * How long a box must have been on screen before a verdict on it is accepted.
 * Far below the time it takes to look at a photo, so a deliberate verdict is
 * never held back.
 */
export const MIN_LOOK_MS = 400;

/**
 * True when at least `minimum` ms passed between the moment the box was shown
 * (`shownAt`) and `now`. Both are readings of the same clock
 * (`performance.now()` in the app).
 */
export function lookedLongEnough(shownAt: number, now: number, minimum = MIN_LOOK_MS): boolean {
  return now - shownAt >= minimum;
}
