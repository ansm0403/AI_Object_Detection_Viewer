// F14 step D — when things are slow or go away: before / after measured in the same place, a
// throttled CPU, a frozen (background) tab, memory over repeated plays, an https page.
//
// Run (repository root):
//   1. copy checks/before-page.tsx to apps/ai_detection_viewer_client/src/app/measure-f14/page.tsx
//   2. npm run build; serve it on :3100; replay server jar built; :9090 and :9092 free
//   3. node docs/plan-feature/assets/F14/checks/d.js "$(pwd)"
//   4. delete the copy of step 1 (it must not be committed) and rebuild
//
// No GPU here: the browser renders in software. About four minutes.
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2] || process.cwd();
const { chromium } = require(path.join(root, 'node_modules/playwright'));
const APP = process.env.CHECK_APP || 'http://localhost:3100';
const JAVA_HOME = process.env.JAVA_HOME_25 || 'C:/Program Files/Microsoft/jdk-25.0.5.103-hotspot';
const JAR = path.join(root, 'apps/replay_server/build/libs/replay-server-0.0.1-SNAPSHOT.jar');
const WINDOW_S = 10;

let pass = 0;
let fail = 0;
function check(name, ok, detail = '') {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const quantile = (xs, q) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))] ?? 0;

const servers = [];
function portPid(port) {
  try {
    return Number(execSync(`powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess"`).toString().trim()) || 0;
  } catch {
    return 0;
  }
}
async function startServer(port = 9090, env = {}) {
  const child = spawn(`${JAVA_HOME}/bin/java`, ['-jar', JAR], { stdio: 'ignore', env: { ...process.env, REPLAY_PORT: String(port), ...env } });
  servers.push(child);
  for (let i = 0; i < 100; i += 1) {
    try {
      if ((await fetch(`http://localhost:${port}/api/scenes`)).ok) return child;
    } catch { /* not up yet */ }
    await sleep(300);
  }
  throw new Error(`the replay server did not start on :${port}`);
}
function stopServers() {
  for (const child of servers) child.kill();
}

(async () => {
  if (portPid(9090) || portPid(9092)) throw new Error('something is already listening on :9090 or :9092 — stop it first');
  await startServer(9090);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const pageErrors = [];

  const open = async (url, throttle = 1) => {
    const context = await browser.newContext({ viewport: { width: 1536, height: 700 }, locale: 'ko-KR' });
    const page = await context.newPage();
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    await page.addInitScript(() => {
      window.__longTasks = [];
      window.__frames = 0;
      try {
        new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__longTasks.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });
      } catch { /* not supported */ }
      const tick = () => { window.__frames += 1; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    await page.goto(url, { waitUntil: 'networkidle', timeout: 120000 });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    return { context, page, cdp };
  };
  const metrics = async (cdp) => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const panel = (page) => page.evaluate(() => {
    const el = document.querySelector('[data-part="stream-panel"]');
    if (!el) return null;
    const d = el.dataset;
    const behind = (el.innerText.match(/Behind\s*\n?\s*(\d+) ms/) || [0, NaN])[1];
    return { drawn: Number(d.drawnTotal), timeUs: Number(d.timeUs) || null, dropped: Number(d.droppedRender) + Number(d.droppedWorker), droppedServer: Number(d.droppedServer), behindMs: Number(behind), ended: d.ended === 'true' };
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

  /** Plays `WINDOW_S` seconds from the start and measures the screen's thread meanwhile. */
  const measure = async (kind, throttle = 1) => {
    const { context, page, cdp } = await open(kind === 'before' ? `${APP}/measure-f14` : APP, throttle);
    if (kind === 'after') {
      await page.waitForTimeout(3000);
      await page.getByRole('button', { name: 'Stream', exact: true }).click();
      await until(async () => (await panel(page))?.drawn >= 1, 20000, 'first sweep');
    } else {
      await until(() => page.evaluate(() => typeof window.__play === 'function'), 20000, 'before page');
      await sleep(1500);
    }
    await page.evaluate(() => { window.gc && window.gc(); window.__longTasks.length = 0; });
    const m0 = await metrics(cdp);
    const frames0 = await page.evaluate(() => window.__frames);
    const drawn0 = kind === 'after' ? (await panel(page)).drawn : 0;
    const heaps = [];
    const behind = [];
    const t0 = Date.now();
    if (kind === 'after') await page.locator('[data-part="stream-play"]').click();
    else await page.evaluate(() => window.__play());
    while (Date.now() - t0 < WINDOW_S * 1000) {
      heaps.push(await page.evaluate(() => performance.memory.usedJSHeapSize));
      if (kind === 'after') {
        const p = await panel(page);
        if (Number.isFinite(p.behindMs)) behind.push(p.behindMs);
      }
      await sleep(100);
    }
    const wall = (Date.now() - t0) / 1000;
    const m1 = await metrics(cdp);
    const frames1 = await page.evaluate(() => window.__frames);
    const longTasks = await page.evaluate(() => window.__longTasks.slice());
    let handled;
    let workMs = null;
    let lagS;
    let dropped = 0;
    if (kind === 'after') {
      const p = await panel(page);
      handled = p.drawn - drawn0;
      dropped = p.dropped + p.droppedServer;
      lagS = behind.length ? median(behind.slice(-20)) / 1000 : NaN;
    } else {
      const r = await page.evaluate(() => ({ sweeps: window.__before.sweeps, work: window.__before.workMs.slice() }));
      handled = r.sweeps;
      workMs = { median: median(r.work), p95: quantile(r.work, 0.95) };
      // No drop rule: what it has not handled yet is a backlog, and it is that far behind.
      lagS = Math.max(0, wall - handled * 0.05);
    }
    let allocated = 0;
    let collections = 0;
    for (let i = 1; i < heaps.length; i += 1) {
      const d = heaps[i] - heaps[i - 1];
      if (d > 0) allocated += d;
      if (d < -2e6) collections += 1;
    }
    await context.close();
    return {
      kind, throttle, wall,
      scriptMsPerS: ((m1.ScriptDuration - m0.ScriptDuration) * 1000) / wall,
      taskMsPerS: ((m1.TaskDuration - m0.TaskDuration) * 1000) / wall,
      fps: (frames1 - frames0) / wall,
      longTasks: longTasks.length, longestMs: longTasks.length ? Math.max(...longTasks) : 0,
      handled, dropped, lagS, workMs,
      allocatedMBPerS: allocated / 1e6 / wall, collections,
    };
  };
  const line = (r) => `${r.kind.padEnd(6)} ${r.throttle}x | script ${r.scriptMsPerS.toFixed(0).padStart(4)} ms/s | tasks ${r.taskMsPerS.toFixed(0).padStart(4)} ms/s | ${r.fps.toFixed(0).padStart(3)} fps | long tasks ${String(r.longTasks).padStart(3)} (max ${r.longestMs} ms) | sweeps ${String(r.handled).padStart(3)}${r.kind === 'after' ? ` drawn, ${r.dropped} dropped` : ' handled'} | behind ${r.lagS.toFixed(2)} s | heap +${r.allocatedMBPerS.toFixed(1)} MB/s, ${r.collections} collections${r.workMs ? ` | per sweep ${r.workMs.median.toFixed(1)} ms (95%: ${r.workMs.p95.toFixed(1)})` : ''}`;

  try {
    // -------------------------------------------------------------------------------------------
    console.log(`\n[D1] before / after, alternately, ${WINDOW_S} s of playback each (screen thread; software rendering)`);
    console.log('     before = every sweep handled on the screen\'s thread the keyframe view\'s way (checks/before-page.tsx)');
    console.log('     after  = the Stream mode (worker, pooled buffers, drop rule), with its whole UI around it');
    const runs = [];
    // SKIP_AB=1 reruns only D3 to D5 (D1 and D2 take two minutes).
    if (!process.env.SKIP_AB) {
    for (const kind of ['before', 'after', 'before', 'after']) {
      const r = await measure(kind);
      runs.push(r);
      console.log(`     ${line(r)}`);
    }
    const B = runs.filter((r) => r.kind === 'before');
    const A = runs.filter((r) => r.kind === 'after');
    const avg = (xs, f) => xs.reduce((s, x) => s + f(x), 0) / xs.length;
    check('after: the screen\'s thread runs less script per second than before', avg(A, (r) => r.scriptMsPerS) < avg(B, (r) => r.scriptMsPerS), `before ${avg(B, (r) => r.scriptMsPerS).toFixed(0)} ms/s → after ${avg(A, (r) => r.scriptMsPerS).toFixed(0)} ms/s`);
    check('after: it allocates less JS memory per second on the screen\'s thread', avg(A, (r) => r.allocatedMBPerS) < avg(B, (r) => r.allocatedMBPerS), `before +${avg(B, (r) => r.allocatedMBPerS).toFixed(1)} MB/s (${avg(B, (r) => r.collections).toFixed(0)} collections in ${WINDOW_S} s) → after +${avg(A, (r) => r.allocatedMBPerS).toFixed(1)} MB/s (${avg(A, (r) => r.collections).toFixed(0)})`);
    check('after: no more long tasks than before', avg(A, (r) => r.longTasks) <= avg(B, (r) => r.longTasks), `before ${avg(B, (r) => r.longTasks).toFixed(1)} → after ${avg(A, (r) => r.longTasks).toFixed(1)}`);

    // -------------------------------------------------------------------------------------------
    console.log('\n[D2] the same with the screen\'s thread slowed 6×');
    const slowBefore = await measure('before', 6);
    console.log(`     ${line(slowBefore)}`);
    const slowAfter = await measure('after', 6);
    console.log(`     ${line(slowAfter)}`);
    check('after, slowed 6×: what is on screen stays within 0.5 s of the server\'s clock (it drops instead of queueing)', slowAfter.lagS < 0.5, `${(slowAfter.lagS * 1000).toFixed(0)} ms behind; ${slowAfter.handled} drawn, ${slowAfter.dropped} dropped`);
    check('after, slowed 6×: drawn + dropped accounts for what was sent in the window', Math.abs(slowAfter.handled + slowAfter.dropped - WINDOW_S * 20) <= 25, `${slowAfter.handled} + ${slowAfter.dropped} = ${slowAfter.handled + slowAfter.dropped} (about ${WINDOW_S * 20} sent)`);
    console.log(`     before, slowed 6×, has no drop rule: after ${WINDOW_S} s it had handled ${slowBefore.handled} of about ${WINDOW_S * 20} sweeps and was ${slowBefore.lagS.toFixed(1)} s behind`);
    }

    // -------------------------------------------------------------------------------------------
    console.log('\n[D3] drawing is held back for 6 s (what a hidden tab does: no animation frames), then comes back');
    console.log('     Simulated by holding back requestAnimationFrame. (The CDP "frozen" page state did not stop this headless');
    console.log('     page at all: first run, d_first_run.txt. A hidden tab\'s timer throttling is not simulated.)');
    {
      const { context, page } = await open(APP);
      await page.waitForTimeout(3000);
      await page.getByRole('button', { name: 'Stream', exact: true }).click();
      await until(async () => (await panel(page))?.drawn >= 1, 20000, 'first sweep');
      await page.locator('[data-part="stream-play"]').click();
      await sleep(3000);
      await page.evaluate(() => window.gc && window.gc());
      const before = await panel(page);
      const heapBefore = await page.evaluate(() => performance.memory.usedJSHeapSize);
      await page.evaluate(() => {
        window.__raf = window.requestAnimationFrame;
        window.__held = [];
        window.requestAnimationFrame = (cb) => { window.__held.push(cb); return 0; };
      });
      await sleep(6000);
      const during = await panel(page);
      await page.evaluate(() => window.gc && window.gc());
      const heapDuring = await page.evaluate(() => performance.memory.usedJSHeapSize);
      await page.evaluate(() => {
        window.requestAnimationFrame = window.__raf;
        for (const cb of window.__held) window.requestAnimationFrame(cb);
        window.__held = [];
      });
      await sleep(1500);
      const later = await panel(page);
      check('while drawing is held back nothing is drawn, and every sweep that arrives is given back and counted', during.drawn - before.drawn <= 2 && during.dropped - before.dropped >= 100, `drawn +${during.drawn - before.drawn}, dropped here +${during.dropped - before.dropped} in 6 s (120 sent)`);
      check('nothing piles up meanwhile: the screen thread\'s memory stays where it was', heapDuring - heapBefore < 3e6, `${(heapBefore / 1e6).toFixed(1)} MB → ${(heapDuring / 1e6).toFixed(1)} MB`);
      check('on coming back it shows now, not the 6 s it missed: within 0.5 s of the server\'s clock after 1.5 s', Number.isFinite(later.behindMs) && later.behindMs < 500 && (later.timeUs - before.timeUs) / 1e6 > 6.5 && later.drawn - during.drawn < 40, `${later.behindMs} ms behind; ${((later.timeUs - before.timeUs) / 1e6).toFixed(1)} s later on screen; ${later.drawn - during.drawn} sweeps drawn in the 1.5 s after`);
      await context.close();
    }

    // -------------------------------------------------------------------------------------------
    console.log('\n[D4] the recording played five times in a row (2×): memory of the screen\'s thread');
    {
      const { context, page } = await open(APP);
      await page.waitForTimeout(3000);
      await page.getByRole('button', { name: 'Stream', exact: true }).click();
      await until(async () => (await panel(page))?.drawn >= 1, 20000, 'first sweep');
      await page.getByRole('button', { name: '2×', exact: true }).click();
      const heaps = [];
      for (let i = 0; i < 5; i += 1) {
        await page.locator('[data-part="stream-play"]').click();
        // "ended" still shows the previous play for a moment: wait for this one to start first.
        await until(async () => !(await panel(page))?.ended, 5000, `start of play ${i + 1}`);
        await until(async () => (await panel(page))?.ended, 30000, `end of play ${i + 1}`);
        await sleep(300);
        await page.evaluate(() => window.gc && window.gc());
        heaps.push(await page.evaluate(() => performance.memory.usedJSHeapSize));
      }
      const mb = (b) => (b / 1e6).toFixed(1);
      check('after the fifth play the JS memory is within 10% of what it was after the first', heaps[4] <= heaps[0] * 1.1, `${heaps.map(mb).join(', ')} MB`);
      await context.close();
    }

    // -------------------------------------------------------------------------------------------
    console.log('\n[D5] an https page connecting to a server on this computer (ws://localhost)');
    {
      await startServer(9092, { REPLAY_ALLOWED_ORIGINS: 'https://example.com' });
      const context = await browser.newContext();
      const page = await context.newPage();
      let loaded = true;
      await page.goto('https://example.com', { waitUntil: 'load', timeout: 30000 }).catch(() => { loaded = false; });
      if (!loaded) {
        console.log('     could not load https://example.com (no network?) — not checked');
      } else {
        const result = await page.evaluate(() => new Promise((resolve) => {
          try {
            const ws = new WebSocket('ws://localhost:9092/replay');
            const timer = setTimeout(() => resolve('timeout'), 6000);
            ws.onopen = () => { clearTimeout(timer); ws.close(); resolve('open'); };
            ws.onerror = () => { clearTimeout(timer); resolve('error'); };
          } catch (e) {
            resolve(`threw ${e.name}`);
          }
        }));
        const refused = await page.evaluate(() => new Promise((resolve) => {
          try {
            const ws = new WebSocket('ws://localhost:9090/replay');
            const timer = setTimeout(() => resolve('timeout'), 6000);
            ws.onopen = () => { clearTimeout(timer); ws.close(); resolve('open'); };
            ws.onerror = () => { clearTimeout(timer); resolve('error'); };
          } catch (e) {
            resolve(`threw ${e.name}`);
          }
        }));
        console.log(`     from https://example.com → ws://localhost:9092 (a server that allows that origin): ${result}`);
        console.log(`     from https://example.com → ws://localhost:9090 (the default server, localhost origins only): ${refused}`);
        check('this Chromium lets an https page open ws://localhost when the server allows the page\'s origin', result === 'open', result);
        check('and the default server refuses a page that is not on its origin list', refused !== 'open', refused);
      }
      await context.close();
    }

    check('no uncaught error in any page of this run', pageErrors.length === 0, pageErrors.join(' | '));
  } finally {
    stopServers();
    await browser.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error(e);
  stopServers();
  process.exit(1);
});
