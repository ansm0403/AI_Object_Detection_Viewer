/**
 * F14 — "how many per second, lately" for the stream panel (sweeps received,
 * sweeps drawn, …).
 *
 * Counts the events of the last `windowMs` and scales to one second. Time comes
 * in as an argument, so it is pure and testable.
 */
export class RateMeter {
  private times: number[] = [];

  constructor(private readonly windowMs = 1000) {}

  mark(nowMs: number): void {
    this.times.push(nowMs);
    this.trim(nowMs);
  }

  /** Events per second over the last window. 0 before anything was marked. */
  perSecond(nowMs: number): number {
    this.trim(nowMs);
    return (this.times.length * 1000) / this.windowMs;
  }

  reset(): void {
    this.times = [];
  }

  private trim(nowMs: number): void {
    const cutoff = nowMs - this.windowMs;
    let drop = 0;
    while (drop < this.times.length && this.times[drop] <= cutoff) drop += 1;
    if (drop > 0) this.times.splice(0, drop);
  }
}
