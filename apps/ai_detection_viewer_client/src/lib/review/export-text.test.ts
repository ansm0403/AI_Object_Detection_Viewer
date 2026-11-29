import { describe, expect, it } from 'vitest';
import { exportReach } from './export-text';

describe('exportReach', () => {
  it('real annotations, every scene loaded: all of them, with the number', () => {
    expect(exportReach({ practice: false, scenesCovered: 10, scenesTotal: 10 })).toBe('all 10 scenes');
  });

  it('real annotations while scenes are still loading: how many the file can hold', () => {
    expect(exportReach({ practice: false, scenesCovered: 4, scenesTotal: 10 })).toBe('4 of 10 scenes');
  });

  it('the practice set: the scene on screen only, whatever is loaded', () => {
    expect(exportReach({ practice: true, scenesCovered: 1, scenesTotal: 10 })).toBe('this scene only');
  });

  it('a one-scene catalog and an unknown catalog', () => {
    expect(exportReach({ practice: false, scenesCovered: 1, scenesTotal: 1 })).toBe('1 scene');
    expect(exportReach({ practice: false, scenesCovered: 0, scenesTotal: 0 })).toBe('all scenes');
  });
});
