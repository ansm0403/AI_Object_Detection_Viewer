// Step B (2026-11-29): #45 — the delete item of the Export menu says what it
// does, how far it reaches, which records go and which stay. Wording only: the
// two-click delete and what it deletes are unchanged, and that is checked too.
//   usage: node b.js <repoRoot> <outDir>
const { SEL, REVIEW_KEY, check, note, finish, launch, open } = require('./lib');

const menuState = (page) => page.evaluate(() => {
  const menu = document.querySelector('[role="menu"][aria-label="Export reviews"]');
  if (!menu) return null;
  const m = menu.getBoundingClientRect();
  const items = [...menu.querySelectorAll('button')];
  const last = items[items.length - 1];
  const inside = [...menu.querySelectorAll('*')].every((el) => {
    const r = el.getBoundingClientRect();
    return r.width === 0 || (r.left >= m.left - 0.5 && r.right <= m.right + 0.5 && r.top >= m.top - 0.5 && r.bottom <= m.bottom + 0.5);
  });
  const cut = [...menu.querySelectorAll('span, p, button')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.innerText.slice(0, 30));
  return {
    width: Math.round(m.width),
    inViewport: m.left >= 0 && m.right <= document.documentElement.clientWidth && m.bottom <= document.documentElement.clientHeight,
    head: menu.querySelector('p').innerText.replace(/\s+/g, ' ').trim(),
    items: items.map((b) => b.innerText.replace(/\s+/g, ' ').trim()),
    lastLines: [...last.querySelectorAll('span')].map((s) => s.innerText.trim()),
    lastDisabled: last.disabled,
    inside,
    cut,
    text: menu.innerText,
  };
});

(async () => {
  const browser = await launch();
  const s = await open(browser);
  const { page, wait } = s;
  await s.load();
  const menuBtn = page.locator('header button', { hasText: /^Export/ });
  const verdict = async (prefix, key) => { await s.row(prefix).click(); await wait(600); await page.keyboard.press(key); await wait(500); };

  // ---- records of every kind: 3 real verdicts + 1 edit in scene-0916, 1 practice verdict,
  //      1 sample-check verdict, 1 real verdict in scene-1077
  await verdict('34daad', 'a'); await verdict('ca5b3c', 'r'); await verdict('6dafc1', 'u');
  await s.row('e2878e').click(); await wait(600); await page.keyboard.press('e'); await wait(1200);
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await wait(1400);
  await page.keyboard.press('Escape'); await wait(900);
  await s.practiceBtn().click(); await wait(2500);
  await s.rows().first().click(); await wait(600); await page.keyboard.press('a'); await wait(600);
  await s.practiceBtn().click(); await wait(2500);
  await s.mode('Evaluate');
  await page.locator('button[aria-label="Sample check"]').click(); await wait(4000);
  await page.keyboard.press('a'); await wait(1300);
  await page.locator('button', { hasText: /^Exit sample check/ }).click(); await wait(1000);
  await s.mode('Review');
  await s.scene('scene-1077');
  await s.rows().first().click(); await wait(600); await page.keyboard.press('a'); await wait(600);
  const start = await s.scopes();
  check('B-00 set-up: 4 real reviews (3 + 1 in two scenes), 1 practice, 1 sample verdict, 1 box edit', JSON.stringify(start) === JSON.stringify({ reviews: { nuscenes: 4, 'nuscenes-practice': 1, 'nuscenes-false-alarms': 1 }, edits: { nuscenes: 1, 'nuscenes-practice': 0 } }), start);
  const header = await s.text('header', 400);
  check('B-01 the top bar counts THIS scene (Reviewed 1 / 909) — the reason the menu must say "all scenes"', /Reviewed 1 \/ 909/.test(header), header.slice(-80));

  // ---- not armed
  await menuBtn.click(); await wait(400);
  let m = await menuState(page);
  check('B-02 the menu head still counts every scene: "4 reviewed boxes in all scenes · 1 box edited · saved in this browser"', m.head === '4 reviewed boxes in all scenes · 1 box edited · saved in this browser', m.head);
  check('B-03 the delete item is named "Delete all reviews…" and shows "all scenes" before any click', m.lastLines.join(' | ') === 'Delete all reviews… | all scenes', m.lastLines.join(' | '));
  check('B-04 "Reset reviews" is gone from the menu', !/Reset reviews/.test(m.text));
  // (step C added "Import JSON…" between the downloads and the delete item: four items since then)
  check('B-05 the other items: Download JSON, Download CSV, then Import JSON…; the delete item is last', m.items[0] === 'Download JSON all 10 scenes · for tools' && m.items[1] === 'Download CSV all 10 scenes · for spreadsheets' && m.items[2] === 'Import JSON… a file exported here' && m.items.length === 4, m.items.join(' / '));
  check('B-06 the menu is 300 px wide, inside the window, nothing sticks out or is cut', m.width === 300 && m.inViewport && m.inside && m.cut.length === 0, { width: m.width, cut: m.cut });
  await s.shot('b45_1_menu');

  // ---- armed (real records)
  await page.getByRole('menuitem', { name: /Delete all reviews/ }).click(); await wait(300);
  m = await menuState(page);
  check('B-07 after one click: what a second click does, with the number of ALL scenes', m.lastLines[0] === 'Click again to delete all 4 reviews', m.lastLines[0]);
  check('B-08 …which records, how far, no undo: "your real reviews · in all 10 scenes · no undo"', m.lastLines[1] === 'your real reviews · in all 10 scenes · no undo', m.lastLines[1]);
  check('B-09 …and what stays: "kept: practice reviews · sample-check verdicts · box edits"', m.lastLines[2] === 'kept: practice reviews · sample-check verdicts · box edits' && m.lastLines.length === 3, m.lastLines[2]);
  check('B-10 the armed item fits the menu: three lines, nothing outside, nothing cut', m.inside && m.cut.length === 0 && m.inViewport, m.cut);
  check('B-11 the first click deleted nothing', JSON.stringify(await s.scopes()) === JSON.stringify(start));
  await s.shot('b45_2_armed');
  // a key typed while the menu is open does not reach the review
  await page.keyboard.press('a'); await wait(300);
  check('B-12 a stray "A" while the menu is open changes nothing', JSON.stringify(await s.scopes()) === JSON.stringify(start));
  await page.keyboard.press('Escape'); await wait(300);
  check('B-13 Esc closes the menu without deleting', (await menuState(page)) === null && JSON.stringify(await s.scopes()) === JSON.stringify(start));
  await menuBtn.click(); await wait(300);
  m = await menuState(page);
  check('B-14 reopened, the item is not armed any more', m.lastLines[0] === 'Delete all reviews…', m.lastLines[0]);

  // ---- the download items still work
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Download JSON/ }).click()]);
  check('B-15 Download JSON still downloads review_nuscenes_….json', /^review_nuscenes_\d{8}-\d{4}\.json$/.test(download.suggestedFilename()), download.suggestedFilename());
  await wait(300);

  // ---- second click: exactly what the text promised
  await menuBtn.click(); await wait(300);
  await page.getByRole('menuitem', { name: /Delete all reviews/ }).click(); await wait(200);
  await page.getByRole('menuitem', { name: /Click again to delete/ }).click(); await wait(600);
  const afterReal = await s.scopes();
  check('B-16 the second click deletes the real reviews of every scene — and keeps practice, sample verdicts and the edit', JSON.stringify(afterReal) === JSON.stringify({ reviews: { nuscenes: 0, 'nuscenes-practice': 1, 'nuscenes-false-alarms': 1 }, edits: { nuscenes: 1, 'nuscenes-practice': 0 } }), afterReal);
  await menuBtn.click(); await wait(300);
  m = await menuState(page);
  check('B-17 with nothing left the item is disabled and reads "Delete all reviews…"', m.lastDisabled && m.lastLines[0] === 'Delete all reviews…' && /^Nothing reviewed yet · 1 box edited/.test(m.head), `${m.head} / ${m.lastLines.join(' | ')}`);
  await page.keyboard.press('Escape'); await wait(300);

  // ---- one record reads as one
  await s.rows().first().click(); await wait(600); await page.keyboard.press('a'); await wait(600);
  await menuBtn.click(); await wait(300);
  await page.getByRole('menuitem', { name: /Delete all reviews/ }).click(); await wait(200);
  m = await menuState(page);
  check('B-18 one review: "Click again to delete 1 review"', m.lastLines[0] === 'Click again to delete 1 review', m.lastLines[0]);
  await page.keyboard.press('Escape'); await wait(300);

  // ---- practice mode: the other record set
  await s.practiceBtn().click(); await wait(2500);
  await s.rows().nth(1).click(); await wait(600); await page.keyboard.press('a'); await wait(600);
  const beforePractice = await s.scopes();
  await menuBtn.click(); await wait(300);
  m = await menuState(page);
  check('B-19 practice mode, not armed: same name, and the note that the file covers the practice set of this scene', m.lastLines.join(' | ') === 'Delete all reviews… | all scenes' && /practice set of the scene on screen only/.test(m.text) && m.inside && m.cut.length === 0, m.lastLines.join(' | '));
  await page.getByRole('menuitem', { name: /Delete all reviews/ }).click(); await wait(300);
  m = await menuState(page);
  check('B-20 practice mode, armed: "practice reviews · in all 10 scenes · no undo" / "kept: your real reviews · sample-check verdicts · box edits"', m.lastLines[0] === 'Click again to delete all 2 reviews' && m.lastLines[1] === 'practice reviews · in all 10 scenes · no undo' && m.lastLines[2] === 'kept: your real reviews · sample-check verdicts · box edits', m.lastLines.join(' | '));
  check('B-21 …and it fits', m.inside && m.cut.length === 0 && m.inViewport, m.cut);
  await s.shot('b45_3_practice_armed');
  await page.getByRole('menuitem', { name: /Click again to delete/ }).click(); await wait(600);
  const afterPractice = await s.scopes();
  check('B-22 the second click there deletes the practice reviews only (real 1, sample 1, edit 1 stay)', afterPractice.reviews['nuscenes-practice'] === 0 && afterPractice.reviews.nuscenes === beforePractice.reviews.nuscenes && afterPractice.reviews['nuscenes-false-alarms'] === 1 && afterPractice.edits.nuscenes === 1, afterPractice);
  await s.practiceBtn().click(); await wait(2500);
  check('B-23 no page error', s.errors.length === 0, s.errors.slice(0, 2).join(' | '));
  await s.context.close();

  // ---- narrower windows: the wider menu still fits, the top bar is still one line
  for (const [width, height] of [[1024, 720], [1280, 720]]) {
    const n = await open(browser, { width, height });
    await n.load();
    await n.rows().first().click(); await n.wait(600); await n.page.keyboard.press('a'); await n.wait(600);
    await n.page.locator('header button', { hasText: /^Export/ }).click(); await n.wait(300);
    await n.page.getByRole('menuitem', { name: /Delete all reviews/ }).click(); await n.wait(300);
    const mm = await menuState(n.page);
    const bar = await n.page.evaluate(() => { const h = document.querySelector('header'); const slot = h.parentElement.getBoundingClientRect(); let bottom = 0; for (const el of h.querySelectorAll('*')) { if (el.closest('[role="menu"]')) continue; const b = el.getBoundingClientRect(); if (b.width > 0) bottom = Math.max(bottom, b.bottom); } const d = document.documentElement; return { oneLine: bottom <= slot.bottom + 0.5, scroll: d.scrollWidth > d.clientWidth || d.scrollHeight > d.clientHeight }; });
    check(`B-24 ${width}px: the armed menu is inside the window, nothing cut; the top bar is one line, no page scroll`, mm.inViewport && mm.inside && mm.cut.length === 0 && bar.oneLine && !bar.scroll, { menu: mm.width, cut: mm.cut, bar });
    await n.shot(`b45_4_armed_${width}`);
    await n.context.close();
  }

  await browser.close();
  process.exit(finish('b') === 0 ? 0 : 1);
})().catch((e) => { console.error('SCRIPT ERROR', e); finish('b'); process.exit(2); });
