import { B, Bullets, C, Card, Lead, Look, Shot } from '../_parts/ui';

/** (F13) Section 0 — what this tool is, and what to know before reading the numbers. */
export function About() {
  return (
    <>
      <Lead>
        자율주행 공개 데이터셋 <B>nuScenes</B>의 작은 묶음(nuScenes-mini, 장면 10개)을 3D로 보면서 데이터의 품질을 살피는
        도구입니다. 하는 일은 세 가지이고, 녹화한 주행을 흘려 보는 화면이 하나 더 있습니다.
      </Lead>
      <Card>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            <B>라벨 검수</B>(<C>검수</C>): 사람이 그린 3D 박스가 맞는지 승인하거나 반려합니다. 반려한 박스는 고칠 수
            있습니다.
          </li>
          <li>
            <B>모델 평가</B>(<C>평가</C>): 카메라 사진에서 2D 탐지 모델(<C>yolov8n</C>)이 무엇을 찾고 무엇을
            놓쳤는지 라벨과 비교해 채점합니다. 밖에서 만든 3D 탐지 결과 파일을 올려 채점할 수도 있습니다.
          </li>
          <li>
            <B>데이터 찾기</B>(<C>탐색</C>): 조건에 맞는 프레임을 모든 장면에서 찾습니다.
          </li>
        </ol>
        <p className="mt-2">
          네 번째 버튼 <C>스트리밍</C>은 녹화한 주행을 받는 대로 그려 보는 화면입니다(15절). 괄호 안은 맨 위 줄의 버튼
          이름입니다. 영어 화면에서는 차례로 <C>Review</C>, <C>Evaluate</C>, <C>Explore</C>, <C>Stream</C>입니다.
        </p>
      </Card>
      <Bullets
        title="먼저 알아 둘 것"
        tone="warn"
        items={[
          <>
            3D 박스는 nuScenes가 실제 센서(LiDAR, 카메라) 데이터 위에 그린 <B>라벨</B>입니다. 앱 맨 위의{' '}
            <C>MEASURED</C>가 그 뜻입니다.
          </>,
          <>
            채점 숫자는 <B>이 데이터와 이 채점 규칙에서 나온 값</B>입니다. 모델의 일반적인 성능이 아닙니다.
          </>,
          <>
            검수와 수정 기록은 <B>이 브라우저에만</B> 저장되고 서버로 보내지 않습니다. 남겨 두려면 <C>Export</C>로
            파일을 내려받습니다.
          </>,
          <>그림 속 판정과 수정은 설명하려고 스크립트가 만든 것입니다. 사진을 보고 내린 판정이 아닙니다.</>,
          <>앱은 폭 1024px 이상의 데스크톱 창을 기준으로 만들었습니다.</>,
        ]}
      />
      <Shot id="guide-link" alt="앱 맨 위 줄의 왼쪽, 모드 버튼과 Practice 옆" caption="앱 맨 위 줄의 왼쪽." />
      <Look
        items={[
          [
            1,
            <>
              <C>가이드</C>: 이 사용법을 새 탭에서 엽니다. 앱 탭은 보던 장면, 프레임, 고른 박스가 그대로 남습니다.
              <C>검수</C>에서는 <C>Practice</C> 옆, 다른 모드에서는 모드 버튼 옆에 있습니다. 영어 화면에서는{' '}
              <C>Guide</C>입니다.
            </>,
          ],
        ]}
      />
    </>
  );
}
