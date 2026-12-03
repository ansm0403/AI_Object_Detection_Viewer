import { describe, expect, it } from 'vitest';
import { describeRow, type ResultRow } from '@/lib/detection3d';
import { OUTCOME_HINT_KO, describeResult, describeUnappliedEdits } from '@/lib/evaluation';
import { describeAccepted, readResultStream } from '@/lib/nuscenes/results';
import { NUSCENES_DETECTION_RULES } from '@/lib/nuscenes/results';
import { SAMPLE_VERDICT_HINT_KO, clearWording, describeEstimate } from '@/lib/sampling';
import { describeCondition, describeValue } from '@/lib/search';

// (F12, step C) The Korean sentences of the numbers: what must survive a
// translation is the number, the range, and the caveat (Immutable Rule #6).

const rules = { minScore: 0.25, iouThreshold: 0.3 };

describe('Korean: the sample estimate', () => {
  it('never reads as a count of the whole set: the sample, "about", and a range', () => {
    const estimate = { count: 41, judged: 100, share: 0.41, low: 0.32, high: 0.5 };
    expect(describeEstimate(estimate, 1452, 'ko')).toBe('표본 100개 중 41개. 전체 1,452개로 보면 약 32–50%로 추정');
    expect(describeEstimate(null, 1452, 'ko')).toContain('추정할 수 없습니다');
  });

  it('keeps that "real object" is not a statement about the class', () => {
    expect(SAMPLE_VERDICT_HINT_KO['real-object']).toContain('클래스까지 맞혔다는 뜻은 아닙니다');
  });

  it('says what clearing deletes and what it keeps', () => {
    const wording = clearWording(100, 'ko');
    expect(wording.armed.action).toContain('100개');
    expect(wording.armed.what).toContain('되돌릴 수 없습니다');
    expect(wording.armed.kept).toBe('남는 것: 실제 검수 기록 · 연습 검수 기록 · 고친 박스');
  });
});

describe('Korean: why a result is what it is', () => {
  it('names the rule that decided, with its number', () => {
    expect(
      describeResult(
        {
          kind: 'missed',
          objectId: 'a',
          class: 'car',
          distance: 12,
          nearest: { predictionId: 'p', class: 'car', score: 0.1, iou: 0.6, reason: 'below-min-score' },
        } as never,
        rules as never,
        'ko',
      ),
    ).toBe('가장 가까운 모델 박스: car 0.10 · IoU 0.60 — 점수가 Min score 0.25보다 낮습니다');
  });

  it('uses the glossary words for the outcomes', () => {
    expect(OUTCOME_HINT_KO.found).toMatch(/^찾음/);
    expect(OUTCOME_HINT_KO.missed).toMatch(/^놓침/);
    expect(OUTCOME_HINT_KO['false-alarm']).toMatch(/^헛짚음/);
    expect(OUTCOME_HINT_KO['not-scored']).toMatch(/^채점 제외/);
  });

  it('says why a 3D label is left out, with the range of its class', () => {
    const row: ResultRow = { kind: 'not-scored', id: 'a', labelId: 'a', boxId: null, class: 'car', distance: 61, score: null, why: 'range' };
    expect(describeRow(row, NUSCENES_DETECTION_RULES, 2, 0.3, 'ko')).toBe('우리 차에서 61.0 m 떨어져 있습니다. car 클래스는 50 m까지만 채점합니다');
  });

  it('says that box edits are not applied', () => {
    expect(describeUnappliedEdits(3, 'ko')).toBe('원래 라벨 기준 · 고친 박스 3개는 반영되지 않습니다');
    expect(describeUnappliedEdits(0, 'ko')).toBeNull();
  });
});

describe('Korean: the search', () => {
  it('words a condition and what its number counts', () => {
    expect(describeCondition({ kind: 'objects', class: 'person', within: 20, min: 5 }, 'ko')).toBe('20 m 안의 person ≥ 5');
    // A sum over the photos, not a number of objects (usage finding #43).
    expect(describeValue({ kind: 'model', what: 'missed', min: 15 }, 23, 6, 'ko')).toBe('모델이 놓친 라벨 23개 (사진 6장의 합)');
  });
});

describe('Korean: an uploaded file', () => {
  const read = (text: string, lang?: 'en' | 'ko') =>
    readResultStream(new Blob([text]).stream(), new Map([['f1', 'scene-0001']]), { lang });

  it('is refused in the language the read was asked for', async () => {
    const ko = await read('', 'ko');
    const en = await read('');
    expect(ko).toMatchObject({ status: 'rejected', reason: 'empty', message: '빈 파일입니다.' });
    expect(en).toMatchObject({ status: 'rejected', reason: 'empty', message: 'The file is empty.' });
  });

  it('says what would work', () => {
    expect(describeAccepted(10, 'ko')).toContain('장면 10개');
  });
});
