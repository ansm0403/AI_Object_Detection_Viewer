import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { useViewerStore, createInitialState } from './viewer-store';
import { DISTANCE_MAX } from '@/lib/ui/distance';

beforeEach(() => {
  // Partial reset: resets state fields without replacing action references.
  // createInitialState() returns a fresh Set on every call, so tests cannot
  // accidentally share a mutable Set across runs (Edge_#3.md Case 2).
  useViewerStore.setState(createInitialState());
});

describe('setSelectedObject', () => {
  it('sets selectedObjectId', () => {
    useViewerStore.getState().setSelectedObject('obj-1');
    expect(useViewerStore.getState().selectedObjectId).toBe('obj-1');
  });

  it('clears selectedObjectId when null is passed', () => {
    useViewerStore.getState().setSelectedObject('obj-1');
    useViewerStore.getState().setSelectedObject(null);
    expect(useViewerStore.getState().selectedObjectId).toBeNull();
  });
});

describe('setSelectedFrame', () => {
  it('sets selectedFrameId', () => {
    useViewerStore.getState().setSelectedFrame('frame-1');
    expect(useViewerStore.getState().selectedFrameId).toBe('frame-1');
  });
});

describe('setConfidenceThreshold', () => {
  it('sets a value within [0, 1]', () => {
    useViewerStore.getState().setConfidenceThreshold(0.5);
    expect(useViewerStore.getState().confidenceThreshold).toBe(0.5);
  });

  it('clamps values below 0 to 0', () => {
    useViewerStore.getState().setConfidenceThreshold(-0.5);
    expect(useViewerStore.getState().confidenceThreshold).toBe(0);
  });

  it('clamps values above 1 to 1', () => {
    useViewerStore.getState().setConfidenceThreshold(1.5);
    expect(useViewerStore.getState().confidenceThreshold).toBe(1);
  });
});

// (F10 step C) An uploaded 3D result file may hold scores outside 0 … 1. The
// MIN SCORE slider then runs over the file's own range, and the store must let
// the value through — the first build clamped it to 0 … 1, so the slider moved
// and nothing below 0 or above 1 was ever reached (Edge_F#10 Case 15).
describe('setConfidenceThreshold with the bounds of a file', () => {
  const FILE = { min: -0.1, max: 3.46 };

  it('keeps a value inside the given bounds, also below 0 and above 1', () => {
    useViewerStore.getState().setConfidenceThreshold(-0.1, FILE);
    expect(useViewerStore.getState().confidenceThreshold).toBe(-0.1);
    useViewerStore.getState().setConfidenceThreshold(2.75, FILE);
    expect(useViewerStore.getState().confidenceThreshold).toBe(2.75);
  });

  it('clamps to the given bounds, not to 0 … 1', () => {
    useViewerStore.getState().setConfidenceThreshold(-7, FILE);
    expect(useViewerStore.getState().confidenceThreshold).toBe(-0.1);
    useViewerStore.getState().setConfidenceThreshold(99, FILE);
    expect(useViewerStore.getState().confidenceThreshold).toBe(3.46);
  });

  it('without bounds the rule is still 0 … 1 — the next plain call brings the value back in', () => {
    useViewerStore.getState().setConfidenceThreshold(2.75, FILE);
    useViewerStore.getState().setConfidenceThreshold(2.75);
    expect(useViewerStore.getState().confidenceThreshold).toBe(1);
  });

  it('does not trust bounds that are not a range: 0 … 1 is used', () => {
    for (const broken of [
      { min: Number.NaN, max: 5 },
      { min: -5, max: Number.POSITIVE_INFINITY },
      { min: 4, max: 2 },
    ]) {
      useViewerStore.getState().setConfidenceThreshold(3, broken);
      expect(useViewerStore.getState().confidenceThreshold).toBe(1);
      useViewerStore.getState().setConfidenceThreshold(-3, broken);
      expect(useViewerStore.getState().confidenceThreshold).toBe(0);
    }
  });

  it('still ignores a value that is not a number', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    useViewerStore.getState().setConfidenceThreshold(0.4, FILE);
    useViewerStore.getState().setConfidenceThreshold(Number.NaN, FILE);
    expect(useViewerStore.getState().confidenceThreshold).toBe(0.4);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

// Edge_#3.md Case 1 — non-finite inputs must NOT corrupt the threshold field.
// A NaN threshold would silently break the Step 7 filter selector since
// `confidence >= NaN` is always false (every detection would vanish).
describe('setConfidenceThreshold non-finite inputs', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it('ignores NaN and keeps the previous value', () => {
    useViewerStore.getState().setConfidenceThreshold(0.5);
    useViewerStore.getState().setConfidenceThreshold(Number.NaN);
    expect(useViewerStore.getState().confidenceThreshold).toBe(0.5);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('ignores +Infinity and keeps the previous value', () => {
    useViewerStore.getState().setConfidenceThreshold(0.3);
    useViewerStore.getState().setConfidenceThreshold(Number.POSITIVE_INFINITY);
    expect(useViewerStore.getState().confidenceThreshold).toBe(0.3);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('ignores -Infinity and keeps the previous value', () => {
    useViewerStore.getState().setConfidenceThreshold(0.7);
    useViewerStore.getState().setConfidenceThreshold(Number.NEGATIVE_INFINITY);
    expect(useViewerStore.getState().confidenceThreshold).toBe(0.7);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });
});

describe('setMaxDistance', () => {
  it('sets a finite value', () => {
    useViewerStore.getState().setMaxDistance(40);
    expect(useViewerStore.getState().maxDistance).toBe(40);
  });

  it('clamps negative values to 0', () => {
    useViewerStore.getState().setMaxDistance(-10);
    expect(useViewerStore.getState().maxDistance).toBe(0);
  });

  it('ignores non-finite values and keeps the previous value', () => {
    const warnSpy = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    useViewerStore.getState().setMaxDistance(35);
    useViewerStore.getState().setMaxDistance(Number.NaN);
    expect(useViewerStore.getState().maxDistance).toBe(35);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });
});

describe('toggleClass', () => {
  it('adds a class when not present', () => {
    useViewerStore.getState().toggleClass('person');
    expect(useViewerStore.getState().visibleClasses.has('person')).toBe(true);
  });

  it('removes a class when already present', () => {
    useViewerStore.getState().toggleClass('person');
    useViewerStore.getState().toggleClass('person');
    expect(useViewerStore.getState().visibleClasses.has('person')).toBe(false);
  });

  it('does not affect other classes', () => {
    useViewerStore.getState().toggleClass('person');
    useViewerStore.getState().toggleClass('car');
    useViewerStore.getState().toggleClass('person'); // remove
    const classes = useViewerStore.getState().visibleClasses;
    expect(classes.has('car')).toBe(true);
    expect(classes.has('person')).toBe(false);
  });

  it('produces a new Set instance on each call', () => {
    const before = useViewerStore.getState().visibleClasses;
    useViewerStore.getState().toggleClass('person');
    const after = useViewerStore.getState().visibleClasses;
    expect(before).not.toBe(after);
  });
});

describe('slice independence', () => {
  it('setSelectedObject does not mutate confidenceThreshold or visibleClasses', () => {
    useViewerStore.getState().setConfidenceThreshold(0.7);
    useViewerStore.getState().toggleClass('person');
    const snapClasses = useViewerStore.getState().visibleClasses;

    useViewerStore.getState().setSelectedObject('obj-1');

    const state = useViewerStore.getState();
    expect(state.confidenceThreshold).toBe(0.7);
    expect(state.visibleClasses).toBe(snapClasses);
  });

  it('toggleClass does not mutate selectedObjectId or selectedFrameId', () => {
    useViewerStore.getState().setSelectedObject('obj-1');
    useViewerStore.getState().setSelectedFrame('frame-1');

    useViewerStore.getState().toggleClass('person');

    const state = useViewerStore.getState();
    expect(state.selectedObjectId).toBe('obj-1');
    expect(state.selectedFrameId).toBe('frame-1');
  });

  it('setConfidenceThreshold does not mutate selectedObjectId or visibleClasses', () => {
    useViewerStore.getState().setSelectedObject('obj-2');
    useViewerStore.getState().toggleClass('car');
    const snapClasses = useViewerStore.getState().visibleClasses;

    useViewerStore.getState().setConfidenceThreshold(0.9);

    const state = useViewerStore.getState();
    expect(state.selectedObjectId).toBe('obj-2');
    expect(state.visibleClasses).toBe(snapClasses);
  });
});

describe('resetFilters', () => {
  it('restores confidenceThreshold to 0, visibleClasses to empty, and maxDistance to its default', () => {
    useViewerStore.getState().setConfidenceThreshold(0.7);
    useViewerStore.getState().toggleClass('person');
    useViewerStore.getState().toggleClass('car');
    useViewerStore.getState().setMaxDistance(25);

    useViewerStore.getState().resetFilters();

    const state = useViewerStore.getState();
    expect(state.confidenceThreshold).toBe(0);
    expect(state.visibleClasses.size).toBe(0);
    expect(state.visibleClasses).toBeInstanceOf(Set);
    expect(state.maxDistance).toBe(DISTANCE_MAX);
  });

  it('does not affect selectedObjectId or selectedFrameId', () => {
    useViewerStore.getState().setSelectedObject('obj-1');
    useViewerStore.getState().setSelectedFrame('frame-1');
    useViewerStore.getState().setConfidenceThreshold(0.5);

    useViewerStore.getState().resetFilters();

    const state = useViewerStore.getState();
    expect(state.selectedObjectId).toBe('obj-1');
    expect(state.selectedFrameId).toBe('frame-1');
  });
});

// Edge_#3.md Case 2 — the factory must hand out independent Set instances so
// callers cannot share a mutable visibleClasses Set by accident.
describe('createInitialState', () => {
  it('returns a fresh visibleClasses Set on each call', () => {
    const a = createInitialState();
    const b = createInitialState();
    expect(a.visibleClasses).not.toBe(b.visibleClasses);
  });

  it('returns the documented default state', () => {
    const s = createInitialState();
    expect(s.selectedFrameId).toBeNull();
    expect(s.selectedObjectId).toBeNull();
    expect(s.confidenceThreshold).toBe(0);
    expect(s.visibleClasses.size).toBe(0);
    expect(s.maxDistance).toBe(DISTANCE_MAX);
  });
});
