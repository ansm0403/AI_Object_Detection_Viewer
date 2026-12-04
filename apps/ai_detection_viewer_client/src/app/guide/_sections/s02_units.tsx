import { B, Bullets, C, Card, Lead, Look, Shot, Steps } from '../_parts/ui';

/** (F13) Section 2 — scene, frame, box: the timeline, the scene list and the language button. */
export function Units() {
  return (
    <>
      <Lead>
        데이터는 큰 것부터 <B>장면 → 프레임 → 박스</B>로 쌓여 있습니다. 타임라인 하나로 장면과 프레임을 옮깁니다.
      </Lead>
      <Card>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <B>장면</B>: 약 20초(19 ~ 20초)의 주행 하나입니다. 장면은 10개입니다.
          </li>
          <li>
            <B>프레임</B>: 장면 안의 한 순간입니다. 약 0.5초(0.4 ~ 0.6초) 간격이고, 장면 하나에 39 ~ 41개입니다.
          </li>
          <li>
            <B>박스</B>: 한 프레임에서 물체 하나에 그린 3D 상자(라벨)입니다.
          </li>
        </ul>
      </Card>
      <Shot id="timeline" alt="타임라인의 왼쪽 부분" caption="타임라인의 왼쪽 부분만 잘라 냈습니다." />
      <Look
        items={[
          [1, <><B>장면 버튼</B>: 지금 장면과 그 순서(<C>7 / 10</C>). 누르면 장면 목록이 열립니다.</>],
          [2, <><C>‹</C> <C>›</C>: 앞 장면, 다음 장면.</>],
          [3, <><B>프레임 막대</B>: 막대 하나가 프레임 하나입니다. 막대의 높이는 그 프레임의 박스 수입니다.</>],
          [4, <><B>지금 프레임</B>: 밝은 막대입니다.</>],
          [5, <><B>언어 버튼</B>: 화면의 문장을 한글 ↔ 영어로 바꿉니다(아래).</>],
        ]}
      />
      <Shot id="scenes" alt="장면 목록" caption="장면 버튼을 누르면 열리는 목록." />
      <Look
        items={[
          [
            1,
            <>
              <B>지금 장면</B>. 목록의 한 줄이 장면 하나입니다. 줄마다 낮 / 밤(<C>day</C> / <C>night</C>), 찍은 날짜와
              장소(싱가포르, 보스턴), 장면 설명(데이터에 들어 있는 영어 문장), 프레임 수, 박스 수, 검수한 수가 있습니다. 밤
              장면은 3개입니다.
            </>,
          ],
        ]}
      />
      <Steps
        items={[
          <>막대 하나를 누릅니다. 그 프레임으로 옮겨 가고, 맨 위 줄의 프레임 번호와 박스 수가 바뀝니다.</>,
          <>
            장면 버튼을 눌러 목록에서 다른 장면을 고릅니다. 장면을 옮기면 1번 프레임부터 시작합니다.
          </>,
        ]}
      />
      <h3 className="mb-1 mt-6 text-base font-semibold text-zinc-100">언어 버튼: 문장만 바뀝니다</h3>
      <p className="mb-2 max-w-[760px]">
        버튼을 누르면 안내, 설명, 경고 같은 <B>문장</B>이 한글 ↔ 영어로 바뀝니다. 버튼 이름, 칸 이름, 용어는 영어
        그대로입니다. 처음에는 브라우저의 언어를 따르고, 버튼으로 바꾸면 그 선택을 기억합니다.
      </p>
      <div className="flex flex-wrap items-start gap-3">
        <Shot id="lang-ko" alt="한글 문장의 패널" caption="한글" />
        <Shot id="lang-en" alt="영어 문장의 패널" caption="영어" />
      </div>
      <Bullets
        title="헷갈리기 쉬운 것"
        items={[
          <>
            버튼에 적힌 말은 <B>누르면 바뀔 언어</B>입니다. 한글 화면에서는 <C>English</C>, 영어 화면에서는{' '}
            <C>한국어</C>라고 적혀 있습니다.
          </>,
        ]}
      />
    </>
  );
}
