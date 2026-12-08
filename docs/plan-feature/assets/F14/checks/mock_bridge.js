// F14 follow-up — a mockup, nothing here is implemented: a button that carries the MOMENT from
// Review to Stream and back ("see this moment in Stream" / "see it in Review"). Selection already
// crosses the modes; the time does not (Stream always opens at 0 s).
//
// The script opens the real app (production build), goes to frame 9 with a box selected, and draws
// the button INTO the page with inline styles. Three places are drawn so they can be compared:
//   A  on the 3D view, left of "Reset view"  (the user's idea; recommended)
//   B  on the 3D view, bottom centre
//   C  in the row under the views, after "First frame"
//
// Run (repository root; production build on :3100, replay server on :9090 for the Stream side):
//   node docs/plan-feature/assets/F14/checks/mock_bridge.js "$(pwd)" docs/plan-feature/assets/F14/2026-12-08_mockup_bridge
// CHECK_GL=gpu draws with the graphics card (see c.js).
const fs = require('node:fs');
const path = require('node:path');

const root = process.argv[2] || process.cwd();
const out = path.resolve(root, process.argv[3] || 'docs/plan-feature/assets/F14/2026-12-08_mockup_bridge');
const { chromium } = require(path.join(root, 'node_modules/playwright'));
const APP = process.env.CHECK_APP || 'http://localhost:3100';
const GL = process.env.CHECK_GL === 'gpu' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
fs.mkdirSync(out, { recursive: true });

const lines = [];
const log = (s) => { console.log(s); lines.push(s); };
const VIEW = 'section[aria-label="3D view"]';
const WAVES = '<svg width="13" height="12" viewBox="0 0 13 12" aria-hidden="true"><path d="M1 4c2-2.4 3.5 2.4 5.5 0s3.5-2.4 5.5 0M1 8.4c2-2.4 3.5 2.4 5.5 0s3.5-2.4 5.5 0" stroke="currentColor" fill="none" stroke-width="1.3" stroke-linecap="round"/></svg>';

async function openReview(browser, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR' });
  const page = await context.newPage();
  await page.goto(APP, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForTimeout(3500);
  await page.locator('button[aria-label^="Frame 9:"]').click();
  await page.waitForTimeout(1500);
  await page.locator('section[aria-label="Objects"] li').first().click();
  await page.waitForTimeout(1200);
  await page.mouse.move(width - 30, 12);
  return { context, page };
}

/** Draws the button. `where`: 'A' | 'B' | 'C'. Returns measured rectangles (page pixels). */
function draw(page, where, label, iconOnly, back) {
  return page.evaluate(({ where, label, iconOnly, back, VIEW, WAVES }) => {
    document.querySelectorAll('[data-mock]').forEach((e) => e.remove());
    const view = document.querySelector(VIEW);
    const reset = view.querySelector('button[aria-label="Reset view"]');
    const host = reset.parentElement;
    const h = host.getBoundingClientRect();
    const r = reset.getBoundingClientRect();
    const b = document.createElement('button');
    b.setAttribute('data-mock', where);
    const arrow = back ? '<span aria-hidden="true">◂</span>' : '';
    b.innerHTML = `${arrow}${back ? '' : WAVES}${iconOnly ? '' : `<span>${label}</span>`}`;
    const pill = 'display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 8px;border-radius:6px;font-size:11px;line-height:1;white-space:nowrap;color:#bae6fd;background:rgba(24,24,27,.88);box-shadow:inset 0 0 0 1px rgba(56,189,248,.5);z-index:10;';
    if (where === 'A') {
      b.style.cssText = `${pill}position:absolute;top:8px;right:${Math.round(h.right - r.left + 6)}px;`;
      host.appendChild(b);
    } else if (where === 'B') {
      b.style.cssText = `${pill}position:absolute;bottom:8px;left:50%;transform:translateX(-50%);height:26px;padding:0 10px;font-size:11.5px;`;
      host.appendChild(b);
    } else {
      const first = document.querySelector('button[aria-label="Reset to first frame"]');
      b.className = first.className;
      b.style.cssText = 'margin-left:8px;color:#bae6fd;box-shadow:inset 0 0 0 1px rgba(56,189,248,.5);white-space:nowrap;';
      first.insertAdjacentElement('afterend', b);
    }
    const box = (e) => { const q = e.getBoundingClientRect(); return { left: Math.round(q.left), right: Math.round(q.right), top: Math.round(q.top), bottom: Math.round(q.bottom), width: Math.round(q.width) }; };
    const tag = [...host.querySelectorAll('*')].find((e) => /LIDAR/.test(e.textContent || '') && e.children.length === 0 || (e.getAttribute && e.getAttribute('data-part') === 'view-label'));
    const header = document.querySelector('header');
    return {
      view: box(host),
      button: box(b),
      reset: box(reset),
      nameTagRight: tag ? box(tag.closest('div') || tag).right : null,
      topBar: Math.round(header.getBoundingClientRect().height),
      pageScroll: document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1,
    };
  }, { where, label, iconOnly, back, VIEW, WAVES });
}

const shot = (page, name) => page.screenshot({ path: path.join(out, name), type: 'jpeg', quality: 90 });

(async () => {
  const browser = await chromium.launch({ args: GL });

  // ---- Review, 1536x700 (the user's window): the three places -----------------------------------
  {
    const { context, page } = await openReview(browser, 1536, 700);
    await shot(page, 'now_review_frame9_1536x700.jpg');
    for (const [where, file] of [['A', 'bridge_A_review_1536x700.jpg'], ['B', 'bridge_B_review_1536x700.jpg'], ['C', 'bridge_C_review_1536x700.jpg']]) {
      const m = await draw(page, where, '스트리밍으로 보기', false, false);
      log(`${where} · Review 1536x700: button ${m.button.width}px wide at x ${m.button.left}–${m.button.right}; "Reset view" at x ${m.reset.left}–${m.reset.right}; 3D view x ${m.view.left}–${m.view.right}; top bar ${m.topBar}px; page scroll ${m.pageScroll}`);
      await shot(page, file);
    }
    await context.close();
  }

  // ---- Review, narrower windows: place A ---------------------------------------------------------
  for (const [w, h] of [[1280, 720], [1024, 768]]) {
    const { context, page } = await openReview(browser, w, h);
    const iconOnly = w < 1280;
    const m = await draw(page, 'A', '스트리밍으로 보기', iconOnly, false);
    log(`A · Review ${w}x${h}${iconOnly ? ' (icon only, like "Reset view" below 1280px)' : ''}: button ${m.button.width}px at x ${m.button.left}–${m.button.right}; 3D view ${m.view.width}px wide (x ${m.view.left}–${m.view.right}); page scroll ${m.pageScroll}`);
    await shot(page, `bridge_A_review_${w}x${h}.jpg`);
    // (The practice set has the longest name tag, but Stream is switched off in practice, so the
    // button is not offered there.)
    await context.close();
  }

  // ---- Stream, 1536x700: the way back, in the same place ---------------------------------------
  {
    const { context, page } = await openReview(browser, 1536, 700);
    await page.locator('[data-mode="stream"]').click();
    const up = await page.waitForFunction(() => Number(document.querySelector('[data-part="stream-panel"]')?.dataset.drawnTotal) >= 1, null, { timeout: 15000 }).then(() => true, () => false);
    if (up) {
      const track = await page.locator('[data-part="stream-track"]').boundingBox();
      // Frame 9 of Review is the label at 3.90 s. Land near it, then on it (the built button would
      // seek there directly): the boxes are then the labels themselves, drawn solid.
      await page.mouse.click(track.x + track.width * (3.95 / 19.9), track.y + track.height / 2);
      await page.waitForTimeout(1200);
      const toLabel = page.locator('[data-part="stream-to-label"]');
      if (await toLabel.count()) { await toLabel.click(); await page.waitForTimeout(1200); }
      await page.mouse.move(1500, 12);
      const m = await draw(page, 'A', '검수에서 보기', false, true);
      log(`A · Stream 1536x700 (the way back): button ${m.button.width}px at x ${m.button.left}–${m.button.right}; page scroll ${m.pageScroll}`);
      await shot(page, 'bridge_A_stream_1536x700.jpg');
    } else {
      log('A · Stream: no replay server on :9090 — the Stream side was not drawn');
    }
    await context.close();
  }

  await browser.close();
  fs.writeFileSync(path.join(out, 'mock_bridge.txt'), lines.join('\n') + '\n');
})().catch((e) => { console.error(e); process.exit(1); });
