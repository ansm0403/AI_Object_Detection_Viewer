import { B, Bullets, C, Card, Lead, Look, Shot } from '../_parts/ui';

/** (F13) Section 9 — Precision / Recall, the thresholds, all scenes, distance and camera, the caveats. */
export function Numbers() {
  return (
    <>
      <Lead>
        결과는 두 숫자로 요약합니다. <B>Precision</B>은 모델이 낸 박스 가운데 맞은 비율, <B>Recall</B>은 라벨 가운데 모델이
        찾은 비율입니다. 아래 숫자는 모두 scene-0916에서 기본 기준으로 본 값입니다.
      </Lead>
      <Shot id="eval-scores" alt="패널의 조건 한 줄과 두 숫자" caption="Evaluate 패널의 위쪽." />
      <Look
        items={[
          [
            1,
            <>
              <B>조건 한 줄</B>: 모델(<C>yolov8n</C>), 따로 학습시키지 않음(<C>no fine-tuning</C>), 입력 크기 1280, 점수
              기준 0.25, 겹침 기준 0.3. 숫자는 언제나 이 조건에서 나온 값입니다.
            </>,
          ],
          [
            2,
            <>
              <C>PRECISION 77%</C> = 모델 박스 1,778개 중 1,364개가 라벨과 맞음. <C>RECALL 68%</C> = 사진 246장의 라벨
              2,012개 중 1,364개를 찾음.
            </>,
          ],
        ]}
      />
      <Card title="기준을 바꾸면">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            겹침 기준(<C>MIN OVERLAP (IOU)</C>)을 0.5로 올리면 둘 다 내려갑니다: 77% · 68% → 57% · 54%.
          </li>
          <li>
            점수 기준(<C>MIN SCORE</C>)을 0.35로 올리면 Precision은 오르고 Recall은 내려갑니다: 77% · 68% → 85% · 63%.
            자신 있는 답만 남기면 틀린 답은 줄지만 놓치는 것이 늘어납니다.
          </li>
        </ul>
      </Card>
      <Shot id="eval-all" alt="모든 장면의 Recall" caption="패널의 ALL SCENES: 장면마다 Recall, 아래에 낮과 밤." />
      <Look
        items={[
          [
            1,
            <>
              <B>낮과 밤</B>: 낮(장면 7개 · 주행 7번) Recall 64%(5,711 / 8,916), 밤(장면 3개 · 주행 1번) 33%(1,015 /
              3,102).
            </>,
          ],
          [2, <>주행별, 거리별, 헛짚음은 보고서에서 봅니다(절 10).</>],
        ]}
      />
      <Card title="이 숫자가 말하지 않는 것" tone="warn">
        <p>패널은 숫자 바로 아래에 이렇게 적습니다.</p>
        <Shot id="eval-caveat" alt="숫자 아래의 주의 문단" />
        <ul className="list-disc space-y-1 pl-5">
          <li>이 데이터와 이 규칙에서 나온 값이지 모델의 일반적인 성능이 아닙니다.</li>
          <li>
            프레임이 0.5초 간격이라 같은 물체가 약 20번씩 나옵니다. 그래서 자료가 몇 개인지는 <B>주행 횟수</B>로 봐야
            합니다.
          </li>
          <li>밤 장면 3개는 모두 주행 한 번에서 나왔습니다(하룻밤, 한 곳). 낮과 밤의 차이가 왜 생겼는지는 이 값으로 알 수 없습니다.</li>
        </ul>
      </Card>
      <div className="flex flex-wrap items-start gap-3">
        <Shot id="eval-distance" alt="거리별 Recall" caption="거리별 Recall." />
        <Shot id="eval-camera" alt="카메라별 Recall" caption="카메라별 Recall." />
      </div>
      <Look
        items={[
          [
            1,
            <>
              <B>물체 기준</B>: 사진마다 따로 채점하므로 카메라 두 대에 보이는 물체는 라벨이 2개입니다. 물체 하나로 세면 1,607개
              중 1,158개(72%)를 카메라 한 대 이상이 찾았습니다. 3D 화면의 색이 이 기준입니다.
            </>,
          ],
        ]}
      />
      <Bullets
        title="헷갈리기 쉬운 것"
        items={[
          <>
            거리별 Recall은 멀수록 대체로 낮지만, 라벨이 적은 칸은 들쭉날쭉합니다(60–70 m는 라벨 39개로 56%, 그 앞 칸보다
            높습니다). 오른쪽의 라벨 수를 함께 봅니다.
          </>,
        ]}
      />
    </>
  );
}
