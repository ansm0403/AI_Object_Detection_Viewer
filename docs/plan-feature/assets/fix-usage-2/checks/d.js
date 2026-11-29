// Bundle D (2026-11-30): Explore and the sample check, wording — findings #9
// (a preset replaces the conditions), #12 (two lists called "Results"), #40
// ("K / J" here, "J / K" there), #41 (the condition form remembered its last
// kind), #43 (a model condition's value read as a number of objects), #39 (a
// finished sample of 100 read as half of 200).
// Drives the production build on :3100 in a fresh browser.
//   usage: node d.js <repoRoot> <outDir>
const { SEL, launch, open, OUT, REPO, check, note, finish, fs, path } = require('../../fix-usage/checks/lib');

(async () => {
  const browser = await launch();
  const s = await open(browser);
  const { page, wait } = s;
  await s.load();

  const listTitle = () => page.evaluate(() => { const sec = document.querySelector('section[aria-label="Objects"]'); const h = sec.querySelector('h2, h3'); return { title: h ? h.innerText.replace(/\s+/g, ' ').trim() : null, headHeight: Math.round(h.closest('div').getBoundingClientRect().height), hint: (sec.innerText.match(/[JK] \/ [JK] to step/) || [null])[0] }; });
  const frameNo = async () => Number(((await s.text('header', 300)).match(/Frame (\d+)\//) || [])[1]);
  const sceneName = () => page.evaluate(() => document.querySelector('button[aria-label^="Scene:"]').innerText.replace(/\s+/g, ' ').trim().split(' ')[0]);
  const bar = () => page.evaluate(() => { const t = [...document.querySelectorAll('span')].find((x) => /^Find frames where$/i.test(x.innerText.trim())); const b = t.parentElement; return { conditions: b.children[1].innerText.replace(/\s+/g, ' ').replace(/ ?\+ condition$/, '').trim(), presets: Object.fromEntries([...b.querySelectorAll('button[aria-pressed]')].map((p) => [p.innerText.trim(), { on: p.getAttribute('aria-pressed') === 'true', title: p.title }])) }; });
  const editor = () => page.evaluate(() => { const d = document.querySelector('[role="dialog"][aria-label="Add a condition"]'); if (!d) return null; const sel = d.querySelectorAll('select'); const inputs = [...d.querySelectorAll('input')].map((i) => i.value); return { kind: sel[0].options[sel[0].selectedIndex].text, fields: [...d.querySelectorAll('label')].map((l) => l.innerText.split('\n')[0].trim()), cls: sel[1] ? sel[1].value : null, inputs }; });
  const openEditor = async () => { await page.locator('button', { hasText: /^\+ condition$/ }).click(); await wait(450); };
  const thisFrame = () => page.evaluate(() => { const h = [...document.querySelectorAll('section[aria-label="Details"] h3')].find((x) => /^This frame/i.test(x.innerText.trim())); const li = h ? h.parentElement.querySelector('li') : null; const panel = document.querySelector('section[aria-label="Details"]').getBoundingClientRect(); return li ? { text: li.innerText.replace(/\s+/g, ' ').replace(/\s*\(needs/, ' (needs').trim(), height: Math.round(li.getBoundingClientRect().height), inside: li.getBoundingClientRect().right <= panel.right + 0.5, cut: [...li.querySelectorAll('span')].some((el) => el.scrollWidth > el.clientWidth + 1) } : null; });

  // ------------------------------------------------------------------ #12 / #40
  await s.mode('Evaluate'); await wait(1500);
  const ev = await listTitle();
  await s.mode('Explore'); await wait(1500);
  const ex = await listTitle();
  check('D-01 #12 Explore\'s list is "Matches 404"; Evaluate\'s keeps "Results N" — two names for two kinds of list', /^Matches\s*404$/i.test(ex.title) && /^Results\s*\d+$/i.test(ev.title), `${ex.title} · ${ev.title}`);
  check('D-02 #40 both lists say "J / K to step" (Explore used to say "K / J")', ex.hint === 'J / K to step' && ev.hint === 'J / K to step', `${ex.hint} · ${ev.hint}`);
  const f0 = await frameNo();
  await page.keyboard.press('j'); await wait(2200); const f1 = await frameNo(); const sc1 = await sceneName();
  await page.keyboard.press('j'); await wait(1500); const f2 = await frameNo();
  await page.keyboard.press('k'); await wait(1500); const f3 = await frameNo();
  check('D-03 #40 … and the keys do that: J opens the next frame of the list, K the one before', f2 === f1 + 1 && f3 === f1, `frame ${f0} → J ${sc1} #${f1} → J #${f2} → K #${f3}`);

  // ------------------------------------------------------------------ #9
  const b0 = await bar();
  check('D-04 #9 no condition on screen: a preset\'s tooltip is what it searches for, nothing more', b0.presets.Crowded.title === 'At least 5 pedestrians within 20 m of the car' && !b0.presets.Crowded.on, b0.presets.Crowded.title);
  // ------------------------------------------------------------------ #41
  await openEditor();
  const e0 = await editor();
  check('D-05 #41 the form opens on "Objects of a class" with its three fields', e0.kind === 'Objects of a class' && e0.fields.join('|') === 'Count|Class|Within (m)|At least', JSON.stringify(e0));
  await page.locator('[role="dialog"] select').first().selectOption({ label: 'Scene is a night scene' }); await wait(300);
  await page.locator('[role="dialog"] button', { hasText: /^Add$/ }).click(); await wait(900);
  await openEditor();
  const e1 = await editor();
  check('D-06 #41 after adding "night scene" it opens on "Objects of a class" again (it used to open on the night kind, with one field)', e1.kind === 'Objects of a class' && e1.fields.length === 4, JSON.stringify(e1));
  await s.shot('d01_editor_reopened');
  await page.locator('[role="dialog"] select').nth(1).selectOption('car'); await wait(200);
  await page.locator('[role="dialog"] input').nth(0).fill('30'); await page.locator('[role="dialog"] input').nth(1).fill('2'); await wait(200);
  await page.locator('[role="dialog"] button', { hasText: /^Add$/ }).click(); await wait(900);
  await openEditor();
  const e2 = await editor();
  check('D-07 #41 the class and the numbers of the last condition are kept (they are what changes between two similar conditions)', e2.kind === 'Objects of a class' && e2.cls === 'car' && e2.inputs.join('|') === '30|2', JSON.stringify(e2));
  await page.locator('[role="dialog"] select').first().selectOption({ label: 'Boxes without LiDAR points' }); await wait(200);
  await page.keyboard.press('Escape'); await wait(400);
  await openEditor();
  const e3 = await editor();
  check('D-08 #41 a kind chosen and then abandoned (Esc) is not remembered either', e3.kind === 'Objects of a class', e3.kind);
  await page.keyboard.press('Escape'); await wait(400);

  // ------------------------------------------------------------------ #9 again, with two conditions on screen
  const b1 = await bar();
  check('D-09 #9 two conditions on screen ("night scene", "car within 30 m ≥ 2"): the tooltip says a click replaces them', /night scene/.test(b1.conditions) && /car within 30 m ≥ 2/.test(b1.conditions) && b1.presets.Crowded.title === 'At least 5 pedestrians within 20 m of the car. Click: replaces the 2 conditions on screen.', `${b1.conditions} | ${b1.presets.Crowded.title}`);
  await page.locator('button[aria-pressed]', { hasText: /^Crowded$/ }).click(); await wait(1200);
  const b2 = await bar();
  check('D-10 #9 (as before) the click replaced them — and the active preset\'s tooltip now says what a second click does', b2.conditions === 'person within 20 m ≥ 5 ×' && b2.presets.Crowded.on && b2.presets.Crowded.title === 'At least 5 pedestrians within 20 m of the car. Click again: clear the search.', `${b2.conditions} | ${b2.presets.Crowded.title}`);
  check('D-11 #9 the other presets say they would replace the one condition', /Click: replaces the condition on screen\.$/.test(b2.presets.Night.title), b2.presets.Night.title);
  await page.locator('button[aria-pressed]', { hasText: /^Crowded$/ }).click(); await wait(900);
  check('D-12 #9 (as before) the second click cleared the search', /no condition — every frame is listed/.test((await bar()).conditions));

  // ------------------------------------------------------------------ #43
  await s.scene('scene-0916');
  await page.locator('button[aria-pressed]', { hasText: /^Model missed/ }).click(); await wait(2500);
  await page.locator('button[aria-label="Reset to first frame"]').click(); await wait(1200);
  const t0 = await thisFrame(); const b3 = await bar();
  check('D-13 #43 "Model missed ≥ 15", scene-0916 frame 1: the panel says "23 labels missed, added over the 6 photos (needs ≥ 15)"', t0 && t0.text === '23 labels missed, added over the 6 photos (needs ≥ 15)', t0 && t0.text);
  check('D-14 #43 … on one line, inside the panel, not cut; the chip keeps its short name', t0.height <= 20 && t0.inside && !t0.cut && b3.conditions === 'model missed ≥ 15 ×', `${t0.height}px · ${b3.conditions}`);
  const rowTitle = await page.evaluate(() => { const v = document.querySelector('section[aria-label="Objects"] li span.text-amber-300'); return v ? `${v.innerText.trim()} | ${v.title}` : null; });
  check('D-15 #43 a row of the list shows the number and its tooltip says what it adds up', /^\d+ \| \d+ labels missed, added over the frame’s photos$/.test(rowTitle), rowTitle);
  await s.shot('d02_model_missed');
  await s.mode('Evaluate'); await wait(1800);
  const frameRow = ((await s.text(SEL.details, 900)).match(/Frame 1 (\d+) missed/) || [])[1];
  check('D-16 #43 the same number is Evaluate\'s "Frame 1 … missed" for the six photos', frameRow === '23', `Frame 1 ${frameRow} missed`);
  await s.mode('Explore'); await wait(1500);
  await page.locator('button[aria-pressed]', { hasText: /^Unlabelled\?/ }).click(); await wait(2500);
  const t1 = await thisFrame();
  check('D-17 #43 the longest wording ("N false alarms with no label nearby, added over the 6 photos") stays inside the panel and is not cut (it may take two lines)', t1 && /^\d+ false alarms? with no label nearby, added over the 6 photos \(needs ≥ 3\)$/.test(t1.text) && t1.inside && !t1.cut, t1 && `${t1.text} · ${t1.height}px`);
  await page.locator('button[aria-pressed]', { hasText: /^Crowded$/ }).click(); await wait(1500);
  const t2 = await thisFrame();
  check('D-18 #43 a condition about boxes is worded as before ("N person within 20 m")', t2 && /^\d+ person within 20 m \(needs ≥ 5\)$/.test(t2.text), t2 && t2.text);
  await page.getByRole('button', { name: 'Clear search', exact: true }).click(); await wait(800);
  check('D-19 no page error (Explore)', s.errors.length === 0, s.errors.slice(0, 2));

  // ------------------------------------------------------------------ #39
  const judgedFile = path.join(REPO, 'docs/evaluation/false-alarm-sample_20261127-1018.json');
  const bytes = fs.readFileSync(judgedFile);
  const progress = () => page.evaluate(() => { const sec = document.querySelector('section[aria-label="Details"]'); const h = sec.querySelector('section[aria-label="Estimate"] h3'); /* "Estimate so far", or "Estimate" once every item is judged */ const row = h ? h.parentElement.innerText.replace(/\s+/g, ' ').trim() : ''; return { text: row.replace(/^ESTIMATE( SO FAR)?\s*/i, '') || null, rowHeight: h ? Math.round(h.parentElement.getBoundingClientRect().height) : null, list: document.querySelector('section[aria-label="Objects"]').innerText.replace(/\s+/g, ' ').slice(0, 60) }; });
  const size = async (n) => { await page.locator('[aria-label="Sample size"] button', { hasText: new RegExp(`^${n}$`) }).click(); await wait(1300); };
  await s.mode('Evaluate'); await wait(1500);
  await page.locator('button[aria-label="Sample check"]').click(); await wait(4000);
  for (const k of ['a', 'r', 'u']) { await wait(900); await page.keyboard.press(k); await wait(600); }
  const p3 = await progress();
  await size(200); const p3b = await progress();
  check('D-20 #39 three verdicts: "3 of 100 judged — not final", and at size 200 "3 of 200 judged — not final" (nothing is finished)', p3.text === '3 of 100 judged — not final' && p3b.text === '3 of 200 judged — not final', `${p3.text} | ${p3b.text}`);
  await size(100);
  await s.chooseFile(judgedFile);
  await page.locator('[role="dialog"] label', { hasText: /Replace with the file/ }).click(); await wait(300);
  await s.dialogButton('Import').click(); await wait(900);
  await s.dialogButton('Close').click(); await wait(700);
  check('D-21 #39 the judged file of the repository (100 verdicts) was read, not changed', Buffer.compare(bytes, fs.readFileSync(judgedFile)) === 0);
  const p100 = await progress();
  await size(200); const p200 = await progress();
  await s.shot('d03_sample_200');
  await size(300); const p300 = await progress();
  check('D-22 #39 all 100 judged: "100 of 100 judged"', p100.text === '100 of 100 judged', p100.text);
  check('D-23 #39 the same verdicts at size 200: "100 of 200 judged · first 100 done" (it used to say "— not final")', p200.text === '100 of 200 judged · first 100 done' && p200.rowHeight <= 22, `${p200.text} · ${p200.rowHeight}px`);
  check('D-24 #39 … and at 300: "100 of 300 judged · first 100 done"', p300.text === '100 of 300 judged · first 100 done', p300.text);
  await size(200);
  await page.locator(`${SEL.list} li`).first().click(); await wait(900);
  await page.keyboard.press('c'); await wait(800);
  const p99 = await progress();
  check('D-25 #39 one of the first hundred cleared: "99 of 200 judged — not final" (the first 100 are no longer done)', p99.text === '99 of 200 judged — not final', p99.text);
  await page.keyboard.press('a'); await wait(900);
  check('D-26 #39 judged again: back to "100 of 200 judged · first 100 done"', (await progress()).text === '100 of 200 judged · first 100 done', (await progress()).text);
  check('D-27 no page error (sample check)', s.errors.length === 0, s.errors.slice(0, 2));
  await s.context.close();

  // ------------------------------------------------------------------ narrow windows
  for (const [w, h] of [[1280, 720], [1024, 768]]) {
    const n = await open(browser, { width: w, height: h });
    await n.load();
    await n.mode('Explore'); await n.wait(1500);
    await n.page.locator('button[aria-pressed]', { hasText: /^Unlabelled\?/ }).click(); await n.wait(2500);
    const m = await n.page.evaluate(() => {
      const list = document.querySelector('section[aria-label="Objects"]'); const head = list.querySelector('h2, h3').closest('div'); const order = list.querySelector('select').closest('div');
      const h3 = [...document.querySelectorAll('section[aria-label="Details"] h3')].find((x) => /^This frame/i.test(x.innerText.trim())); const li = h3.parentElement.querySelector('li'); const panel = document.querySelector('section[aria-label="Details"]').getBoundingClientRect();
      return { head: head.innerText.replace(/\s+/g, ' ').trim(), headHeight: Math.round(head.getBoundingClientRect().height), orderHeight: Math.round(order.getBoundingClientRect().height), hint: (order.innerText.match(/[JK] \/ [JK] to step/) || [null])[0], value: li.innerText.replace(/\s+/g, ' ').replace(/\s*\(needs/, ' (needs').trim(), valueLines: Math.round(li.getBoundingClientRect().height / 16), valueInside: li.getBoundingClientRect().right <= panel.right + 0.5, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth };
    });
    check(`D-${w === 1280 ? 28 : 29} ${w}px Explore: the title line ("Matches N · n of 10 scenes") and the Order line with "J / K to step" are one line each; the longest value wording is inside the panel`, /^Matches\s*\d+ \d+ of 10 scenes$/i.test(m.head) && m.headHeight <= 34 && m.orderHeight <= 34 && m.hint === 'J / K to step' && m.valueInside && !m.sideways, JSON.stringify(m));
    note(`   ${w}px: the longest value wording takes`, `${m.valueLines} line(s)`);
    await n.shot(`d04_explore_${w}`);
    await n.mode('Evaluate'); await n.wait(1500);
    await n.page.locator('button[aria-label="Sample check"]').click(); await n.wait(4000);
    await n.chooseFile(judgedFile);
    await n.dialogButton('Import').click(); await n.wait(900);
    await n.dialogButton('Close').click(); await n.wait(700);
    await n.page.locator('[aria-label="Sample size"] button', { hasText: /^200$/ }).click(); await n.wait(1300);
    const p = await n.page.evaluate(() => { const sec = document.querySelector('section[aria-label="Details"]'); const h3 = [...sec.querySelectorAll('h3')].find((x) => /Estimate so far/i.test(x.innerText)); const row = h3.parentElement; return { text: row.innerText.replace(/\s+/g, ' ').trim(), height: Math.round(row.getBoundingClientRect().height), cut: [...row.querySelectorAll('*')].some((el) => el.scrollWidth > el.clientWidth + 1) }; });
    check(`D-${w === 1280 ? 30 : 31} ${w}px sample check: "ESTIMATE SO FAR 100 of 200 judged · first 100 done" is one line, not cut`, /^ESTIMATE SO FAR 100 of 200 judged · first 100 done$/i.test(p.text) && p.height <= 22 && !p.cut, JSON.stringify(p));
    await n.shot(`d05_sample_${w}`);
    await n.context.close();
  }
  check('D-32 the judged file is still byte-identical at the end', Buffer.compare(bytes, fs.readFileSync(judgedFile)) === 0);

  await browser.close();
  process.exit(finish('d') ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
