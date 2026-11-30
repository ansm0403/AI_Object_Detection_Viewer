import { describe, expect, it } from 'vitest';
import { isPredictionId, predictionId } from '@/lib/evaluation/parse';
import { frameOfModelBoxId, isModelBoxId, modelBoxId } from './ids';
import { DEFAULT_MIN_SCORE_3D, countModelBoxes, scoreSliderFloor, selectModelBoxes } from './select';
import type { ModelBox3D } from './types';

const FRAME = 'ca9a282c9e77460f8360f564131a8af5';

const box = (index: number, name: string, score: number): ModelBox3D => ({
  id: modelBoxId(FRAME, index),
  frameId: FRAME,
  class: name,
  score,
  center: [0, 0, 0],
  size: [2, 4, 1.5],
  rotation: [1, 0, 0, 0],
  velocity: null,
  attribute: null,
});

describe('model box ids', () => {
  it('names the frame and the position, and reads the frame back', () => {
    const id = modelBoxId(FRAME, 17);
    expect(id).toBe(`det3d:${FRAME}:17`);
    expect(frameOfModelBoxId(id)).toBe(FRAME);
  });

  it('never looks like a label id or a 2D prediction id, and those never look like it', () => {
    const id = modelBoxId(FRAME, 0);
    expect(isModelBoxId(id)).toBe(true);
    expect(isPredictionId(id)).toBe(false);
    expect(isModelBoxId(predictionId(FRAME, 'CAM_FRONT', 0))).toBe(false);
    expect(isModelBoxId(FRAME)).toBe(false);
    expect(isModelBoxId('')).toBe(false);
    expect(isModelBoxId(null)).toBe(false);
    expect(isModelBoxId(undefined)).toBe(false);
  });

  it('gives no frame for anything that is not a model box id', () => {
    expect(frameOfModelBoxId(FRAME)).toBeNull();
    expect(frameOfModelBoxId(null)).toBeNull();
    expect(frameOfModelBoxId('det3d:')).toBeNull();
    expect(frameOfModelBoxId('det3d::3')).toBeNull();
  });

  it('reads the frame back when the frame id itself has a colon', () => {
    expect(frameOfModelBoxId(modelBoxId('a:b', 4))).toBe('a:b');
  });
});

describe('selectModelBoxes', () => {
  const boxes = [box(0, 'car', 0.4), box(1, 'pedestrian', 0.9), box(2, 'car', 0.2), box(3, 'bus', 0.4)];
  const all = new Set<string>();

  it('keeps boxes at or above the minimum score, highest score first', () => {
    expect(selectModelBoxes(boxes, { minScore: 0.3, classes: all }).map((b) => b.id)).toEqual([
      boxes[1].id,
      boxes[0].id,
      boxes[3].id,
    ]);
  });

  it('keeps the file order between boxes of equal score', () => {
    const picked = selectModelBoxes(boxes, { minScore: 0, classes: all });
    expect(picked.map((b) => b.score)).toEqual([0.9, 0.4, 0.4, 0.2]);
    expect(picked[1].id).toBe(boxes[0].id);
    expect(picked[2].id).toBe(boxes[3].id);
  });

  it('treats the score as inclusive', () => {
    expect(selectModelBoxes(boxes, { minScore: 0.4, classes: all })).toHaveLength(3);
    expect(selectModelBoxes(boxes, { minScore: 0.41, classes: all })).toHaveLength(1);
  });

  it('keeps only the chosen classes; an empty set means every class', () => {
    expect(selectModelBoxes(boxes, { minScore: 0, classes: new Set(['car']) })).toHaveLength(2);
    expect(selectModelBoxes(boxes, { minScore: 0, classes: new Set(['trailer']) })).toHaveLength(0);
    expect(selectModelBoxes(boxes, { minScore: 0, classes: all })).toHaveLength(4);
  });

  it('countModelBoxes counts exactly what selectModelBoxes keeps', () => {
    for (const filter of [
      { minScore: 0, classes: all },
      { minScore: 0.4, classes: all },
      { minScore: 0.3, classes: new Set(['car']) },
      { minScore: 0.95, classes: all },
    ]) {
      expect(countModelBoxes(boxes, filter)).toBe(selectModelBoxes(boxes, filter).length);
    }
    expect(countModelBoxes(undefined, { minScore: 0, classes: all })).toBe(0);
  });

  it('does not change the list it was given, and takes a missing frame as no boxes', () => {
    const before = boxes.map((b) => b.id);
    selectModelBoxes(boxes, { minScore: 0, classes: all });
    expect(boxes.map((b) => b.id)).toEqual(before);
    expect(selectModelBoxes(undefined, { minScore: 0, classes: all })).toEqual([]);
  });
});

describe('scoreSliderFloor', () => {
  it('rounds the lowest score in the file DOWN to the slider step', () => {
    expect(scoreSliderFloor(0.1)).toBe(0.1);
    expect(scoreSliderFloor(0.1004)).toBe(0.1);
    expect(scoreSliderFloor(0.2999)).toBe(0.29);
    expect(scoreSliderFloor(0.05, 0.05)).toBe(0.05);
  });

  it('stays inside 0 … 1 and is 0 when there is no score', () => {
    expect(scoreSliderFloor(null)).toBe(0);
    expect(scoreSliderFloor(-3)).toBe(0);
    expect(scoreSliderFloor(7)).toBe(1);
    expect(scoreSliderFloor(Number.NaN)).toBe(0);
  });

  it('the resting value is not below a typical file floor', () => {
    expect(DEFAULT_MIN_SCORE_3D).toBe(0.3);
  });
});
