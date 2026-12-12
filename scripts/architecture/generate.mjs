// The architecture summary diagram: docs/architecture/aid-architecture.svg.
//
// The picture is drawn by this file, by hand-placed boxes (no layout engine): edit the "Layout"
// part below and run it again. The look follows the project's earlier Mermaid diagram (same
// colours, 2px borders, offset shadow, the Recursive font for Latin text).
//
//   node scripts/architecture/generate.mjs      writes the SVG
//   node scripts/architecture/check.cjs         renders it (Playwright), measures the edge labels,
//                                               reports text that leaves its box, writes a PNG preview
//
// The grey plate behind an edge label is sized from label-widths.json, which check.cjs measures.
// So after changing a label: generate → check → generate (check says when a second run is needed).
// Text is plain SVG <text> (no foreignObject), so the file also opens in Figma and converts to PDF.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(here, '../../docs/architecture/aid-architecture.svg');
const widthsPath = path.join(here, 'label-widths.json');

/** The date the picture was last checked against the code. Change it when the picture changes. */
const AS_OF = '2026-12-12';

// "Recursive Variable" (SIL Open Font License 1.1 — the licence text is inside the file), embedded
// so Latin text looks the same on every machine. Korean falls back to the system font.
const fontStyle = fs.readFileSync(path.join(here, 'recursive-font.css'), 'utf8').trim();
const widths = fs.existsSync(widthsPath) ? JSON.parse(fs.readFileSync(widthsPath, 'utf8')) : {};

const W = 1080;

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const KIND = {
  client: { fill: '#f0fdfa', stroke: '#2dd4bf', color: '#042f2e' },
  server: { fill: '#fef2f2', stroke: '#f87171', color: '#450a0a' },
  data: { fill: '#f0f9ff', stroke: '#38bdf8', color: '#082f49' },
  browser: { fill: '#eef2ff', stroke: '#818cf8', color: '#1e1b4b' },
  offline: { fill: '#fffbeb', stroke: '#fbbf24', color: '#451a03' },
};

const out = [];
let labelSeq = 0;

/** A cluster: title centred at the top, optional small lines under it. */
function cluster(x, y, w, h, title, subs = []) {
  out.push(`<g class="cluster"><rect x="${x}" y="${y}" width="${w}" height="${h}"/>`);
  out.push(`<text class="cluster-title" x="${x + w / 2}" y="${y + 19}">${esc(title)}</text>`);
  subs.forEach((s, i) =>
    out.push(`<text class="cluster-sub" x="${x + w / 2}" y="${y + 37 + i * 16}">${esc(s)}</text>`),
  );
  out.push('</g>');
}

/** A node: one title line and any number of small lines, centred. */
function node(kind, x, y, w, h, title, smalls = [], opts = {}) {
  const k = KIND[kind];
  const rx = opts.pill ? h / 2 : 0;
  const lines = 1 + smalls.length;
  const lineH = 18;
  const top = y + h / 2 - ((lines - 1) * lineH) / 2;
  out.push(`<g class="node" data-box="${x},${y},${w},${h}">`);
  out.push(
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" fill="${k.fill}" stroke="${k.stroke}"/>`,
  );
  out.push(`<text class="node-title" x="${x + w / 2}" y="${top}" fill="${k.color}">${esc(title)}</text>`);
  smalls.forEach((s, i) =>
    out.push(
      `<text class="node-small" x="${x + w / 2}" y="${top + (i + 1) * lineH}" fill="${k.color}">${esc(s)}</text>`,
    ),
  );
  out.push('</g>');
}

/** An edge: straight line with arrow head(s). */
function edge(x1, y1, x2, y2, { both = false } = {}) {
  out.push(
    `<path class="edge" d="M${x1},${y1}L${x2},${y2}" marker-end="url(#arrow-end)"${both ? ' marker-start="url(#arrow-start)"' : ''}/>`,
  );
}

/** An edge label: grey plate sized from the measured text width (second pass). */
function label(cx, cy, lines) {
  const id = `l${labelSeq++}`;
  const lineH = 17;
  const w = (widths[id] ?? 120) + 12;
  const h = lines.length * lineH + 6;
  out.push(`<g class="edge-label" data-label="${id}">`);
  out.push(`<rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}"/>`);
  lines.forEach((l, i) => {
    const cls = l.small ? 'label-small' : 'label-text';
    const yy = cy - ((lines.length - 1) * lineH) / 2 + i * lineH;
    out.push(`<text class="${cls}" x="${cx}" y="${yy}">${esc(l.text ?? l)}</text>`);
  });
  out.push('</g>');
}

// ---------------------------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------------------------
const NODE_H = 66;

// Browser
node('browser', 289, 16, 158, 45, '💻 사용자 브라우저', [], { pill: true });

// Client
const CL = { x: 24, y: 112, w: 688 };
const c1 = CL.x + 24; // 48
const cw = 308;
const c2 = c1 + cw + 24; // 380
const r1 = CL.y + 56;
const r2 = r1 + NODE_H + 22;
const R2H = 84;
const r3 = r2 + R2H + 22;
const r4 = r3 + NODE_H + 22;
CL.h = r4 + NODE_H + 24 - CL.y;
cluster(CL.x, CL.y, CL.w, CL.h, 'Client — Next.js 16 / React 19', ['Vercel 배포 · 3D는 Three.js + React Three Fiber']);
node('client', c1, r1, cw, NODE_H, 'app/page.tsx — 작업 화면', ['모드 4개: 탐색 · 검수 · 평가 · 스트리밍']);
node('client', c2, r1, cw, NODE_H, 'app/guide — 사용법 페이지', ['앱의 "가이드" 버튼으로 새 탭에 열림']);
node('client', c1, r2, cw, R2H, '데이터 나눠 받기 (React 훅)', [
  'useScenes · useFramePoints · usePhotoPreload',
  '장면 목록 → 장면 → 프레임별 점 · 사진',
]);
node('client', c2, r2, cw, R2H, 'useStream + Web Worker', [
  'Worker가 WebSocket 수신 · Protobuf 풀기',
  '→ 점 버퍼를 3D에 바로 (초당 20번)',
]);
node('client', c1, r3, cw * 2 + 24, NODE_H, '순수 로직 lib/ — React와 store 밖 (Vitest로 검증)', [
  'nuScenes 파싱 · 좌표 변환 · 투영 · 평가(IoU 매칭) · 검색 · 박스 편집 · 재생 스트림',
]);
node('client', c1, r4, cw, NODE_H, 'UI: Viewer3D · Viewer2D · 박스 편집', [
  'R3F 3D(주 화면) · SVG 카메라 6대 · 위/옆/앞 편집',
]);
node('client', c2, r4, cw, NODE_H, '상태 관리 (Zustand)', ['selectedObjectId · 필터 · 검수 기록 · 박스 수정']);

// Browser ↔ Client
edge(368, 61, 368, CL.y, { both: true });
label(368, 87, ['HTTPS']);

// Browser-side storage (no server storage)
const ST = { x: 816, y: 176, w: 240 };
const sx = ST.x + 16;
const sw = ST.w - 32;
const s1 = ST.y + 56;
const s2 = s1 + NODE_H + 18;
const S2H = 84;
ST.h = s2 + S2H + 20 - ST.y;
cluster(ST.x, ST.y, ST.w, ST.h, '브라우저 안에 저장', ['서버에 저장하지 않음']);
node('browser', sx, s1, sw, NODE_H, 'localStorage', ['검수 기록 · 박스 수정 · 언어']);
node('browser', sx, s2, sw, S2H, 'JSON 파일', ['검수 기록 내보내기 · 불러오기', '3D 탐지 결과 올리기']);
const ey = ST.y + ST.h / 2;
edge(CL.x + CL.w, ey, ST.x, ey, { both: true });
label((CL.x + CL.w + ST.x) / 2, ey - 22, ['읽기 · 쓰기']);

// Static resources and replay server
const B_Y = CL.y + CL.h + 116;
const SR = { x: 24, y: B_Y, w: 592 };
const d1 = SR.x + 24;
const dw = 264;
const d2 = d1 + dw + 16;
const dr1 = SR.y + 72;
const dr2 = dr1 + NODE_H + 18;
SR.h = dr2 + NODE_H + 24 - SR.y;
cluster(SR.x, SR.y, SR.w, SR.h, '정적 리소스 (public/sample-data/nuscenes)', [
  'nuScenes-mini 가공본 · 앱과 함께 Vercel에서 제공',
  '필요한 것만 받도록 장면 · 프레임 단위로 나눔',
]);
node('data', d1, dr1, dw, NODE_H, 'scenes.json · frames.json', ['장면 10개 · 3D 박스 라벨 · 카메라 6대']);
node('data', d2, dr1, dw, NODE_H, 'points/*.json', ['프레임별 LiDAR 점']);
node('data', d1, dr2, dw, NODE_H, 'cam_*/*.webp', ['카메라 6대 사진']);
node('data', d2, dr2, dw, NODE_H, 'predictions.json', ['2D 탐지 결과 (YOLOv8n, 미리 계산)']);

const SV = { x: 656, y: B_Y, w: 400, h: SR.h };
const v1 = SV.x + 24;
const vw = SV.w - 48; // 352
cluster(SV.x, SV.y, SV.w, SV.h, 'Replay Server — Spring Boot 4.2 / Java 25', [
  '녹화한 주행을 원래 속도로 재생 · DB · 인증 없음',
  '지금은 로컬 실행 · 공개 배포(ECS Fargate) 준비 중',
]);
node('server', v1, dr1, vw, NODE_H, 'WebSocket /replay', ['LiDAR sweep(초당 20번) · 앞 카메라 사진 · 박스']);
node('server', v1, dr2, 164, NODE_H, 'GET /api/scenes', ['녹화 장면 목록']);
node('server', v1 + 164 + 16, dr2, vw - 164 - 16, NODE_H, '녹화 묶음 (읽기 전용)', ['index.json + data.bin']);

// Client ↔ static, Client ↔ server
const gapTop = CL.y + CL.h;
const gapMid = (gapTop + B_Y) / 2;
edge(160, gapTop, 160, B_Y);
label(160, gapMid, ['GET /sample-data/nuscenes/…']);
edge(430, B_Y, 430, gapTop);
label(430, gapMid, ['JSON · WebP 응답']);
edge(684, gapTop, 684, B_Y, { both: true });
label(684, gapMid, [
  'WebSocket · Protobuf (replay.proto)',
  { small: true, text: '↓ 열기 · 재생 · 멈춤 · 이동 · 속도  /  ↑ sweep · 사진 · 박스' },
  { small: true, text: '+ HTTP GET /api/scenes (장면 목록)' },
]);

// Offline preparation
const OF = { x: 24, y: SR.y + SR.h + 96, w: 1032 };
const o_r = OF.y + 56;
OF.h = o_r + NODE_H + 24 - OF.y;
cluster(OF.x, OF.y, OF.w, OF.h, '오프라인 준비 (Python 스크립트)', ['배포 전에 한 번 실행 · 실행 중인 앱의 일부가 아님']);
const p1 = { x: 48, w: 376 };
const p2 = { x: 464, w: 200 };
const p3 = { x: 704, w: 328 };
node('offline', p1.x, o_r, p1.w, NODE_H, 'prep_nuscenes.py · predict_nuscenes.py', [
  '라벨 · 점 · 사진 가공 + YOLOv8n 2D 탐지',
]);
node('offline', p2.x, o_r, p2.w, NODE_H, 'nuScenes-mini 원본', ['저장소 밖 (공개 데이터셋)']);
node('offline', p3.x, o_r, p3.w, NODE_H, 'prep_replay.py', ['sweep · 사진 · 박스를 재생 묶음으로']);
edge(p2.x, o_r + NODE_H / 2, p1.x + p1.w, o_r + NODE_H / 2);
edge(p2.x + p2.w, o_r + NODE_H / 2, p3.x, o_r + NODE_H / 2);
const gap2Mid = (SR.y + SR.h + OF.y) / 2;
edge(236, OF.y, 236, SR.y + SR.h);
label(236, gap2Mid, ['생성 (저장소에 커밋)']);
edge(868, OF.y, 868, SV.y + SV.h);
label(868, gap2Mid, ['생성 (저장소 밖)']);

const caption = `AI Detection Viewer — 아키텍처 요약 (${AS_OF} 기준)`;
out.push(`<text class="caption" x="${W - 24}" y="${OF.y + OF.h + 28}">${esc(caption)}</text>`);
const height = OF.y + OF.h + 44;

// width and height are written out (not width="100%"): an <img> — a README on GitHub — sizes an SVG
// from them, and without them the picture comes out about 136px wide.
const svg = `<svg id="aid-arch" xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" role="graphics-document document" aria-roledescription="architecture summary">
<title>${esc(caption)}</title>
<style>${fontStyle}</style>
<style>
#aid-arch{font-family:"Recursive Variable","Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",arial,sans-serif;font-size:14px;fill:#28253D;}
#aid-arch text{text-anchor:middle;dominant-baseline:central;}
#aid-arch .cluster rect{fill:#F9F9FB;stroke:#28253D;stroke-width:2px;filter:url(#aid-arch-shadow);}
#aid-arch .cluster-title{fill:#000000;}
#aid-arch .cluster-sub{fill:#5b5870;font-size:11.5px;}
#aid-arch .node rect{stroke-width:2px;filter:url(#aid-arch-shadow);}
#aid-arch .node-small{font-size:11.67px;}
#aid-arch .edge{stroke:#000000;stroke-width:2px;fill:none;}
#aid-arch .arrow{fill:#000000;stroke:none;}
#aid-arch .edge-label rect{fill:#e5e5e5;stroke:none;}
#aid-arch .label-small{font-size:11.67px;}
#aid-arch .caption{text-anchor:end;fill:#8a879c;font-size:11.5px;}
</style>
<defs>
<filter id="aid-arch-shadow" height="130%" width="130%"><feDropShadow dx="4" dy="4" stdDeviation="0" flood-opacity="0.06" flood-color="#000000"/></filter>
<marker id="arrow-end" viewBox="0 0 11.5 14" refX="11.5" refY="7" markerUnits="userSpaceOnUse" markerWidth="10.5" markerHeight="14" orient="auto"><path class="arrow" d="M 0 0 L 11.5 7 L 0 14 z"/></marker>
<marker id="arrow-start" viewBox="0 0 11.5 14" refX="0" refY="7" markerUnits="userSpaceOnUse" markerWidth="10.5" markerHeight="14" orient="auto"><polygon class="arrow" points="0,7 11.5,14 11.5,0"/></marker>
</defs>
<rect x="0" y="0" width="${W}" height="${height}" fill="#ffffff"/>
${out.join('\n')}
</svg>
`;
fs.writeFileSync(outPath, svg);
console.log(`written ${path.relative(process.cwd(), outPath)} (${W}x${height}, ${svg.length} bytes)`);
