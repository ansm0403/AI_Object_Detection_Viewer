import { describe, expect, it } from 'vitest';
import { DEFAULT_BACKOFF, retryDelayMs } from './backoff';
import { BufferPool } from './buffer-pool';
import { PhotoTimeline } from './photo-sync';
import { RateMeter } from './stats';

/** The value, or a test failure when it is missing. */
function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value');
  return value;
}

describe('BufferPool', () => {
  it('hands out its pairs and then nothing: it never allocates more', () => {
    const pool = new BufferPool(3, 100);
    const a = pool.acquire();
    const b = pool.acquire();
    const c = pool.acquire();
    expect(a && b && c).toBeTruthy();
    expect(pool.acquire()).toBeNull();
    expect(pool.outstanding()).toBe(3);
    expect(pool.available()).toBe(0);
  });

  it('sizes the buffers for the capacity: 12 bytes of position and 3 of colour per point', () => {
    const pool = new BufferPool(2, 40_000);
    const pair = pool.acquire();
    expect(pair?.positions.byteLength).toBe(480_000);
    expect(pair?.colors.byteLength).toBe(120_000);
    expect(pool.bytes()).toBe(2 * 600_000);
  });

  it('a pair that comes back can be handed out again — the same memory, not new memory', () => {
    const pool = new BufferPool(1, 10);
    const first = pool.acquire();
    expect(pool.acquire()).toBeNull();
    expect(pool.release(must(first))).toBe(true);
    const again = pool.acquire();
    expect(again?.positions).toBe(first?.positions);
    expect(again?.colors).toBe(first?.colors);
  });

  it('refuses a buffer that was transferred away (detached) or has the wrong size', () => {
    const pool = new BufferPool(2, 10);
    const pair = must(pool.acquire());
    // Transferring moves the memory out: the old reference is left with 0 bytes.
    const moved = structuredClone(pair.positions, { transfer: [pair.positions] });
    expect(pair.positions.byteLength).toBe(0);
    expect(pool.release(pair)).toBe(false);
    expect(pool.release({ positions: new ArrayBuffer(8), colors: new ArrayBuffer(30) })).toBe(false);
    // The buffer that arrived on the other side is the right one to give back.
    expect(pool.release({ positions: moved, colors: pair.colors })).toBe(true);
    expect(pool.available()).toBe(2);
  });

  it('does not take back more pairs than it handed out', () => {
    const pool = new BufferPool(1, 10);
    expect(pool.release({ positions: new ArrayBuffer(120), colors: new ArrayBuffer(30) })).toBe(false);
    expect(pool.available()).toBe(1);
  });
});

describe('PhotoTimeline', () => {
  const MS = 1000;

  it('picks the photo closest in time and says how far off it is', () => {
    const photos = new PhotoTimeline<string>(8);
    photos.add(0 * MS, 'p0');
    photos.add(100 * MS, 'p100');
    photos.add(200 * MS, 'p200');

    // Sweeps come every 50 ms; photos about every 100 ms.
    expect(photos.nearest(100 * MS)).toEqual({ timeUs: 100 * MS, photo: 'p100', offsetUs: 0 });
    expect(photos.nearest(130 * MS)).toMatchObject({ photo: 'p100', offsetUs: -30 * MS }); // the photo is 30 ms older
    expect(photos.nearest(170 * MS)).toMatchObject({ photo: 'p200', offsetUs: 30 * MS }); // the photo is 30 ms newer
  });

  it('on a tie the older photo wins (it already existed when the sweep was taken)', () => {
    const photos = new PhotoTimeline<string>(8);
    photos.add(100 * MS, 'p100');
    photos.add(200 * MS, 'p200');
    expect(photos.nearest(150 * MS)?.photo).toBe('p100');
  });

  it('does not invent a photo for a gap: the nearest one is simply further away', () => {
    const photos = new PhotoTimeline<string>(8);
    photos.add(0, 'p0');
    photos.add(200 * MS, 'p200'); // one photo is missing in the recording
    expect(photos.nearest(90 * MS)).toMatchObject({ photo: 'p0', offsetUs: -90 * MS });
  });

  it('has nothing to offer before the first photo', () => {
    expect(new PhotoTimeline<string>(4).nearest(0)).toBeNull();
  });

  it('remembers only the newest few and releases the ones it forgets', () => {
    const released: string[] = [];
    const photos = new PhotoTimeline<string>(3, (p) => released.push(p));
    for (const t of [0, 100, 200, 300, 400]) photos.add(t * MS, `p${t}`);
    expect(photos.size()).toBe(3);
    expect(released).toEqual(['p0', 'p100']);
    expect(photos.nearest(0)?.photo).toBe('p200');

    photos.clear();
    expect(released).toEqual(['p0', 'p100', 'p200', 'p300', 'p400']);
    expect(photos.size()).toBe(0);
  });

  it('ignores (and releases) a photo that is not newer than the last one', () => {
    const released: string[] = [];
    const photos = new PhotoTimeline<string>(3, (p) => released.push(p));
    photos.add(100 * MS, 'a');
    photos.add(100 * MS, 'again');
    photos.add(50 * MS, 'older');
    expect(photos.size()).toBe(1);
    expect(released).toEqual(['again', 'older']);
  });
});

describe('retryDelayMs', () => {
  it('doubles from one second up to the ceiling', () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => retryDelayMs(n))).toEqual([1000, 2000, 4000, 8000, 10_000, 10_000]);
  });

  it('stays at the ceiling for any number of attempts, and treats nonsense as the first attempt', () => {
    expect(retryDelayMs(10_000)).toBe(DEFAULT_BACKOFF.maxMs);
    expect(retryDelayMs(0)).toBe(1000);
    expect(retryDelayMs(-3)).toBe(1000);
    expect(retryDelayMs(Number.NaN)).toBe(1000);
    expect(retryDelayMs(2.9)).toBe(2000);
  });

  it('takes its own schedule', () => {
    expect([1, 2, 3].map((n) => retryDelayMs(n, { firstMs: 50, maxMs: 120 }))).toEqual([50, 100, 120]);
  });
});

describe('RateMeter', () => {
  it('counts the events of the last second', () => {
    const meter = new RateMeter();
    for (let t = 0; t < 1000; t += 50) meter.mark(t); // a sweep every 50 ms
    expect(meter.perSecond(999)).toBe(20);
  });

  it('forgets events older than its window', () => {
    const meter = new RateMeter();
    for (let t = 0; t < 1000; t += 50) meter.mark(t);
    // At 1500 ms the window is (500, 1500]: the marks at 550 … 950 are left.
    expect(meter.perSecond(1500)).toBe(9);
    expect(meter.perSecond(5000)).toBe(0);
  });

  it('is zero before anything happened and after a reset', () => {
    const meter = new RateMeter();
    expect(meter.perSecond(0)).toBe(0);
    meter.mark(10);
    meter.reset();
    expect(meter.perSecond(20)).toBe(0);
  });

  it('scales a shorter window to one second', () => {
    const meter = new RateMeter(500);
    for (let t = 0; t < 500; t += 50) meter.mark(t);
    expect(meter.perSecond(499)).toBe(20);
  });
});
