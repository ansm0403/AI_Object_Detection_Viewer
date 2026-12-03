import { tr, type Lang } from '@/lib/i18n';
import { editKey, sanitizeEdits, type EditMap } from '@/lib/editing';
import type { Frame } from '@/lib/types';
import { REVIEW_EXPORT_FORMAT, REVIEW_EXPORT_FORMAT_SCENES } from './export';
import { sanitizeReviews } from './persisted';
import { reviewKey } from './records';
import type { ReviewMap, Verdict } from './types';

/**
 * Reading an exported review file back (the other half of `export.ts`).
 *
 * Why: the records live in ONE browser's storage. Until now the exported file
 * was an archive only — if the site data was cleared, nothing could bring the
 * verdicts and edits back into the app.
 *
 * Three pure steps, so each can be tested on its own and the screen can show
 * what WOULD happen before anything is written:
 *  1. `readJsonExport`   text → "which of this app's files is it?"
 *  2. `parseReviewExport` the file → validated records (reviews + edits)
 *  3. `planReviewImport`  file + what the browser holds + the data on screen
 *                         → the counts to show, and the record sets after an
 *                         import, for both ways of bringing the file in.
 *
 * A file is OUTSIDE input, exactly like stored data: every record goes through
 * the same validators as the browser storage (`sanitizeReviews`,
 * `sanitizeEdits`) — a row that fails is skipped and counted, never thrown on
 * (Error Defaults). Nothing here touches a store or the DOM (Rule #3); the
 * storage format does not change — an import ends in ordinary records.
 */

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Every version `export.ts` has written. All identify a box by (frame id, object id). */
export const REVIEW_IMPORT_FORMATS: readonly string[] = [
  REVIEW_EXPORT_FORMAT, // review@1 (F4): one scene, no edits
  'ai-detection-viewer/review@2', // (F7) scenes
  REVIEW_EXPORT_FORMAT_SCENES, // review@3 (F8): scenes + edits
];

export type JsonExport =
  | { ok: true; format: string; data: Record<string, unknown> }
  | { ok: false; message: string };

/**
 * The text of a file → a JSON document that names its format. Says why when it
 * is not one (a CSV, another program's JSON, a truncated download).
 */
export function readJsonExport(text: string, lang: Lang = 'en'): JsonExport {
  let data: unknown;
  try {
    // A UTF-8 file may start with a byte-order mark (0xFEFF); JSON.parse rejects it.
    data = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    return {
      ok: false,
      message: tr(
        lang,
        'This is not a JSON file. Only the JSON export can be read back — the CSV file is for spreadsheets and does not hold what a box was edited from.',
        'JSON 파일이 아닙니다. JSON으로 내보낸 파일만 다시 불러올 수 있습니다. CSV는 표 프로그램용이라 고친 박스의 원래 값이 들어 있지 않습니다.',
      ),
    };
  }
  if (!isObject(data) || typeof data.format !== 'string') {
    return {
      ok: false,
      message: tr(
        lang,
        'This JSON file is not an export of this app (it has no "format").',
        '이 앱에서 내보낸 JSON 파일이 아닙니다("format" 칸이 없습니다).',
      ),
    };
  }
  return { ok: true, format: data.format, data };
}

/** What a review export holds, validated. */
export type ParsedReviewFile = {
  format: string;
  /** ISO time the file was written; `null` when it does not say. */
  exportedAt: string | null;
  /** True when the records are about a practice set (deliberately modified labels). */
  practice: boolean;
  /** The scenes the file says it covers; `null` when it does not say (review@1). */
  scenes: string[] | null;
  /** The verdicts, keyed like the stored ones. */
  reviews: ReviewMap;
  /** The box edits, keyed like the stored ones. */
  edits: EditMap;
  /**
   * Rows (or halves of rows) that could not be read: no ids, an unknown
   * verdict, an edit with a missing or impossible number. A repeated box counts
   * here too — the later row wins.
   */
  invalid: number;
};

export type ReviewFileResult =
  | { ok: true; file: ParsedReviewFile }
  | { ok: false; message: string };

/**
 * A document that says it is a review export → its records.
 *
 * A row can carry a verdict, an edit, or both (review@3: an edited box that was
 * never judged has `verdict: null`). The edit that is stored is the file's
 * `edit.edited` — the seven numbers the reviewer set; `original` and `change`
 * are derived from the data and are not read. The file rounds to six decimals,
 * so an imported edit is within a thousandth of a millimetre of the one that
 * was exported.
 */
export function parseReviewExport(
  data: Record<string, unknown>,
  lang: Lang = 'en',
): ReviewFileResult {
  const format = typeof data.format === 'string' ? data.format : '';
  if (!REVIEW_IMPORT_FORMATS.includes(format)) {
    return {
      ok: false,
      message: tr(
        lang,
        `This file's format (${format || 'none'}) is not a review export this version can read (${REVIEW_IMPORT_FORMATS.join(', ')}).`,
        `이 파일의 형식(${format || '없음'})은 이 버전이 읽을 수 있는 검수 기록(${REVIEW_IMPORT_FORMATS.join(', ')})이 아닙니다.`,
      ),
    };
  }
  if (!Array.isArray(data.reviews)) {
    return {
      ok: false,
      message: tr(
        lang,
        'This review export has no list of reviews — the file may be cut off.',
        '이 파일에는 검수 기록의 목록이 없습니다. 파일이 중간에 잘렸을 수 있습니다.',
      ),
    };
  }

  const reviewRows: Record<string, unknown> = {};
  const editRows: Record<string, unknown> = {};
  let invalid = 0;
  data.reviews.forEach((row: unknown, index: number) => {
    if (!isObject(row)) {
      invalid += 1;
      return;
    }
    const { frameId, objectId } = row;
    const hasVerdict = row.verdict !== null && row.verdict !== undefined;
    const edit = isObject(row.edit) ? row.edit : null;
    if (!hasVerdict && !edit) {
      invalid += 1; // a row that says nothing
      return;
    }
    if (hasVerdict) {
      reviewRows[index] = {
        frameId,
        objectId,
        verdict: row.verdict,
        reasons: row.reasons,
        note: row.note,
        reviewedAt: row.reviewedAt,
      };
    }
    if (edit) {
      const edited = isObject(edit.edited) ? edit.edited : {};
      editRows[index] = {
        frameId,
        objectId,
        translation: edited.translation,
        size: edited.size,
        yaw: edited.yaw,
        editedAt: edit.editedAt,
      };
    }
  });

  // The same validators as the browser storage. Scope names are only the
  // envelope those functions expect; the caller decides where records go.
  const reviews = sanitizeReviews({ nuscenes: reviewRows }).nuscenes;
  const edits = sanitizeEdits({ nuscenes: editRows }).nuscenes;
  invalid += Object.keys(reviewRows).length - Object.keys(reviews).length;
  invalid += Object.keys(editRows).length - Object.keys(edits).length;

  return {
    ok: true,
    file: {
      format,
      exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : null,
      practice: data.practice === true,
      scenes: Array.isArray(data.scenes)
        ? data.scenes.filter((name): name is string => typeof name === 'string')
        : null,
      reviews,
      edits,
      invalid,
    },
  };
}

/** Where the page is when a file is offered. */
export type ImportContext = {
  /** The data on screen is a practice set. */
  practice: boolean;
  /** Name of the scene on screen. */
  sceneOnScreen: string | null;
  /** Every scene's boxes are in memory (they are what a row is checked against). */
  allScenesLoaded: boolean;
};

/**
 * Why this file cannot be imported HERE, or `null` when it can.
 *
 * Practice records and real records never mix: a file goes only into the
 * record set of its own kind, and only while that kind is on screen — so the
 * reviewer always sees the records the file is being added to.
 */
export function reviewImportBlock(
  file: ParsedReviewFile,
  context: ImportContext,
  lang: Lang = 'en',
): string | null {
  if (file.practice && !context.practice) {
    return tr(
      lang,
      'This file holds PRACTICE reviews (of labels that were deliberately modified). Turn Practice on to import it — it is never added to your real reviews.',
      '연습 모드의 검수 기록입니다(일부러 바꾼 라벨에 대한 것). 불러오려면 Practice를 켜세요. 실제 검수 기록에는 섞이지 않습니다.',
    );
  }
  if (!file.practice && context.practice) {
    return tr(
      lang,
      'This file holds reviews of the REAL annotations. Turn Practice off to import it — it is never added to the practice reviews.',
      '실제 라벨의 검수 기록입니다. 불러오려면 Practice를 끄세요. 연습 기록에는 섞이지 않습니다.',
    );
  }
  if (file.practice) {
    if (file.scenes && context.sceneOnScreen && !file.scenes.includes(context.sceneOnScreen)) {
      return tr(
        lang,
        `This practice file covers ${file.scenes.join(', ')}; the scene on screen is ${context.sceneOnScreen}. Open that scene (with Practice on) to import it.`,
        `파일의 장면(${file.scenes.join(', ')})과 지금 보이는 장면(${context.sceneOnScreen})이 다릅니다. Practice를 켠 채 파일의 장면을 열고 다시 불러오세요.`,
      );
    }
    return null;
  }
  if (!context.allScenesLoaded) {
    return tr(
      lang,
      'The scenes are still loading — every row is checked against their boxes. Try again in a moment.',
      '장면을 아직 불러오는 중입니다. 파일의 기록을 장면의 박스와 맞춰 봐야 하니, 잠시 뒤에 다시 해 보세요.',
    );
  }
  return null;
}

/** How a file is brought in. */
export type ImportMode =
  /** Keep everything the browser holds; add the file's records for boxes that have none. */
  | 'add'
  /** In the scenes the file covers: delete what the browser holds, then load the file. */
  | 'replace';

export type ImportOutcome = {
  reviews: ReviewMap;
  edits: EditMap;
  /** Records the browser did not have before. */
  added: { reviews: number; edits: number };
  /** Records of the browser that are gone (replaced or deleted). */
  removed: { reviews: number; edits: number };
};

export type ReviewImportPlan = {
  /** What the file holds that can be used here: the row's box is in the data. */
  file: { reviews: number; edits: number; verdicts: Record<Verdict, number> };
  /** What the browser holds in the scenes the file covers — what "replace" deletes. */
  here: { reviews: number; edits: number };
  /** Boxes with a record on both sides ("add" keeps the browser's). */
  both: { reviews: number; edits: number };
  /** Rows that cannot be used: unreadable, or about a box that is not in this data. */
  unusable: number;
  /** Scenes of the data the file covers. */
  scenes: string[];
  /** The record sets after the import, for each way of doing it. */
  outcome: Record<ImportMode, ImportOutcome>;
};

const pick = <T>(map: Record<string, T>, keep: (key: string, value: T) => boolean): Record<string, T> =>
  Object.fromEntries(Object.entries(map).filter(([key, value]) => keep(key, value)));
const size = (map: Record<string, unknown>) => Object.keys(map).length;

/**
 * What importing `file` would do — nothing is changed here.
 *
 * `scenes` is the data a row is checked against: the frames AS THE DATA HAS
 * THEM, of every scene that could be covered (the same list an export is built
 * from). A record whose box is not in them is not imported: it could never be
 * shown, counted or exported again.
 *
 * "Covered" scenes are the ones the file names (`scenes`); a file that names
 * none (review@1) covers the scenes its rows fall in. "Replace" clears the
 * browser's records in the covered scenes only — a file of some scenes does
 * not wipe the others.
 */
export function planReviewImport(
  file: ParsedReviewFile,
  current: { reviews: ReviewMap; edits: EditMap },
  scenes: readonly { name: string; frames: readonly Frame[] }[],
): ReviewImportPlan {
  const sceneOfFrame = new Map<string, string>();
  const boxes = new Set<string>();
  for (const scene of scenes) {
    for (const frame of scene.frames) {
      sceneOfFrame.set(frame.id, scene.name);
      for (const box of frame.detections3D) boxes.add(reviewKey(frame.id, box.id));
    }
  }

  // Usable = the box is in the data (review and edit keys have the same form).
  const reviews = pick(file.reviews, (_, record) => boxes.has(reviewKey(record.frameId, record.objectId)));
  const edits = pick(file.edits, (_, record) => boxes.has(editKey(record.frameId, record.objectId)));

  const named = file.scenes ? new Set(file.scenes) : null;
  const touched = new Set<string>();
  for (const record of [...Object.values(reviews), ...Object.values(edits)]) {
    const scene = sceneOfFrame.get(record.frameId);
    if (scene !== undefined) touched.add(scene);
  }
  const covered = scenes.map((scene) => scene.name).filter((name) => (named ? named.has(name) : touched.has(name)));
  const coveredSet = new Set(covered);
  const inCovered = (frameId: string) => {
    const scene = sceneOfFrame.get(frameId);
    return scene !== undefined && coveredSet.has(scene);
  };

  const hereReviews = pick(current.reviews, (_, record) => inCovered(record.frameId));
  const hereEdits = pick(current.edits, (_, record) => inCovered(record.frameId));
  const bothReviews = Object.keys(reviews).filter((key) => key in current.reviews).length;
  const bothEdits = Object.keys(edits).filter((key) => key in current.edits).length;

  const verdicts: Record<Verdict, number> = { approved: 0, rejected: 0, unsure: 0 };
  for (const record of Object.values(reviews)) verdicts[record.verdict] += 1;

  const outcome: Record<ImportMode, ImportOutcome> = {
    add: {
      // The browser's records win: spread last.
      reviews: { ...reviews, ...current.reviews },
      edits: { ...edits, ...current.edits },
      added: { reviews: size(reviews) - bothReviews, edits: size(edits) - bothEdits },
      removed: { reviews: 0, edits: 0 },
    },
    replace: {
      reviews: { ...pick(current.reviews, (_, record) => !inCovered(record.frameId)), ...reviews },
      edits: { ...pick(current.edits, (_, record) => !inCovered(record.frameId)), ...edits },
      added: { reviews: size(reviews) - bothReviews, edits: size(edits) - bothEdits },
      removed: { reviews: size(hereReviews), edits: size(hereEdits) },
    },
  };

  return {
    file: { reviews: size(reviews), edits: size(edits), verdicts },
    here: { reviews: size(hereReviews), edits: size(hereEdits) },
    both: { reviews: bothReviews, edits: bothEdits },
    unusable:
      file.invalid + (size(file.reviews) - size(reviews)) + (size(file.edits) - size(edits)),
    scenes: covered,
    outcome,
  };
}
