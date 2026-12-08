// F14 step C — edge conditions the step check (c.js) never tried, on the real Stream mode.
//
// Run (repository root; same needs as c.js — this script starts and stops the replay server):
//   node docs/plan-feature/assets/F14/checks/c_edge.js "$(pwd)"
//
// About two minutes.
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = process.argv[2] || process.cwd();
const { chromium } = require(path.join(root, 'node_modules/playwright'));
const APP = process.env.CHECK_APP || 'http://localhost:3100';
const JAVA_HOME = process.env.JAVA_HOME_25 || 'C:/Program Files/Microsoft/jdk-25.0.5.103-hotspot';
const JAR = path.join(root, 'apps/replay_server/build/libs/replay-server-0.0.1-SNAPSHOT.jar');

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
  const file = path.join(os.tmpdir(), 'replay-threads-c-edge.json');
  execSync(`"${JAVA_HOME}/bin/jcmd" ${portPid(9090)} Thread.dump_to_file -overwrite -format=json "${file}"`, { stdio: 'pipe' });
  return (fs.readFileSync(file, 'utf8').match(/replay-pacer/g) || []).length;
}

(async () => {
  if (portPid(9090)) throw new Error('something is already listening on :9090 — stop it first');
  await startServer();
  const browser = await chromium.launch({ args: GL });
  const pageErrors = [];
  const openApp = async (width, height) => {
    const context = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR' });
    const page = await context.newPage();
    page.on('pageerror', (e) => pageErrors.push(String(e)));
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
    return { drawn: Number(d.drawnTotal), points: Number(d.points), source: d.boxSource, boxes: Number(d.boxCount), timeUs: Number(d.timeUs) || null, ended: d.ended === 'true', text: el.innerText };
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
  const enterStream = async (page) => {
    await mode(page, 'Stream');
    await until(async () => (await panel(page))?.drawn >= 1, 12000, 'first sweep in Stream');
  };

  try {
    let { context, page } = await openApp(1536, 700);
    await page.evaluate(() => { document.querySelector('canvas').dataset.mark = 'same'; });

    // -------------------------------------------------------------------------------------------
    console.log('\n[CE1] clicking a box in the 3D view, Esc, and clicking empty space');
    await enterStream(page);
    const view = await page.locator('section[aria-label="3D view"]').boundingBox();
    const details = part(page, 'stream-details');
    let picked = null;
    // Walk a grid over the view until a click lands on a box.
    for (let gy = 0.3; gy <= 0.8 && !picked; gy += 0.05) {
      for (let gx = 0.2; gx <= 0.9 && !picked; gx += 0.04) {
        await page.mouse.click(view.x + view.width * gx, view.y + view.height * gy);
        await sleep(330);
        const text = await details.innerText();
        if (/Object/.test(text)) picked = { gx, gy, text };
      }
    }
    check('a click on a box in the 3D view selects it (the pane shows the object)', Boolean(picked), picked ? picked.text.split('\n').slice(1, 5).join(' · ') : 'no click hit a box');
    await page.keyboard.press('Escape');
    await sleep(500);
    check('Esc clears the selection', !/Object/.test(await details.innerText()));
    if (picked) {
      await page.mouse.click(view.x + view.width * picked.gx, view.y + view.height * picked.gy);
      await sleep(500);
      const again = /Object/.test(await details.innerText());
      await page.mouse.click(view.x + view.width * 0.5, view.y + view.height * 0.97);
      await sleep(500);
      check('the same spot selects the same box again, and a click on empty ground clears it', again && !/Object/.test(await details.innerText()));
    }

    // -------------------------------------------------------------------------------------------
    console.log('\n[CE2] in and out of the mode ten times, quickly');
    for (let i = 0; i < 10; i += 1) {
      await mode(page, i % 2 === 0 ? 'Explore' : 'Stream');
      await sleep(120);
    }
    await mode(page, 'Review');
    await sleep(1500);
    check('after ten switches, back in Review: no connection is left on the server, the canvas is the same one', serverConnections() === 0 && (await page.evaluate(() => document.querySelector('canvas').dataset.mark === 'same')), `${serverConnections()} connections`);
    await enterStream(page);
    await part(page, 'stream-play').click();
    await sleep(1500);
    check('and the mode still works: one connection, playing', serverConnections() === 1 && (await panel(page)).drawn > 15, `${(await panel(page)).drawn} sweeps drawn`);

    // -------------------------------------------------------------------------------------------
    console.log('\n[CE3] keys that mean something in Review do nothing here; the window changes size while playing');
    const before = await page.evaluate(() => localStorage.getItem('ai-detection-viewer.review'));
    for (const key of ['a', 'r', 'u', 'n', 'p', 'j', 'k', 'e', 'z', '[', ']', 'ArrowRight', 'ArrowLeft', ' ']) await page.keyboard.press(key);
    await sleep(500);
    check('review / explore shortcuts change nothing (no record written, still Stream, still playing)', (await page.evaluate(() => localStorage.getItem('ai-detection-viewer.review'))) === before && (await part(page, 'stream-panel').count()) === 1 && /Pause/.test(await part(page, 'stream-play').innerText()));
    const d0 = (await panel(page)).drawn;
    for (const [w, h] of [[1100, 700], [1536, 640], [1024, 800], [1536, 700]]) {
      await page.setViewportSize({ width: w, height: h });
      await sleep(450);
    }
    const d1 = (await panel(page)).drawn;
    check('resizing the window four times does not interrupt the stream or re-create the canvas', d1 - d0 > 20 && (await page.evaluate(() => document.querySelector('canvas').dataset.mark === 'same')), `${d1 - d0} sweeps drawn meanwhile`);

    // -------------------------------------------------------------------------------------------
    console.log('\n[CE4] dragging the time bar back and forth while playing; the language button; Hide photo');
    const track = await part(page, 'stream-track').boundingBox();
    await page.mouse.move(track.x + track.width * 0.1, track.y + track.height / 2);
    await page.mouse.down();
    for (let i = 0; i < 60; i += 1) {
      await page.mouse.move(track.x + track.width * (0.1 + 0.8 * Math.abs(Math.sin(i / 6))), track.y + track.height / 2);
      await sleep(12);
    }
    const releasedAt = 0.1 + 0.8 * Math.abs(Math.sin(59 / 6));
    await page.mouse.up();
    await sleep(900);
    let p = await panel(page);
    const scene = await page.evaluate(() => document.querySelector('[data-part="stream-time"]').innerText);
    const total = Number((scene.match(/\/ ([\d.]+) s/) || [0, 0])[1]);
    const now = Number((scene.match(/^([\d.]+)/) || [0, 0])[1]);
    check('after a wild drag it plays on from where the pointer was released', Math.abs(now - (releasedAt * total + 0.9)) < 1.0 && /Pause/.test(await part(page, 'stream-play').innerText()), `${now.toFixed(2)} s (released at ${(releasedAt * total).toFixed(2)} s)`);
    await page.locator('[data-part="stream-timeline"] [data-part="language"]').click();
    await sleep(500);
    const en = await part(page, 'stream-panel').innerText();
    check('the language button turns the sentences to English without stopping the stream', /^STREAM/i.test(en) && /screen could not keep up/.test(en) && (await panel(page)).drawn > p.drawn, en.split('\n')[0]);
    await page.locator('[data-part="stream-timeline"] [data-part="language"]').click();
    await sleep(300);
    await page.getByRole('button', { name: 'Hide photo', exact: true }).click();
    await sleep(500);
    const hidden = await page.evaluate(() => { const el = document.querySelector('[data-part="stream-photo"]'); return !el || el.getBoundingClientRect().height === 0; });
    p = await panel(page);
    await sleep(600);
    check('Hide photo hides the photo pane and the stream goes on', hidden && (await panel(page)).drawn > p.drawn);
    await page.getByRole('button', { name: 'Show photo', exact: true }).click();
    await sleep(700);
    const ink = await page.evaluate(() => {
      const c = document.querySelector('[data-part="stream-photo"] canvas');
      const d = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 20, 20).data;
      return d.reduce((a, b) => a + b, 0);
    });
    check('Show photo brings it back painted', ink > 0);
    await part(page, 'stream-play').click();

    // -------------------------------------------------------------------------------------------
    console.log('\n[CE5] the keyframe playback, the app\'s scene, a scene the server does not have');
    await mode(page, 'Explore');
    await sleep(800);
    await page.getByRole('button', { name: /Play sequence/i }).click();
    await sleep(700);
    await mode(page, 'Stream');
    await until(async () => (await panel(page))?.drawn >= 1, 12000, 'stream');
    await mode(page, 'Explore');
    await sleep(700);
    check('entering Stream stops the keyframe playback (it is not still running underneath)', (await page.getByRole('button', { name: /Play sequence/i }).count()) === 1);
    // The app on a scene the server has no recording of → the stream falls back to one it has.
    await page.getByRole('button', { name: 'Previous scene', exact: true }).click();
    await sleep(2500);
    const appScene = (await page.locator('section[aria-label="Frames"]').innerText()).match(/scene-\d+/)?.[0];
    await mode(page, 'Stream');
    await until(async () => (await panel(page))?.drawn >= 1, 12000, 'stream on another app scene');
    const streamScene = (await part(page, 'stream-bar').innerText()).match(/scene-\d+/)?.[0];
    const offered = await page.locator('[data-part="stream-timeline"] select option').allInnerTexts();
    check('with the app on a scene the server has no recording of, the stream opens one the server has — and says which', appScene !== streamScene && offered.includes(streamScene), `app: ${appScene}; stream: ${streamScene}; offered: ${offered.join(', ')}`);
    await context.close();

    // -------------------------------------------------------------------------------------------
    console.log('\n[CE6] practice mode; a narrow phone-sized window; two tabs');
    ({ context, page } = await openApp(1536, 700));
    await page.getByRole('button', { name: 'Practice', exact: true }).click();
    await sleep(1500);
    const streamButton = page.locator('[data-mode="stream"]');
    await streamButton.click({ force: true }); // it is aria-disabled: a person can still press it
    await sleep(600);
    check('in practice mode Stream is switched off, with the reason in its tooltip', (await streamButton.getAttribute('aria-disabled')) === 'true' && /Practice/.test(await streamButton.getAttribute('title')) && (await part(page, 'stream-panel').count()) === 0, await streamButton.getAttribute('title'));
    await context.close();

    ({ context, page } = await openApp(390, 844));
    await enterStream(page);
    await part(page, 'stream-play').click();
    await sleep(1500);
    const narrow = await page.evaluate(() => ({ sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth, drawn: Number(document.querySelector('[data-part="stream-panel"]').dataset.drawnTotal) }));
    check('390 px wide (below the supported 1024): nothing sticks out sideways, and it plays', narrow.sideways <= 0 && narrow.drawn > 10, `overflow ${narrow.sideways} px, ${narrow.drawn} sweeps drawn`);
    await context.close();

    ({ context, page } = await openApp(1280, 720));
    const second = await context.newPage();
    await second.goto(APP, { waitUntil: 'networkidle' });
    await second.waitForTimeout(3500);
    await enterStream(page);
    await mode(second, 'Stream');
    await until(async () => (await panel(second))?.drawn >= 1, 12000, 'second tab');
    await part(page, 'stream-play').click();
    await sleep(2500);
    const one = await panel(page);
    const two = await panel(second);
    check('two tabs: one plays, the other stays paused at its own moment; two connections on the server', one.drawn > 20 && two.drawn <= 3 && serverConnections() === 2, `tab 1 drew ${one.drawn}, tab 2 drew ${two.drawn}, ${serverConnections()} connections`);
    await context.close();
    await sleep(1200);
    check('closing the tabs leaves no connection on the server', serverConnections() === 0, `${serverConnections()}`);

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
