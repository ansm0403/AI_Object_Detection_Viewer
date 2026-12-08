// F14 step B — edge conditions the step check (b.js) never tried, in a real browser.
//
// Run (repository root; same needs as b.js — this script starts and stops the replay server itself;
// bundles of scene-0916 and scene-1077):
//   node docs/plan-feature/assets/F14/checks/b_edge.js "$(pwd)"
//
// About two minutes.
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = process.argv[2] || process.cwd();
const { chromium } = require(path.join(root, 'node_modules/playwright'));
const PAGE = process.env.CHECK_PAGE || 'http://localhost:3100/stream-check';
const BUNDLES = process.env.REPLAY_BUNDLES || 'C:/data/sets/nuscenes_replay';
const JAVA_HOME = process.env.JAVA_HOME_25 || 'C:/Program Files/Microsoft/jdk-25.0.5.103-hotspot';
const JAR = path.join(root, 'apps/replay_server/build/libs/replay-server-0.0.1-SNAPSHOT.jar');

let pass = 0;
let fail = 0;
function check(name, ok, detail = '') {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const load = (scene) => {
  const index = JSON.parse(fs.readFileSync(`${BUNDLES}/${scene}/index.json`, 'utf8'));
  const lidar = index.messages.filter((m) => m.channel === 'lidar');
  const camera = index.messages.filter((m) => m.channel === 'camera_front');
  return { lidar, camera, boxes: index.boxes, start: Math.max(index.startTimestamp, lidar[0].timestamp, camera[0].timestamp), end: index.endTimestamp };
};
const A = load('scene-0916');
const B = load('scene-1077');

let server = null;
function portPid(port) {
  try {
    return Number(execSync(`powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess"`).toString().trim()) || 0;
  } catch {
    return 0;
  }
}
async function startServer() {
  server = spawn(`${JAVA_HOME}/bin/java`, ['-jar', JAR], { stdio: 'ignore' });
  for (let i = 0; i < 100; i += 1) {
    try {
      if ((await fetch('http://localhost:9090/api/scenes')).ok) return;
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
/** How many playback threads the server has right now (one pacer per open connection). */
function serverConnections() {
  const file = path.join(os.tmpdir(), 'replay-threads-b-edge.json');
  execSync(`"${JAVA_HOME}/bin/jcmd" ${portPid(9090)} Thread.dump_to_file -overwrite -format=json "${file}"`, { stdio: 'pipe' });
  return (fs.readFileSync(file, 'utf8').match(/replay-pacer/g) || []).length;
}

(async () => {
  if (portPid(9090)) throw new Error('something is already listening on :9090 — stop it first');
  await startServer();
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const pageErrors = [];
  const open = async (query = '') => {
    const page = await context.newPage();
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    await page.goto(`${PAGE}${query}`, { waitUntil: 'load', timeout: 60000 });
    return page;
  };
  const numbers = (page) => page.evaluate(() => window.__streamCheck || null);
  const stateOf = (page) => page.locator('[data-testid="state"]').innerText();
  const panel = async (page) => {
    const text = await page.locator('[data-testid="numbers"]').innerText();
    const n = (re) => Number((text.match(re) || [0, 0])[1]);
    return { droppedLidar: n(/dropped here lidar (\d+)/), stale: n(/stale (\d+)/), serverDropped: n(/server dropped: lidar (\d+)/), poolFree: n(/buffers\s+(\d+) of/), playing: /\bplaying\b/.test(text), clock: n(/clock\s+([\d.]+) s/), text };
  };
  const until = async (fn, timeoutMs, label) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const v = await fn();
      if (v) return v;
      await sleep(100);
    }
    throw new Error(`timed out: ${label}`);
  };
  const firstSweep = (page) => until(async () => (await numbers(page))?.sweeps >= 1, 10000, 'first sweep');

  try {
    // -------------------------------------------------------------------------------------------
    console.log('\n[BE1] a scene name the server does not have');
    let page = await open('?scene=scene-9999');
    await until(async () => (await numbers(page))?.errors.length > 0, 8000, 'error for the unknown scene');
    let n = await numbers(page);
    check('the server\'s error is shown, the connection stays open, nothing crashes', n.errors[0].includes('scene-9999') && (await stateOf(page)).includes('open') && pageErrors.length === 0, n.errors[0]);
    await page.evaluate(() => window.__stream.open('scene-0916'));
    await firstSweep(page);
    check('the same page can then open a real scene', (await page.locator('[data-testid="scene"]').innerText()).includes('scene-0916'));

    // -------------------------------------------------------------------------------------------
    console.log('\n[BE2] 30 seeks in a row, then play / pause 60 times');
    await page.evaluate(() => window.__stream.play());
    await sleep(500);
    await page.evaluate(() => {
      window.__stream.reset();
      for (let i = 0; i < 30; i += 1) window.__stream.seek(((i * 7919) % 190) / 10);
    });
    await sleep(1500);
    n = await numbers(page);
    const lastTarget = ((29 * 7919) % 190) / 10;
    const at = (n.lastSweepUs - A.start) / 1e6;
    check('the last seek wins and only its sweeps reach the screen', n.wrongEpoch === 0 && n.sweepsOutOfOrder === 0 && at > lastTarget && at < lastTarget + 2.5, `target ${lastTarget.toFixed(1)} s, now at ${at.toFixed(2)} s, ${n.sweeps} sweeps, wrong epoch ${n.wrongEpoch}`);
    await page.evaluate(async () => {
      for (let i = 0; i < 60; i += 1) {
        if (i % 2 === 0) window.__stream.pause();
        else window.__stream.play();
        await new Promise((r) => setTimeout(r, 10));
      }
      window.__stream.pause();
    });
    await sleep(800);
    let p = await panel(page);
    const settled = await numbers(page);
    await sleep(700);
    check('after all that it is paused, the buffers are all back, and nothing more arrives', !p.playing && p.poolFree === 3 && (await numbers(page)).sweeps === settled.sweeps, `${p.poolFree} of 3 buffers free, paused: ${!p.playing}`);
    check('no sweep was repeated or went backwards through the pauses', (await numbers(page)).sweepsOutOfOrder === 0);

    // -------------------------------------------------------------------------------------------
    console.log('\n[BE3] the server restarts while paused');
    const pausedAt = (await panel(page)).clock;
    await stopServer();
    await until(async () => !(await stateOf(page)).includes('open'), 5000, 'notices');
    await startServer();
    await until(async () => (await stateOf(page)).includes('open'), 15000, 'reconnects');
    await sleep(1200);
    p = await panel(page);
    check('it comes back paused, at the moment it was paused at', !p.playing && Math.abs(p.clock - pausedAt) < 0.06, `paused at ${pausedAt.toFixed(3)} s before, ${p.clock.toFixed(3)} s after`);
    const afterReconnect = (await numbers(page)).sweeps;
    await sleep(700);
    check('and stays paused (no data flows)', (await numbers(page)).sweeps === afterReconnect);
    await page.close();

    // -------------------------------------------------------------------------------------------
    console.log('\n[BE4] another scene, to its end');
    page = await open('?scene=scene-1077');
    await firstSweep(page);
    await page.evaluate(() => { window.__stream.speed(4); window.__stream.play(); });
    await until(async () => (await numbers(page))?.ended, 30000, 'end of scene-1077');
    await sleep(500);
    n = await numbers(page);
    check('scene-1077: every sweep, photo and label set', n.sweeps === B.lidar.length && n.photos === B.camera.length && n.boxSets === B.boxes.length && n.errors.length === 0, `${n.sweeps}/${B.lidar.length} sweeps, ${n.photos}/${B.camera.length} photos, ${n.boxSets}/${B.boxes.length} label sets`);
    await page.close();

    // -------------------------------------------------------------------------------------------
    console.log('\n[BE5] a screen that keeps each sweep for 2 seconds');
    page = await open('?hold=2000');
    await firstSweep(page);
    await page.evaluate(() => window.__stream.play());
    await sleep(8000);
    n = await numbers(page);
    p = await panel(page);
    const behind = p.clock * 1e6 - (n.lastSweepUs % 100_000_000);
    check('it does not lock up: sweeps keep coming (about 1.5 a second), each no older than the hold', n.sweeps >= 8 && n.sweeps <= 20 && behind < 2_400_000, `${n.sweeps} sweeps in 8 s, newest ${(behind / 1000).toFixed(0)} ms behind the clock`);
    await until(async () => (await numbers(page))?.ended, 30000, 'end (very slow page)');
    await sleep(2500);
    n = await numbers(page);
    p = await panel(page);
    check('shown + dropped = all, and the labels all arrived', n.sweeps + p.droppedLidar + p.serverDropped === A.lidar.length && n.boxSets === A.boxes.length, `${n.sweeps} + ${p.droppedLidar} + ${p.serverDropped} = ${n.sweeps + p.droppedLidar + p.serverDropped}`);
    await page.close();

    // -------------------------------------------------------------------------------------------
    console.log('\n[BE6] two tabs at once, then reloads, then everything closed');
    const one = await open();
    const two = await open();
    await firstSweep(one);
    await firstSweep(two);
    await one.evaluate(() => window.__stream.play());
    await two.evaluate(() => { window.__stream.seek(10); window.__stream.play(); });
    await sleep(3000);
    const n1 = await numbers(one);
    const n2 = await numbers(two);
    const p1 = await panel(one);
    const p2 = await panel(two);
    check('each tab has its own playback', Math.abs((n1.lastSweepUs - A.start) / 1e6 - 3) < 0.6 && Math.abs((n2.lastSweepUs - A.start) / 1e6 - 13) < 0.6 && p1.droppedLidar === 0 && p2.droppedLidar === 0, `tab 1 at ${((n1.lastSweepUs - A.start) / 1e6).toFixed(2)} s, tab 2 at ${((n2.lastSweepUs - A.start) / 1e6).toFixed(2)} s`);
    check('the server has two connections', serverConnections() === 2, `${serverConnections()}`);

    for (let i = 0; i < 5; i += 1) {
      await one.reload({ waitUntil: 'load' });
      await sleep(300);
    }
    await firstSweep(one);
    await sleep(500);
    check('after five reloads in the middle of playback the server still has two connections, not seven', serverConnections() === 2, `${serverConnections()}`);
    await one.goto('about:blank');
    await two.close();
    await sleep(1200);
    check('when the pages are gone the server has none left', serverConnections() === 0, `${serverConnections()}`);
    await one.close();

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
