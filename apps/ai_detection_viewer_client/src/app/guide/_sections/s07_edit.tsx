import { B, Bullets, C, K, Lead, Look, Shot, Steps } from '../_parts/ui';

/** (F13) Section 7 — fixing a rejected box in the editor. */
export function Edit() {
  return (
    <>
      <Lead>
        반려한 박스는 그 자리에서 고칠 수 있습니다. 고친 값은 nuScenes 라벨 위에 덧씌워 저장되고, 원래 라벨은 바뀌지
        않습니다.
      </Lead>
      <Shot
        id="edit"
        alt="편집 화면"
        caption="a99167을 반려하고 E로 연 편집 화면. 위에서 본 화면에서 박스를 끌어 옮기고, Heading을 −40으로 바꾼 뒤입니다."
      />
      <Look
        items={[
          [
            1,
            <>
              <B>편집 줄</B>(필터 줄 자리): 고치는 박스, 반려 박스의 차례(<C>Rejected 2 / 2</C>), <C>Undo</C> ·{' '}
              <C>Redo</C> · <C>Revert to label</C> · <C>Done</C>.
            </>,
          ],
          [2, <><B>위에서 본 화면</B>: 상자 안을 끌면 박스가 옮겨집니다.</>],
          [3, <><B>옆에서 본 화면</B>: 박스를 옆에서 본 그림입니다.</>],
          [4, <><B>앞에서 본 화면</B>: 박스를 앞에서 본 그림입니다.</>],
          [
            5,
            <>
              <B>숫자 칸</B>: <C>Length</C> · <C>Width</C> · <C>Height</C>(m), <C>Heading</C>(방향, °),{' '}
              <C>Up/down</C>(위아래, m). 값을 치고 <K>Enter</K>를 누르면 그 값이 됩니다.
            </>,
          ],
          [6, <><B>라벨에서 바뀐 것</B>: 지금까지 바꾼 것을 한 줄로 보여 줍니다(<C>moved 0.72 m · turned +23.5°</C>).</>],
        ]}
      />
      <Steps
        items={[
          <>
            박스를 고르고 <K>E</K>를 누릅니다(패널의 <C>Edit box</C>와 같습니다).
          </>,
          <>위에서 본 화면에서 상자 안을 끌거나, 숫자 칸에 값을 칩니다.</>,
          <>
            <K>Ctrl</K>+<K>Z</K>로 한 단계 되돌리고, <K>Ctrl</K>+<K>Y</K>로 다시 합니다.
          </>,
          <>
            <K>N</K> / <K>P</K>를 누르면 아직 고치지 않은 다음 / 앞 반려 박스로 넘어갑니다. 이미 고친 박스는
            건너뜁니다.
          </>,
          <>
            <K>Esc</K>나 <C>Done</C>으로 검수 화면에 돌아옵니다.
          </>,
        ]}
      />
      <Bullets
        title="고친 뒤에 달라지는 것"
        items={[
          <>
            맨 위 줄에 <C>1 edited</C>가 생기고, 목록의 그 줄에 연필(✎)이 붙습니다.
          </>,
          <>
            판정은 그대로 반려입니다. 다만 고친 박스는 <C>left</C>(아직 고치지 않은 반려)에서 빠집니다:{' '}
            <C>2 rejected · 1 left</C>.
          </>,
          <>
            <B>Evaluate는 원래 라벨로 채점합니다.</B> 화면에도 &quot;원래 라벨 기준 · 고친 박스 1개는 반영되지
            않습니다&quot;라고 나옵니다.
          </>,
        ]}
      />
    </>
  );
}
