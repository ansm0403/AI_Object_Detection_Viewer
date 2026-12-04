// Section 3 — one box: choosing it (list, 3D view, photo), the photo that sees it, the evidence line,
// the SELECTED rows, a camera that does not see it, letting go.
const LIST = 'section[aria-label="Objects"]';
const CAM = 'section[aria-label="Camera image"]';
const THUMBS = 'section[aria-label="Camera thumbnails"]';
const DETAILS = 'section[aria-label="Details"]';

module.exports = async (g) => {
  const { context, page } = await g.open();
  const selected = () => g.text(page, `${LIST} li[data-selected="true"]`);
  const park = async () => { await page.mouse.move(900, 22); await page.waitForTimeout(400); };

  const camBefore = await g.text(page, CAM, 80);
  await g.row(page, '6dafc1').click();
  await page.waitForTimeout(900);
  await park();
  const cam = await g.text(page, CAM, 120);
  const details = await g.text(page, DETAILS);
  g.fact('목록의 줄을 누르면 그 박스가 골라진다', /6dafc1/.test((await selected()) || ''), await selected());
  g.fact('고르면 사진이 그 박스가 보이는 카메라(CAM_FRONT → CAM_BACK_RIGHT)로 바뀌고, 3D 박스의 선이 그려진다', /^CAM_FRONT /.test(camBefore) && /^CAM_BACK_RIGHT/.test(cam) && /3D box projected/.test(cam), { camBefore, cam });
  const tag = await page.evaluate(() => [...document.querySelectorAll('section[aria-label="3D view"] *')].some((e) => e.children.length === 0 && e.innerText.trim() === 'car' && e.getBoundingClientRect().width > 0));
  g.fact('3D 화면에 그 박스의 이름표(car)가 뜬다', tag, tag);
  g.fact('패널에 근거 한 줄: LiDAR 146 pts · Visible 60–80% · Seen by BR', /LiDAR 146 pts Visible 60–80% Seen by BR/.test(details), details.slice(0, 120));
  const sees = await page.locator(`${THUMBS} button[aria-label*="sees the selected box"]`).evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')));
  g.fact('그 박스가 보이는 썸네일에 표시가 붙는다(BR)', sees.length === 1 && /CAM_BACK_RIGHT/.test(sees[0]), sees);
  await g.shoot(page, 'box', {
    marks: [
      [1, `${LIST} li[data-selected="true"]`],
      [2, { sel: 'section[aria-label="3D view"] *', text: '^car$' }, { pad: 3, pos: 'tr' }],
      [3, CAM],
      [4, `${THUMBS} button[aria-pressed="true"]`, { pos: 'tr' }],
      [5, { sel: `${DETAILS} *`, text: '^LiDAR 146 pts Visible 60–80% Seen by BR$' }, { pos: 'l' }],
    ],
  });

  // The SELECTED rows.
  await page.evaluate(() => document.querySelector('[data-part="selected-facts"]').scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(300);
  const facts = await g.text(page, '[data-part="selected-facts"]');
  const centreTitle = await page.evaluate(() => [...document.querySelectorAll('[data-part="selected-facts"] [title]')].map((e) => e.title).find((t) => /x는 오른쪽/.test(t)));
  g.fact('SELECTED 칸: Centre · Size · 2D box 줄이 있다', /Centre 12\.33, 0\.97, 3\.32 Size 5\.10, 1\.96, 1\.65 2D box 557, 455 · 509×203/.test(facts), facts.slice(0, 120));
  g.fact('Centre의 설명: 우리 차 기준, x 오른쪽 · y 위 · z 뒤쪽(m)', !!centreTitle && /x는 오른쪽, y는 위, z는 뒤쪽/.test(centreTitle), centreTitle);
  await g.shoot(page, 'box-selected', {
    clip: '[data-part="selected-facts"]',
    maxH: 100,
    marks: [
      [1, { sel: '[data-part="selected-facts"] div', text: '^Centre ' }],
      [2, { sel: '[data-part="selected-facts"] div', text: '^Size ' }],
      [3, { sel: '[data-part="selected-facts"] div', text: '^2D box ' }],
    ],
  });
  await page.keyboard.press('e');
  await page.waitForTimeout(1200);
  const fields = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('input[data-field]')].map((i) => [i.dataset.field, i.value])));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  g.fact('Size의 세 숫자는 길이, 폭, 높이다(편집 화면의 Length, Width, Height와 같다)', fields.length === '5.10' && fields.width === '1.96' && fields.height === '1.65', fields);
  const editsAfter = await page.evaluate(() => Object.keys(localStorage).filter((k) => /edit/.test(k)).map((k) => localStorage.getItem(k)));
  g.fact('편집 화면을 열고 닫기만 하면 아무것도 저장되지 않는다', editsAfter.every((v) => !/6dafc1/.test(v)), editsAfter.length);

  // A camera that does not see the box.
  await page.locator(`${THUMBS} button[aria-label="CAM_BACK"]`).click();
  await page.waitForTimeout(800);
  await park();
  const outside = await g.text(page, CAM, 200);
  g.fact('그 박스가 안 보이는 카메라(CAM_BACK)를 고르면 사진 위에 "보이는 카메라"를 알려 준다', /고른 박스는 CAM_BACK 사진 밖에 있습니다 · BR 사진에 보입니다/.test(outside), outside);
  const cut = await page.evaluate(() => {
    const a = document.querySelector('section[aria-label="Camera image"]').getBoundingClientRect();
    const b = document.querySelector('section[aria-label="Camera thumbnails"]').getBoundingClientRect();
    return { x: a.left, y: a.top, width: a.width, height: b.bottom - a.top };
  });
  await g.shoot(page, 'box-outside', {
    clip: cut,
    marks: [
      [1, { sel: `${CAM} *`, text: '^고른 박스는 CAM_BACK 사진 밖에 있습니다' }],
      [2, `${THUMBS} button[aria-label*="sees the selected box"]`, { pos: 'tr' }],
    ],
  });

  g.fact('다른 카메라의 썸네일을 눌러도 고른 박스는 그대로다', /6dafc1/.test((await selected()) || ''), await selected());
  await page.locator(`${THUMBS} button[aria-label*="sees the selected box"]`).click();
  await page.waitForTimeout(800);
  await park();
  const back = await g.text(page, CAM, 120);
  g.fact('표시가 붙은 썸네일(BR)을 누르면 그 박스가 보이는 사진으로 돌아온다(확대된 채)', /^CAM_BACK_RIGHT/.test(back) && /3D box projected/.test(back), back);

  // Letting go, and choosing in the 3D view and in the photo.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  g.fact('Esc를 누르면 선택이 풀린다', (await selected()) === null, await selected());
  const v = await page.locator('section[aria-label="3D view"]').boundingBox();
  let via3d = null;
  for (let i = 0; i < 40 && !via3d; i++) {
    const x = v.x + v.width * (0.3 + 0.4 * ((i % 8) / 7));
    const y = v.y + v.height * (0.35 + 0.3 * (Math.floor(i / 8) / 4));
    await page.mouse.click(x, y);
    await page.waitForTimeout(250);
    via3d = await selected();
  }
  g.fact('3D 화면의 상자를 누르면 그 박스가 골라진다', via3d !== null, via3d);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.locator(`${CAM} svg rect`).first().click({ force: true });
  await page.waitForTimeout(600);
  g.fact('사진의 사각형을 눌러도 골라진다', (await selected()) !== null, await selected());
  await context.close();
};
