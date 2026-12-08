// COCO hidden (2026-11-29): the top bar no longer offers COCO. Drives the real app
// (production build on :3100) and prints PASS / FAIL.
//   usage: node hide.js <repoRoot> <outDir>
const repo = process.argv[2];
const OUT = process.argv[3];
const fs = require('fs');
const path = require('path');
const { chromium } = require(repo + '/node_modules/playwright');
const URL = process.env.CHECK_URL || 'http://localhost:3100';
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });

const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`);
};
const VIEW3D = 'section[aria-label="3D view"]';
const NAME = 'header span[title="Dataset"]';

/** Everything the bar says about the dataset, and whether the bar is one line. */
const bar = (page) =>
  page.evaluate((NAME) => {
    const header = document.querySelector('header');
    const slot = header.parentElement.getBoundingClientRect();
    let bottom = 0;
    for (const el of header.querySelectorAll('*')) {
      const b = el.getBoundingClientRect();
      if (b.width > 0) bottom = Math.max(bottom, b.bottom);
    }
    const name = document.querySelector(NAME);
    const nameBox = name ? name.getBoundingClientRect() : null;
    const title = [...header.querySelectorAll('span')].find((s) => s.textContent.trim() === 'AI Detection Viewer');
    const titleBox = title ? title.getBoundingClientRect() : null;
    const badge = [...header.querySelectorAll('span')].find((s) => /^(measured|estimated|practice)/i.test(s.innerText.trim()) && s.className.includes('ring-1'));
    const badgeBox = badge ? badge.getBoundingClientRect() : null;
    const d = document.documentElement;
    return {
      cocoButtons: [...document.querySelectorAll('button')].filter((b) => /coco/i.test(b.innerText) || /coco/i.test(b.getAttribute('aria-label') || '')).length,
      cocoText: /coco/i.test(document.body.innerText),
      switchers: document.querySelectorAll('[role="group"][aria-label="Dataset"]').length,
      name: name ? name.innerText : null,
      nameTag: name ? name.tagName : null,
      nameCut: name ? name.scrollWidth > name.clientWidth + 1 : null,
      nameVisible: nameBox ? nameBox.width > 0 && nameBox.left >= 0 && nameBox.right <= d.clientWidth : false,
      titleShown: titleBox ? titleBox.width > 0 : false,
      // order on the line: [app name] name badge
      afterTitle: titleBox && titleBox.width > 0 && nameBox ? nameBox.left >= titleBox.right : null,
      beforeBadge: badgeBox && nameBox ? nameBox.right <= badgeBox.left : null,
      gapToBadge: badgeBox && nameBox ? Math.round(badgeBox.left - nameBox.right) : null,
      badge: badge ? badge.innerText.trim() : null,
      oneLine: bottom <= slot.bottom + 0.5,
      pageScroll: d.scrollWidth > d.clientWidth || d.scrollHeight > d.clientHeight,
      sideScroll: d.scrollWidth > d.clientWidth,
    };
  }, NAME);
const hidden = (b) => b.cocoButtons === 0 && b.switchers === 0 && !b.cocoText;

async function open(browser, width, height, { beforeGoto, waitCanvas = true, waitUntil = 'networkidle' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.__errors = [];
  page.__requests = [];
  page.on('pageerror', (e) => page.__errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') page.__errors.push(m.text()); });
  page.on('request', (r) => page.__requests.push(r.url()));
  if (beforeGoto) await beforeGoto(page);
  await page.goto(URL, { waitUntil, timeout: 120000 });
  if (waitCanvas) {
    await page.waitForSelector(`${VIEW3D} canvas`, { timeout: 60000 });
    await page.waitForTimeout(2500);
  }
  return { context, page };
}
const shot = (page, name, clip) => page.screenshot({ path: path.join(OUT, 'shots', name + '.png'), ...(clip ? { clip } : {}) });
const barClip = (w) => ({ x: 0, y: 0, width: w, height: 88 });

(async () => {
  const browser = await chromium.launch({ args: ['--lang=en-US', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // ---- 1. the bar at the supported widths (review mode, as the app opens) ----------------
  for (const [w, h] of [[1024, 768], [1100, 700], [1279, 720], [1280, 720], [1400, 800], [1536, 700], [1920, 1080]]) {
    const { context, page } = await open(browser, w, h);
    const b = await bar(page);
    check(`1 · ${w}px: no COCO button, no dataset switcher, the word COCO is nowhere on the page`, hidden(b), JSON.stringify({ cocoButtons: b.cocoButtons, switchers: b.switchers, cocoText: b.cocoText }));
    // (2026-12-08, F14) In Review the name is hidden from 1024 to 1399 px: the fourth mode button
    // (Stream) needed the room in the widest Review bars. The badge's tooltip still names nuScenes.
    check(`1 · ${w}px: the bar names the dataset — "nuScenes", ${w >= 1400 ? 'visible, not cut' : 'hidden in Review below 1400px since F14'}, a plain <span> (not a button)`, b.name === 'nuScenes' && b.nameVisible === (w >= 1400) && b.nameCut === false && b.nameTag === 'SPAN', JSON.stringify({ name: b.name, tag: b.nameTag, cut: b.nameCut, visible: b.nameVisible }));
    check(`1 · ${w}px: the name sits just before the "Measured" badge${w >= 1600 ? ' and after the app name' : ' (in Review the app name is hidden below 1600px since F13)'}`, b.beforeBadge === true && /^measured$/i.test(b.badge || '') && b.titleShown === (w >= 1600) && (w >= 1600 ? b.afterTitle === true : true), JSON.stringify({ badge: b.badge, gap: b.gapToBadge, titleShown: b.titleShown, afterTitle: b.afterTitle }));
    check(`1 · ${w}px: the top bar is one line and the page does not scroll`, b.oneLine && !b.pageScroll);
    await shot(page, `1_${w}_bar`, barClip(w));
    if (w === 1536 || w === 1024) await shot(page, `1_${w}_full`);
    check(`1 · ${w}px: no page errors`, page.__errors.length === 0, page.__errors.slice(0, 2).join(' | ').slice(0, 200));
    await context.close();
  }

  // ---- 2. every state of the bar at the user's window (1536×700) and the narrowest (1024) ----
  for (const [w, h] of [[1536, 700], [1024, 768]]) {
    const { context, page } = await open(browser, w, h);
    const expectState = async (tag, badgeRe) => {
      const b = await bar(page);
      // (F14) On the fixed layout the name is hidden below 1280 px, and in the Review bars (the
      // ones with the Practice toggle) below 1400 px.
      const shown = w >= 1400 || (w >= 1280 && !/^(Review|Practice|the next scene)/.test(tag));
      check(`2 · ${w}px ${tag}: COCO hidden, the name "nuScenes" before the badge${shown ? '' : ' (hidden below 1280px, in Review below 1400px, since F14)'}, one line, no page scroll`, hidden(b) && b.name === 'nuScenes' && b.nameVisible === shown && b.beforeBadge === true && badgeRe.test(b.badge || '') && b.oneLine && !b.pageScroll, JSON.stringify({ badge: b.badge, gap: b.gapToBadge, oneLine: b.oneLine, pageScroll: b.pageScroll, cocoText: b.cocoText }));
    };
    await page.locator('[data-mode="evaluate"]').click();
    await page.waitForTimeout(2000);
    await expectState('Evaluate', /^measured$/i);
    if (w === 1536) await shot(page, '2_1536_evaluate_bar', barClip(w));
    await page.getByRole('button', { name: 'Sample check', exact: true }).click();
    await page.waitForSelector('ul[aria-label="Sampled boxes"] > li', { timeout: 60000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
    await expectState('Sample check', /^measured$/i);
    await page.getByRole('button', { name: 'Exit sample check', exact: true }).click();
    await page.waitForTimeout(1200);
    await page.getByRole('button', { name: 'Report', exact: true }).click();
    await page.waitForSelector('[role="dialog"][aria-label="Evaluation report"]', { timeout: 30000 });
    await page.waitForTimeout(800);
    await expectState('Report open', /^measured$/i);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await page.locator('[data-mode="explore"]').click();
    await page.waitForTimeout(2000);
    await expectState('Explore', /^measured$/i);
    if (w === 1536) await shot(page, '2_1536_explore_bar', barClip(w));
    await page.locator('[data-mode="review"]').click();
    await page.waitForTimeout(1500);
    // a box selected, then the editor
    await page.locator('section[aria-label="Objects"] li').first().click();
    await page.waitForTimeout(600);
    await expectState('Review, a box selected', /^measured$/i);
    await page.keyboard.press('e');
    await page.waitForTimeout(1200);
    const editorOpen = (await page.locator('section[aria-label="Top view"]').count()) === 1;
    await expectState(`Review, box editor ${editorOpen ? 'open' : 'NOT OPEN'}`, /^measured$/i);
    check(`2 · ${w}px: the box editor did open for that state`, editorOpen);
    if (w === 1536) await shot(page, '2_1536_editor_full');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    // practice: the widest badge
    await page.getByRole('button', { name: 'Practice', exact: true }).click();
    await page.waitForTimeout(2500);
    await expectState('Practice', /^practice/i);
    await shot(page, `2_${w}_practice_bar`, barClip(w));
    await page.getByRole('button', { name: 'Practice', exact: true }).click();
    await page.waitForTimeout(2000);
    await expectState('Practice off again', /^measured$/i);
    // another scene
    await page.locator('button[aria-label="Next scene"]').click();
    await page.waitForTimeout(3000);
    await expectState('the next scene', /^measured$/i);
    check(`2 · ${w}px: no page errors across the states`, page.__errors.length === 0, page.__errors.slice(0, 2).join(' | ').slice(0, 200));
    await context.close();
  }

  // ---- 3. keyboard: the name is not a control ------------------------------------------
  {
    const { context, page } = await open(browser, 1536, 700);
    const stops = [];
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab');
      stops.push(await page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName}:${(a.innerText || a.getAttribute('aria-label') || '').trim().slice(0, 20)}` : null; }));
    }
    check('3 · Tab from the top of the page reaches the mode buttons first; no stop is the dataset name', /^BUTTON:(Explore|Review|Evaluate)/.test(stops[0] || '') && !stops.some((s) => /nuScenes/.test(s || '')), stops.join(' → '));
    const before = await page.evaluate(() => document.querySelector('header').innerText);
    await page.locator(NAME).click();
    await page.waitForTimeout(500);
    const after = await page.evaluate(() => document.querySelector('header').innerText);
    check('3 · clicking the name changes nothing', before === after && page.__errors.length === 0);
    check('3 · hovering the name gives the tooltip "Dataset"', (await page.locator(NAME).getAttribute('title')) === 'Dataset');
    await context.close();
  }

  // ---- 4. the COCO data: not fetched by the app; still served if asked for by URL -----------
  {
    const { context, page } = await open(browser, 1536, 700);
    await page.locator('[data-mode="evaluate"]').click();
    await page.waitForTimeout(1500);
    await page.locator('[data-mode="review"]').click();
    await page.waitForTimeout(1500);
    const cocoRequests = page.__requests.filter((u) => /\/sample-data\/(sample(\.gt_backup)?\.json|frame_\d+\.jpg)/.test(u));
    check('4 · the app requests no COCO file (sample.json, frame_*.jpg)', cocoRequests.length === 0, cocoRequests.slice(0, 3).join(' | '));
    const res = await page.request.get(`${URL}/sample-data/sample.json`);
    check('4 · the COCO sample is still on the server (kept, not deleted): /sample-data/sample.json answers 200', res.status() === 200, String(res.status()));
    await context.close();
  }

  // ---- 5. the bar before the data arrives, and when it never does ---------------------------
  {
    const { context, page } = await open(browser, 1536, 700, {
      waitCanvas: false,
      waitUntil: 'load',
      beforeGoto: (p) => p.route('**/sample-data/nuscenes/scenes.json', async (route) => { await new Promise((r) => setTimeout(r, 5000)); return route.continue(); }),
    });
    await page.waitForTimeout(1200);
    const b = await bar(page);
    check('5 · while the catalog is still loading: the name "nuScenes" is already in the bar, no COCO, one line', hidden(b) && b.name === 'nuScenes' && b.nameVisible && b.oneLine, JSON.stringify({ name: b.name, badge: b.badge, oneLine: b.oneLine }));
    await shot(page, '5_loading_bar', barClip(1536));
    await page.waitForSelector(`${VIEW3D} canvas`, { timeout: 60000 });
    await page.waitForTimeout(2500);
    const later = await bar(page);
    check('5 · … and once it has loaded the bar is the usual one (name, Measured)', later.name === 'nuScenes' && /^measured$/i.test(later.badge || '') && later.beforeBadge === true && later.oneLine);
    await context.close();
  }
  {
    const { context, page } = await open(browser, 1536, 700, {
      waitCanvas: false,
      waitUntil: 'load',
      beforeGoto: (p) => p.route('**/sample-data/nuscenes/scenes.json', (route) => route.fulfill({ status: 500, body: 'no' })),
    });
    await page.waitForTimeout(3000);
    const b = await bar(page);
    const body = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 400));
    check('5 · the catalog fails (HTTP 500): the page shows its error state, the bar still names "nuScenes", no COCO, no way to a COCO screen', hidden(b) && b.name === 'nuScenes' && b.oneLine && !b.pageScroll, body.slice(0, 200));
    await shot(page, '5_failed_full');
    await context.close();
  }

  // ---- 6. below the fixed layout (stacked) --------------------------------------------------
  for (const [w, h] of [[390, 844], [768, 900]]) {
    const { context, page } = await open(browser, w, h);
    const b = await bar(page);
    check(`6 · ${w}px (stacked layout): COCO hidden, the name "nuScenes" is shown, no sideways scroll`, hidden(b) && b.name === 'nuScenes' && b.nameVisible && !b.sideScroll, JSON.stringify({ name: b.name, visible: b.nameVisible, sideScroll: b.sideScroll }));
    await shot(page, `6_${w}_top`, { x: 0, y: 0, width: w, height: 160 });
    await context.close();
  }

  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\nhide: ${results.length - failed} / ${results.length} passed${failed ? `, ${failed} FAILED` : ''}`);
  fs.writeFileSync(path.join(OUT, 'hide.result.json'), JSON.stringify(results, null, 1));
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
