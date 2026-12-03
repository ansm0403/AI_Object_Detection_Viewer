'use client';

import { useLanguageStore } from '@/store';
import { useTr } from './useTr';

/**
 * (F12) Switches the sentences on screen between English and Korean. It names
 * the language a click switches TO, in that language.
 *
 * It sits in the timeline's scene row: the top bar has no room for it (measured:
 * with every count at four digits and "Not saved" the bar wrapped at 1024 and
 * 1400px), and the timeline is in the same place in every mode.
 */
export function LanguageButton() {
  const lang = useLanguageStore((state) => state.lang);
  const setLang = useLanguageStore((state) => state.setLang);
  const t = useTr();
  const next = lang === 'ko' ? 'en' : 'ko';
  return (
    <button
      type="button"
      data-part="language"
      lang={next}
      title={t(
        'Show the sentences in Korean. Button names and terms stay English.',
        '문장을 영어로 바꿉니다. 버튼 이름과 용어는 늘 영어입니다.',
      )}
      onClick={(event) => {
        setLang(next);
        // A mouse click must not leave the focus here: Space / Enter would
        // switch the language again while the reviewer is judging a box.
        if (event.detail > 0) event.currentTarget.blur();
      }}
      // A fixed width: the row must not move when the text changes.
      className="inline-flex h-6 w-[52px] shrink-0 items-center justify-center rounded text-[11px] font-medium text-sky-200 ring-1 ring-inset ring-sky-400/45 transition-colors hover:bg-sky-500/10 hover:ring-sky-300/70"
    >
      {next === 'ko' ? '한국어' : 'English'}
    </button>
  );
}
