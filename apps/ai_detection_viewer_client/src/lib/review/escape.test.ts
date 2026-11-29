import { describe, expect, it } from 'vitest';
import { escapeHint, escapeTarget } from './escape';

describe('escapeTarget — one press, one thing', () => {
  it('drops the selection when something is selected', () => {
    expect(escapeTarget({ editing: false, sampleCheck: false, hasSelection: true })).toBe('deselect');
  });

  it('does nothing when nothing is selected', () => {
    expect(escapeTarget({ editing: false, sampleCheck: false, hasSelection: false })).toBeNull();
  });

  it('leaves the sample check — with or without a box selected, never "deselect"', () => {
    expect(escapeTarget({ editing: false, sampleCheck: true, hasSelection: true })).toBe('exit-sample-check');
    expect(escapeTarget({ editing: false, sampleCheck: true, hasSelection: false })).toBe('exit-sample-check');
  });

  it('is nobody’s here while a box is being edited: the editor closes itself and the box stays selected', () => {
    expect(escapeTarget({ editing: true, sampleCheck: false, hasSelection: true })).toBeNull();
    // Editing takes precedence over everything else that could be on screen.
    expect(escapeTarget({ editing: true, sampleCheck: true, hasSelection: true })).toBeNull();
  });
});

describe('escapeHint — what the 3D view says Escape does', () => {
  it('says "deselect" in the ordinary modes, selected or not', () => {
    expect(escapeHint({ editing: false, sampleCheck: false })).toBe('deselect');
  });

  it('says nothing where Escape is written on a button of its own', () => {
    expect(escapeHint({ editing: true, sampleCheck: false })).toBeNull();
    expect(escapeHint({ editing: false, sampleCheck: true })).toBeNull();
  });
});
