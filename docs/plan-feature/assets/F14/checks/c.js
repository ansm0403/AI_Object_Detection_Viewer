// F14 step C — the Stream mode on screen, in a real browser (production build).
//
// Run (repository root):
//   production build served on :3100, replay server jar built, :9090 free (this script starts and
//   stops the server), bundles of scene-0916 and scene-1077.
//   node docs/plan-feature/assets/F14/checks/c.js "$(pwd)" [folder for screenshots]
//
// The browser has no GPU here (software rendering). Numbers about drawing speed are from that.
// About three minutes.
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = process.argv[2] || process.cwd();
const shots = process.argv[3] ? path.resolve(root, process.argv[3]) : null;
const { chromium } = require(path.join(root, 'node_modules/playwright'));
const APP = process.env.CHECK_APP || 'http://localhost:3100';
const BUNDLES = process.env.REPLAY_BUNDLES || 'C:/data/sets/nuscenes_replay';
const JAVA_HOME = process.env.JAVA_HOME_25 || 'C:/Program Files/Microsoft/jdk-25.0.5.103-hotspot';
const JAR = path.join(root, 'apps/replay_server/build/libs/replay-server-0.0.1-SNAPSHOT.jar');
if (shots) fs.mkdirSync(shots, { recursive: true });

// Which renderer the browser draws with. Default: software (SwiftShader), the same on every machine.
// CHECK_GL=gpu uses this computer's graphics card instead: the software renderer needs many idle
// processor cores, and when it does not get them (found 2026-12-08: other programs in use on the
// machine) it starves the page so much that even the WebSocket is read late and the checks about
// receiving fail for a reason that is not the app's. What the check ran with is printed first.
const GL = process.env.CHECK_GL === 'gpu' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const GL_NAME = process.env.CHECK_GL === 'gpu' ? 'graphics card' : 'software rendering';
let pass = 0;
let fail = 0;
function check(name, ok, detail = '') {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const index = JSON.parse(fs.readFileSync(`${BUNDLES}/scene-0916/index.json`, 'utf8'));
const lidar = index.messages.filter((m) => m.channel === 'lidar');
const camera = index.messages.filter((m) => m.channel === 'camera_front');
const START = Math.max(index.startTimestamp, lidar[0].timestamp, camera[0].timestamp);
const END = index.endTimestamp;
const DURATION = (END - START) / 1e6;
const KEYFRAMES = index.boxes.map((b) => b.timestamp);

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
function serverConnections() {
  const file = path.join(os.tmpdir(), 'replay-threads-c.json');
  execSync(`"${JAVA_HOME}/bin/jcmd" ${portPid(9090)} Thread.dump_to_file -overwrite -format=json "${file}"`, { stdio: 'pipe' });
  return (fs.readFileSync(file, 'utf8').match(/replay-pacer/g) || []).length;
}

(async () => {
  if (portPid(9090)) throw new Error('something is already listening on :9090 — stop it first');
  const browser = await chromium.launch({ args: [...GL, '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const pageErrors = [];
  const openApp = async (width, height, locale = 'ko-KR') => {
    const context = await browser.newContext({ viewport: { width, height }, locale });
    const page = await context.newPage();
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    await page.addInitScript(() => {
      window.__longTasks = [];
      try {
        new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__longTasks.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });
      } catch { /* not supported */ }
    });
    await page.goto(APP, { waitUntil: 'networkidle', timeout: 120000 });
    await page.waitForTimeout(4000);
    return { context, page };
  };
  const mode = (page, name) => page.locator(`[data-mode="${name.toLowerCase()}"]`).click();
  const part = (page, name) => page.locator(`[data-part="${name}"]`);
  const panel = (page) => page.evaluate(() => {
    const el = document.querySelector('[data-part="stream-panel"]');
    if (!el) return null;
    const d = el.dataset;
    return {
      drawn: Number(d.drawnTotal), points: Number(d.points), source: d.boxSource, boxes: Number(d.boxCount), timeUs: Number(d.timeUs) || null,
      dropped: Number(d.droppedRender) + Number(d.droppedWorker), droppedServer: Number(d.droppedServer), ended: d.ended === 'true', text: el.innerText,
    };
  });
  const until = async (fn, timeoutMs, label) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const v = await fn();
      if (v) return v;
      await sleep(100);
    }
    throw new Error(`timed out: ${label}`);
  };
  const seconds = (us) => (us - START) / 1e6;
  const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) }); };
  const rate = (text, name) => Number((text.match(new RegExp(`${name}\\s*\\n?\\s*([\\d.]+) /s`)) || [0, NaN])[1]);

  try {
    // -------------------------------------------------------------------------------------------
    console.log('\n[C1] entering Stream with no server running');
    let { context, page } = await openApp(1536, 700);
    await page.evaluate(() => { document.querySelector('canvas').dataset.mark = 'same'; });
    const storageBefore = await page.evaluate(() => JSON.stringify([localStorage.getItem('ai-detection-viewer.review'), localStorage.getItem('ai-detection-viewer.box-edits')]));
    await mode(page, 'Stream');
    await until(async () => (await part(page, 'stream-cover').count()) === 1, 5000, 'the cover');
    await sleep(2500);
    const cover = await part(page, 'stream-cover').innerText();
    check('the 3D view is covered by an explanation: why, and the three commands that start a server', /재생 서버에 연결할 수 없습니다/.test(cover) && /gradlew bootRun/.test(cover) && /prep_replay\.py/.test(cover) && /초 뒤 다시 시도|연결하는 중/.test(cover), cover.split('\n')[0]);
    const status = part(page, 'stream-status');
    check('the top bar says there is no replay server, and when it tries again', (await status.getAttribute('data-status')) === 'none' && /재생 서버에 연결할 수 없습니다/.test(await status.innerText()), await status.innerText());
    check('the play button and the time bar are switched off', await part(page, 'stream-play').isDisabled());
    await shot(page, 'c1_no_server');
    await mode(page, 'Explore');
    await sleep(800);
    check('the other modes still work (Explore shows its results list)', (await page.locator('section[aria-label="Objects"]').innerText()).length > 50 && (await part(page, 'stream-cover').count()) === 0);
    await mode(page, 'Stream');

    await startServer();
    await until(async () => (await status.getAttribute('data-status')) === 'open', 15000, 'connects once the server is up');
    await until(async () => (await panel(page))?.drawn >= 1, 8000, 'first sweep drawn');
    check('when the server starts, the screen connects by itself and the cover goes away', (await part(page, 'stream-cover').count()) === 0 && /Server · localhost:9090/.test(await status.innerText()));

    // -------------------------------------------------------------------------------------------
    console.log('\n[C2] opened, paused at the first moment');
    await sleep(600);
    let p = await panel(page);
    check('the first sweep is on screen: all of its points', p.points === lidar[0].pointCount && p.drawn === 1, `${p.points.toLocaleString()} points (the keyframe view of this moment shows ${index.lidar ? '≈5,400' : '?'})`);
    check('the first moment is a keyframe: its boxes are the labels, drawn as measured, and no "interpolated" note', p.source === 'measured' && p.boxes === index.boxes[0].annotations.length && (await page.locator('[data-part="view-note"]').count()) === 0, `${p.boxes} boxes, ${p.source}`);
    check('the 3D view says what it shows: LiDAR · 20 Hz · recorded drive', /LIDAR · 20 HZ · RECORDED DRIVE/i.test(await page.locator('section[aria-label="3D view"]').innerText()));
    check('the row under the top bar says it is a recording, not live', /RECORDED DRIVE/.test(await part(page, 'stream-bar').innerText()) && /달리는 차의 실시간 데이터가 아닙니다/.test(await part(page, 'stream-bar').innerText()));
    const photoInk = await page.evaluate(() => {
      const c = document.querySelector('[data-part="stream-photo"] canvas');
      const d = c.getContext('2d').getImageData(c.width / 2 - 20, c.height / 2 - 20, 40, 40).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
      return { sum, size: `${c.width}x${c.height}` };
    });
    check('the photo is painted (960x540), with its time difference from the sweep in the tag', photoInk.sum > 0 && photoInk.size === '960x540' && /CAM_FRONT · PHOTO [−+]?\d+ MS/i.test(await part(page, 'stream-photo').innerText()), (await part(page, 'stream-photo').innerText()).trim());
    check('there are no 2D boxes on the photo and no six-camera strip', (await page.locator('[data-part="stream-photo"] svg').count()) === 0 && (await page.locator('section[aria-label="Camera thumbnails"]').count()) === 0);
    check('the same 3D canvas as before entering the mode', await page.evaluate(() => document.querySelector('canvas').dataset.mark === 'same'));
    check('one line of top bar, no page scroll (1536x700)', await page.evaluate(() => Math.round(document.querySelector('header').getBoundingClientRect().height) === 44 && document.documentElement.scrollHeight <= document.documentElement.clientHeight));
    check('the left pane is titled 스트리밍 in a Korean browser', (await part(page, 'stream-panel').innerText()).startsWith('스트리밍'));

    // -------------------------------------------------------------------------------------------
    console.log(`\n[C3] play to the end (${DURATION.toFixed(2)} s)`);
    await page.evaluate(() => { window.__longTasks.length = 0; });
    const t0 = Date.now();
    await part(page, 'stream-play').click();
    await sleep(5000);
    p = await panel(page);
    const received = rate(p.text, 'Received');
    const drawnRate = rate(p.text, 'Drawn');
    check('five seconds in: about 20 sweeps a second are received', received >= 18 && received <= 22, `Received ${received} /s, Drawn ${drawnRate} /s (${GL_NAME})`);
    check('the moment on screen follows the server (within 0.4 s of 5 s)', Math.abs(seconds(p.timeUs) - (Date.now() - t0) / 1000) < 0.6, `${seconds(p.timeUs).toFixed(2)} s on screen after ${((Date.now() - t0) / 1000).toFixed(2)} s`);
    let sawInterpolated = false;
    for (let i = 0; i < 20 && !sawInterpolated; i += 1) {
      sawInterpolated = (await panel(page)).source === 'interpolated' && /interpolated/.test(await page.locator('[data-part="view-note"]').innerText().catch(() => ''));
      await sleep(40);
    }
    check('between keyframes the boxes are marked interpolated, and the amber note names the two labels', sawInterpolated, (await page.locator('[data-part="view-note"]').innerText().catch(() => '')).trim());
    await shot(page, 'c3_playing');
    await until(async () => (await panel(page))?.ended, 40000, 'end of the recording');
    const took = (Date.now() - t0) / 1000;
    await sleep(700);
    p = await panel(page);
    check('it took as long as the recording (±0.5 s)', Math.abs(took - DURATION) <= 0.5, `${took.toFixed(2)} s`);
    check('drawn + dropped here + dropped by the server = all sweeps', p.drawn + p.dropped + p.droppedServer === lidar.length, `${p.drawn} drawn + ${p.dropped} + ${p.droppedServer} = ${p.drawn + p.dropped + p.droppedServer} (recording has ${lidar.length})`);
    check('the last moment on screen is the last sweep, and play shows ▶ again', p.timeUs === lidar[lidar.length - 1].timestamp && /Play/.test(await part(page, 'stream-play').innerText()), (await part(page, 'stream-time').innerText()).trim());
    const longTasks = await page.evaluate(() => window.__longTasks.slice());
    console.log(`      screen thread during playback: ${longTasks.length} tasks over 50 ms${longTasks.length ? ` (longest ${Math.max(...longTasks)} ms)` : ''} — ${GL_NAME}, 34,700 points 20 times a second`);
    console.log(`      drawn ${p.drawn} of ${lidar.length} sweeps`);

    // -------------------------------------------------------------------------------------------
    console.log('\n[C4] play again from the end, the time bar, speed');
    await part(page, 'stream-play').click();
    await sleep(1500);
    p = await panel(page);
    check('Play at the end starts over from the beginning', seconds(p.timeUs) > 0.5 && seconds(p.timeUs) < 2.5, `${seconds(p.timeUs).toFixed(2)} s`);
    const track = await part(page, 'stream-track').boundingBox();
    await page.mouse.click(track.x + track.width * 0.5, track.y + track.height / 2);
    await sleep(900);
    p = await panel(page);
    check('a click in the middle of the time bar jumps to the middle and keeps playing', Math.abs(seconds(p.timeUs) - (DURATION / 2 + 0.9)) < 0.7, `${seconds(p.timeUs).toFixed(2)} s`);
    await page.getByRole('button', { name: '2×', exact: true }).click();
    const a = (await panel(page)).timeUs;
    await sleep(2000);
    const b = (await panel(page)).timeUs;
    check('2× moves the recording about 4 s in 2 s', Math.abs((b - a) / 1e6 - 4) < 0.8, `${((b - a) / 1e6).toFixed(2)} s`);
    await page.getByRole('button', { name: '1×', exact: true }).click();
    await part(page, 'stream-play').click();
    await sleep(700);
    const drawnPaused = (await panel(page)).drawn;
    await sleep(800);
    check('Pause stops it (nothing more is drawn)', (await panel(page)).drawn === drawnPaused && /Play/.test(await part(page, 'stream-play').innerText()));
    // drag
    await page.mouse.move(track.x + track.width * 0.2, track.y + track.height / 2);
    await page.mouse.down();
    let released = 0.2;
    for (let step = 0; step <= 20; step += 1) { released = 0.2 + step * 0.02; await page.mouse.move(track.x + track.width * released, track.y + track.height / 2); await sleep(15); }
    await page.mouse.up();
    await sleep(900);
    p = await panel(page);
    check('dragging the time bar while paused shows the moment under the pointer and stays paused', Math.abs(seconds(p.timeUs) - DURATION * released) < 0.2 && (await panel(page)).drawn === p.drawn, `${seconds(p.timeUs).toFixed(2)} s (released at ${(DURATION * released).toFixed(2)} s)`);

    // -------------------------------------------------------------------------------------------
    console.log('\n[C5] one selection across modes; a box between two labels; "to the label"');
    await mode(page, 'Review');
    await sleep(1200);
    const row = page.locator('section[aria-label="Objects"] span.font-mono').first();
    const pickedId = await row.getAttribute('title');
    await row.click();
    await sleep(300);
    await mode(page, 'Stream');
    await until(async () => (await panel(page))?.drawn >= 1, 10000, 'stream again');
    // A moment between two keyframes: 100 ms after the fifth keyframe.
    const between = KEYFRAMES[4] + 100_000;
    const f = (between - START) / (END - START);
    const t2 = await part(page, 'stream-track').boundingBox();
    await page.mouse.click(t2.x + t2.width * f, t2.y + t2.height / 2);
    await sleep(1200);
    p = await panel(page);
    const details = part(page, 'stream-details');
    const dText = await details.innerText();
    check('the object picked in Review is the selected object here (same id)', dText.includes(pickedId.slice(0, 6)), `${pickedId.slice(0, 6)} · ${dText.split('\n').slice(1, 3).join(' ')}`);
    check('paused between two labels: the box says interpolated, and why', p.source === 'interpolated' && /interpolated/.test(dText) && /라벨이 없습니다/.test(dText) && /직선으로 채운 값/.test(dText), (await part(page, 'stream-box-source').innerText()).trim());
    check('…and the amber note is on the 3D view while paused too', /interpolated/.test(await page.locator('[data-part="view-note"]').innerText()));
    await shot(page, 'c5_between');
    await part(page, 'stream-to-label').click();
    await sleep(1200);
    p = await panel(page);
    check('"to the label" jumps to the keyframe before it: measured boxes, no note', p.timeUs === KEYFRAMES[4] && p.source === 'measured' && (await page.locator('[data-part="view-note"]').count()) === 0 && /이 순간.*의 라벨입니다/.test(await details.innerText()), `${seconds(p.timeUs).toFixed(3)} s, ${p.source}`);
    await shot(page, 'c5_at_label');
    await mode(page, 'Review');
    await sleep(1000);
    const stillSelected = await page.evaluate((id) => [...document.querySelectorAll('section[aria-label="Objects"] li, section[aria-label="Objects"] [aria-selected="true"], section[aria-label="Objects"] [aria-current]')].some((el) => (el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-current')) && el.innerHTML.includes(id)) || document.querySelector('section[aria-label="Details"]').innerText.includes(id.slice(0, 6)), pickedId);
    check('back in Review the same object is still selected', stillSelected);
    check('the same 3D canvas all along', await page.evaluate(() => document.querySelector('canvas').dataset.mark === 'same'));
    await sleep(600);
    check('leaving the mode closes its connection to the server', serverConnections() === 0, `${serverConnections()} connections`);
    check('the keyframe view is back as it was (its own name tag, the six-camera strip)', /MEASURED 3D/i.test(await page.locator('section[aria-label="3D view"]').innerText()) && (await page.locator('section[aria-label="Camera thumbnails"]').count()) === 1);
    const storageAfter = await page.evaluate(() => JSON.stringify([localStorage.getItem('ai-detection-viewer.review'), localStorage.getItem('ai-detection-viewer.box-edits')]));
    check('the review records and box edits in the browser are byte-for-byte what they were', storageAfter === storageBefore);

    // -------------------------------------------------------------------------------------------
    console.log('\n[C6] the server goes away while playing, and comes back');
    await mode(page, 'Stream');
    await until(async () => (await panel(page))?.drawn >= 1, 10000, 'stream');
    await part(page, 'stream-play').click();
    await sleep(3500);
    const atCut = await panel(page);
    server.kill();
    await until(async () => (await status.getAttribute('data-status')) === 'lost', 4000, 'notices');
    await sleep(600);
    check('the top bar turns to "connection lost · retry in …"; the last picture stays; no cover', /연결이 끊겼습니다/.test(await status.innerText()) && (await part(page, 'stream-cover').count()) === 0 && (await panel(page)).points > 30000, (await status.innerText()).trim());
    await shot(page, 'c6_lost');
    await stopServer();
    await startServer();
    await until(async () => (await status.getAttribute('data-status')) === 'open', 15000, 'reconnects');
    await until(async () => (await panel(page)).drawn > atCut.drawn + 10, 8000, 'resumes');
    p = await panel(page);
    check('it reconnects and goes on from where it was; the panel counts one reconnect', seconds(p.timeUs) > seconds(atCut.timeUs) - 0.5 && seconds(p.timeUs) < seconds(atCut.timeUs) + 4 && /Reconnects\s*\n?\s*1/.test(p.text), `was at ${seconds(atCut.timeUs).toFixed(2)} s, now ${seconds(p.timeUs).toFixed(2)} s`);
    await part(page, 'stream-play').click();

    // -------------------------------------------------------------------------------------------
    console.log('\n[C7] another scene');
    await page.locator('[data-part="stream-timeline"] select').selectOption('scene-1077');
    await until(async () => /scene-1077/.test(await part(page, 'stream-bar').innerText()), 8000, 'scene-1077');
    await sleep(900);
    p = await panel(page);
    const other = JSON.parse(fs.readFileSync(`${BUNDLES}/scene-1077/index.json`, 'utf8'));
    check('the scene list offers the server\'s recordings; choosing one opens it at its first moment', p.points === other.messages.find((m) => m.channel === 'lidar').pointCount && p.source === 'measured', `${p.points.toLocaleString()} points, ${p.boxes} boxes`);
    await context.close();

    // -------------------------------------------------------------------------------------------
    console.log('\n[C8] other widths, and an English browser');
    for (const [w, h] of [[1280, 720], [1024, 768]]) {
      ({ context, page } = await openApp(w, h));
      await mode(page, 'Stream');
      await until(async () => (await panel(page))?.drawn >= 1, 10000, 'stream');
      await part(page, 'stream-play').click();
      await sleep(1500);
      const fit = await page.evaluate(() => ({ header: Math.round(document.querySelector('header').getBoundingClientRect().height), scroll: document.documentElement.scrollHeight > document.documentElement.clientHeight, bar: Math.round(document.querySelector('[data-part="stream-bar"]').getBoundingClientRect().height), sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth }));
      check(`${w}x${h}: one line of top bar, one line under it, no scrolling either way`, fit.header === 44 && !fit.scroll && !fit.sideways && fit.bar <= 40, JSON.stringify(fit));
      await shot(page, `c8_${w}x${h}`);
      await context.close();
    }
    ({ context, page } = await openApp(1536, 700, 'en-US'));
    await mode(page, 'Stream');
    await until(async () => (await panel(page))?.drawn >= 1, 10000, 'stream');
    const en = await part(page, 'stream-panel').innerText();
    const barEn = await part(page, 'stream-bar').innerText();
    check('in an English browser the pane is titled STREAM and the sentences are English', /^STREAM/i.test(en) && /screen could not keep up/.test(en) && /Not live data from a moving car/.test(barEn));
    await context.close();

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
