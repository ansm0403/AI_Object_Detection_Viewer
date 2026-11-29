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

/**
 * The dialog for a label-review file.
 *
 * @param sceneTotal How many scenes the data has — to say when the file covers fewer.
 */
export function describeReviewImport(
  file: ParsedReviewFile,
  plan: ReviewImportPlan,
  sceneTotal: number,
): ImportDialogModel {
  const partial = plan.scenes.length < sceneTotal;
  const covers = partial
    ? `${plan.scenes.length} of ${sceneTotal} scenes`
    : countOf(plan.scenes.length, 'scene');
  const meta = [
    shortFormat(file.format),
    `exported ${localMinute(file.exportedAt)}`,
    covers,
    file.practice ? 'PRACTICE set (labels deliberately modified)' : 'real annotations (not practice)',
  ].join(' · ');

  const { verdicts } = plan.file;
  const both = plan.both.reviews + plan.both.edits;
  const rows = [
    {
      label: 'Reviews',
      here: String(plan.here.reviews),
      file: String(plan.file.reviews),
      note: `${verdicts.approved} approved · ${verdicts.rejected} rejected · ${verdicts.unsure} unsure`,
    },
    { label: 'Box edits', here: String(plan.here.edits), file: String(plan.file.edits), note: '' },
    { label: 'On the same box', here: '', file: String(both), note: 'in this browser AND in the file' },
    {
      label: 'Cannot be used',
      here: '',
      file: String(plan.unusable),
      note: 'rows that are unreadable or whose box is not in this data',
    },
  ];
  const footnote = partial
    ? `"In this browser" counts the ${covers} the file covers. Records of the other scenes are not touched either way.`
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
          ? `Nothing can be imported: none of the file's ${countOf(plan.unusable, 'row')} is about a box of this data.`
          : 'Nothing can be imported: the file holds no review and no box edit.',
    };
  }

  const inBrowser = plan.here.reviews + plan.here.edits;
  const { add } = plan.outcome;
  const choices: ImportChoice[] =
    inBrowser === 0
      ? [
          {
            mode: 'add',
            title: 'Load the file',
            body: `This browser holds nothing${partial ? ' in these scenes' : ''} yet. Loads the ${records(plan.file.reviews, plan.file.edits)} of the file.`,
            danger: false,
          },
        ]
      : [
          {
            mode: 'add',
            title: 'Add what is missing',
            body:
              `Keeps the ${records(plan.here.reviews, plan.here.edits)} in this browser. ` +
              `Adds the ${records(add.added.reviews, add.added.edits)} that are only in the file.` +
              (both > 0
                ? ` On the ${both === 1 ? '1 box that is' : `${both} boxes that are`} in both, this browser’s record stays.`
                : ''),
            danger: false,
          },
          {
            mode: 'replace',
            title: 'Replace with the file',
            body:
              `Deletes the ${records(plan.here.reviews, plan.here.edits)} in this browser${partial ? ' (in the file’s scenes)' : ''}, ` +
              `then loads the ${records(plan.file.reviews, plan.file.edits)} of the file. ` +
              'No undo — download this browser’s reviews first if you may want them back.',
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
): string {
  const did =
    mode === 'replace' && outcome.removed.reviews + outcome.removed.edits > 0
      ? `Deleted ${records(outcome.removed.reviews, outcome.removed.edits)}, then loaded the file.`
      : `Added ${records(outcome.added.reviews, outcome.added.edits)}.`;
  const untouched = practice
    ? 'Your real reviews and the sample-check verdicts were not touched.'
    : 'Practice reviews and sample-check verdicts were not touched.';
  return `${did} ${practice ? 'The practice set' : 'This browser'} now holds ${records(after.reviews, after.edits)}. ${untouched}`;
}
