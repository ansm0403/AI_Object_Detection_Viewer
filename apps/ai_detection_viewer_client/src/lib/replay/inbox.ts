/**
 * F14 — what has arrived but has not been worked on yet, and the rule for what
 * is thrown away when work cannot keep up.
 *
 * The server sends a sweep every 50 ms whether or not the previous one was drawn.
 * If arriving messages were simply queued, a slow moment would turn into a
 * growing queue: memory climbs and the screen shows an ever older moment. So:
 *
 *  - A LiDAR sweep or a photo is only worth something while it is the newest.
 *    One slot each: a newer arrival REPLACES the one waiting, and the replaced one
 *    is counted as dropped.
 *  - The clock describes "now": only the newest is kept (not counted).
 *  - Scene info, boxes, end and errors are small and must not be lost: they queue
 *    in order.
 *  - Anything stamped with an epoch other than the current one belongs to a moment
 *    the user already left (a seek or a new scene happened): it is ignored and
 *    counted separately, not as a drop.
 *
 * The same rule runs on the server for a slow connection
 * (`apps/replay_server` … `OutboundQueue`); this is the receiving half.
 *
 * Pure: no sockets, no timers.
 */
import type { Incoming } from './types';

type Lidar = Extract<Incoming, { kind: 'lidar' }>;
type Camera = Extract<Incoming, { kind: 'camera' }>;
type Clock = Extract<Incoming, { kind: 'clock' }>;
type Ordered = Exclude<Incoming, Lidar | Camera | Clock>;

export type InboxCounts = {
  /** Sweeps / photos replaced by a newer one before they were worked on. */
  droppedLidar: number;
  droppedCamera: number;
  /** Messages of an epoch that is no longer current. */
  stale: number;
};

export class Inbox {
  private epoch = 0;
  private lidar: Lidar | null = null;
  private camera: Camera | null = null;
  private clock: Clock | null = null;
  private ordered: Ordered[] = [];
  private counts: InboxCounts = { droppedLidar: 0, droppedCamera: 0, stale: 0 };

  /**
   * Starts a new epoch (the user opened a scene or jumped). What waits belongs
   * to the moment being left, so it is forgotten — not counted as dropped.
   */
  setEpoch(epoch: number): void {
    this.epoch = epoch;
    this.lidar = null;
    this.camera = null;
    this.clock = null;
    this.ordered = [];
  }

  currentEpoch(): number {
    return this.epoch;
  }

  /** Takes in one decoded message. Returns false when it was ignored as stale. */
  accept(message: Incoming): boolean {
    if (message.epoch !== this.epoch) {
      this.counts.stale += 1;
      return false;
    }
    switch (message.kind) {
      case 'lidar':
        if (this.lidar) this.counts.droppedLidar += 1;
        this.lidar = message;
        break;
      case 'camera':
        if (this.camera) this.counts.droppedCamera += 1;
        this.camera = message;
        break;
      case 'clock':
        this.clock = message;
        break;
      default:
        this.ordered.push(message);
    }
    return true;
  }

  /** The next must-arrive message (scene info, boxes, end, error), oldest first. */
  takeOrdered(): Ordered | null {
    return this.ordered.shift() ?? null;
  }

  /** The newest sweep, if one waits. Taking it empties the slot. */
  takeLidar(): Lidar | null {
    const m = this.lidar;
    this.lidar = null;
    return m;
  }

  hasLidar(): boolean {
    return this.lidar !== null;
  }

  takeCamera(): Camera | null {
    const m = this.camera;
    this.camera = null;
    return m;
  }

  hasCamera(): boolean {
    return this.camera !== null;
  }

  takeClock(): Clock | null {
    const m = this.clock;
    this.clock = null;
    return m;
  }

  /** How many messages wait. Bounded: 1 sweep + 1 photo + 1 clock + the ordered ones. */
  size(): number {
    return (this.lidar ? 1 : 0) + (this.camera ? 1 : 0) + (this.clock ? 1 : 0) + this.ordered.length;
  }

  snapshot(): InboxCounts {
    return { ...this.counts };
  }
}
