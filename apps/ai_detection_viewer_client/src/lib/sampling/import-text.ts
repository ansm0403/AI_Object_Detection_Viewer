import { countOf, localMinute, shortFormat, type ImportDialogModel } from '@/lib/review';
import type { ParsedSampleFile, SampleImportMode, SampleImportOutcome, SampleImportPlan } from './import';
import { SAMPLE_SEED } from './order';

/**
 * What the import dialog says for a sample-check file — the same model the
 * label review builds (`lib/review/import-text`), so one dialog shows both.
 */
export function describeSampleImport(file: ParsedSampleFile, plan: SampleImportPlan): ImportDialogModel {
  const sameSample = file.seed === SAMPLE_SEED;
  const meta = [
    shortFormat(file.format),
    `exported ${localMinute(file.exportedAt)}`,
    `seed ${file.seed ?? 'unknown'}`,
    `${file.size.toLocaleString('en-US')} of ${file.population === null ? '?' : file.population.toLocaleString('en-US')}`,
  ].join(' · ') + (sameSample ? ' — the seed this app draws its sample with' : ' — NOT the seed this app uses');

  const { counts } = plan.file;
  const rows = [
    {
      label: 'Verdicts',
      here: String(plan.here),
      file: String(plan.file.verdicts),
      note: `${counts['real-object']} real object · ${counts['model-wrong']} model wrong · ${counts.unclear} unclear`,
    },
    { label: 'On the same box', here: '', file: String(plan.both), note: 'judged in this browser AND in the file' },
    {
      label: 'Cannot be used',
      here: '',
      file: String(plan.unusable),
      note: 'items that are unreadable or about a box this app does not sample from',
    },
  ];

  if (plan.file.verdicts === 0) {
    return {
      title: 'Import sample-check verdicts',
      meta,
      rows,
      footnote: null,
      choices: [],
      nothing:
        plan.unusable > 0
          ? `Nothing can be imported: none of the file's ${countOf(plan.unusable, 'verdict')} is about a box this app samples from.`
          : 'Nothing can be imported: the file holds no verdict.',
    };
  }

  const { add } = plan.outcome;
  return {
    title: 'Import sample-check verdicts',
    meta,
    rows,
    footnote: null,
    nothing: null,
    choices:
      plan.here === 0
        ? [
            {
              mode: 'add',
              title: 'Load the file',
              body: `This browser holds no sample-check verdict yet. Loads the ${countOf(plan.file.verdicts, 'verdict')} of the file.`,
              danger: false,
            },
          ]
        : [
            {
              mode: 'add',
              title: 'Add what is missing',
              body:
                `Keeps the ${countOf(plan.here, 'verdict')} in this browser and adds the ${countOf(add.added, 'verdict')} that are only in the file.` +
                (plan.both > 0
                  ? ` On the ${plan.both === 1 ? '1 box that is' : `${plan.both} boxes that are`} in both, this browser’s verdict stays.`
                  : ''),
              danger: false,
            },
            {
              mode: 'replace',
              title: 'Replace with the file',
              body: `Clears the ${countOf(plan.here, 'verdict')} in this browser, then loads the ${countOf(plan.file.verdicts, 'verdict')} of the file. No undo — export this browser’s verdicts first if you may want them back.`,
              danger: true,
            },
          ],
  };
}

/** What to say after the import was applied. `after` = verdicts the scope holds now. */
export function describeSampleImportDone(
  mode: SampleImportMode,
  outcome: SampleImportOutcome,
  after: number,
): string {
  const did =
    mode === 'replace' && outcome.removed > 0
      ? `Cleared ${countOf(outcome.removed, 'verdict')}, then loaded the file.`
      : `Added ${countOf(outcome.added, 'verdict')}.`;
  return `${did} The sample check now holds ${countOf(after, 'verdict')}. Your reviews, practice reviews and box edits were not touched.`;
}
