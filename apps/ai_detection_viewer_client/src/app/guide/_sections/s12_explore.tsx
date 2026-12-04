import { B, Bullets, C, Lead, Look, Shot, Steps } from '../_parts/ui';

/** (F13) Section 12 — Explore: finding frames by condition in every scene. */
export function Explore() {
  return (
    <>
      <Lead>
        <C>Explore</C>는 모든 장면(프레임 404개)에서 조건에 맞는 프레임을 찾습니다. 조건이 없으면 404개가 모두 나옵니다.
      </Lead>
      <Shot id="explore" alt="Explore 화면" caption="프리셋 Night을 누른 화면: 121 / 404 프레임, 장면 3개." />
      <Look
        items={[
          [1, <><C>+ condition</C>: 조건을 만드는 창을 엽니다(아래).</>],
          [
            2,
            <>
              <B>프리셋</B>: 미리 만든 검색 다섯. 예를 들어 <C>Crowded</C>는 &quot;우리 차에서 20 m 안에 사람이 5명 이상인
              프레임&quot;, <C>Night</C>는 밤 장면입니다. 켜진 프리셋을 다시 누르면 검색을 지웁니다.
            </>,
          ],
          [3, <><B>찾은 프레임</B>(<C>MATCHES</C>): 장면별로 묶인 목록. 줄을 누르면 그 프레임이 열립니다.</>],
          [4, <><B>패널</B>: 장면마다 조건에 맞는 프레임 수.</>],
        ]}
      />
      <Shot id="explore-form" alt="조건을 만드는 창" caption="+ condition으로 여는 창." />
      <p className="mb-2 max-w-[760px]">
        종류(예: 어떤 클래스의 물체, LiDAR 점이 없는 박스, 밤 장면, 모델이 놓친 라벨)를 고르고, 클래스 · 거리(
        <C>Within (m)</C>) · 최소 개수(<C>At least</C>)를 넣고 <C>Add</C>를 누릅니다. 거리는 우리 차에서 3D 박스의 중심까지
        잰 값입니다.
      </p>
      <Steps
        items={[
          <>프리셋을 누르거나 조건을 만듭니다.</>,
          <>
            결과 줄을 누릅니다. 그 프레임이 열리고 패널이 &quot;이 프레임은 조건에 맞습니다&quot;라고 합니다.
          </>,
          <>
            값이 있는 조건이면 <C>Order</C>를 <C>Largest value first</C>로 바꿉니다. 값이 큰 순간부터 나옵니다.
          </>,
          <>
            <C>Clear search</C>로 조건을 모두 지웁니다.
          </>,
        ]}
      />
      <Bullets
        title="헷갈리기 쉬운 것"
        items={[
          <>
            <B>낮과 밤은 장면 설명에서 읽은 것입니다.</B> nuScenes에는 낮과 밤을 적는 칸이 없습니다(패널에도 적혀
            있습니다).
          </>,
          <>
            <C>Largest value first</C>에서는 가까운 프레임을 한 줄로 묶습니다. 값이 가장 큰 프레임이 대표로 나오고, 같은
            장면의 앞뒤 4프레임(약 2초) 안의 프레임은 그 줄에 들어갑니다(<C>+8 · #3–11</C>). 모든 프레임을 보려면{' '}
            <C>Scene order</C>를 고릅니다.
          </>,
        ]}
      />
    </>
  );
}
