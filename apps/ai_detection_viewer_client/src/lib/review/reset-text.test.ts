import { describe, expect, it } from 'vitest';
import { resetWording } from './reset-text';

describe('resetWording', () => {
  it('names the action by what it does and says how far it reaches before any click', () => {
    const wording = resetWording({ practice: false, count: 33, sceneCount: 10 });
    expect(wording.label).toBe('Delete all reviews…');
    expect(wording.reach).toBe('all scenes');
  });

  it('real mode: the real reviews go, in every scene; practice, sample verdicts and edits stay', () => {
    expect(resetWording({ practice: false, count: 33, sceneCount: 10 }).armed).toEqual({
      action: 'Click again to delete all 33 reviews',
      what: 'your real reviews · in all 10 scenes · no undo',
      kept: 'kept: practice reviews · sample-check verdicts · box edits',
    });
  });

  it('practice mode: the practice reviews go and the real ones are named as kept', () => {
    expect(resetWording({ practice: true, count: 8, sceneCount: 10 }).armed).toEqual({
      action: 'Click again to delete all 8 reviews',
      what: 'practice reviews · in all 10 scenes · no undo',
      kept: 'kept: your real reviews · sample-check verdicts · box edits',
    });
  });

  it('never names the same record set as both deleted and kept', () => {
    for (const practice of [true, false]) {
      const { what, kept } = resetWording({ practice, count: 2, sceneCount: 10 }).armed;
      const deleted = what.split(' · ')[0];
      expect(kept).not.toContain(deleted);
    }
  });

  it('one record reads as one review', () => {
    expect(resetWording({ practice: false, count: 1, sceneCount: 10 }).armed.action).toBe(
      'Click again to delete 1 review',
    );
  });

  it('without a scene count it still says every scene', () => {
    expect(resetWording({ practice: false, count: 2 }).armed.what).toBe(
      'your real reviews · in all scenes · no undo',
    );
    expect(resetWording({ practice: false, count: 2, sceneCount: 1 }).armed.what).toBe(
      'your real reviews · in all scenes · no undo',
    );
  });
});
