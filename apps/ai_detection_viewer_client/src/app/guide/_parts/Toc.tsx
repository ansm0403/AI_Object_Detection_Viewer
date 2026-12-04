'use client';

import { useEffect, useState } from 'react';

export type TocGroup = { name: string; items: { id: string; no: number; title: string }[] };

/**
 * (F13) The guide's table of contents. Plain links that jump to each section;
 * the only script marks the section being read (the one nearest the top).
 * Without JavaScript the links still work.
 */
export function Toc({ groups }: { groups: TocGroup[] }) {
  const [current, setCurrent] = useState(groups[0]?.items[0]?.id ?? '');

  useEffect(() => {
    const ids = groups.flatMap((g) => g.items.map((i) => i.id));
    const sections = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
    if (sections.length === 0) return;
    const pick = () => {
      // The last section whose top has passed the line under the sticky bar.
      const line = 90;
      let id = sections[0].id;
      for (const s of sections) if (s.getBoundingClientRect().top <= line) id = s.id;
      // At the very bottom the last sections may never reach the line.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
        id = sections[sections.length - 1].id;
      }
      setCurrent(id);
    };
    pick();
    window.addEventListener('scroll', pick, { passive: true });
    window.addEventListener('resize', pick);
    return () => {
      window.removeEventListener('scroll', pick);
      window.removeEventListener('resize', pick);
    };
  }, [groups]);

  return (
    <nav
      aria-label="목차"
      className="border-b border-zinc-800 px-3.5 py-2.5 text-[13.5px] min-[860px]:sticky min-[860px]:top-11 min-[860px]:h-[calc(100vh-44px)] min-[860px]:overflow-y-auto min-[860px]:border-b-0 min-[860px]:border-r min-[860px]:pb-8 min-[860px]:pl-[18px] min-[860px]:pr-2.5 min-[860px]:pt-3.5"
    >
      {groups.map((g, gi) => (
        <div key={g.name} className="flex flex-wrap gap-1 min-[860px]:block">
          <div
            className={`w-full text-[11.5px] tracking-wide text-zinc-500 min-[860px]:mb-1 ${
              gi === 0 ? 'min-[860px]:mt-0' : 'mt-2 min-[860px]:mt-3.5'
            }`}
          >
            {g.name}
          </div>
          {g.items.map((item) => {
            const on = item.id === current;
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={on ? 'location' : undefined}
                className={`rounded-md border px-2 py-0.5 leading-snug min-[860px]:my-px min-[860px]:block min-[860px]:border-0 min-[860px]:py-[3px] ${
                  on
                    ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 min-[860px]:bg-transparent'
                }`}
              >
                <span className="inline-block w-5 tabular-nums text-zinc-500">{item.no}</span>
                {item.title}
              </a>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
