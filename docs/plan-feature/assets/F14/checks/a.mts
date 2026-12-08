// F14 step A — the server, checked from outside over a real WebSocket with the real recording.
//
// Run (repository root; replay server on :9090; bundle of scene-0916 made by prep_replay.py):
//   node docs/plan-feature/assets/F14/checks/a.mts
//
// What it checks: the messages arrive at the pace they were recorded at, pause stops them, a jump
// starts a new epoch with nothing older after it, speed scales the pace, a connection that stops
// reading loses sweeps (and is told how many) without slowing anyone else down.
// It takes about 70 seconds (the recording is played more than once).
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import {
  ClientMessageSchema,
  ServerMessageSchema,
  type ClientMessage,
  type ServerMessage,
} from '../../../../../apps/ai_detection_viewer_client/src/lib/replay/gen/replay/v1/replay_pb.ts';

const SCENE = 'scene-0916';
const bundleDir = process.argv[2] ?? 'C:/data/sets/nuscenes_replay';
const HOST = process.env.REPLAY_HOST ?? 'localhost:9090';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
function quantile(values: number[], q: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))];
}

const index = JSON.parse(readFileSync(`${bundleDir}/${SCENE}/index.json`, 'utf8'));
const END: number = index.endTimestamp;
const lidarTimes: number[] = index.messages.filter((m: any) => m.channel === 'lidar').map((m: any) => m.timestamp);
const cameraTimes: number[] = index.messages.filter((m: any) => m.channel === 'camera_front').map((m: any) => m.timestamp);
const keyframeTimes: number[] = index.boxes.map((b: any) => b.timestamp);
// Playback starts at the first moment EVERY sensor has delivered something (the camera's first photo
// is about 35 ms before the first sweep) — the server's Timeline.startUs.
const START: number = Math.max(index.startTimestamp, lidarTimes[0], cameraTimes[0]);
const DURATION_S = (END - START) / 1e6;

type Got = { at: number; m: ServerMessage };
const timeOf = (m: ServerMessage): number => Number((m.payload.value as any)?.timeUs ?? 0);
const isCase = (c: string) => (g: Got) => g.m.payload.case === c;

class Client {
  got: Got[] = [];
  private waiters: { pred: (g: Got) => boolean; from: number; resolve: (g: Got) => void }[] = [];
  private ws: WebSocket;
  private constructor(ws: WebSocket) {
    this.ws = ws;
  }

  static open(): Promise<Client> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://${HOST}/replay`);
      ws.binaryType = 'arraybuffer';
      const client = new Client(ws);
      ws.onopen = () => resolve(client);
      ws.onerror = () => reject(new Error(`cannot connect to ws://${HOST}/replay — is the replay server running?`));
      ws.onmessage = (event) => client.push(fromBinary(ServerMessageSchema, new Uint8Array(event.data as ArrayBuffer)));
    });
  }

  private push(m: ServerMessage): void {
    const g = { at: performance.now(), m };
    this.got.push(g);
    this.waiters = this.waiters.filter((w) => {
      if (this.got.length - 1 >= w.from && w.pred(g)) {
        w.resolve(g);
        return false;
      }
      return true;
    });
  }

  send(command: ClientMessage['command']): void {
    this.ws.send(toBinary(ClientMessageSchema, create(ClientMessageSchema, { command })));
  }

  /** The first message matching `pred` among those received from index `from` on (default: from now). */
  waitFor(pred: (g: Got) => boolean, timeoutMs = 60_000, from = this.got.length): Promise<Got> {
    for (let i = from; i < this.got.length; i += 1) if (pred(this.got[i])) return Promise.resolve(this.got[i]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out waiting for a message')), timeoutMs);
      this.waiters.push({ pred, from, resolve: (g) => { clearTimeout(timer); resolve(g); } });
    });
  }

  close(): void {
    this.ws.close();
  }
}

// ---------------------------------------------------------------------------------------------
// A minimal WebSocket client on a raw TCP socket (RFC 6455: handshake, masked client frames,
// unmasked server frames, continuation frames). Only what this check needs.
// ---------------------------------------------------------------------------------------------
class RawClient {
  messages: ServerMessage[] = [];
  private buffer = Buffer.alloc(0);
  private fragments: Buffer[] = [];
  private waiters: { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] = [];
  socket: net.Socket;
  private constructor(socket: net.Socket) {
    this.socket = socket;
  }

  static open(): Promise<RawClient> {
    return new Promise((resolve, reject) => {
      const [host, port] = HOST.split(':');
      const socket = net.connect(Number(port), host);
      const client = new RawClient(socket);
      let handshake = Buffer.alloc(0);
      let upgraded = false;
      socket.on('error', reject);
      socket.on('connect', () => {
        socket.write(
          `GET /replay HTTP/1.1\r\nHost: ${HOST}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
            `Sec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
        );
      });
      socket.on('data', (chunk: Buffer) => {
        if (!upgraded) {
          handshake = Buffer.concat([handshake, chunk]);
          const endOfHead = handshake.indexOf('\r\n\r\n');
          if (endOfHead < 0) return;
          if (!handshake.subarray(0, 12).toString().includes('101')) {
            reject(new Error(`handshake refused: ${handshake.subarray(0, 40).toString()}`));
            return;
          }
          upgraded = true;
          client.feed(handshake.subarray(endOfHead + 4));
          resolve(client);
          return;
        }
        client.feed(chunk);
      });
    });
  }

  private feed(chunk: Buffer): void {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (true) {
      if (this.buffer.length < 2) return;
      const fin = (this.buffer[0] & 0x80) !== 0;
      const opcode = this.buffer[0] & 0x0f;
      let length = this.buffer[1] & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (this.buffer.length < 4) return;
        length = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (this.buffer.length < 10) return;
        length = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }
      if (this.buffer.length < offset + length) return;
      const payload = this.buffer.subarray(offset, offset + length);
      this.buffer = this.buffer.subarray(offset + length);
      if (opcode === 0x8) return; // close
      if (opcode === 0x9 || opcode === 0xa) continue; // ping / pong
      this.fragments.push(payload);
      if (fin) {
        const whole = this.fragments.length === 1 ? this.fragments[0] : Buffer.concat(this.fragments);
        this.fragments = [];
        const m = fromBinary(ServerMessageSchema, new Uint8Array(whole));
        this.messages.push(m);
        this.waiters = this.waiters.filter((w) => {
          if (w.pred(m)) {
            w.resolve(m);
            return false;
          }
          return true;
        });
      }
    }
  }

  send(command: ClientMessage['command']): void {
    const payload = Buffer.from(toBinary(ClientMessageSchema, create(ClientMessageSchema, { command })));
    if (payload.length > 125) throw new Error('RawClient only sends short messages');
    const mask = randomBytes(4);
    const frame = Buffer.alloc(6 + payload.length);
    frame[0] = 0x82; // FIN + binary
    frame[1] = 0x80 | payload.length; // masked
    mask.copy(frame, 2);
    for (let i = 0; i < payload.length; i += 1) frame[6 + i] = payload[i] ^ mask[i % 4];
    this.socket.write(frame);
  }

  waitFor(pred: (m: ServerMessage) => boolean, timeoutMs = 10_000): Promise<ServerMessage> {
    const found = this.messages.find(pred);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out')), timeoutMs);
      this.waiters.push({ pred, resolve: (m) => { clearTimeout(timer); resolve(m); } });
    });
  }

  close(): void {
    this.socket.destroy();
  }
}

// ---------------------------------------------------------------------------------------------
console.log(`\n[1] scene list, open`);
{
  const scenes = await (await fetch(`http://${HOST}/api/scenes`)).json();
  const s = scenes.find((x: any) => x.name === SCENE);
  check('GET /api/scenes lists the scene with its length and counts', s && Math.abs(s.durationSeconds - DURATION_S) < 0.001 && s.sweeps === lidarTimes.length && s.photos === cameraTimes.length && s.keyframes === keyframeTimes.length, JSON.stringify(s));
}

const c = await Client.open();
let epoch = 1;
c.send({ case: 'open', value: { scene: SCENE, epoch } });
await c.waitFor(isCase('clock'), 5000, 0);
await sleep(600);
{
  const cases = c.got.map((g) => g.m.payload.case);
  check('first message is the scene info', cases[0] === 'sceneInfo');
  const info = c.got[0].m.payload.value as any;
  check('the scene starts at the first sweep, not at the earlier first photo', Number(info.startTimeUs) === START && START === lidarTimes[0] && cameraTimes[0] < START, `first photo ${((START - cameraTimes[0]) / 1000).toFixed(1)} ms before the first sweep`);
  check('open sends one sweep (the first) and one photo (the first), and stays paused', c.got.filter(isCase('lidar')).length === 1 && timeOf(c.got.find(isCase('lidar'))!.m) === lidarTimes[0] && c.got.filter(isCase('camera')).length === 1 && timeOf(c.got.find(isCase('camera'))!.m) === cameraTimes[0]);
  check('open sends the first labels', c.got.filter(isCase('boxes')).length >= 1 && timeOf(c.got.find(isCase('boxes'))!.m) === keyframeTimes[0]);
  const clocks = c.got.filter(isCase('clock'));
  check('the clock is sent while paused, and says paused at the start', clocks.length >= 2 && clocks.every((g) => (g.m.payload.value as any).playing === false && timeOf(g.m) === START), `${clocks.length} clock messages in 0.6 s`);
}

// ---------------------------------------------------------------------------------------------
console.log(`\n[2] play at 1× to the end (${DURATION_S.toFixed(2)} s)`);
{
  const from = c.got.length;
  const t0 = performance.now();
  c.send({ case: 'play', value: {} });
  const end = await c.waitFor(isCase('end'), 40_000, from);
  const seconds = (end.at - t0) / 1000;
  await sleep(400);
  const all = c.got;
  const lidar = all.filter(isCase('lidar'));
  const camera = all.filter(isCase('camera'));
  const boxes = all.filter(isCase('boxes'));

  check('every sweep arrives exactly once, in order', lidar.length === lidarTimes.length && lidar.every((g, i) => timeOf(g.m) === lidarTimes[i]), `${lidar.length} of ${lidarTimes.length}`);
  check('every photo arrives exactly once, in order', camera.length === cameraTimes.length && camera.every((g, i) => timeOf(g.m) === cameraTimes[i]), `${camera.length} of ${cameraTimes.length}`);
  check('the labels of every keyframe arrive exactly once', boxes.length === keyframeTimes.length && boxes.every((g, i) => timeOf(g.m) === keyframeTimes[i]), `${boxes.length} of ${keyframeTimes.length}`);
  check('it takes as long as the recording (±0.2 s)', Math.abs(seconds - DURATION_S) <= 0.2, `${seconds.toFixed(3)} s vs ${DURATION_S.toFixed(3)} s`);

  const played = lidar.filter((g) => g.at >= t0);
  const gaps = played.slice(1).map((g, i) => g.at - played[i].at);
  check('sweeps arrive 50 ms apart (median, ±5 ms)', Math.abs(median(gaps) - 50) <= 5, `median ${median(gaps).toFixed(1)} ms, 5%–95% ${quantile(gaps, 0.05).toFixed(1)}–${quantile(gaps, 0.95).toFixed(1)} ms, max ${Math.max(...gaps).toFixed(1)} ms`);

  // How late each sweep is against the recording's own clock: arrival − (play start + recorded offset).
  const late = played.map((g) => g.at - t0 - (timeOf(g.m) - START) / 1000);
  check('no sweep is more than 30 ms late against the recorded time, and lateness does not grow', quantile(late, 0.95) <= 30 && Math.abs(median(late.slice(-50)) - median(late.slice(0, 50))) <= 10, `median ${median(late).toFixed(1)} ms, 95% ${quantile(late, 0.95).toFixed(1)} ms, max ${Math.max(...late).toFixed(1)} ms; first 50 ${median(late.slice(0, 50)).toFixed(1)} → last 50 ${median(late.slice(-50)).toFixed(1)}`);

  const playedPhotos = camera.filter((g) => g.at >= t0);
  const camGaps = playedPhotos.slice(1).map((g, i) => g.at - playedPhotos[i].at);
  check('photos arrive about 83–100 ms apart (median)', median(camGaps) >= 70 && median(camGaps) <= 110, `median ${median(camGaps).toFixed(1)} ms`);

  // Labels come one keyframe early: before the sweep of their own moment.
  let early: number[] = [];
  for (const b of boxes.slice(2)) {
    const sweep = lidar.find((g) => timeOf(g.m) >= timeOf(b.m));
    if (sweep) early.push(sweep.at - b.at);
  }
  check('the labels of a keyframe arrive before the sweep of that moment (about half a second)', early.length >= 35 && early.every((ms) => ms > 300 && ms < 700), `median ${median(early).toFixed(0)} ms early, ${early.length} keyframes`);

  const lastClock = [...all].reverse().find(isCase('clock'))!.m.payload.value as any;
  check('at the end it is paused at the end time, nothing dropped', lastClock.playing === false && Number(lastClock.timeUs) === END && Number(lastClock.droppedLidar) === 0 && Number(lastClock.droppedCamera) === 0, `dropped lidar ${lastClock.droppedLidar}, camera ${lastClock.droppedCamera}`);
  check('every message carried epoch 1', all.every((g) => g.m.epoch === 1));

  const sizes = lidar.map((g) => (g.m.payload.value as any).points.byteLength);
  console.log(`      sweep payload: ${(sizes.reduce((a, b) => a + b, 0) / 1e6).toFixed(1)} MB in ${seconds.toFixed(1)} s = ${(sizes.reduce((a, b) => a + b, 0) / 1e6 / seconds).toFixed(2)} MB/s`);
}

// ---------------------------------------------------------------------------------------------
console.log(`\n[3] pause and resume`);
{
  epoch += 1;
  c.send({ case: 'seek', value: { timeUs: BigInt(START), epoch } });
  c.send({ case: 'play', value: {} });
  await sleep(3000);
  c.send({ case: 'pause', value: {} });
  const paused = await c.waitFor((g) => g.m.payload.case === 'clock' && (g.m.payload.value as any).playing === false && g.m.epoch === epoch);
  await sleep(150);
  const mark = c.got.length;
  const lastSweep = timeOf([...c.got].reverse().find(isCase('lidar'))!.m);
  await sleep(1200);
  const during = c.got.slice(mark);
  check('while paused for 1.2 s no sweep and no photo arrives', during.every((g) => g.m.payload.case === 'clock'), `${during.length} messages, all clock`);
  check('the clock does not move while paused', during.length >= 3 && during.every((g) => timeOf(g.m) === timeOf(paused.m)));
  const pausedAt = (timeOf(paused.m) - START) / 1e6;
  check('it paused about 3 s in', Math.abs(pausedAt - 3) < 0.25, `${pausedAt.toFixed(3)} s`);

  c.send({ case: 'play', value: {} });
  const next = await c.waitFor(isCase('lidar'));
  const i = lidarTimes.indexOf(lastSweep);
  check('play continues with the very next sweep', timeOf(next.m) === lidarTimes[i + 1], `last before pause #${i}, first after #${lidarTimes.indexOf(timeOf(next.m))}`);
  c.send({ case: 'pause', value: {} });
  await sleep(200);
}

// ---------------------------------------------------------------------------------------------
console.log(`\n[4] seek while playing`);
{
  c.send({ case: 'play', value: {} });
  await sleep(1000);
  const target = START + 12_300_000;
  const oldEpoch = epoch;
  epoch += 1;
  const mark = c.got.length;
  const t0 = performance.now();
  c.send({ case: 'seek', value: { timeUs: BigInt(target), epoch } });
  const firstNew = await c.waitFor((g) => g.m.epoch === epoch, 5000, mark);
  const firstSweep = await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'lidar', 5000, mark);
  await sleep(1500);
  const after = c.got.slice(c.got.indexOf(firstNew));
  check('after the first message of the new epoch, no message of the old epoch arrives', after.every((g) => g.m.epoch === epoch), `${after.length} messages; ${c.got.slice(mark, c.got.indexOf(firstNew)).length} old ones were still on their way`);
  const sweeps = after.filter(isCase('lidar')).map((g) => timeOf(g.m));
  const expectedFirst = [...lidarTimes].reverse().find((t) => t <= target)!;
  check('the first sweep is the newest one at or before the target', sweeps[0] === expectedFirst, `${((target - sweeps[0]) / 1000).toFixed(1)} ms before the target`);
  check('no sweep older than that follows, and none is skipped', sweeps.every((t, i) => t === lidarTimes[lidarTimes.indexOf(expectedFirst) + i]), `${sweeps.length} sweeps`);
  const b = after.filter(isCase('boxes')).slice(0, 2).map((g) => timeOf(g.m));
  check('the jump re-sends the labels on both sides of the target', b.length === 2 && b[0] <= target && b[1] > target, `${((b[0] - START) / 1e6).toFixed(2)} s and ${((b[1] - START) / 1e6).toFixed(2)} s around ${((target - START) / 1e6).toFixed(2)} s`);
  check('it keeps playing after the jump', (after.filter(isCase('clock')).at(-1)!.m.payload.value as any).playing === true);
  console.log(`      seek sent → first sweep of the new moment received: ${(firstSweep.at - t0).toFixed(1)} ms (old epoch ${oldEpoch} → ${epoch})`);

  // Outside the recording → its nearest end.
  epoch += 1;
  c.send({ case: 'pause', value: {} });
  c.send({ case: 'seek', value: { timeUs: BigInt(END + 60_000_000), epoch } });
  const atEnd = await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'clock');
  check('a seek past the end lands on the end', timeOf(atEnd.m) === END);
  epoch += 1;
  c.send({ case: 'seek', value: { timeUs: 0n, epoch } });
  const atStart = await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'clock');
  check('a seek before the start lands on the start', timeOf(atStart.m) === START);
}

// ---------------------------------------------------------------------------------------------
console.log(`\n[5] speed`);
{
  c.send({ case: 'setSpeed', value: { speed: 2 } });
  let mark = c.got.length;
  let t0 = performance.now();
  c.send({ case: 'play', value: {} });
  const end = await c.waitFor(isCase('end'), 30_000, mark);
  const seconds = (end.at - t0) / 1000;
  const sweeps = c.got.slice(mark).filter(isCase('lidar'));
  const gaps = sweeps.slice(1).map((g, i) => g.at - sweeps[i].at);
  check('at 2× the recording takes half as long (±0.2 s)', Math.abs(seconds - DURATION_S / 2) <= 0.2, `${seconds.toFixed(3)} s vs ${(DURATION_S / 2).toFixed(3)} s`);
  check('at 2× sweeps arrive 25 ms apart (median, ±4 ms) and none is left out', Math.abs(median(gaps) - 25) <= 4 && sweeps.length === lidarTimes.length - 1, `median ${median(gaps).toFixed(1)} ms, ${sweeps.length} sweeps`);

  epoch += 1;
  c.send({ case: 'seek', value: { timeUs: BigInt(START), epoch } });
  c.send({ case: 'setSpeed', value: { speed: 0.5 } });
  mark = c.got.length;
  t0 = performance.now();
  c.send({ case: 'play', value: {} });
  await sleep(4000);
  c.send({ case: 'pause', value: {} });
  const paused = await c.waitFor((g) => g.m.payload.case === 'clock' && (g.m.payload.value as any).playing === false, 5000);
  const slow = c.got.slice(mark).filter((g) => g.m.payload.case === 'lidar' && g.at > t0 + 100);
  const slowGaps = slow.slice(1).map((g, i) => g.at - slow[i].at);
  check('at 0.5× sweeps arrive 100 ms apart (median, ±8 ms)', Math.abs(median(slowGaps) - 100) <= 8, `median ${median(slowGaps).toFixed(1)} ms`);
  check('at 0.5× four seconds of real time move the recording two seconds', Math.abs((timeOf(paused.m) - START) / 1e6 - 2) < 0.15, `${((timeOf(paused.m) - START) / 1e6).toFixed(3)} s`);

  const mark2 = c.got.length;
  c.send({ case: 'setSpeed', value: { speed: 99 } });
  const err = await c.waitFor(isCase('error'), 5000, mark2);
  check('a speed outside 0.25–4 is refused with an error', /between/.test((err.m.payload.value as any).message), (err.m.payload.value as any).message);
  c.send({ case: 'setSpeed', value: { speed: 1 } });
}

// ---------------------------------------------------------------------------------------------
console.log(`\n[6] a connection that stops reading, next to one that reads`);
{
  // A raw TCP WebSocket client, so that reading can really be stopped (socket.pause()).
  const raw = await RawClient.open();
  raw.send({ case: 'open', value: { scene: SCENE, epoch: 1 } });
  await raw.waitFor((m) => m.payload.case === 'clock');
  raw.send({ case: 'play', value: {} });
  await sleep(1000);
  const beforeStall = raw.messages.filter((m) => m.payload.case === 'lidar').length;

  // Meanwhile the first client plays from the start at 1×.
  epoch += 1;
  c.send({ case: 'seek', value: { timeUs: BigInt(START), epoch } });
  const mark = c.got.length;
  const t0 = performance.now();
  c.send({ case: 'play', value: {} });

  raw.socket.pause(); // stops reading: the server's writes back up
  await sleep(6000);
  raw.socket.resume();
  const told = await raw.waitFor((m) => m.payload.case === 'clock' && Number((m.payload.value as any).droppedLidar) > 0, 15_000).catch(() => undefined);
  await raw.waitFor((m) => m.payload.case === 'end', 30_000).catch(() => undefined);
  const rawLidar = raw.messages.filter((m) => m.payload.case === 'lidar').map(timeOf);
  const lastClock = [...raw.messages].reverse().find((m) => m.payload.case === 'clock')?.payload.value as any;

  check('the stalled connection is told how many sweeps it did not get', Boolean(told) && Number(lastClock?.droppedLidar) > 0, `dropped lidar ${lastClock?.droppedLidar}, camera ${lastClock?.droppedCamera}`);
  check('received + dropped = all sweeps of the recording', rawLidar.length + Number(lastClock?.droppedLidar ?? 0) === lidarTimes.length, `${rawLidar.length} received + ${lastClock?.droppedLidar} dropped = ${rawLidar.length + Number(lastClock?.droppedLidar ?? 0)} (recording has ${lidarTimes.length}; ${beforeStall} had arrived before the stall)`);
  check('what it did get is still in order, with the labels all there', rawLidar.every((t, i) => i === 0 || t > rawLidar[i - 1]) && raw.messages.filter((m) => m.payload.case === 'boxes').length === keyframeTimes.length, `${raw.messages.filter((m) => m.payload.case === 'boxes').length} label messages`);
  check('the stalled connection still reached the end on time (the recording did not wait for it)', Number(lastClock?.timeUs) === END && lastClock?.playing === false);

  const end = await c.waitFor(isCase('end'), 30_000, mark);
  const seconds = (end.at - t0) / 1000;
  const mine = c.got.slice(mark).filter(isCase('lidar'));
  const gaps = mine.slice(1).map((g, i) => g.at - mine[i].at);
  const myClock = [...c.got].reverse().find(isCase('clock'))!.m.payload.value as any;
  check('the other connection was not slowed down: full length, 50 ms apart, nothing dropped', Math.abs(seconds - DURATION_S) <= 0.2 && Math.abs(median(gaps) - 50) <= 5 && Number(myClock.droppedLidar) === 0 && mine.length === lidarTimes.length, `${seconds.toFixed(3)} s, median ${median(gaps).toFixed(1)} ms, ${mine.length} sweeps, dropped ${myClock.droppedLidar}`);
  raw.close();
}

// ---------------------------------------------------------------------------------------------
console.log(`\n[7] the server after all this`);
{
  c.close();
  await sleep(300);
  const again = await Client.open();
  again.send({ case: 'play', value: {} });
  const err = await again.waitFor(isCase('error'), 5000, 0);
  check('a command before Open is answered with an error, not a crash', (err.m.payload.value as any).message === 'Open a scene first.');
  again.send({ case: 'open', value: { scene: 'scene-9999', epoch: 3 } });
  const unknown = await again.waitFor((g) => g.m.payload.case === 'error' && g.m.epoch === 3, 5000);
  check('an unknown scene is answered with an error', /scene-9999/.test((unknown.m.payload.value as any).message));
  again.send({ case: 'open', value: { scene: SCENE, epoch: 4 } });
  const info = await again.waitFor((g) => g.m.payload.case === 'sceneInfo' && g.m.epoch === 4, 5000);
  check('and the same connection can then open a real scene', (info.m.payload.value as any).name === SCENE);
  again.close();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

