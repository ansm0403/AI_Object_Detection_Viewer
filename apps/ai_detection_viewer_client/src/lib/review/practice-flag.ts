/**
 * Whether practice mode is on, remembered for ONE browser tab.
 *
 * Why it is remembered at all: practice verdicts and real verdicts are written
 * by the same keys into different record sets, and which set a key press goes
 * to is decided by the mode alone. Before this, a reload silently turned
 * practice off — the next "A" of someone who was practising landed in the REAL
 * review records, with only the badge colour to tell the difference.
 *
 * Why per tab (sessionStorage) and not for good (localStorage): a reload must
 * keep the mode, but a tab opened tomorrow should start on the real
 * annotations — real work done in a forgotten practice mode would be just as
 * wrong. The review RECORDS are not involved: they stay in localStorage, in
 * their own key, untouched by this flag.
 *
 * Pure apart from the storage handed in; no React, no store (Rule #3).
 */

/** sessionStorage key. The value is "1" while practice is on; absent otherwise. */
export const PRACTICE_FLAG_KEY = 'ai-detection-viewer.practice';

const ON = '1';

/** Where the flag is kept. `undefined` = no storage here (server render, tests). */
export type FlagStorage = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined;

/**
 * True only when the stored value is exactly the "on" marker. Anything else —
 * nothing stored, an unknown value, storage that is blocked and throws — reads
 * as "off": the safe side is the mode the page starts in anyway.
 */
export function readPracticeFlag(backend: FlagStorage): boolean {
  try {
    return backend()?.getItem(PRACTICE_FLAG_KEY) === ON;
  } catch {
    return false;
  }
}

/**
 * Remember (or forget) that practice is on. A storage that refuses the write
 * is ignored: the mode still works for this visit, it just will not survive a
 * reload — which is how the app behaved before the flag existed.
 */
export function writePracticeFlag(backend: FlagStorage, on: boolean): void {
  try {
    const storage = backend();
    if (!storage) return;
    if (on) storage.setItem(PRACTICE_FLAG_KEY, ON);
    else storage.removeItem(PRACTICE_FLAG_KEY);
  } catch {
    // Blocked or full storage: nothing to do (see above).
  }
}
