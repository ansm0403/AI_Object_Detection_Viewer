/**
 * (F12) The language of the SENTENCES on screen: tooltips, hints, explanations,
 * warnings. Names stay English in both languages — buttons, headings, terms,
 * class names, short counts — so that a sentence can refer to a button by the
 * text that is on it.
 *
 * The two versions of a sentence are written next to each other where it is
 * used (`tr(lang, 'English', '한글')`), without a translation library: there are
 * two languages and no per-language URLs. Pure; no React, no store.
 */

export type Lang = 'en' | 'ko';

/** localStorage key of the language the user picked with the button. */
export const LANG_STORAGE_KEY = 'ai-detection-viewer.lang';

/** The sentence in the language asked for. */
export function tr<T>(lang: Lang, en: T, ko: T): T {
  return lang === 'ko' ? ko : en;
}

/**
 * The language the app opens in: the one picked before, else the browser's own
 * (Korean for "ko" / "ko-KR"), else English.
 *
 * @param stored   What the storage holds. Anything but 'en' / 'ko' counts as nothing.
 * @param browser  The browser's preferred language (`navigator.language`).
 */
export function chooseLang(stored: string | null, browser: string | undefined): Lang {
  if (stored === 'en' || stored === 'ko') return stored;
  return /^ko(-|$)/i.test(browser ?? '') ? 'ko' : 'en';
}

/** Where the choice is kept. `undefined` = no storage here (server render, tests). */
export type LangStorage = () => Pick<Storage, 'getItem' | 'setItem'> | undefined;

/** The stored choice; `null` when there is none or the storage is blocked. */
export function readStoredLang(backend: LangStorage): string | null {
  try {
    return backend()?.getItem(LANG_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Remember the choice. A storage that refuses is ignored: the language still holds for this visit. */
export function writeStoredLang(backend: LangStorage, lang: Lang): void {
  try {
    backend()?.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Blocked or full storage: nothing to do (see above).
  }
}
