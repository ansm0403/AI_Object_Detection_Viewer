// F14 step 0 — one message leaves the Java server and is decoded by the generated TypeScript.
//
// Run (repository root, replay server on :9090, bundle of scene-0916 made by prep_replay.py):
//   node docs/plan-feature/assets/F14/checks/step0.mts [bundleDir] [nuscenesDir]
//
// Node 22 runs .mts directly (types are stripped) and has a built-in WebSocket client.
import { readFileSync } from 'node:fs';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import {
  ClientMessageSchema,
  ServerMessageSchema,
  type ServerMessage,
} from '../../../../../apps/ai_detection_viewer_client/src/lib/replay/gen/replay/v1/replay_pb.ts';

const SCENE = 'scene-0916';
const bundleDir = process.argv[2] ?? 'C:/data/sets/nuscenes_replay';
const nuscenesDir = process.argv[3] ?? 'C:/data/sets/nuscenes';
const URL_ = process.env.REPLAY_URL ?? 'ws://localhost:9090/replay';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}

const index = JSON.parse(readFileSync(`${bundleDir}/${SCENE}/index.json`, 'utf8'));

function receive(scene: string, epoch: number, want: number): Promise<{ messages: ServerMessage[]; sizes: number[]; decodeMs: number[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(URL_);
    ws.binaryType = 'arraybuffer';
    const messages: ServerMessage[] = [];
    const sizes: number[] = [];
    const decodeMs: number[] = [];
    const timer = setTimeout(() => {
      ws.close();
      resolve({ messages, sizes, decodeMs });
    }, 5000);
    ws.onopen = () => {
      ws.send(toBinary(ClientMessageSchema, create(ClientMessageSchema, { command: { case: 'open', value: { scene, epoch } } })));
    };
    ws.onmessage = (event) => {
      const bytes = new Uint8Array(event.data as ArrayBuffer);
      const t0 = performance.now();
      const message = fromBinary(ServerMessageSchema, bytes);
      decodeMs.push(performance.now() - t0);
      messages.push(message);
      sizes.push(bytes.byteLength);
      if (messages.length >= want) {
        clearTimeout(timer);
        ws.close();
        resolve({ messages, sizes, decodeMs });
      }
    };
    ws.onerror = () => reject(new Error(`cannot connect to ${URL_}`));
  });
}

const { messages, sizes, decodeMs } = await receive(SCENE, 7, 4);
check('four messages arrive after Open', messages.length === 4, `got ${messages.length}`);
check('every message carries the epoch that Open gave (7)', messages.every((m) => m.epoch === 7));

const info = messages.find((m) => m.payload.case === 'sceneInfo')?.payload.value as any;
check('first message is SceneInfo', messages[0]?.payload.case === 'sceneInfo');
check('scene name', info?.name === SCENE, info?.name);
check('start / end time equal the bundle index', Number(info?.startTimeUs) === index.startTimestamp && Number(info?.endTimeUs) === index.endTimestamp);
check('41 keyframe times', info?.keyframeTimesUs.length === 41, String(info?.keyframeTimesUs.length));
check('LiDAR unit is 0.01 m', info?.lidar?.unitM === 0.01);
check('camera intrinsic has 9 numbers', info?.camera?.intrinsic.length === 9);
check('camera size 960x540, source 1600x900', info?.camera?.width === 960 && info?.camera?.height === 540 && info?.camera?.sourceWidth === 1600 && info?.camera?.sourceHeight === 900);

const lidar = messages.find((m) => m.payload.case === 'lidar')?.payload.value as any;
const firstLidar = index.messages.find((m: any) => m.channel === 'lidar');
check('LiDAR sweep arrives', Boolean(lidar));
check('point count equals the index', lidar?.pointCount === firstLidar.pointCount, `${lidar?.pointCount}`);
check('points are pointCount × 3 int16', lidar?.points.byteLength === lidar?.pointCount * 6, `${lidar?.points.byteLength} bytes`);
check('time equals the index', Number(lidar?.timeUs) === firstLidar.timestamp);
check('ego pose equals the index', lidar?.egoPose?.translation?.x === firstLidar.egoPose.translation[0] && lidar?.egoPose?.rotation?.w === firstLidar.egoPose.rotation[0]);

// The points on the wire against the ORIGINAL nuScenes file: every coordinate within half a step (0.5 cm).
{
  const sampleData = JSON.parse(readFileSync(`${nuscenesDir}/v1.0-mini/sample_data.json`, 'utf8'));
  const sd = sampleData.find((d: any) => d.timestamp === firstLidar.timestamp && d.filename.includes('LIDAR_TOP'));
  const raw = readFileSync(`${nuscenesDir}/${sd.filename}`);
  const floats = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const p: Uint8Array = lidar.points;
  const copy = p.slice(); // aligned copy, so it can be viewed as int16
  const ints = new Int16Array(copy.buffer, 0, copy.byteLength / 2);
  let worst = 0;
  for (let i = 0; i < lidar.pointCount; i += 1) {
    for (let a = 0; a < 3; a += 1) {
      worst = Math.max(worst, Math.abs(ints[i * 3 + a] * 0.01 - floats[i * 5 + a]));
    }
  }
  check('original file has the same number of points', floats.length / 5 === lidar.pointCount, `${floats.length / 5}`);
  check('every coordinate is within 0.5 cm of the original', worst <= 0.005 + 1e-6, `worst ${(worst * 100).toFixed(3)} cm`);
}

const camera = messages.find((m) => m.payload.case === 'camera')?.payload.value as any;
const head = camera ? Buffer.from(camera.data.slice(0, 12)).toString('latin1') : '';
check('camera photo arrives and is a WebP file', head.startsWith('RIFF') && head.endsWith('WEBP'), head.replace(/[^\x20-\x7e]/g, '.'));

const boxes = messages.find((m) => m.payload.case === 'boxes')?.payload.value as any;
check('first keyframe has 40 boxes (same as the app shows for frame 1)', boxes?.boxes.length === 40, String(boxes?.boxes.length));
check('box ids are instance tokens (32 hex characters)', boxes?.boxes.every((b: any) => /^[0-9a-f]{32}$/.test(b.instanceToken)));
check('box time is the first keyframe', Number(boxes?.timeUs) === index.boxes[0].timestamp);

// An unknown scene is answered with an error, not a crash.
{
  const r = await receive('scene-9999', 8, 1);
  check('unknown scene → Error message', r.messages[0]?.payload.case === 'error', (r.messages[0]?.payload.value as any)?.message);
  const again = await receive(SCENE, 9, 1);
  check('server still answers afterwards', again.messages[0]?.payload.case === 'sceneInfo');
}

console.log('\nmessage sizes on the wire (bytes):');
messages.forEach((m, i) => console.log(`  ${m.payload.case}: ${sizes[i]}  (decoded in ${decodeMs[i].toFixed(2)} ms)`));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
