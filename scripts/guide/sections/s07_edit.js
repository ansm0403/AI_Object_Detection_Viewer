// Section 7 — fixing a rejected box: the editor (top, side, front views), the numbers, undo, done,
// what is marked afterwards, and why edited boxes are not scored.
const LIST = 'section[aria-label="Objects"]';
const DETAILS = 'section[aria-label="Details"]';
const BAR = () => document.querySelector('main').parentElement.children[1].innerText.replace(/\s+/g, ' ').trim();

module.exports = async (g) => {
  const { context, page } = await g.open();
  const head = () => g.text(page, 'header');
  const bar = () => page.evaluate(BAR);
  const change = async () => (/라벨에서 바뀐 것: (.*?) 판정은/.exec((await g.text(page, DETAILS)) || '') || [])[1];
  const edits = () => page.evaluate(() => Object.keys(localStorage).filter((k) => /edit/.test(k)).map((k) => localStorage.getItem(k)).join(''));

  for (const id of ['44ee4e', 'a99167']) {
    await g.row(page, id).click();
    await page.waitForTimeout(900);
    await page.keyboard.press('r');
    await page.waitForTimeout(600);
  }
  g.fact('준비: 박스 둘을 반려했다', /2 rejected · 2 left/.test(await head()), await head());
  await page.keyboard.press('e');
  await page.waitForTimeout(1500);
  const b = await bar();
  g.fact('E를 누르면 편집 화면이 열린다. 필터 줄이 편집 줄이 되고, 원래 라벨은 바뀌지 않는다고 말한다', /^EDIT BOX car a99167 · frame 1 nuScenes 라벨 위에 덧씌워 저장합니다. 원래 라벨은 바뀌지 않습니다/.test(b), b);
  const views = await page.evaluate(() => ['Top view of the frame', 'Side view of the box', 'Front view of the box'].map((l) => { const e = document.querySelector(`svg[aria-label="${l}"]`); const r = e && e.getBoundingClientRect(); return r && r.width > 50 ? `${l} ${Math.round(r.width)}x${Math.round(r.height)}` : `${l} MISSING`; }));
  g.fact('위에서 본 화면, 옆에서 본 화면, 앞에서 본 화면이 함께 나온다', views.every((v) => !/MISSING/.test(v)), views);
  const fields = await page.evaluate(() => [...document.querySelectorAll('input[data-field]')].map((i) => i.getAttribute('aria-label')));
  g.fact('숫자 칸 다섯: Length, Width, Height, Heading, Up/down', fields.join(',') === 'Length,Width,Height,Heading,Up/down', fields);
  g.fact('처음에는 "라벨에서 바뀐 것: 없음"', /^없음/.test((await change()) || ''), await change());

  // Drag the box inside the top view.
  const box = await page.locator('svg[aria-label="Top view of the frame"] [data-part="box"]').first().boundingBox();
  const before = await edits();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 25, box.y + box.height / 2 + 10, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  g.fact('위에서 본 화면에서 상자 안을 끌면 박스가 옮겨지고 저장된다("moved")', /moved \d+\.\d+ m/.test((await change()) || '') && (await edits()) !== before, await change());
  const heading = page.locator('input[data-field="heading"]');
  await heading.fill('-40');
  await heading.press('Enter');
  await page.waitForTimeout(500);
  g.fact('숫자 칸에 값을 치고 Enter를 누르면 그 값이 된다(Heading −40 → "turned")', /turned \+23\.5°/.test((await change()) || ''), await change());
  await page.mouse.move(900, 22);
  await g.shoot(page, 'edit', {
    marks: [
      [1, 'FILTERBAR'],
      [2, 'svg[aria-label="Top view of the frame"]'],
      [3, 'svg[aria-label="Side view of the box"]'],
      [4, 'svg[aria-label="Front view of the box"]'],
      [5, 'input[data-field]'],
      [6, { sel: `${DETAILS} *`, text: '^라벨에서 바뀐 것:' }, { pos: 'l' }],
    ],
  });
  await page.locator('body').click({ position: { x: 900, y: 22 } }).catch(() => {});
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(500);
  const undone = await change();
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(500);
  g.fact('Ctrl+Z는 한 단계 되돌리고, Ctrl+Y는 다시 한다', !/turned/.test(undone || '') && /moved/.test(undone || '') && /turned \+23\.5°/.test((await change()) || ''), { undone, redone: await change() });
  const verdict = await g.text(page, DETAILS);
  g.fact('편집 중에도 판정은 그대로 반려라고 알린다', /판정은 그대로입니다: Rejected/.test(verdict), (/판정은 그대로입니다:[^가-힣]*[^\n]{0,40}/.exec(verdict) || [''])[0]);
  await page.keyboard.press('n');
  await page.waitForTimeout(900);
  g.fact('N을 누르면 고칠 다음 반려 박스로 넘어간다(a99167 → 44ee4e)', /^EDIT BOX bicycle_rack 44ee4e/.test(await bar()), (await bar()).slice(0, 60));
  await page.keyboard.press('p');
  await page.waitForTimeout(900);
  g.fact('N / P는 아직 고치지 않은 반려 박스만 돈다: 고친 a99167은 건너뛰어 P를 눌러도 44ee4e에 머문다', /^EDIT BOX bicycle_rack 44ee4e/.test(await bar()) && /Rejected \d+ \/ 2 · 1 left/.test(await bar()), (await bar()).slice(0, 160));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  g.fact('Esc(또는 Done)를 누르면 검수 화면으로 돌아온다', /^DISTANCE/.test(await bar()), (await bar()).slice(0, 40));
  const h = await head();
  g.fact('맨 위 줄에 "1 edited", 고친 박스는 남은 개수에서 빠진다(2 rejected · 1 left)', /2 rejected · 1 left/.test(h) && /1 edited/.test(h), h);
  const row = await g.text(page, `${LIST} li:has(span.font-mono[title^="a99167"])`);
  g.fact('목록의 그 줄에 연필(✎) 표시가 붙는다', /✎/.test(row || ''), row);

  await page.getByRole('button', { name: 'Evaluate', exact: true }).first().click();
  await page.waitForTimeout(4000);
  const note = (/원래 라벨 기준 · 고친 박스 \d+개는 반영되지 않습니다/.exec(await page.evaluate(() => document.body.innerText)) || [])[0];
  g.fact('Evaluate는 원래 라벨로 채점하고 그렇다고 말한다("원래 라벨 기준 · 고친 박스 1개는 반영되지 않습니다")', !!note && /1개/.test(note), note);
  await context.close();
};
