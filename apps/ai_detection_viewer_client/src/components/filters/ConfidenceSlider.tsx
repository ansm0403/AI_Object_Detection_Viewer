'use client';

import { SECTION_TITLE_CLASS } from '@/components/workspace';

type Props = {
  value: number;
  onChange: (v: number) => void;
  // (F5) What the 0–1 threshold is called. COCO filters its own detections by
  // "Confidence"; evaluate mode uses the same control as the model's "Min score".
  label?: string;
  title?: string;
  /**
   * The lowest value the slider goes to (default 0). Evaluate mode passes the
   * score the prediction file was written with: below it nothing more can come
   * in, so the slider used to read "0.00" while 0.05 was in effect (usage
   * finding #33).
   */
  min?: number;
  /**
   * (F10 step C) The highest value the slider goes to (default 1). A result
   * file whose scores go above 1 passes its own top, so that every box of the
   * file can be reached with the slider.
   */
  max?: number;
};

const STEP = 0.01;

export function ConfidenceSlider({ value, onChange, label = 'Confidence', title, min = 0, max = 1 }: Props) {
  // A value from before the floor was known (or from another mode) is shown at
  // the floor: the text never names a threshold that is not in effect.
  const shown = Math.min(Math.max(value, min), max);
  return (
    <label className="flex items-center gap-3 text-xs text-zinc-300 select-none" title={title}>
      <span className={SECTION_TITLE_CLASS}>
        {label}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={STEP}
        value={shown}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-32 accent-sky-400 cursor-pointer"
      />
      <span className="tabular-nums text-zinc-100 w-10 text-right">
        {shown.toFixed(2)}
      </span>
    </label>
  );
}
