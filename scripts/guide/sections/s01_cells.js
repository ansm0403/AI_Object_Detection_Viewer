// Section 1 — the seven areas of the screen.
const CELLS = [
  [1, 'header'],
  [2, 'FILTERBAR'],
  [3, 'section[aria-label="Objects"]'],
  [4, 'section[aria-label="3D view"]'],
  [5, 'section[aria-label="Camera image"], section[aria-label="Camera thumbnails"]'],
  [6, 'section[aria-label="Details"]'],
  [7, 'section[aria-label="Frames"]'],
];

module.exports = async (g) => {
  const { context, page } = await g.open();
  await g.shoot(page, 'cells', { marks: CELLS });

  const scroll = await page.evaluate(() => {
    const d = document.documentElement;
    return { sh: d.scrollHeight, ch: d.clientHeight, sw: d.scrollWidth, cw: d.clientWidth };
  });
  g.fact('1536×700에서 페이지가 스크롤되지 않는다', scroll.sh <= scroll.ch && scroll.sw <= scroll.cw, scroll);
  const top = await page.evaluate(() => ({
    review: document.querySelector('header button[aria-pressed="true"]')?.innerText.trim(),
    scene: document.querySelector('section[aria-label="Frames"] button').innerText.replace(/\s+/g, ' '),
    header: document.querySelector('header').innerText.replace(/\s+/g, ' '),
  }));
  g.fact('처음 화면은 Review 모드, scene-0916(7 / 10), 1번 프레임이다', top.review === 'Review' && /scene-0916 7 \/ 10/.test(top.scene) && /Frame 1\/41/.test(top.header), top);

  const scene = g.readJson('scenes/scene-0916/frames.json');
  const sum = scene.frames.reduce((s, f) => s + f.annotations.length, 0);
  const shown = Number((top.header.match(/Reviewed\s+\d+\s*\/\s*(\d+)/) || [])[1]);
  const listed = g.readJson('scenes.json').scenes.find((s) => s.name === 'scene-0916').boxCount;
  g.fact('Reviewed의 2424는 scene-0916의 41개 프레임의 박스를 모두 더한 값이다', shown === 2424 && sum === 2424 && listed === 2424 && scene.frames.length === 41, { shown, sum, listed, frames: scene.frames.length });

  const rects = () =>
    page.evaluate((cells) => cells.map(([, sel]) => {
      if (sel === 'FILTERBAR') sel = null;
      const els = sel ? [...document.querySelectorAll(sel)] : [document.querySelector('main').parentElement.children[1]];
      const r = els.filter(Boolean).map((e) => e.getBoundingClientRect());
      if (!r.length) return 'missing';
      return [Math.min(...r.map((x) => x.left)), Math.min(...r.map((x) => x.top)), Math.max(...r.map((x) => x.right)), Math.max(...r.map((x) => x.bottom))].map(Math.round).join(',');
    }), CELLS);
  const panelHead = () => page.evaluate(() => document.querySelector('section[aria-label="Details"]').innerText.trim().split('\n')[0]);
  const seen = { Review: { rects: await rects(), panel: await panelHead() } };
  for (const mode of ['Explore', 'Evaluate']) {
    await page.getByRole('button', { name: mode, exact: true }).first().click();
    await page.waitForTimeout(4000);
    seen[mode] = { rects: await rects(), panel: await panelHead() };
  }
  const same = ['Explore', 'Evaluate'].every((m) => seen[m].rects.every((r, i) => {
    const a = r.split(',').map(Number);
    const b = seen.Review.rects[i].split(',').map(Number);
    return r !== 'missing' && a.every((v, k) => Math.abs(v - b[k]) <= 1);
  }));
  g.fact('Explore · Review · Evaluate에서 일곱 칸의 자리가 같다', same, seen);
  const heads = new Set(Object.values(seen).map((s) => s.panel));
  g.fact('모드마다 패널의 내용(제목)이 다르다', heads.size === 3, [...heads]);

  await page.getByRole('button', { name: 'Review', exact: true }).first().click();
  await page.waitForTimeout(3000);
  const inner = await page.evaluate(() => {
    const scrolls = (sel) => [...document.querySelectorAll(`${sel} *`)].some((e) => {
      const o = getComputedStyle(e).overflowY;
      return (o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 1;
    });
    return { list: scrolls('section[aria-label="Objects"]'), panel: scrolls('section[aria-label="Details"]') };
  });
  g.fact('목록과 패널은 안쪽에서 스크롤된다', inner.list && inner.panel, inner);
  const ego = await page.evaluate(() => document.querySelector('section[aria-label="3D view"]').innerText.includes('우리 차의 위치 표시 · 실제 크기가 아닙니다'));
  g.fact('3D 화면 왼쪽 아래에 "우리 차의 위치 표시 · 실제 크기가 아닙니다"가 있다', ego, ego);
  await context.close();
};
