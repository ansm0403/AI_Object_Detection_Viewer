// F13 follow-up: the guide link moved from the right end of the top bar to the left, after Practice, and became
// a word (user, 2026-12-04: "오른쪽 끝이 눈에 잘 들어오지 않네", then "물음표를 떼고 글자만 붙여줘. 한글판에는
// '가이드'"). Takes the top bar in each mode, in Korean and English, and measures where the link is and whether
// the bar keeps one line (with the link, and with it hidden).
// usage: node move.js <repoRoot> <outDir>      production build on :3100
// The browser context's locale is set on purpose (this machine's Playwright opens in Korean otherwise).
const repo = process.argv[2];
const OUT = process.argv[3];
const fs = require('fs');
const path = require('path');
const { chromium } = require(repo + '/node_modules/playwright');
const BASE = process.env.CHECK_URL || 'http://localhost:3100';
fs.mkdirSync(OUT, { recursive: true });
const log = [];
const say = (s) => { log.push(s); console.log(s); };
const WIDTHS = [1024, 1152, 1280, 1400, 1536];

const MEASURE = () => {
  const header = document.querySelector('header');
  let bottom = 0;
  for (const k of header.querySelectorAll('*')) { const b = k.getBoundingClientRect(); if (b.width > 0) bottom = Math.max(bottom, b.bottom); }
  const a = header.querySelector('[data-part="guide"]');
  const r = a.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  const wraps = bottom > header.parentElement.getBoundingClientRect().bottom + 0.5;
  a.style.display = 'none';
  let b2 = 0;
  for (const k of header.querySelectorAll('*')) { const b = k.getBoundingClientRect(); if (b.width > 0) b2 = Math.max(b2, b.bottom); }
  a.style.display = '';
  const without = b2 > header.parentElement.getBoundingClientRect().bottom + 0.5;
  return { wraps, without, x: Math.round(r.left), w: Math.round(r.width), visible: hit === a || a.contains(hit) };
};
const WIDEST = () => {
  const box = [...document.querySelectorAll('header [title]')].find((e) => /^Reviewed /.test(e.innerText.trim()));
  if (!box) return false;
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  let seen = 0;
  while (walker.nextNode()) walker.currentNode.nodeValue = walker.currentNode.nodeValue.replace(/\d+/g, () => (seen++ < 2 ? '2424' : '1000'));
  return true;
};

async function sweep(page, name, { worst = false } = {}) {
  const row = [];
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 700 });
    await page.waitForTimeout(400);
    if (worst) await page.evaluate(WIDEST);
    const m = await page.evaluate(MEASURE);
    row.push(`${w}:${m.wraps ? 'WRAPS' : 'one'}${m.without ? '(wraps without)' : ''} x${m.x} w${m.w}${m.visible ? '' : ' COVERED'}`);
  }
  await page.setViewportSize({ width: 1536, height: 700 });
  await page.waitForTimeout(300);
  say(`${L} ${name}: ${row.join(' | ')}`);
}
const top = (page, file, w = 1536) => page.screenshot({ path: path.join(OUT, file), clip: { x: 0, y: 0, width: w, height: 44 } });

let L = 'ko';
async function run(browser, locale) {
  L = locale.slice(0, 2);
  const context = await browser.newContext({ locale, viewport: { width: 1536, height: 700 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
  await page.waitForTimeout(4000);

  await top(page, `move_1536_review_${L}.png`);
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.waitForTimeout(400);
  await top(page, `move_1024_review_${L}.png`, 1024);
  await page.setViewportSize({ width: 1536, height: 700 });
  await page.waitForTimeout(300);
  await sweep(page, 'Review');

  // two boxes edited: reject two, edit each a little (the state the first regression found)
  for (let i = 0; i < 2; i++) {
    await page.locator('section[aria-label="Objects"] li').nth(i).click();
    await page.waitForTimeout(500);
    await page.keyboard.press('r');
    await page.waitForTimeout(400);
  }
  await page.locator('section[aria-label="Objects"] li').first().click();
  await page.waitForTimeout(400);
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('e');
    await page.waitForTimeout(1200);
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: /^Done/ }).first().click().catch(() => page.keyboard.press('Enter'));
    await page.waitForTimeout(800);
    await page.locator('section[aria-label="Objects"] li').nth(1).click();
    await page.waitForTimeout(400);
  }
  const edited = await page.evaluate(() => /\d+ edited/.test(document.querySelector('header').innerText));
  say(`(edited count on the bar: ${edited})`);
  await sweep(page, 'Review, rejected + edited');
  await sweep(page, 'Review, widest counts', { worst: true });

  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await page.waitForTimeout(4000);
  await top(page, `move_1536_practice_${L}.png`);
  await sweep(page, 'Practice');
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await page.waitForTimeout(4000);

  for (const mode of ['Evaluate', 'Explore']) {
    await page.getByRole('button', { name: mode, exact: true }).first().click();
    await page.waitForTimeout(4000);
    await top(page, `move_1536_${mode.toLowerCase()}_${L}.png`);
    await sweep(page, mode);
  }
  await context.close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await run(browser, 'ko-KR');
  await run(browser, 'en-US');
  fs.writeFileSync(path.join(OUT, 'move.txt'), log.join('\n') + '\n');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
