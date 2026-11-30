import { create } from 'zustand';
import { DISTANCE_MAX } from '@/lib/ui/distance';

type ViewerState = {
  selectedFrameId: string | null;
  selectedObjectId: string | null;
  confidenceThreshold: number;
  visibleClasses: Set<string>;
  // (F2-A) Max distance in metres for the nuScenes distance filter. Boxes
  // farther than this from the ego vehicle are hidden. Default = DISTANCE_MAX
  // (the slider's max), i.e. "show all" — the filter is off until the user
  // drags it down. Inert on COCO frames (estimated z, no distance slider shown).
  maxDistance: number;
};

type ViewerActions = {
  setSelectedFrame: (id: string) => void;
  setSelectedObject: (id: string | null) => void;
  /**
   * @param bounds  The range the value is kept in. Omitted → 0 … 1, which is
   *                what a confidence or a model's score normally is. (F10 step
   *                C) An uploaded result file whose scores leave 0 … 1 passes
   *                the file's own range, so that the slider can reach every
   *                box of it; nothing else passes bounds.
   */
  setConfidenceThreshold: (v: number, bounds?: ThresholdBounds) => void;
  toggleClass: (className: string) => void;
  setMaxDistance: (v: number) => void;
  resetFilters: () => void;
};

export type ViewerStore = ViewerState & ViewerActions;

// Factory, not a frozen singleton: each call returns a fresh visibleClasses Set
// so that callers (tests, future store-reset paths) cannot accidentally share
// a mutable Set across instances. See docs/edgecases/Edge_#3.md Case 2.
export const createInitialState = (): ViewerState => ({
  selectedFrameId: null,
  selectedObjectId: null,
  confidenceThreshold: 0,
  visibleClasses: new Set<string>(),
  maxDistance: DISTANCE_MAX,
});

/** The two ends a threshold is kept between. */
export type ThresholdBounds = { min: number; max: number };

/** A confidence, and a model's score as the formats define it: 0 … 1. */
const UNIT_BOUNDS: ThresholdBounds = { min: 0, max: 1 };

/**
 * Keep `v` inside `bounds`. Bounds that are not a range (a non-finite end, or
 * the low end above the high one) are not trusted: 0 … 1 is used instead, so a
 * broken caller cannot switch the validation off.
 */
const clampTo = (v: number, bounds: ThresholdBounds): number => {
  const usable = Number.isFinite(bounds.min) && Number.isFinite(bounds.max) && bounds.min <= bounds.max;
  const { min, max } = usable ? bounds : UNIT_BOUNDS;
  return Math.min(max, Math.max(min, v));
};

export const useViewerStore = create<ViewerStore>((set) => ({
  ...createInitialState(),
  setSelectedFrame: (id) => set({ selectedFrameId: id }),
  setSelectedObject: (id) => set({ selectedObjectId: id }),
  setConfidenceThreshold: (v, bounds = UNIT_BOUNDS) => {
    if (!Number.isFinite(v)) {
      // NaN / ±Infinity would poison `confidence >= threshold` comparisons in
      // the Step 7 filter selector — every detection would vanish. Ignore the
      // call and keep the previous value. See Edge_#3.md Case 1.
      console.warn(
        `[viewer-store] setConfidenceThreshold ignored non-finite value: ${v}`
      );
      return;
    }
    set({ confidenceThreshold: clampTo(v, bounds) });
  },
  toggleClass: (className) =>
    set((state) => {
      const next = new Set(state.visibleClasses);
      if (next.has(className)) {
        next.delete(className);
      } else {
        next.add(className);
      }
      return { visibleClasses: next };
    }),
  setMaxDistance: (v) => {
    if (!Number.isFinite(v)) {
      // A NaN/∞ threshold would poison `distance <= maxDistance` in the
      // distance selector (NaN hides everything). Mirror the confidence guard:
      // ignore and keep the previous value. See Edge_#3.md Case 1.
      console.warn(`[viewer-store] setMaxDistance ignored non-finite value: ${v}`);
      return;
    }
    set({ maxDistance: Math.max(0, v) });
  },
  resetFilters: () =>
    set({ confidenceThreshold: 0, visibleClasses: new Set(), maxDistance: DISTANCE_MAX }),
}));
