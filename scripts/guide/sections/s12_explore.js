// Section 12 — Explore: finding frames by condition across all scenes; presets, the condition form,
// opening a result, ordering by value.
const LIST = 'section[aria-label="Objects"]';
const DETAILS = 'section[aria-label="Details"]';

module.exports = async (g) => {
  const index = g.readJson('scenes.json');
  const night = index.scenes.filter((s) => /night/i.test(s.description));
  const nightFrames = night.reduce((n, s) => n + s.frameCount, 0);
  g.fact('데이터: 설명에 "night"가 있는 장면은 3개, 프레임 121개', night.length === 3 && nightFrames === 121, night.map((s) => `${s.name} ${s.frameCount}`));

  const { context, page } = await g.open();
  await page.getByRole('button', { name: 'Explore', exact: true }).first().click();
  await page.waitForTimeout(4000);
  g.fact('처음에는 조건이 없어 404 / 404 프레임', /조건 없음: 모든 프레임이 나옵니다/.test(await g.bar(page)) && /404 \/ 404 frames/.test(await g.bar(page)), (await g.bar(page)).slice(0, 80));
  await page.getByRole('button', { name: 'Night', exact: true }).click();
  await page.waitForTimeout(2000);
  const bar = await g.bar(page);
  const head = await g.head(page);
  g.fact('프리셋 Night: 121 / 404 프레임, 장면 3개(데이터와 같다)', /밤 장면/.test(bar) && /121 \/ 404 frames/.test(bar) && /조건에 맞는 프레임 121개\(전체 404개\) · 장면 3개\(전체 10개\)/.test(head), { bar: bar.slice(0, 60), head: head.slice(-50) });
  const d = await g.text(page, DETAILS, 1200);
  g.fact('낮과 밤은 장면 설명에서 읽은 것이고 nuScenes에는 그 칸이 없다고 패널이 말한다', /낮과 밤은 장면 설명에서 읽은 것입니다\. nuScenes에는 낮과 밤을 적는 칸이 없습니다/.test(d), null);
  await page.mouse.move(900, 22);
  await g.shoot(page, 'explore', {
    marks: [
      [1, { sel: 'button', text: '^\\+ condition$' }, { pos: 'tr' }],
      [2, { sel: 'button', text: '^(Crowded|No-LiDAR boxes ≥ 10|Night|Model missed ≥ 15|Unlabelled\\? ≥ 3)$' }, { pos: 'tr' }],
      [3, LIST],
      [4, DETAILS],
    ],
  });
  await page.locator(`${LIST} li`).first().click();
  await page.waitForTimeout(3000);
  const opened = await g.text(page, DETAILS, 300);
  g.fact('결과 줄을 누르면 그 프레임이 열리고 패널이 "이 프레임은 조건에 맞습니다"라고 한다', /이 프레임은 조건에 맞습니다/.test(opened) && /Frame 1\/41/.test(await g.head(page)), opened.slice(0, 120));

  // The condition form.
  await page.locator('button', { hasText: '+ condition' }).click();
  await page.waitForSelector('[aria-label="Add a condition"]');
  await page.waitForTimeout(400);
  const form = await g.text(page, '[aria-label="Add a condition"]', 800);
  g.fact('+ condition은 조건을 만드는 창을 연다', form.length > 0, form.slice(0, 400));
  await g.shoot(page, 'explore-form', { clip: '[aria-label="Add a condition"]' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  // Order by value.
  await page.getByRole('button', { name: 'Crowded', exact: true }).click();
  await page.waitForTimeout(2000);
  await page.locator(`${LIST} select`).selectOption('value');
  await page.waitForTimeout(1500);
  const note = await page.evaluate(() => document.querySelector('[data-part="moments-note"]')?.getAttribute('title') || document.querySelector('[data-part="moments-note"]')?.innerText || '');
  g.fact('Largest value first는 가까운 프레임(같은 장면 앞뒤 몇 프레임)을 한 줄로 묶는다', /가까운 프레임을 한 줄로 묶습니다/.test(note) || /moment/.test(note), note.slice(0, 200));
  const rows = await page.locator(`${LIST} li`).evaluateAll((lis) => lis.slice(0, 6).map((li) => li.innerText.replace(/\s+/g, ' ').trim()));
  // A row: "#7scene-0916 20 +8 · #3–11 66 boxes" = frame #7, value 20, 8 more frames folded in (#3–11).
  const vals = rows.map((t) => Number((/scene-\d+ (\d+)/.exec(t) || [])[1]));
  const crowded = await page.getByRole('button', { name: 'Crowded', exact: true }).getAttribute('title');
  const condition = (await g.bar(page)).slice(0, 80);
  g.fact('Largest value first: 값이 큰 순간부터 나온다(Crowded의 값 20, 18, 18, 17 …)', vals.length > 3 && vals.every((v, i) => !Number.isNaN(v) && (i === 0 || vals[i - 1] >= v)), { vals, rows: rows.slice(0, 2), crowded, condition });
  await page.getByRole('button', { name: 'Clear search', exact: true }).click();
  await page.waitForTimeout(1500);
  g.fact('Clear search 뒤에는 다시 404 / 404', /404 \/ 404 frames/.test(await g.bar(page)), (await g.bar(page)).slice(-40));
  await context.close();
};
