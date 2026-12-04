// 3D 화면을 가만히 둔 상태의 비용을 잰다 (F6.5 "three.js 상시 비용"의 측정 방식을 다시 돌릴 수 있게 만든 것).
//
// 무엇을 재는가 (가만히 둔 화면, 1초당):
//   - JS self ms/s      : CPU 프로파일에서 JS 함수들이 직접 쓴 시간의 합 / 측정 시간.
//                         (idle) (program) (root) (garbage collector)는 뺀다. F6.5 표의 숫자(67.7 → 15.0)가 이것이다.
//   - Scripting ms/s    : Chrome이 세는 "스크립트 실행 시간"(CDP ScriptDuration). 개발자 도구 Performance 탭의
//                         Summary에 나오는 "Scripting"과 같은 계열이라, 사람이 손으로 잰 값과 비교할 때 쓴다.
//   - shader ms/s       : three.js의 getParameters + getProgramCacheKey가 쓴 시간. F6.5에서 없앤 비용 (29.5 → 0).
//   - draw calls/frame  : three.js renderer.info.render.calls (20프레임의 가운데 값). 119 → 41.
//   - fps               : 2초 동안의 초당 프레임 수.
// 각 값은 N초 창을 R번 재서 가운데 값(괄호 안은 최소–최대)을 쓴다. 기본은 5초 × 3번 (F6.5와 같다).
//
// 앞에 할 일: 배포용 빌드를 띄워 둔다 (개발 서버는 숫자가 달라진다).
//   npm run build
//   cd apps/ai_detection_viewer_client && npx next start -p 3100
//
// 사용:
//   node docs/perf/idle-cost/measure-idle.js [--gl soft|gpu] [--runs 3] [--seconds 5]
//        [--url http://localhost:3100] [--width 1440] [--height 900] [--out result.json] [--sample-us 1000]
//   --gl soft : SwiftShader (CPU가 그림을 그림). F6.5 표의 "Software GL"이다. 기본값.
//   --gl gpu  : ANGLE/D3D11 (이 노트북에서는 내장 GPU가 잡힌다). F6.5 표의 "Hardware GL"이다.
//
// 앱 코드는 아무것도 바꾸지 않는다. three.js가 스스로 찾는 __THREE_DEVTOOLS__ 훅으로 renderer를 받아
// 그리기 호출 수를 읽을 뿐이다.
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '../../..');
const { chromium } = require(require.resolve('playwright', { paths: [REPO] }));

// ---- 인자 -------------------------------------------------------------------
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : fallback;
};
const GL = arg('gl', 'soft');
const RUNS = Number(arg('runs', 3));
const SECONDS = Number(arg('seconds', 5));
const URL = arg('url', 'http://localhost:3100');
const WIDTH = Number(arg('width', 1440));
const HEIGHT = Number(arg('height', 900));
const OUT = arg('out', null);
// CPU 프로파일의 표본 간격(마이크로초). 1000은 V8 기본값이고 F6.5도 이 값이었다.
// 100으로 좁히면 프로파일러 자신의 부담이 숫자를 부풀린다(고친 빌드에서 JS self 약 21 → 35–47, Scripting 29 → 40).
// 1000에서는 JS가 적은 화면(고친 뒤)이 창마다 ±5ms쯤 흔들린다. 흔들림을 줄이려면 간격 대신 --runs를 늘린다.
const SAMPLE_US = Number(arg('sample-us', 1000));
if (!['soft', 'gpu'].includes(GL) || !(RUNS >= 1) || !(SECONDS >= 1) || !(WIDTH > 0) || !(HEIGHT > 0) || !(SAMPLE_US > 0)) {
  console.error('사용: node measure-idle.js [--gl soft|gpu] [--runs N>=1] [--seconds N>=1] [--url URL] [--width W] [--height H] [--out file.json]');
  process.exit(1);
}
const GL_ARGS = GL === 'gpu'
  ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

// ---- 계산 -------------------------------------------------------------------
const NOT_JS = new Set(['(idle)', '(program)', '(root)', '(garbage collector)']);
const SHADER = new Set(['getParameters', 'getProgramCacheKey']);
const median = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const round1 = (x) => Math.round(x * 10) / 10;

/** CDP CPU 프로파일 → 함수별 self time(ms). 표본 i의 길이는 다음 표본까지의 간격(timeDeltas[i + 1])이다. */
function selfTimes(profile) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  const { samples, timeDeltas } = profile;
  for (let i = 0; i < samples.length; i += 1) {
    const dt = (i + 1 < timeDeltas.length ? timeDeltas[i + 1] : 0) / 1000;
    self.set(samples[i], (self.get(samples[i]) || 0) + dt);
  }
  const rows = [];
  for (const [id, ms] of self) {
    const { functionName, url, lineNumber } = byId.get(id).callFrame;
    rows.push({ name: functionName || '(anonymous)', url, line: lineNumber, ms });
  }
  return rows;
}

/** 한 번의 측정 창: 프로파일 + ScriptDuration. 1초당 값으로 돌려준다. */
async function measureWindow(cdp, page) {
  const scriptNow = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ScriptDuration').value * 1000;
  const s0 = await scriptNow();
  await cdp.send('Profiler.start');
  await page.waitForTimeout(SECONDS * 1000);
  const { profile } = await cdp.send('Profiler.stop');
  const s1 = await scriptNow();
  const wallSec = (profile.endTime - profile.startTime) / 1e6;
  const rows = selfTimes(profile);
  const js = rows.filter((r) => !NOT_JS.has(r.name));
  const sum = (rs) => rs.reduce((a, r) => a + r.ms, 0);
  // 같은 이름 + 같은 파일은 하나로 묶어 가장 비싼 함수 5개를 남긴다 (어디에 시간이 가는지 보려고).
  const merged = new Map();
  for (const r of js) {
    const key = `${r.name} ${path.basename(r.url || '') || '(native)'}`;
    merged.set(key, (merged.get(key) || 0) + r.ms);
  }
  const top = [...merged].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([fn, ms]) => ({ fn, msPerSec: round1(ms / wallSec) }));
  return {
    jsSelf: sum(js) / wallSec,
    shader: sum(js.filter((r) => SHADER.has(r.name))) / wallSec,
    scripting: (s1 - s0) / wallSec,
    top,
  };
}

// ---- 페이지 안에서 ----------------------------------------------------------
const INIT = () => {
  const hook = new EventTarget();
  window.__THREE_DEVTOOLS__ = hook;
  window.__renderers = [];
  hook.addEventListener('observe', (e) => { if (e.detail && e.detail.isWebGLRenderer) window.__renderers.push(e.detail); });
};
const DRAW_CALLS = async () => {
  const r = window.__renderers[window.__renderers.length - 1];
  if (!r) return null;
  const seen = [];
  for (let i = 0; i < 20; i += 1) { await new Promise((ok) => requestAnimationFrame(ok)); seen.push(r.info.render.calls); }
  seen.sort((a, b) => a - b);
  return seen[10];
};
const FPS = async () => {
  let n = 0; const start = performance.now();
  while (performance.now() - start < 2000) { await new Promise((ok) => requestAnimationFrame(ok)); n += 1; }
  return Math.round((n / ((performance.now() - start) / 1000)) * 10) / 10;
};
const GPU_NAME = () => {
  const c = document.querySelector('section[aria-label="3D view"] canvas');
  const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
  const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
};

// ---- 실행 -------------------------------------------------------------------
(async () => {
  try {
    const res = await fetch(URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (e) {
    console.error(`${URL} 에 연결할 수 없다 (${e.message}).\n먼저 배포용 빌드를 띄운다:\n  npm run build\n  cd apps/ai_detection_viewer_client && npx next start -p 3100`);
    process.exit(1);
  }

  const browser = await chromium.launch({ args: GL_ARGS });
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT } });
  await context.addInitScript(INIT);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: SAMPLE_US });

  await page.goto(URL, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
  await page.waitForTimeout(3000);

  const gpu = await page.evaluate(GPU_NAME).catch(() => 'unreadable');
  const objects = await page.locator('section[aria-label="Objects"] li').count();
  const started = new Date();
  const kst = new Date(started.getTime() + 9 * 3600e3).toISOString().replace('T', ' ').slice(0, 16) + ' KST';
  console.log(`# 가만히 둔 3D 화면의 비용 · ${kst}`);
  console.log(`  ${URL} · ${WIDTH}×${HEIGHT} · GL=${GL} (${gpu}) · 목록의 물체 ${objects}개 · ${SECONDS}초 × ${RUNS}번, 가운데 값 (최소–최대)\n`);

  const cases = [];
  for (const which of ['선택 없음', '박스 하나 선택']) {
    if (which === '박스 하나 선택') {
      await page.locator('section[aria-label="Objects"] li').first().click();
    }
    // 마우스를 구석으로 치우고 화면이 가라앉을 때까지 기다린다.
    await page.mouse.move(0, 0);
    await page.waitForTimeout(1500);
    const windows = [];
    for (let i = 0; i < RUNS; i += 1) windows.push(await measureWindow(cdp, page));
    const drawCalls = await page.evaluate(DRAW_CALLS);
    const fps = await page.evaluate(FPS);
    const stat = (key) => {
      const xs = windows.map((w) => w[key]);
      return { median: round1(median(xs)), min: round1(Math.min(...xs)), max: round1(Math.max(...xs)) };
    };
    // 가장 비싼 함수 목록은 JS self가 가운데 값이었던 창의 것을 쓴다.
    const mid = windows.slice().sort((a, b) => a.jsSelf - b.jsSelf)[Math.floor(windows.length / 2)];
    cases.push({ case: which, jsSelf: stat('jsSelf'), scripting: stat('scripting'), shader: stat('shader'), drawCalls, fps, top: mid.top });
  }

  const cell = (s) => `${s.median} (${s.min}–${s.max})`;
  const rows = [['경우', 'JS self ms/s', 'Scripting ms/s', 'shader ms/s', 'draw calls', 'fps'],
    ...cases.map((c) => [c.case, cell(c.jsSelf), cell(c.scripting), cell(c.shader), String(c.drawCalls), String(c.fps)])];
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => [...r[i]].length)));
  for (const r of rows) console.log('  ' + r.map((v, i) => v + ' '.repeat(widths[i] - [...v].length)).join('  │  '));
  for (const c of cases) {
    console.log(`\n  [${c.case}] JS self time이 큰 함수 5개 (ms/s):`);
    for (const t of c.top) console.log(`    ${String(t.msPerSec).padStart(6)}  ${t.fn}`);
  }
  if (errors.length) console.log(`\n  페이지 오류 ${errors.length}개: ${errors.slice(0, 3).join(' | ')}`);

  if (OUT) {
    const result = { measuredAt: started.toISOString(), url: URL, viewport: [WIDTH, HEIGHT], gl: GL, gpu, objects, seconds: SECONDS, runs: RUNS, cases, pageErrors: errors };
    fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
    console.log(`\n  저장: ${path.resolve(OUT)}`);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
