import { create } from 'zustand';
import { chooseLang, readStoredLang, writeStoredLang, type Lang, type LangStorage } from '@/lib/i18n';

export type LanguageStore = {
  lang: Lang;
  /** The user picked a language: use it and remember it. */
  setLang: (lang: Lang) => void;
  /** The language to open in (stored choice, else the browser's). Called once, after mount. */
  loadLang: () => void;
};

const browserStorage: LangStorage = () =>
  typeof window === 'undefined' ? undefined : window.localStorage;

/**
 * (F12) The language of the sentences on screen. Its own small store: it has
 * nothing to do with the frame, the selection or the filters, so changing it
 * must not touch them.
 *
 * Starts in English on the server AND in the browser's first render, so the two
 * match; `loadLang` then sets the real one (the same pattern as the review
 * store's `skipHydration`).
 */
export const useLanguageStore = create<LanguageStore>((set) => ({
  lang: 'en',
  setLang: (lang) => {
    writeStoredLang(browserStorage, lang);
    set({ lang });
  },
  loadLang: () =>
    set({
      lang: chooseLang(
        readStoredLang(browserStorage),
        typeof navigator === 'undefined' ? undefined : navigator.language,
      ),
    }),
}));
