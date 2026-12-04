// Section 6 — practice mode: deliberately modified labels, the practice score, the answers.
const LIST = 'section[aria-label="Objects"]';
const DETAILS = 'section[aria-label="Details"]';

module.exports = async (g) => {
  const { context, page } = await g.open();
  const head = () => g.text(page, 'header');
  const reviewed = async () => Number((/Reviewed (\d+)/.exec(await head()) || [])[1]);
  const score = async () => {
    const t = await g.text(page, DETAILS);
    const m = /PRACTICE SCORE .*?(This frame Found .*?All frames Found \d+ \/ \d+)/.exec(t || '');
    return m ? m[1] : null;
  };

  // One real verdict first, to show that practice keeps its own record.
  await g.row(page, '34daad').click();
  await page.waitForTimeout(900);
  await page.keyboard.press('a');
  await page.waitForTimeout(700);

  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await page.waitForTimeout(6000);
  const h = await head();
  g.fact('Practice를 누르면 맨 위의 MEASURED가 PRACTICE · LABELS MODIFIED로 바뀐다', /PRACTICE · LABELS MODIFIED/.test(h) && !/MEASURED/.test(h.replace('LABELS MODIFIED', '')), h.slice(0, 90));
  g.fact('3D 화면의 이름표도 바뀐다: LIDAR MEASURED · BOXES MODIFIED (PRACTICE)', /LIDAR MEASURED · BOXES MODIFIED \(PRACTICE\)/.test(await g.text(page, 'section[aria-label="3D view"]', 120)), await g.text(page, 'section[aria-label="3D view"]', 60));
  const modes = await page.locator('[aria-label="Mode"] button').evaluateAll((bs) => bs.map((b) => `${b.innerText.trim()}:${b.disabled || b.getAttribute('aria-disabled') === 'true' ? 'off' : 'on'}`).join(' '));
  g.fact('연습 모드에서는 Explore와 Evaluate가 꺼진다', modes === 'Explore:off Review:on Evaluate:off', modes);
  g.fact('연습의 검수 기록은 따로다(실제로 1개를 검수했지만 연습은 0에서 시작)', (await reviewed()) === 0, await reviewed());
  const s0 = await score();
  g.fact('PRACTICE SCORE: 이 프레임에 일부러 바꾼 라벨 4개, 장면 전체에 242개', /This frame Found 0 \/ 4 Missed 0 False alarms 0 All frames Found 0 \/ 242/.test(s0 || ''), s0);

  // Which boxes were changed (read from the answers, then hidden again).
  await page.getByRole('button', { name: 'Reveal answers' }).click();
  await page.waitForTimeout(500);
  const answers = await page.evaluate(() => {
    const t = document.querySelector('section[aria-label="Details"]').innerText;
    return [...new Set(t.match(/\b[0-9a-f]{6}\b/g) || [])];
  });
  g.fact('Reveal answers를 누르면 이 프레임에서 바꾼 라벨 4개가 나온다', answers.length >= 4, answers);
  await page.getByRole('button', { name: /Hide answers/ }).click();
  await page.waitForTimeout(400);

  await g.row(page, answers[0]).click();
  await page.waitForTimeout(900);
  await page.keyboard.press('r');
  await page.waitForTimeout(600);
  g.fact('바꾼 라벨을 반려하면 Found가 오른다(Found 1 / 4)', /This frame Found 1 \/ 4/.test((await score()) || ''), await score());
  const plain = await page.evaluate((ans) => {
    const ids = [...document.querySelectorAll('section[aria-label="Objects"] span.font-mono[title]')].map((s) => s.title.slice(0, 6));
    return ids.find((id) => !ans.includes(id));
  }, answers);
  await g.row(page, plain).click();
  await page.waitForTimeout(900);
  await page.keyboard.press('r');
  await page.waitForTimeout(600);
  g.fact('바꾸지 않은 라벨을 반려하면 False alarms가 오른다', /False alarms 1/.test((await score()) || ''), await score());
  await g.row(page, answers[1]).click();
  await page.waitForTimeout(900);
  await page.keyboard.press('a');
  await page.waitForTimeout(700);
  g.fact('바꾼 라벨을 승인하면 Missed가 오른다', /Missed 1/.test((await score()) || ''), await score());

  await page.getByRole('button', { name: 'Reveal answers' }).click();
  await page.waitForTimeout(500);
  // A taller panel, so the answers fit: Hide photo.
  await page.locator('[data-part="photo-toggle"]').click();
  await page.waitForTimeout(600);
  await page.mouse.move(900, 22);
  // The score area: from its heading to the end of the answers.
  await page.evaluate(() => {
    const h = [...document.querySelectorAll('section[aria-label="Details"] *')].find((e) => e.children.length === 0 && /^practice score$/i.test(e.textContent.trim()));
    let box = h;
    while (box && !/All frames/.test(box.innerText.replace(/\s+/g, ' '))) box = box.parentElement;
    box.setAttribute('data-guide', 'score');
    box.scrollIntoView({ block: 'start' });
  });
  await page.waitForTimeout(300);
  const revealed = await g.text(page, '[data-guide="score"]', 600);
  const fits = await page.evaluate(() => {
    const a = document.querySelector('[data-guide="score"]').getBoundingClientRect();
    const d = document.querySelector('section[aria-label="Details"]').getBoundingClientRect();
    return { score: [Math.round(a.top), Math.round(a.bottom)], panel: [Math.round(d.top), Math.round(d.bottom)] };
  });
  g.fact('Hide photo로 패널을 키우면 점수 칸과 답이 한 번에 보인다', fits.score[1] <= fits.panel[1] && fits.score[0] >= fits.panel[0], fits);
  g.fact('답에는 무엇을 바꿨는지가 함께 나온다', answers.slice(0, 4).every((id) => revealed.includes(id)) && /(heading|size|position|class)/i.test(revealed), revealed.slice(0, 300));
  await g.shoot(page, 'practice-score', {
    clip: '[data-guide="score"]',
    marks: [
      [1, { sel: '[data-guide="score"] *', text: '^This frame Found 1 / 4' }, { pos: 'tr' }],
      [2, { sel: '[data-guide="score"] button', text: 'Hide answers' }, { pos: 'tr' }],
    ],
  });

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('section[aria-label="3D view"] canvas', { timeout: 60000 });
  await page.waitForTimeout(4000);
  g.fact('새로 고쳐도 연습 모드가 남는다', /PRACTICE · LABELS MODIFIED/.test(await head()), (await head()).slice(0, 90));
  await g.shoot(page, 'practice-header', {
    clip: { x: 0, y: 0, width: 720, height: 44 },
    marks: [
      [1, { sel: 'header span', text: '^PRACTICE · LABELS MODIFIED$' }, { pad: 2, pos: 'tr' }],
      [2, { sel: 'header button', text: 'Practice$' }, { pos: 'tr', pad: 2 }],
    ],
  });
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await page.waitForTimeout(6000);
  g.fact('Practice를 끄면 MEASURED와 실제 기록(1개)으로 돌아온다', /MEASURED/.test(await head()) && (await reviewed()) === 1, (await head()).slice(0, 120));
  await context.close();
};
