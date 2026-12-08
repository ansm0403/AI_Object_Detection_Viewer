/**
 * (F14) The stream on the screen's thread: the worker, and the few things that
 * change 20 times a second and therefore must NOT go through React state — the
 * sweep waiting to be drawn, the sweep on screen, the boxes of that moment, the
 * recent photos.
 *
 * React components read slow facts from `useStream` (connection, clock, numbers,
 * a few times a second). The 3D layers read the fast path from this object inside
 * the render loop (`useFrame`), and nothing re-renders per sweep.
 *
 * Not a store and not a second selection: the selected object is still the
 * app's one `selectedObjectId` (Immutable Rule #2); this object is only told
 * which id that is, to highlight it.
 */
import { boxInSweepFrame, BoxTrack, type BoxesAt, type BoxSource } from '@/lib/replay/box-track';
import type { FromWorker, SweepMessage, ToWorker } from '@/lib/replay/messages';
import { PhotoTimeline } from '@/lib/replay/photo-sync';
import { RenderQueue } from '@/lib/replay/render-queue';
import { RateMeter } from '@/lib/replay/stats';
import type { SceneInfo } from '@/lib/replay/types';

/** What is on screen right now, for the panels (read a few times a second). */
export type ShownSnapshot = {
  /** Time of the sweep on screen (µs), or null before the first one. */
  timeUs: number | null;
  /** What the boxes on screen are: labels of this very moment, filled in, held — or none. */
  boxSource: BoxSource | 'none';
  /** The keyframe(s) the boxes come from. */
  fromUs: number | null;
  toUs: number | null;
  boxCount: number;
  /** Photo time − sweep time (µs). Negative: the photo was taken earlier. */
  photoOffsetUs: number | null;
  drawnPerSecond: number;
  /** Sweeps replaced on this thread before they were drawn. */
  droppedAtRender: number;
  /** Points in the sweep on screen. */
  points: number;
  /** Sweeps drawn since the mode was entered. */
  drawnTotal: number;
  selected: { id: string; category: string; distanceM: number; source: BoxSource } | null;
};

type SlowMessage = Exclude<FromWorker<ImageBitmap>, SweepMessage | { type: 'photo' } | { type: 'boxes' }>;

const NO_BOXES: BoxesAt = { boxes: [], source: 'none', fromUs: null, toUs: null };

export class StreamSource {
  private readonly worker: Worker;
  private readonly queue = new RenderQueue<SweepMessage>();
  private readonly track = new BoxTrack();
  // Four photos are enough to find the nearest one to any sweep still on screen (about 0.4 s).
  private readonly photos = new PhotoTimeline<ImageBitmap>(4, (bitmap) => bitmap.close());
  private readonly drawnRate = new RateMeter();
  private epoch = 0;
  private drawnPhotoUs: number | null = null;
  private photoOffsetUs: number | null = null;
  private disposed = false;
  private drawnTotal = 0;

  /** The sweep whose buffers the geometry currently shows. */
  current: SweepMessage | null = null;
  /** The boxes of `current`'s moment. */
  boxes: BoxesAt = NO_BOXES;
  scene: SceneInfo | null = null;
  /** The app's selected object id (highlighted when it is among the boxes). */
  selectedId: string | null = null;
  /** Where the photo is painted. Set by the photo pane. */
  photoCanvas: HTMLCanvasElement | null = null;
  /** Bumped whenever the boxes must be redrawn without a new sweep (selection, a jump). */
  revision = 0;

  constructor(
    url: string,
    private readonly onSlow: (message: SlowMessage) => void,
  ) {
    // `new URL(…, import.meta.url)` lets the bundler build the worker as its own chunk.
    this.worker = new Worker(new URL('./replay.worker.ts', import.meta.url));
    this.worker.onmessage = (event: MessageEvent<FromWorker<ImageBitmap>>) => this.handle(event.data);
    this.post({ type: 'start', url });
  }

  post(message: ToWorker, transfer: Transferable[] = []): void {
    if (!this.disposed) this.worker.postMessage(message, transfer);
  }

  private handle(m: FromWorker<ImageBitmap>): void {
    switch (m.type) {
      case 'epoch': {
        // A jump, a new scene or a reconnect: what waits belongs to the moment being left.
        this.epoch = m.epoch;
        const waiting = this.queue.clear();
        if (waiting) this.recycle(waiting);
        this.track.clear();
        this.photos.clear();
        this.drawnPhotoUs = null;
        this.onSlow(m);
        break;
      }
      case 'sweep': {
        if (m.epoch !== this.epoch) {
          this.recycle(m);
          break;
        }
        const replaced = this.queue.offer(m);
        if (replaced) this.recycle(replaced);
        break;
      }
      case 'photo':
        if (m.epoch === this.epoch) {
          this.photos.add(m.timeUs, m.photo);
          // While paused no new sweep comes to trigger a repaint, and a photo is decoded later
          // than its sweep is drawn: paint now if this photo is the nearest to what is on screen.
          if (this.current && this.current.epoch === this.epoch) this.paintPhoto(this.current.timeUs);
        } else {
          m.photo.close();
        }
        this.post({ type: 'photoDone' });
        break;
      case 'boxes':
        if (m.epoch === this.epoch) {
          this.track.add(m.timeUs, m.boxes);
          // Labels for the moment on screen may have just arrived (after a jump while paused).
          if (this.current) this.refreshBoxes();
        }
        break;
      case 'scene':
        this.scene = m.info;
        this.onSlow(m);
        break;
      default:
        this.onSlow(m);
    }
  }

  /** The sweep to draw now, if a new one waits. Called once per display frame. */
  takeSweep(): SweepMessage | null {
    return this.queue.take();
  }

  /**
   * The layer has put `sweep`'s buffers into the geometry. The previous sweep's
   * buffers go back to the worker; boxes and photo follow the new moment.
   */
  shown(sweep: SweepMessage): void {
    const previous = this.current;
    this.current = sweep;
    if (previous) this.recycle(previous);
    this.drawnRate.mark(performance.now());
    this.drawnTotal += 1;
    this.refreshBoxes();
    this.paintPhoto(sweep.timeUs);
  }

  private refreshBoxes(): void {
    if (!this.current) return;
    this.boxes = this.track.at(this.current.timeUs);
    this.revision += 1;
  }

  /** Tells the source which object the app has selected. */
  select(id: string | null): void {
    if (id === this.selectedId) return;
    this.selectedId = id;
    this.revision += 1;
  }

  private paintPhoto(sweepUs: number): void {
    const match = this.photos.nearest(sweepUs);
    if (!match) return;
    this.photoOffsetUs = match.offsetUs;
    const canvas = this.photoCanvas;
    if (!canvas || match.timeUs === this.drawnPhotoUs) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    if (canvas.width !== match.photo.width || canvas.height !== match.photo.height) {
      canvas.width = match.photo.width;
      canvas.height = match.photo.height;
    }
    context.drawImage(match.photo, 0, 0);
    this.drawnPhotoUs = match.timeUs;
  }

  /** Paints the current photo again (the photo pane was mounted after it arrived). */
  repaintPhoto(): void {
    this.drawnPhotoUs = null;
    if (this.current) this.paintPhoto(this.current.timeUs);
  }

  private recycle(sweep: SweepMessage): void {
    this.post({ type: 'recycle', positions: sweep.positions, colors: sweep.colors }, [sweep.positions, sweep.colors]);
  }

  snapshot(nowMs: number): ShownSnapshot {
    const sweep = this.current;
    let selected: ShownSnapshot['selected'] = null;
    if (sweep && this.selectedId) {
      const box = this.boxes.boxes.find((b) => b.id === this.selectedId);
      if (box) {
        const [x, , z] = boxInSweepFrame(box, sweep.egoPose).center;
        selected = { id: box.id, category: box.category, distanceM: Math.hypot(x, z), source: box.source };
      }
    }
    return {
      timeUs: sweep?.timeUs ?? null,
      boxSource: this.boxes.source,
      fromUs: this.boxes.fromUs,
      toUs: this.boxes.toUs,
      boxCount: this.boxes.boxes.length,
      photoOffsetUs: sweep ? this.photoOffsetUs : null,
      drawnPerSecond: this.drawnRate.perSecond(nowMs),
      droppedAtRender: this.queue.droppedCount(),
      points: sweep?.count ?? 0,
      drawnTotal: this.drawnTotal,
      selected,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.post({ type: 'stop' });
    this.disposed = true;
    this.worker.terminate();
    this.photos.clear();
  }
}
