// Section 4 — following one object across frames: Follow (the 3D camera) and Path (the line).
const FRAMES = 'section[aria-label="Frames"]';
const VIEW = 'section[aria-label="3D view"]';

module.exports = async (g) => {
  const { context, page } = await g.open();
  const follow = page.locator(`${FRAMES} button`, { hasText: /Follow/ });
  const path = page.locator('[data-part="path-switch"]');
  const centre = async () => {
    const t = await g.text(page, '[data-part="selected-facts"]');
    const m = /Centre (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)/.exec(t || '');
    return m ? m.slice(1).map(Number) : null;
  };

  g.fact('처음에는 Follow와 Path가 꺼져 있다', (await follow.getAttribute('aria-pressed')) === 'false' && (await path.getAttribute('aria-pressed')) === 'false', null);
  await path.click();
  await page.waitForTimeout(500);
  const empty = await g.text(page, VIEW, 400);
  g.fact('고른 박스가 없으면 Path는 "박스를 고르면 지나간 길이 보입니다"라고만 한다', /박스를 고르면 지나간 길이 보입니다/.test(empty), empty.slice(0, 120));

  // The bus 8a26f7 moves 38.2 m through the scene's 41 frames (the most of any box in frame 1).
  await g.row(page, '8a26f7').click();
  await page.waitForTimeout(900);
  await page.mouse.move(900, 22);
  await page.waitForTimeout(400);
  const legend = await g.text(page, VIEW, 400);
  g.fact('Path를 켜고 박스를 고르면 범례 두 줄: 점 = 프레임마다의 박스 위치(약 0.5초 간격), 선 = 이은 직선(잰 것이 아님)', /프레임마다의 박스 위치 \(약 0\.5초 간격\)/.test(legend) && /프레임 사이를 이은 직선 — 잰 것이 아닙니다/.test(legend), legend.slice(0, 160));
  const title = await path.getAttribute('title');
  g.fact('Path 버튼의 설명: 밝은 쪽이 지나온 길, 어두운 쪽이 앞으로 갈 길', /밝은 쪽이 지나온 길, 어두운 쪽이 앞으로 갈 길/.test(title || ''), title);

  // Follow: the 3D camera looks at the chosen box, frame after frame.
  await follow.click();
  await page.waitForTimeout(1500);
  g.fact('Follow를 누르면 Following으로 바뀐다', (await follow.innerText()).includes('Following') && (await follow.getAttribute('aria-pressed')) === 'true', await follow.innerText());
  await page.locator(`${FRAMES} button[aria-label^="Frame 10:"]`).click();
  await page.waitForTimeout(2500);
  const c10 = await centre();
  const t10 = await g.camera3d(page);
  const gap = c10 && t10 ? Math.hypot(c10[0] - t10[0], c10[2] - t10[2]) : null;
  g.fact('Follow를 켜면 프레임을 옮겨도 3D 화면이 고른 박스를 바라본다(10번 프레임: 바라보는 점과 박스 중심의 수평 거리 < 0.5 m)', gap !== null && gap < 0.5, { centre: c10, target: t10, gap: gap && gap.toFixed(2) });
  await page.mouse.move(900, 22);
  await page.waitForTimeout(400);
  await g.shoot(page, 'path', {
    clip: VIEW,
    marks: [
      [1, { sel: `${VIEW} *`, text: '^프레임마다의 박스 위치 \\(약 0\\.5초 간격\\) 프레임 사이를 이은 직선 — 잰 것이 아닙니다$' }],
    ],
  });
  await g.shoot(page, 'path-buttons', {
    clip: FRAMES,
    maxW: 340,
    marks: [
      [1, { sel: `${FRAMES} button`, text: 'Following$' }],
      [2, '[data-part="path-switch"]', { pos: 'tr' }],
    ],
  });
  await follow.click();
  await page.waitForTimeout(400);
  g.fact('Follow를 다시 누르면 꺼진다', (await follow.getAttribute('aria-pressed')) === 'false', await follow.innerText());
  await context.close();
};
