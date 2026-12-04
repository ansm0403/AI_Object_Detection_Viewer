import { B, Bullets, C, K, Lead, Look, Shot, Steps } from '../_parts/ui';

/** (F13) Section 3 — one box: choosing it, the photo that sees it, the evidence line, SELECTED. */
export function Box() {
  return (
    <>
      <Lead>
        박스 하나를 고르면 목록, 3D 화면, 사진, 패널이 모두 그 물체를 가리킵니다. 고르는 곳은 셋입니다: 목록의 줄, 3D
        화면의 상자, 사진의 사각형.
      </Lead>
      <Shot id="box" alt="박스 하나를 고른 화면" caption="scene-0916, 1번 프레임에서 목록의 6dafc1(car)을 고른 화면." />
      <Look
        items={[
          [1, <><B>목록</B>: 고른 줄이 밝아집니다. 줄의 <C>BR</C>은 이 박스가 보이는 카메라(CAM_BACK_RIGHT)입니다.</>],
          [2, <><B>3D 화면</B>: 그 상자 위에 이름표(<C>car</C>)가 뜹니다.</>],
          [
            3,
            <>
              <B>카메라 사진</B>: 그 박스가 보이는 카메라로 바뀌고(처음의 CAM_FRONT → CAM_BACK_RIGHT), 박스 둘레로
              확대되어 3D 박스의 선이 그려집니다.
            </>,
          ],
          [4, <><B>썸네일</B>: 이 박스가 보이는 카메라에 표시가 붙습니다.</>],
          [
            5,
            <>
              <B>근거 한 줄</B>: <C>LiDAR 146 pts</C>는 박스 안의 LiDAR 점 수, <C>Visible 60–80%</C>는 nuScenes가 적어 둔
              &quot;카메라 사진에서 보이는 정도&quot;, <C>Seen by BR</C>은 보이는 카메라입니다.
            </>,
          ],
        ]}
      />
      <h3 className="mb-1 mt-6 text-base font-semibold text-zinc-100">패널의 SELECTED 칸</h3>
      <Shot id="box-selected" alt="SELECTED 칸" caption="같은 박스의 SELECTED 칸(패널을 아래로 굴린 곳)." />
      <Look
        items={[
          [1, <><C>Centre</C>: 박스 중심의 자리(m). 우리 차를 기준으로 x는 오른쪽, y는 위, z는 뒤쪽입니다.</>],
          [
            2,
            <>
              <C>Size</C>: 길이, 폭, 높이(m). 편집 화면(절 7)의 <C>Length</C> · <C>Width</C> · <C>Height</C>와 같은
              값입니다.
            </>,
          ],
          [3, <><C>2D box</C>: 지금 사진에서의 자리와 크기(픽셀). 왼쪽, 위 · 폭 × 높이입니다.</>],
        ]}
      />
      <h3 className="mb-1 mt-6 text-base font-semibold text-zinc-100">그 박스가 안 보이는 카메라를 고르면</h3>
      <Shot id="box-outside" alt="고른 박스가 안 보이는 카메라" caption="같은 박스를 고른 채 썸네일에서 CAM_BACK을 누른 화면." />
      <Look
        items={[
          [1, <>사진 위에 안내가 나옵니다: 고른 박스는 이 사진 밖에 있고, BR 사진에 보인다.</>],
          [2, <>표시가 붙은 썸네일(BR)을 누르면 그 박스가 보이는 사진으로 돌아갑니다.</>],
        ]}
      />
      <Steps
        items={[
          <>목록의 줄을 누릅니다. 3D 화면의 상자나 사진의 사각형을 눌러도 골라집니다.</>,
          <>썸네일을 눌러 다른 카메라로 봅니다. 고른 박스는 그대로입니다.</>,
          <>
            <K>Esc</K>를 누르면 선택이 풀립니다.
          </>,
        ]}
      />
      <Bullets
        title="헷갈리기 쉬운 것"
        items={[
          <>
            고르기만 해서는 아무것도 저장되지 않습니다. 편집 화면(<K>E</K>)을 열었다 닫기만 해도 마찬가지입니다.
          </>,
        ]}
      />
    </>
  );
}
