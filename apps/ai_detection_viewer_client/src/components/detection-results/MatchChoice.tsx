'use client';

import { useTr } from '@/components/language';
import { SECTION_TITLE_CLASS } from '@/components/workspace';

type Props = {
  /** The thresholds of the rule table, in metres. */
  options: readonly number[];
  value: number;
  /** The threshold the benchmark measures its errors at — marked as the resting choice. */
  resting: number;
  onChange: (value: number) => void;
};

/**
 * (F10 step B) "Match within": how close a model box's centre must be to a
 * label's to count as having found it. The 3D counterpart of the 2D model's
 * IoU choice — the same place in the filter bar, the same look.
 *
 * The choice moves the COUNTS (found / missed / false alarm) and the outcome
 * colours. AP and mAP do not move: they are the mean over all of these
 * thresholds.
 */
export function MatchChoice({ options, value, resting, onChange }: Props) {
  const t = useTr();
  return (
    <div
      className="flex items-center gap-2"
      title={t(
        'A model box counts as having found a label when its centre is closer than this to the label’s, measured over the ground (the sizes and headings of the boxes play no part). 2 m is where the benchmark measures its errors. The counts follow this choice; AP and mAP are the mean over all four.',
        '모델 박스와 라벨의 중심이 이 거리보다 가까우면 찾은 것으로 봅니다. 땅 위에서 잰 거리이고, 박스의 크기와 방향은 보지 않습니다. 2 m는 벤치마크가 오차를 재는 거리입니다. 값을 바꾸면 찾음, 놓침, 헛짚음의 개수가 바뀝니다. AP와 mAP는 네 거리의 평균이라 그대로입니다.',
      )}
    >
      <span className={SECTION_TITLE_CLASS}>
        Match<span className="hidden xl:inline"> within</span>
      </span>
      <div role="group" aria-label="Match within (metres)" className="flex items-center rounded-md bg-zinc-800 p-0.5">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === value}
            onClick={() => onChange(option)}
            className={[
              'px-2 py-0.5 text-xs rounded tabular-nums transition-colors',
              option === value
                ? 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/40'
                : 'text-zinc-400 hover:text-zinc-200',
            ].join(' ')}
          >
            {option}
          </button>
        ))}
      </div>
      <span className="text-[11px] text-zinc-500">m</span>
      {/* Only where it fits next to the ten class chips. */}
      <span className={`hidden min-[1700px]:inline text-[11px] whitespace-nowrap ${value === resting ? 'text-zinc-500' : 'text-amber-300'}`}>
        {value === resting
          ? t('centre distance', '중심 거리')
          : t(`centre distance · errors are measured at ${resting} m`, `중심 거리 · 오차는 ${resting} m에서 잽니다`)}
      </span>
    </div>
  );
}
