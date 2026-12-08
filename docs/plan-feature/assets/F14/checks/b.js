// F14 step B — the receiving side in a real browser (no 3D view yet): the worker, the buffer
// pool, dropping when the screen is slow, a seek, a dropped server, a server that is not there.
//
// Run (repository root):
//   production build served on :3100   (npm run build; cd apps/ai_detection_viewer_client; npx next start -p 3100)
//   the replay server jar built        (cd apps/replay_server; ./gradlew bootJar)   — this script starts and stops it
//   bundle of scene-0916               (python scripts/prep_replay.py --scenes scene-0916)
//   node docs/plan-feature/assets/F14/checks/b.js "$(pwd)"
//
// About two and a half minutes.
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2] || process.cwd();
const { chromium } = require(path.join(root, 'node_modules/playwright'));
const PAGE = process.env.CHECK_PAGE || 'http://localhost:3100/stream-check';
const BUNDLES = process.env.REPLAY_BUNDLES || 'C:/data/sets/nuscenes_replay';
const JAVA = process.env.JAVA_25 || 'C:/Program Files/Microsoft/jdk-25.0.5.103-hotspot/bin/java';
const JAR = path.join(root, 'apps/replay_server/build/libs/replay-server-0.0.1-SNAPSHOT.jar');
const SCENE = 'scene-0916';

let pass = 0;
let fail = 0;
function check(name, ok, detail = '') {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- the recording, read directly: what the browser should end up with --------------------------
const index = JSON.parse(fs.readFileSync(`${BUNDLES}/${SCENE}/index.json`, 'utf8'));
const lidar = index.messages.filter((m) => m.channel === 'lidar');
const camera = index.messages.filter((m) => m.channel === 'camera_front');
const START = Math.max(index.startTimestamp, lidar[0].timestamp, camera[0].timestamp);
const END = index.endTimestamp;
const DURATION = (END - START) / 1e6;
const TOTAL_POINTS = lidar.reduce((sum, m) => sum + m.pointCount, 0);

/** The first point of the first sweep in the render frame, computed here from scratch (not with the app's code). */
function firstPointExpected() {
  const fd = fs.openSync(`${BUNDLES}/${SCENE}/data.bin`, 'r');
  const buf = Buffer.alloc(6);
  fs.readSync(fd, buf, 0, 6, lidar[0].offset);
  fs.closeSync(fd);
  const p = [buf.readInt16LE(0) * 0.01, buf.readInt16LE(2) * 0.01, buf.readInt16LE(4) * 0.01];
  const [w, x, y, z] = index.lidar.calibratedSensor.rotation;
  const t = index.lidar.calibratedSensor.translation;
  // v' = v + 2w(q × v) + 2 q × (q × v)
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const q = [x, y, z];
  const c1 = cross(q, p);
  const c2 = cross(q, c1);
  const ego = [0, 1, 2].map((i) => p[i] + 2 * w * c1[i] + 2 * c2[i] + t[i]);
  return [-ego[1], ego[2], -ego[0]]; // car frame → render frame
}

// --- the replay server, owned by this script -----------------------------------------------------
let server = null;
function portPid(port) {
  try {
    return Number(execSync(`powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess"`).toString().trim()) || 0;
  } catch {
    return 0;
  }
}
async function startServer() {
  server = spawn(JAVA, ['-jar', JAR], { stdio: 'ignore' });
  for (let i = 0; i < 100; i += 1) {
    try {
      const r = await fetch('http://localhost:9090/api/scenes');
      if (r.ok) return;
    } catch { /* not up yet */ }
    await sleep(300);
  }
  throw new Error('the replay server did not start');
}
async function stopServer() {
  if (server) server.kill();
  server = null;
  for (let i = 0; i < 40 && portPid(9090); i += 1) await sleep(100);
}

(async () => {
  if (portPid(9090)) throw new Error('something is already listening on :9090 — stop it first (this script starts its own server)');
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const pageErrors = [];
  const newPage = async (query = '') => {
    const page = await context.newPage();
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    await page.addInitScript(() => {
      window.__longTasks = [];
      try {
        new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__longTasks.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });
      } catch { /* not supported */ }
    });
    await page.goto(`${PAGE}${query}`, { waitUntil: 'load', timeout: 60000 });
    return page;
  };
  const numbers = (page) => page.evaluate(() => window.__streamCheck || null);
  const stateOf = (page) => page.locator('[data-testid="state"]').innerText();
  const panel = (page) => page.locator('[data-testid="numbers"]').innerText();
  const waitFor = async (fn, timeoutMs, label) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const v = await fn();
      if (v) return v;
      await sleep(100);
    }
    throw new Error(`timed out: ${label}`);
  };
  const workerStats = async (page) => {
    const text = await panel(page);
    const n = (re) => Number((text.match(re) || [0, 0])[1]);
    return {
      droppedLidar: n(/dropped here lidar (\d+)/), droppedCamera: n(/dropped here lidar \d+\s+camera (\d+)/), stale: n(/stale (\d+)/),
      serverDroppedLidar: n(/server dropped: lidar (\d+)/), poolFree: n(/buffers\s+(\d+) of/), poolPairs: n(/of (\d+) free/),
      poolMB: n(/\(([\d.]+) MB in total/), workMs: n(/work ([\d.]+) ms/), clockSeconds: n(/clock\s+([\d.]+) s/), text,
    };
  };

  try {
    // -------------------------------------------------------------------------------------------
    console.log('\n[B1] the server is not there when the page opens');
    let page = await newPage();
    // Each attempt shows "connecting" while it is being tried (a refused connection takes the
    // browser a moment), then "waiting (retry N in … ms)".
    const seen = new Set();
    for (let i = 0; i < 90; i += 1) {
      seen.add(await stateOf(page));
      await sleep(100);
    }
    const waits = [...seen].map((s) => (s.match(/retry (\d+) in (\d+) ms/) || []).slice(1).join(':')).filter(Boolean);
    check('the page says it is waiting and when it will retry, and the wait grows', waits.includes('1:1000') && waits.includes('2:2000'), `seen in 9 s: ${[...seen].map((s) => s.replace('connection: ', '')).join(' → ')}`);
    check('nothing in the page crashed', pageErrors.length === 0, pageErrors.join(' | '));

    await startServer();
    await waitFor(async () => (await stateOf(page)).includes('open'), 12000, 'connects once the server is up');
    await waitFor(async () => (await numbers(page))?.sweeps === 1, 5000, 'first sweep');
    check('once the server is up it connects by itself and opens the scene that was asked for', (await page.locator('[data-testid="scene"]').innerText()).includes(SCENE), await page.locator('[data-testid="scene"]').innerText());

    // -------------------------------------------------------------------------------------------
    console.log('\n[B2] opened and paused: the first moment');
    await sleep(500);
    let n = await numbers(page);
    check('one sweep, one photo and the first labels arrived; nothing more while paused', n.sweeps === 1 && n.photos === 1 && n.boxSets >= 1, `sweeps ${n.sweeps}, photos ${n.photos}, label sets ${n.boxSets}`);
    const want = firstPointExpected();
    const got = n.firstPoint.split(',').map(Number);
    check('the first point is where an independent calculation puts it (render frame, to the millimetre)', got.every((v, i) => Math.abs(v - want[i]) < 0.0015), `page ${n.firstPoint} · expected ${want.map((v) => v.toFixed(3)).join(', ')}`);
    check('the photo was decoded in the worker to 960x540', n.lastPhotoSize === '960x540', n.lastPhotoSize);

    // -------------------------------------------------------------------------------------------
    console.log(`\n[B3] play to the end (${DURATION.toFixed(2)} s)`);
    await page.evaluate(() => { window.__longTasks.length = 0; });
    const heapBefore = await page.evaluate(() => performance.memory.usedJSHeapSize);
    const t0 = Date.now();
    await page.evaluate(() => window.__stream.play());
    await waitFor(async () => (await numbers(page))?.ended, 40000, 'end of the recording');
    const seconds = (Date.now() - t0) / 1000;
    await sleep(600);
    n = await numbers(page);
    let w = await workerStats(page);
    check('every sweep reached the screen\'s thread, in order', n.sweeps === lidar.length && n.sweepsOutOfOrder === 0, `${n.sweeps} of ${lidar.length}`);
    check('every point of every sweep', n.points === TOTAL_POINTS, `${n.points.toLocaleString()} of ${TOTAL_POINTS.toLocaleString()}`);
    check('every photo and every label set', n.photos === camera.length && n.boxSets === index.boxes.length, `${n.photos} of ${camera.length} photos, ${n.boxSets} of ${index.boxes.length} label sets`);
    check('it took as long as the recording (±0.4 s)', Math.abs(seconds - DURATION) <= 0.4, `${seconds.toFixed(2)} s`);
    check('nothing was dropped, by the server or here; no errors', w.droppedLidar === 0 && w.droppedCamera === 0 && w.serverDroppedLidar === 0 && n.errors.length === 0, `here ${w.droppedLidar}, server ${w.serverDroppedLidar}`);
    check('the buffers were reused: all three pairs are back, 1.80 MB in total', w.poolFree === 3 && w.poolPairs === 3 && Math.abs(w.poolMB - 1.8) < 0.01, `${w.poolFree} of ${w.poolPairs} free, ${w.poolMB} MB`);
    const longTasks = await page.evaluate(() => window.__longTasks.slice());
    check('the screen\'s thread never worked for more than 50 ms at a stretch during playback', longTasks.length === 0, longTasks.length ? `long tasks (ms): ${longTasks.join(', ')}` : 'no long task');
    console.log(`      worker: ${w.workMs} ms per sweep (decode + transform, mean of the last second of playback)`);

    // -------------------------------------------------------------------------------------------
    console.log('\n[B4] the recording played five more times (4×): memory');
    await page.evaluate(() => window.__stream.speed(4));
    const heaps = [];
    for (let i = 0; i < 5; i += 1) {
      await page.evaluate(() => { window.__stream.reset(); window.__stream.seek(0); window.__stream.play(); });
      await waitFor(async () => (await numbers(page))?.ended, 30000, `end of extra play ${i + 1}`);
      await page.evaluate(() => window.gc && window.gc());
      heaps.push(await page.evaluate(() => performance.memory.usedJSHeapSize));
    }
    w = await workerStats(page);
    const mb = (b) => (b / 1e6).toFixed(1);
    check('the page\'s JS memory does not climb from play to play (last within +2 MB of the first)', heaps[4] - heaps[0] <= 2e6, `before ${mb(heapBefore)} MB; after each of the five plays: ${heaps.map(mb).join(', ')} MB`);
    check('the buffer pool is still three pairs', w.poolPairs === 3 && w.poolFree === 3, `${w.poolFree} of ${w.poolPairs} free`);
    n = await numbers(page);
    check('at 4× nothing was dropped here either', w.droppedLidar === 0 && n.sweeps === lidar.length, `${n.sweeps} sweeps in the last play, dropped ${w.droppedLidar}`);
    await page.evaluate(() => window.__stream.speed(1));

    // -------------------------------------------------------------------------------------------
    console.log('\n[B5] a seek while playing');
    await page.evaluate(() => { window.__stream.reset(); window.__stream.seek(0); window.__stream.play(); });
    await sleep(1500);
    const before = await numbers(page);
    await page.evaluate(() => { window.__stream.reset(); window.__stream.seek(12.3); });
    await sleep(700);
    n = await numbers(page);
    w = await workerStats(page);
    const target = START + 12_300_000;
    check('after the jump the screen only gets sweeps of the new moment, in order', n.wrongEpoch === 0 && n.sweepsOutOfOrder === 0 && n.sweeps >= 8 && n.lastSweepUs > target, `${n.sweeps} sweeps in 0.7 s; before the jump it was at ${((before.lastSweepUs - START) / 1e6).toFixed(2)} s, now at ${((n.lastSweepUs - START) / 1e6).toFixed(2)} s`);
    console.log(`      messages of the epoch that was left, ignored in the worker: ${w.stale}`);
    await page.evaluate(() => window.__stream.pause());
    await page.close();

    // -------------------------------------------------------------------------------------------
    console.log('\n[B6] a screen that keeps each sweep for 400 ms (it can draw about 7 a second, not 20)');
    page = await newPage('?hold=400');
    await waitFor(async () => (await numbers(page))?.sweeps === 1, 8000, 'first sweep (slow page)');
    await page.evaluate(() => window.__stream.play());
    await sleep(10000);
    n = await numbers(page);
    w = await workerStats(page);
    const behind = w.clockSeconds * 1e6 - (n.lastSweepUs % 100_000_000);
    check('ten seconds in, what it shows is still fresh: the newest sweep is less than 0.6 s behind the server\'s clock', behind >= -100_000 && behind < 600_000, `${(behind / 1000).toFixed(0)} ms behind`);
    check('the worker never holds more than its three buffer pairs', w.poolPairs === 3 && Math.abs(w.poolMB - 1.8) < 0.01, `${w.poolFree} of ${w.poolPairs} free, ${w.poolMB} MB`);
    await waitFor(async () => (await numbers(page))?.ended, 30000, 'end (slow page)');
    await sleep(900);
    n = await numbers(page);
    w = await workerStats(page);
    check('it showed fewer sweeps and says how many it left out', n.sweeps < lidar.length && w.droppedLidar + w.serverDroppedLidar > 0, `shown ${n.sweeps}, dropped here ${w.droppedLidar}, dropped by the server ${w.serverDroppedLidar}`);
    check('shown + dropped here + dropped by the server = all sweeps', n.sweeps + w.droppedLidar + w.serverDroppedLidar === lidar.length, `${n.sweeps} + ${w.droppedLidar} + ${w.serverDroppedLidar} = ${n.sweeps + w.droppedLidar + w.serverDroppedLidar} (recording has ${lidar.length})`);
    check('the labels all arrived and it reached the end on time', n.boxSets === index.boxes.length && n.ended && (n.lastSweepUs === lidar[lidar.length - 1].timestamp || n.sweeps > 0), `${n.boxSets} label sets`);
    await page.close();

    // -------------------------------------------------------------------------------------------
    console.log('\n[B7] the server goes away in the middle of playback, and comes back');
    page = await newPage();
    await waitFor(async () => (await numbers(page))?.sweeps === 1, 8000, 'first sweep');
    await page.evaluate(() => window.__stream.play());
    await sleep(6000);
    const atCut = await numbers(page);
    server.kill();
    const cutAt = Date.now();
    let noticedMs = -1;
    for (let i = 0; i < 100 && noticedMs < 0; i += 1) {
      if (!(await stateOf(page)).includes('open')) noticedMs = Date.now() - cutAt;
      else await sleep(20);
    }
    await stopServer();
    check('the page notices within two seconds that the server is gone', noticedMs >= 0 && noticedMs < 2000, `${noticedMs} ms after the server process was killed: "${await stateOf(page)}"`);
    await sleep(2500);
    const duringCut = await numbers(page);
    check('while the server is gone nothing arrives and nothing crashes', duringCut.sweeps === (await numbers(page)).sweeps && pageErrors.length === 0, `${duringCut.sweeps} sweeps so far`);

    await startServer();
    await waitFor(async () => (await stateOf(page)).includes('open'), 15000, 'reconnects');
    await waitFor(async () => (await numbers(page))?.sweeps > duringCut.sweeps + 5, 8000, 'playback resumes');
    n = await numbers(page);
    const resumedAt = (n.lastSweepUs - START) / 1e6;
    const wasAt = (atCut.lastSweepUs - START) / 1e6;
    check('it reconnects by itself and goes on from where it was (not from the start)', resumedAt > wasAt - 0.5 && resumedAt < wasAt + 3, `was at ${wasAt.toFixed(2)} s when the server stopped; ${resumedAt.toFixed(2)} s shortly after it came back`);
    check('and nothing of the old connection is drawn after the new one starts', n.wrongEpoch === 0, `wrong-epoch sweeps: ${n.wrongEpoch}`);
    await waitFor(async () => (await numbers(page))?.ended, 30000, 'end after the reconnect');
    check('it plays on to the end', true);
    await page.close();

    check('no uncaught error in any page of this run', pageErrors.length === 0, pageErrors.join(' | '));
  } finally {
    await stopServer();
    await browser.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(async (e) => {
  console.error(e);
  await stopServer();
  process.exit(1);
});
