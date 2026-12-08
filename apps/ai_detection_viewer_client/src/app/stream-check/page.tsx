'use client';

/**
 * (F14 step B) A bare page that runs the receiving side of the stream WITHOUT the
 * 3D view, so the worker can be checked in a real browser before the Stream mode
 * exists: it starts the worker, counts what arrives, gives every buffer back, and
 * shows the numbers as text.
 *
 * It is a check page, not a feature: nothing links to it, and it is removed in
 * step C when the Stream mode takes over the same worker
 * (docs/plan-feature/F14_streaming_replay.md).
 *
 * Query: ?scene=scene-0916 (default) · ?hold=120 keeps each sweep for 120 ms
 * before giving its buffers back (a screen that is too slow to draw 20 a second).
 */
import { useEffect, useRef, useState } from 'react';
import type { FromWorker, ToWorker, WorkerStats } from '@/lib/replay/messages';
import type { ConnectionState } from '@/lib/replay/connection';

const DEFAULT_URL = process.env.NEXT_PUBLIC_REPLAY_URL ?? 'ws://localhost:9090/replay';

type Counters = {
  sweeps: number;
  photos: number;
  boxSets: number;
  points: number;
  lastSweepUs: number;
  lastPhotoUs: number;
  lastPhotoSize: string;
  epoch: number;
  ended: boolean;
  errors: string[];
  sweepsOutOfOrder: number;
  wrongEpoch: number;
  firstPoint: string;
};

const EMPTY: Counters = {
  sweeps: 0, photos: 0, boxSets: 0, points: 0, lastSweepUs: 0, lastPhotoUs: 0, lastPhotoSize: '', epoch: 0,
  ended: false, errors: [], sweepsOutOfOrder: 0, wrongEpoch: 0, firstPoint: '',
};

export default function StreamCheckPage() {
  const [state, setState] = useState<ConnectionState>({ status: 'idle' });
  const [scene, setScene] = useState('');
  const [clock, setClock] = useState<{ timeUs: number; playing: boolean; speed: number; serverDroppedLidar: number; serverDroppedCamera: number } | null>(null);
  const [stats, setStats] = useState<WorkerStats | null>(null);
  const [counters, setCounters] = useState<Counters>(EMPTY);
  const workerRef = useRef<Worker | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sceneName = params.get('scene') ?? 'scene-0916';
    const holdMs = Number(params.get('hold') ?? 0);
    const url = params.get('url') ?? DEFAULT_URL;
    const counts: Counters = { ...EMPTY, errors: [] };
    let startUs = 0;

    // `new URL(…, import.meta.url)` lets the bundler find the worker's file and build it as its own chunk.
    const worker = new Worker(new URL('../../components/replay/replay.worker.ts', import.meta.url));
    workerRef.current = worker;
    const send = (message: ToWorker, transfer: Transferable[] = []) => worker.postMessage(message, transfer);

    worker.onmessage = (event: MessageEvent<FromWorker<ImageBitmap>>) => {
      const m = event.data;
      switch (m.type) {
        case 'state':
          setState(m.state);
          break;
        case 'epoch':
          counts.epoch = m.epoch;
          break;
        case 'scene':
          setScene(`${m.info.name} · ${((m.info.endTimeUs - m.info.startTimeUs) / 1e6).toFixed(2)} s · ${m.info.lidar.sweeps} sweeps`);
          startUs = m.info.startTimeUs;
          break;
        case 'sweep': {
          if (m.epoch !== counts.epoch) counts.wrongEpoch += 1;
          if (m.timeUs <= counts.lastSweepUs && m.epoch === counts.epoch && counts.sweeps > 0) counts.sweepsOutOfOrder += 1;
          counts.sweeps += 1;
          counts.points += m.count;
          counts.lastSweepUs = m.timeUs;
          if (!counts.firstPoint) {
            const p = new Float32Array(m.positions, 0, 3);
            counts.firstPoint = `${p[0].toFixed(3)}, ${p[1].toFixed(3)}, ${p[2].toFixed(3)}`;
          }
          const giveBack = () => send({ type: 'recycle', positions: m.positions, colors: m.colors }, [m.positions, m.colors]);
          if (holdMs > 0) setTimeout(giveBack, holdMs);
          else giveBack();
          break;
        }
        case 'photo': {
          counts.photos += 1;
          counts.lastPhotoUs = m.timeUs;
          counts.lastPhotoSize = `${m.photo.width}x${m.photo.height}`;
          const canvas = canvasRef.current;
          canvas?.getContext('2d')?.drawImage(m.photo, 0, 0, canvas.width, canvas.height);
          m.photo.close();
          send({ type: 'photoDone' });
          break;
        }
        case 'boxes':
          counts.boxSets += 1;
          break;
        case 'clock':
          setClock(m);
          break;
        case 'end':
          counts.ended = true;
          break;
        case 'error':
          counts.errors.push(m.message);
          break;
        case 'stats':
          setStats(m);
          setCounters({ ...counts, errors: [...counts.errors] });
          break;
      }
      // For the check script: the live numbers, readable without waiting for a render.
      (window as unknown as { __streamCheck?: unknown }).__streamCheck = { ...counts, startUs };
    };

    (window as unknown as { __stream?: unknown }).__stream = {
      play: () => send({ type: 'play' }),
      pause: () => send({ type: 'pause' }),
      seek: (seconds: number) => send({ type: 'seek', timeUs: startUs + Math.round(seconds * 1e6) }),
      speed: (value: number) => send({ type: 'speed', speed: value }),
      open: (name: string) => send({ type: 'open', scene: name }),
      reset: () => {
        Object.assign(counts, { ...EMPTY, errors: [], epoch: counts.epoch });
      },
    };

    send({ type: 'start', url });
    send({ type: 'open', scene: sceneName });
    return () => {
      send({ type: 'stop' });
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const control = (message: ToWorker) => workerRef.current?.postMessage(message);
  const seconds = (us: number) => (us ? ((us % 100_000_000) / 1e6).toFixed(3) : '—');

  return (
    <main style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13, padding: 16, color: '#e5e7eb', background: '#0b0f17', minHeight: '100vh' }}>
      <h1 style={{ fontSize: 15, marginBottom: 8 }}>Stream check (F14 step B) — a recorded drive, replayed; not live vehicle data</h1>
      <p data-testid="state">connection: {state.status}{state.status === 'waiting' ? ` (retry ${state.attempt} in ${state.retryInMs} ms)` : ''}</p>
      <p data-testid="scene">scene: {scene || '—'}</p>
      <p>
        <button onClick={() => control({ type: 'play' })}>Play</button>{' '}
        <button onClick={() => control({ type: 'pause' })}>Pause</button>
      </p>
      <pre data-testid="numbers" style={{ lineHeight: 1.5 }}>
{`clock        ${clock ? `${seconds(clock.timeUs)} s  ${clock.playing ? 'playing' : 'paused'}  ${clock.speed}x   server dropped: lidar ${clock.serverDroppedLidar}, camera ${clock.serverDroppedCamera}` : '—'}
received     sweeps ${counters.sweeps}  photos ${counters.photos}  label sets ${counters.boxSets}  points ${counters.points}
last sweep   ${seconds(counters.lastSweepUs)} s   last photo ${seconds(counters.lastPhotoUs)} s (${counters.lastPhotoSize || '—'})
worker       ${stats ? `${stats.lidarPerSecond} sweeps/s  ${stats.cameraPerSecond} photos/s  ${(stats.bytesPerSecond / 1e6).toFixed(2)} MB/s  work ${stats.workMs.toFixed(2)} ms/sweep` : '—'}
dropped here lidar ${stats?.droppedLidar ?? 0}  camera ${stats?.droppedCamera ?? 0}  stale ${stats?.stale ?? 0}
buffers      ${stats ? `${stats.poolFree} of ${stats.poolPairs} free  (${(stats.poolBytes / 1e6).toFixed(2)} MB in total, never more)` : '—'}
ended        ${counters.ended}   errors ${counters.errors.length ? counters.errors.join(' | ') : 'none'}`}
      </pre>
      <canvas ref={canvasRef} width={480} height={270} style={{ border: '1px solid #334155', marginTop: 8 }} />
    </main>
  );
}
