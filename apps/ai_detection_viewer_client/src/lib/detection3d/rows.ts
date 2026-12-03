import { tr, type Lang } from '@/lib/i18n';
import type { PairErrors } from './match';
import type { FrameOutcomes } from './outcomes';
import type { Exclusion } from './prepare';
import type { ScoringRules } from './rules';

/**
 * (F10 step B) One frame's outcomes as the rows of a list, and what the screen
 * says about a row. Pure, and wording as data — the list, the panel and the
 * 3D view all read the same row.
 *
 * A row is a RESULT, not a box: a label that was found and the model box that
 * found it are one row. Selecting either selects that row.
 */

export type ResultKind = 'missed' | 'false-alarm' | 'found' | 'not-scored';

/** Display order: what needs attention first. */
export const RESULT_KINDS: readonly ResultKind[] = ['missed', 'false-alarm', 'found', 'not-scored'];

export type ResultRow = {
  kind: ResultKind;
  /** What selecting the row puts into the single selection: the label's id, or the model box's when there is no label. */
  id: string;
  labelId: string | null;
  boxId: string | null;
  /** The class as the row shows it: the detection class, or — for a label the task does not score — its own class. */
  class: string;
  /** Metres from the vehicle (the label's when there is one). */
  distance: number;
  /** The model's score; `null` when no model box is part of the row. */
  score: number | null;
  /** found: the pair's errors. */
  errors?: PairErrors;
  /** missed: a model box took the label but scores under the minimum. */
  below?: { boxId: string; score: number };
  /** false-alarm: the nearest label of its class that was free. */
  nearest?: { labelId: string | null; distance: number };
  /** not-scored: why. */
  why?: Exclusion;
};

export type RowLabel = { id: string; class: string; detectionClass: string | null; distance: number };
export type RowBox = { id: string; class: string; score: number; distance: number };

/**
 * @param labels  Every label of the frame.
 * @param boxes   The model boxes of the frame at or above the minimum score.
 */
export function resultRows(
  outcomes: FrameOutcomes,
  labels: readonly RowLabel[],
  boxes: readonly RowBox[],
): ResultRow[] {
  const boxById = new Map(boxes.map((box) => [box.id, box]));
  const rows: ResultRow[] = [];
  for (const label of labels) {
    const outcome = outcomes.labels.get(label.id);
    if (!outcome) continue;
    const base = { id: label.id, labelId: label.id, class: label.detectionClass ?? label.class, distance: label.distance };
    if (outcome.kind === 'found') {
      rows.push({ ...base, kind: 'found', boxId: outcome.boxId, score: outcome.score, errors: outcome.errors });
    } else if (outcome.kind === 'missed') {
      rows.push({ ...base, kind: 'missed', boxId: null, score: null, ...(outcome.below ? { below: outcome.below } : {}) });
    } else {
      rows.push({ ...base, kind: 'not-scored', boxId: null, score: null, why: outcome.why });
    }
  }
  for (const [boxId, outcome] of outcomes.boxes) {
    const box = boxById.get(boxId);
    if (!box || outcome.kind === 'matched') continue; // a matched box is its label's row
    const base = { id: box.id, labelId: null, boxId: box.id, class: box.class, distance: box.distance, score: box.score };
    if (outcome.kind === 'false-alarm') {
      rows.push({ ...base, kind: 'false-alarm', nearest: { labelId: outcome.nearestLabelId, distance: outcome.nearestDistance } });
    } else {
      rows.push({ ...base, kind: 'not-scored', why: outcome.why });
    }
  }
  const rank = (row: ResultRow) => RESULT_KINDS.indexOf(row.kind);
  // Within a kind: model-box rows by score (the surest false alarm first),
  // label rows nearest first. Labels before model boxes among "not scored".
  return rows
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        rank(a.row) - rank(b.row) ||
        Number(a.row.labelId === null) - Number(b.row.labelId === null) ||
        (a.row.labelId === null ? (b.row.score ?? 0) - (a.row.score ?? 0) : a.row.distance - b.row.distance) ||
        a.index - b.index,
    )
    .map(({ row }) => row);
}

/** The row a selection belongs to: by its label, or by its model box (a found pair is one row). */
export function rowOfSelection(rows: readonly ResultRow[], selectedId: string | null): ResultRow | null {
  if (selectedId === null) return null;
  return rows.find((row) => row.labelId === selectedId || row.boxId === selectedId) ?? null;
}

/** How many rows there are of each kind. */
export function countRows(rows: readonly ResultRow[]): Record<ResultKind, number> {
  const counts: Record<ResultKind, number> = { missed: 0, 'false-alarm': 0, found: 0, 'not-scored': 0 };
  for (const row of rows) counts[row.kind] += 1;
  return counts;
}

/** Which rows the filters keep: outcome chips (empty = all) and class chips (empty = all). */
export function filterRows(
  rows: readonly ResultRow[],
  kinds: ReadonlySet<ResultKind>,
  classes: ReadonlySet<string>,
): ResultRow[] {
  return rows.filter(
    (row) => (kinds.size === 0 || kinds.has(row.kind)) && (classes.size === 0 || classes.has(row.class)),
  );
}

const metres = (value: number) => `${value.toFixed(value < 10 ? 2 : 1)} m`;

/**
 * The one sentence that explains a row. A fact about the comparison — which
 * box, how far, by which rule — never a verdict on the model.
 */
export function describeRow(
  row: ResultRow,
  rules: ScoringRules,
  threshold: number,
  minScore: number,
  lang: Lang = 'en',
): string {
  switch (row.kind) {
    case 'found': {
      const errors = row.errors;
      const parts = [
        tr(
          lang,
          `a model box scoring ${(row.score ?? 0).toFixed(2)} has its centre ${metres(errors?.trans ?? 0)} from the label’s (limit ${threshold} m)`,
          `모델 박스(점수 ${(row.score ?? 0).toFixed(2)})와 짝지어졌습니다. 중심 거리 ${metres(errors?.trans ?? 0)} (한도 ${threshold} m)`,
        ),
      ];
      if (errors) {
        parts.push(tr(lang, `size 1 − IoU ${errors.scale.toFixed(2)}`, `크기 오차 1 − IoU ${errors.scale.toFixed(2)}`));
        parts.push(tr(lang, `heading ${errors.orient.toFixed(2)} rad off`, `방향 오차 ${errors.orient.toFixed(2)} rad`));
        if (!Number.isNaN(errors.vel)) {
          parts.push(tr(lang, `velocity ${errors.vel.toFixed(1)} m/s off`, `속도 오차 ${errors.vel.toFixed(1)} m/s`));
        }
        if (!Number.isNaN(errors.attr)) {
          parts.push(errors.attr === 0 ? tr(lang, 'attribute right', '속성 맞음') : tr(lang, 'attribute wrong', '속성 틀림'));
        }
      }
      return parts.join(' · ');
    }
    case 'missed':
      return row.below
        ? tr(
            lang,
            `a model box is within ${threshold} m of it, but scores ${row.below.score.toFixed(2)} — under the minimum score ${minScore.toFixed(2)}`,
            `${threshold} m 안에 모델 박스가 있지만 점수가 낮아 세지 않습니다(${row.below.score.toFixed(2)} < Min score ${minScore.toFixed(2)})`,
          )
        : tr(
            lang,
            `no model box of class ${row.class} within ${threshold} m of its centre was left for it`,
            `중심에서 ${threshold} m 안에 짝지을 ${row.class} 모델 박스가 남아 있지 않습니다`,
          );
    case 'false-alarm': {
      const nearest = row.nearest;
      const tail =
        !nearest || nearest.labelId === null || !Number.isFinite(nearest.distance)
          ? tr(lang, `no ${row.class} label was free in this frame`, `이 프레임에는 짝지을 ${row.class} 라벨이 남아 있지 않습니다`)
          : tr(
              lang,
              `the nearest free ${row.class} label is ${metres(nearest.distance)} away`,
              `가장 가까운 ${row.class} 라벨(짝 없음)은 ${metres(nearest.distance)} 떨어져 있습니다`,
            );
      return tr(
        lang,
        `no free label of its class within ${threshold} m of its centre — ${tail}`,
        `중심에서 ${threshold} m 안에 짝지을 같은 클래스의 라벨이 없습니다. ${tail}`,
      );
    }
    case 'not-scored':
      switch (row.why) {
        case 'range':
          return tr(
            lang,
            `${metres(row.distance)} from the car — ${row.class} is scored up to ${rules.classRange[row.class]} m`,
            `우리 차에서 ${metres(row.distance)} 떨어져 있습니다. ${row.class} 클래스는 ${rules.classRange[row.class]} m까지만 채점합니다`,
          );
        case 'points':
          return tr(
            lang,
            'no LiDAR or radar point in the box — the benchmark leaves such labels out',
            '박스 안에 LiDAR 점도 레이더 점도 없어, 벤치마크 규칙에 따라 뺐습니다',
          );
        case 'region':
          return tr(
            lang,
            'its centre is inside a bicycle rack — left out by the benchmark (a rack is one label for all its bikes)',
            '자전거 거치대 안에 있어, 벤치마크 규칙에 따라 뺐습니다(거치대 전체가 라벨 하나입니다)',
          );
        default:
          return tr(lang, 'a kind of object the detection task does not score', '탐지 벤치마크가 채점하지 않는 종류의 물체입니다');
      }
  }
}
