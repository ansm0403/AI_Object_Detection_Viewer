// F14 follow-up (public deployment) — how a server of a given size holds N viewers at once.
//
// Run (repository root, Node 22+):
//   node docs/plan-feature/assets/F14/checks/deploy_load.mts [viewers] [url] [scene]
//   node docs/plan-feature/assets/F14/checks/deploy_load.mts 3
//   node docs/plan-feature/assets/F14/checks/deploy_load.mts 2 wss://replay.example.dev/replay
//
// Every viewer opens the scene, plays it once at the recorded speed to the end, and notes when each
// LiDAR sweep arrived. Reported per viewer: how long the open took, how many sweeps arrived and how
// many the server says it dropped, and the gaps between arrivals.
//
// It does not report how late a sweep is against the recording's clock. That compares two clocks —
// the server's and this machine's — and when the server runs in Docker Desktop's Linux VM they do
// not tick alike: over 20 s the measured "lateness" drifted by -104 to +38 ms, in both directions
// between runs, which a server falling behind cannot produce. Gaps are measured on one clock.
//
// It needs no recording bundle on this machine and sends no Origin header, so it also runs against
// a public server (where it costs that server about 85 MB of outgoing data per viewer).
// It is a measurement, not a pass/fail check: the numbers go into a result.md.
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import {
  ClientMessageSchema,
  ServerMessageSchema,
  type ClientMessage,
} from '../../../../../apps/ai_detection_viewer_client/src/lib/replay/gen/replay/v1/replay_pb.ts';

const VIEWERS = Number(process.argv[2] ?? 1);
const URL_ = process.argv[3] ?? 'ws://localhost:9090/replay';
const SCENE = process.argv[4] ?? 'scene-0916';

const quantile = (values: number[], q: number): number => {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : NaN;
};
const f1 = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : '—');

type Result = {
  viewer: number;
  openMs: number;
  sweeps: number;
  photos: number;
  dropped: number;
  droppedPhotos: number;
  seconds: number;
  megabytes: number;
  gaps: number[];
  errors: string[];
  ended: boolean;
};

function view(viewer: number): Promise<Result> {
  return new Promise((resolve) => {
    const ws = new WebSocket(URL_);
    ws.binaryType = 'arraybuffer';
    const send = (command: ClientMessage['command']) =>
      ws.send(toBinary(ClientMessageSchema, create(ClientMessageSchema, { command })));

    const r: Result = {
      viewer, openMs: NaN, sweeps: 0, photos: 0, dropped: 0, droppedPhotos: 0, seconds: NaN,
      megabytes: 0, gaps: [], errors: [], ended: false,
    };
    let sentOpenAt = 0;
    let playAt = 0;
    let lastAt = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      r.seconds = playAt ? (performance.now() - playAt) / 1000 : NaN;
      try { ws.close(); } catch { /* already closed */ }
      resolve(r);
    };
    // A scene is about 20 s. A viewer that has not reached the end by then is reported as it is.
    const timer = setTimeout(finish, 60_000);

    ws.onopen = () => {
      sentOpenAt = performance.now();
      send({ case: 'open', value: { scene: SCENE, epoch: 1 } });
    };
    ws.onerror = () => { r.errors.push('connection error (refused, or the limit of connections is reached)'); finish(); };
    ws.onclose = () => finish();
    ws.onmessage = (event) => {
      const at = performance.now(); // before decoding, so decoding does not count as lateness
      const bytes = new Uint8Array(event.data as ArrayBuffer);
      r.megabytes += bytes.length / 1e6;
      const m = fromBinary(ServerMessageSchema, bytes);
      switch (m.payload.case) {
        case 'sceneInfo':
          r.openMs = at - sentOpenAt;
          // Give the open's first sweep a moment to land, then play.
          setTimeout(() => { playAt = performance.now(); send({ case: 'play', value: {} }); }, 300);
          break;
        case 'lidar': {
          if (!playAt) break; // the sweep the open itself shows
          if (lastAt) r.gaps.push(at - lastAt);
          lastAt = at;
          r.sweeps += 1;
          break;
        }
        case 'camera':
          if (playAt) r.photos += 1;
          break;
        case 'clock':
          r.dropped = Number(m.payload.value.droppedLidar);
          r.droppedPhotos = Number(m.payload.value.droppedCamera);
          break;
        case 'error':
          r.errors.push(m.payload.value.message);
          break;
        case 'end':
          r.ended = true;
          // One more clock carries the final drop counts.
          setTimeout(finish, 400);
          break;
      }
    };
  });
}

console.log(`${VIEWERS} viewer(s) → ${URL_}  (${SCENE}, played once at 1×)`);
const results = await Promise.all(Array.from({ length: VIEWERS }, (_, i) => view(i + 1)));
for (const r of results) {
  console.log(
    `viewer ${r.viewer}: open ${f1(r.openMs)} ms · ${r.sweeps} sweeps, ${r.photos} photos · server dropped ${r.dropped} sweeps, ${r.droppedPhotos} photos` +
      ` · ${f1(r.seconds)} s · ${f1(r.megabytes)} MB (${f1(r.megabytes / r.seconds)} MB/s) · ${r.ended ? 'reached the end' : 'DID NOT reach the end'}`,
  );
  console.log(
    `          gaps between sweeps: median ${f1(quantile(r.gaps, 0.5))}  5–95% ${f1(quantile(r.gaps, 0.05))}–${f1(quantile(r.gaps, 0.95))}  max ${f1(quantile(r.gaps, 1))} ms`,
  );
  for (const e of r.errors) console.log(`          error: ${e}`);
}
