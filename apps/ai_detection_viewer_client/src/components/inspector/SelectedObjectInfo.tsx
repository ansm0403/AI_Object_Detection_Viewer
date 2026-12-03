'use client';

import type { ReactNode } from 'react';
import type { Frame } from '@/lib/types';
import { getClassColor } from '@/lib/ui/class-colors';
import { frameHasConfidence } from '@/lib/selectors';
import { SECTION_TITLE_CLASS } from '@/components/workspace';
import { useTr } from '@/components/language';

type Props = {
  frame: Frame;
  selectedId: string | null;
  // (F8) What the reviewer changed on this box, in words. Present only for an
  // edited box; shown as the first row, because the 3D numbers below are then
  // the EDIT's, not the dataset's.
  editNote?: string;
};

/**
 * The facts of the selected box.
 *
 * (usage finding #16) Laid out in SHORT rows, the ones a reviewer compares with
 * the screen first: on a 1536×700 window the scrolling part of the review panel
 * is 97 px, and the earlier layout (one fact per 22 px row, the 3D box wrapping
 * to three lines) showed the class, a "—" for the confidence and the 2D box
 * there. Now the class sits on the title line and the box's centre and size
 * have a line each, so class, centre, size and 2D box are visible without
 * scrolling; the long tokens (frame, id) follow below.
 */
export function SelectedObjectInfo({ frame, selectedId, editNote }: Props) {
  const t = useTr();
  // 2D and 3D are looked up INDEPENDENTLY by the shared id (Immutable Rule #1),
  // not 3D-gated-on-2D. On nuScenes a measured 3D box may have no 2D projection
  // (behind camera / off-screen, Edge_F#2 Case 1); selecting such a box in the
  // 3D viewer must still populate this panel. So we render whenever EITHER
  // exists, and the missing modality's row shows "—". Defensive find — if a
  // stale id slips through (e.g. a frame change leaving an id with no match) we
  // fall through to the placeholder rather than blow up.
  const d2 =
    selectedId !== null
      ? frame.detections2D.find((d) => d.id === selectedId) ?? null
      : null;
  const d3 =
    selectedId !== null
      ? frame.detections3D.find((d) => d.id === selectedId) ?? null
      : null;

  // Shared fields (id / class / confidence) read off whichever box is present.
  // The two carry identical values for these, so either is authoritative.
  const primary = d2 ?? d3;

  if (!primary) {
    return (
      <section className="px-3 py-2">
        <h3 className={`${SECTION_TITLE_CLASS} mb-1`}>Selected</h3>
        <p className="text-xs text-zinc-500">
          {t('Select a detection to see details.', '박스를 고르면 자세한 값이 나옵니다.')}
        </p>
      </section>
    );
  }

  const color = getClassColor(primary.class);
  // Measured (nuScenes) boxes carry no model score; the parser's 1.0 is a type
  // placeholder, not a confidence (Rule #6). The row is left out there instead
  // of showing "—" in the few lines that are visible.
  const hasConfidence = frameHasConfidence(frame);
  // What the three numbers are is only known for measured boxes: their centre
  // is in the 3D view's axes and their size is [length, width, height].
  const measured = frame.source === 'nuscenes-measured';

  return (
    <section data-part="selected-facts" className="px-3 py-2">
      <div className="mb-0.5 flex items-center gap-2">
        <h3 className={SECTION_TITLE_CLASS}>Selected</h3>
        <span
          className="inline-block w-2.5 h-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: color }}
        />
        <span data-row="Class" className="min-w-0 truncate text-sm leading-[18px] text-zinc-100" title={primary.class}>
          {primary.class}
        </span>
      </div>
      {editNote && (
        <Row label="Edited" wrap>
          <span data-part="edit-note" className="font-sans text-amber-200">
            {editNote}
          </span>
        </Row>
      )}
      {hasConfidence && <Row label="Confidence">{primary.confidence.toFixed(3)}</Row>}
      <Row
        label="Centre"
        title={
          measured
            ? t(
                'Centre of the 3D box in the 3D view’s axes: x right, y up, z backwards — metres from the car',
                '3D 박스의 중심 위치(m)입니다. 우리 차를 기준으로 x는 오른쪽, y는 위, z는 뒤쪽입니다.',
              )
            : undefined
        }
      >
        {d3 ? d3.bbox3D.center.map(fmt).join(', ') : <Missing />}
      </Row>
      <Row
        label="Size"
        title={measured ? t('Size of the 3D box: length, width, height — metres', '3D 박스의 크기입니다: 길이, 폭, 높이(m)') : undefined}
      >
        {d3 ? d3.bbox3D.size.map(fmt).join(', ') : <Missing />}
      </Row>
      <Row
        label="2D box"
        title={t(
          'The box in the photo on screen: left, top · width × height, in the photo’s pixels',
          '지금 사진에서의 박스 위치와 크기입니다(픽셀). 순서: 왼쪽, 위 · 폭 × 높이',
        )}
      >
        {d2 ? (
          `${Math.round(d2.bbox.x)}, ${Math.round(d2.bbox.y)} · ${Math.round(d2.bbox.width)}×${Math.round(d2.bbox.height)}`
        ) : (
          <Missing />
        )}
      </Row>
      <Row label="Frame" wrap dim>
        {frame.id}
      </Row>
      <Row label="Id" wrap dim>
        {primary.id}
      </Row>
    </section>
  );
}

/** A fact the box does not have (a 3D-only box has no 2D box, and the other way round). */
function Missing() {
  return <span className="font-sans text-zinc-500">—</span>;
}

/** One 18 px row: a short label and a monospaced value. `wrap`: a long value may break; otherwise it stays on one line. */
function Row({
  label,
  title,
  wrap = false,
  dim = false,
  children,
}: {
  label: string;
  title?: string;
  wrap?: boolean;
  dim?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-2.5 text-xs leading-[18px]" title={title}>
      <span className="w-[52px] shrink-0 text-zinc-500">{label}</span>
      <span
        data-row={label}
        className={[
          'min-w-0 font-mono text-[11.5px] tabular-nums',
          dim ? 'text-zinc-400' : 'text-zinc-300',
          wrap ? 'break-all' : 'whitespace-nowrap',
        ].join(' ')}
      >
        {children}
      </span>
    </div>
  );
}

function fmt(n: number): string {
  return n.toFixed(2);
}
