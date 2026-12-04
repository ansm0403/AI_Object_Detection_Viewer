import { B, Bullets, C, Card, Lead, Look, Shot } from '../_parts/ui';

/** (F13) Section 11 — uploading 3D detection results and reading their scoring. */
export function Upload3d() {
  return (
    <>
      <Lead>
        밖에서 3D 탐지 모델을 돌린 결과 파일(nuScenes 탐지 결과 형식, <C>.json</C>)을 올리면 3D 화면에서 라벨과 함께 보고
        nuScenes 탐지 벤치마크의 규칙으로 채점합니다. 파일은 이 브라우저에서만 읽고 서버로 보내지 않습니다.
      </Lead>
      <Shot id="model-menu" alt="모델 메뉴" caption="Evaluate의 맨 위 줄에서 모델 이름(yolov8n)을 누르면 열리는 메뉴." />
      <Look
        items={[
          [1, <><C>Upload 3D results…</C>: 결과 파일을 고릅니다.</>],
          [
            2,
            <>
              <C>Download sample results</C>(<C>SYNTHETIC</C>): 이 앱의 라벨로 만든 연습용 파일(1.3 MB)입니다. 모델의 결과가
              아닙니다. 실제 모델의 결과는 nuScenes가 공개한 <C>detection-megvii.zip</C>(437 MB) 안의{' '}
              <C>megvii_val.json</C>으로 볼 수 있습니다.
            </>,
          ],
        ]}
      />
      <Shot id="upload-confirm" alt="결과 파일 확인 창" caption="연습용 파일을 고른 뒤, 쓰기 전에 묻는 창." />
      <Look
        items={[
          [
            1,
            <>
              파일에서 읽은 것: 프레임 162개(모두 이 앱에 있음), 건너뛴 것 0, 이 앱에는 있지만 파일에 없는 프레임 242개(채점하지
              않음), 박스 5,000개.
            </>,
          ],
          [2, <>파일에 합성이라고 적혀 있으면 그렇게 말합니다: &quot;이 파일로 탐지 모델의 성능을 알 수 없습니다.&quot;</>],
        ]}
      />
      <Shot
        id="upload-result"
        alt="3D 결과를 채점한 화면"
        caption="연습용 파일을 쓴 화면(scene-0916). 합성 파일이라 숫자에 뜻은 없습니다."
      />
      <Look
        items={[
          [1, <><B>맨 위 줄</B>: 올린 파일의 이름과 이 장면의 Precision · Recall.</>],
          [
            2,
            <>
              <C>MATCH WITHIN 0.5 · 1 · 2 · 4 m</C>: 3D 박스는 겹침(IoU)이 아니라 <B>두 박스 중심 사이의 거리</B>로
              짝짓습니다. 바닥 위에서 중심이 이 거리 안이면 짝입니다.
            </>,
          ],
          [3, <><B>3D 화면</B>: 모델의 3D 박스가 라벨과 함께 그려집니다(이름표 <C>+ MODEL BOXES</C>).</>],
          [
            4,
            <>
              <B>패널</B>: 합성 파일이라는 경고, 파일 전체의 Precision 90% · Recall 71% · mAP 0.618 · NDS 0.619(프레임
              162개), 장면별 줄.
            </>,
          ],
        ]}
      />
      <Card title="처음 나오는 말">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <B>mAP</B>: 점수 기준 하나가 아니라 모든 점수 수준에 걸친 정밀도(AP)를 클래스와 거리 기준(0.5 · 1 · 2 · 4 m)에
            걸쳐 평균한 값입니다.
          </li>
          <li>
            <B>NDS</B>(nuScenes detection score): mAP에, 맞은 짝이 얼마나 어긋났는지(자리, 크기, 방향, 속도, 속성의 오차)를
            합친 점수입니다.
          </li>
        </ul>
      </Card>
      <Bullets
        title="헷갈리기 쉬운 것"
        items={[
          <>올린 결과는 이 탭에만 남습니다. 새로 고치면 사라지고 <C>yolov8n</C>으로 돌아갑니다.</>,
        ]}
      />
    </>
  );
}
