// F10 step B (scoring): the numbers and colours the app shows for an uploaded result file, against the
// REFERENCE calculation (reference_eval2.js: reads the ORIGINAL nuScenes tables, shares no code with the app).
//   usage: node b.js <repoRoot> <outDir> <megvii_val.json> <megvii_val_mini4.json> <nuscenes root, e.g. C:/data/sets/nuscenes>
// The result files and the dataset are outside the repository.
const { launch, open, OUT, SEL, REPO, check, note, finish, INIT, bind, expectedBoxes, readResults, fs, path } = require('./lib10');
const { execFileSync } = require('child_process');
const BIG = process.argv[4];
const MINI = process.argv[5];
const NUSCENES = process.argv[6];
const SCENE = 'scene-0916';
const one = (text) => (text || '').replace(/\s+/g, ' ').trim();
const pct = (n) => `${Math.round(n * 100)}%`;
const num = (n) => n.toLocaleString('en-US');
/** Text of the panel that does not fit its box: the selected result's sentence (it has a fixed height) and the notes next to the scores. */
const CLIPPED = () => { const out = []; const detail = document.querySelector('[data-part="selected-detail-3d"]'); if (detail && detail.scrollHeight > detail.clientHeight + 1) out.push(`sentence: ${detail.scrollHeight} > ${detail.clientHeight}`); for (const dd of document.querySelectorAll('[data-part="scene-scores"] dd')) if (dd.scrollWidth > dd.clientWidth + 1) out.push(dd.textContent.slice(0, 30)); return out; };

/** The reference calculation for the Megvii file: all four scenes, or the ones named. */
const reference = (scenes) => {
  const args = [path.join(__dirname, 'reference_eval2.js'), NUSCENES, MINI, '--variant=official', '--json'];
  if (scenes) args.push(`--scenes=${scenes}`);
  const r = JSON.parse(execFileSync('node', args, { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }));
  const sum = (key) => Object.values(r.perClass).reduce((s, c) => ({ found: s.found + c[key].found, missed: s.missed + c[key].missed, falseAlarm: s.falseAlarm + c[key].falseAlarm }), { found: 0, missed: 0, falseAlarm: 0 });
  return { ...r, at03: sum('at03'), at01: sum('at01') };
};

// ---- one frame, counted independently of the app AND of the reference script (plain JS, the prepped file)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rotate = (q, v) => { const u = [q[1], q[2], q[3]]; const t = cross(u, v).map((n) => 2 * n); const c = cross(u, t); return [v[0] + q[0] * t[0] + c[0], v[1] + q[0] * t[1] + c[1], v[2] + q[0] * t[2] + c[2]]; };
const NAME = { 'movable_object.barrier': 'barrier', 'vehicle.bicycle': 'bicycle', 'vehicle.bus.bendy': 'bus', 'vehicle.bus.rigid': 'bus', 'vehicle.car': 'car', 'vehicle.construction': 'construction_vehicle', 'vehicle.motorcycle': 'motorcycle', 'human.pedestrian.adult': 'pedestrian', 'human.pedestrian.child': 'pedestrian', 'human.pedestrian.construction_worker': 'pedestrian', 'human.pedestrian.police_officer': 'pedestrian', 'movable_object.trafficcone': 'traffic_cone', 'vehicle.trailer': 'trailer', 'vehicle.truck': 'truck' };
const RANGE = { car: 50, truck: 50, bus: 50, trailer: 50, construction_vehicle: 50, pedestrian: 40, motorcycle: 40, bicycle: 40, traffic_cone: 30, barrier: 30 };
const frameCounts = (scene, frameNumber, threshold, minScore) => {
  const frame = JSON.parse(fs.readFileSync(path.join(REPO, `apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes/${scene}/frames.json`), 'utf-8')).frames[frameNumber - 1];
  const ego = frame.lidar.egoPose.translation;
  const dist = (t) => Math.hypot(t[0] - ego[0], t[1] - ego[1]);
  const racks = frame.annotations.filter((a) => a.category === 'static_object.bicycle_rack');
  const inRack = (name, t) => (name === 'bicycle' || name === 'motorcycle') && racks.some((r) => { const n = Math.hypot(...r.rotation); const q = [r.rotation[0] / n, -r.rotation[1] / n, -r.rotation[2] / n, -r.rotation[3] / n]; const l = rotate(q, [t[0] - r.translation[0], t[1] - r.translation[1], t[2] - r.translation[2]]); return Math.abs(l[0]) <= r.size[1] / 2 && Math.abs(l[1]) <= r.size[0] / 2 && Math.abs(l[2]) <= r.size[2] / 2; });
  const labels = frame.annotations.map((a) => { const name = NAME[a.category] || null; const scored = !!name && dist(a.translation) < RANGE[name] && a.numLidarPts + a.numRadarPts !== 0 && !inRack(name, a.translation); return { id: a.instanceToken, name, scored, t: a.translation, taken: false }; });
  const boxes = (readResults(MINI).results[frame.token] || []).map((b, index) => ({ id: `det3d:${frame.token}:${index}`, name: b.detection_name, score: b.detection_score, t: b.translation, scored: dist(b.translation) < RANGE[b.detection_name] && !inRack(b.detection_name, b.translation) }));
  const out = { found: 0, missed: 0, falseAlarm: 0, labelsNotScored: labels.filter((l) => !l.scored).length, boxesNotScored: boxes.filter((b) => !b.scored && b.score >= minScore).length, falseAlarmIds: [], foundLabelIds: [] };
  for (const b of boxes.filter((x) => x.scored).sort((x, y) => y.score - x.score)) {
    let best = null; let min = Infinity;
    for (const l of labels) { if (!l.scored || l.taken || l.name !== b.name) continue; const d = Math.hypot(l.t[0] - b.t[0], l.t[1] - b.t[1]); if (d < min) { min = d; best = l; } }
    if (best && min < threshold) { best.taken = true; if (b.score >= minScore) { out.found += 1; out.foundLabelIds.push(best.id); } }
    else if (b.score >= minScore) { out.falseAlarm += 1; out.falseAlarmIds.push(b.id); }
  }
  out.missed = labels.filter((l) => l.scored).length - out.found;
  return out;
};

(async () => {
  if (!BIG || !MINI || !NUSCENES || !fs.existsSync(BIG) || !fs.existsSync(MINI) || !fs.existsSync(path.join(NUSCENES, 'v1.0-mini'))) { console.error('give: <megvii_val.json> <megvii_val_mini4.json> <nuscenes root>'); process.exit(2); }
  const refAll = reference();
  const ref0916 = reference(SCENE);
  const ref0103 = reference('scene-0103');
  note('reference (4 scenes): labels / boxes scored, counts at 2 m and 0.30, mAP, NDS', [refAll.gt.kept, refAll.pred.kept, refAll.at03, Number(refAll.mAP.toFixed(4)), Number(refAll.NDS.toFixed(4))]);
  const browser = await launch();
  const OUTCOME = { found: '#34d399', missed: '#fb7185', falseAlarm: '#fbbf24', notScored: '#71717a' };

  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    const keys0 = await s.storageKeys();
    await s.mark();
    await s.mode('Evaluate'); await s.frame(19); await s.wait(2500); await s.parkMouse();
    const evalCalls = await s.drawCalls();
    const up = await s.upload(BIG); await s.wait(600); await s.parkMouse();
    // (step C) `ms` is the time until the dialog asks; the gap is watched until the file is on screen AND scored
    note('uploading megvii_val.json and scoring it: ms until the file was read and the dialog asks / longest gap between two frames from the hand-over until the scores are on screen (ms)', [up.ms, up.worst]);
    check('B-01 the page keeps drawing while the file is read AND scored: no gap of 100 ms or more', up.worst < 100, `${up.worst} ms`);
    let ui = await s.ui();

    // ---- the scene on screen against the reference
    const r = ref0916;
    const precision = r.at03.found / (r.at03.found + r.at03.falseAlarm); const recall = r.at03.found / (r.at03.found + r.at03.missed);
    check(`B-02 top bar: "3D megvii_val.json This scene Precision ${pct(precision)} Recall ${pct(recall)}" (the reference's counts for ${SCENE})`, ui.headline === `3D megvii_val.json This scene Precision ${pct(precision)} Recall ${pct(recall)}`, ui.headline);
    check('B-03 its tooltip says what was compared: the file, the frames, the rules, the score and the distance', /41 frames the file covers/.test(ui.headlineTitle) && /nuScenes detection rules/.test(ui.headlineTitle) && /score ≥ 0\.30/.test(ui.headlineTitle) && /centre < 2 m/.test(ui.headlineTitle), ui.headlineTitle);
    check(`B-04 panel: ${num(r.at03.found)} of ${num(r.at03.found + r.at03.falseAlarm)} model boxes matched · ${num(r.at03.found)} of ${num(r.gt.kept)} labels in 41 frames found`, ui.scene && ui.scene.PRECISION[0] === pct(precision) && ui.scene.PRECISION[1] === `${num(r.at03.found)} of ${num(r.at03.found + r.at03.falseAlarm)} model boxes matched a label` && ui.scene.RECALL[0] === pct(recall) && ui.scene.RECALL[1] === `${num(r.at03.found)} of ${num(r.gt.kept)} labels in 41 frames were found`, ui.scene);
    check(`B-05 mAP ${r.mAP.toFixed(3)} by the official rule, and ${r.mAP_classesWithGt.toFixed(3)} over the ${r.classesWithGt} classes labelled here as the secondary number`, ui.scene.MAP[0] === r.mAP.toFixed(3) && ui.scene.MAP[1] === `${r.mAP_classesWithGt.toFixed(3)} over the ${r.classesWithGt} classes labelled here`, ui.scene.MAP);
    check(`B-06 NDS ${r.NDS.toFixed(3)} and the five errors (ATE ${r.mATE.toFixed(3)} · ASE ${r.mASE.toFixed(3)} · AOE ${r.mAOE.toFixed(3)} · AVE ${r.mAVE.toFixed(3)} · AAE ${r.mAAE.toFixed(3)})`, ui.scene.NDS[0] === r.NDS.toFixed(3) && ui.scene.NDS[1] === `ATE ${r.mATE.toFixed(3)} · ASE ${r.mASE.toFixed(3)} · AOE ${r.mAOE.toFixed(3)} · AVE ${r.mAVE.toFixed(3)} · AAE ${r.mAAE.toFixed(3)}`, ui.scene.NDS);
    const labelled = Object.entries(r.perClass).filter(([, c]) => c.npos > 0);
    const expectedRows = labelled.map(([name, c]) => `${name} ${c.meanAp.toFixed(3)} ${c.ate.toFixed(2)} m ${c.ase.toFixed(2)} ${c.aoe === null ? '—' : c.aoe.toFixed(2)} ${num(c.npos)}`);
    check(`B-07 AP by class: the ${labelled.length} labelled classes, AP to three decimals, centre / size / heading error, label count — all the reference's`, JSON.stringify(ui.classRows) === JSON.stringify(expectedRows), ui.classRows);
    const unlabelled = Object.entries(r.perClass).filter(([, c]) => c.npos === 0).map(([name]) => name);
    check('B-08 the classes with no scored label here are named, with why mAP is below every bar', ui.unlabelled === `No scored label in this scene: ${unlabelled.join(', ')}. The benchmark counts each as AP 0, which is why mAP is below every bar above.`, ui.unlabelled);
    check('B-09 conditions line: file · 3D boxes · score ≥ 0.30 · centre < 2 m', ui.conditions === 'megvii_val.json · 3D boxes · score ≥ 0.30 · centre < 2 m', ui.conditions);

    // ---- the whole file and each scene
    const a = refAll;
    const filePrecision = a.at03.found / (a.at03.found + a.at03.falseAlarm); const fileRecall = a.at03.found / (a.at03.found + a.at03.missed);
    check(`B-10 "Scenes in this file": Precision ${pct(filePrecision)} · Recall ${pct(fileRecall)} · mAP ${a.mAP.toFixed(3)} · NDS ${a.NDS.toFixed(3)} · 162 frames`, new RegExp(`^Precision ${pct(filePrecision)}\\s*·\\s*Recall ${pct(fileRecall)}\\s*·\\s*mAP ${a.mAP.toFixed(3)}\\s*·\\s*NDS ${a.NDS.toFixed(3)}\\s*162 frames$`).test(ui.fileScores), ui.fileScores);
    const perScene = {}; for (const name of ['scene-0103', 'scene-0553', 'scene-0796', SCENE]) perScene[name] = name === SCENE ? ref0916 : name === 'scene-0103' ? ref0103 : reference(name);
    // (step C) each row carries the scene's split after its name: the four validation scenes "val", the other six "train"
    const sceneRows = Object.entries(perScene).map(([name, x]) => `${name} val ${pct(x.at03.found / (x.at03.found + x.at03.missed))} ${num(x.at03.found)}/${num(x.gt.kept)}`);
    check('B-11 one row per scene: its split, recall and labels found, the reference\'s for each of the four; the other six "train … not in the file"', JSON.stringify(ui.scenes.filter((x) => !/not in the file/.test(x))) === JSON.stringify(sceneRows) && ui.scenes.filter((x) => /^scene-\d+ train not in the file$/.test(x)).length === 6, ui.scenes);
    check('B-12 no text on the screen calls any of this "performance" or "accuracy of the model"', !/performance|accuracy of the model/i.test(await s.text('body', 30000)));

    // ---- the frame on screen, counted independently
    const f = frameCounts(SCENE, 19, 2, 0.3);
    note('frame 19, counted in the script: found / missed / false alarms / labels not scored / shown boxes not scored', [f.found, f.missed, f.falseAlarm, f.labelsNotScored, f.boxesNotScored]);
    check(`B-13 frame 19: ${f.missed} missed · ${f.falseAlarm} false alarms · ${f.found} found · ${f.labelsNotScored + f.boxesNotScored} not scored — panel, list chips and list rows agree`, ui.frameCounts === `Frame 19 ${f.missed} ${f.falseAlarm} ${f.found} ${f.labelsNotScored + f.boxesNotScored}` && JSON.stringify(ui.kinds) === JSON.stringify([`+Missed: ${f.missed}`, `+False alarm: ${f.falseAlarm}`, `+Found: ${f.found}`, `+Not scored: ${f.labelsNotScored + f.boxesNotScored}`]) && ui.rows.length === f.missed + f.falseAlarm + f.found + f.labelsNotScored + f.boxesNotScored, { frame: ui.frameCounts, kinds: ui.kinds, rows: ui.rows.length });
    const kindsInOrder = ui.rows.map((x) => x.kind); const firstOf = (k) => kindsInOrder.indexOf(k); const lastOf = (k) => kindsInOrder.lastIndexOf(k);
    check('B-14 list order: missed, then false alarms, then found, then not scored', lastOf('missed') < firstOf('false-alarm') && lastOf('false-alarm') < firstOf('found') && lastOf('found') < firstOf('not-scored'), [firstOf('missed'), firstOf('false-alarm'), firstOf('found'), firstOf('not-scored')]);
    check('B-15 the false-alarm rows are exactly the model boxes the script found no label for', JSON.stringify(ui.rows.filter((x) => x.kind === 'false-alarm').map((x) => x.id).sort()) === JSON.stringify([...f.falseAlarmIds].sort()), ui.rows.filter((x) => x.kind === 'false-alarm').map((x) => x.text));
    check('B-16 the found rows are exactly the labels the script matched', JSON.stringify(ui.rows.filter((x) => x.kind === 'found').map((x) => x.id).sort()) === JSON.stringify([...f.foundLabelIds].sort()));
    check('B-17 filter bar: MATCH WITHIN 0.5 | 1 | 2 | 4 with 2 chosen; no IoU choice, no Sample check; "79/79 results"', JSON.stringify(ui.match) === JSON.stringify(['-0.5', '-1', '+2', '-4']) && !/IOU|IoU|Sample/.test(ui.bar.text) && new RegExp(`${ui.rows.length}/${ui.rows.length} results`).test(ui.bar.text), { match: ui.match, bar: ui.bar.text.slice(-40) });

    // ---- the 3D view: whose box by the line, what became of it by the colour
    const exp19 = expectedBoxes(MINI, SCENE, 19, 0.3);
    const wires = await s.compareWires(exp19);
    check(`B-18 3D view: the ${exp19.length} model boxes are still one dashed object at the file's positions, now in outcome colours: ${f.found} green, ${f.falseAlarm} amber, ${f.boxesNotScored} grey`, wires.ok && wires.byColor[OUTCOME.found] === f.found && wires.byColor[OUTCOME.falseAlarm] === f.falseAlarm && (wires.byColor[OUTCOME.notScored] || 0) === f.boxesNotScored, wires.byColor);
    const labels = await s.labels();
    check(`B-19 the labels are solid, in the colour of what the file made of them: ${f.found} green, ${f.missed} rose, ${f.labelsNotScored} grey`, labels.colors[OUTCOME.found] === f.found && labels.colors[OUTCOME.missed] === f.missed && labels.colors[OUTCOME.notScored] === f.labelsNotScored, labels.colors);
    check('B-20 legend: label found / missed / not scored · model: matched / false alarm', one(ui.legend3d) === 'label found missed not scored model: matched false alarm', ui.legend3d);
    check('B-21 draw calls: +1 with the scored boxes on screen', (await s.drawCalls()) === evalCalls + 1, `${evalCalls} → ${await s.drawCalls()}`);
    const bars = await s.page.evaluate(() => [...document.querySelectorAll('section[aria-label="Frames"] button[aria-label^="Frame "]')].map((b) => b.getAttribute('aria-label')));
    const f1 = frameCounts(SCENE, 1, 2, 0.3);
    check(`B-22 timeline: the labels each frame missed (frame 1: ${f1.missed}, frame 19: ${f.missed}), as for the 2D model`, new RegExp(`^Frame 1: ${f1.missed} missed`).test(bars[0]) && new RegExp(`^Frame 19: ${f.missed} missed`).test(bars[18]), [bars[0], bars[18]]);
    await s.shot('b_01_scored_frame19_1536');

    // ---- a false alarm: why, and what the photo shows there
    await s.page.locator(`${SEL.list} li[data-kind="false-alarm"]`).first().click(); await s.wait(1300); await s.parkMouse(); ui = await s.ui();
    const fa = ui.rows.find((x) => x.selected);
    check('B-23 a false alarm selected: the panel says which box and the one fact behind it (how far the nearest free label of its class is)', /^False alarm model box: \w+ · \d+ m · score 0\.\d\d$/.test(ui.selected) && /^no free label of its class within 2 m of its centre — (the nearest free \w+ label is [\d.]+ m away|no \w+ label was free in this frame)$/.test(ui.selectedDetail), `${ui.selected} | ${ui.selectedDetail}`);
    const cam = one(await s.text(SEL.camera, 300));
    const marker = await s.page.evaluate(() => document.querySelectorAll('section[aria-label="Camera thumbnails"] button[aria-label$="sees the selected box"]').length);
    check('B-24 the photo goes to a camera that sees that model box and draws it as a projected 3D box', /3D box projected/.test(cam) && marker >= 1 && !/outside/.test(cam), `${cam.slice(0, 80)} · thumbnails that see it: ${marker}`);
    let m = await s.model();
    check('B-25 3D view: the selected model box is white; draw calls +2', m.highlight !== null && m.highlight.colors.every((c) => c > 0.99) && (await s.drawCalls()) === evalCalls + 2, await s.drawCalls());
    await s.shot('b_02_false_alarm_selected_1536');

    // ---- a found pair is ONE result
    await s.page.locator(`${SEL.list} li[data-kind="found"]`).first().click(); await s.wait(1200); await s.parkMouse(); ui = await s.ui(); m = await s.model();
    const found = ui.rows.find((x) => x.selected);
    check('B-26 a found row selected: the panel gives the box\'s score, its centre distance and the errors that could be measured', /^Found \w+ · \d+ m · score 0\.\d\d$/.test(ui.selected) && /^a model box scoring 0\.\d\d has its centre [\d.]+ m from the label’s \(limit 2 m\) · size 1 − IoU 0\.\d\d · heading [\d.]+ rad off/.test(ui.selectedDetail), `${ui.selected} | ${ui.selectedDetail}`);
    check('B-27 both boxes of the pair are highlighted: the label (white, solid) and the model box that found it (white, dashed)', m.highlight !== null && (await s.labels()).colors['#ffffff'] === 1, (await s.labels()).colors);
    check('B-27b the whole sentence is on screen (five measurements take three lines), and no note next to the scores is cut', (await s.page.evaluate(CLIPPED)).length === 0, await s.page.evaluate(CLIPPED));
    await s.shot('b_03_found_pair_selected_1536');
    await s.page.keyboard.press('j'); await s.wait(500);
    check('B-28 J goes to the next row of the list', (await s.ui()).rows.findIndex((x) => x.selected) === ui.rows.findIndex((x) => x.selected) + 1);
    await s.page.keyboard.press('Escape'); await s.wait(500); ui = await s.ui();
    check('B-29 Esc deselects', ui.selected === 'No result selected' && ui.rows.every((x) => !x.selected), ui.selected);
    note('the found row that was selected', found && found.text);

    // ---- Show only
    await s.page.locator(`${SEL.list} [aria-label="Outcomes to show"] button[aria-label^="False alarm"]`).click(); await s.wait(700); ui = await s.ui();
    const faOnly = await s.compareWires(exp19.filter((b) => f.falseAlarmIds.includes(b.id)));
    check(`B-30 "Show only" false alarms: the list has the ${f.falseAlarm} rows and the 3D view only those model boxes; the labels stay`, ui.rows.length === f.falseAlarm && ui.rows.every((x) => x.kind === 'false-alarm') && faOnly.ok && faOnly.boxes === f.falseAlarm && (await s.labels()).count === 72, { rows: ui.rows.length, boxes: faOnly.boxes, labels: (await s.labels()).count });
    check('B-31 the numbers do not move with it', ui.scene.PRECISION[0] === pct(precision) && ui.scene.MAP[0] === r.mAP.toFixed(3) && ui.frameCounts === `Frame 19 ${f.missed} ${f.falseAlarm} ${f.found} ${f.labelsNotScored + f.boxesNotScored}`, ui.frameCounts);
    await s.shot('b_04_show_only_false_alarms_1536');
    await s.page.locator(`${SEL.list} [aria-label="Outcomes to show"] button[aria-label^="False alarm"]`).click(); await s.wait(500);

    // ---- the minimum score moves the counts, not AP
    await s.setScore(0.1); ui = await s.ui();
    const p01 = r.at01.found / (r.at01.found + r.at01.falseAlarm); const r01 = r.at01.found / (r.at01.found + r.at01.missed);
    check(`B-32 MIN SCORE 0.10: the reference's counts at 0.10 (Precision ${pct(p01)}, Recall ${pct(r01)}, ${num(r.at01.found)} found)`, ui.scene.PRECISION[0] === pct(p01) && ui.scene.RECALL[0] === pct(r01) && ui.scene.RECALL[1] === `${num(r.at01.found)} of ${num(r.gt.kept)} labels in 41 frames were found`, ui.scene);
    check('B-33 mAP, NDS and the AP of every class did not move (they use every score in the file)', ui.scene.MAP[0] === r.mAP.toFixed(3) && ui.scene.NDS[0] === r.NDS.toFixed(3) && JSON.stringify(ui.classRows) === JSON.stringify(expectedRows), ui.scene.MAP);
    const f01 = frameCounts(SCENE, 19, 2, 0.1);
    check(`B-34 frame 19 at 0.10: ${f01.missed} missed · ${f01.falseAlarm} false alarms · ${f01.found} found`, new RegExp(`^Frame 19 ${f01.missed} ${f01.falseAlarm} ${f01.found} `).test(ui.frameCounts), ui.frameCounts);
    await s.page.locator('button', { hasText: /^Reset filters$/ }).click(); await s.wait(600);

    // ---- the match distance moves the counts and the colours, not AP
    await s.page.locator('[aria-label="Match within (metres)"] button', { hasText: /^0\.5$/ }).click(); await s.wait(900); ui = await s.ui();
    const fHalf = frameCounts(SCENE, 19, 0.5, 0.3);
    check(`B-35 MATCH WITHIN 0.5 m, frame 19: ${fHalf.missed} missed · ${fHalf.falseAlarm} false alarms · ${fHalf.found} found (counted in the script); conditions say "centre < 0.5 m"`, new RegExp(`^Frame 19 ${fHalf.missed} ${fHalf.falseAlarm} ${fHalf.found} `).test(ui.frameCounts) && /centre < 0\.5 m$/.test(ui.conditions), `${ui.frameCounts} | ${ui.conditions}`);
    check('B-36 a tighter distance finds fewer: recall is lower than at 2 m; mAP and NDS are the same', Number(ui.scene.RECALL[0].replace('%', '')) < Math.round(recall * 100) && ui.scene.MAP[0] === r.mAP.toFixed(3) && ui.scene.NDS[0] === r.NDS.toFixed(3), ui.scene.RECALL);
    await s.shot('b_05_match_within_half_metre_1536');
    await s.page.locator('button', { hasText: /^Reset filters$/ }).click(); await s.wait(700); ui = await s.ui();
    check('B-37 "Reset filters": 0.30 and 2 m again, the first numbers again', ui.slider.value === '0.3' && JSON.stringify(ui.match) === JSON.stringify(['-0.5', '-1', '+2', '-4']) && ui.scene.PRECISION[0] === pct(precision), { slider: ui.slider.value, match: ui.match });

    // ---- class chips narrow the list and the view, never the scores
    await s.classChip('pedestrian').click(); await s.wait(700); ui = await s.ui();
    check('B-38 chip "pedestrian": only pedestrian rows; the scores say "all classes — not filtered" in amber and stay as they were', ui.rows.length > 0 && ui.rows.every((x) => /^pedestrian /.test(x.text)) && /all classes — not filtered$/.test(ui.scene.scope) && ui.scene.scopeAmber && ui.scene.PRECISION[0] === pct(precision), ui.scene.scope);
    await s.page.locator('button', { hasText: /^Reset filters$/ }).click(); await s.wait(600);

    // ---- another scene, and a scene the file does not cover
    await s.scene('scene-0103'); await s.parkMouse(); ui = await s.ui();
    const x = ref0103; const px = x.at03.found / (x.at03.found + x.at03.falseAlarm); const rx = x.at03.found / (x.at03.found + x.at03.missed);
    check(`B-39 scene-0103: Precision ${pct(px)} Recall ${pct(rx)}, mAP ${x.mAP.toFixed(3)}, NDS ${x.NDS.toFixed(3)} — the reference's`, ui.headline === `3D megvii_val.json This scene Precision ${pct(px)} Recall ${pct(rx)}` && ui.scene.MAP[0] === x.mAP.toFixed(3) && ui.scene.NDS[0] === x.NDS.toFixed(3), `${ui.headline} | ${ui.scene.MAP[0]} | ${ui.scene.NDS[0]}`);
    await s.page.locator('button[aria-label^="Scene:"]').click(); await s.wait(500);
    const picker = one(await s.text('[aria-label="Scenes"]', 1500));
    check('B-40 scene list: recall per scene (the uploaded file\'s), "not in file" for the others', /Recall/i.test(picker) && new RegExp(`scene-0916.*${pct(recall)}`).test(picker) && /scene-0061.*not in file/.test(picker), picker.slice(0, 200));
    await s.page.keyboard.press('Escape'); await s.wait(300);
    await s.scene('scene-0061'); await s.parkMouse(); ui = await s.ui();
    check('B-41 a scene the file does not cover: "not in the file" in the bar, the list and the panel; no colours, no legend, no model boxes', ui.headline === '3D megvii_val.json This scene not in the file' && ui.listEmpty === 'The result file has no entry for this frame.' && /this scene is not in the file/.test(ui.panelHead) && ui.scene === null && (await s.model()).objects === 0 && !/matched/.test(ui.legend3d || ''), { headline: ui.headline, head: ui.panelHead });
    await s.scene(SCENE); await s.frame(19); await s.wait(1800); await s.parkMouse();

    // ---- the 2D evaluation is untouched
    await s.openMenu(); ui = await s.ui();
    check('B-42 the menu is headed "Model to score"', /^MODEL TO SCORE /i.test(ui.menu.text), ui.menu.text.slice(0, 40));
    await s.menuItem('yolov8n').click(); await s.wait(2000); await s.parkMouse(); ui = await s.ui();
    check('B-43 back on yolov8n: "Report yolov8n This scene Precision 77% Recall 68%", score 0.25, the IoU choice and Sample check; nothing of the 3D results in the scene', /Report yolov8n This scene Precision 77% Recall 68%$/.test(ui.header) && ui.slider.value === '0.25' && /IOU/i.test(ui.bar.text) && /Sample check/.test(ui.bar.text) && ui.match === null && (await s.model()).objects === 0 && (await s.drawCalls()) === evalCalls, ui.header.slice(-60));
    check('B-44 the same canvas throughout; no new key in localStorage or sessionStorage', (await s.sameCanvas()) && JSON.stringify(keys0) === JSON.stringify(await s.storageKeys()), await s.storageKeys());
    check('B-45 no error in the browser console in the whole run', s.errors.length === 0, s.errors.slice(0, 3));
    await s.context.close();
  }

  // ------------------------------------------------------------------ the narrow widths
  for (const [w, h] of [[1280, 720], [1024, 768]]) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.load(); await s.mode('Evaluate'); await s.frame(19); await s.wait(2200);
    await s.upload(MINI); await s.wait(600);
    await s.page.locator(`${SEL.list} li[data-kind="false-alarm"]`).first().click(); await s.wait(1200); await s.parkMouse();
    const ui = await s.ui();
    check(`B-${w} one-line top bar (44 px) and filter bar (40 px), no sideways or page scroll`, ui.headerHeight === 44 && ui.bar.height === 40 && !ui.sideScroll && !ui.pageScroll, { header: ui.headerHeight, bar: ui.bar.height, side: ui.sideScroll, page: ui.pageScroll });
    check(`B-${w} no cut text in the top bar, the list or the panel; the list title is one line`, ui.cut.header.length === 0 && ui.cut.list.length === 0 && ui.cut.details.length === 0 && ui.listHeadHeight === 32, ui.cut);
    const legend = await s.page.evaluate(() => { const view = document.querySelector('section[aria-label="3D view"]'); const host = view.querySelector('canvas').closest('.relative').getBoundingClientRect(); const box = view.querySelector('[data-part="scored-legend"]').parentElement.getBoundingClientRect(); const tag = view.querySelector('span.absolute').getBoundingClientRect(); const reset = (view.querySelector('[data-part="moment-bridge"]') || view.querySelector('[data-part="reset-view"]')).getBoundingClientRect(); /* (F14 follow-up) the corner's leftmost button: the moment bridge where there is one */ return { inside: box.right <= host.right && box.left >= host.left, height: Math.round(box.height), tagClearOfReset: tag.right < reset.left, view: Math.round(host.width) }; });
    check(`B-${w} 3D view: the legend is inside the view (it may take two lines) and the name tag does not run into "Reset view"`, legend.inside && legend.tagClearOfReset && legend.height <= 40, legend);
    await s.shot(`b_06_false_alarm_selected_${w}`);
    await s.page.locator(`${SEL.list} li[data-kind="found"]`).first().click(); await s.wait(1200); await s.parkMouse();
    check(`B-${w} a found pair selected: its whole sentence is on screen, and the notes next to the scores wrap instead of being cut`, (await s.page.evaluate(CLIPPED)).length === 0, await s.page.evaluate(CLIPPED));
    await s.shot(`b_07_found_pair_selected_${w}`);
    await s.context.close();
  }

  await browser.close();
  process.exit(finish('b') > 0 ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
