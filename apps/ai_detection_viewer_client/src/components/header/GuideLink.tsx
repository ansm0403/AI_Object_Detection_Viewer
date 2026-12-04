'use client';

import Link from 'next/link';
import { useTr } from '@/components/language';

/**
 * (F13) Opens the usage guide (`/guide`) in a new tab.
 *
 * A new tab, not a drawer or the same tab: the app tab keeps its mode, scene,
 * frame, filters and selection while the reader goes back and forth (a
 * same-tab visit would reload the app and reset all of them).
 *
 * It sits at the right end of the top bar, where help usually is. Measured
 * before building (docs/plan-feature/F13_usage_guide.md §2.5): at 1024–1536px in
 * every mode the bar's line count is the same with and without it, and the
 * timeline's frame cells keep their width.
 *
 * The guide is written in Korean only, so the English tooltip says so.
 */
export function GuideLink() {
  const t = useTr();
  return (
    <Link
      href="/guide"
      // Not fetched ahead: most visits never open the guide.
      prefetch={false}
      target="_blank"
      rel="noopener"
      data-part="guide"
      aria-label="Guide"
      title={t('Open the guide in a new tab (in Korean)', '사용법을 새 탭에서 엽니다')}
      onClick={(event) => {
        // A mouse click must not leave the focus here: Enter would open
        // another tab while the reviewer is using the keys.
        if (event.detail > 0) event.currentTarget.blur();
      }}
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-sky-200 ring-1 ring-inset ring-sky-400/45 transition-colors hover:bg-sky-500/10 hover:ring-sky-300/70"
    >
      ?
    </Link>
  );
}
