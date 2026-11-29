// Step D (2026-11-29): #35 / #46 — the sample check's "Export" is a menu:
//   Download JSON / Import JSON… / Clear all verdicts… (two clicks).
//   Checked: clearing deletes the sample-check verdicts and nothing else; an
//   exported file brings them back exactly; the judged file kept in the
//   repository (100 verdicts) imports as 83 / 5 / 12; so "export → clear →
//   practise → import" is a safe loop.
//   usage: node d.js <repoRoot> <outDir> [userSampleFile]
const { REPO, OUT, SEL, REVIEW_KEY, EDIT_KEY, check, note, finish, launch, open, fs, path } = require('./lib');

const USER_FILE = process.argv[4] || null;
const SHIPPED = path.join(REPO, 'docs/evaluation/false-alarm-sample_20261127-1018.json');
const TMP = path.join(OUT, '_files');
fs.mkdirSync(TMP, { recursive: true });
const BAR = () => { const el = [...document.querySelectorAll('body div')].find((d) => { const r = d.getBoundingClientRect(); return Math.round(r.top) === 44 && r.width > innerWidth - 100 && r.height < 60; }); return el ? el.innerText.replace(/\s+/g, ' ').trim() : null; };

const menuState = (page) => page.evaluate(() => {
  const menu = document.querySelector('[role="menu"][aria-label="Export sample check"]');
  if (!menu) return null;
  const m = menu.getBoundingClientRect();
  const items = [...menu.querySelectorAll('button')];
  const last = items[items.length - 1];
  // Is the menu really on top (not clipped or covered)? Probe its corners and centre.
  const onTop = [[m.left + 6, m.top + 6], [m.right - 6, m.top + 6], [m.left + 6, m.bottom - 6], [m.right - 6, m.bottom - 6], [(m.left + m.right) / 2, (m.top + m.bottom) / 2]].every(([x, y]) => menu.contains(document.elementFromPoint(x, y)));
  return {
    width: Math.round(m.width),
    inViewport: m.left >= 0 && m.right <= document.documentElement.clientWidth && m.bottom <= document.documentElement.clientHeight,
    onTop,
    head: menu.querySelector('p').innerText.replace(/\s+/g, ' ').trim(),
    items: items.map((b) => b.innerText.replace(/\s+/g, ' ').trim()),
    lastLines: [...last.querySelectorAll('span')].map((s) => s.innerText.trim()),
    lastDisabled: last.disabled,
    inside: [...menu.querySelectorAll('*')].every((el) => { const r = el.getBoundingClientRect(); return r.width === 0 || (r.left >= m.left - 0.5 && r.right <= m.right + 0.5 && r.top >= m.top - 0.5 && r.bottom <= m.bottom + 0.5); }),
    cut: [...menu.querySelectorAll('span, p, button')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.innerText.slice(0, 30)),
  };
});

(async () => {
  const browser = await launch();
  const s = await open(browser);
  const { page, wait } = s;
  await s.load();
  const sample = () => s.scopeJson(REVIEW_KEY, 'reviews', 'nuscenes-false-alarms');
  const counts = async () => { const m = JSON.parse(await sample()); const c = { approved: 0, rejected: 0, unsure: 0 }; for (const [, r] of m) c[r.verdict] += 1; return c; };
  const menuBtn = page.getByRole('button', { name: 'Export', exact: true });
  const panel = () => s.text(SEL.details, 500);

  // one real review and one edit first: they must survive everything below
  await s.rows().first().click(); await wait(600); await page.keyboard.press('a'); await wait(500);
  await s.rows().nth(4).click(); await wait(600); await page.keyboard.press('e'); await wait(1200);
  await page.keyboard.press('ArrowUp'); await wait(1400); await page.keyboard.press('Escape'); await wait(900);
  const REAL = await s.scopeJson(REVIEW_KEY, 'reviews', 'nuscenes');
  const EDITS = await s.scopeJson(EDIT_KEY, 'edits', 'nuscenes');

  await s.mode('Evaluate');
  await page.locator('button[aria-label="Sample check"]').click(); await wait(4000);
  for (const k of ['a', 'a', 'r', 'u', 'a']) { await page.keyboard.press(k); await wait(1300); }
  const FIVE = await sample();
  check('D-00 set-up: 5 sample verdicts (3 real object, 1 model wrong, 1 unclear); 1 real review and 1 box edit beside them', JSON.stringify(await counts()) === '{"approved":3,"rejected":1,"unsure":1}' && JSON.parse(REAL).length === 1 && JSON.parse(EDITS).length === 1, await counts());

  // ---- the bar
  const bar = await page.evaluate(BAR);
  check('D-01 the bar ends with "Export ▼" and "Exit sample check" — no extra buttons in the row', /Export ▼ Exit sample check( Esc)?$/.test(bar), bar);
  const fits = await page.evaluate(() => { const d = document.documentElement; return d.scrollWidth <= d.clientWidth && d.scrollHeight <= d.clientHeight; });
  check('D-02 no page scroll', fits);
  await s.shot('d46_1_bar');

  // ---- the menu
  await menuBtn.click(); await wait(400);
  let m = await menuState(page);
  check('D-03 the menu says what it acts on: "5 of 100 sampled boxes judged · saved in this browser"', m && m.head === '5 of 100 sampled boxes judged · saved in this browser', m && m.head);
  check('D-04 its items: Download JSON / Import JSON… / Clear all verdicts… (with "this sample check")', m.items.join(' / ') === 'Download JSON sample + verdicts / Import JSON… a sample file exported here / Clear all verdicts… this sample check', m.items.join(' / '));
  check('D-05 the menu is 300 px wide, inside the window, on top of the camera image (not clipped), nothing cut', m.width === 300 && m.inViewport && m.onTop && m.inside && m.cut.length === 0, { width: m.width, onTop: m.onTop, cut: m.cut });
  await s.shot('d46_2_menu');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Download JSON/ }).click()]);
  const FILE5 = path.join(TMP, 'five.json'); await dl.saveAs(FILE5); await wait(300);
  const doc5 = JSON.parse(fs.readFileSync(FILE5, 'utf8'));
  check('D-06 Download JSON downloads the same file as before: false-alarm-sample_….json, format @1, 100 items, 5 judged', /^false-alarm-sample_\d{8}-\d{4}\.json$/.test(dl.suggestedFilename()) && doc5.format === 'ai-detection-viewer/false-alarm-sample@1' && doc5.items.length === 100 && doc5.summary.judged === 5, `${dl.suggestedFilename()} judged ${doc5.summary.judged}`);

  // ---- clear all: two clicks
  await menuBtn.click(); await wait(300);
  await page.getByRole('menuitem', { name: /Clear all verdicts/ }).click(); await wait(300);
  m = await menuState(page);
  check('D-07 armed: "Click again to clear all 5 verdicts" / "sample-check verdicts · no undo" / "kept: your reviews · practice reviews · box edits"', m.lastLines.join(' | ') === 'Click again to clear all 5 verdicts | sample-check verdicts · no undo | kept: your reviews · practice reviews · box edits', m.lastLines.join(' | '));
  check('D-08 the armed item fits the menu', m.inside && m.cut.length === 0 && m.inViewport && m.onTop, m.cut);
  check('D-09 the first click cleared nothing', (await sample()) === FIVE);
  await s.shot('d46_3_armed');
  await page.keyboard.press('a'); await wait(300);
  check('D-10 a stray "A" while the menu is open judges nothing', (await sample()) === FIVE);
  await page.keyboard.press('Escape'); await wait(300);
  check('D-11 Esc closes the menu, nothing cleared', (await menuState(page)) === null && (await sample()) === FIVE);
  await menuBtn.click(); await wait(300);
  await page.getByRole('menuitem', { name: /Clear all verdicts/ }).click(); await wait(200);
  await page.getByRole('menuitem', { name: /Click again to clear/ }).click(); await wait(600);
  check('D-12 the second click clears every sample verdict', (await sample()) === '[]');
  check('D-13 …and nothing else: the real review and the box edit are exactly as before', (await s.scopeJson(REVIEW_KEY, 'reviews', 'nuscenes')) === REAL && (await s.scopeJson(EDIT_KEY, 'edits', 'nuscenes')) === EDITS && (await s.scopes()).reviews['nuscenes-practice'] === 0);
  const p0 = await panel();
  check('D-14 the screen follows: the estimate is back to "0 of 100 judged"', /0 of 100 judged/.test(p0), p0.slice(-160));
  await s.shot('d46_4_cleared');
  await menuBtn.click(); await wait(300);
  m = await menuState(page);
  check('D-15 with nothing judged, "Clear all verdicts…" is disabled; the head reads "0 of 100 sampled boxes judged"', m.lastDisabled && /^0 of 100 sampled boxes judged/.test(m.head), m.head);
  await page.keyboard.press('Escape'); await wait(300);

  // ---- import brings them back
  await s.chooseFile(FILE5);
  let d = await s.dialog();
  check('D-16 choosing the file opens "Import sample-check verdicts": seed, 100 of 1,452, and that it is this app\'s sample', d && d.title === 'Import sample-check verdicts' && /^false-alarm-sample@1 · exported \d{4}-\d\d-\d\d \d\d:\d\d · seed 20261127 · 100 of 1,452 — the seed this app draws its sample with$/.test(d.meta), d && d.meta);
  check('D-17 the table: Verdicts 0 | 5 (3 real object · 1 model wrong · 1 unclear), on the same box 0, cannot be used 0', d.rows.join(' ; ') === 'Verdicts|0|5|3 real object · 1 model wrong · 1 unclear ; On the same box||0|judged in this browser AND in the file ; Cannot be used||0|items that are unreadable or about a box this app does not sample from', d.rows.join(' ; '));
  check('D-18 nothing here yet → one choice, "Load the file"; inside the window, nothing cut; nothing written yet', d.choices.length === 1 && d.choices[0].title === 'Load the file' && d.inViewport && d.cut.length === 0 && (await sample()) === '[]', d.choices.map((c) => c.body).join(' / '));
  await s.shot('d46_5_dialog');
  await page.keyboard.press('a'); await wait(300);
  check('D-19 "A" while the dialog is open judges nothing', (await sample()) === '[]');
  await s.dialogButton('Import').click(); await wait(500);
  d = await s.dialog();
  check('D-20 THE VERDICTS ARE BACK EXACTLY: equal to what was stored before the clear (verdict and time of each)', (await sample()) === FIVE && d.status === 'Added 5 verdicts. The sample check now holds 5 verdicts. Your reviews, practice reviews and box edits were not touched.', d.status);
  await s.dialogButton('Close').last().click(); await wait(400);
  check('D-21 the estimate shows them again: "5 of 100 judged"', /5 of 100 judged/.test(await panel()));

  // ---- the judged file kept in the repository: replace → 83 / 5 / 12
  await s.chooseFile(SHIPPED);
  d = await s.dialog();
  check('D-22 the repository\'s judged file: Verdicts 5 | 100 (83 real object · 5 model wrong · 12 unclear), 5 on the same box, 0 unusable', d.rows.join(' ; ') === 'Verdicts|5|100|83 real object · 5 model wrong · 12 unclear ; On the same box||5|judged in this browser AND in the file ; Cannot be used||0|items that are unreadable or about a box this app does not sample from', d.rows.join(' ; '));
  check('D-23 two choices now; "add" keeps the 5 here and adds 95', d.choices.length === 2 && d.choices[0].body === 'Keeps the 5 verdicts in this browser and adds the 95 verdicts that are only in the file. On the 5 boxes that are in both, this browser’s verdict stays.' && d.choices[1].body === 'Clears the 5 verdicts in this browser, then loads the 100 verdicts of the file. No undo — export this browser’s verdicts first if you may want them back.', d.choices.map((c) => c.body).join(' / '));
  await s.shot('d46_6_dialog_100');
  await page.locator('[role="dialog"] label', { hasText: 'Replace with the file' }).click(); await wait(200);
  await s.dialogButton('Import').click(); await wait(600);
  d = await s.dialog();
  const shipped = JSON.parse(fs.readFileSync(SHIPPED, 'utf8'));
  const stored = JSON.parse(await sample());
  const sameAsFile = shipped.items.every((it) => { const r = (stored.find(([k]) => k === `${it.frameId}/${it.predictionId}`) || [])[1]; return r && r.reviewedAt === it.judgedAt && r.verdict === { 'real-object': 'approved', 'model-wrong': 'rejected', unclear: 'unsure' }[it.verdict]; });
  check('D-24 "replace": the scope is the file — 100 verdicts, 83 / 5 / 12, each with the file\'s verdict and time', stored.length === 100 && sameAsFile && JSON.stringify(await counts()) === '{"approved":83,"rejected":5,"unsure":12}' && d.status === 'Cleared 5 verdicts, then loaded the file. The sample check now holds 100 verdicts. Your reviews, practice reviews and box edits were not touched.', `${JSON.stringify(await counts())} / ${d.status}`);
  await s.dialogButton('Close').last().click(); await wait(500);
  const p100 = await panel();
  check('D-25 the screen shows the finished sample: "100 of 100 judged" and "83 of 100 sampled boxes"', /100 of 100 judged/.test(p100) && /83 of 100 sampled boxes/.test(p100), p100.slice(-260));
  await s.shot('d46_7_restored_100');
  const HUNDRED = await sample();

  // ---- the loop of #35: export → clear → practise → import (replace) → as before
  await menuBtn.click(); await wait(300);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Download JSON/ }).click()]);
  const FILE100 = path.join(TMP, 'hundred.json'); await dl2.saveAs(FILE100); await wait(300);
  await menuBtn.click(); await wait(300);
  await page.getByRole('menuitem', { name: /Clear all verdicts/ }).click(); await wait(200);
  m = await menuState(page);
  check('D-26 (the loop) armed with the real hundred: "Click again to clear all 100 verdicts"', m.lastLines[0] === 'Click again to clear all 100 verdicts', m.lastLines[0]);
  await page.getByRole('menuitem', { name: /Click again to clear/ }).click(); await wait(600);
  await page.locator(`${SEL.list} li`).first().click(); await wait(1500);
  for (const k of ['r', 'r', 'u']) { await page.keyboard.press(k); await wait(1300); }
  check('D-27 (the loop) cleared, then three practice verdicts given', JSON.parse(await sample()).length === 3);
  await s.chooseFile(FILE100);
  await page.locator('[role="dialog"] label', { hasText: 'Replace with the file' }).click(); await wait(200);
  await s.dialogButton('Import').click(); await wait(600);
  check('D-28 (the loop) replace-import of the exported file: the hundred verdicts are exactly as before the practice', (await sample()) === HUNDRED);
  await s.dialogButton('Close').last().click(); await wait(400);

  // ---- "add" keeps the browser's verdict on a box both sides judged
  await page.locator(`${SEL.list} li`).first().click(); await wait(1500);
  const firstKey = `${shipped.items[0].frameId}/${shipped.items[0].predictionId}`;
  const was = (JSON.parse(HUNDRED).find(([k]) => k === firstKey) || [])[1].verdict;
  await page.keyboard.press(was === 'rejected' ? 'u' : 'r'); await wait(1300);
  const mine = (JSON.parse(await sample()).find(([k]) => k === firstKey) || [])[1].verdict;
  await s.chooseFile(FILE100);
  await s.dialogButton('Import').click(); await wait(500);
  const kept = (JSON.parse(await sample()).find(([k]) => k === firstKey) || [])[1].verdict;
  check('D-29 "add" on a box both sides judged keeps this browser\'s verdict', mine !== was && kept === mine && /^Added 0 verdicts\./.test((await s.dialog()).status), `file ${was}, here ${mine}, after ${kept}`);
  await s.dialogButton('Close').last().click(); await wait(300);

  // ---- refused files
  const before = JSON.stringify(await s.rawStorage());
  const refused = async (label, file, pattern, shot) => {
    await s.chooseFile(file);
    const x = await s.dialog();
    check(label, x && x.alert && /^Nothing was imported\./.test(x.alert) && pattern.test(x.alert) && x.choices.length === 0 && x.inViewport && x.cut.length === 0, x && x.alert);
    if (shot) await s.shot(shot);
    await s.dialogButton('Close').last().click(); await wait(300);
  };
  const REVIEW_FILE = path.join(TMP, 'review.json'); fs.writeFileSync(REVIEW_FILE, JSON.stringify({ format: 'ai-detection-viewer/review@3', reviews: [] }));
  await refused('D-30 a label-review export is refused here and pointed to Review', REVIEW_FILE, /label-review export.*Review → Export/, 'd46_8_refused');
  const TXT = path.join(TMP, 'notes.json'); fs.writeFileSync(TXT, 'frameId,verdict\n1,approved\n');
  await refused('D-31 a file that is not JSON is refused', TXT, /not a JSON file/);
  check('D-32 the refused files changed nothing', JSON.stringify(await s.rawStorage()) === before);
  // a file from another data set: every verdict about an unknown box
  const alien = JSON.parse(JSON.stringify(doc5)); alien.items.forEach((it, i) => { it.predictionId = `pred:none:CAM_FRONT:${i}`; });
  const ALIEN = path.join(TMP, 'alien.json'); fs.writeFileSync(ALIEN, JSON.stringify(alien));
  await s.chooseFile(ALIEN);
  d = await s.dialog();
  check('D-33 a sample file about other boxes: "Nothing can be imported … none of the file\'s 5 verdicts is about a box this app samples from"; only Close', d.choices.length === 0 && /Nothing can be imported: none of the file's 5 verdicts is about a box this app samples from\./.test(d.text) && d.buttons.join(',') === 'Close,Close', d.text.slice(-170));
  await s.dialogButton('Close').last().click(); await wait(300);

  // ---- everything else on this screen still works (one press each)
  await page.locator(`${SEL.thumbs} button`).nth(1).click(); await wait(500);
  await page.locator(`${SEL.list} li`).nth(3).click(); await wait(1500);
  await page.keyboard.press('j'); await wait(900); await page.keyboard.press('k'); await wait(900);
  await page.keyboard.press('z'); await wait(300); await page.keyboard.press('z'); await wait(300);
  await page.locator('[aria-label="Sample size"] button', { hasText: /^200$/ }).click(); await wait(800);
  await menuBtn.click(); await wait(300);
  m = await menuState(page);
  check('D-34 with Sample size 200 the head counts against 200: "100 of 200 sampled boxes judged"', /^100 of 200 sampled boxes judged/.test(m.head), m.head);
  await page.keyboard.press('Escape'); await wait(200);
  await page.locator('[aria-label="Sample size"] button', { hasText: /^100$/ }).click(); await wait(800);
  await page.locator('button', { hasText: /^Exit sample check/ }).click(); await wait(1200);
  check('D-35 thumbnails, list rows, J / K, Z, sample size, Exit: no page error; back on the Evaluate bar', s.errors.length === 0 && /^MIN SCORE/.test(await page.evaluate(BAR)), s.errors.slice(0, 2).join(' | '));
  await s.mode('Review');
  check('D-36 back in Review the real review and the edit are still exactly as at the start', (await s.scopeJson(REVIEW_KEY, 'reviews', 'nuscenes')) === REAL && (await s.scopeJson(EDIT_KEY, 'edits', 'nuscenes')) === EDITS);
  await s.context.close();

  // ---- 1024 px: the bar is one line and the menu fits
  {
    const n = await open(browser, { width: 1024, height: 720 });
    await n.load();
    await n.mode('Evaluate');
    await n.page.locator('button[aria-label="Sample check"]').click(); await n.wait(4000);
    await n.page.keyboard.press('a'); await n.wait(1300);
    const barBox = await n.page.evaluate(() => { const el = [...document.querySelectorAll('body div')].find((d) => { const r = d.getBoundingClientRect(); return Math.round(r.top) === 44 && r.width > innerWidth - 100 && r.height < 60; }); if (!el) return null; const slot = el.getBoundingClientRect(); let bottom = 0; let right = 0; for (const c of el.querySelectorAll('*')) { if (c.closest('[role="menu"]')) continue; const b = c.getBoundingClientRect(); if (b.width > 0) { bottom = Math.max(bottom, b.bottom); right = Math.max(right, b.right); } } const d = document.documentElement; return { oneLine: bottom <= slot.bottom + 0.5, inside: right <= slot.right + 0.5, scroll: d.scrollWidth > d.clientWidth || d.scrollHeight > d.clientHeight }; });
    await n.page.getByRole('button', { name: 'Export', exact: true }).click(); await n.wait(300);
    await n.page.getByRole('menuitem', { name: /Clear all verdicts/ }).click(); await n.wait(300);
    const mm = await menuState(n.page);
    check('D-37 1024px: the sample bar is one line inside the window, no page scroll; the armed menu fits, on top, nothing cut', barBox && barBox.oneLine && barBox.inside && !barBox.scroll && mm.inViewport && mm.onTop && mm.inside && mm.cut.length === 0, { barBox, cut: mm.cut });
    await n.shot('d46_9_armed_1024');
    await n.context.close();
  }

  // ---- no sample yet (a scene still loading): the menu is disabled, as Export was
  {
    const l = await open(browser, { waitCanvas: false });
    await l.page.route('**/scenes/scene-1100/frames.json', (route) => setTimeout(() => route.continue(), 12000));
    await l.page.goto(require('./lib').URL, { waitUntil: 'load', timeout: 120000 });
    await l.page.waitForSelector(`${SEL.view3d} canvas`, { timeout: 60000 }); await l.wait(2500);
    await l.mode('Evaluate');
    await l.page.locator('button[aria-label="Sample check"]').click({ force: true }); await l.wait(1500);
    const exportBtn = l.page.getByRole('button', { name: 'Export', exact: true });
    const present = await exportBtn.count();
    check('D-38 while the sample cannot be drawn yet, "Export ▼" is disabled (no download, no import, no clear)', present === 0 || (await exportBtn.isDisabled()), `buttons: ${present}`);
    await l.context.close();
  }

  // ---- the user's own exported sample file (read only)
  if (USER_FILE && fs.existsSync(USER_FILE)) {
    const bytes = fs.readFileSync(USER_FILE);
    const raw = JSON.parse(bytes.toString('utf8'));
    const u = await open(browser);
    await u.load();
    await u.mode('Evaluate');
    await u.page.locator('button[aria-label="Sample check"]').click(); await u.wait(4000);
    await u.chooseFile(USER_FILE);
    const x = await u.dialog();
    const c = raw.summary.counts;
    check(`D-39 the user's exported sample file opens: Verdicts 0 | ${raw.summary.judged} (${c['real-object']} · ${c['model-wrong']} · ${c.unclear}), nothing unusable`, x && x.alert === null && x.rows[0] === `Verdicts|0|${raw.summary.judged}|${c['real-object']} real object · ${c['model-wrong']} model wrong · ${c.unclear} unclear` && x.rows[2].startsWith('Cannot be used||0|'), x && (x.alert || x.rows.join(' ; ')));
    await u.shot('d46_10_user_file');
    await u.dialogButton('Import').click(); await u.wait(600);
    const stored = JSON.parse(await u.scopeJson(REVIEW_KEY, 'reviews', 'nuscenes-false-alarms'));
    const same = raw.items.filter((it) => it.verdict).every((it) => { const r = (stored.find(([k]) => k === `${it.frameId}/${it.predictionId}`) || [])[1]; return r && r.reviewedAt === it.judgedAt; });
    check('D-40 …and imports into an empty browser: every verdict with its own time', stored.length === raw.summary.judged && same, `stored ${stored.length}`);
    // exporting again gives the same items as the file
    await u.dialogButton('Close').last().click(); await u.wait(400);
    await u.page.getByRole('button', { name: 'Export', exact: true }).click(); await u.wait(300);
    const [dl3] = await Promise.all([u.page.waitForEvent('download'), u.page.getByRole('menuitem', { name: /Download JSON/ }).click()]);
    const again = path.join(TMP, 'again.json'); await dl3.saveAs(again);
    const re = JSON.parse(fs.readFileSync(again, 'utf8'));
    check('D-41 exported again, the file has the same items, summary and population as the user\'s file (only the export time differs)', JSON.stringify(re.items) === JSON.stringify(raw.items) && JSON.stringify(re.summary) === JSON.stringify(raw.summary) && JSON.stringify(re.population) === JSON.stringify(raw.population));
    check('D-42 the user\'s file itself was not changed (byte for byte)', Buffer.compare(bytes, fs.readFileSync(USER_FILE)) === 0);
    await u.context.close();
  } else {
    note('D-39..42 skipped: no user file given');
  }

  fs.rmSync(TMP, { recursive: true, force: true });
  await browser.close();
  process.exit(finish('d') === 0 ? 0 : 1);
})().catch((e) => { console.error('SCRIPT ERROR', e); finish('d'); process.exit(2); });
