import type { BoxField } from './gestures';

/**
 * The number fields of the box editor (F8), as data: how a field's value is
 * written, how a typed text is read, and what one press of ↑ / ↓ does. Pure —
 * the panel only shows these and passes the result on (Immutable Rule #3).
 */

/** Decimals a field is shown with: centimetres for lengths, a tenth of a degree for the heading. */
export const FIELD_DECIMALS: Record<BoxField, number> = {
  length: 2,
  width: 2,
  height: 2,
  lift: 2,
  heading: 1,
};

/**
 * What one press of ↑ / ↓ adds to a field: [plain, with Shift].
 * 1 cm / 10 cm for the lengths, 0.5° / 5° for the heading — the smallest step
 * is the last digit the field shows (for the heading: half a degree, which a
 * box a few metres long shows as a centimetre or two at its ends).
 */
export const FIELD_STEPS: Record<BoxField, readonly [number, number]> = {
  length: [0.01, 0.1],
  width: [0.01, 0.1],
  height: [0.01, 0.1],
  lift: [0.01, 0.1],
  heading: [0.5, 5],
};

/** A field's value as text. "-0.00" is written "0.00": it is not a change. */
export function formatFieldValue(field: BoxField, value: number): string {
  const digits = FIELD_DECIMALS[field];
  const text = value.toFixed(digits);
  return Number(text) === 0 ? (0).toFixed(digits) : text;
}

/**
 * The number a typed text stands for, or `null` when it is not one (empty,
 * letters, `Infinity`, two decimal marks). A decimal comma is read as a point:
 * a Korean or German keyboard layout may give one.
 */
export function parseFieldText(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

/**
 * The value after one press of ↑ (`1`) or ↓ (`-1`). The result is rounded to
 * the field's decimals, so repeated steps never show "4.279999".
 */
export function stepFieldValue(
  field: BoxField,
  value: number,
  direction: 1 | -1,
  large = false,
): number {
  const step = FIELD_STEPS[field][large ? 1 : 0];
  const scale = 10 ** FIELD_DECIMALS[field];
  return Math.round((value + direction * step) * scale) / scale || 0;
}
