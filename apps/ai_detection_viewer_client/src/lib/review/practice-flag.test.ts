import { describe, expect, it } from 'vitest';
import {
  PRACTICE_FLAG_KEY,
  readPracticeFlag,
  writePracticeFlag,
  type FlagStorage,
} from './practice-flag';

/** An in-memory stand-in for sessionStorage. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const backend: FlagStorage = () => ({
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  });
  return { data, backend };
}

const throwing: FlagStorage = () => {
  throw new Error('storage is blocked');
};
const refusing: FlagStorage = () => ({
  getItem: () => {
    throw new Error('read refused');
  },
  setItem: () => {
    throw new Error('quota exceeded');
  },
  removeItem: () => {
    throw new Error('remove refused');
  },
});

describe('practice flag (remembered per tab)', () => {
  it('is off when nothing was stored', () => {
    expect(readPracticeFlag(memoryStorage().backend)).toBe(false);
  });

  it('reads back as on after it was written on — a reload keeps practice mode', () => {
    const { backend } = memoryStorage();
    writePracticeFlag(backend, true);
    expect(readPracticeFlag(backend)).toBe(true);
  });

  it('turning it off removes the key instead of storing "off"', () => {
    const { backend, data } = memoryStorage();
    writePracticeFlag(backend, true);
    writePracticeFlag(backend, false);
    expect(readPracticeFlag(backend)).toBe(false);
    expect(data.has(PRACTICE_FLAG_KEY)).toBe(false);
  });

  it('writes only its own key', () => {
    const { backend, data } = memoryStorage({ 'ai-detection-viewer.review': '{"state":{}}' });
    writePracticeFlag(backend, true);
    writePracticeFlag(backend, false);
    expect([...data.keys()]).toEqual(['ai-detection-viewer.review']);
    expect(data.get('ai-detection-viewer.review')).toBe('{"state":{}}');
  });

  it.each(['true', '0', '', 'on', '{"practice":true}', ' 1'])(
    'treats an unknown stored value (%j) as off',
    (value) => {
      expect(readPracticeFlag(memoryStorage({ [PRACTICE_FLAG_KEY]: value }).backend)).toBe(false);
    },
  );

  it('is off where there is no storage (server render)', () => {
    expect(readPracticeFlag(() => undefined)).toBe(false);
    expect(() => writePracticeFlag(() => undefined, true)).not.toThrow();
  });

  it('never throws when storage is blocked: reads as off, writes are dropped', () => {
    expect(readPracticeFlag(throwing)).toBe(false);
    expect(readPracticeFlag(refusing)).toBe(false);
    expect(() => writePracticeFlag(throwing, true)).not.toThrow();
    expect(() => writePracticeFlag(refusing, true)).not.toThrow();
    expect(() => writePracticeFlag(refusing, false)).not.toThrow();
  });
});
