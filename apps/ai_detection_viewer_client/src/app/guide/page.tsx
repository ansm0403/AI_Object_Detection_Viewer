import type { Metadata } from 'next';
import Link from 'next/link';
import { SHOTS_MADE } from './_parts/ui';
import { Toc, type TocGroup } from './_parts/Toc';
import { SECTIONS } from './_sections';

export const metadata: Metadata = {
  title: '사용법 — AI Detection Viewer',
  description: 'AI Detection Viewer(nuScenes 3D 라벨 검수, 카메라 탐지 평가, 장면 탐색)의 사용법.',
};

/**
 * (F13) The usage guide, opened in a new tab by the app's guide link ("가이드" / "Guide"). One page:
 * the table of contents on the left, the sections on the right. Korean only
 * (docs/plan-feature/F13_usage_guide.md, decision 2), so the page says so with
 * `lang="ko"` on its own root — the root layout's <html lang="en"> belongs to
 * the app. The pictures are taken by scripts/guide/capture.js.
 */
export default function GuidePage() {
  const groups: TocGroup[] = [];
  for (const s of SECTIONS) {
    let g = groups[groups.length - 1];
    if (!g || g.name !== s.group) {
      g = { name: s.group, items: [] };
      groups.push(g);
    }
    g.items.push({ id: s.id, no: s.no, title: s.title });
  }

  return (
    <div lang="ko" className="min-h-screen break-keep text-[15px] leading-[1.7] text-zinc-300">
      <div className="sticky top-0 z-20 flex h-11 items-center gap-3.5 border-b border-zinc-800 bg-zinc-900 px-[18px]">
        <h1 className="whitespace-nowrap text-[15px] font-semibold text-zinc-100">AI Detection Viewer 사용법</h1>
        <span className="hidden truncate text-xs text-zinc-500 min-[860px]:inline">
          {SHOTS_MADE}의 화면 기준 · 그림은 창 1536×700에서 찍었습니다
        </span>
        {/* The same tab: a reader who came from the app still has it in the
            other tab; a second app tab would write the same records. */}
        <Link
          href="/"
          // Not fetched ahead: the app's code (three.js) is large.
          prefetch={false}
          className="ml-auto whitespace-nowrap rounded-md px-2.5 py-0.5 text-xs text-sky-200 ring-1 ring-inset ring-sky-400/45 hover:bg-sky-500/10"
        >
          앱 열기
        </Link>
      </div>
      <div className="min-[860px]:grid min-[860px]:grid-cols-[250px_minmax(0,1fr)]">
        <Toc groups={groups} />
        <main className="max-w-[1180px] px-3.5 pb-28 pt-4 min-[860px]:px-8 min-[860px]:pt-[22px]">
          {SECTIONS.map(({ id, title, made, Body }) => (
            <section key={id} id={id} className="mb-14 scroll-mt-14">
              <h2 className="mb-1 text-[21px] font-semibold text-zinc-100">{title}</h2>
              <div className="mb-3 text-xs text-zinc-500">{made} 화면 기준</div>
              <Body />
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}
