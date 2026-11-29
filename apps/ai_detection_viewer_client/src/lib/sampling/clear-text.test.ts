import { describe, expect, it } from 'vitest';
import { clearWording } from './clear-text';

describe('clearWording', () => {
  it('names the action and its reach before any click', () => {
    expect(clearWording(100)).toMatchObject({ label: 'Clear all verdicts…', reach: 'this sample check' });
  });

  it('armed: how many, which records, and that the reviews and edits are kept', () => {
    expect(clearWording(100).armed).toEqual({
      action: 'Click again to clear all 100 verdicts',
      what: 'sample-check verdicts · no undo',
      kept: 'kept: your reviews · practice reviews · box edits',
    });
  });

  it('one verdict reads as one', () => {
    expect(clearWording(1).armed.action).toBe('Click again to clear 1 verdict');
  });
});
