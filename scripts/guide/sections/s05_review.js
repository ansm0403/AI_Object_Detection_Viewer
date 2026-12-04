// Section 5 — verdicts: A / R / U, reasons and the note, C, J / K, the 0.4 s guard, the counts.
const LIST = 'section[aria-label="Objects"]';
const DETAILS = 'section[aria-label="Details"]';

module.exports = async (g) => {
  const { context, page } = await g.open();
  const selected = () => g.text(page, `${LIST} li[data-selected="true"]`);
  const head = () => g.text(page, 'header');
  const reviewed = async () => Number((/Reviewed (\d+)/.exec(await head()) || [])[1]);
  const toReview = async () => Number((/(\d+) to review/.exec((await g.text(page, LIST, 300)) || '') || [])[1]);
  const status = (id) => g.row(page, id).evaluate((li) => [...li.querySelectorAll('[title]')].map((t) => t.title).pop());

  await page.keyboard.press('a');
  await page.waitForTimeout(500);
  g.fact('고른 박스가 없을 때 A를 눌러도 아무 일도 없다', (await reviewed()) === 0, await reviewed());

  await g.row(page, '34daad').click();
  await page.waitForTimeout(80);
  await page.keyboard.press('a');
  await page.waitForTimeout(400);
  g.fact('박스를 고른 지 0.4초 안에 누른 키는 판정으로 받지 않는다(0.08초 뒤의 A)', (await reviewed()) === 0, await reviewed());
  await page.waitForTimeout(500);
  await page.keyboard.press('a');
  await page.waitForTimeout(700);
  g.fact('A(승인): 판정이 남고 다음 미검수 박스로 넘어간다(34daad → ca5b3c)', (await reviewed()) === 1 && /ca5b3c/.test((await selected()) || ''), { reviewed: await reviewed(), selected: await selected() });
  g.fact('맨 위 줄, 패널, 목록의 숫자가 함께 바뀐다(Reviewed 1 / 2424, Frame 1 · 1/40, 39 to review)', /Frame 1 · 1\/40/.test(await g.text(page, DETAILS, 60)) && (await toReview()) === 39, { panel: await g.text(page, DETAILS, 30), toReview: await toReview() });

  await g.row(page, 'a99167').click();
  await page.waitForTimeout(700);
  await page.keyboard.press('r');
  await page.waitForTimeout(600);
  const afterR = await g.text(page, DETAILS);
  g.fact('R(반려): 다음으로 넘어가지 않고 머문다', /a99167/.test((await selected()) || ''), await selected());
  g.fact('반려하면 사유 여섯 개가 나오고 "이유를 고르세요"라고 한다', /이유를 고르세요/.test(afterR) && /1 Wrong class 2 Wrong size 3 Wrong position 4 Wrong heading 5 Not an object 6 Other/.test(afterR), afterR.slice(0, 260));
  g.fact('맨 위 줄에 "1 rejected · 1 left"', /1 rejected · 1 left/.test(await head()), await head());
  await page.keyboard.press('2');
  await page.waitForTimeout(300);
  await page.keyboard.press('4');
  await page.waitForTimeout(300);
  const on = await page.evaluate(() => [...document.querySelectorAll('section[aria-label="Details"] button[aria-pressed="true"]')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()).filter((t) => /^[1-6] /.test(t)));
  g.fact('숫자 키로 사유를 켠다. 여러 개를 함께 켤 수 있다(2, 4)', on.join('|') === '2 Wrong size|4 Wrong heading', on);
  await page.keyboard.press('4');
  await page.waitForTimeout(300);
  const note = page.locator(`${DETAILS} input[aria-label="Review note"]`);
  g.fact('메모 칸이 있다("메모 (선택)")', (await note.getAttribute('placeholder')) === '메모 (선택)', await note.getAttribute('placeholder'));
  await note.click();
  await page.keyboard.type('뒤쪽이 짧아 보임');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  g.fact('Enter를 누르면 메모 칸에서 나온다', (await page.evaluate(() => document.activeElement.tagName)) === 'BODY', await page.evaluate(() => document.activeElement.tagName));
  await page.mouse.move(900, 22);
  await g.shoot(page, 'review-panel', {
    clip: DETAILS,
    maxH: 232,
    marks: [
      [1, { sel: `${DETAILS} button`, text: '(Approve A|Rejected R|Unsure U)$' }],
      [2, { sel: `${DETAILS} button`, text: '^[1-6] ' }, { pos: 'tr' }],
      [3, `${DETAILS} input[aria-label="Review note"]`, { pos: 'tr' }],
    ],
  });
  await note.click();
  await page.keyboard.type(' aur');
  await page.waitForTimeout(300);
  g.fact('메모를 치는 동안에는 단축키가 듣지 않는다(a, u, r을 쳐도 판정 그대로)', (await reviewed()) === 2 && /a99167/.test((await selected()) || ''), { reviewed: await reviewed(), selected: await selected() });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);

  await g.row(page, 'e2878e').click();
  await page.waitForTimeout(700);
  await page.keyboard.press('u');
  await page.waitForTimeout(700);
  g.fact('U(판단 불가): 판정이 남고 다음 미검수 박스로 넘어간다', !/e2878e/.test((await selected()) || '') && /1 unsure/.test(await head()), { selected: await selected(), head: await head() });
  await g.shoot(page, 'review-header', {
    clip: 'header > div:last-child',
    pad: 6,
    marks: [
      [1, { sel: 'header *', text: '^Reviewed 3 / 2424' }, { pad: 2 }],
      [2, '[data-part="rejected-left"]', { pad: 2 }],
    ],
  });
  await g.row(page, 'e2878e').click();
  await page.waitForTimeout(700);
  const judged = await g.text(page, DETAILS, 300);
  g.fact('판정한 박스를 다시 고르면 지금 판정과 "C clear"가 보인다', /Unsure/.test(judged) && /C clear/.test(judged), judged.slice(0, 200));
  await page.keyboard.press('c');
  await page.waitForTimeout(600);
  g.fact('C를 누르면 판정이 지워진다', !/1 unsure/.test(await head()) && (await reviewed()) === 2, await head());

  const first = await selected();
  await page.keyboard.press('j');
  await page.waitForTimeout(600);
  const afterJ = await selected();
  await page.keyboard.press('k');
  await page.waitForTimeout(600);
  g.fact('J는 목록의 다음 줄, K는 앞 줄로 간다', afterJ !== first && (await selected()) === first, { first, afterJ, back: await selected() });
  const st = await status('a99167');
  g.fact('목록의 줄에 판정이 표시된다(a99167: Rejected)', /Rejected/.test(st || ''), st);
  await context.close();
};
