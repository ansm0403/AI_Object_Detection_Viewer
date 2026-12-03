// REPRO, not a check: the four box-editing findings (#24, #28, #25, #26) on the running app,
// state by state and window by window, BEFORE anything is changed. Prints what the screen says.
//   usage: node repro.js <repoRoot> <outDir> [24|28|25|26 ...]
const { launch, open, INIT, bind, rawScene, SCENE, path, OUT } = require('../../F11/checks/lib11');

const WINDOWS = [[1536, 700], [1280, 720], [1024, 768]];
const only = process.argv.slice(4);
const wants = (n) => only.length === 0 || only.includes(String(n));
const log = (label, value) => console.log(`${label}  ${typeof value === 'string' ? value : JSON.stringify(value)}`);

const yawOf = (q) => Math.atan2(2 * (q[0] * q[3] + q[1] * q[2]), 1 - 2 * (q[2] * q[2] + q[3] * q[3]));
const deg = (r) => (r * 180) / Math.PI;
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

/** What the review / edit screen says about verdicts and edits. */
const READ = () => {
  const clean = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null);
  const q = (sel, root = document) => root.querySelector(sel);
  const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { left: Math.round(b.left), top: Math.round(b.top), right: Math.round(b.right), bottom: Math.round(b.bottom), width: Math.round(b.width), height: Math.round(b.height) }; };
  const header = q('header');
  const progress = q('[role="progressbar"][aria-label="Review progress"]');
  const bar = progress ? progress.parentElement : null;
  const details = q('section[aria-label="Details"]');
  const scroller = details ? [...details.querySelectorAll('div')].find((d) => /overflow-y-auto/.test(d.className)) : null;
  const selectedRow = q('section[aria-label="Objects"] li[data-selected="true"]');
  const walk = q('[data-part="rejected-walk"]');
  const editBar = walk ? walk.parentElement.parentElement : (q('button[aria-label="Done"]') ? q('button[aria-label="Done"]').parentElement.parentElement : null);
  // room in the edit bar: from the end of what is on its left to the start of the button group
  let editBarRoom = null;
  if (editBar) {
    const group = editBar.lastElementChild; const kids = [...editBar.children].filter((k) => k !== group && k.getBoundingClientRect().width > 0);
    const leftEnd = Math.max(...kids.map((k) => k.getBoundingClientRect().right));
    editBarRoom = Math.round(group.getBoundingClientRect().left - leftEnd);
  }
  // room in the top bar: the widest gap between two neighbours on its single line
  const headerKids = header ? [...header.children].filter((k) => k.getBoundingClientRect().width > 0) : [];
  return {
    progress: clean(bar),
    progressShown: bar ? [...bar.children].filter((c) => c.getBoundingClientRect().width > 0).map(clean) : null,
    progressTitle: bar ? bar.getAttribute('title') : null,
    headerHeight: header ? Math.round(header.getBoundingClientRect().height) : null,
    headerKids: headerKids.map((k) => [Math.round(k.getBoundingClientRect().left), Math.round(k.getBoundingClientRect().right)]),
    row: clean(selectedRow),
    rowMarks: selectedRow ? [...selectedRow.querySelectorAll('[title], [aria-label]')].map((e) => e.getAttribute('aria-label') || e.getAttribute('title')).slice(0, 6) : null,
    editorOpen: !!q('section[aria-label="Top view"]'),
    walk: clean(walk),
    editBar: clean(editBar),
    editBarRoom,
    panelTitle: details ? clean(details.querySelector('h2')) : null,
    panelVerdict: clean(q('[data-part="verdict"]')),
    panelChange: clean(q('[data-part="change"]')),
    controls: details && !q('section[aria-label="Top view"]') ? clean(details).slice(0, 260) : null,
    details: R(details),
    scroller: scroller ? { client: scroller.clientHeight, content: scroller.scrollHeight, free: scroller.clientHeight - scroller.scrollHeight } : null,
    reveal: (() => { const b = [...document.querySelectorAll('button')].find((x) => /^(Reveal|Hide) answers$/.test(x.innerText.trim())); return b ? b.innerText.trim() : null; })(),
    closeness: clean(q('[data-part="closeness"]')),
    photo: (() => { const b = [...document.querySelectorAll('button')].find((x) => /^(Hide|Show) photo$/.test(x.innerText.trim())); return b ? b.innerText.trim() : null; })(),
    cameraCell: R(q('section[aria-label="Camera image"]')),
    topView: R(q('svg[aria-label="Top view of the frame"]')),
    elevations: [...document.querySelectorAll('[data-part="elevation"]')].map((e) => `${e.getAttribute('data-kind')} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`),
    legend: clean(q('[data-part="legend"]')),
    legendKeys: clean(q('[data-part="legend-keys"]')),
  };
};

(async () => {
  const browser = await launch();
  const frame1 = rawScene(SCENE).frames[0];
  const egoYaw = yawOf(frame1.egoPose.rotation);

  // ---------------------------------------------------------------- #24
  if (wants(24)) for (const [w, h] of WINDOWS) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.load();
    const read = () => s.page.evaluate(READ);
    const tag = `#24 ${w}x${h}`;
    const id = '7a770e';
    log(`${tag} start`, (await read()).progressShown);
    // rejected only
    await s.row(id).click(); await s.wait(700); await s.page.keyboard.press('r'); await s.wait(700);
    await s.row(id).click(); await s.wait(500);
    let r = await read();
    log(`${tag} rejected: top bar`, r.progressShown); log(`${tag} rejected: row`, r.row); log(`${tag} rejected: controls`, r.controls);
    // open the editor on it
    await s.page.keyboard.press('e'); await s.wait(2200);
    r = await read();
    log(`${tag} editor on a rejected box: bar`, r.editBar); log(`${tag}   walk`, r.walk); log(`${tag}   room in the edit bar (px)`, r.editBarRoom); log(`${tag}   panel`, r.panelVerdict);
    // edit it
    await s.type('length', '5.00');
    r = await read();
    log(`${tag} after the edit: walk`, r.walk); log(`${tag}   panel`, `${r.panelChange} | ${r.panelVerdict}`); log(`${tag}   room in the edit bar (px)`, r.editBarRoom);
    log(`${tag}   panel scroller`, r.scroller);
    await s.shot(`24_${w}x${h}_editor_rejected_edited`);
    // verdict keys while editing
    await s.page.keyboard.press('a'); await s.wait(600);
    log(`${tag}   after pressing A in the editor: stored verdict`, await s.verdictOf('nuscenes', id));
    // leave
    await s.page.keyboard.press('Escape'); await s.wait(1500);
    r = await read();
    log(`${tag} back in review: top bar`, r.progressShown); log(`${tag}   tooltip`, r.progressTitle); log(`${tag}   row`, r.row); log(`${tag}   row marks`, r.rowMarks); log(`${tag}   controls`, r.controls);
    log(`${tag}   header height / children`, { h: r.headerHeight, kids: r.headerKids });
    await s.shot(`24_${w}x${h}_review_rejected_edited`);
    // a second rejected box, not edited: the walk
    const id2 = '44ee4e';
    await s.row(id2).click(); await s.wait(700); await s.page.keyboard.press('r'); await s.wait(700);
    await s.row(id2).click(); await s.wait(500); await s.page.keyboard.press('e'); await s.wait(2200);
    r = await read(); log(`${tag} two rejected, one edited: walk on the unedited one`, r.walk);
    await s.page.keyboard.press('n'); await s.wait(2200);
    r = await read(); log(`${tag}   N → walk`, `${r.walk} | ${r.panelVerdict}`);
    await s.page.keyboard.press('Escape'); await s.wait(1200);
    r = await read(); log(`${tag}   top bar`, r.progressShown);
    log(`${tag} stored`, await s.scopes());
    log(`${tag} errors`, s.errors);
    await s.page.context().close();
  }

  // ---------------------------------------------------------------- #28
  if (wants(28)) for (const [w, h] of WINDOWS) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.load();
    const read = () => s.page.evaluate(READ);
    const tag = `#28 ${w}x${h}`;
    await s.practiceBtn().click(); await s.wait(3000);
    const reveal = () => s.page.locator('button', { hasText: /^(Reveal|Hide) answers$/ });
    await reveal().click(); await s.wait(400);
    const planted = await s.page.evaluate(() => [...document.querySelectorAll('section[aria-label="Details"] ul li button')].map((b) => `${b.querySelector('.font-mono') ? b.querySelector('.font-mono').innerText : ''} ${b.innerText.replace(/\s+/g, ' ').trim()} :: ${b.getAttribute('title')}`));
    log(`${tag} planted in frame 1`, planted);
    await s.page.locator('section[aria-label="Details"] ul li button').first().click(); await s.wait(900);
    const id = (await s.selectedId());
    log(`${tag} selected`, id);
    await s.page.keyboard.press('e'); await s.wait(2200);
    let r = await read();
    log(`${tag} editor opened after Reveal: closeness on screen?`, { closeness: r.closeness, reveal: r.reveal, panelTitle: r.panelTitle });
    log(`${tag}   panel`, { details: r.details, scroller: r.scroller, photo: r.photo, camera: r.cameraCell, top: r.topView, elevations: r.elevations });
    await s.page.keyboard.press('ArrowUp'); await s.wait(900);
    await s.shot(`28_${w}x${h}_editor_practice`);
    // hide the photo: how much room does the panel have then?
    const photoBtn = s.page.locator('button', { hasText: /^Hide photo$/ });
    if (await photoBtn.count()) { await photoBtn.first().click(); await s.wait(900); r = await read(); log(`${tag}   with the photo hidden`, { details: r.details, scroller: r.scroller }); await s.shot(`28_${w}x${h}_editor_practice_nophoto`); await s.page.locator('button', { hasText: /^Show photo$/ }).first().click(); await s.wait(700); }
    // split view
    await s.page.keyboard.press('v'); await s.wait(2200);
    r = await read(); log(`${tag}   split view`, { details: r.details, scroller: r.scroller, top: r.topView, elevations: r.elevations, room: r.editBarRoom });
    await s.page.keyboard.press('v'); await s.wait(2200);
    await s.page.keyboard.press('Escape'); await s.wait(1500);
    r = await read();
    log(`${tag} back in review after one edit`, { reveal: r.reveal, closeness: r.closeness });
    await reveal().click(); await s.wait(500);
    r = await read(); log(`${tag}   Reveal again`, r.closeness);
    await s.shot(`28_${w}x${h}_review_revealed`);
    // second visit: edit again
    await s.page.keyboard.press('e'); await s.wait(2200); await s.page.keyboard.press('ArrowUp'); await s.wait(900); await s.page.keyboard.press('Escape'); await s.wait(1500);
    r = await read(); log(`${tag} after a second visit to the editor`, { reveal: r.reveal, closeness: r.closeness });
    // does anything else hide it? selecting another box, another frame
    await reveal().click(); await s.wait(400);
    await s.rows().nth(3).click(); await s.wait(700);
    r = await read(); log(`${tag}   revealed, then another box selected`, { reveal: r.reveal });
    await s.frame(2); await s.wait(1500);
    r = await read(); log(`${tag}   then another frame`, { reveal: r.reveal });
    log(`${tag} errors`, s.errors);
    await s.page.context().close();
  }

  // ---------------------------------------------------------------- #25
  if (wants(25)) {
    // boxes of frame 1 by how far their heading is from the car's axes (45° = most oblique)
    const oblique = frame1.annotations.map((a) => { const rel = wrap(deg(yawOf(a.rotation) - egoYaw)); const off = Math.abs((((rel % 90) + 90) % 90) - 45); return { id: a.instanceToken, rel: Number(rel.toFixed(1)), off, size: a.size, cat: a.category || a.categoryName, t: a.translation, yaw: yawOf(a.rotation) }; }).filter((x) => x.size[1] > 2).sort((x, y) => x.off - y.off);
    log('#25 most oblique boxes of frame 1 (heading vs the car, °)', oblique.slice(0, 5).map((x) => `${x.id.slice(0, 6)} ${x.cat} ${x.rel}`));
    for (const [w, h] of WINDOWS) {
      const s = bind(await open(browser, { width: w, height: h, init: INIT }));
      await s.load();
      const read = () => s.page.evaluate(READ);
      const tag = `#25 ${w}x${h}`;
      let box = null;
      for (const candidate of oblique.slice(0, 12)) { if (await s.row(candidate.id.slice(0, 6)).count()) { box = candidate; break; } }
      await s.edit(box.id.slice(0, 6));
      let r = await read();
      log(`${tag} box ${box.id.slice(0, 6)} heading ${box.rel}° · focus: top view / legend`, { top: r.topView, legendKeys: r.legendKeys, legend: r.legend });
      await s.wait(600);
      const moves = {};
      for (const key of ['ArrowUp', 'ArrowRight']) {
        await s.page.keyboard.press(key); await s.wait(900);
        const edit = Object.values(await s.edits()).find((e) => e.objectId === box.id);
        const d = [edit.translation[0] - box.t[0], edit.translation[1] - box.t[1]];
        // along the BOX's front / left, and along the CAR's front / left
        const along = (yaw) => ({ front: Number((d[0] * Math.cos(yaw) + d[1] * Math.sin(yaw)).toFixed(4)), left: Number((-d[0] * Math.sin(yaw) + d[1] * Math.cos(yaw)).toFixed(4)) });
        moves[key] = { box: along(box.yaw), car: along(egoYaw) };
        await s.page.keyboard.press('Control+z'); await s.wait(700);
      }
      log(`${tag} one press moved the box by (m)`, moves);
      await s.page.keyboard.press('ArrowUp'); await s.wait(600);
      await s.shot(`25_${w}x${h}_focus`);
      await s.page.keyboard.press('v'); await s.wait(2200);
      r = await read();
      log(`${tag} split: top view / legend`, { top: r.topView, legendKeys: r.legendKeys });
      await s.shot(`25_${w}x${h}_split`);
      log(`${tag} tooltips that mention the arrow keys`, await s.page.evaluate(() => [...document.querySelectorAll('[title]')].map((e) => e.getAttribute('title')).filter((t) => /arrow/i.test(t))));
      log(`${tag} errors`, s.errors);
      await s.page.context().close();
    }
  }

  // ---------------------------------------------------------------- #26
  if (wants(26)) {
    const wide = frame1.annotations.filter((a) => a.size[0] > a.size[1]).map((a) => `${a.instanceToken.slice(0, 6)} ${(a.category || a.categoryName)} w ${a.size[0].toFixed(2)} × l ${a.size[1].toFixed(2)} heading ${wrap(deg(yawOf(a.rotation) - egoYaw)).toFixed(0)}°`);
    log('#26 boxes of frame 1 that are wider than long', wide);
    for (const [w, h] of WINDOWS) {
      const s = bind(await open(browser, { width: w, height: h, init: INIT }));
      await s.load();
      const tag = `#26 ${w}x${h}`;
      for (const id of ['44ee4e', '7a770e']) {
        if (!(await s.row(id).count())) { log(`${tag} ${id}`, 'row not in the list'); continue; }
        await s.edit(id);
        const v = await s.views();
        const top = await s.page.evaluate(() => {
          const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; };
          const front = document.querySelector('[data-part="front"]');
          const line = front ? front.querySelector('line') || front : null;
          const texts = [...document.querySelectorAll('section[aria-label="Top view"] svg[aria-label="Top view of the frame"] text')].map((t) => t.textContent);
          const titles = [...document.querySelectorAll('[data-handle]')].map((h) => `${h.getAttribute('data-handle')}: ${h.getAttribute('aria-label') || (h.querySelector('title') ? h.querySelector('title').textContent : '')}`);
          return { box: R(document.querySelector('section[aria-label="Top view"] [data-part="box"]')), frontEdge: R(line), frontStroke: line ? getComputedStyle(line).stroke : null, texts, handles: titles.slice(0, 10) };
        });
        log(`${tag} ${id} fields`, v.fields);
        log(`${tag} ${id} top view: box on screen / front (sky) edge on screen`, top);
        log(`${tag} ${id} side / front views`, v.views.map((x) => `${x.name}: ${x.sizeLine} · box ${Math.round(x.box.width)}x${Math.round(x.box.height)}px · ${x.note}`));
        log(`${tag} ${id} field tooltips`, await s.page.evaluate(() => ['length', 'width'].map((f) => document.querySelector(`input[data-field="${f}"]`).closest('label').getAttribute('title'))));
        await s.shot(`26_${w}x${h}_${id}`);
        await s.page.keyboard.press('Escape'); await s.wait(1200);
      }
      log(`${tag} errors`, s.errors);
      await s.page.context().close();
    }
  }

  await browser.close();
  console.log(`\nrepro → ${path.resolve(OUT)}`);
})().catch((e) => { console.error(e); process.exit(1); });
