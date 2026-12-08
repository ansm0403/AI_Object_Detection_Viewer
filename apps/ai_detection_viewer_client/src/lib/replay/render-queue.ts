/**
 * F14 — the one sweep that waits to be drawn, on the screen's thread.
 *
 * The worker hands sweeps over as they come; the 3D view draws once per display
 * frame. Usually the view is faster (60 a second against 20). When it is not — a
 * slow machine, a busy moment — a second sweep arrives before the first was
 * drawn. Drawing both in turn would show the older one for a frame and fall
 * behind; so the newer one REPLACES the waiting one, and the replaced sweep goes
 * straight back to the worker's buffer pool, counted as dropped here.
 *
 * Generic over the sweep type so it is tested with plain values. Pure.
 */
export class RenderQueue<Sweep> {
  private waiting: Sweep | null = null;
  private dropped = 0;

  /**
   * A sweep arrived. Returns the sweep it pushed out (the caller gives its
   * buffers back), or null when nothing was waiting.
   */
  offer(sweep: Sweep): Sweep | null {
    const replaced = this.waiting;
    this.waiting = sweep;
    if (replaced !== null) this.dropped += 1;
    return replaced;
  }

  /** The sweep to draw now, if one waits. */
  take(): Sweep | null {
    const sweep = this.waiting;
    this.waiting = null;
    return sweep;
  }

  /**
   * Empties the slot without counting (a seek: the waiting sweep belongs to the
   * moment that was left). Returns it so its buffers can be given back.
   */
  clear(): Sweep | null {
    return this.take();
  }

  /** Sweeps replaced before they were drawn. */
  droppedCount(): number {
    return this.dropped;
  }
}
