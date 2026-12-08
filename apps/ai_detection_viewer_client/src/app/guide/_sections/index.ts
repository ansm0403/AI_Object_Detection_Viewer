import type { ComponentType } from 'react';
import { About } from './s00_about';
import { Cells } from './s01_cells';
import { Units } from './s02_units';
import { Box } from './s03_box';
import { Path } from './s04_path';
import { Review } from './s05_review';
import { Practice } from './s06_practice';
import { Edit } from './s07_edit';
import { Results } from './s08_results';
import { Numbers } from './s09_numbers';
import { Trust } from './s10_trust';
import { Upload3d } from './s11_upload3d';
import { Explore } from './s12_explore';
import { Export } from './s13_export';
import { Keys } from './s14_keys';
import { Stream } from './s15_stream';

/**
 * (F13) The guide's sections, in order. `made` = the date of the app the section
 * was checked against (each section says it). A new feature adds one entry
 * (HANDOFF section 6, "세션을 끝낼 때").
 */
export type GuideSection = {
  id: string;
  no: number;
  group: string;
  title: string;
  made: string;
  Body: ComponentType;
};

export const SECTIONS: GuideSection[] = [
  { id: 'about', no: 0, group: '시작하기', title: '이 도구는 무엇인가', made: '2026-12-08', Body: About },
  { id: 'cells', no: 1, group: '화면', title: '화면 읽기: 일곱 칸', made: '2026-12-08', Body: Cells },
  { id: 'units', no: 2, group: '화면', title: '장면 · 프레임 · 박스', made: '2026-12-04', Body: Units },
  { id: 'box', no: 3, group: '화면', title: '박스 하나 살펴보기', made: '2026-12-04', Body: Box },
  { id: 'path', no: 4, group: '화면', title: '움직임 따라가기: Follow와 Path', made: '2026-12-04', Body: Path },
  { id: 'review', no: 5, group: '검수 · Review', title: '승인 · 반려 · 판단 불가', made: '2026-12-04', Body: Review },
  { id: 'practice', no: 6, group: '검수 · Review', title: '연습 모드로 해 보기', made: '2026-12-08', Body: Practice },
  { id: 'edit', no: 7, group: '검수 · Review', title: '반려한 박스 고치기', made: '2026-12-08', Body: Edit },
  { id: 'results', no: 8, group: '평가 · Evaluate', title: '채점 결과 읽기', made: '2026-12-08', Body: Results },
  { id: 'numbers', no: 9, group: '평가 · Evaluate', title: '숫자 읽기: 거리 · 카메라 · 낮과 밤', made: '2026-12-08', Body: Numbers },
  { id: 'trust', no: 10, group: '평가 · Evaluate', title: '결과를 믿어도 되는지', made: '2026-12-08', Body: Trust },
  { id: 'upload3d', no: 11, group: '평가 · Evaluate', title: '3D 탐지 결과 올리기', made: '2026-12-08', Body: Upload3d },
  { id: 'explore', no: 12, group: '탐색 · Explore', title: '조건으로 프레임 찾기', made: '2026-12-08', Body: Explore },
  { id: 'export', no: 13, group: '기록', title: '내보내기 · 불러오기 · 저장', made: '2026-12-08', Body: Export },
  { id: 'keys', no: 14, group: '기록', title: '단축키와 용어', made: '2026-12-08', Body: Keys },
  { id: 'stream', no: 15, group: '스트리밍 · Stream', title: '녹화한 주행을 흘려 보기', made: '2026-12-08', Body: Stream },
];
