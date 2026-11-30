import { describe, expect, it } from 'vitest';
import { isModelBoxId } from '@/lib/detection3d';
import { __testing as parserTesting } from '../parser';
import {
  DETECTION_CLASSES,
  DETECTION_CLASS_CHIPS,
  DETECTION_CLASS_SET,
  detectionClassOfLabel,
} from './classes';
import { NUSCENES_MAX_BOXES_PER_FRAME, NUSCENES_SCORE_RANGE } from './limits';
import { readResultBox } from './read-box';
import { buildResultFile, readResultStream, type KnownFrames, type ResultFileOutcome } from './read-file';
import { createResultScanner } from './scanner';

const encoder = new TextEncoder();

const rawBox = (over: Record<string, unknown> = {}) => ({
  sample_token: 'f1',
  translation: [601.25, 1647.5, 1.125],
  size: [1.9, 4.6, 1.7],
  rotation: [0.9238795, 0, 0, 0.3826834],
  velocity: [1.5, -0.25],
  detection_name: 'car',
  detection_score: 0.5,
  attribute_name: 'vehicle.moving',
  ...over,
});

// Two scenes of the "app": s1 has f1, f2, f3; s2 has g1, g2.
const KNOWN: KnownFrames = new Map([
  ['f1', 's1'],
  ['f2', 's1'],
  ['f3', 's1'],
  ['g1', 's2'],
  ['g2', 's2'],
]);

function build(value: unknown | string, known: KnownFrames = KNOWN): ResultFileOutcome {
  const scanner = createResultScanner(new Set(known.keys()));
  scanner.push(encoder.encode(typeof value === 'string' ? value : JSON.stringify(value)));
  return buildResultFile(scanner.end(), known);
}

const accepted = (outcome: ResultFileOutcome) => {
  if (outcome.status !== 'accepted') throw new Error(`rejected: ${outcome.reason}`);
  return outcome;
};
const rejected = (outcome: ResultFileOutcome) => {
  if (outcome.status !== 'rejected') throw new Error('accepted');
  return outcome;
};

describe('detection classes', () => {
  it('are the ten names of the benchmark', () => {
    expect(DETECTION_CLASSES).toHaveLength(10);
    expect(new Set(DETECTION_CLASSES).size).toBe(10);
  });

  it('the chip order is the same ten names, each once', () => {
    expect([...DETECTION_CLASS_CHIPS].sort()).toEqual([...DETECTION_CLASSES].sort());
  });

  it('maps every label class the parser shortens, and the four it keeps in full', () => {
    // The class a label ends up with for each nuScenes category the task scores.
    const byCategory: Record<string, string> = {
      'vehicle.car': 'car',
      'vehicle.truck': 'truck',
      'vehicle.bus.bendy': 'bus',
      'vehicle.bus.rigid': 'bus',
      'vehicle.trailer': 'trailer',
      'vehicle.construction': 'construction_vehicle',
      'human.pedestrian.adult': 'pedestrian',
      'human.pedestrian.child': 'pedestrian',
      'human.pedestrian.construction_worker': 'pedestrian',
      'human.pedestrian.police_officer': 'pedestrian',
      'vehicle.motorcycle': 'motorcycle',
      'vehicle.bicycle': 'bicycle',
      'movable_object.trafficcone': 'traffic_cone',
      'movable_object.barrier': 'barrier',
    };
    for (const [category, expected] of Object.entries(byCategory)) {
      expect(detectionClassOfLabel(parserTesting.mapCategory(category))).toBe(expected);
    }
    // every one of the ten is reachable
    expect(new Set(Object.values(byCategory))).toEqual(new Set(DETECTION_CLASSES));
  });

  it('leaves out the nine categories the task does not score', () => {
    for (const category of [
      'animal',
      'human.pedestrian.personal_mobility',
      'human.pedestrian.stroller',
      'human.pedestrian.wheelchair',
      'movable_object.debris',
      'movable_object.pushable_pullable',
      'static_object.bicycle_rack',
      'vehicle.emergency.ambulance',
      'vehicle.emergency.police',
    ]) {
      expect(detectionClassOfLabel(parserTesting.mapCategory(category))).toBeNull();
    }
    expect(detectionClassOfLabel('toString')).toBeNull();
    expect(detectionClassOfLabel('')).toBeNull();
  });

  it('`person` is exactly the four pedestrian categories of the task', () => {
    const persons = Object.entries(parserTesting.CATEGORY_MAP)
      .filter(([, name]) => name === 'person')
      .map(([category]) => category)
      .sort();
    expect(persons).toEqual([
      'human.pedestrian.adult',
      'human.pedestrian.child',
      'human.pedestrian.construction_worker',
      'human.pedestrian.police_officer',
    ]);
  });
});

describe('readResultBox', () => {
  const read = (over: Record<string, unknown> = {}) => readResultBox(rawBox(over), 'f1', 3, DETECTION_CLASS_SET);

  it('keeps the values as the file writes them', () => {
    const reading = read();
    if (!reading.ok) throw new Error(reading.problem);
    expect(reading.box).toEqual({
      id: 'det3d:f1:3',
      frameId: 'f1',
      class: 'car',
      score: 0.5,
      center: [601.25, 1647.5, 1.125],
      size: [1.9, 4.6, 1.7],
      rotation: [expect.closeTo(0.9238795, 6), 0, 0, expect.closeTo(0.3826834, 6)],
      velocity: [1.5, -0.25],
      attribute: 'vehicle.moving',
    });
    expect(isModelBoxId(reading.box.id)).toBe(true);
  });

  it('files the box under the key it is listed under, not under its own sample_token', () => {
    const reading = readResultBox(rawBox({ sample_token: 'other' }), 'f2', 0, DETECTION_CLASS_SET);
    if (!reading.ok) throw new Error(reading.problem);
    expect(reading.box.frameId).toBe('f2');
    expect(reading.box.id).toBe('det3d:f2:0');
  });

  it('scales the rotation to length 1', () => {
    const reading = read({ rotation: [2, 0, 0, 0] });
    if (!reading.ok) throw new Error(reading.problem);
    expect(reading.box.rotation).toEqual([1, 0, 0, 0]);
  });

  it('reads a missing, short or NaN velocity as "none" and keeps the box', () => {
    for (const velocity of [undefined, null, [1], [null, null], ['1', '2'], [1, 2, 3]]) {
      const reading = read({ velocity });
      if (!reading.ok) throw new Error(reading.problem);
      expect(reading.box.velocity).toBeNull();
    }
  });

  it('reads an empty or missing attribute as none', () => {
    for (const attribute_name of ['', undefined, null, 3]) {
      const reading = read({ attribute_name });
      if (!reading.ok) throw new Error(reading.problem);
      expect(reading.box.attribute).toBeNull();
    }
  });

  it('names the first thing that is wrong', () => {
    const problem = (over: Record<string, unknown>) => {
      const reading = read(over);
      return reading.ok ? null : reading.problem;
    };
    expect(problem({ translation: [1, 2] })).toBe('position');
    expect(problem({ translation: [1, 2, null] })).toBe('position');
    expect(problem({ translation: '1,2,3' })).toBe('position');
    expect(problem({ size: [1, 2, 0] })).toBe('size');
    expect(problem({ size: [1, -2, 3] })).toBe('size');
    expect(problem({ size: undefined })).toBe('size');
    expect(problem({ rotation: [1, 0, 0] })).toBe('rotation');
    expect(problem({ rotation: [0, 0, 0, 0] })).toBe('rotation');
    expect(problem({ detection_name: 'vehicle.car' })).toBe('class');
    expect(problem({ detection_name: undefined })).toBe('class');
    expect(problem({ detection_name: 'toString' })).toBe('class');
    expect(problem({ detection_score: '0.5' })).toBe('score');
    expect(problem({ detection_score: null })).toBe('score');
    expect(problem({ translation: [], detection_score: null })).toBe('position');
  });

  it('does not take a non-object for a box', () => {
    for (const raw of [null, 3, 'box', [1, 2, 3], undefined]) {
      expect(readResultBox(raw, 'f1', 0, DETECTION_CLASS_SET)).toEqual({ ok: false, problem: 'not-an-object' });
    }
  });

  it('accepts a score outside 0 … 1 (the official loader does not check it either)', () => {
    expect(read({ detection_score: 1.5 }).ok).toBe(true);
    expect(read({ detection_score: -0.25 }).ok).toBe(true);
  });
});

describe('buildResultFile', () => {
  const FILE = {
    meta: { use_camera: false, use_lidar: true },
    results: {
      f1: [rawBox({ detection_score: 0.9 }), rawBox({ detection_name: 'pedestrian', detection_score: 0.2 })],
      f2: [],
      g1: [rawBox({ detection_name: 'bus', detection_score: 0.6 }), rawBox({ size: [0, 1, 1] })],
      x1: [rawBox(), rawBox()],
      x2: [rawBox()],
    },
  };

  it('accepts a file that covers some frames of the app, and says what it used and skipped', () => {
    const { results, summary } = accepted(build(FILE));
    expect([...results.byFrame.keys()].sort()).toEqual(['f1', 'f2', 'g1']);
    expect(results.byFrame.get('f1')?.map((b) => b.id)).toEqual(['det3d:f1:0', 'det3d:f1:1']);
    expect(results.byFrame.get('f2')).toEqual([]);
    expect(summary.framesInFile).toBe(5);
    expect(summary.framesUsed).toBe(3);
    expect(summary.framesSkipped).toBe(2);
    expect(summary.framesNotCovered).toBe(2); // f3 and g2
    expect(summary.framesUnreadable).toBe(0);
    expect(summary.boxesInFile).toBe(7);
    expect(summary.boxesRead).toBe(3);
    expect(summary.boxesLeftOut).toBe(1);
    expect(summary.leftOutBy.size).toBe(1);
    expect(summary.maxBoxesInFrame).toBe(2);
  });

  it('keeps the position of a box in the file as its id even when a box before it was left out', () => {
    const { results } = accepted(build({ results: { f1: [rawBox({ size: [0, 0, 0] }), rawBox()] } }));
    expect(results.byFrame.get('f1')?.map((b) => b.id)).toEqual(['det3d:f1:1']);
  });

  it('reports the score range and the classes of the boxes it read', () => {
    const { summary } = accepted(build(FILE));
    expect(summary.scoreMin).toBe(0.2);
    expect(summary.scoreMax).toBe(0.9);
    expect(summary.classes).toEqual([
      { name: 'bus', boxes: 1 },
      { name: 'car', boxes: 1 },
      { name: 'pedestrian', boxes: 1 },
    ]);
  });

  it('reports the coverage per scene, in the order of the scenes', () => {
    const { summary } = accepted(build(FILE));
    expect(summary.scenes).toEqual([
      { scene: 's1', frames: 3, framesUsed: 2, boxes: 2 },
      { scene: 's2', frames: 2, framesUsed: 1, boxes: 1 },
    ]);
  });

  it('reads the input flags that are there, and only those', () => {
    expect(accepted(build(FILE)).summary.inputs).toEqual({ camera: false, lidar: true });
    expect(accepted(build({ results: FILE.results })).summary.inputs).toEqual({});
    expect(accepted(build({ meta: 'x', results: FILE.results })).summary.inputs).toEqual({});
    expect(accepted(build({ meta: { use_lidar: 'yes' }, results: FILE.results })).summary.inputs).toEqual({});
  });

  it('marks a file that says it is synthetic — and no other', () => {
    expect(accepted(build(FILE)).summary.synthetic).toBe(false);
    expect(accepted(build({ meta: { synthetic: true }, results: FILE.results })).summary.synthetic).toBe(true);
    expect(accepted(build({ meta: { synthetic: 'true' }, results: FILE.results })).summary.synthetic).toBe(false);
  });

  it('accepts a file whose frames are all empty lists: the model found nothing', () => {
    const { summary } = accepted(build({ results: { f1: [], f2: [] } }));
    expect(summary.framesUsed).toBe(2);
    expect(summary.boxesRead).toBe(0);
    expect(summary.scoreMin).toBeNull();
    expect(summary.scoreMax).toBeNull();
  });

  it('counts a frame of the app whose value is not a list as unreadable, and uses the rest', () => {
    const { summary, results } = accepted(build('{"results":{"f1":{"a":1},"f2":null,"f3":[],"x9":[]}}'));
    expect(summary.framesUsed).toBe(1);
    expect(summary.framesUnreadable).toBe(2);
    expect(summary.framesSkipped).toBe(1);
    expect(summary.framesNotCovered).toBe(2);
    expect(results.byFrame.has('f1')).toBe(false);
  });

  describe('rejects, with the reason', () => {
    const reason = (value: unknown | string) => rejected(build(value)).reason;

    it('an empty file', () => {
      expect(reason('')).toBe('empty');
      expect(reason(' \n')).toBe('empty');
    });

    it('a file that is not a JSON object', () => {
      expect(reason('sample_token,x,y\n')).toBe('not-json');
      expect(reason('[{"sample_token":"f1"}]')).toBe('not-json');
      expect(reason('PK\u0003\u0004zip')).toBe('not-json');
    });

    it('a file that is cut off', () => {
      const text = JSON.stringify(FILE);
      expect(reason(text.slice(0, text.length - 40))).toBe('incomplete');
    });

    it('one of this app’s own exports — also when it is cut off', () => {
      const own = JSON.stringify({ format: 'ai-detection-viewer/review@3', scenes: [] });
      expect(reason(own)).toBe('own-file');
      expect(reason(own.slice(0, own.length - 3))).toBe('own-file');
      expect(rejected(build(own)).message).toContain('ai-detection-viewer/review@3');
      expect(reason({ format: 'ai-detection-viewer/predictions@2', frames: [] })).toBe('own-file');
    });

    it('a JSON object without results, naming what it has instead', () => {
      const outcome = rejected(build({ images: [], annotations: [], categories: [] }));
      expect(outcome.reason).toBe('no-results');
      expect(outcome.message).toContain('images, annotations, categories');
    });

    it('results that is not a map', () => {
      expect(reason({ results: [rawBox()] })).toBe('results-not-map');
      expect(reason('{"results": null}')).toBe('results-not-map');
    });

    it('results that is empty', () => {
      expect(reason({ meta: {}, results: {} })).toBe('no-frames');
    });

    it('a result for other frames, saying how many frames it has and how many the app holds', () => {
      const outcome = rejected(build({ results: { x1: [rawBox()], x2: [], x3: [] } }));
      expect(outcome.reason).toBe('no-known-frame');
      expect(outcome.framesInFile).toBe(3);
      expect(outcome.message).toContain('3 frames');
      expect(outcome.message).toContain('5 frames');
    });

    it('a result whose boxes for this app’s frames are all unusable', () => {
      expect(reason({ results: { f1: [rawBox({ detection_name: 'Car' }), { x: 1 }], x1: [rawBox()] } })).toBe(
        'no-readable-box',
      );
    });

    it('frames of the app that are all unreadable count as no frame of the app', () => {
      expect(reason('{"results":{"f1":null,"f2":7}}')).toBe('no-known-frame');
    });
  });
});

describe('readResultStream', () => {
  const streamOf = (text: string, chunk: number) => {
    const bytes = encoder.encode(text);
    let at = 0;
    return new ReadableStream<Uint8Array>({
      pull(controller) {
        if (at >= bytes.length) controller.close();
        else {
          controller.enqueue(bytes.slice(at, at + chunk));
          at += chunk;
        }
      },
    });
  };

  it('reads a stream in pieces and reports progress up to the last byte', async () => {
    const text = JSON.stringify({ meta: {}, results: { f1: [rawBox()], x1: [rawBox()] } });
    const seen: number[] = [];
    const outcome = await readResultStream(streamOf(text, 11), KNOWN, {
      bytesTotal: text.length,
      onProgress: (p) => seen.push(p.bytesRead),
    });
    expect(accepted(outcome).summary.boxesRead).toBe(1);
    expect(seen[seen.length - 1]).toBe(encoder.encode(text).length);
    expect(seen.length).toBeGreaterThan(5);
    for (let i = 1; i < seen.length; i += 1) expect(seen[i]).toBeGreaterThan(seen[i - 1]);
  });

  it('answers with a rejection — never a throw — for a stream that is not a result', async () => {
    const outcome = await readResultStream(streamOf('not json at all', 4), KNOWN);
    expect(rejected(outcome).reason).toBe('not-json');
  });

  // (step C) The benchmark's own loader refuses a file with a frame of more
  // than 500 boxes. Here the file is ACCEPTED and the frames are counted — over
  // the whole file, as the loader checks every frame.
  it('counts the frames over the benchmark’s 500 boxes, in used and in skipped frames alike', async () => {
    const boxes = (n: number) => Array.from({ length: n }, () => rawBox());
    const text = JSON.stringify({
      results: { f1: boxes(501), f2: boxes(500), x1: boxes(733), x2: boxes(3) },
    });
    const { summary } = accepted(await readResultStream(streamOf(text, 4096), KNOWN));
    expect(summary.boxLimit).toBe(NUSCENES_MAX_BOXES_PER_FRAME);
    expect(summary.framesOverBoxLimit).toBe(2); // f1 (used) and x1 (skipped); exactly 500 is allowed
    expect(summary.maxBoxesInFrame).toBe(733);
    expect(summary.boxesRead).toBe(1001); // nothing is cut: f1's 501 and f2's 500
  });

  it('counts no frame over the limit in an ordinary file', async () => {
    const text = JSON.stringify({ results: { f1: [rawBox()], f2: [] } });
    expect(accepted(await readResultStream(streamOf(text, 64), KNOWN)).summary.framesOverBoxLimit).toBe(0);
  });
});

describe('scores outside 0 … 1 (step C)', () => {
  it('are read as they are, and counted', () => {
    const { summary, results } = accepted(
      build({
        results: {
          f1: [
            rawBox({ detection_score: -0.25 }),
            rawBox({ detection_score: 0 }),
            rawBox({ detection_score: 1 }),
            rawBox({ detection_score: 3.5 }),
          ],
        },
      }),
    );
    expect(summary.boxesRead).toBe(4);
    expect(summary.scoresOutOfRange).toBe(2); // 0 and 1 are inside
    expect(summary.scoreMin).toBe(-0.25);
    expect(summary.scoreMax).toBe(3.5);
    expect(results.byFrame.get('f1')?.map((b) => b.score)).toEqual([-0.25, 0, 1, 3.5]);
  });

  it('are zero for a file inside the range', () => {
    expect(accepted(build({ results: { f1: [rawBox()] } })).summary.scoresOutOfRange).toBe(0);
  });

  it('the range is the format’s: 0 … 1', () => {
    expect(NUSCENES_SCORE_RANGE).toEqual([0, 1]);
  });
});
