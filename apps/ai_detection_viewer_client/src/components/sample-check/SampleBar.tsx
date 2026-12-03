'use client';

import { useLang, useTr } from '@/components/language';
import { RecordsMenu } from '@/components/review';
import { clearWording } from '@/lib/sampling';

type Props = {
  /** Size of the set the sample is drawn from; `null` while it is not known yet. */
  population: number | null;
  size: number;
  /** The sizes on offer (already limited to what the population allows). */
  sizes: readonly number[];
  onChangeSize: (size: number) => void;
  /** Minimum score the population was computed with (the fixed default). */
  minScore: number;
  onExport: () => void;
  /** The menu needs the sample; disabled until it exists. */
  canExport: boolean;
  /** Boxes of the sample that have a verdict. */
  judged: number;
  /** Every stored verdict of the sample check — what "clear all" deletes. */
  verdictCount: number;
  /** A sample-check export was chosen to be read back. */
  onImportFile: (file: File) => void;
  /** Delete every verdict of the sample check. */
  onClearAll: () => void;
  onExit: () => void;
};

const number = (n: number) => n.toLocaleString('en-US');

/**
 * (F7.5) The filter-bar slot during the sample check. It says what is being
 * looked at — a random sample of the false alarms with no label nearby — and
 * that the sample is fixed: the score slider and the IoU choice of evaluate
 * mode are not shown here because they do not change it.
 */
export function SampleBar({
  population,
  size,
  sizes,
  onChangeSize,
  minScore,
  onExport,
  canExport,
  judged,
  verdictCount,
  onImportFile,
  onClearAll,
  onExit,
}: Props) {
  const lang = useLang();
  const t = useTr();
  const fixedNote = t(
    `The same boxes every time: all false alarms with no label nearby at score ≥ ${minScore.toFixed(2)}, shuffled once with a fixed seed. Moving the score slider or choosing another IoU in evaluate mode does not change this set.`,
    `언제나 같은 박스가 나옵니다. 점수 ${minScore.toFixed(2)} 이상이고 근처에 라벨이 없는 헛짚음을 모두 모아, 정해진 순서(seed)로 한 번만 섞었습니다. Evaluate에서 점수나 IoU를 바꿔도 이 표본은 바뀌지 않습니다.`,
  );
  return (
    <div className="flex items-center flex-wrap lg:flex-nowrap gap-x-4 gap-y-2 h-full bg-zinc-900/60 border-b border-zinc-800 px-4 py-1.5">
      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
        Sample check
      </span>
      <span className="shrink-0 text-xs text-zinc-300">{t('False alarms with no label nearby', '근처에 라벨이 없는 헛짚음')}</span>
      <span aria-hidden="true" className="hidden lg:block w-px h-5 bg-zinc-800 shrink-0" />
      <span className="shrink-0 text-xs text-zinc-400 tabular-nums" title={fixedNote}>
        {population === null ? (
          t('drawing the sample…', '표본을 뽑는 중…')
        ) : (
          <>
            {t(
              <>
                random <span className="font-semibold text-zinc-100">{Math.min(size, population)}</span> of{' '}
                {number(population)}
              </>,
              <>
                {number(population)}개 중 무작위{' '}
                <span className="font-semibold text-zinc-100">{Math.min(size, population)}</span>개
              </>,
            )}
          </>
        )}
      </span>
      {sizes.length > 1 && (
        <div className="shrink-0 flex items-center gap-1.5">
          <span className="hidden xl:inline text-[11px] text-zinc-500">Sample size</span>
          <div role="group" aria-label="Sample size" className="flex items-center rounded-md bg-zinc-800 p-0.5">
            {sizes.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={option === size}
                onClick={() => onChangeSize(option)}
                title={
                  option === size
                    ? t(`The sample is the first ${option} boxes of the drawn order`, `섞은 순서에서 앞의 ${option}개를 쓰고 있습니다`)
                    : t(
                        `Use the first ${option} boxes of the same drawn order — verdicts already given are kept`,
                        `같은 순서에서 앞의 ${option}개로 바꿉니다. 이미 한 판정은 남습니다.`,
                      )
                }
                className={[
                  'px-2 py-0.5 text-xs rounded tabular-nums transition-colors',
                  option === size
                    ? 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/40'
                    : 'text-zinc-400 hover:text-zinc-200',
                ].join(' ')}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      )}
      {/* Only where the whole sentence fits: a cut-off sentence is worse than
          none (the same facts are in the tooltip of the count). */}
      <span className="hidden min-[1440px]:inline shrink-0 text-[11px] text-zinc-500" title={fixedNote}>
        {t('same boxes every time · fixed rules: score ≥', '언제나 같은 박스 · 고정 기준: 점수 ≥')} {minScore.toFixed(2)}
      </span>
      <div className="flex items-center gap-2 ml-auto shrink-0">
        {/* The same menu as the label review's "Export": download, read a file
            back, or clear every verdict (two clicks). A menu rather than three
            buttons, so the bar keeps its width on a narrow window. */}
        <RecordsMenu
          ariaLabel="Export sample check"
          disabled={!canExport}
          title={t(
            'Download the sample and its verdicts, read a file back, or clear all verdicts',
            '표본과 판정을 내려받거나, 파일을 다시 불러오거나, 판정을 모두 지웁니다',
          )}
          buttonClassName="inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded border border-zinc-800 text-zinc-300 hover:border-sky-400/40 hover:text-zinc-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          head={t(
            `${judged} of ${population === null ? size : Math.min(size, population)} sampled boxes judged · saved in this browser`,
            `표본 ${population === null ? size : Math.min(size, population)}개 중 ${judged}개 판정 · 이 브라우저에 저장됨`,
          )}
          downloads={[{ label: 'Download JSON', hint: t('sample + verdicts', '표본 + 판정'), onSelect: onExport }]}
          importItem={{ hint: t('a sample file exported here', '여기서 내보낸 표본 파일'), onFile: onImportFile }}
          reset={clearWording(verdictCount, lang)}
          resetDisabled={verdictCount === 0}
          onReset={onClearAll}
        />
        <button
          type="button"
          onClick={onExit}
          aria-label="Exit sample check"
          aria-keyshortcuts="Escape"
          className="text-xs px-2 py-0.5 rounded border border-zinc-800 text-zinc-300 hover:border-sky-400/40 hover:text-zinc-100 transition-colors"
        >
          Exit sample check{' '}
          {/* Escape leaves the sample check (usage finding #10). The accessible
              name stays "Exit sample check". */}
          <kbd
            aria-hidden="true"
            className="ml-0.5 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-[3px] border border-current font-mono text-[10px] font-semibold leading-none opacity-70"
          >
            Esc
          </kbd>
        </button>
      </div>
    </div>
  );
}
