import { tr, type Lang } from '@/lib/i18n';
import { countOf, localMinute, shortFormat, type ImportDialogModel } from '@/lib/review';
import type { ParsedSampleFile, SampleImportMode, SampleImportOutcome, SampleImportPlan } from './import';
import { SAMPLE_SEED } from './order';

/**
 * What the import dialog says for a sample-check file — the same model the
 * label review builds (`lib/review/import-text`), so one dialog shows both.
 */
export function describeSampleImport(
  file: ParsedSampleFile,
  plan: SampleImportPlan,
  lang: Lang = 'en',
): ImportDialogModel {
  const sameSample = file.seed === SAMPLE_SEED;
  const meta = [
    shortFormat(file.format),
    tr(lang, `exported ${localMinute(file.exportedAt)}`, `내보낸 때 ${file.exportedAt ? localMinute(file.exportedAt) : '모름'}`),
    `seed ${file.seed ?? 'unknown'}`,
    tr(
      lang,
      `${file.size.toLocaleString('en-US')} of ${file.population === null ? '?' : file.population.toLocaleString('en-US')}`,
      `${file.population === null ? '?' : file.population.toLocaleString('en-US')}개 중 ${file.size.toLocaleString('en-US')}개`,
    ),
  ].join(' · ') +
    (sameSample
      ? tr(lang, ' — the seed this app draws its sample with', ' — 이 앱이 표본을 뽑는 seed와 같습니다')
      : tr(lang, ' — NOT the seed this app uses', ' — 이 앱의 seed와 다릅니다'));

  const { counts } = plan.file;
  const rows = [
    {
      label: 'Verdicts',
      here: String(plan.here),
      file: String(plan.file.verdicts),
      note: tr(
        lang,
        `${counts['real-object']} real object · ${counts['model-wrong']} model wrong · ${counts.unclear} unclear`,
        `진짜 물체 ${counts['real-object']} · 모델이 틀림 ${counts['model-wrong']} · 판단 불가 ${counts.unclear}`,
      ),
    },
    { label: 'On the same box', here: '', file: String(plan.both), note: tr(lang, 'judged in this browser AND in the file', '이 브라우저와 파일에서 모두 판정한 것') },
    {
      label: 'Cannot be used',
      here: '',
      file: String(plan.unusable),
      note: tr(
        lang,
        'items that are unreadable or about a box this app does not sample from',
        '읽을 수 없거나 이 앱의 표본 대상이 아닌 박스의 항목',
      ),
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
          ? tr(
              lang,
              `Nothing can be imported: none of the file's ${countOf(plan.unusable, 'verdict')} is about a box this app samples from.`,
              `불러올 것이 없습니다. 파일의 판정 ${plan.unusable}개를 모두 쓸 수 없습니다.`,
            )
          : tr(lang, 'Nothing can be imported: the file holds no verdict.', '불러올 것이 없습니다. 파일에 판정이 없습니다.'),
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
              title: tr(lang, 'Load the file', '파일을 불러오기'),
              body: tr(
                lang,
                `This browser holds no sample-check verdict yet. Loads the ${countOf(plan.file.verdicts, 'verdict')} of the file.`,
                `이 브라우저에는 표본 검수 판정이 아직 없습니다. 파일의 판정 ${plan.file.verdicts}개를 불러옵니다.`,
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
                `Keeps the ${countOf(plan.here, 'verdict')} in this browser and adds the ${countOf(add.added, 'verdict')} that are only in the file.` +
                  (plan.both > 0
                    ? ` On the ${plan.both === 1 ? '1 box that is' : `${plan.both} boxes that are`} in both, this browser’s verdict stays.`
                    : ''),
                `이 브라우저의 판정 ${plan.here}개는 그대로 두고, 파일에만 있는 판정 ${add.added}개를 더합니다.` +
                  (plan.both > 0 ? ` 양쪽에 다 있는 박스 ${plan.both}개는 이 브라우저의 판정이 남습니다.` : ''),
              ),
              danger: false,
            },
            {
              mode: 'replace',
              title: tr(lang, 'Replace with the file', '파일로 바꾸기'),
              body: tr(
                lang,
                `Clears the ${countOf(plan.here, 'verdict')} in this browser, then loads the ${countOf(plan.file.verdicts, 'verdict')} of the file. No undo — export this browser’s verdicts first if you may want them back.`,
                `이 브라우저의 판정 ${plan.here}개를 지우고 파일의 판정 ${plan.file.verdicts}개를 불러옵니다. 되돌릴 수 없습니다. 다시 필요할 수 있으면 먼저 이 브라우저의 판정을 내보내세요.`,
              ),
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
  lang: Lang = 'en',
): string {
  const did =
    mode === 'replace' && outcome.removed > 0
      ? `Cleared ${countOf(outcome.removed, 'verdict')}, then loaded the file.`
      : `Added ${countOf(outcome.added, 'verdict')}.`;
  const didKo =
    mode === 'replace' && outcome.removed > 0
      ? `판정 ${outcome.removed}개를 지우고 파일을 불러왔습니다.`
      : `판정 ${outcome.added}개를 더했습니다.`;
  return tr(
    lang,
    `${did} The sample check now holds ${countOf(after, 'verdict')}. Your reviews, practice reviews and box edits were not touched.`,
    `${didKo} 지금 표본 검수에는 판정 ${after}개가 있습니다. 실제 검수 기록, 연습 기록, 고친 박스는 건드리지 않았습니다.`,
  );
}
