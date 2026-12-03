import { describe, expect, it } from 'vitest';
import {
  LANG_STORAGE_KEY,
  chooseLang,
  readStoredLang,
  tr,
  writeStoredLang,
  type LangStorage,
} from './language';

describe('chooseLang', () => {
  it('takes the stored choice over the browser language', () => {
    expect(chooseLang('en', 'ko-KR')).toBe('en');
    expect(chooseLang('ko', 'en-US')).toBe('ko');
  });

  it('follows the browser when nothing usable is stored', () => {
    expect(chooseLang(null, 'ko')).toBe('ko');
    expect(chooseLang(null, 'ko-KR')).toBe('ko');
    expect(chooseLang(null, 'KO-kr')).toBe('ko');
    expect(chooseLang('fr', 'ko')).toBe('ko');
  });

  it('is English for every other language, and when the browser does not say', () => {
    expect(chooseLang(null, 'en-US')).toBe('en');
    expect(chooseLang(null, 'ja')).toBe('en');
    // "kok" (Konkani) starts with the same two letters.
    expect(chooseLang(null, 'kok-IN')).toBe('en');
    expect(chooseLang(null, undefined)).toBe('en');
  });
});

describe('tr', () => {
  it('returns the version of the language', () => {
    expect(tr('en', 'Select a box', '박스를 고르세요')).toBe('Select a box');
    expect(tr('ko', 'Select a box', '박스를 고르세요')).toBe('박스를 고르세요');
  });
});

describe('the stored choice', () => {
  it('is written under its own key and read back', () => {
    const data = new Map<string, string>();
    const backend: LangStorage = () => ({
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
    });
    expect(readStoredLang(backend)).toBeNull();
    writeStoredLang(backend, 'ko');
    expect([...data]).toEqual([[LANG_STORAGE_KEY, 'ko']]);
    expect(readStoredLang(backend)).toBe('ko');
  });

  it('survives a storage that is missing or throws', () => {
    const blocked: LangStorage = () => {
      throw new Error('storage is blocked');
    };
    expect(readStoredLang(blocked)).toBeNull();
    expect(() => writeStoredLang(blocked, 'ko')).not.toThrow();
    expect(readStoredLang(() => undefined)).toBeNull();
    expect(() => writeStoredLang(() => undefined, 'ko')).not.toThrow();
  });
});
