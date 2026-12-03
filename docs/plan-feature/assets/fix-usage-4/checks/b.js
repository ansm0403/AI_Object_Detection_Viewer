// #28 — practice, answers revealed: they stay revealed across the editor, and the top view shows
// how far the box on screen (dragged too) is from the real label. Production build on :3100.
//   usage: node b.js <repoRoot> <outDir>
const { launch, open, INIT, bind, check, finish, rawScene, SCENE } = require('../../F11/checks/lib11');

const WINDOWS = [[1536, 700], [1400, 700], [1280, 720], [1152, 720], [1024, 768]];
const EDIT_KEY = 'ai-detection-viewer.box-edits';

const READ = () => {
  const clean = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null);
  const q = (sel) => document.querySelector(sel);
  const R = (el) => (el ? el.getBoundingClientRect() : null);
  const line = q('[data-part="closeness-line"]');
  const top = q('svg[aria-label="Top view of the frame"]');
  const root = top ? top.parentElement : null;
  const compass = root ? root.querySelector('[data-part="compass"]') : null;
  const name = root ? [...root.querySelectorAll('span')].find((s) => /^top view/i.test(clean(s) || '')) : null;
  const hits = (a, b) => !!a && !!b && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
  const reveal = [...document.querySelectorAll('button')].find((b) => /^(Reveal|Hide) answers$/.test(b.innerText.trim()));
  const lr = R(line); const rr = R(root);
  return {
    line: clean(line),
    lineTitle: line ? line.getAttribute('title') : null,
    tones: line ? [...line.querySelectorAll('[data-measure]')].map((m) => { const b = m.querySelector('.font-semibold'); return `${m.getAttribute('data-measure')}:${/emerald/.test(b.className) ? 'closer' : /rose/.test(b.className) ? 'further' : 'same'}`; }) : null,
    lineInside: !!lr && !!rr && lr.left >= rr.left && lr.right <= rr.right && lr.top >= rr.top,
    lineCut: line ? line.scrollWidth > line.clientWidth + 1 : null,
    lineOverCompass: hits(lr, R(compass)),
    lineOverName: hits(lr, R(name)),
    lineWidth: lr ? Math.round(lr.width) : null,
    topWidth: rr ? Math.round(rr.width) : null,
    reveal: reveal ? reveal.innerText.trim() : null,
    pressed: reveal ? reveal.getAttribute('aria-pressed') : null,
    table: clean(q('[data-part="closeness"]')),
    editing: !!q('section[aria-label="Top view"]'),
    selected: (() => { const r = q('section[aria-label="Objects"] li[data-selected="true"] span.font-mono'); return r ? r.getAttribute('title') : null; })(),
  };
};

(async () => {
  const browser = await launch();
  const frames = rawScene(SCENE).frames;
  // the REAL label's centre, from the shipped file (independent of the app)
  const realCentre = (frameToken, id) => frames.find((f) => f.token === frameToken).annotations.find((a) => a.instanceToken === id).translation;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const centreOf = (line) => { const m = /centre (?:([\d.]+) → )?([\d.]+) m/.exec(line || ''); return m ? { from: m[1] ? Number(m[1]) : null, to: Number(m[2]) } : null; };

  // ======================================================================== the flow, 1536×700
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    const read = () => s.page.evaluate(READ);
    const reveal = () => s.page.locator('button', { hasText: /^(Reveal|Hide) answers$/ });
    // real data first: no line ever
    await s.edit('7a770e');
    let r = await read();
    check('B-01 real annotations: the editor shows no distance line', r.editing && r.line === null, r);
    await s.page.keyboard.press('Escape'); await s.wait(1200);

    await s.practiceBtn().click(); await s.wait(3000);
    // the planted position error of frame 1
    const plantedTitle = await s.page.evaluate(() => null);
    await reveal().click(); await s.wait(400);
    const planted = await s.page.evaluate(() => [...document.querySelectorAll('section[aria-label="Details"] ul li button')].map((b) => ({ id: b.querySelector('.font-mono') && b.querySelector('.font-mono').innerText, text: b.innerText.replace(/\s+/g, ' ').trim(), title: b.getAttribute('title') })).filter((x) => x.id));
    const pos = planted.find((p) => / position$/.test(p.text));
    await reveal().click(); await s.wait(400);
    r = await read();
    check('B-02 practice, answers hidden: "Reveal answers", no table', r.reveal === 'Reveal answers' && r.table === null, r);
    // editor with the answers hidden: no line
    await s.row(pos.id).click(); await s.wait(800); await s.page.keyboard.press('e'); await s.wait(2200);
    r = await read();
    check('B-03 answers hidden: the editor shows no distance line (the answer key is not given away)', r.editing && r.line === null, r.line);
    await s.page.keyboard.press('Escape'); await s.wait(1200);
    // reveal, then edit
    await reveal().click(); await s.wait(400);
    await s.page.keyboard.press('e'); await s.wait(2200);
    r = await read();
    const planted13 = /moved ([\d.]+) m/.exec(pos.title)[1];
    const c0 = centreOf(r.line);
    check(`B-04 answers revealed → the editor shows "To the real label · centre a → a m · …" for ${pos.id} (a = the planted "moved ${planted13} m")`, /^To the real label · centre [\d.]+ → [\d.]+ m · size [\d.]+ m · heading [\d.]+°$/.test(r.line) && c0 && c0.from === c0.to && Math.abs(c0.from - Number(planted13)) < 0.051, r.line);
    check('B-05 the tooltip says what "a → b" means', /practice set had it a away; with your edit it is b/.test(r.lineTitle), r.lineTitle);
    await s.shot('b_1536_line_unedited');
    // one arrow: the stored edit, and the line's "after" = distance of the STORED centre to the real label (from the file)
    await s.page.keyboard.press('ArrowUp'); await s.wait(900);
    r = await read();
    const edits = await s.page.evaluate((k) => JSON.parse(localStorage.getItem(k)).state.edits['nuscenes-practice'], EDIT_KEY);
    const edit = Object.values(edits)[0];
    const expected = dist(edit.translation, realCentre(edit.frameId, edit.objectId));
    const c1 = centreOf(r.line);
    check('B-06 after one ↑: "after" equals the distance from the stored centre to the real label, computed from the shipped file', c1 && Math.abs(c1.to - expected) < 0.006 && c1.from === c0.from, { line: r.line, expected: expected.toFixed(4) });
    // drag: the line follows before anything is stored
    const box = await s.page.locator('section[aria-label="Top view"] svg[aria-label="Top view of the frame"] [data-part="box"]').boundingBox();
    const storedBefore = JSON.stringify(edits);
    await s.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await s.page.mouse.down();
    await s.page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 25, { steps: 6 });
    await s.wait(400);
    const during = await read();
    const storedDuring = JSON.stringify(await s.page.evaluate((k) => JSON.parse(localStorage.getItem(k)).state.edits['nuscenes-practice'], EDIT_KEY));
    check('B-07 while dragging: the centre number changes and nothing is stored yet', centreOf(during.line).to !== c1.to && storedDuring === storedBefore, { before: c1.to, during: centreOf(during.line).to });
    await s.page.mouse.up(); await s.wait(800);
    r = await read();
    const edit2 = Object.values(await s.page.evaluate((k) => JSON.parse(localStorage.getItem(k)).state.edits['nuscenes-practice'], EDIT_KEY))[0];
    check('B-08 after the release: the line equals the stored box\'s distance (file)', Math.abs(centreOf(r.line).to - dist(edit2.translation, realCentre(edit2.frameId, edit2.objectId))) < 0.006, r.line);
    // tone: drag it right onto the real label by typing? Use undo to the start, and compare tone after a move AWAY
    const toneOf = (rr) => rr.tones.find((t) => t.startsWith('centre:')).split(':')[1];
    const cNow = centreOf(r.line);
    check('B-09 the centre is tinted against the practice set: closer → green, further → rose, same → plain', toneOf(r) === (cNow.to < cNow.from ? 'closer' : cNow.to > cNow.from ? 'further' : 'same'), { line: r.line, tones: r.tones });
    await s.shot('b_1536_line_dragged');
    // leave the editor: the answers are STILL revealed (the finding)
    await s.page.keyboard.press('Escape'); await s.wait(1300);
    r = await read();
    check('B-10 back in review: "Hide answers" (still revealed) and the table is on screen without pressing anything', r.reveal === 'Hide answers' && r.pressed === 'true' && /YOUR EDITS · DISTANCE TO THE REAL LABEL/.test(r.table || ''), r);
    check('B-11 the table and the line agree', (r.table || '').includes(`${cNow.from.toFixed(2)} → ${cNow.to.toFixed(2)}`), { table: r.table, line: cNow });
    await s.shot('b_1536_review_still_revealed');
    // a second visit
    await s.page.keyboard.press('e'); await s.wait(2200); await s.page.keyboard.press('ArrowLeft'); await s.wait(900); await s.page.keyboard.press('Escape'); await s.wait(1300);
    r = await read();
    check('B-12 after a second visit to the editor: still revealed', r.reveal === 'Hide answers' && r.table !== null, r.reveal);
    // another box of the same frame: still revealed; its line in the editor
    await s.row(planted.find((p) => p.id !== pos.id).id).click(); await s.wait(800);
    check('B-13 another box selected: still revealed', (await read()).reveal === 'Hide answers');
    await s.page.keyboard.press('e'); await s.wait(2200);
    r = await read();
    check('B-14 the editor on another box: the line is that box\'s', r.line !== null && r.line !== during.line, r.line);
    await s.page.keyboard.press('Escape'); await s.wait(1200);
    // Hide answers: the editor has no line
    await reveal().click(); await s.wait(400);
    await s.page.keyboard.press('e'); await s.wait(2200);
    check('B-15 Hide answers → the editor shows no line', (await read()).line === null);
    await s.page.keyboard.press('Escape'); await s.wait(1200);
    // a double click on Reveal: two toggles, state and screen agree
    await reveal().dblclick(); await s.wait(600);
    r = await read();
    check('B-16 a double click on "Reveal answers": two toggles — hidden again, and the button says so', r.reveal === 'Reveal answers' && r.pressed === 'false' && r.table === null, r);
    // another frame hides them (as before)
    await reveal().click(); await s.wait(400);
    await s.frame(2); await s.wait(1500);
    r = await read();
    check('B-17 another frame: hidden again (as before)', r.reveal === 'Reveal answers' && r.table === null, r.reveal);
    await s.frame(1); await s.wait(1500);
    check('B-18 back to the first frame: still hidden (the reveal belongs to a visit of a frame)', (await read()).reveal === 'Reveal answers');
    // N / P across frames in the editor: the answers do not follow
    // leaving practice and coming back: hidden
    await reveal().click(); await s.wait(400);
    await s.practiceBtn().click(); await s.wait(3000);
    await s.practiceBtn().click(); await s.wait(3000);
    check('B-19 practice off and on again on the same frame: hidden', (await read()).reveal === 'Reveal answers');
    check('B-20 no page errors', s.errors.length === 0, s.errors);
    await s.page.context().close();
  }

  // ======================================================================== widths
  for (const [w, h] of WINDOWS) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.load();
    const read = () => s.page.evaluate(READ);
    await s.practiceBtn().click(); await s.wait(3000);
    await s.page.locator('button', { hasText: /^Reveal answers$/ }).click(); await s.wait(400);
    await s.page.locator('section[aria-label="Details"] ul li button').first().click(); await s.wait(900);
    await s.page.keyboard.press('e'); await s.wait(2200);
    for (const view of ['focus', 'split']) {
      const r = await read();
      const named = r.topWidth >= 420;
      check(`B-W ${w}x${h} ${view} (top view ${r.topWidth} px): ${named ? 'long' : 'short'} form, inside the view, not cut, clear of the name tag and of "front of the car"`,
        r.line !== null && /^(To the real label|Real label) · /.test(r.line) && (named === r.line.startsWith('To the real label')) && r.lineInside && r.lineCut === false && !r.lineOverCompass && !r.lineOverName,
        { line: r.line, width: r.lineWidth, inside: r.lineInside, cut: r.lineCut, compass: r.lineOverCompass, name: r.lineOverName });
      if (w === 1536 || w === 1024 || w === 1152) await s.shot(`b_${w}_${view}`);
      await s.page.keyboard.press('v'); await s.wait(2200);
    }
    check(`B-W ${w}x${h} no page errors`, s.errors.length === 0, s.errors);
    await s.page.context().close();
  }

  await browser.close();
  process.exit(finish('b') > 0 ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
