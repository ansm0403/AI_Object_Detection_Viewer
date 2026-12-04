import { B, Bullets, C, Lead, Look, Shot, Steps } from '../_parts/ui';

/** (F13) Section 4 — following one object across frames: Follow and Path. */
export function Path() {
  return (
    <>
      <Lead>
        한 물체가 장면 안에서 어떻게 움직였는지 따라가는 버튼이 둘 있습니다. 둘 다 타임라인에 있고, 고른 박스에 대해
        동작합니다.
      </Lead>
      <Shot id="path-buttons" alt="타임라인의 Follow와 Path" caption="둘 다 켠 상태의 타임라인 왼쪽." />
      <Look
        items={[
          [
            1,
            <>
              <C>Follow</C>(켜면 <C>Following</C>): 3D 화면이 고른 박스를 바라봅니다. 프레임을 옮겨도 계속 그 박스를
              가운데에 둡니다. 다시 누르면 꺼집니다.
            </>,
          ],
          [2, <><C>Path</C>: 고른 박스가 이 장면에서 지나간 길을 3D 화면에 그립니다.</>],
        ]}
      />
      <Shot
        id="path"
        alt="Path를 켠 3D 화면"
        caption="버스 8a26f7을 고르고 Follow와 Path를 켠 뒤 10번 프레임으로 옮긴 3D 화면. 이 버스는 41개 프레임 동안 38.2m를 움직입니다."
      />
      <Look
        items={[
          [
            1,
            <>
              <B>범례</B>: 점은 프레임마다의 박스 위치(약 0.5초 간격)이고, 선은 그 점을 이은 직선입니다. 선은 잰 것이
              아닙니다. 밝은 쪽이 지나온 길, 어두운 쪽이 앞으로 갈 길입니다.
            </>,
          ],
        ]}
      />
      <Steps
        items={[
          <>박스를 고릅니다.</>,
          <>
            <C>Path</C>를 누릅니다. <C>Follow</C>도 누르고 막대를 옮겨 봅니다.
          </>,
        ]}
      />
      <Bullets
        title="헷갈리기 쉬운 것"
        items={[
          <>박스를 고르지 않으면 3D 화면에 &quot;박스를 고르면 지나간 길이 보입니다&quot;만 나옵니다.</>,
          <>
            선은 0.5초 사이를 곧게 이은 것입니다. 그 사이에 실제로 어떻게 움직였는지는 데이터에 없습니다.
          </>,
        ]}
      />
    </>
  );
}
