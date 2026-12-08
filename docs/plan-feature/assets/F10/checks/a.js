// F10 step A (read and view): upload a nuScenes 3D detection result file, see its boxes in the 3D view.
//   usage: node a.js <repoRoot> <outDir> <megvii_val.json (214 MB)> <megvii_val_mini4.json (5.8 MB)>
// The two files are outside the repository (C:\data\sets\nuscenes_detections). Without them the
// script stops: step A's evidence is "the real file uploads".
// (Brought up to the step B screen on 2026-11-30: what the file's boxes are compared against and how the
// screen words it changed — the reading, the drawing and the menu did not. The scores themselves: b.js.)
const { launch, open, OUT, SEL, REPO, check, note, finish, INIT, bind, expectedBoxes, distance, fs, path } = require('./lib10');
const BIG = process.argv[4];
const MINI = process.argv[5];
const SAMPLE = path.join(REPO, 'apps/ai_detection_viewer_client/public/sample-data/nuscenes/sample-results/synthetic_3d_results.json');
const SCENE = 'scene-0916';
const one = (text) => (text || '').replace(/\s+/g, ' ').trim();
// Since step B the list holds RESULTS (a label and the box that found it are one row). The model boxes
// on screen are then: the "found" rows, plus the rows that are a model box of their own (false alarm, not scored).
const modelRows = (ui) => ui.rows.filter((r) => r.kind === 'found' || /^det3d:/.test(r.id)).length;
// The two files that must be refused are made on the spot, in the system's temp folder (not in OUT:
// OUT may be a folder of the repository, and these are not records).
const TMP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'f10-a-'));

(async () => {
  if (!BIG || !MINI || !fs.existsSync(BIG) || !fs.existsSync(MINI)) { console.error('give the two result files: <megvii_val.json> <megvii_val_mini4.json>'); process.exit(2); }
  const browser = await launch();

  // ------------------------------------------------------------------ 1536 × 700
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    const keys0 = await s.storageKeys();
    await s.mark();
    const reviewCalls = await s.drawCalls();
    check('A-01 before anything is uploaded: Review, frame 1 draws 43 calls at 1536×700 (the F6.5 floor of 42 + the marker of our car)', reviewCalls === 43, reviewCalls);
    await s.mode('Evaluate'); await s.frame(19); await s.wait(2500); await s.parkMouse();
    const evalCalls = await s.drawCalls();
    note('Evaluate (shipped 2D model), frame 19: draw calls', evalCalls);
    let ui = await s.ui();
    check('A-02 Evaluate still reads "yolov8n This scene Precision 77% Recall 68%"', /Report yolov8n This scene Precision 77% Recall 68%$/.test(ui.header), ui.header.slice(-70));
    check('A-03 the model chip is a menu button named for the model; its text is still just "yolov8n"', ui.chip && ui.chip.text === 'yolov8n' && ui.chip.label === 'Model: yolov8n' && ui.chip.expanded === 'false', ui.chip);
    check('A-04 nothing of the model boxes is in the 3D scene', (await s.model()).objects === 0 && (await s.model()).pick === null, await s.model());

    // the menu, before an upload
    await s.rows().nth(1).click(); await s.wait(500);
    const selectedBefore = one(await s.text('section[aria-label="Details"] .bg-zinc-950\\/40', 120));
    await s.openMenu(); ui = await s.ui();
    // (step C) the menu also hands out the shipped practice file
    check('A-05 menu: one model (yolov8n, checked), "Upload 3D results…" and "Download sample results"; nothing to remove yet', JSON.stringify(ui.menu.items) === JSON.stringify(['(•) yolov8n 2D SHIPPED', 'Upload 3D results…', 'Download sample results SYNTHETIC']), ui.menu.items);
    check('A-06 the menu says what the shipped model is and that an upload stays in the browser', /camera detector · boxes on the 6 photos · 404 frames/.test(ui.menu.text) && /read in this browser, not sent anywhere/.test(ui.menu.text), ui.menu.text.slice(0, 200));
    check('A-07 the menu is inside the window', ui.menu.inViewport, ui.menu);
    await s.shot('a_01_menu_before_upload_1536');
    await s.page.keyboard.press('Escape'); await s.wait(300); ui = await s.ui();
    const selectedAfter = one(await s.text('section[aria-label="Details"] .bg-zinc-950\\/40', 120));
    check('A-08 Esc closes the menu and does NOT drop the selection behind it', ui.menu === null && selectedAfter === selectedBefore && !/No result selected/.test(selectedAfter), selectedAfter.slice(0, 60));
    await s.openMenu(); await s.page.keyboard.press('j'); await s.wait(300);
    check('A-09 a key typed while the menu is open does not move the list behind it', one(await s.text('section[aria-label="Details"] .bg-zinc-950\\/40', 120)) === selectedBefore);
    await s.page.keyboard.press('Escape'); await s.wait(200);
    await s.page.keyboard.press('Escape'); await s.wait(300);
    check('A-10 with the menu closed, Esc deselects as before', /No result selected/.test(one(await s.text('section[aria-label="Details"] .bg-zinc-950\\/40', 120))));

    // ---- the real file, unchanged: 214 MB, 6,019 frames
    const size = fs.statSync(BIG).size;
    const up = await s.upload(BIG);
    // (step C) `ms` is now the time until the dialog asks "Use these 3D results?" (the file has been read);
    // the gap is watched from the hand-over until the file is on screen and scored.
    note(`uploading ${path.basename(BIG)} (${(size / 1e6).toFixed(0)} MB): ms until the file was read and the dialog asks / longest gap between two frames of the page (ms) / frames drawn meanwhile`, [up.ms, up.worst, up.frames]);
    check('A-11 the page keeps drawing while the file is read: no gap between two frames of 100 ms or more', up.worst < 100, `${up.worst} ms`);
    await s.parkMouse(); ui = await s.ui();
    check('A-12 the chip now reads "3D megvii_val.json"; the bar gives this scene\'s precision and recall (the numbers themselves: b.js)', ui.chip.text === '3D megvii_val.json' && /megvii_val\.json This scene Precision \d+% Recall \d+%$/.test(ui.header), ui.header.slice(-70));
    check('A-13 "Report" (the 2D model\'s) is not offered while 3D results are on screen', !/Report/.test(ui.header) && !/Sample/.test(ui.bar.text) && !/IOU|IoU/.test(ui.bar.text), ui.bar.text);
    check('A-14 the panel: 6,019 frames in the file, 162 used, 5,857 skipped, 242 not covered', /^6,019 \|/.test(ui.file['Frames in the file']) && /^162 \| frames of this app/.test(ui.file.Used) && /^5,857 \|/.test(ui.file.Skipped) && /^242 \|/.test(ui.file['Not covered']), ui.file);
    check('A-15 13,279 boxes read, score 0.10 – 0.99, 10 classes; nothing left out', /^13,279 \| score 0\.10 – 0\.99 · 10 classes$/.test(ui.file['Boxes read']) && !('Left out' in ui.file) && !('Unreadable' in ui.file), ui.file['Boxes read']);
    // (step C) each row also carries the scene's split: the four are "val", the other six "train"
    check('A-16 the four validation scenes each have a row (val · recall · labels found), the other six are "train … not in the file"', JSON.stringify(ui.scenes.filter((x) => !/not in the file/.test(x)).map((x) => x.replace(/ \d+% [\d,]+\/[\d,]+$/, ''))) === JSON.stringify(['scene-0103 val', 'scene-0553 val', 'scene-0796 val', 'scene-0916 val']) && ui.scenes.filter((x) => /^scene-\d+ train not in the file$/.test(x)).length === 6, ui.scenes);
    check('A-17 the page names no "performance": every number stands next to the file, the score and the distance it came from', !/performance/i.test(await s.text('body', 30000)) && /megvii_val\.json/.test(ui.conditions), ui.conditions);
    check('A-18 conditions line: file name · 3D boxes · score ≥ 0.30 · centre < 2 m; the file says LiDAR only and names no model', ui.conditions === 'megvii_val.json · 3D boxes · score ≥ 0.30 · centre < 2 m' && /The file says: LiDAR only\. It names no model\./.test(await s.text(SEL.details, 3000)), ui.conditions);
    check('A-19 3D view: the name tag adds "+ model boxes", the legend tells label (solid) from model box (dashed)', /MEASURED 3D \+ MODEL BOXES/i.test(ui.tag3d) && /^label /.test(one(ui.legend3d)) && /model: matched false alarm$/.test(one(ui.legend3d)), `${ui.tag3d} | ${ui.legend3d}`);
    check('A-20 the photo shows the labels as in Review: no model/label legend of the 2D evaluation', !/approx\./.test(await s.text(SEL.camera, 400)));

    // ---- the boxes in the 3D scene against the file
    const exp19 = expectedBoxes(MINI, SCENE, 19, 0.3);
    const cmp19 = await s.compareWires(exp19);
    check(`A-21 frame 19: the scene holds exactly the file's ${exp19.length} boxes scoring ≥ 0.30, every corner within 2 mm of an independent calculation`, cmp19.ok && cmp19.boxes === exp19.length && exp19.length === 50, cmp19);
    let m = await s.model();
    check('A-22 they are ONE object; the click targets are one instanced mesh that is not drawn', m.objects === 1 && m.pick && m.pick.count === exp19.length && m.pick.visible === false, { objects: m.objects, pick: m.pick });
    const on = await s.drawCalls();
    check('A-23 draw calls: +1 with the model boxes on screen', on === evalCalls + 1, `${evalCalls} → ${on}`);
    check('A-24 the 3D canvas is the same element as before the upload', await s.sameCanvas());
    check('A-25 list: one row per RESULT of the frame; every model box scoring ≥ 0.30 is in it once (as the box that found a label, or as its own row)', modelRows(ui) === exp19.length && ui.rows.filter((r) => /^det3d:/.test(r.id)).every((r) => exp19.some((b) => b.id === r.id)) && new RegExp(`^${ui.rows.length} of ${ui.rows.length} results J \\/ K to step$`).test(ui.listFoot) && new RegExp(`^RESULTS\\s*${ui.rows.length}$`).test(ui.listTitle) && ui.listHeadHeight === 32, { rows: ui.rows.length, first: ui.rows[0], foot: ui.listFoot, title: ui.listTitle, head: ui.listHeadHeight });
    const faRow = ui.rows.find((r) => r.kind === 'false-alarm');
    const faIndex = ui.rows.indexOf(faRow);
    const faBox = exp19.find((b) => b.id === faRow.id);
    const faCentre = faBox.corners.reduce((c, p) => [c[0] + p[0] / 8, c[1] + p[1] / 8, c[2] + p[2] / 8], [0, 0, 0]);
    check('A-26 a model box\'s own row reads class · distance over the ground · score · "model"', ui.rows[faIndex].text === `${faBox.name} ${Math.round(Math.hypot(faCentre[0], faCentre[2]))} m ${faBox.score.toFixed(2)} model`, ui.rows[faIndex].text);
    check('A-27 filter bar: MIN SCORE 0.30 (floor 0.1), the ten detection classes, "N/N results"', ui.slider.value === '0.3' && ui.slider.min === '0.1' && JSON.stringify(ui.bar.chips) === JSON.stringify(['+car', '+pedestrian', '+bicycle', '+truck', '+bus', '+motorcycle', '+trailer', '+construction_vehicle', '+traffic_cone', '+barrier']) && new RegExp(`${ui.rows.length}/${ui.rows.length} results`).test(ui.bar.text), { slider: ui.slider, chips: ui.bar.chips.length, text: ui.bar.text.slice(-40) });
    await s.shot('a_02_megvii_val_frame19_1536');

    // ---- selecting a model box: from the list
    await s.page.locator(`${SEL.list} li[data-kind="false-alarm"]`).first().click(); await s.wait(1300); await s.parkMouse(); ui = await s.ui(); m = await s.model();
    const third = faBox;
    check('A-28 a click on a model box\'s row selects that model box: the panel names it (class, distance, score)', new RegExp(`^False alarm model box: ${third.name} · \\d+ m · score ${third.score.toFixed(2)}$`).test(ui.selected) && ui.rows[faIndex].selected && ui.rows.filter((r) => r.selected).length === 1, ui.selected);
    check('A-29 the 3D view draws the selected box again in white, with a name tag "model · class NN%"', m.highlight !== null && m.highlight.colors.every((c) => c > 0.99) && ui.pill.some((p) => new RegExp(`^model · ${third.name} ${Math.round(third.score * 100)}%$`).test(p)), { pill: ui.pill, highlight: m.highlight && m.highlight.positions.length / 3 });
    const sel = await s.drawCalls();
    check('A-30 draw calls: +2 while a model box is selected (not more)', sel === evalCalls + 2, `${evalCalls} → ${sel}`);
    await s.shot('a_03_model_box_selected_1536');
    // J / K walk the rows
    await s.page.keyboard.press('j'); await s.wait(500);
    check('A-31 J goes to the next row', (await s.ui()).rows.findIndex((r) => r.selected) === faIndex + 1);
    await s.page.keyboard.press('k'); await s.page.keyboard.press('k'); await s.wait(500);
    check('A-32 K goes back', (await s.ui()).rows.findIndex((r) => r.selected) === faIndex - 1);
    // Path: a model box has none
    await s.page.locator(`${SEL.list} li[data-kind="false-alarm"]`).first().click(); await s.wait(900);
    await s.pathSwitch().click(); await s.wait(600); ui = await s.ui();
    check('A-33 Path on with a model box selected: "model boxes have no path — they are not followed across frames"', ui.pathNote === 'model boxes have no path — they are not followed across frames', ui.pathNote);
    await s.pathSwitch().click(); await s.wait(400);
    // Esc
    await s.page.keyboard.press('Escape'); await s.wait(500); ui = await s.ui(); m = await s.model();
    check('A-34 Esc deselects the model box: no row selected, no highlight object', ui.rows.every((r) => !r.selected) && ui.selected === 'No result selected' && m.highlight === null, ui.selected);

    // ---- selecting a model box: by clicking it in the 3D view
    // a box whose centre is far from every label, so the click cannot land on a label's click box
    const raw = JSON.parse(fs.readFileSync(path.join(REPO, `apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes/${SCENE}/frames.json`), 'utf-8')).frames[18];
    const centre = (b) => b.corners.reduce((c, p) => [c[0] + p[0] / 8, c[1] + p[1] / 8, c[2] + p[2] / 8], [0, 0, 0]);
    const { cornersThree } = require('./lib10');
    const labelCentres = raw.annotations.map((a) => cornersThree({ translation: a.translation, size: a.size, rotation: a.rotation }, raw.egoPose).reduce((c, p) => [c[0] + p[0] / 8, c[1] + p[1] / 8, c[2] + p[2] / 8], [0, 0, 0]));
    const lonely = exp19.filter((b) => labelCentres.every((l) => distance(l, centre(b)) > 4) && exp19.every((o) => o === b || distance(centre(o), centre(b)) > 4));
    let clicked = null;
    for (const b of lonely) {
      const at = await s.project(centre(b));
      if (!at) continue;
      await s.page.mouse.move(at.x, at.y); await s.wait(350);
      const hover = await s.ui();
      const cursor = await s.page.evaluate(() => document.body.style.cursor);
      await s.page.mouse.click(at.x, at.y); await s.wait(700);
      const now = await s.ui();
      clicked = { want: b.id, got: (now.rows.find((r) => r.selected) || {}).id || null, hoverPill: hover.pill, cursor, selected: now.selected };
      if (clicked.got === b.id) break;
    }
    check('A-35 hovering a model box in the 3D view shows its name tag and a pointer cursor', clicked && clicked.cursor === 'pointer' && clicked.hoverPill.some((p) => /^model · /.test(p)), clicked);
    check('A-36 clicking it selects it through the one selection: its row is the selected row', clicked && clicked.got === clicked.want && /model box: /.test(clicked.selected), clicked);
    note('model boxes of frame 19 with no label and no other model box within 4 m (candidates for the click)', lonely.length);
    await s.parkMouse();
    // a click on empty space deselects
    const view = await s.page.locator(`${SEL.view3d} canvas`).boundingBox();
    await s.page.mouse.click(view.x + 30, view.y + view.height - 30); await s.wait(600);
    check('A-37 a click on empty space of the 3D view still deselects', (await s.ui()).selected === 'No result selected', (await s.ui()).selected);

    // ---- a label can still be selected, and survives the frame switch; a model box does not
    await s.page.locator(`${SEL.list} li[data-kind="false-alarm"]`).first().click(); await s.wait(900);
    await s.frame(20); await s.wait(1800); ui = await s.ui(); m = await s.model();
    const exp20 = expectedBoxes(MINI, SCENE, 20, 0.3);
    check('A-38 another frame: the model box selection is dropped (a model box belongs to one frame)', ui.rows.every((r) => !r.selected) && ui.selected === 'No result selected' && m.highlight === null, ui.selected);
    const cmp20 = await s.compareWires(exp20);
    check(`A-39 frame 20: the scene holds that frame's ${exp20.length} boxes, corners within 2 mm`, cmp20.ok && cmp20.boxes === exp20.length, cmp20);

    // ---- the filters act on the model boxes, and the labels follow the class chips
    await s.frame(19); await s.wait(1500);
    await s.setScore(0.1); ui = await s.ui();
    const expAll = expectedBoxes(MINI, SCENE, 19, 0.1);
    const cmpAll = await s.compareWires(expAll);
    check('A-40 MIN SCORE at its floor (0.10): all 145 boxes of the frame — the most any frame has', expAll.length === 145 && modelRows(ui) === 145 && new RegExp(`${ui.rows.length}/${ui.rows.length} results`).test(ui.bar.text) && cmpAll.ok && cmpAll.boxes === 145, { rows: ui.rows.length, cmp: cmpAll, bar: ui.bar.text.slice(-40) });
    check('A-41 draw calls stay +1 with 145 boxes', (await s.drawCalls()) === evalCalls + 1, await s.drawCalls());
    await s.shot('a_04_all_145_boxes_1536');
    await s.page.locator(`${SEL.list} li[data-kind="false-alarm"]`).last().click(); await s.wait(900);
    const low = (await s.ui()).rows.find((r) => r.selected);
    await s.setScore(0.5); ui = await s.ui(); m = await s.model();
    check('A-42 raising MIN SCORE past the selected box drops the selection (no invisible selection)', low && /^det3d:/.test(low.id) && ui.rows.every((r) => !r.selected) && ui.selected === 'No result selected' && m.highlight === null, { was: low && low.text, rows: ui.rows.length });
    check('A-43 at 0.50 the list, the count and the scene agree with the file', modelRows(ui) === expectedBoxes(MINI, SCENE, 19, 0.5).length && (await s.compareWires(expectedBoxes(MINI, SCENE, 19, 0.5))).ok, modelRows(ui));
    await s.page.locator('button', { hasText: /^Reset filters$/ }).click(); await s.wait(600); ui = await s.ui();
    check('A-44 "Reset filters" goes back to 0.30 (this tool\'s resting score for 3D results), not to the 2D model\'s 0.25', ui.slider.value === '0.3' && modelRows(ui) === 50, ui.slider);
    const labelsAll = await s.labels();
    await s.classChip('pedestrian').click(); await s.wait(700); ui = await s.ui();
    const expPed = expectedBoxes(MINI, SCENE, 19, 0.3, ['pedestrian']);
    const persons = raw.annotations.filter((a) => /^human\.pedestrian\.(adult|child|construction_worker|police_officer)$/.test(a.category)).length;
    const labelsPed = await s.labels();
    check('A-45 chip "pedestrian": only pedestrian results are listed, and only the model\'s pedestrian boxes are drawn', modelRows(ui) === expPed.length && ui.rows.every((r) => /^pedestrian /.test(r.text)) && (await s.compareWires(expPed)).ok, { rows: ui.rows.length, modelRows: modelRows(ui), expected: expPed.length });
    check('A-46 and only the labels that COUNT as pedestrian (the labels call them "person") stay in the 3D view', labelsPed.count === persons && labelsAll.count === raw.annotations.length, { all: labelsAll.count, pedestrian: labelsPed.count, expected: persons });
    await s.shot('a_05_class_pedestrian_1536');

    // ---- the class filter does not leak into Review (its chips are label classes)
    await s.mode('Review'); ui = await s.ui();
    check('A-47 Review after that: label-class chips, none switched off, every label drawn, no model boxes', ui.bar.chips.includes('+person') && !ui.bar.chips.some((c) => /pedestrian/.test(c)) && ui.bar.chips.every((c) => c.startsWith('+')) && (await s.labels()).count === raw.annotations.length && (await s.model()).objects === 0, ui.bar.chips);
    check('A-48 Review draws what it drew before the upload (draw calls back to the label count)', (await s.drawCalls()) === evalCalls, await s.drawCalls());
    await s.mode('Evaluate'); await s.parkMouse(); ui = await s.ui();
    check('A-49 back in Evaluate the uploaded results are still the model on screen, at 0.30 and every class', ui.chip.text === '3D megvii_val.json' && ui.slider.value === '0.3' && modelRows(ui) === 50 && ui.bar.chips.every((c) => c.startsWith('+')), { chip: ui.chip.text, rows: ui.rows.length });

    // ---- timeline and scene picker
    const bars = await s.page.evaluate(() => [...document.querySelectorAll('section[aria-label="Frames"] button[aria-label^="Frame "]')].map((b) => b.getAttribute('aria-label')));
    check('A-50 the timeline says how many labels each frame missed (the numbers themselves: b.js)', /^Frame 1: \d+ missed/.test(bars[0]) && /^Frame 19: \d+ missed/.test(bars[18]), [bars[0], bars[18]]);
    await s.page.locator('button[aria-label^="Scene:"]').click(); await s.wait(500);
    const picker = one(await s.text('[aria-label="Scenes"]', 1200));
    check('A-51 the scene list gives the recall of each scene the file covers, and "not in file" for the others', /Recall/i.test(picker) && /scene-0916.* \d+%/.test(picker) && /scene-0061.*not in file/.test(picker), picker.slice(0, 260));
    await s.page.keyboard.press('Escape'); await s.wait(300);

    // ---- another scene: a covered one, and one the file does not cover
    await s.scene('scene-0103'); await s.parkMouse(); ui = await s.ui();
    const exp0103 = expectedBoxes(MINI, 'scene-0103', 1, 0.3);
    const cmp0103 = await s.compareWires(exp0103);
    check(`A-52 scene-0103, frame 1: its ${exp0103.length} boxes, corners within 2 mm (the frame's own pose)`, cmp0103.ok && cmp0103.boxes === exp0103.length && modelRows(ui) === exp0103.length, { ok: cmp0103.ok, boxes: cmp0103.boxes, modelRows: modelRows(ui) });
    check('A-53 same canvas after the scene switch', await s.sameCanvas());
    await s.scene('scene-0061'); await s.parkMouse(); ui = await s.ui(); m = await s.model();
    check('A-54 a scene the file does not cover: no model boxes, and the list and the panel say why', m.objects === 0 && ui.listEmpty === 'The result file has no entry for this frame.' && /not in the file/.test(ui.panelHead) && /This scene not in the file$/.test(ui.header), { empty: ui.listEmpty, head: ui.panelHead });
    await s.shot('a_06_scene_not_in_file_1536');
    await s.scene(SCENE); await s.frame(19); await s.wait(1800); await s.parkMouse();

    // ---- back to the shipped model, and removing the upload
    await s.openMenu(); ui = await s.ui();
    check('A-55 menu with an upload: the file (checked, 3D UPLOADED, coverage, "kept until this tab is reloaded"), yolov8n, upload, remove', JSON.stringify(ui.menu.items) === JSON.stringify(['(•) megvii_val.json 3D UPLOADED', '( ) yolov8n 2D SHIPPED', 'Upload 3D results…', 'Download sample results SYNTHETIC', 'Remove uploaded results']) && /162 of 404 frames · 4 of 10 scenes · kept until this tab is reloaded/.test(ui.menu.text) && ui.menu.inViewport, ui.menu);
    await s.shot('a_07_menu_with_upload_1536');
    await s.menuItem('yolov8n').click(); await s.wait(2000); await s.parkMouse(); ui = await s.ui(); m = await s.model();
    check('A-56 choosing yolov8n: the 2D evaluation is back exactly — "Report yolov8n This scene Precision 77% Recall 68%", score 0.25, IoU choice, Sample check', /Report yolov8n This scene Precision 77% Recall 68%$/.test(ui.header) && ui.slider.value === '0.25' && /IOU/i.test(ui.bar.text) && /Sample check/.test(ui.bar.text) && ui.bar.chips.includes('+person'), `${ui.header.slice(-60)} | ${ui.bar.text.slice(0, 60)}`);
    check('A-57 nothing of the model boxes is left in the scene; draw calls are what they were', m.objects === 0 && m.pick === null && (await s.drawCalls()) === evalCalls, { objects: m.objects, calls: await s.drawCalls() });
    await s.openMenu(); await s.menuItem('megvii_val.json').click(); await s.wait(1200); ui = await s.ui();
    check('A-58 choosing the file again needs no second upload', ui.chip.text === '3D megvii_val.json' && modelRows(ui) === 50, ui.chip);
    await s.openMenu(); await s.menuItem('Remove uploaded results').click(); await s.wait(1500); await s.parkMouse(); ui = await s.ui();
    check('A-59 "Remove uploaded results": back to yolov8n, and the menu no longer lists the file', /Report yolov8n This scene Precision 77% Recall 68%$/.test(ui.header) && (await s.model()).objects === 0, ui.header.slice(-60));
    await s.openMenu(); ui = await s.ui();
    check('A-60 … one model, nothing to remove', JSON.stringify(ui.menu.items) === JSON.stringify(['(•) yolov8n 2D SHIPPED', 'Upload 3D results…', 'Download sample results SYNTHETIC']), ui.menu.items);
    await s.page.keyboard.press('Escape'); await s.wait(200);
    await s.mode('Review'); await s.frame(1); await s.wait(1500); await s.parkMouse();
    check('A-61 Review, frame 1: 43 draw calls again, the same canvas', (await s.drawCalls()) === 43 && (await s.sameCanvas()), await s.drawCalls());
    const keys1 = await s.storageKeys();
    check('A-62 no new key in localStorage or sessionStorage (the upload lives in memory only)', JSON.stringify(keys0) === JSON.stringify(keys1), keys1);

    // ---- a file that cannot be used
    await s.mode('Evaluate');
    const wrong = path.join(TMP, 'not_a_result.json');
    fs.writeFileSync(wrong, JSON.stringify({ format: 'ai-detection-viewer/review@3', scope: 'nuscenes', scenes: [] }));
    // (step C) the reason is a DIALOG now ("This file cannot be used"), no longer a message inside the menu.
    // Every kind of refusal and the dialog itself: c.js. Here: it is refused, and nothing on screen changes.
    await s.upload(wrong, { expect: 'rejected' }); ui = await s.ui();
    check('A-63 one of this app\'s own exports: a dialog gives the reason; the model on screen does not change', ui.dialog && ui.dialog.title === 'This file cannot be used' && /^not_a_result\.json · \d+ B$/.test(ui.dialog.file) && /^This is a file of this app \(ai-detection-viewer\/review@3\), not a detection result\./.test(ui.dialog.alert) && /yolov8n This scene Precision 77%/.test(ui.header) && ui.menu === null, ui.dialog && ui.dialog.alert);
    await s.shot('a_08_rejected_file_1536');
    await s.dialogButton('Close').click(); await s.wait(700);
    check('A-64 "Close" takes the dialog away', (await s.ui()).dialog === null);
    const foreign = path.join(TMP, 'other_frames.json');
    fs.writeFileSync(foreign, JSON.stringify({ meta: { use_lidar: true }, results: { aaaa: [], bbbb: [], cccc: [] } }));
    await s.upload(foreign, { expect: 'rejected' }); ui = await s.ui();
    check('A-65 a result for other frames: "None of the file\'s 3 frames is a frame of this app. The app holds 404 frames …"', /None of the file’s 3 frames is a frame of this app\. The app holds 404 frames of nuScenes/.test(ui.dialog.alert), ui.dialog.alert);
    await s.page.keyboard.press('Escape'); await s.wait(700);

    // ---- the shipped practice file: accepted, and marked for what it is
    const up2 = await s.upload(SAMPLE); await s.parkMouse(); ui = await s.ui();
    check('A-66 the shipped practice file: accepted, and the chip carries "SYNTHETIC"', ui.chip.text === '3D synthetic_3d_results.json SYNTHETIC', ui.chip);
    check('A-67 the panel says it twice: the tag next to the file name, and in words', /synthetic_3d_results\.json\s*SYNTHETIC · 3D boxes/i.test(ui.conditions) && /This file is synthetic — made from the labels, not a model’s output\./.test(ui.syntheticNote || ''), `${ui.conditions} | ${ui.syntheticNote}`);
    check('A-68 162 frames, 5,000 boxes', /^162 \|/.test(ui.file['Frames in the file']) && /^5,000 \|/.test(ui.file['Boxes read']), ui.file);
    note('uploading the 1.3 MB practice file: ms / longest frame gap', [up2.ms, up2.worst]);
    await s.shot('a_09_synthetic_file_1536');
    check('A-69 no error in the browser console in the whole run', s.errors.length === 0, s.errors.slice(0, 3));
    await s.context.close();
  }

  // ------------------------------------------------------------------ 1440 × 900 (the other draw-call floor)
  {
    const s = bind(await open(browser, { width: 1440, height: 900, init: INIT }));
    await s.load();
    const off = await s.drawCalls();
    check('A-70 1440×900, Review, frame 1: 42 draw calls with nothing uploaded', off === 42, off);
    await s.mode('Evaluate'); await s.frame(19); await s.wait(2200); await s.parkMouse();
    const evalOff = await s.drawCalls();
    await s.upload(MINI); await s.parkMouse();
    check('A-71 1440×900: +1 with 3D results on screen, +2 with one selected', (await s.drawCalls()) === evalOff + 1, `${evalOff} → ${await s.drawCalls()}`);
    await s.page.locator(`${SEL.list} li[data-kind="false-alarm"]`).first().click(); await s.wait(1300); await s.parkMouse();
    check('A-72 … +2 with one selected', (await s.drawCalls()) === evalOff + 2, await s.drawCalls());
    await s.context.close();
  }

  // ------------------------------------------------------------------ the narrow widths
  for (const [w, h] of [[1280, 720], [1024, 768]]) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.load(); await s.mode('Evaluate'); await s.frame(19); await s.wait(2200);
    await s.upload(MINI); await s.wait(600); await s.page.locator(`${SEL.list} li[data-kind="false-alarm"]`).first().click(); await s.wait(1300); await s.parkMouse();
    let ui = await s.ui();
    check(`A-${w} one-line top bar (44 px), one-line filter bar (40 px), no sideways or page scroll`, ui.headerHeight === 44 && ui.bar.height === 40 && !ui.sideScroll && !ui.pageScroll, { header: ui.headerHeight, bar: ui.bar.height, side: ui.sideScroll, page: ui.pageScroll });
    check(`A-${w} no cut text in the top bar, the list or the panel`, ui.cut.header.length === 0 && ui.cut.list.length === 0 && ui.cut.details.length === 0, ui.cut);
    check(`A-${w} the list title is one line`, ui.listHeadHeight === 32, ui.listHeadHeight);
    const legend = await s.page.evaluate(() => { const view = document.querySelector('section[aria-label="3D view"]'); const host = view.querySelector('canvas').closest('.relative').getBoundingClientRect(); const tag = view.querySelector('span.absolute').getBoundingClientRect(); const legend = view.querySelector('[data-part="scored-legend"]').parentElement.getBoundingClientRect(); const reset = (view.querySelector('[data-part="moment-bridge"]') || view.querySelector('[data-part="reset-view"]')).getBoundingClientRect(); /* (F14 follow-up) the corner's leftmost button: the moment bridge where there is one */ return { tagInside: tag.right <= host.right, legendInside: legend.right <= host.right, tagClearOfReset: tag.right < reset.left, view: Math.round(host.width) }; });
    check(`A-${w} 3D view: the name tag and the legend fit, and the tag does not run into "Reset view"`, legend.tagInside && legend.legendInside && legend.tagClearOfReset, legend);
    await s.shot(`a_10_selected_${w}`);
    await s.openMenu(); ui = await s.ui();
    check(`A-${w} the menu is inside the window`, ui.menu.inViewport && ui.menu.width === 330, { in: ui.menu.inViewport, width: ui.menu.width });
    await s.shot(`a_11_menu_${w}`);
    await s.page.keyboard.press('Escape');
    await s.context.close();
  }

  await browser.close();
  process.exit(finish('a') > 0 ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
