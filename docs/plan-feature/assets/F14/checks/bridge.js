// F14 follow-up — the moment bridge, in a real browser (production build): the frame on screen in
// Review / Evaluate / Explore is the moment Stream opens at, and the moment Stream shows is the
// frame Review opens at. The button on the 3D view and the top bar's mode buttons do the same.
//
// Run (repository root):
//   production build served on :3100, replay server jar built, :9090 free (this script starts and
//   stops the server), bundles of scene-0916 and scene-1077.
//   node docs/plan-feature/assets/F14/checks/bridge.js "$(pwd -W)" [folder for screenshots]
//
// CHECK_GL=gpu draws with the graphics card (see c.js). About five minutes.
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2] || process.cwd();
const shots = process.argv[3] ? path.resolve(root, process.argv[3]) : null;
const { chromium } = require(path.join(root, 'node_modules/playwright'));
const APP = process.env.CHECK_APP || 'http://localhost:3100';
const BUNDLES = process.env.REPLAY_BUNDLES || 'C:/data/sets/nuscenes_replay';
const JAVA_HOME = process.env.JAVA_HOME_25 || 'C:/Program Files/Microsoft/jdk-25.0.5.103-hotspot';
const JAR = path.join(root, 'apps/replay_server/build/libs/replay-server-0.0.1-SNAPSHOT.jar');
if (shots) fs.mkdirSync(shots, { recursive: true });
const GL = process.env.CHECK_GL === 'gpu' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const GL_NAME = process.env.CHECK_GL === 'gpu' ? 'graphics card' : 'software rendering';

let pass = 0;
let fail = 0;
const lines = [];
const say = (s) => { console.log(s); lines.push(s); };
function check(name, ok, detail = '') {
  if (ok) pass += 1;
  else fail += 1;
  say(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const index = JSON.parse(fs.readFileSync(`${BUNDLES}/scene-0916/index.json`, 'utf8'));
const lidar = index.messages.filter((m) => m.channel === 'lidar');
const camera = index.messages.filter((m) => m.channel === 'camera_front');
const START = Math.max(index.startTimestamp, lidar[0].timestamp, camera[0].timestamp);
const DURATION = (index.endTimestamp - START) / 1e6;
const KEYFRAMES = index.boxes.map((b) => b.timestamp);
/** The frame number (1-based) whose label is nearest to a time; halfway → the earlier one. */
function nearestFrame(timeUs) {
  let best = 0;
  for (let i = 1; i < KEYFRAMES.length; i += 1) if (Math.abs(KEYFRAMES[i] - timeUs) < Math.abs(KEYFRAMES[best] - timeUs)) best = i;
  return best + 1;
}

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

const VIEW = 'section[aria-label="3D view"]';
const BRIDGE = '[data-part="moment-bridge"]';

(async () => {
  if (portPid(9090)) throw new Error('something is already listening on :9090 — stop it first');
  say(`drawn with: ${GL_NAME}`);
  const browser = await chromium.launch({ args: GL });
  const pageErrors = [];
  const openApp = async (width, height, locale = 'ko-KR') => {
    const context = await browser.newContext({ viewport: { width, height }, locale });
    const page = await context.newPage();
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    await page.goto(APP, { waitUntil: 'networkidle', timeout: 120000 });
    await page.waitForTimeout(4000);
    return { context, page };
  };
  const mode = (page, name) => page.locator(`[data-mode="${name.toLowerCase()}"]`).click();
  const modeOn = (page) => page.evaluate(() => document.querySelector('[data-mode][aria-pressed="true"]')?.getAttribute('data-mode'));
  const part = (page, name) => page.locator(`[data-part="${name}"]`);
  const bridge = (page) => page.locator(BRIDGE);
  const panel = (page) => page.evaluate(() => {
    const el = document.querySelector('[data-part="stream-panel"]');
    if (!el) return null;
    const d = el.dataset;
    return { drawn: Number(d.drawnTotal), points: Number(d.points), source: d.boxSource, boxes: Number(d.boxCount), timeUs: Number(d.timeUs) || null, ended: d.ended === 'true' };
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
  const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, `${name}.jpg`), type: 'jpeg', quality: 88 }); };
  /** "Frame n/41" of the top bar → n (null in Stream, which hides it). */
  const frameNo = async (page) => Number(((await page.locator('header').innerText()).match(/Frame\s+(\d+)\s*\/\s*\d+/) || [])[1]) || null;
  const appScene = async (page) => (await page.locator('section[aria-label="Frames"]').innerText()).match(/scene-\d+/)?.[0];
  const gotoFrame = async (page, n) => { await page.locator(`button[aria-label^="Frame ${n}:"]`).click(); await sleep(1200); };
  const details = (page) => page.locator('section[aria-label="Details"]').innerText();
  const storage = (page) => page.evaluate(() => JSON.stringify([localStorage.getItem('ai-detection-viewer.review'), localStorage.getItem('ai-detection-viewer.box-edits')]));
  /** Waits for the stream to stand still on a moment and returns the panel's numbers. */
  const settled = async (page, label) => {
    await until(async () => (await panel(page))?.drawn >= 1, 15000, `${label}: first sweep`);
    await sleep(900); // one refresh of the panel (250 ms) and time for a late sweep to show itself
    return panel(page);
  };
  /** Rectangles of the 3D view's corner: the button, "Reset view", the name tag, the view itself. */
  const corner = (page) => page.evaluate(({ VIEW, BRIDGE }) => {
    const view = document.querySelector(VIEW);
    const box = (e) => { if (!e) return null; const q = e.getBoundingClientRect(); return { left: Math.round(q.left), right: Math.round(q.right), top: Math.round(q.top), bottom: Math.round(q.bottom), width: Math.round(q.width), height: Math.round(q.height) }; };
    const b = view.querySelector(BRIDGE);
    const tag = view.querySelector('span.absolute.top-2.left-2');
    return {
      view: box(view), bridge: box(b), reset: box(view.querySelector('[data-part="reset-view"]')), tag: box(tag),
      text: b ? b.innerText.trim() : null, words: b ? getComputedStyle(b.querySelector('span.hidden') || b).display !== 'none' : null,
      name: b ? b.getAttribute('aria-label') : null, title: b ? b.getAttribute('title') : null, to: b ? b.getAttribute('data-to') : null,
      scroll: document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1,
    };
  }, { VIEW, BRIDGE });

  try {
    // -------------------------------------------------------------------------------------------
    say('\n[1] no server: the button, the cover, and the moment once a server is there');
    let { context, page } = await openApp(1536, 700);
    await page.evaluate(() => { document.querySelector('canvas').dataset.mark = 'same'; });
    const storageBefore = await storage(page);
    await gotoFrame(page, 9);
    await page.locator('section[aria-label="Objects"] li').first().click();
    await sleep(1000);
    const detailsAt9 = await details(page);
    check('Review, frame 9, a box selected', (await frameNo(page)) === 9 && /SELECTED/.test(detailsAt9), `Frame ${await frameNo(page)}/41`);
    let c = await corner(page);
    check('the 3D view has the button "스트리밍으로 보기", left of "Reset view" and at its height', c.to === 'stream' && c.text === '스트리밍으로 보기' && c.bridge.right <= c.reset.left && c.reset.left - c.bridge.right === 6 && c.bridge.top === c.reset.top && c.bridge.height === 24 && c.reset.height === 24, `button x ${c.bridge.left}–${c.bridge.right} (${c.bridge.width}px), "Reset view" x ${c.reset.left}–${c.reset.right}`);
    const resetRight = c.reset.right;
    await shot(page, 'bridge_review_1536x700');
    await bridge(page).click();
    await until(async () => (await part(page, 'stream-cover').count()) === 1, 5000, 'the cover');
    check('without a server the button leads to the same explanation as the top bar does', (await modeOn(page)) === 'stream' && /재생 서버에 연결할 수 없습니다/.test(await part(page, 'stream-cover').innerText()));
    await startServer();
    let p = await settled(page, 'after the server starts');
    check('once the server is up, the stream opens at frame 9’s moment — not at 0 s', p.timeUs === KEYFRAMES[8], `${seconds(p.timeUs).toFixed(3)} s (label 9 is at ${seconds(KEYFRAMES[8]).toFixed(3)} s)`);

    // -------------------------------------------------------------------------------------------
    say('\n[2] Review → Stream by the button');
    await mode(page, 'Review');
    await sleep(900);
    check('back in Review without having moved: still frame 9, the same details', (await frameNo(page)) === 9 && (await details(page)) === detailsAt9, `Frame ${await frameNo(page)}/41`);
    await bridge(page).click();
    p = await settled(page, 'by the button');
    const timeText = (await part(page, 'stream-time').innerText()).trim();
    check('the stream opens at 3.90 s (±0.01), the label of frame 9', Math.abs(seconds(p.timeUs) - 3.9) <= 0.01 && p.timeUs === KEYFRAMES[8] && /^03\.[89]\d\d/.test(timeText), `${seconds(p.timeUs).toFixed(3)} s; the time bar reads ${timeText.split('\n')[0]}`);
    check('its boxes are that label’s: measured, no "interpolated" note', p.source === 'measured' && p.boxes === index.boxes[8].annotations.length && (await part(page, 'view-note').count()) === 0, `${p.boxes} boxes, ${p.source}`);
    const drawnThen = p.drawn;
    await sleep(1500);
    p = await panel(page);
    check('it stands still: paused, one sweep drawn', p.drawn === drawnThen && p.drawn === 1 && p.timeUs === KEYFRAMES[8] && /Play|재생/.test(await part(page, 'stream-play').innerText()), `${p.drawn} sweep drawn, ${p.points.toLocaleString()} points`);
    const streamDetails = await part(page, 'stream-details').innerText();
    const idShort = (streamDetails.match(/Object\s*\n?\s*([0-9a-f]{6})/) || [])[1];
    check('the box selected in Review is the one selected here', Boolean(idShort) && /이 순간.*의 라벨입니다/.test(streamDetails), idShort ? `object ${idShort}` : streamDetails.slice(0, 80));
    c = await corner(page);
    check('the same corner now holds "◂ 검수에서 보기": the way back, in the same place', c.to === 'review' && c.text.replace(/\s+/g, ' ') === '◂ 검수에서 보기' && c.reset.right === resetRight && c.reset.left - c.bridge.right === 6 && c.bridge.top === c.reset.top, `button x ${c.bridge.left}–${c.bridge.right} (${c.bridge.width}px)`);
    check('the same 3D canvas all along', await page.evaluate(() => document.querySelector('canvas').dataset.mark === 'same'));
    await shot(page, 'bridge_stream_1536x700');
    await bridge(page).click();
    await sleep(900);
    check('"◂ 검수에서 보기" goes to Review, frame 9, the same box and details', (await modeOn(page)) === 'review' && (await frameNo(page)) === 9 && (await details(page)) === detailsAt9, `${await modeOn(page)}, Frame ${await frameNo(page)}/41`);

    // -------------------------------------------------------------------------------------------
    say('\n[3] the top bar’s mode buttons do the same');
    await mode(page, 'Stream');
    p = await settled(page, 'by the top bar');
    check('Review → Stream by the top bar: 3.90 s, measured, paused', p.timeUs === KEYFRAMES[8] && p.source === 'measured' && p.drawn === 1, `${seconds(p.timeUs).toFixed(3)} s, ${p.source}`);
    // A moment between labels: 12.3 s. A click on the time bar jumps there (paused).
    const track = await part(page, 'stream-track').boundingBox();
    await page.mouse.click(track.x + track.width * (12.3 / DURATION), track.y + track.height / 2);
    await sleep(1500);
    p = await panel(page);
    const expected = nearestFrame(p.timeUs);
    check('paused at about 12.3 s, between two labels (interpolated boxes)', Math.abs(seconds(p.timeUs) - 12.3) < 0.15 && p.source === 'interpolated', `${seconds(p.timeUs).toFixed(3)} s, ${p.source}`);
    await shot(page, 'bridge_stream_12s_1536x700');
    await bridge(page).click();
    await sleep(900);
    check('"◂ 검수에서 보기" opens the frame whose label is nearest to that moment', (await modeOn(page)) === 'review' && (await frameNo(page)) === expected, `Frame ${await frameNo(page)}/41 (label ${expected} is at ${seconds(KEYFRAMES[expected - 1]).toFixed(3)} s; its neighbours at ${seconds(KEYFRAMES[expected - 2]).toFixed(3)} and ${seconds(KEYFRAMES[expected]).toFixed(3)} s)`);
    await shot(page, 'bridge_back_in_review_1536x700');
    const frameThen = await frameNo(page);
    await mode(page, 'Stream');
    p = await settled(page, 'back again');
    check('and from that frame the stream opens at that frame’s label', p.timeUs === KEYFRAMES[frameThen - 1] && p.source === 'measured', `${seconds(p.timeUs).toFixed(3)} s`);
    await mode(page, 'Explore');
    await sleep(900);
    check('Stream → Explore by the top bar keeps the moment too (the same frame)', (await modeOn(page)) === 'explore' && (await frameNo(page)) === frameThen, `Frame ${await frameNo(page)}/41`);

    // -------------------------------------------------------------------------------------------
    say('\n[4] Review, Evaluate and Explore among themselves: as before');
    await mode(page, 'Review');
    await sleep(700);
    await gotoFrame(page, 9);
    const seen = [];
    for (const m of ['Evaluate', 'Explore', 'Review', 'Explore', 'Evaluate', 'Review']) {
      await mode(page, m);
      await sleep(700);
      seen.push(`${m} ${await frameNo(page)}`);
    }
    check('the frame stays where it is across the three keyframe modes', seen.every((s) => / 9$/.test(s)), seen.join(' → '));
    for (const m of ['Evaluate', 'Explore']) {
      await mode(page, m);
      await sleep(800);
      c = await corner(page);
      const there = c.to === 'stream' && c.text === '스트리밍으로 보기';
      await bridge(page).click();
      p = await settled(page, `from ${m}`);
      const at = p.timeUs;
      c = await corner(page);
      const backName = c.text.replace(/\s+/g, ' ');
      await bridge(page).click();
      await sleep(900);
      check(`${m} has the button; it opens the stream at frame 9’s label, and the way back goes to Review`, there && at === KEYFRAMES[8] && backName === '◂ 검수에서 보기' && (await modeOn(page)) === 'review' && (await frameNo(page)) === 9, `${seconds(at).toFixed(3)} s → ${await modeOn(page)}, Frame ${await frameNo(page)}/41`);
    }

    // -------------------------------------------------------------------------------------------
    say(`\n[5] played to the end (${DURATION.toFixed(2)} s), then back`);
    await gotoFrame(page, 36);
    await bridge(page).click();
    p = await settled(page, 'frame 36');
    check('from frame 36 the stream opens at its label', p.timeUs === KEYFRAMES[35], `${seconds(p.timeUs).toFixed(3)} s`);
    await part(page, 'stream-play').click();
    await until(async () => (await panel(page)).ended, 20000, 'the end of the recording');
    await sleep(700);
    p = await panel(page);
    await bridge(page).click();
    await sleep(900);
    check('stopped at the end, the way back opens the last frame', (await frameNo(page)) === 41, `the stream stood at ${seconds(p.timeUs).toFixed(3)} s → Frame ${await frameNo(page)}/41`);

    // -------------------------------------------------------------------------------------------
    say('\n[6] another scene inside Stream; a scene the server has no recording of');
    await gotoFrame(page, 9);
    // What Review shows when it is left (the frame was changed by hand since [1]).
    const leftAt = await details(page);
    if (leftAt !== detailsAt9) {
      const a = detailsAt9.split(String.fromCharCode(10));
      const b = leftAt.split(String.fromCharCode(10));
      say(`note  the details of frame 9 differ from [1] before this step: ${a.map((x, i) => (x === b[i] ? null : `${JSON.stringify(x)} → ${JSON.stringify(b[i])}`)).filter(Boolean).slice(0, 4).join(' | ')}`);
    }
    await bridge(page).click();
    await settled(page, 'before the scene change');
    await page.locator('[data-part="stream-timeline"] select').selectOption('scene-1077');
    await until(async () => /scene-1077/.test(await part(page, 'stream-bar').innerText()), 10000, 'scene-1077 open');
    await settled(page, 'scene-1077');
    await part(page, 'stream-play').click();
    await sleep(2500);
    await part(page, 'stream-play').click();
    await sleep(600);
    await bridge(page).click();
    await sleep(1200);
    check('after watching another scene in Stream, Review is where it was left: same scene, frame 9', (await appScene(page)) === 'scene-0916' && (await frameNo(page)) === 9 && (await details(page)) === leftAt, `${await appScene(page)}, Frame ${await frameNo(page)}/41`);
    await bridge(page).click();
    p = await settled(page, 'again from frame 9');
    check('and entering again opens Review’s scene at frame 9’s label (not the other scene)', /scene-0916/.test(await part(page, 'stream-bar').innerText()) && p.timeUs === KEYFRAMES[8], `${seconds(p.timeUs).toFixed(3)} s`);
    await bridge(page).click();
    await sleep(900);
    // The app on a scene the server does not have: the stream opens one it has, from its start.
    await page.getByRole('button', { name: 'Previous scene', exact: true }).click();
    await sleep(3000);
    const otherScene = await appScene(page);
    await gotoFrame(page, 12);
    await bridge(page).click();
    p = await settled(page, 'a scene the server lacks');
    const fellBackTo = (await part(page, 'stream-bar').innerText()).match(/scene-\d+/)?.[0];
    check('the app on a scene without a recording: the stream opens one the server has, at ITS start — the moment is not carried into another scene', otherScene !== fellBackTo && fellBackTo === 'scene-0916' && p.timeUs === lidar[0].timestamp && p.source === 'measured', `app: ${otherScene}, frame 12; stream: ${fellBackTo} at ${seconds(p.timeUs).toFixed(3)} s`);
    await part(page, 'stream-play').click();
    await sleep(2000);
    await part(page, 'stream-play').click();
    await sleep(500);
    await bridge(page).click();
    await sleep(1200);
    check('and the way back leaves that scene’s frame alone', (await appScene(page)) === otherScene && (await frameNo(page)) === 12, `${await appScene(page)}, Frame ${await frameNo(page)}/41`);
    check('the review records and box edits in the browser are byte-for-byte what they were', (await storage(page)) === storageBefore);
    await context.close();

    // -------------------------------------------------------------------------------------------
    say('\n[7] where the button is not offered');
    ({ context, page } = await openApp(1536, 700));
    await page.getByRole('button', { name: 'Practice', exact: true }).click();
    await sleep(2500);
    check('practice mode: no button (Stream is switched off there)', (await bridge(page).count()) === 0 && (await part(page, 'reset-view').count()) === 1);
    await page.getByRole('button', { name: 'Practice', exact: true }).click();
    await sleep(2500);
    check('practice off: the button is back', (await bridge(page).count()) === 1);
    await page.locator('section[aria-label="Objects"] li').first().click();
    await sleep(900);
    await page.keyboard.press('e');
    await sleep(2200);
    const editing = (await page.locator('[data-part="edit-views"]').count()) === 1;
    check('while a box is edited: no button (and no "Reset view")', editing && (await bridge(page).count()) === 0 && (await part(page, 'reset-view').count()) === 0, editing ? '' : 'the editor did not open');
    await page.keyboard.press('Escape');
    await sleep(1200);
    check('the editor closed: the button is back', (await bridge(page).count()) === 1);
    await context.close();

    // -------------------------------------------------------------------------------------------
    say('\n[8] three window sizes, both directions, two languages');
    for (const [w, h] of [[1536, 700], [1280, 720], [1024, 768]]) {
      ({ context, page } = await openApp(w, h));
      await gotoFrame(page, 9);
      await page.locator('section[aria-label="Objects"] li').first().click();
      await sleep(900);
      const wordsWanted = w >= 1280;
      for (const m of ['Review', 'Evaluate', 'Explore']) {
        await mode(page, m);
        await sleep(900);
        c = await corner(page);
        const inside = c.bridge.left >= c.view.left && c.reset.right <= c.view.right && c.bridge.top >= c.view.top;
        const clear = c.bridge.left - c.tag.right;
        check(`${w}x${h} ${m}: inside the 3D view, ${wordsWanted ? 'with its words' : 'picture only'}, clear of the name tag and "Reset view", no page scroll`, inside && clear >= 4 && c.bridge.right <= c.reset.left && c.words === wordsWanted && c.name === '스트리밍으로 보기' && c.title.length > 20 && !c.scroll, `3D view ${c.view.width}px; name tag ends x ${c.tag.right}, button x ${c.bridge.left}–${c.bridge.right} (${c.bridge.width}px), ${clear}px apart`);
        if (m === 'Review') await shot(page, `bridge_review_${w}x${h}`);
      }
      await mode(page, 'Review');
      await sleep(600);
      await bridge(page).click();
      await settled(page, `${w}px`);
      c = await corner(page);
      const clear = c.bridge.left - c.tag.right;
      check(`${w}x${h} Stream: the way back is inside the 3D view, ${wordsWanted ? 'with its words' : 'picture only'}, clear of the name tag, no page scroll`, c.bridge.left >= c.view.left && c.reset.right <= c.view.right && clear >= 4 && c.bridge.right <= c.reset.left && c.words === wordsWanted && c.name === '검수에서 보기' && !c.scroll, `name tag ends x ${c.tag.right}, button x ${c.bridge.left}–${c.bridge.right} (${c.bridge.width}px), ${clear}px apart`);
      await shot(page, `bridge_stream_${w}x${h}`);
      await context.close();
    }
    ({ context, page } = await openApp(1536, 700, 'en-US'));
    c = await corner(page);
    const there = c.text;
    await bridge(page).click();
    await settled(page, 'English');
    c = await corner(page);
    check('an English browser: "View in Stream" and "◂ View in Review"', there === 'View in Stream' && c.text.replace(/\s+/g, ' ') === '◂ View in Review' && c.name === 'View in Review', `${there} / ${c.text.replace(/\s+/g, ' ')}`);
    await shot(page, 'bridge_stream_en_1536x700');
    await context.close();

    check('no error was thrown on any page', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  } finally {
    await browser.close();
    await stopServer();
  }
  say(`\n${pass} passed, ${fail} failed`);
  if (shots) fs.writeFileSync(path.join(shots, 'bridge.txt'), `${lines.join('\n')}\n`);
  process.exit(fail ? 1 : 0);
})().catch(async (e) => {
  console.error(e);
  await stopServer();
  process.exit(1);
});
