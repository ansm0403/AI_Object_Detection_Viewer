import { B, Bullets, C, Lead, Look, Shot, Steps } from '../_parts/ui';

/** (F13) Section 6 — practice mode: labels changed on purpose, the score, the answers. */
export function Practice() {
  return (
    <>
      <Lead>
        연습 모드는 같은 장면에서 라벨 몇 개를 <B>일부러 틀리게 바꿔 둔</B> 데이터입니다. 틀린 라벨을 찾아 반려하면서
        검수를 연습합니다. 연습의 판정은 실제 기록과 따로 저장됩니다.
      </Lead>
      <Shot id="practice-header" alt="연습 모드의 맨 위 줄" caption="연습 모드를 켠 맨 위 줄의 왼쪽." />
      <Look
        items={[
          [
            1,
            <>
              <C>PRACTICE · LABELS MODIFIED</C>: 지금 화면의 라벨은 nuScenes의 원래 라벨이 아닙니다. 평소의{' '}
              <C>MEASURED</C> 자리에 나옵니다. 3D 화면의 이름표도 <C>LIDAR MEASURED · BOXES MODIFIED (PRACTICE)</C>로
              바뀝니다.
            </>,
          ],
          [2, <><C>Practice</C>: 연습 모드를 켜고 끕니다.</>],
        ]}
      />
      <Shot
        id="practice-score"
        alt="연습 점수와 답"
        caption="바꾼 라벨 하나를 반려, 하나를 승인하고, 바꾸지 않은 라벨 하나를 반려한 뒤 Reveal answers를 누른 칸."
      />
      <Look
        items={[
          [
            1,
            <>
              <B>연습 점수</B>: <C>Found</C>(찾음)는 바꾼 라벨을 반려한 수, <C>Missed</C>(놓침)는 바꾼 라벨을 승인한 수,{' '}
              <C>False alarms</C>(헛짚음)는 바꾸지 않은 라벨을 반려한 수입니다. 위 줄은 이 프레임, 아래 줄은 장면
              전체입니다. scene-0916의 1번 프레임에는 바꾼 라벨이 4개, 장면 전체에는 242개 있습니다.
            </>,
          ],
          [
            2,
            <>
              <C>Reveal answers</C> / <C>Hide answers</C>: 답을 보이고 가립니다. 답에는 바꾼 라벨과 무엇을
              바꿨는지(<C>position</C>, <C>heading</C>, <C>size</C>)가 나옵니다.
            </>,
          ],
        ]}
      />
      <Steps
        items={[
          <>
            맨 위 줄의 <C>Practice</C>를 누릅니다.
          </>,
          <>박스를 하나씩 고르며 틀려 보이는 것을 반려합니다(절 5의 키).</>,
          <>
            <C>Reveal answers</C>로 답을 봅니다. 패널이 좁으면 <C>Hide photo</C>로 사진을 접어 패널을 키웁니다.
          </>,
        ]}
      />
      <Bullets
        title="헷갈리기 쉬운 것"
        items={[
          <>
            연습 중에는 <C>탐색</C>, <C>평가</C>, <C>스트리밍</C>이 꺼집니다. 다시 <C>Practice</C>를 누르면 실제
            기록으로 돌아옵니다.
          </>,
          <>새로 고쳐도 연습 모드가 남습니다. 실제 판정을 하려면 맨 위의 표시가 MEASURED인지 먼저 봅니다.</>,
          <>LiDAR와 Visible 값은 원래 라벨 기준입니다(패널에도 적혀 있습니다).</>,
        ]}
      />
    </>
  );
}
