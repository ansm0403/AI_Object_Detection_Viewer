// Step C (2026-11-29): #44 — reading an exported review file back.
//   Export ▾ → "Import JSON…" → a dialog that shows what importing would do →
//   "Import". Checked: nothing is written before "Import"; what was exported
//   comes back record for record; "add" keeps the browser's records, "replace"
//   makes the scenes the file; practice and real never mix; unusable files are
//   refused with a reason.
//   usage: node c.js <repoRoot> <outDir> [backupFile]
//   backupFile: optional, a real export of the user (read only — never written).
const { REPO, OUT, SEL, REVIEW_KEY, EDIT_KEY, check, note, finish, launch, open, fs, path } = require('./lib');

const BACKUP = process.argv[4] || null;
const SHIPPED_SAMPLE = path.join(REPO, 'docs/evaluation/false-alarm-sample_20261127-1018.json');
const TMP = path.join(OUT, '_files');
fs.mkdirSync(TMP, { recursive: true });

(async () => {
  const browser = await launch();
  const s = await open(browser);
  const { page, wait } = s;
  await s.load();
  const menuBtn = page.locator('header button', { hasText: /^Export/ });
  const verdict = async (prefix, key) => { await s.row(prefix).click(); await wait(600); await page.keyboard.press(key); await wait(500); };
  const download = async (item, name) => {
    await menuBtn.click(); await wait(300);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: item }).click()]);
    const file = path.join(TMP, name); await dl.saveAs(file); await wait(300);
    return file;
  };
  const deleteAll = async () => {
    await menuBtn.click(); await wait(300);
    await page.getByRole('menuitem', { name: /Delete all reviews/ }).click(); await wait(200);
    await page.getByRole('menuitem', { name: /Click again to delete/ }).click(); await wait(500);
  };
  const real = () => s.scopeJson(REVIEW_KEY, 'reviews', 'nuscenes');
  const realEdits = () => s.scopeJson(EDIT_KEY, 'edits', 'nuscenes');
  const header = async () => (await s.text('header', 400)).replace(/^.*Practice /, '');

  // ---- records worth exporting: 3 verdicts (one rejected with reasons and a note) + 1 edit in scene-0916, 1 verdict in scene-1077
  await verdict('34daad', 'a');
  await verdict('ca5b3c', 'r'); await page.keyboard.press('2'); await page.keyboard.press('4'); await wait(300);
  const noteField = page.locator(`${SEL.details} input[aria-label="Review note"]`);
  await noteField.click(); await noteField.type('too long at the back'); await page.keyboard.press('Enter'); await wait(300);
  await verdict('6dafc1', 'u');
  await s.row('e2878e').click(); await wait(600); await page.keyboard.press('e'); await wait(1200);
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await wait(1400);
  await page.keyboard.press('Escape'); await wait(900);
  await s.scene('scene-1077');
  await s.rows().first().click(); await wait(600); await page.keyboard.press('a'); await wait(600);
  const ORIGINAL = await real();
  const ORIGINAL_EDITS = await realEdits();
  const start = await s.scopes();
  check('C-00 set-up: 4 real reviews in two scenes (one rejected, with 2 reasons and a note) and 1 box edit', start.reviews.nuscenes === 4 && start.edits.nuscenes === 1 && /wrong_size.*wrong_heading/.test(ORIGINAL) && /too long at the back/.test(ORIGINAL), start);
  const FILE = await download(/Download JSON/, 'export.json');
  const CSV = await download(/Download CSV/, 'export.csv');

  // ---- the menu item
  await menuBtn.click(); await wait(300);
  const items = await page.evaluate(() => [...document.querySelectorAll('[role="menu"] button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()));
  check('C-01 the menu has "Import JSON…" between the downloads and the delete item', items.join(' / ') === 'Download JSON all 10 scenes · for tools / Download CSV all 10 scenes · for spreadsheets / Import JSON… a file exported here / Delete all reviews… all scenes', items.join(' / '));
  const menuFit = await page.evaluate(() => { const m = document.querySelector('[role="menu"]'); const r = m.getBoundingClientRect(); return { w: Math.round(r.width), cut: [...m.querySelectorAll('span, p, button')].filter((el) => el.scrollWidth > el.clientWidth + 1).length }; });
  check('C-02 the menu is still 300 px wide and nothing in it is cut', menuFit.w === 300 && menuFit.cut === 0, menuFit);
  await s.shot('c44_1_menu');
  await page.keyboard.press('Escape'); await wait(300);

  // ---- choosing a file opens the dialog and writes nothing
  await s.chooseFile(FILE);
  let d = await s.dialog();
  check('C-03 choosing a file opens "Import reviews" with the file\'s name', d && d.title === 'Import reviews' && d.file === 'export.json', d && `${d.title} / ${d.file}`);
  check('C-04 it says what the file is: review@3 · exported <local minute> · 10 scenes · real annotations (not practice)', /^review@3 · exported \d{4}-\d\d-\d\d \d\d:\d\d · 10 scenes · real annotations \(not practice\)$/.test(d.meta), d.meta);
  check('C-05 the table counts both sides: Reviews 4 | 4, Box edits 1 | 1, on the same box 5, cannot be used 0', d.rows.join(' ; ') === 'Reviews|4|4|2 approved · 1 rejected · 1 unsure ; Box edits|1|1| ; On the same box||5|in this browser AND in the file ; Cannot be used||0|rows that are unreadable or whose box is not in this data', d.rows.join(' ; '));
  check('C-06 two ways are offered; "Add what is missing" is selected, "Replace with the file" is in red', d.legend === 'how to bring it in' && d.choices.length === 2 && d.choices[0].title === 'Add what is missing' && d.choices[0].checked && d.choices[1].title === 'Replace with the file' && !d.choices[1].checked && d.choices[1].color !== d.choices[0].color, d.choices.map((c) => `${c.title}:${c.checked}:${c.color}`).join(' / '));
  check('C-07 "replace" says what it deletes, in numbers, and that there is no undo', d.choices[1].body === 'Deletes the 4 reviews and 1 box edit in this browser, then loads the 4 reviews and 1 box edit of the file. No undo — download this browser’s reviews first if you may want them back.', d.choices[1].body);
  check('C-08 the dialog is inside the window, nothing is cut; buttons: Cancel, Import', d.inViewport && d.cut.length === 0 && d.buttons.join(',') === 'Close,Cancel,Import', { cut: d.cut, buttons: d.buttons });
  check('C-09 nothing was written by choosing the file', (await real()) === ORIGINAL && (await realEdits()) === ORIGINAL_EDITS);
  await s.shot('c44_2_dialog');
  await page.keyboard.press('a'); await page.keyboard.press('r'); await page.keyboard.press('j'); await wait(400);
  check('C-10 keys typed while the dialog is open do not reach the review (A, R, J)', (await real()) === ORIGINAL && (await s.dialog()) !== null);
  await s.dialogButton('Cancel').click(); await wait(300);
  check('C-11 Cancel closes the dialog and changes nothing', (await s.dialog()) === null && (await real()) === ORIGINAL);
  await s.chooseFile(FILE);
  check('C-12 the same file can be chosen again right away', (await s.dialog()) !== null);
  await page.keyboard.press('Escape'); await wait(300);
  check('C-13 Esc closes it too, changing nothing', (await s.dialog()) === null && (await real()) === ORIGINAL);

  // ---- the point of it: delete everything, bring it back from the file
  await deleteAll();
  check('C-14 (the reviews are deleted: 0 left, the edit is kept)', (await s.scopes()).reviews.nuscenes === 0 && (await realEdits()) === ORIGINAL_EDITS, await header());
  await s.chooseFile(FILE);
  d = await s.dialog();
  check('C-15 with no review left: Reviews 0 | 4, on the same box 1 (the edit)', d.rows[0].startsWith('Reviews|0|4|') && d.rows[2].startsWith('On the same box||1|'), d.rows.join(' ; '));
  check('C-16 "add" says it keeps the edit and adds the 4 reviews', d.choices[0].body === 'Keeps the 0 reviews and 1 box edit in this browser. Adds the 4 reviews and 0 box edits that are only in the file. On the 1 record that is in both, this browser’s record stays.', d.choices[0].body);
  await s.dialogButton('Import').click(); await wait(500);
  d = await s.dialog();
  check('C-17 after Import the dialog says what happened and only offers Close', d.status === 'Added 4 reviews and 0 box edits. This browser now holds 4 reviews and 1 box edit. Practice reviews and sample-check verdicts were not touched.' && d.buttons.join(',') === 'Close,Close', `${d.status} / ${d.buttons}`);
  check('C-18 THE RECORDS ARE BACK EXACTLY: every review equals what was stored before the delete (verdict, reasons, note, time)', (await real()) === ORIGINAL);
  check('C-19 the edit is untouched', (await realEdits()) === ORIGINAL_EDITS);
  await s.shot('c44_3_done');
  await s.dialogButton('Close').last().click(); await wait(400);
  const h1 = await header();
  check('C-20 the screen shows them at once (scene-1077: Reviewed 1 / 909)', /Reviewed 1 \/ 909/.test(h1), h1);
  await s.load();
  check('C-21 …and they are still there after a reload (scene-0916: Reviewed 3 / 2424 · 1 rejected · 1 unsure · 1 edited)', /Reviewed 3 \/ 2424 · this scene 1 rejected · 1 left 1 unsure 1 edited/.test(await header()) && (await real()) === ORIGINAL, await header());

  // ---- add vs replace when both sides have something
  await verdict('34daad', 'u'); // was approved in the file
  await verdict('4591a9', 'a'); // not in the file
  const changed = await real();
  await s.chooseFile(FILE);
  d = await s.dialog();
  check('C-22 after changing one verdict and adding one: Reviews 5 | 4, on the same box 5', d.rows[0].startsWith('Reviews|5|4|') && d.rows[2].startsWith('On the same box||5|'), d.rows.join(' ; '));
  await s.dialogButton('Import').click(); await wait(500);
  check('C-23 "add" changed nothing here: the browser already had a record for every box of the file (its own verdicts stay)', (await real()) === changed && /^Added 0 reviews and 0 box edits\./.test((await s.dialog()).status), (await s.dialog()).status);
  await s.dialogButton('Close').last().click(); await wait(300);
  await s.chooseFile(FILE);
  await page.locator('[role="dialog"] label', { hasText: 'Replace with the file' }).click(); await wait(200);
  d = await s.dialog();
  check('C-24 "Replace with the file" can be selected', d.choices[1].checked && !d.choices[0].checked);
  await s.shot('c44_4_replace_selected');
  await s.dialogButton('Import').click(); await wait(500);
  d = await s.dialog();
  check('C-25 "replace": the 5 reviews are deleted and the file\'s 4 loaded — the records are the original ones again', (await real()) === ORIGINAL && d.status === 'Deleted 5 reviews and 1 box edit, then loaded the file. This browser now holds 4 reviews and 1 box edit. Practice reviews and sample-check verdicts were not touched.', d.status);
  const editBack = JSON.parse(await realEdits()); const editWas = JSON.parse(ORIGINAL_EDITS);
  const close6 = (a, b) => Math.abs(a - b) <= 5e-7;
  check('C-26 the edit that came from the file is the original within the file\'s rounding (1e-6 m / rad), same box, same time', editBack.length === 1 && editBack[0][0] === editWas[0][0] && editBack[0][1].editedAt === editWas[0][1].editedAt && editBack[0][1].translation.every((v, i) => close6(v, editWas[0][1].translation[i])) && editBack[0][1].size.every((v, i) => close6(v, editWas[0][1].size[i])) && close6(editBack[0][1].yaw, editWas[0][1].yaw), { back: editBack[0][1], was: editWas[0][1] });
  await s.dialogButton('Close').last().click(); await wait(300);
  const other = await s.scopes();
  check('C-27 practice reviews and sample-check verdicts were never touched (0 and 0 throughout)', other.reviews['nuscenes-practice'] === 0 && other.reviews['nuscenes-false-alarms'] === 0, other.reviews);

  // ---- a file whose rows are partly about boxes that are not in the data
  const doc = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const foreign = JSON.parse(JSON.stringify(doc));
  foreign.reviews[0].objectId = 'not-a-box-of-this-data';
  foreign.reviews.push({ frameId: 'f', objectId: 'o', verdict: 'maybe' });
  const FOREIGN = path.join(TMP, 'partly-foreign.json'); fs.writeFileSync(FOREIGN, JSON.stringify(foreign));
  await deleteAll();
  await s.chooseFile(FOREIGN);
  d = await s.dialog();
  check('C-28 rows about a box that is not in this data, or unreadable, are counted as "Cannot be used" (2) and left out (Reviews 0 | 3)', d.rows[0].startsWith('Reviews|0|3|') && d.rows[3].startsWith('Cannot be used||2|'), d.rows.join(' ; '));
  await s.dialogButton('Import').click(); await wait(400);
  check('C-29 …the usable 3 are imported', (await s.scopes()).reviews.nuscenes === 3);
  await s.dialogButton('Close').last().click(); await wait(300);

  // ---- files that are refused, each with a reason, none writing anything
  const beforeRefused = JSON.stringify(await s.rawStorage());
  const refused = async (label, file, pattern, shot) => {
    await s.chooseFile(file);
    const x = await s.dialog();
    check(label, x && x.alert && /^Nothing was imported\./.test(x.alert) && pattern.test(x.alert) && x.rows.length === 0 && x.choices.length === 0 && x.buttons.join(',') === 'Close,Close' && x.inViewport && x.cut.length === 0, x && x.alert);
    if (shot) await s.shot(shot);
    await s.dialogButton('Close').last().click(); await wait(300);
  };
  await refused('C-30 the CSV export is refused: "not a JSON file … the CSV file is for spreadsheets"', CSV, /not a JSON file.*CSV file is for spreadsheets/, 'c44_5_refused_csv');
  const OTHER = path.join(TMP, 'other.json'); fs.writeFileSync(OTHER, '{"hello":"world"}');
  await refused('C-31 another program\'s JSON is refused: no "format"', OTHER, /not an export of this app/);
  const CUT = path.join(TMP, 'cut.json'); fs.writeFileSync(CUT, fs.readFileSync(FILE, 'utf8').slice(0, 400));
  await refused('C-32 a cut-off file is refused', CUT, /not a JSON file/);
  await refused('C-33 a sample-check export is refused here and pointed to the sample check', SHIPPED_SAMPLE, /sample-check export.*Evaluate → Sample check → Export/);
  const future = { ...doc, format: 'ai-detection-viewer/review@9' };
  const FUTURE = path.join(TMP, 'future.json'); fs.writeFileSync(FUTURE, JSON.stringify(future));
  await refused('C-34 an unknown version is refused, naming the versions it reads', FUTURE, /review@9.*review@1.*review@2.*review@3/);
  check('C-35 none of the refused files changed anything in storage', JSON.stringify(await s.rawStorage()) === beforeRefused);

  // ---- practice and real never mix
  await s.practiceBtn().click(); await wait(2500);
  await s.rows().first().click(); await wait(600); await page.keyboard.press('r'); await wait(500);
  await s.rows().nth(1).click(); await wait(600); await page.keyboard.press('a'); await wait(500);
  const PRACTICE_ORIGINAL = await s.scopeJson(REVIEW_KEY, 'reviews', 'nuscenes-practice');
  const PRACTICE_FILE = await download(/Download JSON/, 'practice.json');
  const realNow = await real();
  await refused('C-36 a file of REAL reviews is refused while Practice is on', FILE, /REAL annotations.*Turn Practice off/);
  // delete the practice reviews, import the practice file
  await deleteAll();
  await s.chooseFile(PRACTICE_FILE);
  d = await s.dialog();
  check('C-37 a practice file, in practice mode on its scene: labelled PRACTICE, 1 scene, Reviews 0 | 2', /· 1 scene · PRACTICE set \(labels deliberately modified\)$/.test(d.meta) && d.rows[0].startsWith('Reviews|0|2|') && d.legend === 'what import does' && d.choices[0].title === 'Load the file', `${d.meta} / ${d.rows[0]}`);
  await s.shot('c44_6_practice');
  await s.dialogButton('Import').click(); await wait(400);
  d = await s.dialog();
  check('C-38 it goes into the practice reviews only — the real reviews are exactly as before', (await s.scopeJson(REVIEW_KEY, 'reviews', 'nuscenes-practice')) === PRACTICE_ORIGINAL && (await real()) === realNow && /^Added 2 reviews and 0 box edits\. The practice set now holds 2 reviews and 0 box edits\. Your real reviews and the sample-check verdicts were not touched\.$/.test(d.status), d.status);
  await s.dialogButton('Close').last().click(); await wait(300);
  await s.scene('scene-1077');
  await refused('C-39 on another scene the practice file is refused: it names its scene and the one on screen', PRACTICE_FILE, /covers scene-0916; the scene on screen is scene-1077/);
  await s.practiceBtn().click(); await wait(2500);
  await refused('C-40 with Practice off the practice file is refused: never added to the real reviews', PRACTICE_FILE, /PRACTICE reviews.*Turn Practice on.*never added to your real reviews/, 'c44_7_refused_practice');
  check('C-41 the real reviews are still exactly as before', (await real()) === realNow);
  check('C-42 no page error in the whole run', s.errors.length === 0, s.errors.slice(0, 3).join(' | '));
  await s.context.close();

  // ---- an empty browser: one choice
  {
    const e = await open(browser);
    await e.load();
    await e.chooseFile(FILE);
    const x = await e.dialog();
    check('C-43 empty browser: one choice, "Load the file" ("This browser holds nothing yet. Loads the 4 reviews and 1 box edit of the file.")', x.legend === 'what import does' && x.choices.length === 1 && x.choices[0].title === 'Load the file' && x.choices[0].body === 'This browser holds nothing yet. Loads the 4 reviews and 1 box edit of the file.', x.choices.map((c) => c.body).join(' / '));
    await e.shot('c44_8_empty_browser');
    await e.dialogButton('Import').click(); await e.wait(500);
    const sc = await e.scopes();
    const head = (await e.text('header', 400)).replace(/^.*Practice /, '');
    check('C-44 …and the whole file arrives: 4 reviews, 1 edit; the top bar shows scene-0916\'s 3 and "1 edited"', sc.reviews.nuscenes === 4 && sc.edits.nuscenes === 1 && (await e.scopeJson(REVIEW_KEY, 'reviews', 'nuscenes')) === ORIGINAL && /Reviewed 3 \/ 2424 · this scene 1 rejected · 1 left 1 unsure 1 edited/.test(head), head);
    await e.dialogButton('Close').last().click(); await e.wait(300);
    await e.row('e2878e').click(); await e.wait(700);
    const rowText = await e.page.evaluate(() => document.querySelector('section[aria-label="Objects"] li[data-selected="true"]').innerText.replace(/\s+/g, ' '));
    check('C-45 the imported edit is drawn: its row carries the "edited" mark', (await e.page.locator('section[aria-label="Objects"] li[data-selected="true"] [data-edited="true"]').count()) === 1, rowText);
    check('C-46 no page error', e.errors.length === 0, e.errors.slice(0, 2).join(' | '));
    await e.context.close();
  }

  // ---- scenes still loading: wait, do not guess
  {
    const l = await open(browser, { waitCanvas: false });
    await l.page.route('**/scenes/scene-1100/frames.json', (route) => setTimeout(() => route.continue(), 9000));
    await l.page.goto(require('./lib').URL, { waitUntil: 'load', timeout: 120000 });
    await l.page.waitForSelector(`${SEL.view3d} canvas`, { timeout: 60000 }); await l.wait(2500);
    await l.chooseFile(FILE);
    const x = await l.dialog();
    check('C-47 while a scene is still loading the import waits: "The scenes are still loading … Try again in a moment."', x && x.alert && /scenes are still loading.*Try again in a moment/.test(x.alert) && (await l.scopes()).reviews === null, x && x.alert);
    await l.wait(9000);
    const y = await l.dialog();
    check('C-48 …and the same dialog becomes usable once every scene is loaded (no need to choose the file again)', y && y.alert === null && y.rows.length === 4 && y.buttons.includes('Import'), y && (y.alert || y.rows[0]));
    await l.context.close();
  }

  // ---- saving is blocked: the import still shows, and the screen says it is not saved
  {
    const b = await open(browser, { init: () => { Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; } });
    await b.load();
    await b.chooseFile(FILE);
    await b.dialogButton('Import').click(); await b.wait(500);
    const head = await b.text('header', 400);
    check('C-49 when the browser refuses to save, the imported records are on screen and the top bar says "Not saved"', /Reviewed 3 \/ 2424/.test(head) && /not saved/i.test(head) && b.errors.length === 0, head.slice(-110));
    await b.context.close();
  }

  // ---- the user's own backup file (read only)
  if (BACKUP && fs.existsSync(BACKUP)) {
    const before = fs.readFileSync(BACKUP);
    const raw = JSON.parse(before.toString('utf8'));
    const u = await open(browser);
    await u.load();
    await u.chooseFile(BACKUP);
    const x = await u.dialog();
    const fileReviews = raw.reviews.filter((r) => r.verdict).length; const fileEdits = raw.reviews.filter((r) => r.edit).length;
    check(`C-50 the real backup file opens: ${fileReviews} reviews and ${fileEdits} box edit(s), nothing unusable`, x && x.alert === null && x.rows[0].startsWith(`Reviews|0|${fileReviews}|`) && x.rows[1].startsWith(`Box edits|0|${fileEdits}|`) && x.rows[3].startsWith('Cannot be used||0|'), x && (x.alert || x.rows.join(' ; ')));
    await u.shot('c44_9_backup_file');
    await u.dialogButton('Import').click(); await u.wait(500);
    const sc = await u.scopes();
    const edits = JSON.parse(await u.scopeJson(EDIT_KEY, 'edits', 'nuscenes'));
    const rowsWithEdit = raw.reviews.filter((r) => r.edit);
    const sameNumbers = rowsWithEdit.every((r) => { const e = (edits.find(([k]) => k === `${r.frameId}/${r.objectId}`) || [])[1]; return e && JSON.stringify(e.translation) === JSON.stringify(r.edit.edited.translation) && JSON.stringify(e.size) === JSON.stringify(r.edit.edited.size) && e.yaw === r.edit.edited.yaw && e.editedAt === r.edit.editedAt; });
    check('C-51 …and imports: the stored edit has exactly the file\'s numbers', sc.reviews.nuscenes === fileReviews && sc.edits.nuscenes === fileEdits && sameNumbers, sc);
    check('C-52 the backup file itself was not changed (byte for byte)', Buffer.compare(before, fs.readFileSync(BACKUP)) === 0);
    await u.context.close();
  } else {
    note('C-50..52 skipped: no backup file given');
  }

  fs.rmSync(TMP, { recursive: true, force: true });
  await browser.close();
  process.exit(finish('c') === 0 ? 0 : 1);
})().catch((e) => { console.error('SCRIPT ERROR', e); finish('c'); process.exit(2); });
