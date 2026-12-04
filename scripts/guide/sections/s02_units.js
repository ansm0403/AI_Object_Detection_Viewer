// Section 2 — scene, frame, box: the data's sizes, the timeline, the scene list, the language button.
const FRAMES = 'section[aria-label="Frames"]';
const BAR = `${FRAMES} button[aria-label^="Frame "]`;

module.exports = async (g) => {
  // The data: how long a scene is, how many frames, how far apart.
  const index = g.readJson('scenes.json');
  const per = index.scenes.map((s) => {
    const f = g.readJson(`scenes/${s.name}/frames.json`).frames;
    const ts = f.map((x) => x.timestamp);
    const gaps = ts.slice(1).map((t, i) => (t - ts[i]) / 1e6);
    return { name: s.name, frames: f.length, span: (ts[ts.length - 1] - ts[0]) / 1e6, gapMin: Math.min(...gaps), gapMax: Math.max(...gaps) };
  });
  const r = (k, f) => f(...per.map((p) => p[k]));
  const facts = {
    frames: [r('frames', Math.min), r('frames', Math.max)],
    span: [r('span', Math.min).toFixed(1), r('span', Math.max).toFixed(1)],
    gap: [r('gapMin', Math.min).toFixed(3), r('gapMax', Math.max).toFixed(3)],
  };
  g.fact('장면 하나는 19 ~ 20초다', r('span', Math.min) >= 19 && r('span', Math.max) <= 20.05, facts.span);
  g.fact('장면 하나에 프레임 39 ~ 41개다', facts.frames[0] === 39 && facts.frames[1] === 41, facts.frames);
  g.fact('프레임 간격은 0.4 ~ 0.6초다', r('gapMin', Math.min) >= 0.399 && r('gapMax', Math.max) <= 0.601, facts.gap);

  const { context, page } = await g.open();
  await g.shoot(page, 'timeline', {
    clip: FRAMES,
    maxW: 760,
    marks: [
      [1, 'SCENEBTN'],
      [2, { sel: `${FRAMES} button`, text: '^[‹›]$' }],
      [3, `${BAR}[aria-pressed="false"]`, { pos: 'tr' }],
      [4, `${BAR}[aria-pressed="true"]`],
      [5, `${FRAMES} [data-part="language"]`],
    ],
  });

  // A bar's height = that frame's box count ÷ the scene's largest count.
  const bars = await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((b) => ({
    n: Number(b.getAttribute('aria-label').match(/\/(\d+) reviewed/)[1]),
    h: b.firstElementChild.getBoundingClientRect().height,
  })), BAR);
  const max = Math.max(...bars.map((b) => b.n));
  const tallest = bars.find((b) => b.n === max).h;
  const worst = Math.max(...bars.map((b) => Math.abs(b.h / tallest - b.n / max)));
  g.fact('막대의 높이는 그 프레임의 박스 수에 비례한다(가장 많은 프레임이 가장 높다)', worst < 0.03, { bars: bars.length, max, worstGap: worst.toFixed(3) });

  await page.locator(BAR).nth(4).click();
  await page.waitForTimeout(800);
  const head5 = await page.evaluate(() => document.querySelector('header').innerText.replace(/\s+/g, ' '));
  g.fact('막대를 누르면 그 프레임으로 가고, 맨 위 줄의 프레임 번호와 박스 수가 바뀐다', new RegExp(`Frame 5/41 · ${bars[4].n} boxes`).test(head5), { head5, bar5: bars[4].n });

  const sceneText = () => page.evaluate((f) => document.querySelector(`${f} button`).innerText.replace(/\s+/g, ' '), FRAMES);
  await page.locator(`${FRAMES} button`, { hasText: '›' }).first().click();
  await page.waitForFunction(() => /Frame 1\//.test(document.querySelector('header').innerText) && !/→/.test(document.querySelector('section[aria-label="Frames"] button').innerText), null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const next = { scene: await sceneText(), header: await page.evaluate(() => document.querySelector('header').innerText.replace(/\s+/g, ' ')) };
  g.fact('›는 다음 장면을 열고, 장면을 옮기면 1번 프레임부터 시작한다', /8 \/ 10/.test(next.scene) && /Frame 1\//.test(next.header), next);
  await page.locator(`${FRAMES} button`, { hasText: '‹' }).first().click();
  await page.waitForFunction(() => /7 \/ 10/.test(document.querySelector('section[aria-label="Frames"] button').innerText), null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  g.fact('‹는 앞 장면을 연다', /scene-0916 7 \/ 10/.test(await sceneText()), await sceneText());

  // The scene list.
  await page.locator(`${FRAMES} button`).first().click();
  await page.waitForSelector('[role="listbox"]');
  await page.waitForTimeout(400);
  const list = await page.evaluate(() => {
    const l = document.querySelector('[role="listbox"]');
    const opts = [...l.querySelectorAll('[role="option"]')];
    return {
      options: opts.length,
      head: l.innerText.split('\n').slice(0, 5).join(' | '),
      night: opts.filter((o) => /\bnight\b/.test(o.innerText)).length,
      places: [...new Set(opts.map((o) => (o.innerText.match(/(singapore-\w+|boston-\w+)/) || [])[1]))],
      current: opts.filter((o) => o.getAttribute('aria-selected') === 'true').map((o) => o.innerText.split('\n')[0]),
    };
  });
  g.fact('장면 목록에 장면 10개가 있다', list.options === 10, list.options);
  g.fact('목록의 칸: 장면, 주행 · 설명, 프레임 수, 박스 수, 검수한 수', /SCENE \| DRIVE · DESCRIPTION \| FRAMES \| BOXES \| REVIEWED/.test(list.head), list.head);
  g.fact('목록에 낮/밤(밤 장면 3개), 날짜와 장소(싱가포르, 보스턴)가 있다', list.night === 3 && list.places.some((p) => /singapore/.test(p)) && list.places.some((p) => /boston/.test(p)), { night: list.night, places: list.places });
  g.fact('지금 장면이 목록에 표시된다', list.current.length === 1 && list.current[0] === 'scene-0916', list.current);
  await g.shoot(page, 'scenes', { clip: '[role="listbox"]', marks: [[1, '[role="option"][aria-selected="true"]']] });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // The language button: sentences change, names stay.
  const panel = () => page.evaluate(() => ({
    lang: document.documentElement.lang,
    button: document.querySelector('[data-part="language"]').innerText.trim(),
    text: document.querySelector('section[aria-label="Details"]').innerText,
  }));
  const ko = await panel();
  await g.shoot(page, 'lang-ko', { clip: 'section[aria-label="Details"]', maxH: 175 });
  await page.locator('[data-part="language"]').click();
  await page.waitForTimeout(500);
  const en = await panel();
  await g.shoot(page, 'lang-en', { clip: 'section[aria-label="Details"]', maxH: 175 });
  g.fact('한국어 브라우저는 한글로 열리고, 버튼에는 바뀔 언어(English)가 적혀 있다', ko.lang === 'ko' && ko.button === 'English' && ko.text.includes('검수할 박스를 고르세요'), { lang: ko.lang, button: ko.button });
  g.fact('버튼을 누르면 문장이 영어가 되고, 버튼은 한국어가 된다', en.lang === 'en' && en.button === '한국어' && en.text.includes('Select a box to review'), { lang: en.lang, button: en.button });
  const names = ['Approve', 'Reject', 'Unsure', 'SELECTED'];
  g.fact('버튼과 칸 이름은 두 언어에서 같다(Approve, Reject, Unsure, SELECTED)', names.every((n) => ko.text.includes(n) && en.text.includes(n)), names);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('[data-part="language"]', { timeout: 60000 });
  const again = await panel();
  g.fact('새로 고쳐도 고른 언어가 남는다', again.lang === 'en' && again.button === '한국어', { lang: again.lang, button: again.button });
  await context.close();
};
