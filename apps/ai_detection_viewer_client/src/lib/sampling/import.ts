import { tr, type Lang } from '@/lib/i18n';
import { reviewKey, sanitizeReviews, type ReviewMap } from '@/lib/review';
import { SAMPLE_EXPORT_FORMAT } from './export';
import {
  SAMPLE_VERDICTS,
  toReviewVerdict,
  toSampleVerdict,
  type SampleKey,
  type SampleVerdict,
} from './sample-check';

/**
 * (the other half of `export.ts`) Reading a sample-check file back.
 *
 * The verdicts on the sampled false alarms are the evidence behind a sentence
 * like "83 of 100 sampled boxes were real objects without a label" — and they
 * live in one browser's storage. With this a file exported earlier restores
 * them, which also makes "clear all verdicts" safe to offer.
 *
 * Same shape as the label-review import (`lib/review/import`): parse, then
 * PLAN — the screen shows the counts before anything is written. Pure; no
 * store, no DOM (Rule #3). The storage format does not change: an import ends
 * in ordinary records of the sample-check scope.
 */

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export type ParsedSampleFile = {
  format: string;
  exportedAt: string | null;
  /** The seed the file's sample was drawn with; `null` when it does not say. */
  seed: number | null;
  /** How many boxes the file's sample has (judged or not). */
  size: number;
  /** Size of the population the file's sample was drawn from; `null` when it does not say. */
  population: number | null;
  /** The verdicts as records of the sample-check scope (object id = prediction id). */
  records: ReviewMap;
  /** Items of the file without a verdict (not an error: the sample was not finished). */
  unjudged: number;
  /** Items that could not be read: no ids, or an unknown verdict. */
  invalid: number;
};

export type SampleFileResult = { ok: true; file: ParsedSampleFile } | { ok: false; message: string };

/** A document that says it is a sample-check export → its verdicts. */
export function parseSampleExport(data: Record<string, unknown>, lang: Lang = 'en'): SampleFileResult {
  const format = typeof data.format === 'string' ? data.format : '';
  if (format !== SAMPLE_EXPORT_FORMAT) {
    return {
      ok: false,
      message: tr(
        lang,
        `This file's format (${format || 'none'}) is not a sample-check export (${SAMPLE_EXPORT_FORMAT}).`,
        `이 파일의 형식(${format || '없음'})은 표본 검수에서 내보낸 것(${SAMPLE_EXPORT_FORMAT})이 아닙니다.`,
      ),
    };
  }
  if (!Array.isArray(data.items)) {
    return {
      ok: false,
      message: tr(
        lang,
        'This sample-check export has no list of items — the file may be cut off.',
        '이 표본 검수 파일에는 항목의 목록이 없습니다. 파일이 중간에 잘렸을 수 있습니다.',
      ),
    };
  }

  const rows: Record<string, unknown> = {};
  let unjudged = 0;
  let invalid = 0;
  data.items.forEach((item: unknown, index: number) => {
    if (!isObject(item)) {
      invalid += 1;
      return;
    }
    if (item.verdict === null || item.verdict === undefined) {
      unjudged += 1;
      return;
    }
    if (!SAMPLE_VERDICTS.includes(item.verdict as SampleVerdict)) {
      invalid += 1;
      return;
    }
    rows[index] = {
      frameId: item.frameId,
      objectId: item.predictionId,
      verdict: toReviewVerdict(item.verdict as SampleVerdict),
      reviewedAt: item.judgedAt,
    };
  });
  // The same validator as the browser storage (ids, verdict, date).
  const records = sanitizeReviews({ 'nuscenes-false-alarms': rows })['nuscenes-false-alarms'];
  invalid += Object.keys(rows).length - Object.keys(records).length;

  const sample = isObject(data.sample) ? data.sample : {};
  const population = isObject(data.population) ? data.population : {};
  return {
    ok: true,
    file: {
      format,
      exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : null,
      seed: typeof sample.seed === 'number' ? sample.seed : null,
      size: data.items.length,
      population: typeof population.size === 'number' ? population.size : null,
      records,
      unjudged,
      invalid,
    },
  };
}

export type SampleImportMode =
  /** Keep the browser's verdicts; add the file's for boxes that have none. */
  | 'add'
  /** Clear the browser's sample-check verdicts, then load the file's. */
  | 'replace';

export type SampleImportOutcome = { records: ReviewMap; added: number; removed: number };

export type SampleImportPlan = {
  /** Verdicts of the file that can be used here: the box is one this app samples from. */
  file: { verdicts: number; counts: Record<SampleVerdict, number> };
  /** Sample-check verdicts the browser holds now. */
  here: number;
  /** Boxes judged on both sides ("add" keeps the browser's verdict). */
  both: number;
  /** Items that cannot be used: unreadable, or about a box this app does not sample from. */
  unusable: number;
  outcome: Record<SampleImportMode, SampleImportOutcome>;
};

/**
 * What importing `file` would do — nothing is changed here.
 *
 * `known` is every box a verdict can be about: the app's drawn order (the
 * whole shuffled population, of which the sample is the first N). A verdict on
 * any other box could never be shown or counted, so it is not imported. A file
 * made by this app on the same data matches box for box.
 */
export function planSampleImport(
  file: ParsedSampleFile,
  current: ReviewMap,
  known: readonly SampleKey[],
): SampleImportPlan {
  const knownKeys = new Set(known.map((item) => reviewKey(item.frameId, item.predictionId)));
  const usable: ReviewMap = Object.fromEntries(
    Object.entries(file.records).filter(([key]) => knownKeys.has(key)),
  );
  const usableCount = Object.keys(usable).length;
  const both = Object.keys(usable).filter((key) => key in current).length;
  const counts: Record<SampleVerdict, number> = { 'real-object': 0, 'model-wrong': 0, unclear: 0 };
  for (const record of Object.values(usable)) counts[toSampleVerdict(record.verdict)] += 1;
  const here = Object.keys(current).length;
  return {
    file: { verdicts: usableCount, counts },
    here,
    both,
    unusable: file.invalid + (Object.keys(file.records).length - usableCount),
    outcome: {
      add: { records: { ...usable, ...current }, added: usableCount - both, removed: 0 },
      replace: { records: usable, added: usableCount - both, removed: here },
    },
  };
}
