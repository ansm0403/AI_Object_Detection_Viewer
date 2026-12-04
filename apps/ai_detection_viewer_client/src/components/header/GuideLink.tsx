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
 * It sits with the controls on the left of the top bar (after Practice in
 * Review), as a word: "Guide", or "가이드" on the Korean screen. It was first a
 * round "?" at the right end of the bar, which the user did not find
 * (2026-12-04: "오른쪽 끝이 눈에 잘 들어오지 않네", then "물음표를 떼고 글자만
 * 붙여줘. 한글판에는 '가이드'"). The Korean word is the user's exception to
 * F12's rule that control names stay English.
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
      title={t('Open the guide in a new tab (in Korean)', '사용법을 새 탭에서 엽니다')}
      onClick={(event) => {
        // A mouse click must not leave the focus here: Enter would open
        // another tab while the reviewer is using the keys.
        if (event.detail > 0) event.currentTarget.blur();
      }}
      className="inline-flex h-6 shrink-0 items-center rounded-md px-2 text-[11px] font-medium whitespace-nowrap text-sky-200 ring-1 ring-inset ring-sky-400/45 transition-colors hover:bg-sky-500/10 hover:ring-sky-300/70"
    >
      {t('Guide', '가이드')}
    </Link>
  );
}
