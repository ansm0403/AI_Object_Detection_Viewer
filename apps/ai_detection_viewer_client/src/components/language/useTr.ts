'use client';

import { useCallback, useEffect } from 'react';
import { tr, type Lang } from '@/lib/i18n';
import { useLanguageStore } from '@/store';

/** The language on screen — for the wording functions of `lib/`, which take it as an argument. */
export function useLang(): Lang {
  return useLanguageStore((state) => state.lang);
}

/**
 * Picks the sentence of the language on screen: `const t = useTr()`, then
 * `t('Select a box to review', '검수할 박스를 고르세요')`. The function changes
 * only with the language, so it can be a hook dependency.
 */
export function useTr(): <T>(en: T, ko: T) => T {
  const lang = useLang();
  return useCallback(<T,>(en: T, ko: T) => tr(lang, en, ko), [lang]);
}

/** Once per page: load the language after mount, and tell the browser (`<html lang>`) which one it is. */
export function useLanguageSetup() {
  const loadLang = useLanguageStore((state) => state.loadLang);
  const lang = useLang();
  useEffect(() => {
    loadLang();
  }, [loadLang]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
}
