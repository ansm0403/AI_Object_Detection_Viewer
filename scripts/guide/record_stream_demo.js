// (F14) Records the screen recording that the Stream mode's "no replay server" notice links to:
// apps/ai_detection_viewer_client/public/demo/stream.webm (about 25 s, 1280×720, Korean screen).
//
// usage (repo root; a production build on :3100 and the replay server on :9090 with the bundle of
// scene-0916 — see scripts/guide/README.md):
//   node scripts/guide/record_stream_demo.js "$(pwd)"
//
// GUIDE_GL=gpu draws with this computer's graphics card (default: software rendering). The
// recorder takes about 25 pictures a second, so the video is a little less smooth than the screen. It shows a recorded drive being
// replayed, not a car driving now — the screen says RECORDED DRIVE throughout.
const fs = require('fs');
const path = require('path');

const repo = path.resolve(process.argv[2] || '.');
const { chromium } = require(path.join(repo, 'node_modules/playwright'));
const URL = process.env.GUIDE_URL || 'http://localhost:3100';
const OUT = path.join(repo, 'apps/ai_detection_viewer_client/public/demo/stream.webm');
const SIZE = { width: 1280, height: 720 };
const PANEL = '[data-part="stream-panel"]';

(async () => {
  const up = await fetch('http://localhost:9090/api/scenes').then((r) => r.ok, () => false);
  if (!up) throw new Error('the replay server is not on :9090');

  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'stream-demo-'));
  const browser = await chromium.launch({ args: process.env.GUIDE_GL === 'gpu' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: SIZE, locale: 'ko-KR', recordVideo: { dir: tmp, size: SIZE } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const panel = () => page.evaluate((sel) => ({ ...(document.querySelector(sel)?.dataset ?? {}) }), PANEL);
  const until = async (fn, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await fn()) return true;
      await page.waitForTimeout(100);
    }
    return false;
  };

  // Review: pick a box. It stays picked in Stream (one selection for the whole app).
  await page.goto(URL, { waitUntil: 'networkidle' });
  const row = page.locator('section[aria-label="Objects"] span.font-mono').first();
  await row.waitFor({ timeout: 20000 });
  await page.waitForTimeout(1200);
  await row.click();
  await page.waitForTimeout(1000);

  // Stream: the first moment, then play.
  await page.locator('[data-mode="stream"]').click();
  if (!(await until(async () => Number((await panel()).drawnTotal) >= 1, 15000))) throw new Error('nothing was drawn');
  await page.waitForTimeout(1500);
  await page.locator('[data-part="stream-play"]').click();
  await page.waitForTimeout(3500);

  // Turn the view while it plays.
  const view = await page.locator('section[aria-label="3D view"] canvas').boundingBox();
  const cx = view.x + view.width / 2;
  const cy = view.y + view.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 40; i += 1) {
    await page.mouse.move(cx - i * 4, cy - i * 0.6);
    await page.waitForTimeout(50);
  }
  await page.mouse.up();
  await page.mouse.move(SIZE.width - 40, 12);
  await page.waitForTimeout(4500);

  // Stop between two labels: the boxes are filled-in values (dashed), and the screen says so.
  await page.locator('[data-part="stream-play"]').click();
  await page.waitForTimeout(500);
  const track = await page.locator('[data-part="stream-track"]').boundingBox();
  await page.mouse.click(track.x + track.width * 0.105, track.y + track.height / 2);
  await page.mouse.move(SIZE.width - 40, 12);
  await page.waitForTimeout(2800);
  const between = (await panel()).boxSource;
  // … and one button goes to the nearest label before it.
  await page.locator('[data-part="stream-to-label"]').click();
  await page.waitForTimeout(2200);
  const atLabel = (await panel()).boxSource;

  // Twice as fast for a moment.
  await page.getByRole('button', { name: '2×', exact: true }).click();
  await page.locator('[data-part="stream-play"]').click();
  await page.waitForTimeout(3200);
  await page.locator('[data-part="stream-play"]').click();
  await page.waitForTimeout(700);

  const video = page.video();
  await context.close();
  await browser.close();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.copyFileSync(await video.path(), OUT);
  fs.rmSync(tmp, { recursive: true, force: true });
  const ok = between === 'interpolated' && atLabel === 'measured' && errors.length === 0;
  console.log(`${ok ? 'ok' : 'CHECK'}: between labels = ${between}, after the button = ${atLabel}, page errors = ${errors.length}`);
  console.log(`${path.relative(repo, OUT)}  ${(fs.statSync(OUT).size / 1e6).toFixed(2)} MB`);
  process.exit(ok ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
