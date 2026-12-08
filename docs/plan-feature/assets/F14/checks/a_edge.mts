// F14 step A — edge conditions the step check (a.mts) never exercised, run against the real server.
//
// Run (repository root):
//   server 1 on :9090 with the real bundles (scene-0916, scene-1077):   ./gradlew bootRun
//   server 2 on :9091 with the broken bundles this script writes:
//        REPLAY_PORT=9091 REPLAY_DATA_DIR=<dir> ./gradlew bootRun      (dir: see BROKEN_DIR below)
//   node docs/plan-feature/assets/F14/checks/a_edge.mts            # everything
//   node docs/plan-feature/assets/F14/checks/a_edge.mts --write-broken <dir>   # only write the broken bundles
//
// It takes about three minutes.
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, openSync, readSync, closeSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client, RawClient, encode, isCase, makeChecker, median, quantile, sleep, timeOf, value, type Got } from './lib.mts';

const HOST = process.env.REPLAY_HOST ?? 'localhost:9090';
const HOST_BROKEN = process.env.REPLAY_HOST_BROKEN ?? 'localhost:9091';
const BUNDLES = process.env.REPLAY_BUNDLES ?? 'C:/data/sets/nuscenes_replay';
const JAVA_HOME = process.env.JAVA_HOME_25 ?? 'C:/Program Files/Microsoft/jdk-25.0.5.103-hotspot';
const SCENE = 'scene-0916';
const OTHER = 'scene-1077';

// ---------------------------------------------------------------------------------------------
// Broken bundles (for server 2)
// ---------------------------------------------------------------------------------------------
function writeBroken(dir: string): void {
  const real = JSON.parse(readFileSync(`${BUNDLES}/${SCENE}/index.json`, 'utf8'));
  const lidarAndBoxes = real.messages.filter((m: any) => m.channel !== 'camera_front');
  // A small valid scene: the first 2 seconds of sweeps and labels (no photos — their bytes sit after all sweeps).
  const cut = real.startTimestamp + 2_000_000;
  const miniMessages = lidarAndBoxes.filter((m: any) => m.logTime <= cut && m.timestamp <= cut + 600_000);
  const miniBytes = Math.max(...miniMessages.filter((m: any) => m.channel === 'lidar').map((m: any) => m.offset + m.length));
  const data = Buffer.alloc(miniBytes);
  const fd = openSync(`${BUNDLES}/${SCENE}/data.bin`, 'r');
  readSync(fd, data, 0, miniBytes, 0);
  closeSync(fd);
  const mini = { ...real, scene: { ...real.scene, name: 'scene-mini' }, endTimestamp: cut, dataBytes: miniBytes, messages: miniMessages };

  const scenes: Record<string, { index: string; data: Buffer | null }> = {
    'scene-mini': { index: JSON.stringify(mini), data },
    'scene-badjson': { index: '{ "format": "ai-detection-viewer/replay-bundle@1", "scene": ', data },
    'scene-oldformat': { index: JSON.stringify({ ...mini, scene: { ...mini.scene, name: 'scene-oldformat' }, format: 'ai-detection-viewer/replay-bundle@0' }), data },
    // The index promises 2 seconds of sweeps; the data file holds only the first three.
    'scene-truncated': { index: JSON.stringify({ ...mini, scene: { ...mini.scene, name: 'scene-truncated' } }), data: data.subarray(0, miniMessages.filter((m: any) => m.channel === 'lidar')[3].offset) },
    'scene-unsorted': { index: JSON.stringify({ ...mini, scene: { ...mini.scene, name: 'scene-unsorted' }, messages: [...miniMessages].reverse() }), data },
    'scene-empty': { index: JSON.stringify({ ...mini, scene: { ...mini.scene, name: 'scene-empty' }, messages: [], boxes: [] }), data: Buffer.alloc(0) },
    'scene-badbox': { index: JSON.stringify({ ...mini, scene: { ...mini.scene, name: 'scene-badbox' }, messages: miniMessages.map((m: any) => (m.channel === 'boxes' && m.boxesIndex === 2 ? { ...m, boxesIndex: 9999 } : m)) }), data },
    'scene-nofields': { index: JSON.stringify({ format: 'ai-detection-viewer/replay-bundle@1' }), data },
  };
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  for (const [name, files] of Object.entries(scenes)) {
    mkdirSync(path.join(dir, name), { recursive: true });
    writeFileSync(path.join(dir, name, 'index.json'), files.index);
    if (files.data) writeFileSync(path.join(dir, name, 'data.bin'), files.data);
  }
  console.log(`wrote ${Object.keys(scenes).length} bundles to ${dir}`);
}

if (process.argv[2] === '--write-broken') {
  writeBroken(process.argv[3]);
  process.exit(0);
}

// ---------------------------------------------------------------------------------------------
// Looking inside the server process (thread dump, memory)
// ---------------------------------------------------------------------------------------------
function serverPid(port: number): number {
  const out = execSync(`powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort ${port} -State Listen | Select-Object -First 1).OwningProcess"`).toString().trim();
  return Number(out);
}
function replayThreads(pid: number): { pacer: number; sender: number } {
  const file = path.join(tmpdir(), `replay-threads-${pid}.json`);
  execSync(`"${JAVA_HOME}/bin/jcmd" ${pid} Thread.dump_to_file -overwrite -format=json "${file}"`, { stdio: 'pipe' });
  const text = readFileSync(file, 'utf8');
  return { pacer: (text.match(/replay-pacer/g) ?? []).length, sender: (text.match(/replay-sender/g) ?? []).length };
}
function workingSetMB(pid: number): number {
  return Number(execSync(`powershell -NoProfile -Command "[math]::Round((Get-Process -Id ${pid}).WorkingSet64 / 1MB)"`).toString().trim());
}

const { check, summary } = makeChecker();
const index = JSON.parse(readFileSync(`${BUNDLES}/${SCENE}/index.json`, 'utf8'));
const lidarTimes: number[] = index.messages.filter((m: any) => m.channel === 'lidar').map((m: any) => m.timestamp);
const cameraTimes: number[] = index.messages.filter((m: any) => m.channel === 'camera_front').map((m: any) => m.timestamp);
const keyframeTimes: number[] = index.boxes.map((b: any) => b.timestamp);
const START = Math.max(index.startTimestamp, lidarTimes[0], cameraTimes[0]);
const END: number = index.endTimestamp;
const DURATION_S = (END - START) / 1e6;
const sweepIndex = (g: Got) => lidarTimes.indexOf(timeOf(g.m));
const consecutive = (xs: number[]) => xs.every((x, i) => i === 0 || x === xs[i - 1] + 1);
const pid = serverPid(Number(HOST.split(':')[1]));
const threadsAtStart = replayThreads(pid);
const memoryAtStart = workingSetMB(pid);
console.log(`server pid ${pid}, ${memoryAtStart} MB, replay threads at start: ${JSON.stringify(threadsAtStart)}`);

const c = await Client.open(HOST);
let epoch = 1;
c.send({ case: 'open', value: { scene: SCENE, epoch } });
await c.waitFor(isCase('clock'), 5000, 0);

// ---------------------------------------------------------------------------------------------
console.log('\n[E1] 30 seeks sent in one burst while playing');
{
  c.send({ case: 'play', value: {} });
  await sleep(500);
  const mark = c.got.length;
  let target = START;
  for (let i = 0; i < 30; i += 1) {
    epoch += 1;
    target = START + Math.floor(((i * 7919) % 190) * 100_000); // scattered over the 19 s
    c.send({ case: 'seek', value: { timeUs: BigInt(target), epoch } });
  }
  await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'lidar', 5000, mark);
  await sleep(1000);
  const after = c.got.slice(mark);
  const epochs = after.map((g) => g.m.epoch);
  check('epochs never go back: once a newer one has arrived, no older one follows', epochs.every((e, i) => i === 0 || e >= epochs[i - 1]), `${new Set(epochs).size} different epochs seen among ${after.length} messages`);
  const final = after.filter((g) => g.m.epoch === epoch);
  const sweeps = final.filter(isCase('lidar')).map(sweepIndex);
  const expectedFirst = lidarTimes.indexOf([...lidarTimes].reverse().find((t) => t <= target)!);
  check('the last seek wins: playback continues from its target, sweep by sweep', sweeps[0] === expectedFirst && consecutive(sweeps) && sweeps.length >= 15, `first sweep #${sweeps[0]} (expected #${expectedFirst}), ${sweeps.length} sweeps in the following second`);
  check('still playing', value(final.filter(isCase('clock')).at(-1)!).playing === true);
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E2] pause / play 100 times in a row');
{
  epoch += 1;
  c.send({ case: 'pause', value: {} });
  c.send({ case: 'seek', value: { timeUs: BigInt(START), epoch } });
  const mark = c.got.length;
  c.send({ case: 'play', value: {} });
  for (let i = 0; i < 100; i += 1) {
    c.send({ case: i % 2 === 0 ? 'pause' : 'play', value: {} });
    await sleep(7);
  }
  c.send({ case: 'setSpeed', value: { speed: 4 } });
  c.send({ case: 'play', value: {} });
  await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'end', 30_000, mark);
  const sweeps = c.got.slice(mark).filter((g) => g.m.epoch === epoch && g.m.payload.case === 'lidar').map(sweepIndex);
  check('every sweep still arrives exactly once, in order', sweeps.length === lidarTimes.length && consecutive(sweeps), `${sweeps.length} sweeps`);
  const clocks = c.got.slice(mark).filter((g) => g.m.epoch === epoch && g.m.payload.case === 'clock').map((g) => timeOf(g.m));
  check('the clock never goes back', clocks.every((t, i) => i === 0 || t >= clocks[i - 1]));
  c.send({ case: 'setSpeed', value: { speed: 1 } });
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E3] speed changes while playing: 1× → 4× → 0.25×, one second each');
{
  epoch += 1;
  c.send({ case: 'seek', value: { timeUs: BigInt(START), epoch } });
  const mark = c.got.length;
  c.send({ case: 'play', value: {} });
  await sleep(1000);
  c.send({ case: 'setSpeed', value: { speed: 4 } });
  await sleep(1000);
  c.send({ case: 'setSpeed', value: { speed: 0.25 } });
  await sleep(1000);
  c.send({ case: 'pause', value: {} });
  const paused = await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'clock' && value(g).playing === false && timeOf(g.m) > START + 1_000_000, 5000, mark);
  await sleep(200);
  const mine = c.got.slice(mark).filter((g) => g.m.epoch === epoch);
  const position = (timeOf(paused.m) - START) / 1e6;
  check('the position is the sum of the three stretches (1 + 4 + 0.25 = 5.25 s, ±0.15)', Math.abs(position - 5.25) <= 0.15, `${position.toFixed(3)} s`);
  const clocks = mine.filter(isCase('clock')).map((g) => timeOf(g.m));
  check('changing speed never moves the clock back or makes it jump', clocks.every((t, i) => i === 0 || (t >= clocks[i - 1] && t - clocks[i - 1] <= 1_300_000)), `largest step between two clock messages ${(Math.max(...clocks.slice(1).map((t, i) => t - clocks[i])) / 1e6).toFixed(2)} s of recording`);
  check('no sweep is skipped or repeated across the changes', consecutive(mine.filter(isCase('lidar')).map(sweepIndex)));
  c.send({ case: 'setSpeed', value: { speed: 1 } });
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E4] opening a scene while another is playing');
{
  c.send({ case: 'play', value: {} });
  await sleep(500);
  epoch += 1;
  let mark = c.got.length;
  c.send({ case: 'open', value: { scene: SCENE, epoch } });
  const first = await c.waitFor((g) => g.m.epoch === epoch, 5000, mark);
  await sleep(700);
  let after = c.got.slice(c.got.indexOf(first));
  check('re-opening the same scene starts over, paused at the start, nothing of the old playback after it', after.every((g) => g.m.epoch === epoch) && after.filter(isCase('lidar')).length === 1 && value(after.filter(isCase('clock')).at(-1)!).playing === false && timeOf(after.filter(isCase('clock')).at(-1)!.m) === START, `${after.length} messages, ${after.filter(isCase('lidar')).length} sweep`);

  const other = existsSync(`${BUNDLES}/${OTHER}/index.json`) ? JSON.parse(readFileSync(`${BUNDLES}/${OTHER}/index.json`, 'utf8')) : null;
  if (!other) {
    check(`bundle of ${OTHER} exists (run prep_replay.py --scenes ${OTHER})`, false);
  } else {
    const otherLidar: number[] = other.messages.filter((m: any) => m.channel === 'lidar').map((m: any) => m.timestamp);
    const otherCamera: number[] = other.messages.filter((m: any) => m.channel === 'camera_front').map((m: any) => m.timestamp);
    c.send({ case: 'play', value: {} });
    await sleep(500);
    epoch += 1;
    mark = c.got.length;
    c.send({ case: 'open', value: { scene: OTHER, epoch } });
    const info = await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'sceneInfo', 5000, mark);
    c.send({ case: 'setSpeed', value: { speed: 4 } });
    c.send({ case: 'play', value: {} });
    await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'end', 30_000, mark);
    after = c.got.slice(c.got.indexOf(info));
    const sweeps = after.filter(isCase('lidar')).map((g) => timeOf(g.m));
    const photos = after.filter(isCase('camera')).map((g) => timeOf(g.m));
    check(`switching to ${OTHER}: its own scene info, and only its messages after that`, value(info).name === OTHER && after.every((g) => g.m.epoch === epoch) && sweeps.every((t) => otherLidar.includes(t)));
    check(`${OTHER} plays through: every sweep, photo and label set once`, sweeps.length === otherLidar.length && photos.length === otherCamera.length && after.filter(isCase('boxes')).length === other.boxes.length, `${sweeps.length}/${otherLidar.length} sweeps, ${photos.length}/${otherCamera.length} photos, ${after.filter(isCase('boxes')).length}/${other.boxes.length} label sets`);
    check(`${OTHER} also starts at its first sweep`, Number(value(info).startTimeUs) === Math.max(other.startTimestamp, otherLidar[0], otherCamera[0]));
    // back to the first scene for the rest
    epoch += 1;
    mark = c.got.length;
    c.send({ case: 'open', value: { scene: SCENE, epoch } });
    await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'clock', 5000, mark);
  }
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E5] seeking exactly onto special moments');
{
  // exactly a keyframe (paused)
  const k = 20;
  epoch += 1;
  let mark = c.got.length;
  c.send({ case: 'seek', value: { timeUs: BigInt(keyframeTimes[k]), epoch } });
  await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'clock', 5000, mark);
  await sleep(200);
  let mine = c.got.slice(mark).filter((g) => g.m.epoch === epoch);
  let boxes = mine.filter(isCase('boxes')).map((g) => timeOf(g.m));
  check('exactly on a keyframe: its own labels and the next keyframe\'s arrive', boxes.length === 2 && boxes[0] === keyframeTimes[k] && boxes[1] === keyframeTimes[k + 1]);
  check('exactly on a keyframe: the sweep of that very moment arrives', mine.filter(isCase('lidar')).length === 1 && timeOf(mine.find(isCase('lidar'))!.m) === keyframeTimes[k]);

  // after the last keyframe
  epoch += 1;
  mark = c.got.length;
  c.send({ case: 'seek', value: { timeUs: BigInt(keyframeTimes.at(-1)! + 20_000), epoch } });
  await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'clock', 5000, mark);
  await sleep(200);
  mine = c.got.slice(mark).filter((g) => g.m.epoch === epoch);
  boxes = mine.filter(isCase('boxes')).map((g) => timeOf(g.m));
  check('after the last keyframe: the last two label sets arrive (there is no later one)', boxes.length === 2 && boxes[1] === keyframeTimes.at(-1) && boxes[0] === keyframeTimes.at(-2));

  // exactly the end, while playing
  epoch += 1;
  c.send({ case: 'seek', value: { timeUs: BigInt(START), epoch } });
  c.send({ case: 'play', value: {} });
  await sleep(300);
  epoch += 1;
  mark = c.got.length;
  c.send({ case: 'seek', value: { timeUs: BigInt(END), epoch } });
  const end = await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'end', 5000, mark).catch(() => undefined);
  await sleep(400);
  mine = c.got.slice(mark).filter((g) => g.m.epoch === epoch);
  check('seeking to the exact end while playing: the last sweep is shown, End follows, paused at the end', Boolean(end) && timeOf(mine.find(isCase('lidar'))!.m) === lidarTimes.at(-1) && value(mine.filter(isCase('clock')).at(-1)!).playing === false && timeOf(mine.filter(isCase('clock')).at(-1)!.m) === END);

  // a lower epoch than before is simply used
  mark = c.got.length;
  c.send({ case: 'seek', value: { timeUs: BigInt(START + 5_000_000), epoch: 1 } });
  const low = await c.waitFor((g) => g.m.payload.case === 'lidar', 5000, mark);
  check('an epoch lower than the previous one is used as given (the browser owns the numbers)', low.m.epoch === 1);
  epoch += 1;
  c.send({ case: 'seek', value: { timeUs: BigInt(START), epoch } });
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E6] 4× to the end (80 sweeps a second, 16.7 MB/s)');
{
  epoch += 1;
  c.send({ case: 'seek', value: { timeUs: BigInt(START), epoch } });
  c.send({ case: 'setSpeed', value: { speed: 4 } });
  const mark = c.got.length;
  const t0 = performance.now();
  c.send({ case: 'play', value: {} });
  const end = await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'end', 30_000, mark);
  await sleep(300);
  const mine = c.got.slice(mark).filter((g) => g.m.epoch === epoch);
  const sweeps = mine.filter((g) => g.m.payload.case === 'lidar' && g.at > t0);
  const gaps = sweeps.slice(1).map((g, i) => g.at - sweeps[i].at);
  const clock = value(mine.filter(isCase('clock')).at(-1)!);
  check('takes a quarter of the recording (±0.2 s)', Math.abs((end.at - t0) / 1000 - DURATION_S / 4) <= 0.2, `${((end.at - t0) / 1000).toFixed(3)} s vs ${(DURATION_S / 4).toFixed(3)} s`);
  check('sweeps 12.5 ms apart (median, ±3 ms), nothing dropped on this machine', Math.abs(median(gaps) - 12.5) <= 3 && Number(clock.droppedLidar) === 0, `median ${median(gaps).toFixed(1)} ms, 95% ${quantile(gaps, 0.95).toFixed(1)} ms, received ${sweeps.length}, dropped ${clock.droppedLidar}`);
  c.send({ case: 'setSpeed', value: { speed: 1 } });
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E7] ten connections playing at once (42 MB/s in total)');
{
  const clients = await Promise.all(Array.from({ length: 10 }, () => Client.open(HOST)));
  clients.forEach((x, i) => x.send({ case: 'open', value: { scene: SCENE, epoch: 100 + i } }));
  await Promise.all(clients.map((x) => x.waitFor(isCase('clock'), 5000, 0)));
  const t0 = performance.now();
  clients.forEach((x) => x.send({ case: 'play', value: {} }));
  const ends = await Promise.all(clients.map((x) => x.waitFor(isCase('end'), 40_000, 0)));
  await sleep(400);
  const rows = clients.map((x, i) => {
    const sweeps = x.got.filter((g) => g.m.payload.case === 'lidar' && g.at > t0);
    const gaps = sweeps.slice(1).map((g, k) => g.at - sweeps[k].at);
    const clock = value(x.got.filter(isCase('clock')).at(-1)!);
    return { seconds: (ends[i].at - t0) / 1000, count: x.got.filter(isCase('lidar')).length, median: median(gaps), p95: quantile(gaps, 0.95), dropped: Number(clock.droppedLidar) };
  });
  check('each of the ten gets the full recording in its real length (±0.25 s)', rows.every((r) => Math.abs(r.seconds - DURATION_S) <= 0.25), `${Math.min(...rows.map((r) => r.seconds)).toFixed(3)}–${Math.max(...rows.map((r) => r.seconds)).toFixed(3)} s`);
  check('each of the ten: sweeps 50 ms apart (median, ±5 ms)', rows.every((r) => Math.abs(r.median - 50) <= 5), `medians ${Math.min(...rows.map((r) => r.median)).toFixed(1)}–${Math.max(...rows.map((r) => r.median)).toFixed(1)} ms, worst 95% ${Math.max(...rows.map((r) => r.p95)).toFixed(1)} ms`);
  const dropped = rows.reduce((a, r) => a + r.dropped, 0);
  check('received + dropped = all sweeps, for each connection', rows.every((r) => r.count + r.dropped === lidarTimes.length), `dropped in total ${dropped} of ${10 * lidarTimes.length}`);
  const during = replayThreads(pid);
  check('the server runs one pacer and one sender per connection', during.pacer === threadsAtStart.pacer + 11 && during.sender === threadsAtStart.sender + 11, JSON.stringify(during));
  clients.forEach((x) => x.close());
  await sleep(500);
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E8] connections cut without saying goodbye, 30 times');
{
  for (let i = 0; i < 30; i += 1) {
    const raw = await RawClient.open(HOST);
    raw.send({ case: 'open', value: { scene: SCENE, epoch: 1 } });
    raw.send({ case: 'play', value: {} });
    await sleep(i % 3 === 0 ? 0 : 120); // some are cut before the first message arrives
    raw.close();
  }
  await sleep(1500);
  const after = replayThreads(pid);
  check('no pacer or sender thread is left behind', after.pacer === threadsAtStart.pacer + 1 && after.sender === threadsAtStart.sender + 1, `${JSON.stringify(after)} (one live connection: this script's)`);
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E9] things that are not our messages');
{
  let raw = await RawClient.open(HOST);
  raw.sendFrame(Buffer.from('hello, are you a chat server?'), 0x1);
  check('a text message closes that connection', await raw.waitEnded(3000), `close code ${raw.closeCode}`);
  raw.close();

  raw = await RawClient.open(HOST);
  raw.sendFrame(Buffer.alloc(200_000, 7));
  check('a 200 KB message closes that connection', await raw.waitEnded(3000), `close code ${raw.closeCode}`);
  raw.close();

  raw = await RawClient.open(HOST);
  raw.sendFrame(Buffer.from([0xff, 0xff, 0xff, 0x01, 0x02]));
  check('unreadable bytes close that connection', await raw.waitEnded(3000), `close code ${raw.closeCode}`);
  raw.close();

  raw = await RawClient.open(HOST);
  raw.sendFrame(Buffer.alloc(0));
  const reply = await raw.waitFor((m) => m.payload.case === 'error', 3000).catch(() => undefined);
  check('an empty message (no command) is answered with an error', Boolean(reply), (reply?.payload.value as any)?.message);
  raw.close();

  const mark = c.got.length;
  c.send({ case: 'pause', value: {} });
  check('the server and the other connection are unaffected', Boolean(await c.waitFor(isCase('clock'), 3000, mark).catch(() => undefined)));
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E10] scene names that are not scene names');
{
  const x = await Client.open(HOST);
  const names = ['', '../scene-0916', 'scene-0916/', 'scene-0916\\..\\scene-0916', '..', 'C:/data/sets/nuscenes_replay/scene-0916', 'SCENE-0916', 'x'.repeat(5000)];
  let allErrors = true;
  let longest = 0;
  for (const [i, name] of names.entries()) {
    const mark = x.got.length;
    x.send({ case: 'open', value: { scene: name, epoch: 10 + i } });
    const reply = await x.waitFor((g) => g.m.epoch === 10 + i, 3000, mark).catch(() => undefined);
    if (reply?.m.payload.case !== 'error') allErrors = false;
    longest = Math.max(longest, value(reply!)?.message?.length ?? 0);
  }
  check('each is answered with an error and the connection stays open', allErrors && !x.closed, `${names.length} names`);
  check('the error does not echo thousands of characters back', longest <= 200, `longest error message ${longest} characters`);
  const mark = x.got.length;
  for (const command of ['pause', 'seek', 'setSpeed'] as const) {
    x.send({ case: command, value: command === 'seek' ? { timeUs: 0n, epoch: 1 } : command === 'setSpeed' ? { speed: 1 } : {} } as any);
  }
  await sleep(300);
  check('pause / seek / speed before any scene is open: an error each, no crash', x.got.slice(mark).filter(isCase('error')).length === 3 && !x.closed);
  x.close();
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E11] the scene list over HTTP');
{
  const base = `http://${HOST}`;
  const allowed = await fetch(`${base}/api/scenes`, { headers: { Origin: 'http://localhost:3000' } });
  const foreign = await fetch(`${base}/api/scenes`, { headers: { Origin: 'https://example.com' } });
  check('a page on localhost may read it; a page elsewhere may not', allowed.status === 200 && allowed.headers.get('access-control-allow-origin') === 'http://localhost:3000' && foreign.headers.get('access-control-allow-origin') === null, `foreign origin → HTTP ${foreign.status}`);
  const post = await fetch(`${base}/api/scenes`, { method: 'POST' });
  const missing = await fetch(`${base}/api/nothing`);
  const plainGet = await fetch(`${base}/replay`);
  check('POST is refused, an unknown path is 404, a plain GET of the WebSocket path is not a 5xx', post.status === 405 && missing.status === 404 && plainGet.status < 500, `POST ${post.status}, /api/nothing ${missing.status}, GET /replay ${plainGet.status}`);
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E12] a connection that reads nothing for 25 seconds');
{
  const raw = await RawClient.open(HOST);
  raw.send({ case: 'open', value: { scene: SCENE, epoch: 1 } });
  await raw.waitFor((m) => m.payload.case === 'clock');
  raw.send({ case: 'play', value: {} });
  await sleep(500);
  raw.socket.pause();
  const t0 = performance.now();
  // Meanwhile the recording ends (19.9 s) and the server keeps wanting to send the clock.
  await sleep(25_000);
  const threads = replayThreads(pid);
  raw.socket.resume();
  const ended = await raw.waitEnded(5000);
  const lastClock = [...raw.messages].reverse().find((m) => m.payload.case === 'clock')?.payload.value as any;
  console.log(`      after 25 s without reading: connection ${ended ? 'was closed by the server' : 'is still open'}; replay threads ${JSON.stringify(threads)}; last clock it got: dropped lidar ${lastClock?.droppedLidar}`);
  check('the server either closed it or kept it within bounds — and did not leak threads', threads.pacer <= threadsAtStart.pacer + 2 && threads.sender <= threadsAtStart.sender + 2, `${((performance.now() - t0) / 1000).toFixed(0)} s`);
  raw.close();
  await sleep(800);
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E13] one connection, the recording played eight more times (4×)');
{
  const before = workingSetMB(pid);
  c.send({ case: 'setSpeed', value: { speed: 4 } });
  for (let i = 0; i < 8; i += 1) {
    epoch += 1;
    const mark = c.got.length;
    c.send({ case: 'seek', value: { timeUs: BigInt(START), epoch } });
    c.send({ case: 'play', value: {} });
    await c.waitFor((g) => g.m.epoch === epoch && g.m.payload.case === 'end', 30_000, mark);
    c.got.length = 0; // this script should not be the one that grows
  }
  const after = workingSetMB(pid);
  const threads = replayThreads(pid);
  check('server memory does not keep growing (working set within +60 MB)', after - before <= 60, `${before} MB → ${after} MB (at the start of this script: ${memoryAtStart} MB)`);
  check('threads are back to one pacer and one sender', threads.pacer === threadsAtStart.pacer + 1 && threads.sender === threadsAtStart.sender + 1, JSON.stringify(threads));
  c.close();
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E15] more connections than the server allows (16)');
{
  const open: Client[] = [];
  for (let i = 0; i < 16; i += 1) open.push(await Client.open(HOST));
  const seventeenth = await Client.open(HOST).then((x) => { x.close(); return 'accepted'; }).catch(() => 'refused');
  check('the 17th connection is refused; the 16 stay', seventeenth === 'refused' && open.every((x) => !x.closed), seventeenth);
  open[0].close();
  await sleep(500);
  const again = await Client.open(HOST).then((x) => { open.push(x); return 'accepted'; }).catch(() => 'refused');
  check('when one leaves there is room again', again === 'accepted', again);
  open.forEach((x) => x.close());
  await sleep(800);
  const threads = replayThreads(pid);
  check('and no threads are left after they all leave', threads.pacer === threadsAtStart.pacer && threads.sender === threadsAtStart.sender, JSON.stringify(threads));
}

// ---------------------------------------------------------------------------------------------
console.log('\n[E14] broken recordings (server 2)');
{
  let reachable = true;
  const list = await fetch(`http://${HOST_BROKEN}/api/scenes`).catch(() => { reachable = false; return undefined; });
  if (!reachable) {
    check(`server 2 is running on ${HOST_BROKEN} with the broken bundles`, false);
  } else {
    const body = list!.status === 200 ? await list!.json() : null;
    check('the scene list still works when some bundles are broken, and lists the usable ones', list!.status === 200 && Array.isArray(body) && body.some((s: any) => s.name === 'scene-mini'), `HTTP ${list!.status}${body ? `: ${body.map((s: any) => s.name).join(', ')}` : ''}`);
    check('the scene list does not offer the bundles that cannot be opened', Array.isArray(body) && !body.some((s: any) => ['scene-badjson', 'scene-oldformat', 'scene-unsorted', 'scene-nofields'].includes(s.name)));

    const x = await Client.open(HOST_BROKEN);
    let e = 0;
    for (const name of ['scene-badjson', 'scene-oldformat', 'scene-unsorted', 'scene-nofields']) {
      e += 1;
      const mark = x.got.length;
      if (x.closed) break;
      x.send({ case: 'open', value: { scene: name, epoch: e } });
      const reply = await x.waitFor((g) => g.m.epoch === e, 3000, mark).catch(() => undefined);
      check(`${name}: opening it is answered with an error, the connection stays`, reply?.m.payload.case === 'error' && !x.closed, x.closed ? `connection closed (code ${x.closed.code})` : value(reply!)?.message);
    }

    const y = x.closed ? await Client.open(HOST_BROKEN) : x;
    e += 1;
    let mark = y.got.length;
    y.send({ case: 'open', value: { scene: 'scene-mini', epoch: e } });
    await y.waitFor((g) => g.m.epoch === e && g.m.payload.case === 'sceneInfo', 3000, mark).catch(() => undefined);
    y.send({ case: 'play', value: {} });
    const endMini = await y.waitFor((g) => g.m.epoch === e && g.m.payload.case === 'end', 8000, mark).catch(() => undefined);
    check('after those, a good scene on the same server opens and plays to its end', Boolean(endMini), `${y.got.slice(mark).filter(isCase('lidar')).length} sweeps`);

    // data.bin shorter than the index says
    const z = await Client.open(HOST_BROKEN);
    z.send({ case: 'open', value: { scene: 'scene-truncated', epoch: 1 } });
    await z.waitFor(isCase('clock'), 3000, 0).catch(() => undefined);
    z.send({ case: 'play', value: {} });
    await sleep(2500);
    const errors = z.got.filter(isCase('error'));
    const sweeps = z.got.filter(isCase('lidar'));
    const lastClock = z.got.filter(isCase('clock')).at(-1);
    check('a data file that ends early: the sweeps that exist arrive, then ONE error — not one per missing sweep', sweeps.length === 3 && errors.length === 1, `${sweeps.length} sweeps, ${errors.length} errors${z.closed ? `, connection closed (code ${z.closed.code})` : ''}`);
    check('…and playback stops there (paused), the connection stays open', !z.closed && lastClock !== undefined && value(lastClock).playing === false, z.closed ? `closed (code ${z.closed.code})` : `playing: ${lastClock ? value(lastClock).playing : '?'}`);
    z.close();

    const w = await Client.open(HOST_BROKEN);
    w.send({ case: 'open', value: { scene: 'scene-empty', epoch: 1 } });
    const info = await w.waitFor(isCase('sceneInfo'), 3000, 0).catch(() => undefined);
    w.send({ case: 'play', value: {} });
    const endEmpty = await w.waitFor(isCase('end'), 5000, 0).catch(() => undefined);
    check('a recording with no messages: opens, and play ends at once (or is refused with an error) — no crash', (Boolean(info) && Boolean(endEmpty)) || w.got.some(isCase('error')), w.closed ? `closed (code ${w.closed.code})` : `${w.got.map((g) => g.m.payload.case).join(', ')}`.slice(0, 120));
    w.close();

    const v = await Client.open(HOST_BROKEN);
    v.send({ case: 'open', value: { scene: 'scene-badbox', epoch: 1 } });
    await v.waitFor(isCase('clock'), 3000, 0).catch(() => undefined);
    v.send({ case: 'play', value: {} });
    await sleep(2800);
    check('labels that point to a keyframe that does not exist: one error, playback stops, the connection stays', !v.closed && v.got.filter(isCase('error')).length === 1, v.closed ? `closed (code ${v.closed.code})` : `${v.got.filter(isCase('error')).length} errors, ${v.got.filter(isCase('lidar')).length} sweeps`);
    v.close();
    if (!y.closed) y.close();

    const still = await fetch(`http://${HOST_BROKEN}/api/scenes`).then((r) => r.status).catch(() => 0);
    check('server 2 is still up after all of that', still === 200, `HTTP ${still}`);
  }
}

process.exit(summary() ? 1 : 0);
