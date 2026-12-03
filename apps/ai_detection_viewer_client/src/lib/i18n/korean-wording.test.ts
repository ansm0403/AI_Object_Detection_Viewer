import { describe, expect, it } from 'vitest';
import { EGO_MARKER_LEGEND_KO } from '@/lib/geometry';
import {
  describeProgress,
  exportReach,
  queueDoneText,
  queueRemainingText,
  resetWording,
} from '@/lib/review';
import { PATH_SWITCH, describeNoPath, pathLegend } from '@/lib/tracks';

// (F12) What a translation must not lose: the numbers, and the caveats of
// Immutable Rule #6. The English wording is pinned next to each module.
describe('Korean wording', () => {
  it('keeps every number of the progress tooltip', () => {
    const counts = { total: 2424, reviewed: 9, approved: 4, rejected: 3, unsure: 2 };
    expect(describeProgress(counts, 5, 1, 'ko')).toBe(
      '이 장면의 박스 2424개 중 9개를 검수했습니다(모든 프레임). 승인 4개, 반려 3개(아직 고치지 않은 것 1개), 판단 불가 2개 · 고친 박스 5개',
    );
  });

  it('keeps the hidden boxes of the review queue, and leaves the short counts English', () => {
    const wording = queueRemainingText({ remaining: 0, hiddenInFrame: 35 }, 'ko');
    expect(wording.text).toBe('0 to review');
    expect(wording.title).toContain('35개');
    expect(queueDoneText({ hasNextFrame: true, hiddenInFrame: 35, hiddenInScene: 0 }, 'ko')).toContain('35개');
    expect(queueDoneText({ hasNextFrame: false, hiddenInFrame: 0, hiddenInScene: 7 }, 'ko')).toContain('7개');
  });

  it('still says what is not measured and what is not to scale (Rule #6)', () => {
    expect(pathLegend('ko').line).toContain('잰 것이 아닙니다');
    expect(PATH_SWITCH.titleKo).toContain('잰 것이 아닙니다');
    expect(EGO_MARKER_LEGEND_KO).toContain('실제 크기가 아닙니다');
  });

  it('names what a delete takes, how far it reaches, what stays, and that there is no undo', () => {
    const real = resetWording({ practice: false, count: 12, sceneCount: 10 }, 'ko');
    expect(real.label).toBe('Delete all reviews…'); // a menu item's name stays English
    expect(real.armed.action).toContain('12개');
    expect(real.armed.what).toBe('실제 검수 기록 · 장면 10개 전부 · 되돌릴 수 없습니다');
    expect(real.armed.kept).toBe('남는 것: 연습 검수 기록 · 표본 검수 판정 · 고친 박스');
    const practice = resetWording({ practice: true, count: 1, sceneCount: 10 }, 'ko');
    expect(practice.armed.what).toContain('연습 검수 기록');
    expect(practice.armed.kept).toContain('실제 검수 기록');
  });

  it('says how far a download reaches', () => {
    expect(exportReach({ practice: true, scenesCovered: 1, scenesTotal: 10 }, 'ko')).toBe('이 장면만');
    expect(exportReach({ practice: false, scenesCovered: 3, scenesTotal: 10 }, 'ko')).toBe('장면 10개 중 3개');
  });

  it('is English unless Korean is asked for', () => {
    expect(describeNoPath({ kind: 'no-selection' })).toBe('select a box to see its path');
    expect(describeNoPath({ kind: 'no-selection' }, 'ko')).toBe('박스를 고르면 지나간 길이 보입니다');
  });
});
