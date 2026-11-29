'use client';

import { useCallback, useEffect, useState } from 'react';
import { readPracticeFlag, writePracticeFlag, type FlagStorage } from '@/lib/review';

/**
 * This tab's sessionStorage, or `undefined` during server rendering. Reading
 * `window.sessionStorage` can itself throw when storage is blocked; the
 * functions in `lib/review/practice-flag` catch that.
 */
const tabStorage: FlagStorage = () =>
  typeof window === 'undefined' ? undefined : window.sessionStorage;

/**
 * Practice mode's on / off switch, remembered across a reload of this tab
 * (see `lib/review/practice-flag` for why, and why per tab).
 *
 * Like the review records it is read AFTER mount: the server-rendered HTML and
 * the browser's first render both start with practice off, so they match. The
 * scene data has not arrived at that point, so the first boxes that ever reach
 * the screen are already the practice set — the real annotations are never
 * shown in between (`useScenes` keeps the workspace on "loading" until the
 * practice set is built).
 */
export function usePracticeMode(): [boolean, (on: boolean) => void] {
  const [practice, setPracticeState] = useState(false);
  useEffect(() => {
    if (readPracticeFlag(tabStorage)) setPracticeState(true);
  }, []);
  const setPractice = useCallback((on: boolean) => {
    writePracticeFlag(tabStorage, on);
    setPracticeState(on);
  }, []);
  return [practice, setPractice];
}
