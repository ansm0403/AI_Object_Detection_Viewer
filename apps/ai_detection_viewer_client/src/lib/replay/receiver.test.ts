import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';
import type { SocketLike } from './connection';
import { ClientMessageSchema, ErrorCode, ServerMessageSchema } from './gen/replay/v1/replay_pb';
import type { FromWorker, SweepMessage } from './messages';
import { StreamReceiver, type ReceiverOptions } from './receiver';

const T = 1_538_984_233_000_000;
const ms = (n: number) => T + n * 1000;
const IDENTITY = { translation: { x: 0, y: 0, z: 0 }, rotation: { w: 1, x: 0, y: 0, z: 0 } };

class FakeSocket implements SocketLike {
  binaryType = '';
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sent: string[] = [];
  send(data: Uint8Array): void {
    const c = fromBinary(ClientMessageSchema, data).command;
    const v = c.value as Record<string, unknown> | undefined;
    this.sent.push(c.case === 'open' ? `open #${v?.epoch}` : c.case === 'seek' ? `seek ${v?.timeUs} #${v?.epoch}` : String(c.case));
  }
  close(): void {
    /* nothing */
  }
  /** The server sends one message. */
  deliver(init: Parameters<typeof create<typeof ServerMessageSchema>>[1]): void {
    const bytes = toBinary(ServerMessageSchema, create(ServerMessageSchema, init));
    this.onmessage?.({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
  }
}

type Posted = FromWorker<string>;

/** The value, or a test failure when it is missing. */
function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value');
  return value;
}

function harness(options: Partial<ReceiverOptions> = {}) {
  const sockets: FakeSocket[] = [];
  const posted: Posted[] = [];
  const transfers: ArrayBuffer[][] = [];
  const timers: { fn: () => void; ms: number; cancelled: boolean }[] = [];
  const decodes: { resolve: (photo: string) => void; reject: () => void; data: Uint8Array }[] = [];
  const discarded: string[] = [];
  let now = 0;
  const receiver = new StreamReceiver<string>(
    {
      createSocket: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
      setTimer: (fn, delay) => {
        const t = { fn, ms: delay, cancelled: false };
        timers.push(t);
        return t;
      },
      clearTimer: (id) => {
        (id as { cancelled: boolean }).cancelled = true;
      },
      post: (message, transfer) => {
        posted.push(message);
        transfers.push(transfer ?? []);
      },
      decodePhoto: (data) => new Promise<string>((resolve, reject) => decodes.push({ resolve, reject, data })),
      discardPhoto: (p) => discarded.push(p),
      now: () => now,
    },
    { poolPairs: 2, pointCapacity: 8, photosInFlight: 2, statsEveryMs: 250, ...options },
  );
  const h = {
    receiver,
    sockets,
    posted,
    transfers,
    timers,
    decodes,
    discarded,
    socket: () => sockets[sockets.length - 1],
    advance: (by: number) => {
      now += by;
    },
    of: <K extends Posted['type']>(type: K) => posted.filter((m): m is Extract<Posted, { type: K }> => m.type === type),
    /** Connects and opens a scene; returns the epoch the scene was opened with. */
    openScene(): number {
      receiver.handle({ type: 'start', url: 'ws://test/replay' });
      h.socket().onopen?.();
      receiver.handle({ type: 'open', scene: 'scene-test' });
      const epoch = must(h.of('epoch').at(-1)).epoch;
      h.socket().deliver({
        epoch,
        payload: {
          case: 'sceneInfo',
          value: { name: 'scene-test', startTimeUs: BigInt(T), endTimeUs: BigInt(ms(1000)), lidar: { unitM: 0.01, calibratedSensor: IDENTITY }, camera: { format: 'webp', calibratedSensor: IDENTITY } },
        },
      });
      return epoch;
    },
    sweep(epoch: number, at: number, points = [100, 200, 300]): void {
      const ints = new Int16Array(points);
      h.socket().deliver({
        epoch,
        payload: { case: 'lidar', value: { timeUs: BigInt(ms(at)), egoPose: IDENTITY, pointCount: points.length / 3, points: new Uint8Array(ints.buffer) } },
      });
    },
    photo(epoch: number, at: number): void {
      h.socket().deliver({ epoch, payload: { case: 'camera', value: { timeUs: BigInt(ms(at)), egoPose: IDENTITY, data: new Uint8Array([at % 256]) } } });
    },
    recycle(message: SweepMessage): void {
      receiver.handle({ type: 'recycle', positions: message.positions, colors: message.colors });
    },
    /** Runs the pending stats timer once. */
    stats() {
      const timer = must([...timers].reverse().find((t) => t.ms === 250 && !t.cancelled));
      timer.cancelled = true;
      timer.fn();
      return must(h.of('stats').at(-1));
    },
  };
  return h;
}
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('StreamReceiver', () => {
  it('reports the connection state and each new epoch to the screen', () => {
    const h = harness();
    const epoch = h.openScene();
    expect(h.of('state').map((m) => m.state.status)).toEqual(['connecting', 'open']);
    expect(epoch).toBe(1);
    expect(h.of('scene')[0].info.name).toBe('scene-test');
    expect(h.socket().sent).toEqual(['open #1']);
  });

  it('turns a sweep into render-frame points in a pooled buffer and hands the buffer over', () => {
    const h = harness();
    const epoch = h.openScene();
    h.sweep(epoch, 50, [100, 200, 300, -100, -200, -300]);

    const sweep = h.of('sweep')[0];
    expect(sweep).toMatchObject({ epoch, timeUs: ms(50), count: 2, truncated: 0 });
    // Identity calibration: (x, y, z) → (-y, z, -x), in metres.
    expect(Array.from(new Float32Array(sweep.positions).subarray(0, 6))).toEqual([-2, 3, -1, 2, -3, 1].map(Math.fround));
    // The buffers have the pool's fixed capacity (8 points), whatever the sweep's size…
    expect(sweep.positions.byteLength).toBe(8 * 12);
    expect(sweep.colors.byteLength).toBe(8 * 3);
    // …and both were listed for transfer (ownership moves; nothing is copied).
    expect(h.transfers[h.posted.indexOf(sweep)]).toEqual([sweep.positions, sweep.colors]);
  });

  it('when the screen gives no buffer back, newer sweeps replace the waiting one and are counted', () => {
    const h = harness();
    const epoch = h.openScene();
    for (const at of [50, 100, 150, 200, 250]) h.sweep(epoch, at);

    // Two pairs → two sweeps went out. The third waited, was replaced by the fourth, then the fifth.
    expect(h.of('sweep').map((m) => m.timeUs)).toEqual([ms(50), ms(100)]);
    expect(h.stats()).toMatchObject({ droppedLidar: 2, poolFree: 0, poolPairs: 2 });

    // The screen finishes with one: the NEWEST waiting sweep goes out, in the very same memory.
    const first = h.of('sweep')[0];
    h.recycle(first);
    const next = h.of('sweep')[2];
    expect(next.timeUs).toBe(ms(250));
    expect(next.positions).toBe(first.positions);
  });

  it('the pool never grows: after a long stall there are still only two pairs', () => {
    const h = harness();
    const epoch = h.openScene();
    for (let i = 1; i <= 500; i += 1) h.sweep(epoch, i * 50);
    expect(h.of('sweep')).toHaveLength(2);
    const stats = h.stats();
    expect(stats.droppedLidar).toBe(497);
    expect(stats.poolBytes).toBe(2 * (8 * 12 + 8 * 3));
  });

  it('a sweep that arrives before the scene info is not drawn with guessed calibration', () => {
    const h = harness();
    h.receiver.handle({ type: 'start', url: 'ws://test/replay' });
    h.socket().onopen?.();
    h.receiver.handle({ type: 'open', scene: 'scene-test' });
    h.sweep(1, 50);
    expect(h.of('sweep')).toHaveLength(0);
  });

  it('after a seek, messages of the old epoch are ignored — even ones already on their way', () => {
    const h = harness();
    const epoch = h.openScene();
    h.sweep(epoch, 50);
    h.receiver.handle({ type: 'seek', timeUs: ms(600) });
    const newEpoch = must(h.of('epoch').at(-1)).epoch;
    expect(newEpoch).toBe(epoch + 1);
    expect(h.socket().sent.at(-1)).toBe(`seek ${ms(600)} #${newEpoch}`);

    h.sweep(epoch, 100); // left the server before it saw the seek
    h.socket().deliver({ epoch, payload: { case: 'boxes', value: { timeUs: BigInt(ms(0)) } } });
    h.sweep(newEpoch, 600);

    expect(h.of('sweep').map((m) => [m.epoch, m.timeUs])).toEqual([
      [epoch, ms(50)],
      [newEpoch, ms(600)],
    ]);
    expect(h.of('boxes')).toHaveLength(0);
    expect(h.stats().stale).toBe(2);
  });

  // (F14 follow-up) Stream is entered at the moment the keyframe view shows: the screen sends Open
  // and Seek together, so the server's answer to the Open arrives under an epoch already left.
  it('opened and jumped at once: the scene info still arrives, and the moment jumped to is drawn — not the scene’s start', () => {
    const h = harness();
    h.receiver.handle({ type: 'start', url: 'ws://test/replay' });
    h.receiver.handle({ type: 'open', scene: 'scene-test' });
    h.receiver.handle({ type: 'seek', timeUs: ms(390) });
    h.socket().onopen?.();
    expect(h.socket().sent).toEqual(['open #3', `seek ${ms(390)} #4`]);

    // The server answers the Open (#3): the scene, and its first moment…
    h.socket().deliver({
      epoch: 3,
      payload: {
        case: 'sceneInfo',
        value: { name: 'scene-test', startTimeUs: BigInt(T), endTimeUs: BigInt(ms(1000)), lidar: { unitM: 0.01, calibratedSensor: IDENTITY }, camera: { format: 'webp', calibratedSensor: IDENTITY } },
      },
    });
    h.sweep(3, 0);
    // …and then the Seek (#4).
    h.sweep(4, 390);

    expect(h.of('scene').map((m) => m.info.name)).toEqual(['scene-test']);
    expect(h.of('sweep').map((m) => [m.epoch, m.timeUs])).toEqual([[4, ms(390)]]);
  });

  it('passes labels, the clock, end and errors through', () => {
    const h = harness();
    const epoch = h.openScene();
    h.socket().deliver({ epoch, payload: { case: 'boxes', value: { timeUs: BigInt(ms(0)), boxes: [{ instanceToken: 'car-1', category: 'vehicle.car' }] } } });
    h.socket().deliver({ epoch, payload: { case: 'clock', value: { timeUs: BigInt(ms(120)), playing: true, speed: 1, droppedLidar: 3n } } });
    h.socket().deliver({ epoch, payload: { case: 'error', value: { message: 'x' } } });
    h.socket().deliver({ epoch, payload: { case: 'end', value: {} } });

    expect(h.of('boxes')[0]).toMatchObject({ timeUs: ms(0), boxes: [{ id: 'car-1', category: 'vehicle.car' }] });
    expect(h.of('clock')[0]).toMatchObject({ timeUs: ms(120), playing: true, serverDroppedLidar: 3, serverDroppedCamera: 0 });
    expect(h.of('error')[0].message).toBe('x');
    expect(h.of('error')[0].reason).toBeUndefined();
    expect(h.of('end')).toHaveLength(1);
  });

  it('passes the reason of a daily-limit error to the screen', () => {
    const h = harness();
    const epoch = h.openScene();
    h.socket().deliver({ epoch, payload: { case: 'error', value: { message: 'used up', code: ErrorCode.DAILY_LIMIT } } });

    expect(h.of('error')[0]).toMatchObject({ message: 'used up', reason: 'daily-limit' });
  });

  it('decodes photos one at a time, in order, and lets only two be with the screen', async () => {
    const h = harness();
    const epoch = h.openScene();
    h.photo(epoch, 0);
    h.photo(epoch, 100);
    expect(h.decodes).toHaveLength(1); // the second waits for the first decode

    h.decodes[0].resolve('p0');
    await flush();
    expect(h.of('photo').map((m) => m.photo)).toEqual(['p0']);
    expect(h.decodes).toHaveLength(2);
    h.decodes[1].resolve('p100');
    await flush();
    expect(h.of('photo').map((m) => m.photo)).toEqual(['p0', 'p100']);

    // Two are with the screen: the next ones wait, and newer ones replace the waiting one.
    h.photo(epoch, 200);
    h.photo(epoch, 300);
    expect(h.decodes).toHaveLength(2);
    expect(h.stats().droppedCamera).toBe(1);

    h.receiver.handle({ type: 'photoDone' });
    expect(h.decodes).toHaveLength(3);
    expect(Array.from(h.decodes[2].data)).toEqual([300 % 256]);
  });

  it('a photo that was being decoded when the user jumped is released, not shown', async () => {
    const h = harness();
    const epoch = h.openScene();
    h.photo(epoch, 0);
    h.receiver.handle({ type: 'seek', timeUs: ms(500) });
    h.decodes[0].resolve('old');
    await flush();

    expect(h.of('photo')).toHaveLength(0);
    expect(h.discarded).toEqual(['old']);
    // The slot it held is free again.
    const newEpoch = must(h.of('epoch').at(-1)).epoch;
    h.photo(newEpoch, 500);
    expect(h.decodes).toHaveLength(2);
  });

  it('a photo that cannot be decoded is skipped and the stream goes on', async () => {
    const h = harness();
    const epoch = h.openScene();
    h.photo(epoch, 0);
    h.decodes[0].reject();
    await flush();
    h.photo(epoch, 100);
    h.decodes[1].resolve('p100');
    await flush();
    expect(h.of('photo').map((m) => m.photo)).toEqual(['p100']);
  });

  it('reports rates over the last second', () => {
    const h = harness({ poolPairs: 100 });
    const epoch = h.openScene();
    for (let i = 0; i < 20; i += 1) {
      h.advance(50);
      h.sweep(epoch, i * 50);
    }
    const stats = h.stats();
    expect(stats.lidarPerSecond).toBe(20);
    expect(stats.cameraPerSecond).toBe(0);
    expect(stats.bytesPerSecond).toBeGreaterThan(20 * 6);
    expect(stats.droppedLidar).toBe(0);
  });

  it('after the connection drops it reconnects and asks for the moment it was at', () => {
    const h = harness();
    const epoch = h.openScene();
    h.receiver.handle({ type: 'play' });
    h.socket().deliver({ epoch, payload: { case: 'clock', value: { timeUs: BigInt(ms(735)), playing: true, speed: 1 } } });

    h.socket().onclose?.();
    expect(h.of('state').at(-1)?.state).toEqual({ status: 'waiting', attempt: 1, retryInMs: 1000 });
    must(h.timers.find((t) => t.ms === 1000)).fn();
    h.socket().onopen?.();

    expect(h.sockets).toHaveLength(2);
    expect(h.socket().sent).toEqual([`open #${epoch + 1}`, `seek ${ms(735)} #${epoch + 2}`, 'play']);
    // Sweeps of the epoch before the drop would be ignored now.
    h.sweep(epoch, 800);
    expect(h.of('sweep')).toHaveLength(0);
  });

  it('after stop nothing more is handed over', () => {
    const h = harness();
    const epoch = h.openScene();
    const socket = h.socket();
    h.receiver.handle({ type: 'stop' });
    const before = h.posted.length;
    socket.deliver({ epoch, payload: { case: 'lidar', value: { timeUs: BigInt(ms(50)), pointCount: 0 } } });
    expect(h.posted.length).toBe(before);
    expect(h.of('state').at(-1)?.state).toEqual({ status: 'stopped' });
  });
});
