/**
 * F14 — a fixed set of point buffers that travel between the Web Worker and the
 * screen's thread and back, instead of new ones being allocated for every sweep.
 *
 * One sweep needs a positions buffer (float32 x 3 per point) and a colours
 * buffer (byte x 3 per point). At 20 sweeps a second, allocating them fresh would
 * be about 10 MB of garbage every second. Instead:
 *
 *   worker: acquire() → fill → postMessage(…, [transfer])     the worker no longer owns them
 *   screen: draws them, then posts them back
 *   worker: release() → free again
 *
 * (Transferring an ArrayBuffer moves ownership without copying; the sender's
 * reference becomes empty — "detached".)
 *
 * The pool is also the flow control. It never grows: when every pair is out
 * (the screen has not given any back), `acquire()` returns null and the worker
 * must wait — while newer sweeps replace the waiting one in the `Inbox`. So a
 * slow screen makes sweeps get dropped; it cannot make memory grow.
 *
 * Pure: no worker APIs. Not thread-safe (it lives in one thread).
 */

export type PointBuffers = {
  /** x, y, z per point. byteLength = capacity * 12. */
  positions: ArrayBuffer;
  /** r, g, b per point. byteLength = capacity * 3. */
  colors: ArrayBuffer;
};

export class BufferPool {
  private readonly free: PointBuffers[] = [];
  private readonly positionsBytes: number;
  private readonly colorsBytes: number;
  private out = 0;

  /**
   * @param pairs     how many sweeps may exist at once (in the worker's hands + on their way + on screen)
   * @param capacity  points per buffer
   */
  constructor(
    readonly pairs: number,
    readonly capacity: number,
  ) {
    this.positionsBytes = capacity * 3 * Float32Array.BYTES_PER_ELEMENT;
    this.colorsBytes = capacity * 3;
    for (let i = 0; i < pairs; i += 1) {
      this.free.push({
        positions: new ArrayBuffer(this.positionsBytes),
        colors: new ArrayBuffer(this.colorsBytes),
      });
    }
  }

  /** A free pair, or null when all of them are out. Never allocates. */
  acquire(): PointBuffers | null {
    const pair = this.free.pop();
    if (!pair) return null;
    this.out += 1;
    return pair;
  }

  /**
   * Takes a pair back. Returns false (and ignores it) when it is not one of ours
   * in a usable state: a wrong size, or a buffer that was transferred away
   * (detached buffers have byteLength 0) — refusing those keeps a bug elsewhere
   * from putting a useless buffer into circulation.
   */
  release(pair: PointBuffers): boolean {
    if (
      pair.positions.byteLength !== this.positionsBytes ||
      pair.colors.byteLength !== this.colorsBytes ||
      this.out === 0
    ) {
      return false;
    }
    this.out -= 1;
    this.free.push(pair);
    return true;
  }

  available(): number {
    return this.free.length;
  }

  /** Pairs currently away (handed out and not yet given back). */
  outstanding(): number {
    return this.out;
  }

  /** Total bytes this pool holds, wherever the buffers currently are. */
  bytes(): number {
    return this.pairs * (this.positionsBytes + this.colorsBytes);
  }
}
