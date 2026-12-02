// Bundle B (2026-11-30): the Review list and panel — findings #17 (the list's
// distance and the distance filter disagreed), #21 ("0 to review" with a filter
// on), #22 (the practice score card), #47 (what a downloaded file covers).
// Drives the production build on :3100 in a fresh browser.
//   usage: node b.js <repoRoot> <outDir>
const { SEL, launch, open, OUT, check, note, finish, fs, path } = require('../../fix-usage/checks/lib');

(async () => {
  const browser = await launch();
  const s = await open(browser);
  const { page, wait } = s;
  await s.load();

  const setDistance = async (v) => {
    await page.evaluate((v) => { const el = document.querySelector('input[type="range"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
    await wait(800);
  };
  const rows = () => page.evaluate(() => [...document.querySelectorAll('section[aria-label="Objects"] li')].map((li) => {
    const id = li.querySelector('span.font-mono');
    const dist = [...li.querySelectorAll('span')].find((x) => / m$/.test(x.innerText.trim()) && x.children.length === 0);
    const status = li.querySelector('[aria-label="Not reviewed"], [title="Not reviewed"]');
    return { id: id ? id.getAttribute('title').slice(0, 6) : null, dist: dist ? dist.innerText.trim() : null, bright: getComputedStyle(li).opacity === '1', unreviewed: !!status, overlap: dist && id ? dist.getBoundingClientRect().right > id.getBoundingClientRect().left + 0.5 : null, name: (li.querySelector('span.truncate') || {}).innerText, nameCut: (() => { const n = li.querySelector('span.truncate'); return n ? n.scrollWidth > n.clientWidth : null; })() };
  }));
  const queue = () => page.evaluate(() => { const q = document.querySelector('section[aria-label="Objects"] span[title^="Unreviewed boxes in this list"]'); return q ? { text: q.innerText.replace(/\s+/g, ' ').trim(), title: q.title, amber: q.querySelector('[data-part="queue-hidden"]') ? getComputedStyle(q.querySelector('[data-part="queue-hidden"]')).color : null } : null; });
  const greenLine = () => page.evaluate(() => { const b = [...document.querySelectorAll('section[aria-label="Details"] button')].find((x) => /^Next frame/.test(x.innerText.trim())); const box = b ? b.parentElement : [...document.querySelectorAll('section[aria-label="Details"] div')].find((d) => /Every box is reviewed|Nothing left with these filters/.test(d.innerText) && d.children.length <= 2); return box ? { text: box.innerText.replace(/\s+/g, ' ').trim(), height: Math.round(box.getBoundingClientRect().height) } : null; });

  // ------------------------------------------------------------------ #17
  const all = await rows();
  check('B-01 #17 every row of the list prints its distance with one decimal ("22.5 m")', all.length === 40 && all.every((r) => /^\d+\.\d m$/.test(r.dist)), all.slice(0, 5).map((r) => r.dist).join(' · '));
  // the printed value against the box centre shown in the panel (two decimals each → 0.02 m of slack)
  const compared = [];
  for (const i of [0, 1, 2, 7, 15, 24, 31, 39]) {
    await s.rows().nth(i).click(); await wait(300);
    const c = await page.evaluate(() => { const t = document.querySelector('section[aria-label="Details"]').innerText.match(/Centre\s*(-?[\d.]+,\s*-?[\d.]+,\s*-?[\d.]+)/); return t ? t[1].split(',').map(Number) : null; });
    const d = Math.hypot(...c); const printed = Number(all[i].dist.replace(' m', ''));
    compared.push({ id: all[i].id, centre: +d.toFixed(2), printed, ok: printed >= d - 0.02 && printed < d + 0.12 });
  }
  check('B-02 #17 the printed value is the box distance rounded UP to 0.1 m (8 rows, against the centre in the panel)', compared.every((c) => c.ok), compared.map((c) => `${c.id} ${c.centre}→${c.printed}`).join(' · '));
  await page.mouse.click(700, 560); await wait(300);
  let mismatches = []; const perMax = [];
  for (const max of [10, 15, 20, 25, 30, 35, 40, 45]) {
    await setDistance(max);
    const now = await rows();
    const bad = now.filter((r) => r.bright !== (Number(r.dist.replace(' m', '')) <= max));
    mismatches = mismatches.concat(bad.map((r) => `${max}:${r.id}:${r.dist}`));
    perMax.push(`${max}m→${now.filter((r) => r.bright).length}`);
  }
  check('B-03 #17 at eight filter settings: a row is shown exactly when its printed distance is within the filter (40 rows each)', mismatches.length === 0, mismatches.length ? mismatches.join(' ') : perMax.join(' '));
  await setDistance(30);
  const at30 = await rows();
  const b82555 = at30.find((r) => r.id === 'b82555');
  check('B-04 #17 the row that used to read "30 m" and was hidden at 30 m (b82555) now reads more than 30.0 m — and is hidden', b82555 && Number(b82555.dist.replace(' m', '')) > 30 && !b82555.bright, JSON.stringify(b82555));
  check('B-05 #17 the distance does not run into the id next to it, and the wider number does not cut "person" or "car" short', at30.every((r) => r.overlap === false) && at30.filter((r) => /^(person|car|truck|bus)$/.test(r.name)).every((r) => r.nameCut === false), `cut names: ${JSON.stringify([...new Set(at30.filter((r) => r.nameCut).map((r) => r.name))])}`);
  await s.shot('b01_distance_30');
  await s.frame(20); await wait(1200);
  await setDistance(20);
  const f20 = await rows();
  check('B-06 #17 another frame (20), filter 20 m: the same agreement', f20.length > 0 && f20.every((r) => r.bright === (Number(r.dist.replace(' m', '')) <= 20)), `${f20.filter((r) => r.bright).length} of ${f20.length} shown`);
  await page.locator('button[aria-label="Reset to first frame"]').click(); await wait(1000);

  // ------------------------------------------------------------------ #21
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click(); await wait(600);
  const q0 = await queue();
  check('B-07 #21 no filter: "40 to review", nothing about hidden boxes', q0.text === '40 to review' && q0.title === 'Unreviewed boxes in this list (after filters)', JSON.stringify(q0));
  await setDistance(15);
  const listed = (await rows()).filter((r) => r.bright).map((r) => r.id);
  const q1 = await queue();
  check(`B-08 #21 filter 15 m (${listed.length} listed): "${listed.length} to review · ${40 - listed.length} hidden", the hidden part in amber`, q1.text === `${listed.length} to review · ${40 - listed.length} hidden` && /^rgba?\(252, 211, 77/.test(q1.amber), JSON.stringify(q1));
  check('B-09 #21 its tooltip says whose boxes are hidden and by what', new RegExp(`${40 - listed.length} more unreviewed boxes of this frame are hidden by the filters\\.$`).test(q1.title), q1.title);
  for (const id of listed) { await s.row(id).click(); await wait(700); await page.keyboard.press('a'); await wait(500); }
  await wait(600);
  const q2 = await queue(); const g2 = await greenLine();
  check('B-10 #21 every listed box approved: "0 to review · 35 hidden"', q2.text === `0 to review · ${40 - listed.length} hidden`, q2.text);
  check('B-11 #21 the green line says the LIST is done: "List done · 35 hidden by filters", with "Next frame N", on one line', g2 && g2.text === `List done · ${40 - listed.length} hidden by filters Next frame N` && g2.height <= 34, JSON.stringify(g2));
  const bar = await page.evaluate(() => { const q = document.querySelector('section[aria-label="Objects"] span[title^="Unreviewed boxes in this list"]'); const row = q.parentElement; const sel = row.querySelector('select'); return { barHeight: Math.round(row.getBoundingClientRect().height), select: Math.round(sel.getBoundingClientRect().width), countInside: q.getBoundingClientRect().right <= row.getBoundingClientRect().right }; });
  check('B-12 #21 the bar under the list title is still one line and the Order control keeps its width', bar.barHeight <= 28 && bar.countInside && bar.select >= 80, JSON.stringify(bar));
  await s.shot('b02_list_done_hidden');
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click(); await wait(700);
  const q3 = await queue(); const g3 = await greenLine();
  check('B-13 #21 "Reset filters": "35 to review", no hidden part, the green line is gone', q3.text === `${40 - listed.length} to review` && q3.amber === null && g3 === null, `${q3.text} · ${JSON.stringify(g3)}`);
  // a class filter hides boxes too
  await page.locator('button[aria-label="car"]').first().click(); await wait(700);
  const q4 = await queue(); const shown4 = (await rows()).filter((r) => r.bright);
  check('B-14 #21 a class filter counts the same way (only "car" on)', new RegExp(`^${shown4.filter((r) => !listed.includes(r.id)).length} to review · \\d+ hidden$`).test(q4.text), `${q4.text} · ${shown4.length} listed`);
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click(); await wait(600);

  // ------------------------------------------------------------------ #47 (real annotations)
  const menu = async () => { await page.locator('header button', { hasText: /^Export/ }).click(); await wait(400); return page.evaluate(() => { const m = document.querySelector('[role="menu"]'); return { head: m.querySelector('p').innerText.trim(), notes: [...m.querySelectorAll('p')].slice(1).map((p) => p.innerText.trim()), items: [...m.querySelectorAll('button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()), heights: [...m.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().height)), cut: [...m.querySelectorAll('span, p')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.innerText.slice(0, 30)), inside: m.getBoundingClientRect().right <= innerWidth && m.getBoundingClientRect().left >= 0 }; }); };
  const download = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator('[role="menu"] button', { hasText: /Download JSON/ }).click()]); const f = path.join(OUT, d.suggestedFilename()); await d.saveAs(f); const j = JSON.parse(fs.readFileSync(f, 'utf8')); fs.unlinkSync(f); return j; };
  const m1 = await menu();
  check('B-15 #47 real annotations: the download items say what the file covers — "all 10 scenes · for tools" / "… · for spreadsheets"', m1.items[0] === 'Download JSON all 10 scenes · for tools' && m1.items[1] === 'Download CSV all 10 scenes · for spreadsheets', m1.items.slice(0, 2).join(' / '));
  check('B-16 #47 the first line still counts the records ("5 reviewed boxes in all scenes · saved in this browser")', m1.head === `${listed.length} reviewed boxes in all scenes · saved in this browser`, m1.head);
  check('B-17 #47 the other items are as before; every item is one line; nothing is cut; the menu is inside the window', m1.items[2] === 'Import JSON… a file exported here' && /^Delete all reviews… all scenes$/.test(m1.items[3]) && m1.heights.every((h) => h <= 32) && m1.cut.length === 0 && m1.inside, `${m1.items.slice(2).join(' / ')} · heights ${m1.heights.join(',')} · cut ${JSON.stringify(m1.cut)}`);
  await s.shot('b03_menu_real');
  const file1 = await download();
  check('B-18 #47 … and the file does cover 10 scenes', Array.isArray(file1.scenes) && file1.scenes.length === 10 && file1.practice === false, `${file1.scenes.length} scenes, practice ${file1.practice}`);
  await page.keyboard.press('Escape'); await wait(300);

  // ------------------------------------------------------------------ #22 + #47 (practice)
  await s.practiceBtn().click(); await wait(4500);
  await s.rows().first().click(); await wait(800);
  const card = () => page.evaluate(() => { const h = [...document.querySelectorAll('h3')].find((x) => /^Practice score$/i.test(x.innerText.trim())); if (!h) return null; const sec = h.closest('section'); const panel = document.querySelector('section[aria-label="Details"]').getBoundingClientRect(); const clean = (el) => (el ? el.innerText.replace(/\s+/g, ' ').trim() : null); const a = sec.querySelector('[data-part="score-frame"]'); const b = sec.querySelector('[data-part="score-scene"]'); return { frame: clean(a), scene: clean(b), all: clean(sec), labelsAligned: Math.abs(a.querySelector('dl').getBoundingClientRect().left - b.querySelector('dl').getBoundingClientRect().left) < 1, rowHeights: [a, b].map((x) => Math.round(x.getBoundingClientRect().height)), visible: [...sec.querySelectorAll('p')].pop().getBoundingClientRect().bottom <= panel.bottom + 1, cardHeight: Math.round(sec.getBoundingClientRect().height) }; });
  const c0 = await card();
  check('B-19 #22 the score card has a row per scope: "This frame Found 0 / 4 Missed 0 False alarms 0"', c0 && c0.frame === 'This frame Found 0 / 4 Missed 0 False alarms 0', c0 && c0.frame);
  check('B-20 #22 … and "All frames Found 0 / 242"', c0.scene === 'All frames Found 0 / 242', c0.scene);
  check('B-21 #22 the old sentence "This frame · all frames … found" is gone', !/This frame · all frames/.test(c0.all) && !/\d found/.test(c0.all), c0.all.slice(0, 160));
  check('B-22 #22 the two rows line up, each is one line, and the last line of the card is in view without scrolling (1536×700, an unreviewed box selected)', c0.labelsAligned && c0.rowHeights.every((h) => h <= 20) && c0.visible, `rows ${c0.rowHeights.join(',')} px · card ${c0.cardHeight} px · in view ${c0.visible}`);
  await s.shot('b04_practice_card');
  // find a planted error through "Reveal answers", reject it
  await page.locator('button', { hasText: /^Reveal answers$/ }).click(); await wait(400);
  const planted = page.locator('section[aria-label="Details"] ul button[title$="click to select"]').first();
  const plantedId = (await planted.innerText()).trim().split(/\s+/)[0];
  await planted.click(); await wait(800);
  await page.keyboard.press('r'); await wait(700);
  await s.rows().nth(3).click(); await wait(700);
  const c1 = await card();
  check(`B-23 #22 one planted error (${plantedId}) rejected: "This frame Found 1 / 4 …", "All frames Found 1 / 242 0 with the matching reason"`, c1 && /^This frame Found 1 \/ 4 Missed 0 False alarms 0$/.test(c1.frame) && c1.scene === 'All frames Found 1 / 242 0 with the matching reason', c1 && `${c1.frame} | ${c1.scene}`);
  await s.frame(2); await wait(1200); await s.rows().first().click(); await wait(700);
  const c2 = await card();
  check('B-24 #22 on another frame the first row starts over and the second keeps the scene total', c2 && /^This frame Found 0 \/ \d+ /.test(c2.frame) && /^All frames Found 1 \/ 242/.test(c2.scene), c2 && `${c2.frame} | ${c2.scene}`);
  await s.shot('b05_practice_card_found');
  const m2 = await menu();
  check('B-25 #47 practice set: the items say "this scene only · for tools" / "… · for spreadsheets"', m2.items[0] === 'Download JSON this scene only · for tools' && m2.items[1] === 'Download CSV this scene only · for spreadsheets', m2.items.slice(0, 2).join(' / '));
  check('B-26 #47 the first line counts the practice records; the note about the practice file is still there; nothing cut', /^1 reviewed box in all scenes/.test(m2.head) && m2.notes.some((n) => /covers the practice set of the scene on screen only/.test(n)) && m2.cut.length === 0 && m2.heights.every((h) => h <= 32), `${m2.head} · ${JSON.stringify(m2.notes)}`);
  await s.shot('b06_menu_practice');
  const file2 = await download();
  check('B-27 #47 … and the practice file covers one scene', Array.isArray(file2.scenes) && file2.scenes.length === 1 && file2.practice === true, `${file2.scenes.length} scene, practice ${file2.practice}`);
  await page.keyboard.press('Escape'); await wait(300);
  check('B-28 no page error', s.errors.length === 0, s.errors.slice(0, 2));
  await s.context.close();

  // ------------------------------------------------------------------ narrow windows
  for (const [w, h] of [[1280, 720], [1024, 768]]) {
    const n = await open(browser, { width: w, height: h });
    await n.load();
    await n.page.evaluate(() => { const el = document.querySelector('input[type="range"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '15'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await n.wait(900);
    const m = await n.page.evaluate(() => {
      const list = document.querySelector('section[aria-label="Objects"]');
      const q = list.querySelector('span[title^="Unreviewed boxes in this list"]'); const row = q.parentElement; const sel = row.querySelector('select');
      const lis = [...list.querySelectorAll('li')].map((li) => { const id = li.querySelector('span.font-mono'); const dist = [...li.querySelectorAll('span')].find((x) => /^\d+\.\d m$/.test(x.innerText.trim()) && x.children.length === 0); const name = li.querySelector('span.truncate'); return { text: name ? name.innerText : '', nameCut: name ? name.scrollWidth > name.clientWidth : false, cut: dist.scrollWidth > dist.clientWidth + 1, overlap: id.getBoundingClientRect().width > 0 && dist.getBoundingClientRect().right > id.getBoundingClientRect().left + 0.5, name: name ? Math.round(name.getBoundingClientRect().width) : null, inside: li.scrollWidth <= li.clientWidth + 1 }; });
      return { queue: q.innerText.replace(/\s+/g, ' ').trim(), barHeight: Math.round(row.getBoundingClientRect().height), select: Math.round(sel.getBoundingClientRect().width), countInside: q.getBoundingClientRect().right <= row.getBoundingClientRect().right, distCut: lis.filter((l) => l.cut).length, overlap: lis.filter((l) => l.overlap).length, rowsOverflow: lis.filter((l) => !l.inside).length, narrowestName: Math.min(...lis.map((l) => l.name)), cutNames: [...new Set(lis.filter((l) => l.nameCut).map((l) => l.text))], natural: null, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth };
    });
    check(`B-${w === 1280 ? 29 : 30} ${w}px: the list rows hold the longer distance (not cut, not on the id, no row overflow, "person" and "car" in full), the queue bar is one line and its dropdown is at least 80 px wide`, m.distCut === 0 && m.overlap === 0 && m.rowsOverflow === 0 && m.barHeight <= 28 && m.countInside && !m.sideways && m.select >= 80 && !m.cutNames.some((x) => /^(person|car|truck|bus)$/.test(x)), JSON.stringify(m));
    note(`   ${w}px: class-name column at its narrowest, and the Order control`, `${m.narrowestName} px · select ${m.select} px`);
    await n.shot(`b07_list_${w}`);
    await n.page.locator('header button', { hasText: /^Export/ }).click(); await n.wait(400);
    const mm = await n.page.evaluate(() => { const x = document.querySelector('[role="menu"]'); return { inside: x.getBoundingClientRect().right <= innerWidth && x.getBoundingClientRect().left >= 0, cut: [...x.querySelectorAll('span, p')].filter((el) => el.scrollWidth > el.clientWidth + 1).length, heights: [...x.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().height)) }; });
    check(`B-${w === 1280 ? 31 : 32} ${w}px: the Export menu with the longer hints is inside the window, one line per item, nothing cut`, mm.inside && mm.cut === 0 && mm.heights.every((x) => x <= 32), JSON.stringify(mm));
    await n.shot(`b08_menu_${w}`);
    await n.context.close();
  }

  await browser.close();
  process.exit(finish('b') ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
