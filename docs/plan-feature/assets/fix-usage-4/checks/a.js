// #24 — a corrected (edited) rejected box is no longer "left": the counts, the walk (N / P, ‹ ›,
// the top bar's button) and the panel line. Production build on :3100 (or CHECK_URL).
//   usage: node a.js <repoRoot> <outDir>
const { launch, open, INIT, bind, check, note, finish, rawScene, SCENE, REVIEW_KEY } = require('../../F11/checks/lib11');

const WINDOWS = [[1536, 700], [1400, 700], [1280, 720], [1152, 720], [1024, 768]];
const A = '6dafc1'; const B = '44ee4e'; const C = '7a770e'; // three boxes of frame 1, rejected below

/** What the screen says about rejected boxes. Every element is read whether or not it is shown. */
const READ = () => {
  const clean = (el) => (el ? (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim() : null);
  const q = (sel) => document.querySelector(sel);
  const shown = (el) => !!el && el.getBoundingClientRect().width > 0;
  const header = q('header');
  const progress = q('[role="progressbar"][aria-label="Review progress"]');
  const bar = progress ? progress.parentElement : null;
  const topButton = q('[data-part="next-rejected"]');
  const topPlain = bar ? [...bar.children].find((c) => c.tagName === 'SPAN' && / rejected$/.test(clean(c) || '') && c !== topButton) : null;
  const topLeft = bar ? bar.querySelector('[data-part="rejected-left"]') : null;
  const walk = q('[data-part="rejected-walk"]');
  const walkLeft = walk ? walk.parentElement.querySelector('[data-part="rejected-left"]') : null;
  const done = q('button[aria-label="Done"]');
  const editBar = done ? done.parentElement.parentElement : null;
  const group = editBar ? editBar.lastElementChild : null;
  const cut = (root) => (root ? [...root.querySelectorAll('span, button')].filter((e) => shown(e) && e.scrollWidth > e.clientWidth + 1).map(clean) : []);
  const btn = (label) => { const b = q(`button[aria-label="${label}"]`); return b ? !b.disabled : null; };
  const selected = q('section[aria-label="Objects"] li[data-selected="true"] span.font-mono');
  const editTarget = editBar ? [...editBar.querySelectorAll('span.font-mono')].map((e) => e.getAttribute('title'))[0] : null;
  return {
    headerHeight: Math.round(header.getBoundingClientRect().height),
    headerCut: cut(header),
    topCount: topButton ? clean(topButton) : clean(topPlain),
    topIsButton: !!topButton,
    topCountShown: shown(topButton || topPlain),
    topLeft: clean(topLeft),
    topLeftShown: shown(topLeft),
    topLeftGreen: topLeft ? /emerald/.test(topLeft.className) : null,
    topGap: topLeft && (topButton || topPlain) ? Math.round(topLeft.getBoundingClientRect().left - (topButton || topPlain).getBoundingClientRect().right) : null,
    tooltip: bar ? bar.getAttribute('title') : null,
    buttonTitle: topButton ? topButton.getAttribute('title') : null,
    walk: clean(walk),
    walkLeft: clean(walkLeft),
    walkLeftGreen: walkLeft ? /emerald/.test(walkLeft.className) : null,
    next: btn('Next rejected box'),
    prev: btn('Previous rejected box'),
    editBarHeight: editBar ? Math.round(editBar.getBoundingClientRect().height) : null,
    editBarOut: editBar ? Math.round(group.getBoundingClientRect().right - editBar.getBoundingClientRect().right) : null,
    editBarCut: cut(editBar),
    verdictLine: clean(q('[data-part="verdict"]')),
    verdictDone: clean(q('[data-part="verdict-done"]')),
    selected: selected ? selected.getAttribute('title') : null,
    target: editTarget,
    sideScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
};

(async () => {
  const browser = await launch();
  const frame1 = rawScene(SCENE).frames[0];
  const full = (p) => frame1.annotations.find((a) => a.instanceToken.startsWith(p)).instanceToken;
  const ids = { [A]: full(A), [B]: full(B), [C]: full(C) };
  const short = (id) => (id ? id.slice(0, 6) : id);

  // ======================================================================== the flow, 1536×700
  {
    const s = bind(await open(browser, { width: 1536, height: 700, init: INIT }));
    await s.load();
    const read = () => s.page.evaluate(READ);
    const reject = async (id) => { await s.row(id).click(); await s.wait(700); await s.page.keyboard.press('r'); await s.wait(700); };
    let r = await read();
    check('A-01 nothing rejected: no "left" in the top bar', r.topCount === '0 rejected' && r.topLeft === null, r);
    for (const id of [A, B, C]) await reject(id);
    r = await read();
    check('A-02 three rejected, none edited: "3 rejected · 3 left"; the count itself is the same element and text as before (a button)', r.topCount === '3 rejected' && r.topIsButton && r.topLeft === '· 3 left' && r.topLeftShown && r.topLeftGreen === false, r);
    check('A-03 "left" sits right after the count (a space, not the bar\'s 8 px gap)', r.topGap !== null && r.topGap >= 2 && r.topGap <= 5, r.topGap);
    check('A-04 the bar\'s tooltip says how many are not edited yet', /3 rejected \(3 not edited yet\)/.test(r.tooltip), r.tooltip);

    // edit C
    await s.row(C).click(); await s.wait(700); await s.page.keyboard.press('e'); await s.wait(2200);
    r = await read();
    check('A-05 editor on a rejected box without an edit: walk text as before, then "· 3 left"; no "edited" note in the panel', /^Rejected \d \/ 3$/.test(r.walk) && r.walkLeft === '· 3 left' && r.verdictDone === null && r.verdictLine === 'The verdict stays Rejected', r);
    await s.type('length', '5.00');
    r = await read();
    check('A-06 the moment the edit is stored: "· 2 left"; the walk still counts 3 rejected', /^Rejected \d \/ 3$/.test(r.walk) && r.walkLeft === '· 2 left', r);
    check('A-07 the panel: "The verdict stays Rejected · edited, so not counted as left"', r.verdictLine === 'The verdict stays Rejected · edited, so not counted as left', r.verdictLine);
    check('A-08 the verdict is still stored as rejected (an edit does not touch the review store)', JSON.stringify(await s.verdictOf('nuscenes', C)) === '["rejected"]', await s.verdictOf('nuscenes', C));
    await s.shot('a_1536_editor_edited');

    // walk from the edited box: N and P never land on it again
    const visits = [];
    for (let i = 0; i < 4; i += 1) { await s.page.keyboard.press('n'); await s.wait(1300); visits.push((await read()).target); }
    for (let i = 0; i < 4; i += 1) { await s.page.keyboard.press('p'); await s.wait(1300); visits.push((await read()).target); }
    const seen = [...new Set(visits.map(short))].sort().join(',');
    check('A-09 N ×4 and P ×4 from the edited box: only the two boxes left are visited, the edited one never', seen === [A, B].sort().join(',') && !visits.includes(ids[C]), visits.map(short).join(' '));
    // ‹ › the same, and a double click steps twice without error
    const before = (await read()).target;
    await s.page.locator('button[aria-label="Next rejected box"]').dblclick(); await s.wait(1500);
    r = await read();
    check('A-10 a double click on › : two steps among the two left (back where it started), never the edited box', r.target === before && r.target !== ids[C], `${short(before)} → ${short(r.target)}`);
    await s.page.locator('button[aria-label="Next rejected box"]').click(); await s.wait(1500);
    r = await read();
    check('A-11 one click on › : the other box left', r.target !== before && r.target !== ids[C] && [ids[A], ids[B]].includes(r.target), short(r.target));

    // back in review: top bar
    await s.page.keyboard.press('Escape'); await s.wait(1500);
    r = await read();
    check('A-12 review: "3 rejected · 2 left"; tooltip "(2 not edited yet)"', r.topCount === '3 rejected' && r.topLeft === '· 2 left' && /3 rejected \(2 not edited yet\)/.test(r.tooltip), r);
    check('A-13 the button\'s tooltip names the left count and what a click does', /of them not edited yet/.test(r.buttonTitle) && /next rejected box that has no edit yet/.test(r.buttonTitle), r.buttonTitle);
    // the top bar's button: from the edited box, then twice — never to C
    await s.row(C).click(); await s.wait(700);
    const tops = [];
    for (let i = 0; i < 3; i += 1) { await s.page.locator('[data-part="next-rejected"]').click(); await s.wait(1300); tops.push((await read()).selected); }
    check('A-14 the top bar\'s "3 rejected" button from the edited box ×3: only the boxes left', !tops.includes(ids[C]) && tops.every((t) => t === ids[A] || t === ids[B]), tops.map(short).join(' '));
    // 0.4 s rule after the jump still holds
    await s.page.locator('[data-part="next-rejected"]').click();
    await s.page.keyboard.press('a'); await s.wait(800);
    r = await read();
    check('A-15 A pressed right after the jump (within 0.4 s) does not approve the box arrived at', JSON.stringify(await s.verdictOf('nuscenes', short(r.selected))) === '["rejected"]', short(r.selected));

    // edit the other two: the pass is over
    for (const id of [A, B]) { await s.row(id).click(); await s.wait(700); await s.page.keyboard.press('e'); await s.wait(2200); await s.type('height', '1.00'); await s.page.keyboard.press('Escape'); await s.wait(1300); }
    r = await read();
    check('A-16 all three edited: "3 rejected · 0 left" in green; the count is plain text again (nowhere to go)', r.topCount === '3 rejected' && !r.topIsButton && r.topLeft === '· 0 left' && r.topLeftGreen === true, r);
    await s.shot('a_1536_review_all_done');
    await s.row(C).click(); await s.wait(700); await s.page.keyboard.press('e'); await s.wait(2200);
    r = await read();
    check('A-17 editor: "· 0 left" in green, ‹ and › off', r.walkLeft === '· 0 left' && r.walkLeftGreen === true && r.next === false && r.prev === false, r);
    await s.page.keyboard.press('n'); await s.wait(1200);
    check('A-18 N with nothing left: stays on the box', (await read()).target === ids[C]);
    await s.shot('a_1536_editor_all_done');
    // revert one: it is left again
    await s.page.locator('button[aria-label="Revert to label"]').click(); await s.wait(900);
    r = await read();
    // the one left is the box on screen: nowhere ELSE to go (the old rule), so ‹ › stay off here …
    check('A-19 Revert to label on the box on screen: "· 1 left"; ‹ › off — the only box left is this one', r.walkLeft === '· 1 left' && r.walkLeftGreen === false && r.next === false && r.prev === false, r);
    // … and from another rejected box › leads back to it
    await s.page.keyboard.press('Escape'); await s.wait(1300);
    await s.row(A).click(); await s.wait(700); await s.page.keyboard.press('e'); await s.wait(2200);
    r = await read();
    check('A-19b from another (edited) rejected box: ‹ › on, › goes to the reverted box', r.next === true && r.prev === true, r);
    await s.page.keyboard.press('n'); await s.wait(1500);
    check('A-19c N → the reverted box', (await read()).target === ids[C], short((await read()).target));
    await s.page.keyboard.press('Escape'); await s.wait(1300);
    check('A-20 review: "· 1 left"', (await read()).topLeft === '· 1 left');

    // an edit of a box that is NOT rejected changes no count
    await s.edit('e2878e'); await s.type('height', '1.00'); await s.page.keyboard.press('Escape'); await s.wait(1300);
    r = await read();
    check('A-21 an edit on a box that is not rejected: still "3 rejected · 1 left"', r.topCount === '3 rejected' && r.topLeft === '· 1 left', r);
    // practice keeps its own
    await s.practiceBtn().click(); await s.wait(3000);
    r = await read();
    check('A-22 practice: none of the real annotations\' counts — no "left" (nothing rejected there)', r.topLeft === null && r.walk === null, r);
    check('A-23 no page errors', s.errors.length === 0, s.errors);
    await s.page.context().close();
  }

  // ======================================================================== widths
  // The widest numbers: 1000 rejected boxes of the scene, none / some edited, real and practice.
  const seed = {};
  const seedPractice = {};
  const frames = rawScene(SCENE).frames;
  let n = 0;
  for (const f of frames) for (const a of f.annotations) {
    if (n >= 1000) break;
    const rec = { frameId: f.token, objectId: a.instanceToken, verdict: 'rejected', reasons: [], note: '', reviewedAt: '2026-12-02T00:00:00.000Z' };
    seed[`${f.token}/${a.instanceToken}`] = rec; seedPractice[`${f.token}/${a.instanceToken}`] = rec; n += 1;
  }
  const SEED = ([key, reviews]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(key, JSON.stringify({ state: { reviews }, version: 1 })); sessionStorage.setItem('seeded', '1'); } };
  for (const [w, h] of WINDOWS) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.page.context().addInitScript(SEED, [REVIEW_KEY, { nuscenes: seed, 'nuscenes-practice': seedPractice, 'nuscenes-false-alarms': {} }]);
    await s.load();
    const read = () => s.page.evaluate(READ);
    let r = await read();
    const countsFrom = w >= 1280;
    check(`A-W ${w}x${h} review, "1000 rejected · 1000 left": the top bar is one line, nothing cut, no sideways scroll; the counts shown from 1280 px as before`,
      r.headerHeight === 44 && r.headerCut.length === 0 && !r.sideScroll && r.topCount === '1000 rejected' && r.topLeft === '· 1000 left' && r.topCountShown === countsFrom && r.topLeftShown === countsFrom, { h: r.headerHeight, cut: r.headerCut, shown: r.topLeftShown });
    // the editor on a rejected box: the widest walk "Rejected NNN / 1000 · 1000 left"
    await s.edit(C);
    // walk back to the first rejected box, then once more: wraps to the widest place, "1000 / 1000"
    for (let i = 0; i < 45 && !/^Rejected 1 \//.test((await read()).walk); i += 1) { await s.page.keyboard.press('p'); await s.wait(1100); }
    await s.page.keyboard.press('p'); await s.wait(2200);
    for (const view of ['focus', 'split']) {
      r = await read();
      check(`A-W ${w}x${h} editor ${view}: "${r.walk} ${r.walkLeft}" — the edit bar is one line, inside the window, nothing cut`, r.editBarHeight === 40 && r.editBarOut <= 0 && r.editBarCut.length === 0 && r.walk === 'Rejected 1000 / 1000' && r.walkLeft === '· 1000 left' && !r.sideScroll, { h: r.editBarHeight, out: r.editBarOut, cut: r.editBarCut });
      if (w === 1400 || w === 1024) await s.shot(`a_${w}_editor_1000_${view}`);
      await s.page.keyboard.press('v'); await s.wait(2200);
    }
    await s.page.keyboard.press('Escape'); await s.wait(1300);
    // practice: the wider badge
    await s.practiceBtn().click(); await s.wait(3500);
    r = await read();
    check(`A-W ${w}x${h} practice, "1000 rejected · 1000 left": the top bar is one line, nothing cut`, r.headerHeight === 44 && r.headerCut.length === 0 && !r.sideScroll && r.topLeft === '· 1000 left' && r.topLeftShown === countsFrom, { h: r.headerHeight, cut: r.headerCut, shown: r.topLeftShown });
    if (w === 1280 || w === 1536) await s.shot(`a_${w}_practice_1000`);
    check(`A-W ${w}x${h} no page errors`, s.errors.length === 0, s.errors);
    await s.page.context().close();
  }
  // "Not saved": the browser refuses to store (the seed goes in first, then every write throws)
  const BLOCK = () => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (sessionStorage.getItem('seeded') && this === localStorage) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; };
  for (const [w, h] of [[1536, 700], [1400, 700], [1280, 720]]) {
    const s = bind(await open(browser, { width: w, height: h, init: INIT }));
    await s.page.context().addInitScript(SEED, [REVIEW_KEY, { nuscenes: seed, 'nuscenes-practice': seedPractice, 'nuscenes-false-alarms': {} }]);
    await s.page.context().addInitScript(BLOCK);
    await s.load();
    const read = () => s.page.evaluate(READ);
    await s.row('e2878e').click(); await s.wait(700); await s.page.keyboard.press('r'); await s.wait(900);
    let r = await read();
    const notSaved = await s.page.evaluate(() => [...document.querySelectorAll('header [role="status"]')].some((e) => /not saved/i.test(e.innerText)));
    check(`A-N ${w}x${h} review + "Not saved": one line, nothing cut; counts from 1400 px as before`, notSaved && r.headerHeight === 44 && r.headerCut.length === 0 && r.topLeftShown === (w >= 1400), { notSaved, h: r.headerHeight, cut: r.headerCut, shown: r.topLeftShown });
    await s.edit(C);
    await s.type('height', '1.00');
    r = await read();
    check(`A-N ${w}x${h} editor + "Not saved": the edit bar is one line, nothing cut`, r.editBarHeight === 40 && r.editBarOut <= 0 && r.editBarCut.length === 0, { h: r.editBarHeight, out: r.editBarOut, cut: r.editBarCut, walk: `${r.walk} ${r.walkLeft}` });
    if (w === 1400) await s.shot(`a_${w}_editor_notsaved`);
    await s.page.keyboard.press('Escape'); await s.wait(1300);
    await s.practiceBtn().click(); await s.wait(3500);
    await s.row('e2878e').click(); await s.wait(700); await s.page.keyboard.press('r'); await s.wait(900);
    r = await read();
    check(`A-N ${w}x${h} practice + "Not saved": one line, nothing cut; counts from 1536 px as before`, r.headerHeight === 44 && r.headerCut.length === 0 && r.topLeftShown === (w >= 1536), { h: r.headerHeight, cut: r.headerCut, shown: r.topLeftShown });
    await s.page.context().close();
  }

  await browser.close();
  process.exit(finish('a') > 0 ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
