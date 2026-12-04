import { B, Bullets, C, Lead, Look, Shot } from '../_parts/ui';

/** (F13) Section 13 — records: where they are kept, Export, Import, Delete. */
export function Export() {
  return (
    <>
      <Lead>
        판정과 고친 박스는 이 브라우저(localStorage)에 저장됩니다. 새로 고쳐도 남지만 다른 브라우저나 다른 컴퓨터에는
        없습니다. 남겨 두거나 옮기려면 <C>Export</C>로 파일을 내려받습니다.
      </Lead>
      <Shot id="export-menu" alt="Export 메뉴" caption="Review의 맨 위 줄에서 Export를 누른 메뉴. 맨 위에 저장된 개수가 나옵니다." />
      <Look
        items={[
          [1, <><C>Download JSON</C>: 장면 10개 전부의 기록. 프로그램이 읽는 형식(<C>review@3</C>)입니다.</>],
          [2, <><C>Download CSV</C>: 같은 기록을 표 프로그램용으로. 판정 하나가 한 줄입니다.</>],
          [3, <><C>Import JSON…</C>: 여기서 내보낸 JSON 파일을 다시 불러옵니다.</>],
          [
            4,
            <>
              <C>Delete all reviews…</C>: 모든 장면의 실제 검수 기록을 지웁니다. 한 번 누르면 무엇을 지우고 무엇이 남는지(연습
              검수 기록, 표본 검수 판정, 고친 박스)를 말하고, <B>한 번 더 눌러야</B> 지웁니다. 되돌릴 수 없습니다.
            </>,
          ],
        ]}
      />
      <Shot
        id="import"
        alt="불러오기 창"
        caption="기록이 없는 브라우저에 JSON 파일을 불러올 때의 창. 이 브라우저와 파일의 기록을 나란히 보여 주고, Import를 누르면 들어옵니다."
      />
      <Bullets
        title="헷갈리기 쉬운 것"
        items={[
          <>표본 검수에는 따로 <C>Export</C> 메뉴가 있습니다(표본 줄의 오른쪽).</>,
        ]}
      />
    </>
  );
}
