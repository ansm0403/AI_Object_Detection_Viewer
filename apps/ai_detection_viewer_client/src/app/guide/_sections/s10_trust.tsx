import { B, Bullets, C, Card, K, Lead, Look, Shot } from '../_parts/ui';

/** (F13) Section 10 — can the result be trusted: the report and the sample check. */
export function Trust() {
  return (
    <>
      <Lead>
        숫자를 믿어도 되는지 판단할 재료가 둘 있습니다. 모든 장면을 한 화면에 모은 <B>보고서</B>(<C>Report</C>)와, 아무도
        확인하지 않은 헛짚음을 직접 보는 <B>표본 검수</B>(<C>Sample check</C>)입니다.
      </Lead>
      <h3 className="mb-1 mt-4 text-base font-semibold text-zinc-100">보고서</h3>
      <p className="mb-2 max-w-[760px]">
        <C>평가</C>의 맨 위 줄에서 <C>Report</C>를 누르면 열리고 <K>Esc</K>로 닫습니다. 장면 10개 전부(프레임 404개, 사진
        2,424장)를 셉니다. 기준은 창 밖의 필터 줄에서 바꿉니다.
      </p>
      <Shot id="report-head" alt="보고서의 조건 줄" caption="보고서는 조건부터 말합니다. 라벨은 사진에 투영한 3D 박스(대략적인 위치)입니다." />
      <div className="flex flex-wrap items-start gap-3">
        <Shot id="report-total" alt="보고서의 TOTAL과 FALSE ALARMS" />
        <Shot id="report-drive" alt="보고서의 주행별 Recall" />
        <Shot id="report-daynight" alt="보고서의 같은 거리의 낮과 밤" />
      </div>
      <p className="mb-2 text-xs text-zinc-500">
        보고서 창만 창 높이 1000px에서 찍었습니다(첫 칸이 1536×700 창에서는 잘립니다). 칸마다 잘랐습니다.
      </p>
      <Card>
        <p>
          <B>TOTAL</B>: Precision 65.7%(모델 박스 10,240개 중 6,726개), Recall 56.0%(라벨 12,018개 중 6,726개).
        </p>
      </Card>
      <Look
        items={[
          [
            1,
            <>
              라벨 12,018개는 서로 다른 물체 654개가 0.5초 간격으로 여러 번 찍힌 것이고, 모두 주행 8번에서 나왔습니다. 이
              데이터와 이 규칙에서 나온 값이지 &quot;모델의 성능&quot;이 아닙니다.
            </>,
          ],
          [
            2,
            <>
              헛짚음 3,514개 중 1,452개(41%)는 근처에 어떤 라벨도 없습니다. 모델의 실수일 수도, 라벨이 붙지 않은 진짜
              물체일 수도 있고 <B>아직 아무도 확인하지 않았습니다</B>. 그래서 실제 Precision은 더 높을 수 있지만 얼마나
              높은지는 모릅니다.
            </>,
          ],
        ]}
      />
      <Bullets
        title="주행별, 그리고 같은 거리의 낮과 밤"
        items={[
          <>
            주행 8번이 서로 독립된 자료입니다. 밤은 2018-11-21의 주행 하나(장면 3개)뿐이고 Recall 32.7%입니다. 낮은 주행
            7번, 64.1%입니다.
          </>,
          <>
            차이는 31.4%p입니다. 거리 조건을 낮과 똑같이 맞추면 밤은 33.9%라서, 거리로 설명되는 차이는 1.2%p입니다.{' '}
            <B>나머지 차이의 원인은 이 표로 알 수 없습니다.</B>
          </>,
        ]}
      />
      <h3 className="mb-1 mt-6 text-base font-semibold text-zinc-100">표본 검수</h3>
      <p className="mb-2 max-w-[760px]">
        근처에 라벨이 없는 헛짚음 1,452개 가운데 무작위 100개를 사람이 직접 봅니다. 몇 개만 보고 전체를 추정하는 것이라{' '}
        <B>표본</B>이라고 부릅니다. 필터 줄의 <C>Sample check</C>로 들어가고 <K>Esc</K>로 나옵니다.
      </p>
      <Shot
        id="sample"
        alt="표본 검수 화면"
        caption="표본 셋을 판정한 화면. 판정(A, R, A)은 설명하려고 스크립트가 사진을 보지 않고 누른 것입니다."
      />
      <Look
        items={[
          [
            1,
            <>
              <B>표본 줄</B>: 1,452개 중 무작위 100개. 언제나 같은 박스가 뽑힙니다(다른 브라우저에서도 첫 표본이 같습니다).
              <C>Sample size</C>로 100 · 200 · 300을 고릅니다.
            </>,
          ],
          [2, <><B>목록</B>: 표본 100개. 줄마다 클래스, 점수, 장면, 카메라.</>],
          [
            3,
            <>
              <B>질문</B>: &quot;이 박스와 겹치는 라벨이 없습니다. 실제로 물체가 있나요?&quot; <K>A</K> 진짜 물체(
              <C>Real object</C>), <K>R</K> 모델이 틀림(<C>Model wrong</C>), <K>U</K> 판단 불가(<C>Unclear</C>).
            </>,
          ],
          [4, <><B>지금까지의 추정</B>(<C>ESTIMATE SO FAR</C>): 판정이 쌓이면 &quot;라벨이 없는 진짜 물체&quot;의 비율을 추정과 범위로 보여 줍니다.</>],
        ]}
      />
      <Card title="추정을 읽는 법" tone="warn">
        <ul className="list-disc space-y-1 pl-5">
          <li>판정하기 전에는 추정하지 않습니다.</li>
          <li>표본으로 추정한 값이지 박스 1,452개를 모두 확인한 것이 아닙니다.</li>
          <li>같은 물체가 다음 프레임에도 나오는 일이 많아서, 실제 범위는 화면에 적힌 범위보다 조금 더 넓습니다.</li>
        </ul>
      </Card>
      <Bullets
        title="헷갈리기 쉬운 것"
        items={[
          <>
            표본 검수의 <K>A</K> <K>R</K> <K>U</K>는 <C>검수</C>와 키가 같지만 뜻이 다릅니다. 여기서 <K>A</K>는 &quot;승인&quot;이
            아니라 &quot;진짜 물체가 있다&quot;입니다.
          </>,
        ]}
      />
    </>
  );
}
