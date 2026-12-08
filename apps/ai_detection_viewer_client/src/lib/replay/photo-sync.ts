/**
 * F14 — which photo goes with a LiDAR sweep.
 *
 * The camera and the LiDAR are not triggered together: sweeps come every 50 ms,
 * photos about every 83–100 ms, and neither waits for the other. A photo shown
 * next to a sweep was therefore taken up to ~50 ms before or after it. This
 * module picks the photo whose time is CLOSEST to the sweep's, and reports the
 * difference so the screen can show it instead of pretending they are the same
 * instant (Immutable Rule #6).
 *
 * Nothing is invented: when the recording has a gap in the photos (up to 200 ms
 * in nuScenes-mini), the nearest photo is simply further away and the reported
 * difference says so.
 *
 * Pure. The payload type is generic so the worker can keep an `ImageBitmap` and
 * the tests a string.
 */

export type TimedPhoto<T> = {
  timeUs: number;
  photo: T;
};

export type PhotoMatch<T> = TimedPhoto<T> & {
  /** photo time − sweep time, in microseconds. Negative: the photo is older than the sweep. */
  offsetUs: number;
};

export class PhotoTimeline<T> {
  private items: TimedPhoto<T>[] = [];

  /**
   * @param keep       how many recent photos to remember
   * @param onDiscard  called for each photo that is forgotten (to free an `ImageBitmap`)
   */
  constructor(
    private readonly keep: number,
    private readonly onDiscard: (photo: T) => void = () => undefined,
  ) {}

  /** Adds a photo. Photos arrive in time order; one that is not newer than the last is ignored. */
  add(timeUs: number, photo: T): void {
    const last = this.items[this.items.length - 1];
    if (last && timeUs <= last.timeUs) {
      this.onDiscard(photo);
      return;
    }
    this.items.push({ timeUs, photo });
    while (this.items.length > this.keep) {
      const old = this.items.shift();
      if (old) this.onDiscard(old.photo);
    }
  }

  /** The remembered photo closest in time to `timeUs`, or null when there is none. */
  nearest(timeUs: number): PhotoMatch<T> | null {
    let best: TimedPhoto<T> | null = null;
    let bestDistance = Infinity;
    for (const item of this.items) {
      const distance = Math.abs(item.timeUs - timeUs);
      // On a tie the older photo wins: it was already taken when the sweep was.
      if (distance < bestDistance) {
        best = item;
        bestDistance = distance;
      }
    }
    return best ? { ...best, offsetUs: best.timeUs - timeUs } : null;
  }

  /** Forgets everything (a seek or a new scene). */
  clear(): void {
    for (const item of this.items) this.onDiscard(item.photo);
    this.items = [];
  }

  size(): number {
    return this.items.length;
  }
}
