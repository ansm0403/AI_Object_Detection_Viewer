import { describe, expect, it } from 'vitest';
import { FIELD_STEPS, formatFieldValue, parseFieldText, stepFieldValue } from './fields';

describe('formatFieldValue', () => {
  it('lengths with two decimals, the heading with one', () => {
    expect(formatFieldValue('length', 4.268)).toBe('4.27');
    expect(formatFieldValue('lift', 0.3)).toBe('0.30');
    expect(formatFieldValue('heading', 171.46)).toBe('171.5');
  });

  it('never writes "-0.00": a value that rounds to zero is zero', () => {
    expect(formatFieldValue('lift', -0.001)).toBe('0.00');
    expect(formatFieldValue('heading', -0.04)).toBe('0.0');
    expect(formatFieldValue('lift', -0.01)).toBe('-0.01');
  });
});

describe('parseFieldText', () => {
  it('reads a number, with spaces around it', () => {
    expect(parseFieldText('4.27')).toBe(4.27);
    expect(parseFieldText('  12.5 ')).toBe(12.5);
    expect(parseFieldText('-0.25')).toBe(-0.25);
    expect(parseFieldText('1e1')).toBe(10);
  });

  it('reads a decimal comma as a point', () => {
    expect(parseFieldText('-0,15')).toBe(-0.15);
  });

  it('half-typed numbers are numbers: "4." is 4, "-" is not one yet', () => {
    expect(parseFieldText('4.')).toBe(4);
    expect(parseFieldText('.5')).toBe(0.5);
    expect(parseFieldText('-')).toBeNull();
  });

  it('what is not a number is null — never NaN or Infinity', () => {
    for (const text of ['', '   ', 'abc', '사점오', 'Infinity', '-Infinity', 'NaN', '1,5,5', '4.2.7', '4 2']) {
      expect(parseFieldText(text)).toBeNull();
    }
  });
});

describe('stepFieldValue', () => {
  it('↑ / ↓ change a length by 1 cm, with Shift by 10 cm', () => {
    expect(stepFieldValue('length', 4.27, 1)).toBe(4.28);
    expect(stepFieldValue('length', 4.27, -1)).toBe(4.26);
    expect(stepFieldValue('width', 1.77, 1, true)).toBe(1.87);
    expect(stepFieldValue('lift', 0, -1, true)).toBe(-0.1);
    expect(FIELD_STEPS.length).toEqual([0.01, 0.1]);
  });

  it('the heading by half a degree, with Shift by five', () => {
    expect(stepFieldValue('heading', 171.5, 1)).toBe(172);
    expect(stepFieldValue('heading', 171.5, -1, true)).toBe(166.5);
  });

  it('many steps never show a rounding tail (4.279999…)', () => {
    let value = 4.27;
    for (let i = 0; i < 100; i += 1) value = stepFieldValue('length', value, 1);
    expect(value).toBe(5.27);
    for (let i = 0; i < 100; i += 1) value = stepFieldValue('length', value, -1);
    expect(value).toBe(4.27);
  });

  it('steps from a value with more decimals land on the field’s grid', () => {
    // a box that is really 4.268 m long shows "4.27"; one step up shows "4.28"
    expect(stepFieldValue('length', 4.268, 1)).toBe(4.28);
  });

  it('a step that lands on zero is 0, not -0', () => {
    expect(Object.is(stepFieldValue('lift', 0.01, -1), 0)).toBe(true);
    expect(Object.is(stepFieldValue('lift', -0.01, 1), 0)).toBe(true);
  });

  it('does not clamp: the limits of a box belong to setBoxField', () => {
    expect(stepFieldValue('length', 0.1, -1, true)).toBe(0);
    expect(stepFieldValue('heading', 180, 1)).toBe(180.5);
  });
});
