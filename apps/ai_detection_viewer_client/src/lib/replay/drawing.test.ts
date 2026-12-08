import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FLOATS_PER_BOX, VERTICES_PER_BOX, writeBoxEdges } from './box-lines';
import { RenderQueue } from './render-queue';

describe('writeBoxEdges', () => {
  const edgesOf = (out: Float32Array, offset = 0) => {
    const list: [number[], number[]][] = [];
    for (let e = 0; e < 12; e += 1) {
      const o = offset + e * 6;
      list.push([Array.from(out.subarray(o, o + 3)), Array.from(out.subarray(o + 3, o + 6))]);
    }
    return list;
  };

  it('writes 12 edges whose lengths are the box\'s three sizes, four of each', () => {
    const out = new Float32Array(FLOATS_PER_BOX);
    expect(writeBoxEdges([0, 0, 0], [4, 2, 1], undefined, out, 0)).toBe(true);

    const lengths = edgesOf(out).map(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).sort((p, q) => p - q);
    expect(lengths).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4]);
    expect(VERTICES_PER_BOX * 3).toBe(FLOATS_PER_BOX);
  });

  it('puts the corners where three.js puts them for the same centre, size and rotation', () => {
    const center: [number, number, number] = [10, -2, 30];
    const size: [number, number, number] = [4.5, 1.6, 2];
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 1.1, -0.4));
    const out = new Float32Array(FLOATS_PER_BOX);
    writeBoxEdges(center, size, [q.x, q.y, q.z, q.w], out, 0);

    const expected = new Set<string>();
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const v = new THREE.Vector3((sx * size[0]) / 2, (sy * size[1]) / 2, (sz * size[2]) / 2).applyQuaternion(q).add(new THREE.Vector3(...center));
      expected.add([v.x, v.y, v.z].map((n) => n.toFixed(4)).join(','));
    }
    const got = new Set<string>();
    for (const [a, b] of edgesOf(out)) {
      got.add(a.map((n) => n.toFixed(4)).join(','));
      got.add(b.map((n) => n.toFixed(4)).join(','));
    }
    expect(got).toEqual(expected);
    // Every corner is the end of exactly three edges.
    const uses = new Map<string, number>();
    for (const [a, b] of edgesOf(out)) for (const p of [a, b]) uses.set(p.map((n) => n.toFixed(4)).join(','), (uses.get(p.map((n) => n.toFixed(4)).join(',')) ?? 0) + 1);
    expect([...uses.values()]).toEqual(new Array(8).fill(3));
  });

  it('writes at the given offset and leaves the rest alone', () => {
    const out = new Float32Array(FLOATS_PER_BOX * 2 + 3).fill(-7);
    writeBoxEdges([1, 1, 1], [2, 2, 2], undefined, out, FLOATS_PER_BOX);
    expect(Array.from(out.subarray(0, FLOATS_PER_BOX))).toEqual(new Array(FLOATS_PER_BOX).fill(-7));
    expect(Array.from(out.subarray(FLOATS_PER_BOX * 2))).toEqual([-7, -7, -7]);
    expect(out[FLOATS_PER_BOX]).toBe(0); // first corner of a 2x2x2 box centred at (1,1,1)
  });

  it('refuses a box that does not fit instead of writing past the end', () => {
    const out = new Float32Array(FLOATS_PER_BOX + 10).fill(5);
    expect(writeBoxEdges([0, 0, 0], [1, 1, 1], undefined, out, 20)).toBe(false);
    expect(writeBoxEdges([0, 0, 0], [1, 1, 1], undefined, out, -1)).toBe(false);
    expect(Array.from(out)).toEqual(new Array(FLOATS_PER_BOX + 10).fill(5));
  });
});

describe('RenderQueue', () => {
  it('hands a sweep over once', () => {
    const queue = new RenderQueue<string>();
    expect(queue.offer('a')).toBeNull();
    expect(queue.take()).toBe('a');
    expect(queue.take()).toBeNull();
    expect(queue.droppedCount()).toBe(0);
  });

  it('a sweep that arrives before the last one was drawn replaces it; the replaced one is returned and counted', () => {
    const queue = new RenderQueue<string>();
    queue.offer('a');
    expect(queue.offer('b')).toBe('a');
    expect(queue.offer('c')).toBe('b');
    expect(queue.take()).toBe('c');
    expect(queue.droppedCount()).toBe(2);
  });

  it('clear returns what waited without counting it', () => {
    const queue = new RenderQueue<string>();
    queue.offer('a');
    expect(queue.clear()).toBe('a');
    expect(queue.clear()).toBeNull();
    expect(queue.droppedCount()).toBe(0);
  });
});
