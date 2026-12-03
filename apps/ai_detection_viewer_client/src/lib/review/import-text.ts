import { tr, type Lang } from '@/lib/i18n';
import type { ImportMode, ImportOutcome, ParsedReviewFile, ReviewImportPlan } from './import';

/**
 * What the import dialog says, as data.
 *
 * An import can delete records ("replace"), so the dialog has to state — in
 * numbers — what the browser holds, what the file holds and what each choice
 * does, BEFORE anything is written. The sentences are built here so they are
 * tested against the plan they describe; the dialog component only lays them
 * out. The sample check builds the same model for its own file
 * (`lib/sampling/import-text`).
 */
export type ImportChoice = {
  mode: ImportMode;
  title: string;
  body: string;
  /** The choice deletes records of the browser. */
  danger: boolean;
};

export type ImportDialogModel = {
  title: string;
  /** One line about the file: format, when, what it covers. */
  meta: string;
  /** The count table: label, "in this browser", "in the file", a remark. */
  rows: { label: string; here: string; file: string; note: string }[];
  /** Said under the table when the counts need a caveat; otherwise `null`. */
  footnote: string | null;
  /** The ways to bring the file in; empty when there is nothing to import. */
  choices: ImportChoice[];
  /** Why nothing can be imported; `null` when something can. */
  nothing: string | null;
};

/** "1 review" / "2 reviews" — the number always with its noun. */
export function countOf(n: number, noun: string): string {
  return `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`;
}

const two = (n: number) => String(n).padStart(2, '0');

/**
 * An ISO time as the LOCAL wall-clock minute, "2026-11-29 19:29" — the same
 * clock as the export's file name, so the dialog and the name agree. Returns
 * the text unchanged when it is not a time.
 */
export function localMinute(iso: string | null): string {
  if (!iso) return 'time unknown';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;
}

/** "review@3" from "ai-detection-viewer/review@3". */
export const shortFormat = (format: string): string => format.replace(/^ai-detection-viewer\//, '');

const records = (reviews: number, edits: number) =>
  `${countOf(reviews, 'review')} and ${countOf(edits, 'box edit')}`;

const recordsKo = (reviews: number, edits: number) => `검수 기록 ${reviews}개와 고친 박스 ${edits}개`;

/**
 * The dialog for a label-review file.
 *
 * @param sceneTotal How many scenes the data has — to say when the file covers fewer.
 */
export function describeReviewImport(
  file: ParsedReviewFile,
  plan: ReviewImportPlan,
  sceneTotal: number,
  lang: Lang = 'en',
): ImportDialogModel {
  const partial = plan.scenes.length < sceneTotal;
  const covers = partial
    ? `${plan.scenes.length} of ${sceneTotal} scenes`
    : countOf(plan.scenes.length, 'scene');
  const coversKo = partial
    ? `장면 ${sceneTotal}개 중 ${plan.scenes.length}개`
    : `장면 ${plan.scenes.length}개`;
  const meta = [
    shortFormat(file.format),
    tr(lang, `exported ${localMinute(file.exportedAt)}`, `내보낸 때 ${file.exportedAt ? localMinute(file.exportedAt) : '모름'}`),
    tr(lang, covers, coversKo),
    file.practice
      ? tr(lang, 'PRACTICE set (labels deliberately modified)', '연습 기록(일부러 바꾼 라벨)')
      : tr(lang, 'real annotations (not practice)', '실제 라벨의 기록(연습 아님)'),
  ].join(' · ');

  const { verdicts } = plan.file;
  const both = plan.both.reviews + plan.both.edits;
  const rows = [
    {
      label: 'Reviews',
      here: String(plan.here.reviews),
      file: String(plan.file.reviews),
      note: tr(
        lang,
        `${verdicts.approved} approved · ${verdicts.rejected} rejected · ${verdicts.unsure} unsure`,
        `승인 ${verdicts.approved} · 반려 ${verdicts.rejected} · 판단 불가 ${verdicts.unsure}`,
      ),
    },
    { label: 'Box edits', here: String(plan.here.edits), file: String(plan.file.edits), note: '' },
    { label: 'On the same box', here: '', file: String(both), note: tr(lang, 'in this browser AND in the file', '이 브라우저와 파일에 모두 있는 것') },
    {
      label: 'Cannot be used',
      here: '',
      file: String(plan.unusable),
      note: tr(
        lang,
        'rows that are unreadable or whose box is not in this data',
        '읽을 수 없거나 이 데이터에 없는 박스의 기록',
      ),
    },
  ];
  const footnote = partial
    ? tr(
        lang,
        `"In this browser" counts the ${covers} the file covers. Records of the other scenes are not touched either way.`,
        `"In this browser" 칸은 파일에 든 장면(${coversKo})의 기록만 센 것입니다. 다른 장면의 기록은 무엇을 골라도 바뀌지 않습니다.`,
      )
    : null;

  const inFile = plan.file.reviews + plan.file.edits;
  if (inFile === 0) {
    return {
      title: 'Import reviews',
      meta,
      rows,
      footnote,
      choices: [],
      nothing:
        plan.unusable > 0
          ? tr(
              lang,
              `Nothing can be imported: none of the file's ${countOf(plan.unusable, 'row')} is about a box of this data.`,
              `불러올 것이 없습니다. 파일의 기록 ${plan.unusable}줄을 모두 쓸 수 없습니다.`,
            )
          : tr(
              lang,
              'Nothing can be imported: the file holds no review and no box edit.',
              '불러올 것이 없습니다. 파일에 검수 기록도 고친 박스도 없습니다.',
            ),
    };
  }

  const inBrowser = plan.here.reviews + plan.here.edits;
  const { add } = plan.outcome;
  const choices: ImportChoice[] =
    inBrowser === 0
      ? [
          {
            mode: 'add',
            title: tr(lang, 'Load the file', '파일을 불러오기'),
            body: tr(
              lang,
              `This browser holds nothing${partial ? ' in these scenes' : ''} yet. Loads the ${records(plan.file.reviews, plan.file.edits)} of the file.`,
              `이 브라우저에는 ${partial ? '이 장면들의 ' : ''}기록이 아직 없습니다. 파일의 ${recordsKo(plan.file.reviews, plan.file.edits)}를 불러옵니다.`,
            ),
            danger: false,
          },
        ]
      : [
          {
            mode: 'add',
            title: tr(lang, 'Add what is missing', '없는 것만 더하기'),
            body: tr(
              lang,
              `Keeps the ${records(plan.here.reviews, plan.here.edits)} in this browser. ` +
                `Adds the ${records(add.added.reviews, add.added.edits)} that are only in the file.` +
                (both > 0
                  ? ` On the ${both === 1 ? '1 record that is' : `${both} records that are`} in both, this browser’s record stays.`
                  : ''),
              `이 브라우저의 ${recordsKo(plan.here.reviews, plan.here.edits)}는 그대로 둡니다. ` +
                `파일에만 있는 ${recordsKo(add.added.reviews, add.added.edits)}를 더합니다.` +
                (both > 0 ? ` 양쪽에 다 있는 기록 ${both}개는 이 브라우저의 것이 남습니다.` : ''),
            ),
            danger: false,
          },
          {
            mode: 'replace',
            title: tr(lang, 'Replace with the file', '파일로 바꾸기'),
            body: tr(
              lang,
              `Deletes the ${records(plan.here.reviews, plan.here.edits)} in this browser${partial ? ' (in the file’s scenes)' : ''}, ` +
                `then loads the ${records(plan.file.reviews, plan.file.edits)} of the file. ` +
                'No undo — download this browser’s reviews first if you may want them back.',
              `이 브라우저의 ${recordsKo(plan.here.reviews, plan.here.edits)}를 지우고${partial ? '(파일에 든 장면만)' : ''}, ` +
                `파일의 ${recordsKo(plan.file.reviews, plan.file.edits)}를 불러옵니다. ` +
                '되돌릴 수 없습니다. 다시 필요할 수 있으면 먼저 이 브라우저의 기록을 내려받으세요.',
            ),
            danger: true,
          },
        ];
  return { title: 'Import reviews', meta, rows, footnote, choices, nothing: null };
}

/** What to say after the import was applied. `after` = what the record set holds now. */
export function describeReviewImportDone(
  mode: ImportMode,
  outcome: ImportOutcome,
  after: { reviews: number; edits: number },
  practice: boolean,
  lang: Lang = 'en',
): string {
  const did =
    mode === 'replace' && outcome.removed.reviews + outcome.removed.edits > 0
      ? `Deleted ${records(outcome.removed.reviews, outcome.removed.edits)}, then loaded the file.`
      : `Added ${records(outcome.added.reviews, outcome.added.edits)}.`;
  const untouched = practice
    ? 'Your real reviews and the sample-check verdicts were not touched.'
    : 'Practice reviews and sample-check verdicts were not touched.';
  const didKo =
    mode === 'replace' && outcome.removed.reviews + outcome.removed.edits > 0
      ? `${recordsKo(outcome.removed.reviews, outcome.removed.edits)}를 지우고 파일을 불러왔습니다.`
      : `${recordsKo(outcome.added.reviews, outcome.added.edits)}를 더했습니다.`;
  const untouchedKo = practice
    ? '실제 검수 기록과 표본 검수 판정은 건드리지 않았습니다.'
    : '연습 기록과 표본 검수 판정은 건드리지 않았습니다.';
  return tr(
    lang,
    `${did} ${practice ? 'The practice set' : 'This browser'} now holds ${records(after.reviews, after.edits)}. ${untouched}`,
    `${didKo} 지금 ${practice ? '연습 기록' : '이 브라우저'}에는 ${recordsKo(after.reviews, after.edits)}가 있습니다. ${untouchedKo}`,
  );
}
