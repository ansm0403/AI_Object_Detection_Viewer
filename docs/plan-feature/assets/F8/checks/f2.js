// F8 step F, second part: the "N rejected" count in the top bar is a button on the REVIEW
// screen — one click goes to the next rejected box, without opening the editor.
// Real app, production build on :3100.   usage: node f2.js <repoRoot> <outDir>
const repo = process.argv[2];
const OUT = process.argv[3];
const fs = require('fs');
const path = require('path');
const { chromium } = require(repo + '/node_modules/playwright');
const URL = process.env.CHECK_URL || 'http://localhost:3100';
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const shot = (page, name, clip) => page.screenshot({ path: path.join(OUT, 'shots', name + '.png'), ...(clip ? { clip } : {}) });

const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`);
};
const LIST = 'section[aria-label="Objects"]';
const FRAMES = 'section[aria-label="Frames"]';
const REVIEW_KEY = 'ai-detection-viewer.review';

async function open(browser, width = 1536, height = 700, seed) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  if (seed) await context.addInitScript((pairs) => { for (const [k, v] of pairs) if (v !== null && localStorage.getItem(k) === null) localStorage.setItem(k, v); }, seed);
  const page = await context.newPage();
  page.__errors = [];
  page.on('pageerror', (e) => page.__errors.push(String(e)));
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
  await page.waitForTimeout(2500);
  return { context, page };
}
const gotoFrame = async (page, n) => { await page.locator(`${FRAMES} button[aria-label^="Frame ${n}"]`).first().click(); await page.waitForTimeout(900); };
const gotoScene = async (page, name) => {
  await page.locator(`${FRAMES} button`, { hasText: /scene-/ }).first().click();
  await page.waitForTimeout(300);
  await page.getByRole('option', { name: new RegExp(name) }).first().click().catch(async () => { await page.getByText(name).first().click(); });
  await page.waitForTimeout(3000);
};
const rejectRow = async (page, locator) => { await locator.click(); await page.waitForTimeout(600); /* (2026-11-29) 0.6 s: the 0.4 s look rule */ const id = await locator.locator('span.font-mono').getAttribute('title'); await page.keyboard.press('r'); await page.waitForTimeout(250); return id; };
const where = (page) => page.evaluate(() => {
  const scene = [...document.querySelectorAll('section[aria-label="Frames"] button')].map((b) => b.innerText).find((t) => /scene-\d+/.test(t));
  const frame = document.querySelector('header').innerText.match(/Frame (\d+)\s*\/\s*\d+/);
  const button = document.querySelector('header [data-part="next-rejected"]');
  const text = [...document.querySelectorAll('header [title^="Reviewed boxes"] *')].map((el) => el.innerText).find((t) => /^\d+ rejected$/.test(t || ''));
  return {
    scene: scene ? scene.match(/scene-\d+/)[0] : null,
    frame: frame ? Number(frame[1]) : null,
    id: (document.querySelector('section[aria-label="Objects"] li[data-selected="true"] span.font-mono') || { title: null }).title,
    editor: !!document.querySelector('section[aria-label="Top view"]'),
    button: button ? button.innerText : null,
    title: button ? button.title : null,
    editorId: (document.querySelector('main').parentElement.children[1].querySelector('span.font-mono') || { title: null }).title,
    buttonShown: !!button && button.getBoundingClientRect().width > 0,
    text: text || null,
    focusOnButton: document.activeElement === button,
    verdictShown: /Rejected/.test(document.querySelector('section[aria-label="Details"]').innerText),
  };
});
const short = (w) => `${w.scene} f${w.frame} ${String(w.id).slice(0, 6)}`;
const clickCount = async (page, wait = 1300) => { await page.locator('header [data-part="next-rejected"]').click(); await page.waitForTimeout(wait); };
const waitScene = (page, name) => page.waitForFunction((n) => [...document.querySelectorAll('section[aria-label="Frames"] button')].some((b) => b.innerText.includes(n)), name, { timeout: 30000 }).catch(() => undefined);

(async () => {
  const browser = await chromium.launch({ args: ['--lang=en-US', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ids = {};
  let seed = null;
  {
    const { context, page } = await open(browser);
    await page.waitForTimeout(3500);
    await page.evaluate(() => { document.querySelector('section[aria-label="3D view"] canvas').__mark = 'same'; });
    let w = await where(page);
    check('F2 · nothing rejected: "0 rejected" is plain text, not a button', w.button === null && w.text === '0 rejected', JSON.stringify(w));

    await gotoFrame(page, 9);
    ids.person = await rejectRow(page, page.locator(`${LIST} li`).filter({ has: page.locator('span[title="person"]') }).first());
    ids.car = await rejectRow(page, page.locator(`${LIST} li`, { has: page.locator('span.font-mono[title^="527702"]') }).first());
    await gotoFrame(page, 12);
    ids.f12 = await rejectRow(page, page.locator(`${LIST} li`).nth(4));
    await gotoScene(page, 'scene-0061');
    await gotoFrame(page, 3);
    ids.other = await rejectRow(page, page.locator(`${LIST} li`).nth(1));
    seed = [[REVIEW_KEY, await page.evaluate((k) => localStorage.getItem(k), REVIEW_KEY)]];
    w = await where(page);
    check('F2 · four rejected (one in this scene, scene-0061): the count "1 rejected" is now a button, and its tooltip says "1 rejected in this scene, 4 in all scenes"', w.button === '1 rejected' && w.buttonShown && /^1 rejected in this scene, 4 in all scenes; 4 of them not edited yet\. Click: go to the next rejected box/.test(w.title), JSON.stringify({ button: w.button, shown: w.buttonShown, title: String(w.title).slice(0, 60) }));
    await shot(page, 'f5_count_is_a_button', { x: 0, y: 0, width: 1536, height: 110 });

    // ---- the walk from the review screen ---------------------------------------------
    await clickCount(page, 400);
    await waitScene(page, 'scene-0916');
    await page.waitForTimeout(2500);
    w = await where(page);
    check('F2 · one click from the scene-0061 box: scene-0916 frame 9, the person — selected, on the REVIEW screen (no editor), its verdict in the panel', w.scene === 'scene-0916' && w.frame === 9 && w.id === ids.person && !w.editor && w.verdictShown, short(w));
    check('F2 · … the click did not leave the focus on the count (Space / Enter would jump again)', !w.focusOnButton);
    check('F2 · … the 3D canvas was not re-created', await page.evaluate(() => document.querySelector('section[aria-label="3D view"] canvas').__mark === 'same'));
    await shot(page, 'f5_after_one_click');
    await clickCount(page);
    const second = await where(page);
    await clickCount(page);
    const third = await where(page);
    await clickCount(page, 400);
    await waitScene(page, 'scene-0061');
    await page.waitForTimeout(2500);
    const fourth = await where(page);
    check('F2 · further clicks: the car (frame 9), frame 12, and around to scene-0061 again — the order of N in the editor', second.id === ids.car && third.frame === 12 && third.id === ids.f12 && fourth.scene === 'scene-0061' && fourth.id === ids.other, `${short(second)} → ${short(third)} → ${short(fourth)}`);

    // ---- with nothing selected ------------------------------------------------------------
    await gotoScene(page, 'scene-0916');
    await gotoFrame(page, 10);
    w = await where(page);
    await clickCount(page);
    const from10 = await where(page);
    check('F2 · from frame 10 with nothing selected: the click goes to the nearest rejected box after it (frame 12)', w.id === null && from10.frame === 12 && from10.id === ids.f12, `${short(w)} → ${short(from10)}`);

    // ---- a verdict key after the jump works on the box that is on screen ---------------------
    await page.keyboard.press('3');
    await page.waitForTimeout(300);
    const reasons = await page.evaluate(([k, key]) => JSON.parse(localStorage.getItem(k)).state.reviews.nuscenes[key].reasons, [REVIEW_KEY, Object.keys(JSON.parse(seed[0][1]).state.reviews.nuscenes).find((x) => x.endsWith(ids.f12))]);
    check('F2 · after the jump the review keys work on that box (3 adds "wrong position" to the frame-12 box)', reasons.join() === 'wrong_position', reasons.join());

    // ---- inside the editor the count does what N does ---------------------------------------------
    await page.keyboard.press('e');
    await page.waitForTimeout(900);
    await clickCount(page, 400);
    await waitScene(page, 'scene-0061');
    await page.waitForTimeout(2500);
    w = await where(page);
    check('F2 · in the editor a click on the count does what N does (around to scene-0061), the editor stays open', w.editor && w.scene === 'scene-0061' && w.editorId === ids.other, `${w.scene} ${String(w.editorId).slice(0, 6)}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);

    // ---- every rejected box hidden by the filters: nothing to go to ---------------------------------
    const chips = await page.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.innerText.trim()).filter((t) => ['bus', 'bicycle', 'motorcycle', 'truck'].includes(t)));
    await page.getByRole('button', { name: chips[0], exact: true }).first().click();
    await page.waitForTimeout(600);
    w = await where(page);
    check(`F2 · with only "${chips[0]}" shown (none of the rejected boxes): the count is still "1 rejected" but plain text — there is nothing the click could go to`, w.button === null && w.text === '1 rejected', JSON.stringify({ button: w.button, text: w.text }));
    // a scene with no rejected box of its own, the filter off again: the count is "0 rejected" and still leads to the others
    await page.getByRole('button', { name: chips[0], exact: true }).first().click();
    await page.waitForTimeout(400);
    await gotoScene(page, 'scene-0103');
    w = await where(page);
    const zero = { button: w.button, title: String(w.title).slice(0, 44) };
    await clickCount(page, 400);
    await waitScene(page, 'scene-0916');
    await page.waitForTimeout(2500);
    w = await where(page);
    check('F2 · in a scene with none of its own (scene-0103) the count reads "0 rejected" and is still a button ("0 rejected in this scene, 4 in all scenes"); a click goes to the next scene that has one', zero.button === '0 rejected' && /^0 rejected in this scene, 4 in all scenes/.test(zero.title) && w.scene === 'scene-0916' && w.id === ids.person, `${JSON.stringify(zero)} → ${short(w)}`);
    check('F2 · no page errors', page.__errors.length === 0, page.__errors.join(' | '));
    await context.close();
  }

  // ---- the width of the bar is what it was: a button, the same text --------------------------------
  {
    const { context, page } = await open(browser, 1536, 800, seed);
    const out = [];
    let wraps = 0;
    for (const w of [1024, 1279, 1280, 1300, 1320, 1400, 1440, 1536]) {
      await page.setViewportSize({ width: w, height: 800 });
      await page.waitForTimeout(220);
      const r = await page.evaluate(() => {
        const slot = document.querySelector('main').parentElement.children[0];
        const bar = slot.firstElementChild;
        let bottom = 0;
        for (const el of bar.querySelectorAll('*')) { const b = el.getBoundingClientRect(); if (b.width > 0) bottom = Math.max(bottom, b.bottom); }
        const groups = [...bar.children].map((g) => g.getBoundingClientRect());
        const button = document.querySelector('header [data-part="next-rejected"]');
        const neighbour = button ? button.nextElementSibling : null;
        return { wraps: bottom > slot.getBoundingClientRect().bottom + 0.5, spare: Math.round(groups[1].left - groups[0].right), shown: !!button && button.getBoundingClientRect().width > 0, sameLine: button && neighbour && button.getBoundingClientRect().width > 0 ? Math.abs(button.getBoundingClientRect().top - neighbour.getBoundingClientRect().top) < 2 && Math.abs(button.getBoundingClientRect().height - neighbour.getBoundingClientRect().height) < 2 : true };
      });
      if (r.wraps || !r.sameLine || r.shown !== (w >= 1280)) wraps += 1;
      out.push(`${w}:${r.wraps ? 'WRAPS' : r.spare}${r.shown ? '' : '(hidden)'}`);
    }
    // step D measured, with ONE rejected box as plain text: 1024:141 1279:396 1280:56 1300:76 1320:96 1400:176 1440:216 1536:312 (no edit)
    check('F2 · top bar with the count as a button, 8 widths: one line, the button on the text line and as tall as its neighbour, shown from 1280 px', wraps === 0, `room left (px) ${out.join(' ')}`);
    // (2026-11-29) COCO is hidden: the dataset switcher gave way to the dataset's name, which is 78 px
    // narrower. Every width above reads 78 px more (1024:219 1279:474 1280:134 1300:154 1320:174
    // 1400:254 1440:294 1536:390), so the three pinned values are step D's plus 78. The point of the
    // item is unchanged: making the count a button did not cost the bar any room.
    // (2026-11-29, usage findings #1 / #2) The bar now says "Reviewed n / N · this scene" (66 px more, at
    // every width of the fixed layout) and "40 boxes" instead of "40 detections" (25 px less, from
    // 1280 px, where the box count is shown). So below 1280 px every value reads 66 px less and from
    // 1280 px 41 px less: 1024:153 1279:408 1280:93 1300:113 1320:133 1400:213 1440:253 1536:349.
    // (2026-12-03, usage finding #24) "· 1 left" now follows "1 rejected" (39 px, measured, from 1280 px
    // where the counts are shown; below 1280 they are hidden, so nothing changes there): 1280:54 1536:310.
    // (2026-12-04, F13) The guide's "?" at the end of the bar takes 38 px (24 px + the group's gap) and the
    // review progress bar shrank from 80 to 40 px to give it back: +2 px at every width — 1024:155 1280:56 1536:312.
    // (2026-12-04, F13 follow-up) The guide link became the word "Guide" after Practice (45 px + the left group's
    // 12 px gap = 57 px, 19 px more than the "?"), and in Review the app name now shows only from 1600 px (it
    // gives 139 px from 1280 px; below 1280 it was hidden already): 1024:136 1279:391 1280:176 1536:432.
    // (2026-12-08, F14) The fourth mode button, Stream, takes 58 px at every width, and in Review the dataset's
    // name (51 px + a 12 px gap) is now hidden from 1024 to 1399 px: 1024:142 1279:397 1280:181 1400:238 1536:374.
    check('F2 · the room left is what step D measured with the count as plain text, plus the 78 px the hidden dataset switcher freed, minus what "· this scene" and "boxes" take (66 px below 1280, 41 px from 1280), minus "· 1 left" (39 px from 1280), minus the guide link "Guide" (57 px) plus the shorter progress bar (40 px), plus the app name hidden in Review (139 px from 1280), minus the Stream button (58 px) plus the dataset name hidden in Review below 1400 px (63 px) — 181 px at 1280, 374 px at 1536', out.includes('1280:181') && out.includes('1536:374') && out.includes('1024:142(hidden)'), out.join(' '));
    await context.close();
  }

  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\nf2: ${results.length - failed} / ${results.length} passed${failed ? `, ${failed} FAILED` : ''}`);
  fs.writeFileSync(path.join(OUT, 'f2.result.json'), JSON.stringify(results, null, 1));
})();
