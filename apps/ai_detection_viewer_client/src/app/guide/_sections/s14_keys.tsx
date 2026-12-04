import type { ReactNode } from 'react';
import { B, C, K, Lead } from '../_parts/ui';

/** (F13) Section 14 — every key the guide mentions, and the words it uses. */

const KEYS: [ReactNode, string, string][] = [
  [<K key="a">A</K>, '승인(다음 미검수 박스로)', 'Review'],
  [<K key="r">R</K>, '반려(그 박스에 머묾)', 'Review'],
  [<K key="u">U</K>, '판단 불가(다음 미검수 박스로)', 'Review'],
  [<K key="c">C</K>, '판정 지우기', 'Review'],
  [<><K>1</K> ~ <K>6</K></>, '반려 이유 켜고 끄기', 'Review'],
  [<><K>J</K> / <K>K</K></>, '목록의 다음 / 앞 줄', '모든 목록'],
  [<K key="e">E</K>, '편집 화면 열기', 'Review'],
  [<K key="esc">Esc</K>, '선택 풀기 · 편집 화면, 보고서, 표본 검수에서 나오기', 'Review · 편집 화면 · 보고서 · 표본 검수'],
  [<K key="z">Z</K>, '사진을 전체 ↔ 확대', 'Review'],
  [<><K>]</K> / <K>[</K></>, '다음 / 앞 카메라의 사진', 'Review'],
  [<><K>Ctrl</K>+<K>Z</K> / <K>Ctrl</K>+<K>Y</K></>, '되돌리기 / 다시 하기', '편집 화면'],
  [<><K>N</K> / <K>P</K></>, '아직 고치지 않은 다음 / 앞 반려 박스', '편집 화면'],
  [<K key="v">V</K>, '3D 화면을 위에서 본 화면 옆에 놓기 / 빼기', '편집 화면'],
  [<K key="enter">Enter</K>, '숫자 칸의 값 확정 · 메모 칸에서 나오기', '편집 화면 · Review'],
  [<><K>A</K> / <K>R</K> / <K>U</K></>, '진짜 물체 / 모델이 틀림 / 판단 불가', '표본 검수'],
];

const TERMS: [string, ReactNode][] = [
  ['장면 · 프레임 · 박스', '약 20초의 주행 · 그 안의 한 순간(약 0.5초 간격) · 한 순간에 물체 하나를 감싼 3D 상자.'],
  ['라벨', '사람이 그린 정답 박스. 이 앱의 3D 박스는 nuScenes의 라벨이고, 맨 위의 MEASURED는 실측 센서 데이터로 만들었다는 뜻입니다.'],
  ['LiDAR', '레이저로 주변까지의 거리를 재는 센서. 3D 화면의 점이 LiDAR가 잰 자리입니다.'],
  ['투영', '3D 박스를 카메라 사진 위의 사각형으로 옮긴 것. 실제 물체보다 넉넉한 대략적인 위치입니다.'],
  ['연습 모드', '라벨 몇 개를 일부러 틀리게 바꿔 둔 데이터. 판정은 실제 기록과 따로 저장됩니다.'],
  ['점수(score)', '모델이 스스로 매긴 확신(0 ~ 1). 모델 박스에만 있습니다.'],
  ['IoU', '두 사각형이 겹친 넓이 ÷ 둘이 덮은 넓이. 0은 떨어져 있음, 1은 똑같음.'],
  ['찾음 · 놓침 · 헛짚음 · 채점 제외', '라벨과 짝지어진 모델 박스 · 짝이 없는 라벨 · 짝이 없는 모델 박스 · 세지 않는 라벨(40%보다 적게 보이는 것 등).'],
  ['Precision · Recall', '모델이 낸 박스 중 맞은 비율 · 라벨 중 찾은 비율.'],
  ['주행', '한 번의 운전 기록. 같은 물체가 여러 프레임에 나오므로, 서로 독립된 자료의 수는 주행 수로 셉니다.'],
  ['표본 · 추정 · 범위', '전체에서 무작위로 뽑은 일부 · 그 일부로 짐작한 전체의 값 · 그 짐작이 들어갈 만한 폭.'],
  ['중심 거리로 짝짓기', '3D 탐지 결과의 채점 방법. 겹침 대신 두 박스 중심 사이의 거리(0.5 · 1 · 2 · 4 m)로 짝을 정합니다.'],
  ['mAP · NDS', '모든 점수 수준에 걸친 정밀도의 평균 · mAP에 맞은 짝의 오차(자리, 크기, 방향, 속도, 속성)를 합친 nuScenes의 점수.'],
];

export function Keys() {
  return (
    <>
      <Lead>
        이 사용법에 나온 단축키와 말을 모았습니다. 단축키는 모두 실제 앱에서 눌러 확인한 것입니다. 메모 칸이나 숫자 칸에
        글자를 치는 동안에는 단축키가 듣지 않습니다.
      </Lead>
      <h3 className="mb-1 mt-4 text-base font-semibold text-zinc-100">단축키</h3>
      <table className="my-2 w-full max-w-[860px] border-collapse text-sm">
        <thead>
          <tr className="text-left text-zinc-400">
            <th className="border border-zinc-800 px-2.5 py-1 font-medium">키</th>
            <th className="border border-zinc-800 px-2.5 py-1 font-medium">하는 일</th>
            <th className="border border-zinc-800 px-2.5 py-1 font-medium">어디서</th>
          </tr>
        </thead>
        <tbody>
          {KEYS.map(([key, what, where], i) => (
            <tr key={i}>
              <td className="whitespace-nowrap border border-zinc-800 px-2.5 py-1">{key}</td>
              <td className="border border-zinc-800 px-2.5 py-1">{what}</td>
              <td className="border border-zinc-800 px-2.5 py-1 text-zinc-400">{where}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="mb-1 mt-6 text-base font-semibold text-zinc-100">처음 나오는 말</h3>
      <dl className="my-2 max-w-[860px]">
        {TERMS.map(([term, meaning]) => (
          <div key={term} className="border-b border-zinc-800 py-1.5">
            <dt className="font-semibold text-zinc-100">{term}</dt>
            <dd>{meaning}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-zinc-500">
        화면의 버튼 이름과 칸 이름은 언어 버튼과 상관없이 늘 영어입니다(<C>Approve</C>, <C>SELECTED</C> 등). 이 사용법도
        화면의 영어 이름을 그대로 적었습니다. <B>숫자는 모두 2026-12-04의 앱과 데이터에서 확인한 값입니다.</B>
      </p>
    </>
  );
}
