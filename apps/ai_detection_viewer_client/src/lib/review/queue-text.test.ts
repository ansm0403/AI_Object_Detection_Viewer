import { describe, expect, it } from 'vitest';
import { queueDoneText, queueRemainingText } from './queue-text';

describe('queueRemainingText', () => {
  it('is the plain count when the filters hide nothing unreviewed', () => {
    expect(queueRemainingText({ remaining: 40, hiddenInFrame: 0 })).toEqual({
      text: '40 to review',
      hidden: null,
      title: 'Unreviewed boxes in this list (after filters)',
    });
  });

  it('names the unreviewed boxes the filters hide — "0 to review" is not "frame done"', () => {
    const wording = queueRemainingText({ remaining: 0, hiddenInFrame: 35 });
    expect(wording.text).toBe('0 to review');
    expect(wording.hidden).toBe('35 hidden');
    expect(wording.title).toMatch(/35 more unreviewed boxes of this frame are hidden by the filters\.$/);
  });

  it('uses the singular for one hidden box', () => {
    expect(queueRemainingText({ remaining: 2, hiddenInFrame: 1 }).title).toMatch(
      /1 more unreviewed box of this frame is hidden by the filters\.$/,
    );
  });
});

describe('queueDoneText', () => {
  it('with another frame to go to: says the LIST is done when the frame is not', () => {
    expect(queueDoneText({ hasNextFrame: true, hiddenInFrame: 35, hiddenInScene: 2000 })).toBe(
      'List done · 35 hidden by filters',
    );
  });

  it('with another frame to go to and nothing hidden here: the sentence from before', () => {
    expect(queueDoneText({ hasNextFrame: true, hiddenInFrame: 0, hiddenInScene: 2000 })).toBe(
      'No unreviewed boxes left in this list',
    );
  });

  it('with no frame left: only what the filters show is done, or everything is', () => {
    expect(queueDoneText({ hasNextFrame: false, hiddenInFrame: 3, hiddenInScene: 12 })).toBe(
      'Nothing left with these filters · 12 unreviewed hidden',
    );
    expect(queueDoneText({ hasNextFrame: false, hiddenInFrame: 0, hiddenInScene: 0 })).toBe(
      'Every box is reviewed',
    );
  });
});
