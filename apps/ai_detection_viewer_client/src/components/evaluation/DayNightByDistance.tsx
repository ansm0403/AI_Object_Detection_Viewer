'use client';

import { useTr } from '@/components/language';
import {
  distanceGap,
  ratio,
  type BandCount,
  type DistanceComparison,
  type GroupScore,
} from '@/lib/evaluation';
import { SECTION_TITLE_CLASS } from '@/components/workspace';

const number = (n: number) => n.toLocaleString('en-US');
const pct0 = (band: BandCount) => {
  const value = ratio(band.found, band.total);
  return value === null ? '—' : `${Math.round(value * 100)}%`;
};
const pct1 = (value: number | null) => (value === null ? '—' : `${(value * 100).toFixed(1)}%`);
const points = (value: number) => `${(value * 100).toFixed(1)}`;

type Props = {
  /** Day (A) against night (B), band by band — `compareByDistance(day, night)`. */
  comparison: DistanceComparison;
  day: GroupScore;
  night: GroupScore;
};

/**
 * (F7.5) Day against night AT THE SAME DISTANCE.
 *
 * The plain day / night recalls could differ simply because the night scenes'
 * objects are farther away. This table compares inside each 10 m band, with
 * the label counts next to every pair, and states how much of the difference
 * the distance mix accounts for.
 *
 * What it must not suggest (design doc F7 §9): that the rest is "because it is
 * night". In nuScenes-mini night is ONE drive, so the table carries that fact
 * and says the cause is not established — a table of two colours would
 * otherwise look like more evidence than one drive is.
 *
 * Pure presentation: the rows and the re-weighted recall come from
 * `compareByDistance`, the split of the gap from `distanceGap`.
 */
export function DayNightByDistance({ comparison, day, night }: Props) {
  // The three percentages are printed with one decimal; the points between
  // them are computed from those printed values, so a reader who subtracts what
  // is on screen gets the number that is on screen.
  const printed = (value: number | null) => (value === null ? null : Math.round(value * 1000) / 1000);
  const gap = distanceGap(printed(day.recall), printed(night.recall), printed(comparison.bAtMixOfA));
  const oneNightDrive = night.scenes > 0 && night.drives === 1;
  const t = useTr();
  return (
    <section aria-label="Day and night at the same distance" className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 mb-1.5">
        <h3 className={SECTION_TITLE_CLASS}>Day vs night at the same distance</h3>
        {oneNightDrive && (
          <span className="text-[10px] text-amber-300 whitespace-nowrap">{t('night = 1 drive', '밤 = 주행 1번')}</span>
        )}
      </div>
      {comparison.rows.length === 0 || night.scenes === 0 || day.scenes === 0 ? (
        <p className="text-xs text-zinc-500">
          {t(
            <>
              Needs scored labels in both day and night scenes — nothing to compare yet.
            </>,
            <>
              낮과 밤 장면에 모두 채점 대상 라벨이 있어야 비교할 수 있습니다.
            </>,
          )}
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
          <table className="w-full min-w-[19rem] table-fixed border-collapse text-xs tabular-nums">
            <colgroup>
              <col className="w-[4.25rem]" />
              <col />
              <col className="w-10" />
              <col className="w-10" />
              <col className="w-[6.25rem]" />
            </colgroup>
            <thead>
              <tr className="text-[10px] text-zinc-500">
                <th scope="col" className="pb-1 text-left font-normal">from the car</th>
                <th scope="col" className="pb-1" aria-hidden="true" />
                <th scope="col" className="pb-1 text-right font-normal text-sky-300">day</th>
                <th scope="col" className="pb-1 text-right font-normal text-amber-300">night</th>
                <th scope="col" className="pb-1 text-right font-normal">labels day / night</th>
              </tr>
            </thead>
            <tbody>
              {comparison.rows.map((row) => {
                const dayValue = ratio(row.a.found, row.a.total) ?? 0;
                const nightValue = ratio(row.b.found, row.b.total) ?? 0;
                const label = row.to === null ? `${row.from} m +` : `${row.from}–${row.to} m`;
                return (
                  <tr
                    key={row.from}
                    className={`border-t border-zinc-800/70 ${row.comparable ? '' : 'opacity-50'}`}
                    title={
                      row.comparable
                        ? t(
                            `${label}: day ${row.a.found} of ${row.a.total} labels found, night ${row.b.found} of ${row.b.total}`,
                            `${label} 거리에서 찾은 라벨: 낮 ${row.a.total}개 중 ${row.a.found}개, 밤 ${row.b.total}개 중 ${row.b.found}개`,
                          )
                        : t(
                            `${label}: fewer than ${comparison.minLabels} labels in one of the groups — too few to compare`,
                            `${label}: 낮이나 밤의 라벨이 ${comparison.minLabels}개보다 적어 비교하기 어렵습니다`,
                          )
                    }
                  >
                    <th scope="row" className="py-[5px] text-left font-normal text-zinc-200 whitespace-nowrap">
                      {label}
                    </th>
                    <td className="px-2">
                      <span className="flex flex-col gap-0.5" aria-hidden="true">
                        <span className="block h-1 rounded bg-sky-400" style={{ width: `${dayValue * 100}%` }} />
                        <span className="block h-1 rounded bg-amber-400" style={{ width: `${nightValue * 100}%` }} />
                      </span>
                    </td>
                    <td className="text-right text-zinc-100">{pct0(row.a)}</td>
                    <td className="text-right text-amber-300">{pct0(row.b)}</td>
                    <td className="text-right text-[11px] text-zinc-500">
                      {number(row.a.total)} / {number(row.b.total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
          <p className="mt-2 text-[10px] leading-snug text-zinc-500">
            {gap && comparison.bAtMixOfA !== null && (
              <>
                {t(
                  <>
                    Re-weighted to the day scenes&apos; distance mix, night recall is{' '}
                    <span className="text-zinc-300">{pct1(comparison.bAtMixOfA)}</span> instead of{' '}
                    {pct1(night.recall)} (day: {pct1(day.recall)}): the distance mix accounts for{' '}
                    <span className="text-zinc-300">{points(gap.fromDistance)}</span> of the {points(gap.gap)} points
                    between them.{' '}
                  </>,
                  <>
                    Recall은 낮 {pct1(day.recall)}, 밤 {pct1(night.recall)}로 {points(gap.gap)}%p 차이입니다. 거리 조건을 낮과
                    똑같이 맞추면 밤은 <span className="text-zinc-300">{pct1(comparison.bAtMixOfA)}</span>입니다. 즉, 거리로
                    설명되는 차이는 <span className="text-zinc-300">{points(gap.fromDistance)}</span>%p입니다.{' '}
                  </>,
                )}
              </>
            )}
            {t(
              <>
                Faded rows have fewer than {comparison.minLabels} labels in one group.{' '}
              </>,
              <>
                흐린 줄은 낮이나 밤의 라벨이 {comparison.minLabels}개보다 적은 거리입니다.{' '}
              </>,
            )}
            <span className="text-zinc-400">
              {t(
                <>
                  What the rest is due to is not established by this
                  {oneNightDrive && `: all ${night.scenes} night scenes are one drive`}.
                </>,
                <>
                  나머지 차이의 원인은 이 표로 알 수 없습니다.
                  {oneNightDrive && ` 밤 장면 ${night.scenes}개는 모두 주행 한 번에서 나왔습니다.`}
                </>,
              )}
            </span>
          </p>
        </>
      )}
    </section>
  );
}
