// Section 0 — what the tool is; the facts behind "먼저 알아 둘 것"; the ? link and the new tab.
module.exports = async (g) => {
  const index = g.readJson('scenes.json');
  g.fact('장면은 10개다', index.scenes.length === 10, index.scenes.length);
  g.fact('데이터는 nuScenes v1.0-mini다', index.source.dataset === 'nuScenes' && index.source.version === 'v1.0-mini', index.source);

  const { context, page } = await g.open();
  const badge = await page.evaluate(() => {
    const e = [...document.querySelectorAll('header [title]')].find((x) => x.innerText.trim() === 'MEASURED');
    return e ? { text: e.innerText.trim(), title: e.title } : null;
  });
  g.fact('맨 위 줄에 MEASURED가 있고, 설명은 "실측 3D"다', !!badge && /실측 3D/.test(badge.title), badge);

  const link = await page.evaluate(() => {
    const a = document.querySelector('header [data-part="guide"]');
    if (!a) return null;
    const r = a.getBoundingClientRect();
    return { href: a.getAttribute('href'), target: a.target, text: a.innerText.trim(), title: a.title, fromRight: Math.round(innerWidth - r.right) };
  });
  g.fact('맨 위 줄 오른쪽 끝에 ? 링크가 있다(/guide, 새 탭)', !!link && link.href === '/guide' && link.target === '_blank' && link.text === '?' && link.fromRight < 30, link);
  // From the start of the bar's right-hand group (frame, review counts, Export, ?) to the window's edge.
  const header = await page.locator('header').boundingBox();
  const right = await page.locator('header > div').last().boundingBox();
  await g.shoot(page, 'guide-link', {
    clip: { x: right.x - 12, y: 0, width: 1536 - (right.x - 12), height: header.height },
    marks: [[1, 'header [data-part="guide"]', { pos: 'l', pad: 3 }]],
  });

  // A verdict stays in this browser: stored in localStorage, no request that writes anything.
  const writes = [];
  page.on('request', (r) => { if (!['GET', 'HEAD'].includes(r.method())) writes.push(`${r.method()} ${r.url()}`); });
  await page.locator('section[aria-label="Objects"] li').first().click();
  await page.waitForTimeout(700);
  await page.keyboard.press('a');
  await page.waitForTimeout(700);
  const stored = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.startsWith('ai-detection-viewer.review')).map((k) => `${k} (${localStorage.getItem(k).length} chars)`),
  );
  const reviewed = await page.evaluate(() => (document.querySelector('header').innerText.match(/Reviewed\s+(\d+)/) || [])[1]);
  g.fact('판정 하나가 이 브라우저(localStorage)에 저장된다', stored.length > 0 && reviewed === '1', { stored, reviewed });
  g.fact('판정해도 서버로 보내는 요청이 없다', writes.length === 0, writes);

  // The ? opens a new tab; the app tab is left as it was.
  const state = () =>
    page.evaluate(() => {
      const c = document.querySelector('section[aria-label="3D view"] canvas');
      c.__guideMark = c.__guideMark || 'same';
      return JSON.stringify({
        url: location.href,
        header: document.querySelector('header').innerText.replace(/\s+/g, ' '),
        details: document.querySelector('section[aria-label="Details"]').innerText.replace(/\s+/g, ' ').slice(0, 400),
        canvas: c.__guideMark,
      });
    });
  const before = await state();
  const [guide] = await Promise.all([context.waitForEvent('page'), page.locator('header [data-part="guide"]').click()]);
  await guide.waitForLoadState('load');
  await page.waitForTimeout(500);
  const after = await state();
  g.fact('?를 누르면 새 탭에 /guide가 열린다', new URL(guide.url()).pathname === '/guide', guide.url());
  g.fact('앱 탭은 그대로다(주소, 맨 위 줄, 패널, 같은 3D 캔버스)', before === after, before === after ? 'same' : { before, after });
  await guide.close();

  await page.getByRole('button', { name: 'Evaluate', exact: true }).first().click();
  await page.waitForTimeout(4000);
  const evaluate = await page.evaluate(() => ({
    model: (document.querySelector('header [data-part="model-menu"]') || {}).innerText,
    caveat: document.body.innerText.includes('모델의 일반적인 성능이 아닙니다'),
  }));
  g.fact('Evaluate의 모델은 yolov8n이다', /yolov8n/.test(evaluate.model || ''), evaluate.model);
  g.fact('Evaluate 패널에 "모델의 일반적인 성능이 아닙니다"가 있다', evaluate.caveat, evaluate.caveat);
  await context.close();
};
