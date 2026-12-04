import { B, Bullets, C, Card, K, Lead, Look, Shot } from '../_parts/ui';

/** (F13) Section 5 — verdicts: approve, reject (reasons, note), unsure, clear; the counts. */
export function Review() {
  return (
    <>
      <Lead>
        박스를 고르고 키 하나로 판정합니다: <K>A</K> 승인, <K>R</K> 반려, <K>U</K> 판단 불가. 판정은 이 브라우저에
        저장됩니다.
      </Lead>
      <Card title="키마다 하는 일">
        <ul className="space-y-1">
          <li>
            <K>A</K> 승인: 판정을 남기고 목록의 다음 미검수 박스로 넘어갑니다.
          </li>
          <li>
            <K>R</K> 반려: 판정을 남기고 <B>그 박스에 머뭅니다</B>. 이어서 이유를 고르거나 <K>E</K>로 고칠 수 있습니다(절 7).
          </li>
          <li>
            <K>U</K> 판단 불가: 판정을 남기고 다음 미검수 박스로 넘어갑니다.
          </li>
          <li>
            <K>C</K> 판정 지우기: 판정한 박스를 다시 고르면 쓸 수 있습니다.
          </li>
          <li>
            <K>J</K> / <K>K</K>: 목록의 다음 줄 / 앞 줄로 갑니다.
          </li>
        </ul>
      </Card>
      <Shot id="review-panel" alt="반려한 박스의 패널" caption="a99167을 반려하고, 이유 2를 켜고, 메모를 적은 패널." />
      <Look
        items={[
          [1, <><B>판정 버튼</B>: 키와 같습니다(<C>Approve A</C> · <C>Reject R</C> · <C>Unsure U</C>). 지금 판정이 켜집니다.</>],
          [
            2,
            <>
              <B>반려 이유</B>: 반려하면 여섯 개가 나오고 &quot;이유를 고르세요&quot;라고 합니다. 숫자 키 <K>1</K> ~{' '}
              <K>6</K>으로 켜고 끕니다. 여러 개를 함께 켤 수 있습니다.
            </>,
          ],
          [3, <><B>메모</B>(선택): 누르고 적은 뒤 <K>Enter</K>로 나옵니다.</>],
        ]}
      />
      <Shot id="review-header" alt="맨 위 줄의 검수 개수" caption="승인 하나, 반려 하나, 판단 불가 하나를 한 뒤의 맨 위 줄." />
      <Look
        items={[
          [1, <><C>Reviewed 3 / 2424 · this scene</C>: 이 장면에서 판정한 박스 수 / 이 장면의 박스 수.</>],
          [
            2,
            <>
              <C>1 rejected · 1 left</C>: 반려한 박스 수와, 그중 아직 고치지 않은 수(절 7). 옆의 <C>1 unsure</C>는
              판단 불가의 수입니다.
            </>,
          ],
        ]}
      />
      <Bullets
        title="헷갈리기 쉬운 것"
        items={[
          <>
            박스를 고른 지 <B>0.4초 안에</B> 누른 판정 키는 받지 않습니다. 고르자마자 누르면 아무 일도 없습니다.
          </>,
          <>메모를 적는 동안에는 단축키가 듣지 않습니다(a, u, r을 쳐도 글자만 들어갑니다).</>,
          <>박스를 고르지 않고 누른 판정 키도 아무 일도 하지 않습니다.</>,
          <>
            판정은 목록의 줄에도 표시되고, 패널의 <C>Frame 1 · 1/40</C>과 목록의 <C>39 to review</C>도 함께 바뀝니다.
          </>,
        ]}
      />
    </>
  );
}
