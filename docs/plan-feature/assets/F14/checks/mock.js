// F14 step C — the mockup: the proposed Stream mode drawn INTO the real app (production build),
// and the top bar measured with a fourth mode button at five widths.
//
// Nothing here is implemented. The script opens the real app, rewrites parts of the DOM with
// inline-styled elements, and takes screenshots. The 3D picture inside the mockups is the
// keyframe view's (about 5,400 points); the real stream shows about 34,700 points per sweep.
//
// Run (repository root; production build on :3100):
//   node docs/plan-feature/assets/F14/checks/mock.js "$(pwd)" docs/plan-feature/assets/F14/2026-12-08_mockup
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2] || process.cwd();
const out = path.resolve(root, process.argv[3] || 'docs/plan-feature/assets/F14/2026-12-08_mockup');
const { chromium } = require(path.join(root, 'node_modules/playwright'));
const APP = process.env.CHECK_APP || 'http://localhost:3100';
fs.mkdirSync(out, { recursive: true });

const lines = [];
const log = (s) => { console.log(s); lines.push(s); };

async function openApp(browser, width, height, mode) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR' });
  const page = await context.newPage();
  await page.goto(APP, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForTimeout(4500);
  if (mode !== 'Review') {
    await page.getByRole('button', { name: mode, exact: true }).click();
    await page.waitForTimeout(2000);
  }
  return { context, page };
}

/** Adds a fourth mode button (a copy of an existing one). Returns the header's height before and after. */
async function addStreamButton(page, active) {
  return page.evaluate((isActive) => {
    const header = document.querySelector('header');
    const before = Math.round(header.getBoundingClientRect().height);
    const group = header.querySelector('[aria-label="Mode"]');
    const buttons = [...group.querySelectorAll('button')];
    const on = buttons.find((b) => b.getAttribute('aria-pressed') === 'true');
    const off = buttons.find((b) => b.getAttribute('aria-pressed') !== 'true');
    const stream = (isActive ? on : off).cloneNode(true);
    stream.textContent = 'Stream';
    stream.title = '녹화한 주행을 서버가 원래 속도로 보내고, 받는 대로 그립니다';
    if (isActive) on.className = off.className;
    group.appendChild(stream);
    const after = Math.round(header.getBoundingClientRect().height);
    return { before, after, groupWidth: Math.round(group.getBoundingClientRect().width), buttonWidth: Math.round(stream.getBoundingClientRect().width) };
  }, active);
}

/** Rewrites the Explore screen into the proposed Stream screen. `state`: playing | between | noServer | reconnecting */
async function drawStream(page, state) {
  await page.evaluate((s) => {
    const C = { panel: '#18181b', line: '#27272a', text: '#e4e4e7', dim: '#a1a1aa', faint: '#71717a', sky: '#38bdf8', ok: '#34d399', warn: '#fbbf24', bad: '#f87171' };
    const font = 'font-family: inherit;';
    const mono = 'font-variant-numeric: tabular-nums;';
    const chip = (color, text) => `<span style="display:inline-flex;align-items:center;gap:6px;border:1px solid ${color}55;background:${color}14;color:${color};border-radius:6px;padding:2px 8px;font-size:11px;white-space:nowrap">${text}</span>`;
    const label = (t) => `<span style="font-size:10px;letter-spacing:.08em;color:${C.faint};font-weight:600">${t}</span>`;
    const noServer = s === 'noServer';

    // --- top bar, right side: the connection --------------------------------------------------
    const header = document.querySelector('header');
    const right = header.children[1];
    right.innerHTML =
      s === 'noServer' ? chip(C.bad, '● 재생 서버에 연결할 수 없습니다 · 4초 뒤 다시 (3번째)')
      : s === 'reconnecting' ? chip(C.warn, '● 연결이 끊겼습니다 · 2초 뒤 다시 (2번째)')
      : chip(C.ok, '● Server · localhost:9090');

    // --- the row under the top bar ------------------------------------------------------------
    const findRow = [...document.querySelectorAll('div,section')].find((e) => /^find frames where/i.test((e.textContent || '').trim()) && e.getBoundingClientRect().height < 60 && e.getBoundingClientRect().width > 800);
    if (findRow) {
      findRow.innerHTML = `<div style="display:flex;align-items:center;gap:14px;width:100%;${font}">
        ${label('STREAM')}
        <span style="font-size:12px;color:${C.text}">scene-0916</span>
        <span style="font-size:12px;color:${C.dim};${mono}">19.90 s · LiDAR 20 Hz · camera 12 Hz · labels 2 Hz</span>
        <span style="flex:1"></span>
        ${chip(C.sky, 'RECORDED DRIVE')}
        <span style="font-size:12px;color:${C.dim}">녹화한 주행을 원래 속도로 다시 보내는 화면입니다. 달리는 차의 실시간 데이터가 아닙니다.</span>
      </div>`;
    }

    // --- left pane: the stream's numbers ------------------------------------------------------
    const left = document.querySelector('section[aria-label="Objects"]');
    const row = (name, value, note = '', color = C.text) => `<div style="display:flex;justify-content:space-between;align-items:baseline;padding:5px 12px;border-bottom:1px solid ${C.line}">
        <span style="font-size:12px;color:${C.dim}">${name}</span>
        <span style="font-size:12px;color:${color};${mono}">${value}<span style="color:${C.faint};margin-left:6px;font-size:11px">${note}</span></span></div>`;
    const gone = s === 'reconnecting';
    left.innerHTML = `<div style="height:100%;display:flex;flex-direction:column;background:${C.panel};border:1px solid ${C.line};border-radius:8px;overflow:hidden;${font}">
      <div style="padding:8px 12px;border-bottom:1px solid ${C.line};display:flex;justify-content:space-between">${label('STREAM')}<span style="font-size:11px;color:${C.faint}">지난 1초</span></div>
      ${noServer ? `<div style="padding:14px 12px;font-size:12px;color:${C.faint};line-height:1.6">연결되면 여기에 받은 수, 버린 수, 늦음이 보입니다.</div>` : `
      ${row('Received', gone ? '0.0 /s' : '20.0 /s', gone ? '' : '4.2 MB/s', gone ? C.warn : C.text)}
      ${row('Drawn', gone ? '0.0 /s' : '20.0 /s')}
      ${row('Dropped here', '0', '화면이 못 따라가 버린 수')}
      ${row('Dropped by server', '0', '연결이 느려 버린 수')}
      ${row('Behind', gone ? '—' : '38 ms', '서버 시계보다')}
      ${row('Photo', gone ? '—' : '−12 ms', 'LiDAR보다 먼저 찍힘')}
      ${row('Point buffers', '3 × 0.6 MB', '고정')}
      ${row('Reconnects', gone ? '1' : '0')}
      <div style="padding:10px 12px 4px">${label('BOXES')}</div>
      <div style="padding:2px 12px;font-size:12px;color:${C.text};display:flex;gap:8px;align-items:center"><span style="display:inline-block;width:22px;border-top:2px solid ${C.text}"></span> measured <span style="color:${C.faint}">라벨이 있는 순간 (초당 2번)</span></div>
      <div style="padding:2px 12px;font-size:12px;color:${C.text};display:flex;gap:8px;align-items:center"><span style="display:inline-block;width:22px;border-top:2px dashed ${C.warn}"></span> interpolated <span style="color:${C.faint}">두 라벨 사이를 채운 값</span></div>
      <div style="padding:8px 12px;font-size:11px;color:${C.faint};line-height:1.55">이 화면에서는 검수, 평가, 박스 수정을 하지 않습니다. 라벨이 키프레임에만 있기 때문입니다.</div>`}
    </div>`;

    // --- 3D cell: tags -------------------------------------------------------------------------
    const view = document.querySelector('section[aria-label="3D view"]');
    const firstTag = [...view.querySelectorAll('span,div')].find((e) => /MEASURED 3D/i.test(e.textContent || '') && e.childElementCount === 0);
    if (firstTag) firstTag.textContent = 'LIDAR · 20 HZ · RECORDED DRIVE';
    const tagHost = document.createElement('div');
    tagHost.style.cssText = 'position:absolute;left:8px;top:36px;z-index:5;display:flex;gap:6px';
    tagHost.innerHTML = s === 'playing' || s === 'reconnecting'
      ? `<span style="font-size:10px;letter-spacing:.06em;font-weight:600;padding:3px 8px;border-radius:6px;background:#451a03cc;border:1px solid ${C.warn}66;color:${C.warn}">BOXES · INTERPOLATED BETWEEN 2 HZ LABELS</span>`
      : s === 'between'
        ? `<span style="font-size:10px;letter-spacing:.06em;font-weight:600;padding:3px 8px;border-radius:6px;background:#451a03cc;border:1px solid ${C.warn}66;color:${C.warn}">BOXES · INTERPOLATED · 7.00 s → 7.50 s 사이의 0.35</span>`
        : '';
    view.style.position = 'relative';
    view.appendChild(tagHost);
    if (noServer) {
      const cover = document.createElement('div');
      cover.style.cssText = `position:absolute;inset:0;z-index:6;background:#09090bf2;display:flex;align-items:center;justify-content:center;border-radius:8px;border:1px solid ${C.line}`;
      cover.innerHTML = `<div style="max-width:520px;${font}">
        <div style="font-size:15px;color:${C.text};font-weight:600;margin-bottom:8px">재생 서버에 연결할 수 없습니다</div>
        <div style="font-size:12.5px;color:${C.dim};line-height:1.7">Stream은 녹화한 주행을 보내 주는 서버가 있어야 동작합니다. 이 사이트에는 서버가 올라가 있지 않습니다. 내 컴퓨터에서 서버를 켜면 이 화면이 스스로 연결합니다.</div>
        <pre style="margin:12px 0;padding:10px 12px;background:#18181b;border:1px solid ${C.line};border-radius:6px;font-size:12px;color:${C.text};line-height:1.6">python scripts/prep_replay.py --scenes scene-0916
cd apps/replay_server
./gradlew bootRun</pre>
        <div style="display:flex;gap:10px;align-items:center">
          <span style="font-size:12px;color:${C.sky};border:1px solid ${C.sky}55;border-radius:6px;padding:4px 10px">▶ 시연 영상 보기</span>
          <span style="font-size:12px;color:${C.sky}">서버 켜는 법 (가이드)</span>
          <span style="font-size:12px;color:${C.faint}">ws://localhost:9090/replay · 4초 뒤 다시 시도</span>
        </div></div>`;
      view.appendChild(cover);
    }

    // --- camera cell: no 2D boxes, the time offset; the six-camera strip is gone ---------------
    const cam = document.querySelector('section[aria-label="Camera image"]');
    cam.querySelectorAll('svg rect, svg polygon, svg polyline, svg path, svg line, svg text, svg g > rect').forEach((e) => { e.style.display = 'none'; });
    const camTag = [...cam.querySelectorAll('span,div')].find((e) => /^CAM_FRONT$/.test((e.textContent || '').trim()) && e.childElementCount === 0);
    if (camTag) camTag.textContent = noServer ? 'CAM_FRONT' : 'CAM_FRONT · photo −12 ms';
    cam.querySelectorAll('button').forEach((b) => { if (/^(full|zoom)$/i.test((b.textContent || '').trim())) b.parentElement.style.display = 'none'; });
    const strip = document.querySelector('section[aria-label="Camera thumbnails"]');
    if (strip) strip.style.display = 'none';
    if (noServer) cam.style.opacity = '0.25';

    // --- details pane -----------------------------------------------------------------------------
    const details = document.querySelector('section[aria-label="Details"]');
    const kv = (k, v, color = C.text) => `<div style="display:flex;justify-content:space-between;padding:4px 12px"><span style="font-size:12px;color:${C.dim}">${k}</span><span style="font-size:12px;color:${color};${mono}">${v}</span></div>`;
    details.innerHTML = `<div style="height:100%;background:${C.panel};border:1px solid ${C.line};border-radius:8px;overflow:hidden;${font}">
      <div style="padding:8px 12px;border-bottom:1px solid ${C.line}">${label('SELECTED')}</div>
      ${noServer ? `<div style="padding:12px;font-size:12px;color:${C.faint}">—</div>` : s === 'between' ? `
      ${kv('Object', '8a26f7 · bus')}
      ${kv('Distance', '17.4 m')}
      ${kv('Box', 'interpolated', C.warn)}
      <div style="padding:6px 12px;font-size:11.5px;color:${C.dim};line-height:1.6">이 순간(7.175 s)에는 라벨이 없습니다. 7.00 s와 7.50 s의 라벨 사이를 직선으로 채운 값입니다.</div>
      <div style="padding:2px 12px"><span style="font-size:12px;color:${C.sky};border:1px solid ${C.sky}55;border-radius:6px;padding:3px 9px">◂ 7.00 s의 라벨로</span> <span style="font-size:12px;color:${C.sky};border:1px solid ${C.sky}55;border-radius:6px;padding:3px 9px;margin-left:6px">Review에서 이 프레임 열기</span></div>` : `
      <div style="padding:12px;font-size:12px;color:${C.faint};line-height:1.6">3D 화면에서 박스를 누르면 여기에 정보가 보입니다. 고른 물체는 다른 모드로 가도 그대로입니다.</div>`}
    </div>`;

    // --- bottom: the time bar --------------------------------------------------------------------
    const frames = document.querySelector('section[aria-label="Frames"]');
    const at = s === 'between' ? 7.175 : s === 'noServer' ? 0 : 7.35;
    const pct = (at / 19.9) * 100;
    const ticks = Array.from({ length: 41 }, (_, i) => `<span style="position:absolute;left:${((i * 0.4975) / 19.9) * 100}%;top:0;bottom:0;width:1px;background:${C.faint}"></span>`).join('');
    const btn = (t, on = false) => `<span style="font-size:12px;padding:5px 10px;border-radius:6px;border:1px solid ${on ? C.sky + '88' : C.line};background:${on ? C.sky + '22' : 'transparent'};color:${on ? C.sky : C.dim};white-space:nowrap">${t}</span>`;
    frames.innerHTML = `<div style="height:100%;background:${C.panel};border:1px solid ${C.line};border-radius:8px;display:flex;align-items:center;gap:14px;padding:0 14px;${font};opacity:${noServer ? 0.35 : 1}">
      <div style="display:flex;flex-direction:column;gap:6px">
        <div style="display:flex;gap:8px;align-items:center">${label('SCENE')}<span style="font-size:12px;color:${C.text};border:1px solid ${C.line};border-radius:6px;padding:3px 8px">scene-0916 ▾</span></div>
        <div style="display:flex;gap:6px">${btn(s === 'between' || noServer ? '▶ Play' : '❙❙ Pause', true)}${btn('0.5×')}${btn('1×', true)}${btn('2×')}</div>
      </div>
      <div style="flex:1;display:flex;flex-direction:column;gap:6px">
        <div style="position:relative;height:26px;border-radius:5px;background:#27272a;overflow:hidden">
          <span style="position:absolute;left:0;top:0;bottom:0;width:${pct}%;background:${C.sky}33"></span>
          ${ticks}
          <span style="position:absolute;left:${pct}%;top:-2px;bottom:-2px;width:2px;background:${C.sky}"></span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:11px;color:${C.faint};${mono}">
          <span>0 s</span><span>5</span><span>10</span><span>15</span><span>19.9 s</span>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;min-width:150px">
        <span style="font-size:14px;color:${C.text};${mono}">${at.toFixed(3).padStart(6, '0')} <span style="color:${C.faint}">/ 19.900 s</span></span>
        <span style="font-size:11px;color:${C.faint}">│ 라벨이 있는 순간 41개</span>
      </div>
    </div>`;
  }, state);
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // --- 1. the top bar with a fourth button ------------------------------------------------------
  log('Top bar height with a fourth mode button "Stream" (44 px = one line; more = it wrapped)');
  log('default state of each mode, Korean browser. NOT measured: the longest Review bar (many reviewed + edits + NOT SAVED),');
  log('which already wraps at 1400 px without the button (F13).');
  log('width | mode     | now | with Stream | mode group width | Stream button');
  // SKIP_BAR=1 retakes only the screenshots (the measurement above the table is kept in mock.txt).
  for (const width of process.env.SKIP_BAR ? [] : [1024, 1152, 1280, 1400, 1536]) {
    for (const mode of ['Explore', 'Review', 'Evaluate']) {
      const { context, page } = await openApp(browser, width, 700, mode);
      const m = await addStreamButton(page, false);
      log(`${String(width).padStart(5)} | ${mode.padEnd(8)} | ${String(m.before).padStart(3)} | ${String(m.after).padStart(11)} | ${String(m.groupWidth).padStart(16)} | ${m.buttonWidth} px`);
      if (mode === 'Review') await page.locator('header').screenshot({ path: path.join(out, `bar_review_${width}.png`) });
      await context.close();
    }
  }

  // --- 2. the Stream screen ----------------------------------------------------------------------
  const shots = [
    ['now_explore_1536x700', 1536, 700, null],
    ['stream_playing_1536x700', 1536, 700, 'playing'],
    ['stream_between_1536x700', 1536, 700, 'between'],
    ['stream_reconnecting_1536x700', 1536, 700, 'reconnecting'],
    ['stream_noserver_1536x700', 1536, 700, 'noServer'],
    ['stream_playing_1280x720', 1280, 720, 'playing'],
    ['stream_playing_1024x768', 1024, 768, 'playing'],
  ];
  for (const [name, width, height, state] of shots) {
    const { context, page } = await openApp(browser, width, height, 'Explore');
    if (state) {
      const m = await addStreamButton(page, true);
      await drawStream(page, state);
      await page.waitForTimeout(400);
      const scroll = await page.evaluate(() => document.documentElement.scrollHeight > document.documentElement.clientHeight);
      log(`${name}: top bar ${m.after} px, page scroll: ${scroll}`);
    }
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    await context.close();
  }

  await browser.close();
  if (!process.env.SKIP_BAR) fs.writeFileSync(path.join(out, 'mock.txt'), lines.join('\n') + '\n');
})().catch((e) => { console.error(e); process.exit(1); });
