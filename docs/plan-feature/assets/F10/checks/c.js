// F10 step C (the way in, and its edges): the question before an uploaded file is used, the reason a
// file cannot be, files of which only a part is right, the val / train marks, "Download sample results",
// more than 500 boxes in a frame, scores outside 0 … 1 — on the real app (production build on :3100).
//   usage: node c.js <repoRoot> <outDir> <megvii_val.json> <megvii_val_mini4.json> <nuscenes root> [--no-big]
// The two result files and the dataset are outside the repository. Every other file is MADE here, in the
// system's temp folder (they are test inputs, not records), and deleted at the end.
// `--no-big` skips the 1 GB file (it takes about a gigabyte of disk for a minute).
const { launch, open, OUT, SEL, REPO, check, note, finish, INIT, bind, readResults, rawScene, fs, path } = require('./lib10');
const { execFileSync } = require('child_process');
const BIG = process.argv[4];
const MINI = process.argv[5];
const NUSCENES = process.argv[6];
const WITH_GIGABYTE = !process.argv.includes('--no-big');
const SAMPLE = path.join(REPO, 'apps/ai_detection_viewer_client/public/sample-data/nuscenes/sample-results/synthetic_3d_results.json');
const SCENE = 'scene-0916';
const TMP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'f10-c-'));
const one = (text) => (text || '').replace(/\s+/g, ' ').trim();
const pct = (n) => `${Math.round(n * 100)}%`;
const num = (n) => n.toLocaleString('en-US');
const write = (name, value) => { const file = path.join(TMP, name); fs.writeFileSync(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)); return file; };
const modelRows = (ui) => ui.rows.filter((r) => r.kind === 'found' || /^det3d:/.test(r.id)).length;

const VAL = ['scene-0103', 'scene-0553', 'scene-0796', 'scene-0916'];
const TRAIN = ['scene-0061', 'scene-0655', 'scene-0757', 'scene-1077', 'scene-1094', 'scene-1100'];
const ACCEPTS = 'What this accepts. A nuScenes detection result file — {"meta": …, "results": {sample_token: [boxes]}}, as nuscenes-devkit, MMDetection3D or OpenPCDet write it — with results for at least one frame of the 10 scenes of nuScenes shown here. This app cannot take in a new dataset.';
const KEPT = 'Kept in this tab only: a reload removes it. Nothing is uploaded to a server.';
const SCOPE = (frames) => `The numbers compare this file with this app’s labels by the nuScenes detection benchmark’s rules — ${frames} frames. They are not a statement about the model.`;

/** The reference calculation (reads the ORIGINAL nuScenes tables; shares no code with the app) for some scenes of a file. */
const reference = (file, scenes) => {
  const r = JSON.parse(execFileSync('node', [path.join(__dirname, 'reference_eval2.js'), NUSCENES, file, '--variant=official', '--json', `--scenes=${scenes.join(',')}`], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }));
  const at = Object.values(r.perClass).reduce((s, c) => ({ found: s.found + c.at03.found, missed: s.missed + c.at03.missed, falseAlarm: s.falseAlarm + c.at03.falseAlarm }), { found: 0, missed: 0, falseAlarm: 0 });
  return { precision: at.found / (at.found + at.falseAlarm), recall: at.found / (at.found + at.missed), mAP: r.mAP, NDS: r.NDS };
};

/** Parts of the page the shared reader does not have. */
const READ_C = () => {
  const clean = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null);
  const q = (sel) => document.querySelector(sel);
  const dialog = q('[role="dialog"][data-part="result-dialog"]');
  const buttons = dialog ? [...dialog.querySelectorAll('button')].map((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; }) : [];
  const list = q('[aria-label="Scenes in this file"]');
  return {
    fileScores: clean(q('[data-part="file-scores"]')),
    splitScores: [...document.querySelectorAll('[data-part^="split-scores-"]')].map((p) => clean(p)),
    // a name parted from its number ("mAP" at the end of one line, "0.591" on the next): each pair must be ONE box
    // (a piece of text that wraps has more than one client rect). Seen by eye at 1024 px in the first build.
    // (an inline piece has one client rect per text run, so "more than one rect" is not the test: a piece is
    // parted when its rects sit at more than one HEIGHT.)
    partedPairs: [...document.querySelectorAll('[data-pair]')].filter((x) => new Set([...x.getClientRects()].map((r) => Math.round(r.top))).size > 1).map((x) => clean(x)),
    pairsChecked: document.querySelectorAll('[data-pair]').length,
    // … and nothing in the panel runs out of it sideways (an unbreakable line did, at 1024 px, in the second build)
    panelRunsOut: (() => { const body = q('section[aria-label="Details"] .overflow-y-auto'); if (!body) return null; const edge = body.getBoundingClientRect().right; return [...body.querySelectorAll('p, li, dd, dt, span, h3')].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.right > edge + 0.5; }).map((x) => clean(x).slice(0, 40)); })(),
    // the address in the menu is on one line (broken in the middle it cannot be read or copied)
    addressOnOneLine: (() => { const a = q('[data-part="public-results"] span.select-all'); return a ? a.getClientRects().length === 1 && a.scrollWidth <= a.clientWidth + 1 : null; })(),
    splitNote: q('[data-part="split-note"]') ? { text: clean(q('[data-part="split-note"]')), tone: q('[data-part="split-note"]').getAttribute('data-tone') } : null,
    sceneTags: list ? [...list.querySelectorAll('li')].map((li) => `${clean(li.querySelector('span'))}:${(li.querySelector('[data-split]') || { getAttribute: () => '-' }).getAttribute('data-split')}`) : [],
    // a row of the scene table whose cells run out of the row
    sceneRowsOverflow: list ? [...list.querySelectorAll('li button')].filter((b) => { const r = b.getBoundingClientRect(); return [...b.children].some((c) => c.getBoundingClientRect().right > r.right + 0.5) || b.scrollWidth > b.clientWidth + 1; }).length : 0,
    notes: Object.fromEntries(['partial-note', 'box-limit-note', 'score-range-note'].map((p) => [p, clean(q(`[data-part="${p}"]`))])),
    dialogButtonsOnScreen: buttons.length > 0 && buttons.every(Boolean),
    publicResults: clean(q('[data-part="public-results"]')),
    download: q('[data-part="download-sample"]') ? { href: q('[data-part="download-sample"]').getAttribute('href'), name: q('[data-part="download-sample"]').getAttribute('download'), text: clean(q('[data-part="download-sample"]')) } : null,
  };
};
/** The scene picker's list, opened: the marks under the scene names. */
const pickerMarks = async (s) => {
  await s.page.locator('button[aria-label^="Scene:"]').click(); await s.wait(500);
  const out = await s.page.evaluate(() => [...document.querySelectorAll('[aria-label="Scenes"] li')].map((li) => { const name = li.querySelector('button > span span').innerText.trim(); const mark = li.querySelector('[data-part="scene-mark"]'); return `${name}:${mark ? mark.innerText.replace(/[·\s]/g, '') : '-'}`; }));
  return out;
};

(async () => {
  if (!BIG || !MINI || !NUSCENES || !fs.existsSync(BIG) || !fs.existsSync(MINI) || !fs.existsSync(path.join(NUSCENES, 'v1.0-mini'))) { console.error('give: <megvii_val.json> <megvii_val_mini4.json> <nuscenes root>'); process.exit(2); }

  // ---- the files -----------------------------------------------------------------------------------
  const sample = () => JSON.parse(fs.readFileSync(SAMPLE, 'utf-8'));
  const token19 = rawScene(SCENE).frames[18].token;
  const tokenFirst = rawScene('scene-0103').frames[0].token;
  // nine files that cannot be used — one per reason the reader has
  const sampleBytes = fs.readFileSync(SAMPLE);
  const REFUSED = [
    ['empty', write('empty.json', ''), /^The file is empty\.$/],
    ['not JSON (a table)', write('table.json', 'sample_token,x,y,z\nabc,1,2,3\n'), /^This is not a JSON result file: it does not start with “\{”\.$/],
    ['cut off (a download that stopped)', write('cut_off.json', sampleBytes.subarray(0, Math.floor(sampleBytes.length * 0.6))), /^The file ends in the middle of its JSON \(a download that was cut off\?\) or its brackets do not match\.$/],
    ['one of this app’s own exports', write('review_export.json', { format: 'ai-detection-viewer/review@3', scope: 'nuscenes', scenes: [] }), /^This is a file of this app \(ai-detection-viewer\/review@3\), not a detection result\. Review and sample-check exports are imported from their own menus\.$/],
    ['JSON without "results" (a COCO file)', write('coco.json', { images: [], annotations: [], categories: [] }), /^The file has no “results” member \(it has: images, annotations, categories\)\. A nuScenes detection result is \{"meta": …, "results": \{sample_token: \[boxes\]\}\}\.$/],
    ['"results" is a list', write('results_list.json', { meta: {}, results: [{ sample_token: token19 }] }), /^“results” is not an object of sample_token → list of boxes, which is what a nuScenes detection result holds\.$/],
    ['"results" is empty', write('no_frames.json', { meta: {}, results: {} }), /^“results” is empty: the file holds no frame\.$/],
    ['a result for other frames', write('other_frames.json', { meta: { use_lidar: true }, results: { aaaa: [], bbbb: [], cccc: [] } }), /^None of the file’s 3 frames is a frame of this app\. The app holds 404 frames of nuScenes; results for other scenes or another dataset cannot be shown here\.$/],
    ['frames of this app, no readable box', write('unreadable_boxes.json', { meta: {}, results: { [token19]: [{ detection_name: 'Car' }, { x: 1 }, 7] } }), /^The file covers frames of this app, but none of their boxes could be read \(each needs translation, size, rotation, detection_name and detection_score\)\.$/],
  ];
  // a file of which only a part is right: one frame's entry is not a list, nine boxes of frame 19 are wrong
  const partial = sample();
  const boxesOfFirst = partial.results[tokenFirst].length;
  partial.results[tokenFirst] = { not: 'a list' };
  partial.results[token19].slice(0, 7).forEach((box) => { box.detection_name = 'Car'; });
  partial.results[token19].slice(7, 9).forEach((box) => { box.size = [0, 1, 1]; });
  const PARTIAL = write('partly_right.json', partial);
  const partialRead = 5000 - boxesOfFirst - 9;
  // more than 500 boxes in a frame: frame 19 (used) gets 501, a frame the app does not hold gets 733
  const over = sample();
  const base19 = over.results[token19];
  over.results[token19] = Array.from({ length: 501 }, (_, i) => base19[i % base19.length]);
  over.results['frame-of-another-scene'] = Array.from({ length: 733 }, (_, i) => base19[i % base19.length]);
  const OVER = write('over_500_boxes.json', over);
  // scores outside 0 … 1: every score × 4 − 0.5
  const wide = sample();
  let wideOut = 0; let wideMin = Infinity; let wideMax = -Infinity; const wideClasses = new Set();
  for (const list of Object.values(wide.results)) for (const box of list) { box.detection_score = Number((box.detection_score * 4 - 0.5).toFixed(3)); if (box.detection_score < 0 || box.detection_score > 1) wideOut += 1; wideMin = Math.min(wideMin, box.detection_score); wideMax = Math.max(wideMax, box.detection_score); wideClasses.add(box.detection_name); }
  const WIDE = write('scores_outside_0_1.json', wide);
  // every scene of the app, training split included (made from the labels like the shipped file)
  const ALL = path.join(TMP, 'all_ten_scenes.json');
  execFileSync('python', [path.join(__dirname, 'make_all_scenes_file.py'), REPO, ALL], { encoding: 'utf-8' });
  const all = JSON.parse(fs.readFileSync(ALL, 'utf-8'));
  const allBoxes = Object.values(all.results).reduce((n, list) => n + list.length, 0);
  // everything odd at once: synthetic, partly right, over the box limit, scores outside 0 … 1, training scenes
  const worst = JSON.parse(fs.readFileSync(ALL, 'utf-8'));
  worst.results[tokenFirst] = { not: 'a list' };
  worst.results[token19] = Array.from({ length: 640 }, (_, i) => ({ ...worst.results[token19][i % worst.results[token19].length], detection_score: i === 0 ? 1.7 : i === 1 ? -0.3 : 0.4 }));
  worst.results[token19][5].detection_name = 'Car';
  const WORST = write('everything_odd.json', worst);
  note('files made in the temp folder', fs.readdirSync(TMP).length);

  const refVal = reference(ALL, VAL);
  const refTrain = reference(ALL, TRAIN);
  note('reference for the ten-scene file: val (P, R, mAP, NDS) / train', [[pct(refVal.precision), pct(refVal.recall), refVal.mAP.toFixed(3), refVal.NDS.toFixed(3)], [pct(refTrain.precision), pct(refTrain.recall), refTrain.mAP.toFixed(3), refTrain.NDS.toFixed(3)]]);

  const browser = await launch();

  // ------------------------------------------------------------------ 1536 × 700
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    const keys0 = await s.storageKeys();
    await s.mark();
    await s.mode('Evaluate'); await s.frame(19); await s.wait(2500); await s.parkMouse();
    const evalCalls = await s.drawCalls();
    const header0 = (await s.ui()).header;
    const more = () => s.page.evaluate(READ_C);
    let ui; let c;

    // ---- the menu: "Download sample results", and where a real file comes from
    await s.openMenu(); ui = await s.ui(); c = await more();
    check('C-01 menu: "Download sample results" (tagged SYNTHETIC) sits right under "Upload 3D results…"', JSON.stringify(ui.menu.items) === JSON.stringify(['(•) yolov8n 2D SHIPPED', 'Upload 3D results…', 'Download sample results SYNTHETIC']), ui.menu.items);
    check('C-02 it says what the file is and how big: "a practice file made from this app’s labels (1.3 MB) — not a model’s output"', c.download && /a practice file made from this app’s labels \(1\.3 MB\) — not a model’s output$/.test(c.download.text) && c.download.name === 'synthetic_3d_results.json' && c.download.href === '/sample-data/nuscenes/sample-results/synthetic_3d_results.json', c.download);
    check('C-03 the menu says where the results of a real model can be had (text, not a link: the address starts a 437 MB download)', /^Results of a real model — nuScenes publishes some: nuscenes\.org\/data\/detection-megvii\.zip 437 MB; unzip it and upload its megvii_val\.json\.$/.test(c.publicResults) && (await s.page.locator('[data-part="public-results"] a').count()) === 0 && c.addressOnOneLine, { text: c.publicResults, addressOnOneLine: c.addressOnOneLine });
    check('C-04 the menu is inside the window (it grew by two entries)', ui.menu.inViewport && ui.menu.width === 330, ui.menu.inViewport);
    await s.shot('c_01_menu_download_1536');
    const [download] = await Promise.all([s.page.waitForEvent('download', { timeout: 30000 }), s.page.locator('[data-part="download-sample"]').click()]);
    const downloaded = path.join(TMP, 'downloaded.json');
    await download.saveAs(downloaded);
    check('C-05 clicking it downloads "synthetic_3d_results.json" — byte for byte the shipped file — and closes the menu', download.suggestedFilename() === 'synthetic_3d_results.json' && Buffer.compare(fs.readFileSync(downloaded), sampleBytes) === 0 && (await s.ui()).menu === null, `${download.suggestedFilename()} · ${fs.statSync(downloaded).size} bytes`);

    // ---- the question before a file is used (the real 214 MB file)
    await s.rows().nth(1).click(); await s.wait(900); await s.parkMouse();
    const selected0 = await s.selectedId();
    const callsSelected = await s.drawCalls();
    await s.page.evaluate(() => { window.__clicks = []; document.addEventListener('click', (e) => window.__clicks.push((e.target.getAttribute && e.target.getAttribute('data-part')) || e.target.tagName), true); });
    const up = await s.upload(BIG, { confirm: false }); ui = await s.ui();
    note('megvii_val.json: ms until the dialog asks / longest gap between two frames while it was read', [up.ms, up.worst]);
    check('C-06 a file that can be used is NOT used: a dialog asks "Use these 3D results?"', ui.dialog && ui.dialog.title === 'Use these 3D results?' && ui.dialog.heading === 'Use these 3D results?' && ui.menu === null, ui.dialog && ui.dialog.title);
    check('C-07 it names the file, its size and how long reading took; what kind of file it is and what the file says of itself', /^megvii_val\.json · 225 MB · read in \d+(\.\d)? (s|ms)$/.test(ui.dialog.file) && ui.dialog.kind === 'nuScenes detection results · the file says: LiDAR only · no model name in the file', `${ui.dialog.file} | ${ui.dialog.kind}`);
    check('C-08 frames: 6,019 in the file, 162 used (each scene n/n), 5,857 skipped, 242 not covered', ui.dialog.rows['Frames in the file'][0] === '6,019' && JSON.stringify(ui.dialog.rows.Used.slice(0, 2)) === JSON.stringify(['162', 'frames of this app · scene-0103 40/40 · scene-0553 41/41 · scene-0796 40/40 · scene-0916 41/41']) && JSON.stringify(ui.dialog.rows.Skipped.slice(0, 2)) === JSON.stringify(['5,857', 'frames of scenes this app does not hold (it holds 10 scenes of nuScenes)']) && JSON.stringify(ui.dialog.rows['Not covered'].slice(0, 2)) === JSON.stringify(['242', 'frames of this app the file has no entry for (in 6 scenes) — they stay unscored']), ui.dialog.rows);
    check('C-09 boxes: 13,279 read, 10 classes, score 0.10 – 0.99; no "Left out", no "Unreadable", nothing in the warning colour', JSON.stringify(ui.dialog.rows['Boxes read'].slice(0, 2)) === JSON.stringify(['13,279', '10 classes · score 0.10 – 0.99']) && Object.keys(ui.dialog.rows).length === 5 && Object.values(ui.dialog.rows).every((r) => r[2] === 'plain'), Object.keys(ui.dialog.rows));
    check('C-10 one notice: all 4 scenes are in the validation split, and what the numbers are (not a statement about the model)', JSON.stringify(ui.dialog.notices) === JSON.stringify([{ part: 'scope', tone: 'info', text: `All 4 scenes the file covers are in nuScenes’ validation split. ${SCOPE(162)}` }]), ui.dialog.notices);
    check('C-11 where it will live, the two buttons, and the focus on "Use these results"', ui.dialog.kept === KEPT && ui.dialog.replaces === null && JSON.stringify(ui.dialog.buttons) === JSON.stringify(['Cancel', 'Use these results']) && ui.dialog.focused === 'Use these results', { kept: ui.dialog.kept, buttons: ui.dialog.buttons, focused: ui.dialog.focused });
    check('C-12 the dialog is inside the window, nothing in it is cut, it does not need to scroll', ui.dialog.inViewport && ui.dialog.cut.length === 0 && !ui.dialog.scrolls, { in: ui.dialog.inViewport, cut: ui.dialog.cut, scrolls: ui.dialog.scrolls, height: ui.dialog.height });
    check('C-13 behind the dialog nothing has changed: the bar still reads yolov8n, no model box in the scene, the same draw calls', ui.header === header0 && (await s.model()).objects === 0 && (await s.drawCalls()) === callsSelected, `${ui.header.slice(-60)} · ${callsSelected} calls`);
    check('C-14 no "performance" anywhere on the page', !/performance/i.test(await s.text('body', 30000)));
    // Tab must not leave the dialog: behind it are the mode buttons, and Enter would press one of them
    const focusAfter = async (key) => { await s.page.keyboard.press(key); await s.wait(120); return s.page.evaluate(() => { const a = document.activeElement; const d = document.querySelector('[role="dialog"]'); return `${d && a && d.contains(a) ? 'in' : 'OUT'}:${(a && a.innerText ? a.innerText : '').trim().slice(0, 20)}`; }); };
    const tabs = [await focusAfter('Tab'), await focusAfter('Tab'), await focusAfter('Tab'), await focusAfter('Shift+Tab')];
    check('C-12b Tab and Shift+Tab stay inside the dialog (Use → Cancel → Use → Cancel → Use); the focus never reaches the buttons behind it', JSON.stringify(tabs) === JSON.stringify(['in:Cancel', 'in:Use these results', 'in:Cancel', 'in:Use these results']) && (await s.ui()).header === header0, tabs);
    await s.shot('c_02_confirm_megvii_1536');
    await s.page.keyboard.press('j'); await s.wait(300);
    check('C-15 a key typed while the dialog is open does not move the list behind it', (await s.selectedId()) === selected0, await s.selectedId());
    await s.page.keyboard.press('Escape'); await s.wait(700); ui = await s.ui();
    check('C-16 Esc closes the dialog and goes no further: the selection behind it is kept, and the file is not used', ui.dialog === null && (await s.selectedId()) === selected0 && ui.header === header0 && (await s.model()).objects === 0, { selected: await s.selectedId(), header: ui.header.slice(-40) });
    await s.upload(MINI, { confirm: false });
    await s.dialogButton('Cancel').click(); await s.wait(700); ui = await s.ui();
    check('C-17 "Cancel": closed, nothing used', ui.dialog === null && ui.header === header0 && (await s.model()).objects === 0);
    await s.upload(MINI, { confirm: false });
    await s.page.mouse.click(8, 300); await s.wait(700); ui = await s.ui();
    check('C-18 a click beside the dialog: closed, nothing used — and that click selected nothing behind it', ui.dialog === null && ui.header === header0 && (await s.selectedId()) === selected0, await s.selectedId());
    await s.page.keyboard.press('Escape'); await s.wait(400);
    check('C-19 with the dialog closed, Esc deselects as before', (await s.selectedId()) === null);

    // ---- "Use these results", double-clicked
    await s.upload(BIG, { confirm: false });
    await s.page.evaluate(() => { window.__clicks = []; });
    await s.dialogButton('Use these results').dblclick();
    await s.wait(1500); await s.parkMouse();
    const clicks = await s.page.evaluate(() => window.__clicks);
    ui = await s.ui();
    check('C-20 a DOUBLE click on "Use these results": the second click lands on the shield, not on what was behind the button — and the shield is gone afterwards', JSON.stringify(clicks) === JSON.stringify(['BUTTON', 'click-shield']) && !ui.shield && ui.selected === 'No result selected', { clicks, shieldAfter: ui.shield, selected: ui.selected });
    check('C-21 … and the file is on screen, scored: "3D megvii_val.json This scene Precision 85% Recall 81%"', ui.headline === '3D megvii_val.json This scene Precision 85% Recall 81%' && (await s.model()).objects === 1 && (await s.drawCalls()) === evalCalls + 1, ui.headline);

    // ---- validation scenes only: what the panel and the scene list say about the split
    c = await more();
    check('C-22 panel, "Scenes in this file": every row carries its split — the four covered "val", the other six "train"', JSON.stringify(c.sceneTags) === JSON.stringify([...VAL.map((x) => `${x}:val`), ...TRAIN.map((x) => `${x}:train`)].sort()), c.sceneTags);
    check('C-23 … one total for the file (no scene of the training split is covered), and the sentence about the split in the plain tone', /^Precision \d+%\s*·\s*Recall \d+%\s*·\s*mAP 0\.\d{3}\s*·\s*NDS 0\.\d{3}\s*162 frames$/.test(c.fileScores) && c.splitScores.length === 0 && JSON.stringify(c.splitNote) === JSON.stringify({ text: 'All 4 scenes the file covers are in nuScenes’ validation split.', tone: 'info' }), { file: c.fileScores, note: c.splitNote });
    check('C-24 … no row of that table runs out of its line, no name is parted from its number, nothing runs out of the panel sideways', c.sceneRowsOverflow === 0 && c.pairsChecked === 4 && c.partedPairs.length === 0 && c.panelRunsOut.length === 0, { rows: c.sceneRowsOverflow, parted: c.partedPairs, out: c.panelRunsOut });
    let marks = await pickerMarks(s);
    check('C-25 scene list: while 3D results are on screen each scene carries "val" or "train"', JSON.stringify(marks) === JSON.stringify([...VAL.map((x) => `${x}:val`), ...TRAIN.map((x) => `${x}:train`)].sort()), marks);
    await s.shot('c_03_scene_list_splits_1536');
    await s.page.keyboard.press('Escape'); await s.wait(300);
    await s.openMenu(); await s.menuItem('yolov8n').click(); await s.wait(1800);
    marks = await pickerMarks(s);
    check('C-26 … and with the shipped camera detector on screen it carries none (the split says nothing about that model)', marks.every((x) => /:-$/.test(x)) && marks.length === 10, marks);
    await s.page.keyboard.press('Escape'); await s.wait(300);
    await s.openMenu(); await s.menuItem('megvii_val.json').click(); await s.wait(1500); await s.parkMouse();
    const headlineBig = (await s.ui()).headline;

    // ---- another file while one is in use
    await s.upload(SAMPLE, { confirm: false }); ui = await s.ui();
    check('C-27 uploading while a file is in use: the dialog says which file it would replace', ui.dialog.replaces === 'These results replace megvii_val.json, the uploaded file in use now.', ui.dialog.replaces);
    check('C-28 the shipped practice file: the FIRST notice, in the warning tone, says it is synthetic — not written by a model', ui.dialog.notices.length === 2 && ui.dialog.notices[0].part === 'synthetic' && ui.dialog.notices[0].tone === 'warn' && /^This file says it is synthetic: made from the labels \(moved, dropped, invented boxes\), not written by a model\./.test(ui.dialog.notices[0].text) && ui.dialog.kind === 'nuScenes detection results · the file does not say what the model used · no model name in the file', ui.dialog.notices.map((n) => n.part));
    check('C-29 … 162 frames in the file, all used, none skipped ("the file holds no frame of a scene this app does not have"), 5,000 boxes', ui.dialog.rows['Frames in the file'][0] === '162' && ui.dialog.rows.Used[0] === '162' && JSON.stringify(ui.dialog.rows.Skipped.slice(0, 2)) === JSON.stringify(['0', 'the file holds no frame of a scene this app does not have']) && ui.dialog.rows['Boxes read'][0] === '5,000', ui.dialog.rows);
    await s.dialogButton('Cancel').click(); await s.wait(800); ui = await s.ui();
    check('C-30 "Cancel" keeps the file that was in use, untouched', ui.headline === headlineBig && ui.chip.text === '3D megvii_val.json', ui.headline);

    // ---- nine kinds of file that cannot be used
    let n = 31;
    for (const [what, file, sentence] of REFUSED) {
      await s.upload(file, { expect: 'rejected' }); ui = await s.ui(); c = await more();
      const d = ui.dialog;
      const ok = d && d.title === 'This file cannot be used' && d.file.startsWith(`${path.basename(file)} · `) && sentence.test(d.alert) && d.accepts === ACCEPTS && JSON.stringify(d.buttons) === JSON.stringify(['Close']) && d.focused === 'Close' && d.inViewport && d.cut.length === 0 && ui.headline === headlineBig;
      check(`C-${n} refused — ${what}: the reason, what WOULD work, one "Close"; the file in use is untouched`, ok, d ? `${d.file} | ${d.alert}` : 'no dialog');
      if (what === 'a result for other frames') await s.shot('c_04_refused_1536');
      // close it three different ways in turn
      if (n % 3 === 0) await s.page.keyboard.press('Escape'); else if (n % 3 === 1) await s.dialogButton('Close').click(); else await s.page.mouse.click(8, 300);
      await s.wait(700);
      n += 1;
    }
    ui = await s.ui();
    check(`C-${n} after nine refusals: no dialog left, the same file on screen with the same numbers, no shield left over`, ui.dialog === null && !ui.shield && ui.headline === headlineBig, ui.headline); n += 1; // C-40

    // ---- a file of which only a part is right
    await s.upload(PARTIAL, { confirm: false }); ui = await s.ui();
    check('C-41 partly right — the rows in the warning colour: "Unreadable 1" and "Left out 9 · 7 unknown detection_name · 2 no usable size"', JSON.stringify(ui.dialog.rows.Unreadable) === JSON.stringify(['1', 'frames of this app whose entry is not a list of boxes', 'warn']) && JSON.stringify(ui.dialog.rows['Left out']) === JSON.stringify(['9', '7 unknown detection_name · 2 no usable size', 'warn']) && ui.dialog.rows.Used[0] === '161' && ui.dialog.rows['Boxes read'][0] === num(partialRead), ui.dialog.rows);
    const partialSentence = `Only part of this file could be read: 9 of the ${num(partialRead + 9)} boxes of the used frames were left out, and 1 frame of this app could not be read. What is drawn and scored is the part that was read.`;
    check('C-42 … and a sentence that says it in words, in the warning tone', (ui.dialog.notices.find((x) => x.part === 'partial') || {}).text === partialSentence && ui.dialog.notices.find((x) => x.part === 'partial').tone === 'warn' && ui.dialog.inViewport && ui.dialog.cut.length === 0, ui.dialog.notices.map((x) => `${x.part}:${x.tone}`));
    await s.shot('c_05_partly_right_1536');
    await s.dialogButton('Use these results').click(); await s.wait(2200); await s.parkMouse(); ui = await s.ui(); c = await more();
    check('C-43 used: the panel keeps saying it next to the numbers (the same sentence), and lists what was left out', c.notes['partial-note'] === partialSentence && /^9 \| 7 unknown detection_name · 2 no usable size$/.test(ui.file['Left out']) && /^1 \|/.test(ui.file.Unreadable), c.notes['partial-note']);
    check('C-44 … and the part that was read is drawn and scored', /^3D partly_right\.json SYNTHETIC This scene Precision \d+% Recall \d+%$/.test(ui.headline) && (await s.model()).objects === 1, ui.headline);

    // ---- more than 500 boxes in a frame
    await s.upload(OVER, { confirm: false }); ui = await s.ui();
    const limitSentence = '2 frames of the file hold more than 500 boxes (the most: 733). The benchmark’s own tool, nuscenes-devkit, refuses such a file; here it is read and scored as it is.';
    check('C-45 over the benchmark’s 500 boxes per frame: ACCEPTED, with a warning that counts the frames over the whole file (one used, one skipped)', ui.dialog.title === 'Use these 3D results?' && (ui.dialog.notices.find((x) => x.part === 'box-limit') || {}).text === limitSentence && ui.dialog.notices.find((x) => x.part === 'box-limit').tone === 'warn' && ui.dialog.rows['Frames in the file'][0] === '163' && ui.dialog.rows.Skipped[0] === '1', ui.dialog.notices.map((x) => x.part));
    await s.shot('c_06_over_500_boxes_1536');
    await s.dialogButton('Use these results').click(); await s.wait(2200); await s.parkMouse(); ui = await s.ui(); c = await more();
    await s.setScore(Number(ui.slider.min)); ui = await s.ui();
    check('C-46 used: frame 19 holds all 501 boxes (nothing is cut at 500), drawn as ONE object (+1 draw call), and the panel keeps the warning', modelRows(ui) === 501 && (await s.model()).objects === 1 && (await s.drawCalls()) === evalCalls + 1 && c.notes['box-limit-note'] === limitSentence, { rows: modelRows(ui), calls: await s.drawCalls() });

    // ---- scores outside 0 … 1
    await s.upload(WIDE, { confirm: false }); ui = await s.ui();
    const rangeSentence = `${num(wideOut)} boxes score outside 0 … 1 (the file’s scores run from ${wideMin.toFixed(2)} to ${wideMax.toFixed(2)}). The format says 0 … 1, but the benchmark’s tool does not check it: the scores are used as they are, and the MIN SCORE slider follows the file’s range.`;
    check(`C-47 scores outside 0 … 1 (${num(wideOut)} of 5,000 boxes, ${wideMin.toFixed(2)} … ${wideMax.toFixed(2)}): ACCEPTED, with a warning that says how many and what is done`, (ui.dialog.notices.find((x) => x.part === 'score-range') || {}).text === rangeSentence && ui.dialog.rows['Boxes read'][1] === `${wideClasses.size} classes · score ${wideMin.toFixed(2)} – ${wideMax.toFixed(2)}`, (ui.dialog.notices.find((x) => x.part === 'score-range') || {}).text);
    await s.shot('c_07_scores_outside_1536');
    await s.dialogButton('Use these results').click(); await s.wait(2200); await s.parkMouse(); ui = await s.ui(); c = await more();
    const floor = Math.floor(wideMin * 100 + 1e-9) / 100; const ceil = Math.ceil(wideMax * 100 - 1e-9) / 100;
    check(`C-48 used: the MIN SCORE slider runs ${floor} … ${ceil} — the file's own range — and rests at 0.30`, Number(ui.slider.min) === floor && Number(ui.slider.max) === ceil && ui.slider.value === '0.3' && c.notes['score-range-note'] === rangeSentence, ui.slider);
    // the frame of this scene with the most boxes scoring below 0 (frame 19 happens to have none)
    const frames0916 = rawScene(SCENE).frames.map((f, i) => { const list = readResults(WIDE).results[f.token]; return { n: i + 1, all: list.length, below: list.filter((b) => b.detection_score < 0).length, top: list.filter((b) => b.detection_score >= ceil).length }; });
    const lowFrame = [...frames0916].sort((a, b) => b.below - a.below)[0];
    await s.frame(lowFrame.n); await s.wait(1800); await s.parkMouse();
    await s.setScore(floor); ui = await s.ui();
    const negativeRows = ui.rows.filter((r) => /-0\.\d\d/.test(r.text)).length;
    check(`C-49 frame ${lowFrame.n}, slider at its low end (${floor.toFixed(2)}): every box of the frame is in the list (${lowFrame.all} of ${lowFrame.all}), the ${lowFrame.below} scoring below 0 among them — every box can be reached`, modelRows(ui) === lowFrame.all && ui.slider.shown === floor.toFixed(2) && lowFrame.below > 0 && negativeRows === lowFrame.below, { rows: modelRows(ui), shown: ui.slider.shown, negativeRows });
    await s.setScore(0); ui = await s.ui();
    check(`C-50 … and at 0.00 exactly those ${lowFrame.below} are gone again (${lowFrame.all - lowFrame.below} left)`, modelRows(ui) === lowFrame.all - lowFrame.below && ui.slider.shown === '0.00', { rows: modelRows(ui), shown: ui.slider.shown });
    await s.setScore(ceil); ui = await s.ui();
    check(`C-51 slider at its high end (${ceil.toFixed(2)}, above 1): only the boxes scoring that much are left (${lowFrame.top} in this frame)`, modelRows(ui) === lowFrame.top && ui.slider.shown === ceil.toFixed(2), { rows: modelRows(ui), shown: ui.slider.shown });
    await s.page.locator('button', { hasText: /^Reset filters$/ }).click(); await s.wait(600);
    ui = await s.ui();
    check('C-52 "Reset filters" puts the score back at 0.30', ui.slider.value === '0.3' && ui.slider.shown === '0.30', ui.slider);
    await s.frame(19); await s.wait(1500); await s.parkMouse();

    // ---- a file that also covers scenes of the TRAINING split
    await s.upload(ALL, { confirm: false }); ui = await s.ui();
    const trainSentence = '6 of the 10 scenes the file covers are in nuScenes’ training split. A model trained on that split has seen those scenes, so the training and the validation scenes are scored apart.';
    check('C-53 training scenes among them: the notice is in the warning tone and stays conditional ("a model trained on that split has seen those scenes")', JSON.stringify(ui.dialog.notices.find((x) => x.part === 'scope')) === JSON.stringify({ part: 'scope', tone: 'warn', text: `${trainSentence} ${SCOPE(404)}` }) && !/this model|the model has seen/i.test(ui.dialog.notices.map((x) => x.text).join(' ')), ui.dialog.notices.find((x) => x.part === 'scope'));
    check('C-54 … 404 frames used — every scene n/n — none skipped, none missing', ui.dialog.rows.Used[0] === '404' && ui.dialog.rows.Used[1] === `frames of this app · ${rawSceneOrder().map((x) => `${x} ${rawScene(x).frames.length}/${rawScene(x).frames.length}`).join(' · ')}` && JSON.stringify(ui.dialog.rows['Not covered'].slice(0, 2)) === JSON.stringify(['0', 'the file has an entry for every frame of this app']) && ui.dialog.rows['Boxes read'][0] === num(allBoxes) && ui.dialog.inViewport && ui.dialog.cut.length === 0, ui.dialog.rows.Used);
    await s.shot('c_08_training_scenes_dialog_1536');
    await s.dialogButton('Use these results').click(); await s.wait(2600); await s.parkMouse(); ui = await s.ui(); c = await more();
    const line = (split, count, r, frames) => new RegExp(`^${split}\\s*${count} scenes\\s*·\\s*${frames} frames\\s*Precision ${pct(r.precision)}\\s*·\\s*Recall ${pct(r.recall)}\\s*·\\s*mAP ${r.mAP.toFixed(3)}\\s*·\\s*NDS ${r.NDS.toFixed(3)}$`);
    check('C-55 used: the totals are given PER SPLIT — val (4 scenes, 162 frames) and train (6 scenes, 242 frames) — each equal to the reference calculation for those scenes', c.splitScores.length === 2 && line('val', 4, refVal, 162).test(c.splitScores[0]) && line('train', 6, refTrain, 242).test(c.splitScores[1]) && c.fileScores === null, c.splitScores);
    check('C-56 … with the sentence about the training split under them, in the warning tone; no name parted from its number', JSON.stringify(c.splitNote) === JSON.stringify({ text: trainSentence, tone: 'warn' }) && c.sceneRowsOverflow === 0 && c.pairsChecked === 8 && c.partedPairs.length === 0 && c.panelRunsOut.length === 0, { note: c.splitNote, parted: c.partedPairs, out: c.panelRunsOut });
    await s.page.evaluate(() => document.querySelector('[data-part="split-scores"]').scrollIntoView({ block: 'center' })); await s.wait(300);
    await s.shot('c_09_training_scenes_panel_1536');
    marks = await pickerMarks(s);
    await s.shot('c_10_scene_list_training_1536');
    await s.page.keyboard.press('Escape'); await s.wait(300);
    await s.scene('scene-0061'); await s.parkMouse(); ui = await s.ui();
    check('C-57 a scene of the training split is scored like any other (the bar gives its precision and recall)', /^3D all_ten_scenes\.json SYNTHETIC This scene Precision \d+% Recall \d+%$/.test(ui.headline) && marks.includes('scene-0061:train'), ui.headline);
    await s.scene(SCENE); await s.frame(19); await s.wait(1800); await s.parkMouse();

    // ---- everything odd at once, in the shortest window
    await s.upload(WORST, { confirm: false }); ui = await s.ui(); c = await more();
    check('C-58 everything odd at once: five notices, in order — synthetic, partly right, over 500 boxes, scores outside 0 … 1, the splits', JSON.stringify(ui.dialog.notices.map((x) => `${x.part}:${x.tone}`)) === JSON.stringify(['synthetic:warn', 'partial:warn', 'box-limit:warn', 'score-range:warn', 'scope:warn']), ui.dialog.notices.map((x) => x.part));
    check('C-59 … the dialog stays inside the 700 px window (its body scrolls when it has to) and both buttons stay on screen', ui.dialog.inViewport && c.dialogButtonsOnScreen && ui.dialog.cut.length === 0, { in: ui.dialog.inViewport, scrolls: ui.dialog.scrolls, buttons: c.dialogButtonsOnScreen, height: ui.dialog.height });
    await s.shot('c_11_everything_odd_1536');
    await s.dialogButton('Cancel').click(); await s.wait(800);

    // ---- removing, and what is left
    await s.openMenu(); await s.menuItem('Remove uploaded results').click(); await s.wait(1800); await s.parkMouse(); ui = await s.ui();
    check('C-60 "Remove uploaded results": the 2D evaluation is back exactly ("Report yolov8n This scene Precision 77% Recall 68%"), nothing of the model boxes in the scene, the same draw calls', ui.header === header0 && /Report yolov8n This scene Precision 77% Recall 68%$/.test(ui.header) && (await s.model()).objects === 0 && (await s.drawCalls()) === evalCalls, ui.header.slice(-60));
    check('C-61 the same canvas throughout; no new key in localStorage or sessionStorage', (await s.sameCanvas()) && JSON.stringify(keys0) === JSON.stringify(await s.storageKeys()), await s.storageKeys());

    // ---- a file larger than a JavaScript string can be
    if (WITH_GIGABYTE) {
      const giant = path.join(TMP, 'five_copies.json');
      execFileSync('node', [path.join(__dirname, 'make_big.js'), BIG, giant, '5'], { encoding: 'utf-8', maxBuffer: 16 * 1024 * 1024 });
      const bytes = fs.statSync(giant).size;
      const up1 = await s.upload(giant, { confirm: false }); ui = await s.ui();
      note(`a ${(bytes / 1e9).toFixed(2)} GB file (five copies of megvii_val.json, the real frames in the middle copy): ms until the dialog asks / longest frame gap`, [up1.ms, up1.worst]);
      check(`C-62 a ${(bytes / 1e9).toFixed(2)} GB file is read: 30,095 frames in the file, 162 used, 29,933 skipped, 13,279 boxes — and the page kept drawing (no gap of 100 ms or more)`, ui.dialog.rows['Frames in the file'][0] === '30,095' && ui.dialog.rows.Used[0] === '162' && ui.dialog.rows.Skipped[0] === '29,933' && ui.dialog.rows['Boxes read'][0] === '13,279' && up1.worst < 100 && /^five_copies\.json · 1\.\d GB · read in/.test(ui.dialog.file), `${ui.dialog.file} · gap ${up1.worst} ms`);
      await s.dialogButton('Cancel').click(); await s.wait(500);
      fs.unlinkSync(giant);
    } else note('the 1 GB file was skipped (--no-big)');
    check('C-63 no error in the browser console in the whole run', s.errors.length === 0, s.errors.slice(0, 3));
    await s.context.close();
  }

  // ------------------------------------------------------------------ the narrow widths
  for (const [w, h] of [[1280, 720], [1024, 768]]) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.load(); await s.mode('Evaluate'); await s.frame(19); await s.wait(2200);
    const more = () => s.page.evaluate(READ_C);
    await s.openMenu(); let ui = await s.ui();
    check(`C-${w} the menu (with the download entry and the address) is inside the window, the address on one line`, ui.menu.inViewport && ui.menu.width === 330 && (await more()).addressOnOneLine === true, ui.menu.inViewport);
    await s.shot(`c_12_menu_${w}`);
    await s.page.keyboard.press('Escape'); await s.wait(300);
    await s.upload(MINI, { confirm: false }); ui = await s.ui();
    check(`C-${w} the question: inside the window, nothing cut, no scrolling`, ui.dialog.inViewport && ui.dialog.cut.length === 0 && !ui.dialog.scrolls && !ui.sideScroll && !ui.pageScroll, { in: ui.dialog.inViewport, cut: ui.dialog.cut, scrolls: ui.dialog.scrolls, w: ui.dialog.width, h: ui.dialog.height });
    await s.shot(`c_13_confirm_${w}`);
    await s.dialogButton('Cancel').click(); await s.wait(700);
    await s.upload(REFUSED[7][1], { expect: 'rejected' }); ui = await s.ui();
    check(`C-${w} the refusal: inside the window, nothing cut`, ui.dialog.inViewport && ui.dialog.cut.length === 0 && !ui.dialog.scrolls, { in: ui.dialog.inViewport, cut: ui.dialog.cut });
    await s.shot(`c_14_refused_${w}`);
    await s.page.keyboard.press('Escape'); await s.wait(700);
    await s.upload(WORST, { confirm: false }); ui = await s.ui(); let c = await more();
    check(`C-${w} everything odd at once: inside the window, both buttons on screen, nothing cut`, ui.dialog.inViewport && c.dialogButtonsOnScreen && ui.dialog.cut.length === 0, { in: ui.dialog.inViewport, buttons: c.dialogButtonsOnScreen, scrolls: ui.dialog.scrolls, h: ui.dialog.height });
    await s.shot(`c_15_everything_odd_${w}`);
    await s.dialogButton('Cancel').click(); await s.wait(700);
    // the validation-only file: ONE line of totals
    await s.upload(MINI); await s.wait(600); await s.parkMouse(); c = await more();
    check(`C-${w} validation scenes only: one set of totals for the file, no name parted from its number, nothing running out of the panel sideways`, /^Precision \d+%\s*·\s*Recall \d+%\s*·\s*mAP 0\.\d{3}\s*·\s*NDS 0\.\d{3}\s*162 frames$/.test(c.fileScores) && c.pairsChecked === 4 && c.partedPairs.length === 0 && c.sceneRowsOverflow === 0 && c.panelRunsOut.length === 0, { text: c.fileScores, parted: c.partedPairs, out: c.panelRunsOut });
    await s.upload(ALL); await s.wait(600); await s.parkMouse(); ui = await s.ui(); c = await more();
    check(`C-${w} the ten-scene file on screen: one-line top bar (44 px) and filter bar (40 px), no sideways or page scroll, no cut text in the bar, the list or the panel`, ui.headerHeight === 44 && ui.bar.height === 40 && !ui.sideScroll && !ui.pageScroll && ui.cut.header.length === 0 && ui.cut.list.length === 0 && ui.cut.details.length === 0, { header: ui.headerHeight, bar: ui.bar.height, cut: ui.cut });
    check(`C-${w} the totals per split and the scene table fit the panel: two sets of totals, no row running out of its line, no name parted from its number, nothing running out of the panel sideways`, c.splitScores.length === 2 && c.sceneRowsOverflow === 0 && c.splitNote.tone === 'warn' && c.pairsChecked === 8 && c.partedPairs.length === 0 && c.panelRunsOut.length === 0, { rows: c.sceneRowsOverflow, sets: c.splitScores.length, pairs: c.pairsChecked, parted: c.partedPairs, out: c.panelRunsOut });
    await s.page.evaluate(() => document.querySelector('[data-part="split-scores"]').scrollIntoView({ block: 'center' })); await s.wait(300);
    await s.shot(`c_16_training_scenes_panel_${w}`);
    await pickerMarks(s);
    const pickerFits = await s.page.evaluate(() => { const m = document.querySelector('[aria-label="Scenes"]').getBoundingClientRect(); const cut = [...document.querySelectorAll('[aria-label="Scenes"] li button > span:first-child')].filter((x) => x.scrollWidth > x.clientWidth + 1).length; return { in: m.left >= 0 && m.right <= innerWidth && m.top >= 0 && m.bottom <= innerHeight, cut }; });
    check(`C-${w} scene list: the mark fits under the scene's name ("night · train" too)`, pickerFits.in && pickerFits.cut === 0, pickerFits);
    await s.shot(`c_17_scene_list_${w}`);
    await s.page.keyboard.press('Escape');
    await s.context.close();
  }

  // ------------------------------------------------------------------ a phone-sized window (390 × 844)
  {
    const s = bind(await open(browser, { width: 390, height: 844, init: INIT }));
    await s.load(); await s.mode('Evaluate'); await s.wait(1500);
    await s.page.evaluate(() => document.querySelector('[data-part="model-menu"]').scrollIntoView({ block: 'center' })); await s.wait(300);
    await s.openMenu(); let ui = await s.ui();
    const menuBox = await s.page.evaluate(() => { const r = document.querySelector('[role="menu"][aria-label="Model"]').getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) }; });
    check('C-390 the menu stays inside a 390 px window (the first build hung it 249 px off the left edge)', menuBox.left >= 8 && menuBox.right <= 382 && menuBox.width === 330, menuBox);
    await s.shot('c_18_menu_390');
    await s.page.keyboard.press('Escape'); await s.wait(300);
    await s.upload(MINI, { confirm: false }); ui = await s.ui(); let c = await s.page.evaluate(READ_C);
    check('C-390 the question: inside the window, both buttons on screen, nothing cut, no sideways scroll', ui.dialog.inViewport && c.dialogButtonsOnScreen && ui.dialog.cut.length === 0 && !ui.sideScroll, { in: ui.dialog.inViewport, w: ui.dialog.width, h: ui.dialog.height, cut: ui.dialog.cut });
    await s.shot('c_19_confirm_390');
    await s.dialogButton('Cancel').click(); await s.wait(700);
    await s.upload(REFUSED[7][1], { expect: 'rejected' }); ui = await s.ui(); c = await s.page.evaluate(READ_C);
    check('C-390 the refusal: inside the window, "Close" on screen, nothing cut', ui.dialog.inViewport && c.dialogButtonsOnScreen && ui.dialog.cut.length === 0, { in: ui.dialog.inViewport, h: ui.dialog.height });
    await s.page.keyboard.press('Escape'); await s.wait(500);
    await s.upload(WORST, { confirm: false }); ui = await s.ui(); c = await s.page.evaluate(READ_C);
    check('C-390 everything odd at once: inside the window, both buttons on screen', ui.dialog.inViewport && c.dialogButtonsOnScreen && ui.dialog.cut.length === 0, { in: ui.dialog.inViewport, scrolls: ui.dialog.scrolls, h: ui.dialog.height });
    await s.shot('c_20_everything_odd_390');
    await s.context.close();
  }

  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(finish('c') > 0 ? 1 : 0);
})().catch((e) => { console.error(e); try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (x) { /* nothing */ } process.exit(2); });

/** The shipped scenes in catalog order. */
function rawSceneOrder() {
  return JSON.parse(fs.readFileSync(path.join(REPO, 'apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes.json'), 'utf-8')).scenes.map((x) => x.name);
}
