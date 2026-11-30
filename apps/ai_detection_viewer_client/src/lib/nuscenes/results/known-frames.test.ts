import { describe, expect, it } from 'vitest';
import { knownFramesOf } from './known-frames';

const scenes = [{ name: 's1' }, { name: 's2' }, { name: 's3' }];
const loaded = new Map([
  ['s1', { frames: [{ id: 'a' }, { id: 'b' }] }],
  ['s2', { frames: [{ id: 'c' }] }],
  ['s3', { frames: [{ id: 'd' }] }],
]);

describe('knownFramesOf', () => {
  it('lists every frame with its scene once all scenes are ready, in catalog order', () => {
    const states = new Map([['s1', 'ready'], ['s2', 'ready'], ['s3', 'ready']]);
    expect([...(knownFramesOf(scenes, states, loaded) ?? [])]).toEqual([
      ['a', 's1'],
      ['b', 's1'],
      ['c', 's2'],
      ['d', 's3'],
    ]);
  });

  it('is null while any scene is still loading or was not requested yet', () => {
    expect(knownFramesOf(scenes, new Map([['s1', 'ready'], ['s2', 'loading'], ['s3', 'ready']]), loaded)).toBeNull();
    expect(knownFramesOf(scenes, new Map([['s1', 'ready'], ['s2', 'ready']]), loaded)).toBeNull();
    expect(knownFramesOf(scenes, new Map(), loaded)).toBeNull();
  });

  it('does not wait for a scene that failed: its frames are simply not there', () => {
    const states = new Map([['s1', 'ready'], ['s2', 'failed'], ['s3', 'ready']]);
    const withoutS2 = new Map([...loaded].filter(([name]) => name !== 's2'));
    expect([...(knownFramesOf(scenes, states, withoutS2) ?? [])].map(([id]) => id)).toEqual(['a', 'b', 'd']);
  });

  it('is null without a catalog or with an empty one', () => {
    expect(knownFramesOf(null, new Map(), loaded)).toBeNull();
    expect(knownFramesOf(undefined, new Map(), loaded)).toBeNull();
    expect(knownFramesOf([], new Map(), loaded)).toBeNull();
  });
});
