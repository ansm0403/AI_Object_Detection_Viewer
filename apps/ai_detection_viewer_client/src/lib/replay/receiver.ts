/**
 * F14 — the receiving side, put together: connection → decode → "what waits"
 * (Inbox) → point math into pooled buffers → hand over to the screen.
 *
 * This is what runs inside the Web Worker, written against small injected
 * functions (`deps`) instead of the worker's globals, so it is tested without a
 * browser. `components/replay/replay.worker.ts` only wires it to the real ones.
 *
 * The flow control in one paragraph: a sweep can be handed to the screen only in
 * a buffer pair from the pool, and the pool has a fixed number of pairs. The
 * screen gives a pair back when it has drawn (or skipped) that sweep. While all
 * pairs are away, an arriving sweep waits in the Inbox — where a newer one
 * replaces it and the replaced one is counted as dropped. Photos work the same
 * way with a counter instead of a pool. So a slow screen shows fewer sweeps; it
 * cannot make a queue or memory grow.
 */
import { BufferPool } from './buffer-pool';
import { decodeServerMessage } from './codec';
import { ReplayConnection, type ConnectionDeps } from './connection';
import { Inbox } from './inbox';
import type { FromWorker, ToWorker } from './messages';
import { makeColorRamp, makeSensorToRender, transformSweep, type SensorToRender } from './point-transform';
import { RateMeter } from './stats';

export type ReceiverOptions = {
  /** Buffer pairs for sweeps: how many sweeps may exist at once outside the worker. */
  poolPairs: number;
  /** Points per buffer. A sweep with more is cut (and reported). */
  pointCapacity: number;
  /** Photos that may be with the screen at once. */
  photosInFlight: number;
  /** How often stats are reported, ms. */
  statsEveryMs: number;
};

export const DEFAULT_RECEIVER_OPTIONS: ReceiverOptions = {
  poolPairs: 3,
  // nuScenes LIDAR_TOP sweeps have 34,560–34,784 points (measured on scene-0916).
  pointCapacity: 40_000,
  photosInFlight: 2,
  statsEveryMs: 250,
};

export type ReceiverDeps<Photo> = Pick<ConnectionDeps, 'createSocket' | 'setTimer' | 'clearTimer' | 'backoff'> & {
  /** Sends a message to the screen. `transfer` lists buffers whose ownership moves with it. */
  post(message: FromWorker<Photo>, transfer?: ArrayBuffer[]): void;
  /** Turns encoded image bytes into something drawable (`createImageBitmap` in the browser). */
  decodePhoto(data: Uint8Array, format: string): Promise<Photo>;
  /** Frees a photo that will not be shown. */
  discardPhoto(photo: Photo): void;
  /** Milliseconds, monotonic (`performance.now()`). */
  now(): number;
};

export class StreamReceiver<Photo> {
  private readonly inbox = new Inbox();
  private readonly pool: BufferPool;
  private readonly ramp = makeColorRamp();
  /** Where an odd-offset payload is copied to be read as int16 — allocated once (see transformSweep). */
  private readonly scratch: Uint8Array;
  private readonly lidarRate = new RateMeter();
  private readonly cameraRate = new RateMeter();
  private readonly byteMarks: { at: number; bytes: number }[] = [];
  private readonly workMarks: { at: number; ms: number }[] = [];

  private connection: ReplayConnection | null = null;
  private matrix: SensorToRender | null = null;
  private photoFormat = 'webp';
  private photosOut = 0;
  private decodingPhoto = false;
  private statsTimer: unknown = null;
  private stopped = true;

  constructor(
    private readonly deps: ReceiverDeps<Photo>,
    private readonly options: ReceiverOptions = DEFAULT_RECEIVER_OPTIONS,
  ) {
    this.pool = new BufferPool(options.poolPairs, options.pointCapacity);
    this.scratch = new Uint8Array(options.pointCapacity * 6);
  }

  /** One message from the screen. */
  handle(message: ToWorker): void {
    switch (message.type) {
      case 'start':
        this.start(message.url);
        break;
      case 'stop':
        this.stop();
        break;
      case 'open':
        this.connection?.open(message.scene);
        break;
      case 'play':
        this.connection?.play();
        break;
      case 'pause':
        this.connection?.pause();
        break;
      case 'seek':
        this.connection?.seek(message.timeUs);
        break;
      case 'speed':
        this.connection?.setSpeed(message.speed);
        break;
      case 'recycle':
        // A pair is back: a sweep that was waiting for a buffer can go now.
        this.pool.release({ positions: message.positions, colors: message.colors });
        this.pump();
        break;
      case 'photoDone':
        this.photosOut = Math.max(0, this.photosOut - 1);
        this.pump();
        break;
    }
  }

  private start(url: string): void {
    this.stop();
    this.stopped = false;
    this.connection = new ReplayConnection(url, {
      createSocket: this.deps.createSocket,
      setTimer: this.deps.setTimer,
      clearTimer: this.deps.clearTimer,
      backoff: this.deps.backoff,
      onState: (state) => this.deps.post({ type: 'state', state }),
      onBytes: (bytes) => this.onBytes(bytes),
      onEpoch: (epoch, sameScene) => {
        this.inbox.setEpoch(epoch, sameScene);
        this.deps.post({ type: 'epoch', epoch });
      },
    });
    this.connection.start();
    this.scheduleStats();
  }

  private stop(): void {
    this.stopped = true;
    if (this.statsTimer !== null) this.deps.clearTimer(this.statsTimer);
    this.statsTimer = null;
    this.connection?.stop();
    this.connection = null;
  }

  private onBytes(bytes: Uint8Array): void {
    const now = this.deps.now();
    this.byteMarks.push({ at: now, bytes: bytes.byteLength });
    const message = decodeServerMessage(bytes);
    if (!message) return;
    if (message.kind === 'lidar') this.lidarRate.mark(now);
    if (message.kind === 'camera') this.cameraRate.mark(now);
    if (this.inbox.accept(message)) this.pump();
  }

  /** Hands over everything that can be handed over right now. */
  private pump(): void {
    if (this.stopped) return;

    for (let m = this.inbox.takeOrdered(); m; m = this.inbox.takeOrdered()) {
      switch (m.kind) {
        case 'scene':
          this.matrix = makeSensorToRender(m.info.lidar.calibratedSensor, m.info.lidar.unitM);
          this.photoFormat = m.info.camera.format || 'webp';
          this.deps.post({ type: 'scene', epoch: m.epoch, info: m.info });
          break;
        case 'boxes':
          this.deps.post({ type: 'boxes', epoch: m.epoch, timeUs: m.timeUs, boxes: m.boxes });
          break;
        case 'end':
          this.connection?.noteEnded();
          this.deps.post({ type: 'end', epoch: m.epoch });
          break;
        case 'error':
          this.deps.post({ type: 'error', epoch: m.epoch, message: m.message, ...(m.reason ? { reason: m.reason } : {}) });
          break;
      }
    }

    const clock = this.inbox.takeClock();
    if (clock) {
      this.connection?.notePosition(clock.timeUs);
      this.deps.post({
        type: 'clock',
        epoch: clock.epoch,
        timeUs: clock.timeUs,
        playing: clock.playing,
        speed: clock.speed,
        serverDroppedLidar: clock.droppedLidar,
        serverDroppedCamera: clock.droppedCamera,
      });
    }

    this.pumpSweep();
    this.pumpPhoto();
  }

  private pumpSweep(): void {
    if (!this.inbox.hasLidar() || !this.matrix) return;
    const pair = this.pool.acquire();
    if (!pair) return; // every pair is with the screen: the sweep waits (and may be replaced)
    const sweep = this.inbox.takeLidar();
    if (!sweep) {
      this.pool.release(pair);
      return;
    }
    const started = this.deps.now();
    const result = transformSweep(
      sweep.points,
      sweep.pointCount,
      this.matrix,
      this.ramp,
      new Float32Array(pair.positions),
      new Uint8Array(pair.colors),
      this.scratch,
    );
    const workMs = this.deps.now() - started;
    this.workMarks.push({ at: started, ms: workMs });
    this.deps.post(
      {
        type: 'sweep',
        epoch: sweep.epoch,
        timeUs: sweep.timeUs,
        egoPose: sweep.egoPose,
        count: result.count,
        isKeyFrame: sweep.isKeyFrame,
        positions: pair.positions,
        colors: pair.colors,
        truncated: result.truncated,
        workMs,
      },
      [pair.positions, pair.colors],
    );
  }

  private pumpPhoto(): void {
    if (this.decodingPhoto || !this.inbox.hasCamera() || this.photosOut >= this.options.photosInFlight) return;
    const photo = this.inbox.takeCamera();
    if (!photo) return;
    this.decodingPhoto = true;
    this.photosOut += 1;
    this.deps
      .decodePhoto(photo.data, this.photoFormat)
      .then((decoded) => {
        this.decodingPhoto = false;
        // Decoding takes a moment; the user may have jumped meanwhile.
        if (this.stopped || photo.epoch !== this.inbox.currentEpoch()) {
          this.deps.discardPhoto(decoded);
          this.photosOut = Math.max(0, this.photosOut - 1);
        } else {
          this.deps.post({ type: 'photo', epoch: photo.epoch, timeUs: photo.timeUs, egoPose: photo.egoPose, photo: decoded });
        }
        this.pump();
      })
      .catch(() => {
        // A photo that cannot be decoded is skipped; the stream goes on.
        this.decodingPhoto = false;
        this.photosOut = Math.max(0, this.photosOut - 1);
        this.pump();
      });
  }

  private scheduleStats(): void {
    this.statsTimer = this.deps.setTimer(() => {
      if (this.stopped) return;
      this.postStats();
      this.scheduleStats();
    }, this.options.statsEveryMs);
  }

  private postStats(): void {
    const now = this.deps.now();
    const cutoff = now - 1000;
    while (this.byteMarks.length && this.byteMarks[0].at <= cutoff) this.byteMarks.shift();
    while (this.workMarks.length && this.workMarks[0].at <= cutoff) this.workMarks.shift();
    const counts = this.inbox.snapshot();
    this.deps.post({
      type: 'stats',
      lidarPerSecond: this.lidarRate.perSecond(now),
      cameraPerSecond: this.cameraRate.perSecond(now),
      bytesPerSecond: this.byteMarks.reduce((sum, m) => sum + m.bytes, 0),
      droppedLidar: counts.droppedLidar,
      droppedCamera: counts.droppedCamera,
      stale: counts.stale,
      poolFree: this.pool.available(),
      poolPairs: this.pool.pairs,
      poolBytes: this.pool.bytes(),
      workMs: this.workMarks.length ? this.workMarks.reduce((sum, m) => sum + m.ms, 0) / this.workMarks.length : 0,
    });
  }
}
