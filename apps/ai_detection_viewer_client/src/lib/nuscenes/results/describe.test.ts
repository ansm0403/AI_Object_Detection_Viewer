import { describe, expect, it } from 'vitest';
import {
  describeCoverage,
  describeInputs,
  describeLeftOut,
  describeScoreRange,
  formatFileSize,
  formatReadTime,
} from './describe';
import { selectLabelIdsOfClasses } from './label-classes';
import type { ResultFileSummary } from './read-file';

const summary = (over: Partial<ResultFileSummary> = {}): ResultFileSummary => ({
  framesInFile: 6019,
  framesUsed: 162,
  framesSkipped: 5857,
  framesUnreadable: 0,
  framesNotCovered: 242,
  boxesInFile: 483959,
  boxesRead: 13279,
  boxesLeftOut: 0,
  leftOutBy: { 'not-an-object': 0, position: 0, size: 0, rotation: 0, class: 0, score: 0 },
  scoreMin: 0.1004,
  scoreMax: 0.9712,
  classes: [],
  maxBoxesInFrame: 145,
  boxLimit: 500,
  framesOverBoxLimit: 0,
  scoresOutOfRange: 0,
  scenes: [
    { scene: 'scene-0061', frames: 39, framesUsed: 0, boxes: 0 },
    { scene: 'scene-0103', frames: 40, framesUsed: 40, boxes: 3000 },
    { scene: 'scene-0553', frames: 41, framesUsed: 41, boxes: 3000 },
    { scene: 'scene-0655', frames: 41, framesUsed: 0, boxes: 0 },
  ],
  inputs: {},
  synthetic: false,
  ...over,
});

describe('formatFileSize', () => {
  it('uses the unit a person would say, in decimal units', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(812)).toBe('812 B');
    expect(formatFileSize(812_000)).toBe('812 KB');
    expect(formatFileSize(1_305_779)).toBe('1.3 MB');
    expect(formatFileSize(5_800_000)).toBe('5.8 MB');
    expect(formatFileSize(224_899_254)).toBe('225 MB');
    expect(formatFileSize(1_100_000_000)).toBe('1.1 GB');
  });

  it('does not print "1000 KB"', () => {
    expect(formatFileSize(999_600)).toBe('1.0 MB');
    expect(formatFileSize(999_400)).toBe('999 KB');
  });

  it('prints a dash for a size that is not one', () => {
    expect(formatFileSize(Number.NaN)).toBe('—');
    expect(formatFileSize(-1)).toBe('—');
  });
});

describe('formatReadTime', () => {
  it('prints seconds with one decimal, and milliseconds when it was quick', () => {
    expect(formatReadTime(812)).toBe('0.8 s');
    expect(formatReadTime(3640)).toBe('3.6 s');
    expect(formatReadTime(45.4)).toBe('45 ms');
    expect(formatReadTime(Number.NaN)).toBe('—');
  });
});

describe('describeCoverage', () => {
  it('counts the frames used against all frames of the app, and the scenes that have any', () => {
    expect(describeCoverage(summary({ framesUsed: 81 }))).toBe('81 of 161 frames · 2 of 4 scenes');
  });
});

describe('describeInputs', () => {
  it('names what the file says the model used', () => {
    expect(describeInputs({ camera: false, lidar: true, radar: false, map: false, external: false })).toBe('LiDAR only');
    expect(describeInputs({ camera: true, lidar: true })).toBe('camera + LiDAR');
    expect(describeInputs({ camera: true, lidar: true, radar: true, map: true, external: true })).toBe(
      'camera + LiDAR + radar + map + external data',
    );
  });

  it('says nothing when the file says nothing (no flag, or every flag false)', () => {
    expect(describeInputs({})).toBeNull();
    expect(describeInputs({ camera: false, lidar: false })).toBeNull();
  });
});

describe('describeScoreRange', () => {
  it('prints the lowest and the highest score of the boxes read', () => {
    expect(describeScoreRange(summary())).toBe('0.10 – 0.97');
    expect(describeScoreRange(summary({ scoreMin: null, scoreMax: null }))).toBe('—');
  });
});

describe('describeLeftOut', () => {
  it('is null when every box was read', () => {
    expect(describeLeftOut(summary())).toBeNull();
  });

  it('lists the reasons, most frequent first', () => {
    const leftOutBy = { 'not-an-object': 0, position: 0, size: 1, rotation: 0, class: 1203, score: 2 };
    expect(describeLeftOut(summary({ boxesLeftOut: 1206, leftOutBy }))).toBe(
      '1,203 unknown detection_name · 2 no detection_score · 1 no usable size',
    );
  });
});

describe('selectLabelIdsOfClasses', () => {
  const labels = [
    { id: 'a', class: 'car' },
    { id: 'b', class: 'person' },
    { id: 'c', class: 'static_object.bicycle_rack' },
    { id: 'd', class: 'movable_object.trafficcone' },
    { id: 'e', class: 'bus' },
  ];

  it('keeps every label when no class is chosen — also the ones the task leaves out', () => {
    expect([...selectLabelIdsOfClasses(labels, new Set())]).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('keeps a label by the detection class it counts as', () => {
    expect([...selectLabelIdsOfClasses(labels, new Set(['pedestrian']))]).toEqual(['b']);
    expect([...selectLabelIdsOfClasses(labels, new Set(['traffic_cone', 'car']))]).toEqual(['a', 'd']);
  });

  it('does not match a label by its own name when that is not a detection class', () => {
    expect([...selectLabelIdsOfClasses(labels, new Set(['person']))]).toEqual([]);
    expect([...selectLabelIdsOfClasses(labels, new Set(['static_object.bicycle_rack']))]).toEqual([]);
  });
});
