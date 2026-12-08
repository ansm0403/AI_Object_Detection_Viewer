// Section 0 — what the tool is; the facts behind "먼저 알아 둘 것"; the guide link (가이드 / Guide) and the new tab.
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

  // The guide link: a word, right after Practice in Review (after the mode switch in the other modes).
  const LINK = () => {
    const a = document.querySelector('header [data-part="guide"]');
    if (!a) return null;
    const prev = a.previousElementSibling;
    return {
      href: a.getAttribute('href'),
      target: a.target,
      text: a.innerText.trim(),
      title: a.title,
      after: prev ? (prev.getAttribute('aria-label') || prev.innerText.trim()) : null,
    };
  };
  const link = await page.evaluate(LINK);
  g.fact('Review의 맨 위 줄에서 Practice 바로 뒤에 "가이드" 링크가 있다(/guide, 새 탭)', !!link && link.href === '/guide' && link.target === '_blank' && link.text === '가이드' && link.after === 'Practice', link);
  // From the start of the bar to just past the link.
  const header = await page.locator('header').boundingBox();
  const box = await page.locator('header [data-part="guide"]').boundingBox();
  await g.shoot(page, 'guide-link', {
    clip: { x: 0, y: 0, width: Math.ceil(box.x + box.width + 16), height: header.height },
    marks: [[1, 'header [data-part="guide"]', { pos: 'tr', pad: 3 }]],
  });
  {
    const en = await g.open({ locale: 'en-US' });
    const l = await en.page.evaluate(LINK);
    g.fact('영어 화면에서는 "Guide"다', !!l && l.text === 'Guide' && l.href === '/guide', l);
    await en.context.close();
  }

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

  // The link opens a new tab; the app tab is left as it was.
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
  g.fact('가이드를 누르면 새 탭에 /guide가 열린다', new URL(guide.url()).pathname === '/guide', guide.url());
  g.fact('앱 탭은 그대로다(주소, 맨 위 줄, 패널, 같은 3D 캔버스)', before === after, before === after ? 'same' : { before, after });
  await guide.close();

  await page.locator('[data-mode="evaluate"]').first().click();
  await page.waitForTimeout(4000);
  const evaluate = await page.evaluate(() => ({
    model: (document.querySelector('header [data-part="model-menu"]') || {}).innerText,
    caveat: document.body.innerText.includes('모델의 일반적인 성능이 아닙니다'),
  }));
  const evLink = await page.evaluate(() => {
    const a = document.querySelector('header [data-part="guide"]');
    const prev = a && a.previousElementSibling;
    return prev ? { text: a.innerText.trim(), prevButtons: [...prev.querySelectorAll('button')].map((b) => b.innerText.trim()) } : null;
  });
  g.fact('평가에서는 "가이드"가 모드 버튼 바로 뒤에 있다(한글 화면의 모드 버튼은 탐색 · 검수 · 평가 · 스트리밍)', !!evLink && evLink.text === '가이드' && ['탐색', '검수', '평가', '스트리밍'].every((name) => evLink.prevButtons.includes(name)), evLink);
  g.fact('Evaluate의 모델은 yolov8n이다', /yolov8n/.test(evaluate.model || ''), evaluate.model);
  g.fact('Evaluate 패널에 "모델의 일반적인 성능이 아닙니다"가 있다', evaluate.caveat, evaluate.caveat);
  await context.close();
};
