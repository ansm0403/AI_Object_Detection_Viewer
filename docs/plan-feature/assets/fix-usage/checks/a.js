// Step A (2026-11-29): the three fixes that change no layout.
//   #19  a reload keeps practice mode (remembered per tab)
//   #20  a verdict is accepted only after the box was on screen for 0.4 s
//   docs the three sentences that were wrong
//   usage: node a.js <repoRoot> <outDir>
const { REPO, SEL, REVIEW_KEY, PRACTICE_KEY, check, note, finish, launch, open, fs, path } = require('./lib');

(async () => {
  const browser = await launch();

  // ================================================================ #19
  {
    const s = await open(browser);
    const { page, wait } = s;
    await s.load();
    check('19-01 a fresh tab opens on the real annotations: MEASURED, Practice off, nothing remembered', (await s.badge()) === 'MEASURED' && (await s.practiceBtn().getAttribute('aria-pressed')) === 'false' && Object.keys((await s.rawStorage()).session).length === 0, await s.rawStorage());

    await s.practiceBtn().click(); await wait(2500);
    const st1 = await s.rawStorage();
    check('19-02 turning Practice on remembers it for this tab (sessionStorage), and nowhere else', st1.session[PRACTICE_KEY] === '1' && Object.keys(st1.session).length === 1 && !Object.keys(st1.local).includes(PRACTICE_KEY), { session: st1.session, localKeys: Object.keys(st1.local) });
    check('19-03 the badge says practice', /^PRACTICE/.test(await s.badge()), await s.badge());
    await s.rows().first().click(); await wait(600); await page.keyboard.press('a'); await wait(600);
    const sc1 = (await s.scopes()).reviews;
    check('19-04 "A" in practice goes to the practice records only', sc1['nuscenes-practice'] === 1 && sc1.nuscenes === 0, sc1);
    await s.shot('a19_1_practice_before_reload');

    // Reload, and watch the badge from the first paint on: "MEASURED" must never
    // be shown with boxes on screen while practice is what the tab remembers.
    await page.evaluate(() => { window.__noop = 1; });
    const seen = [];
    const poll = setInterval(async () => {
      try {
        const v = await page.evaluate(() => {
          const b = [...document.querySelectorAll('header span')].find((x) => /^(measured|estimated|practice)/i.test(x.innerText.trim()) && x.className.includes('ring-1'));
          const rows = document.querySelectorAll('section[aria-label="Objects"] li').length;
          return `${b ? b.innerText.trim() : '(no badge)'}|rows:${rows > 0 ? 'yes' : 'no'}`;
        });
        if (!seen.includes(v)) seen.push(v);
      } catch (e) { /* navigating */ }
    }, 40);
    await page.goto(page.url(), { waitUntil: 'networkidle', timeout: 120000 });
    await page.waitForSelector(`${SEL.view3d} canvas`, { timeout: 60000 });
    await wait(2500);
    clearInterval(poll);
    check('19-05 after a reload the tab is still in practice: badge, pressed toggle', /^PRACTICE/.test(await s.badge()) && (await s.practiceBtn().getAttribute('aria-pressed')) === 'true', { badge: await s.badge(), pressed: await s.practiceBtn().getAttribute('aria-pressed') });
    check('19-06 while reloading, real boxes were never on screen under a MEASURED badge', !seen.some((v) => /^MEASURED\|rows:yes/.test(v)), seen);
    const header = await s.text('header', 400);
    check('19-07 the practice progress is the one from before the reload (Reviewed 1 / …)', /Reviewed 1 \//.test(header), header.slice(-90));
    await s.rows().first().click(); await wait(600);
    const firstId = await s.selectedId();
    // the first row is the box approved before the reload → approve the next one
    await page.keyboard.press('j'); await wait(600); await page.keyboard.press('a'); await wait(600);
    const sc2 = (await s.scopes()).reviews;
    check('19-08 "A" after the reload goes to the practice records — the real records stay empty', sc2['nuscenes-practice'] === 2 && sc2.nuscenes === 0, sc2);
    await s.shot('a19_2_practice_after_reload');
    const modes = await page.evaluate(() => [...document.querySelectorAll('[aria-label="Mode"] button')].map((b) => `${b.dataset.mode}:${b.getAttribute('aria-disabled') === 'true' || b.disabled ? 'off' : 'on'}`));
    // (2026-12-08, F14) The fourth mode, Stream, is unavailable in practice too.
    check('19-09 after the reload Explore, Evaluate and Stream are still unavailable in practice', modes.join(' ') === 'explore:off review:on evaluate:off stream:off', modes.join(' '));

    // a second tab of the same browser starts on the real annotations
    const second = await open(browser, { context: s.context });
    await second.load();
    check('19-10 another tab (same browser) opens on the real annotations: the memory is per tab', (await second.badge()) === 'MEASURED' && (await second.practiceBtn().getAttribute('aria-pressed')) === 'false', await second.badge());
    const scSecond = (await second.scopes()).reviews;
    check('19-11 …and that tab sees the same stored records (practice 2, real 0)', scSecond['nuscenes-practice'] === 2 && scSecond.nuscenes === 0, scSecond);
    await second.page.close();

    // another scene in practice, then reload: the scene is not remembered, the mode is
    await s.scene('scene-1077');
    await page.goto(page.url(), { waitUntil: 'networkidle', timeout: 120000 });
    await page.waitForSelector(`${SEL.view3d} canvas`, { timeout: 60000 }); await wait(2500);
    note('19-12 reload on another scene while practising: scene on screen / badge', `${(/scene-\d+/.exec(await s.text(SEL.frames, 40)) || [''])[0]} · ${await s.badge()}`);
    check('19-13 …still practice (only the mode is remembered, not the scene)', /^PRACTICE/.test(await s.badge()));

    // everything else on that screen still works after the reload (one press each)
    const before = (await s.scopes()).reviews;
    await page.locator(`${SEL.thumbs} button`).nth(1).click(); await wait(500);
    await s.frame(3); await wait(900);
    await page.locator(`${SEL.frames} button`, { hasText: /Follow/ }).click(); await wait(400);
    await page.locator(`${SEL.frames} button`, { hasText: /Follow/ }).click(); await wait(400);
    await page.locator(`${SEL.frames} button`, { hasText: /First frame$/ }).click(); await wait(900);
    await s.rows().nth(2).click(); await wait(600);
    await page.keyboard.press('z'); await wait(300); await page.keyboard.press('z'); await wait(300);
    await page.keyboard.press(']'); await wait(400); await page.keyboard.press('['); await wait(400);
    await page.keyboard.press('e'); await wait(1200); await page.keyboard.press('Escape'); await wait(800);
    check('19-14 thumbnails, timeline, Follow, Reset, a row, Z, [ ], E / Esc after the reload: no error, no record written', s.errors.length === 0 && JSON.stringify((await s.scopes()).reviews) === JSON.stringify(before), s.errors.slice(0, 2).join(' | '));

    // Practice off → forgotten; reload → real
    const reviewBefore = (await s.rawStorage()).local[REVIEW_KEY];
    await s.practiceBtn().click(); await wait(2500);
    const st3 = await s.rawStorage();
    check('19-15 turning Practice off forgets it (key removed) and does not touch the stored records', !(PRACTICE_KEY in st3.session) && st3.local[REVIEW_KEY] === reviewBefore, st3.session);
    await s.load();
    check('19-16 reload with Practice off: MEASURED, toggle off', (await s.badge()) === 'MEASURED' && (await s.practiceBtn().getAttribute('aria-pressed')) === 'false', await s.badge());
    await s.rows().first().click(); await wait(600); await page.keyboard.press('a'); await wait(600);
    const sc4 = (await s.scopes()).reviews;
    check('19-17 "A" there goes to the real records (the real mode is unchanged)', sc4.nuscenes === 1 && sc4['nuscenes-practice'] === 2, sc4);
    await s.shot('a19_3_real_after_off');
    await s.context.close();
  }
  // an unknown stored value reads as off
  {
    const s = await open(browser, { init: `try { sessionStorage.setItem('${PRACTICE_KEY}', 'true'); } catch (e) {}` });
    await s.load();
    check('19-18 an unknown stored value ("true") is not practice: MEASURED', (await s.badge()) === 'MEASURED', await s.badge());
    await s.context.close();
  }
  // sessionStorage blocked: the app works, practice works for the visit
  {
    const s = await open(browser, { init: `Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('denied', 'SecurityError'); } });` });
    await s.load();
    await s.practiceBtn().click(); await s.wait(2500);
    const on = await s.badge();
    await s.rows().first().click(); await s.wait(600); await s.page.keyboard.press('a'); await s.wait(600);
    const sc = (await s.scopes()).reviews;
    check('19-19 with sessionStorage blocked the page still works: Practice turns on, "A" goes to practice, no error', /^PRACTICE/.test(on) && sc['nuscenes-practice'] === 1 && sc.nuscenes === 0 && s.errors.length === 0, { badge: on, sc, errors: s.errors.slice(0, 2) });
    await s.load();
    check('19-20 …and a reload falls back to the real mode there (as before this fix), with the amber badge gone', (await s.badge()) === 'MEASURED', await s.badge());
    await s.context.close();
  }

  // ================================================================ #20
  {
    const s = await open(browser);
    const { page, wait } = s;
    await s.load();
    await s.rows().first().click(); await wait(700);
    const t0 = Date.now();
    for (let i = 0; i < 30; i += 1) await page.keyboard.press('a');
    const elapsed = Date.now() - t0;
    await wait(700);
    const n30 = (await s.scopes()).reviews.nuscenes;
    const limit = Math.floor(elapsed / 400) + 1;
    check(`20-01 thirty "A" presses with no pause (${elapsed} ms) approve at most one box per 0.4 s — not thirty`, n30 >= 1 && n30 <= limit, `approved ${n30}, limit ${limit}`);
    await s.shot('a20_1_thirty_presses');

    await wait(500);
    const beforeAR = await s.selectedId();
    await page.keyboard.press('a'); await page.keyboard.press('r'); await wait(600);
    const afterAR = await s.selectedId();
    const arVerdicts = await s.verdictOf('nuscenes', afterAR);
    check('20-02 "A" then "R" typed ahead: the box that appears after the approval gets no verdict', afterAR !== beforeAR && arVerdicts.length === 0 && (await s.verdictOf('nuscenes', beforeAR))[0] === 'approved', { approved: beforeAR.slice(0, 6), next: afterAR.slice(0, 6), nextVerdict: arVerdicts });

    const d0 = (await s.scopes()).reviews.nuscenes;
    await wait(500); await page.keyboard.press('a'); await wait(500); await page.keyboard.press('u'); await wait(500); await page.keyboard.press('r'); await wait(500);
    const d1 = (await s.scopes()).reviews.nuscenes;
    check('20-03 deliberate verdicts half a second apart all count (A, U, R → 3)', d1 - d0 === 3, `${d0} → ${d1}`);
    // R stays on the box; a reason right away still works (reasons are not held back)
    await page.keyboard.press('2'); await wait(300);
    const reasons = await page.evaluate((key) => { const v = JSON.parse(localStorage.getItem(key)); return Object.values(v.state.reviews.nuscenes).filter((r) => r.verdict === 'rejected').map((r) => r.reasons.join(',')); }, REVIEW_KEY);
    check('20-04 a reject reason typed right after "R" is taken', reasons.length === 1 && reasons[0] === 'wrong_size', reasons);

    // J then A at once / after a look
    await page.keyboard.press('j'); await page.keyboard.press('a'); await wait(600);
    const j1 = (await s.scopes()).reviews.nuscenes;
    check('20-05 "J" then "A" at once: the box just stepped to is not approved', j1 === d1, `${d1} → ${j1}`);
    await page.keyboard.press('a'); await wait(600);
    const j2 = (await s.scopes()).reviews.nuscenes;
    check('20-06 …the same "A" after looking (0.6 s) is', j2 === d1 + 1, `${j1} → ${j2}`);

    // the Approve BUTTON follows the same rule (mouse and keyboard cannot drift apart)
    const approve = page.locator(`${SEL.details} button`, { hasText: /Approve/ }).first();
    const target = s.rows().nth(20);
    await target.click(); await approve.click({ delay: 0 }); await wait(500);
    const b1 = (await s.scopes()).reviews.nuscenes;
    await approve.click(); await wait(500);
    const b2 = (await s.scopes()).reviews.nuscenes;
    note('20-07 Approve button clicked right after selecting a row, then again 0.5 s later', `${j2} → ${b1} → ${b2}`);
    check('20-08 the Approve button after a look is taken', b2 === b1 + 1 || b1 === j2 + 1, `${j2} → ${b1} → ${b2}`);

    // clearing is not held back
    await s.rows().first().click(); await page.keyboard.press('c'); await wait(500);
    const c1 = (await s.scopes()).reviews.nuscenes;
    check('20-09 "C" right after selecting a reviewed box clears it (clearing is not held back)', c1 === b2 - 1, `${b2} → ${c1}`);

    // the same object in ANOTHER frame is another box
    await s.rows().first().click(); await wait(600);
    const sameId = await s.selectedId();
    await s.frame(2); await page.keyboard.press('a'); await wait(700);
    const f1 = (await s.scopes()).reviews.nuscenes;
    check('20-10 after a frame switch (same object still selected) an immediate "A" is not taken', f1 === c1 && (await s.selectedId()) === sameId, `${c1} → ${f1}`);
    await page.keyboard.press('a'); await wait(600);
    check('20-11 …and after a look it is', (await s.scopes()).reviews.nuscenes === f1 + 1);

    // Korean input method: the physical key still works after a look
    await wait(500);
    const k0 = (await s.scopes()).reviews.nuscenes;
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ㅁ', code: 'KeyA', bubbles: true })));
    await wait(500);
    check('20-12 "A" typed with the Korean input method on still approves', (await s.scopes()).reviews.nuscenes === k0 + 1);
    // a held key was already ignored, and still is
    const h0 = (await s.scopes()).reviews.nuscenes;
    await wait(500);
    await page.evaluate(() => { for (let i = 0; i < 10; i += 1) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', repeat: true, bubbles: true })); });
    await wait(400);
    check('20-13 a held "A" (auto-repeat) approves nothing, as before', (await s.scopes()).reviews.nuscenes === h0);
    check('20-14 no page error in the review run', s.errors.length === 0, s.errors.slice(0, 2).join(' | '));

    // practice mode uses the same handler
    await s.practiceBtn().click(); await wait(2500);
    await s.rows().first().click(); await wait(700);
    for (let i = 0; i < 10; i += 1) await page.keyboard.press('a');
    await wait(700);
    const p = (await s.scopes()).reviews['nuscenes-practice'];
    check('20-15 practice mode: ten "A" presses with no pause approve far fewer than ten', p >= 1 && p <= 4, `approved ${p}`);
    await s.practiceBtn().click(); await wait(2500);

    // the sample check keeps its rule (now the shared one)
    await s.mode('Evaluate');
    await page.locator('button[aria-label="Sample check"]').click(); await wait(4000);
    await page.keyboard.press('a'); await page.keyboard.press('a'); await wait(1500);
    const sm1 = (await s.scopes()).reviews['nuscenes-false-alarms'];
    check('20-16 sample check: two "A" with no pause judge one box (unchanged)', sm1 === 1, `judged ${sm1}`);
    await page.keyboard.press('r'); await wait(1200); await page.keyboard.press('u'); await wait(1200);
    const sm2 = (await s.scopes()).reviews['nuscenes-false-alarms'];
    check('20-17 sample check: deliberate verdicts all count', sm2 === 3, `judged ${sm2}`);
    check('20-18 no page error', s.errors.length === 0, s.errors.slice(0, 2).join(' | '));
    await s.context.close();
  }

  // ================================================================ docs
  {
    const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
    const steps = read('docs/plan-feature/assets/F8/steps.html');
    check('doc-1 F8 steps.html no longer says the timeline Reset restores the 3D view', !/처음 모습으로 돌리려면 타임라인 줄의 \\?"Reset\\?"을 누른다\.<\/p>/.test(steps) && /3D 화면을 처음 모습으로 돌리는 버튼은 없다/.test(steps));
    const checks = read('docs/plan-feature/assets/F8/checks/README.md');
    check('doc-2 F8 checks/README.md no longer says a second click deselects', !/이미 고른 줄을 다시 누르면 선택이 풀린다\./.test(checks) && /이미 고른 줄을 다시 눌러도 선택은 그대로다/.test(checks));
    const readme = read('README.md');
    check('doc-3 README lists C and Z among the review shortcuts', /`C` 판정 지우기/.test(readme) && /`Z` 사진 전체 ↔ 확대/.test(readme));
  }
  // doc-1 / doc-2 against the app itself
  {
    const s = await open(browser, { init: () => { const t = new EventTarget(); window.__THREE_DEVTOOLS__ = t; window.__scenes = []; t.addEventListener('observe', (e) => { if (e.detail && e.detail.isScene) window.__scenes.push(e.detail); }); } });
    const { page, wait } = s;
    await s.load();
    const cam = () => page.evaluate(() => { const sc = window.__scenes[window.__scenes.length - 1]; const st = sc && sc.__r3f ? sc.__r3f.root.getState() : null; return st ? [st.camera.position.x, st.camera.position.y, st.camera.position.z].map((n) => Math.round(n * 10) / 10) : null; });
    const c0 = await cam();
    const box = await page.locator(`${SEL.view3d} canvas`).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2 + 40, { steps: 8 }); await page.mouse.up(); await wait(2500);
    const c1 = await cam();
    await s.frame(5); await wait(900);
    await page.locator(`${SEL.frames} button`, { hasText: /First frame$/ }).click(); await wait(2500);
    const c2 = await cam();
    const near = (a, b) => a && b && a.every((v, i) => Math.abs(v - b[i]) <= 0.2);
    check('doc-1 (app) the timeline Reset goes to frame 1 and leaves the 3D camera where it was', !near(c0, c1) && near(c1, c2) && /Frame 1\//.test(await s.text('header', 400)), { start: c0, turned: c1, afterReset: c2 });
    await s.rows().nth(2).click(); await wait(500);
    const id1 = await s.selectedId();
    await s.rows().nth(2).click(); await wait(500);
    check('doc-2 (app) clicking the selected row again keeps it selected', id1 !== null && (await s.selectedId()) === id1, id1 && id1.slice(0, 6));
    await s.context.close();
  }

  await browser.close();
  process.exit(finish('a') === 0 ? 0 : 1);
})().catch((e) => { console.error('SCRIPT ERROR', e); finish('a'); process.exit(2); });
