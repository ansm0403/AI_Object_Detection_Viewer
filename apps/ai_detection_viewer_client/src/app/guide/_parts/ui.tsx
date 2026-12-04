import Image from 'next/image';
import type { ReactNode } from 'react';
import shots from './shots.json';

/**
 * (F13) The building blocks of the guide's sections. Server components: the
 * guide ships no JavaScript for its text and pictures.
 */

// pos: where the badge sits — top left (default), top right ('tr'), or outside on the left ('l', for small buttons).
type Mark = { n: number; x: number; y: number; w: number; h: number; pos?: 'tr' | 'l' };
const BADGE_AT = { tl: '-left-2.5 -top-2.5', tr: '-right-2.5 -top-2.5', l: '-left-7 top-1/2 -translate-y-1/2' };
type ShotEntry = { file: string; w: number; h: number; marks: Mark[] };
const SHOTS = shots as { base: string; made: string; shots: Record<string, ShotEntry> };

/** The date the pictures were taken (written by scripts/guide/capture.js). */
export const SHOTS_MADE = SHOTS.made;

/** A number badge, the same one that sits on the picture. */
export function N({ children }: { children: ReactNode }) {
  return (
    <span className="mr-1 inline-flex h-[19px] min-w-[19px] items-center justify-center rounded-full bg-amber-400 px-1 align-[1px] text-xs font-bold leading-none text-zinc-900">
      {children}
    </span>
  );
}

/** A name as it appears on screen (button, heading, term): quoted in English. */
export function C({ children }: { children: ReactNode }) {
  return <code className="rounded bg-zinc-800 px-1.5 py-px font-mono text-[12.5px] text-zinc-200">{children}</code>;
}

export function K({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-b-2 border-zinc-600 bg-zinc-800 px-1.5 font-mono text-[12px] text-zinc-100">
      {children}
    </kbd>
  );
}

export function B({ children }: { children: ReactNode }) {
  return <b className="font-semibold text-zinc-100">{children}</b>;
}

/** One or two sentences under the title: what this section is for. */
export function Lead({ children }: { children: ReactNode }) {
  return <p className="mb-3.5 max-w-[760px]">{children}</p>;
}

export function Card({ title, tone, children }: { title?: string; tone?: 'warn'; children: ReactNode }) {
  return (
    <div
      className={`my-3 max-w-[860px] rounded-lg border bg-zinc-900 px-4 pb-3 pt-2.5 ${
        tone === 'warn' ? 'border-amber-400/35' : 'border-zinc-800'
      }`}
    >
      {title && <h3 className="mb-1 text-[12.5px] font-semibold tracking-wide text-amber-400">{title}</h3>}
      {children}
    </div>
  );
}

/** "What you see": one line per number on the picture. `items` = [number, content]. */
export function Look({ items }: { items: [number, ReactNode][] }) {
  return (
    <Card title="보이는 것">
      <ul className="space-y-1">
        {items.map(([n, body]) => (
          <li key={n} data-mark={n}>
            <N>{n}</N> {body}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function Bullets({ title, tone, items }: { title: string; tone?: 'warn'; items: ReactNode[] }) {
  return (
    <Card title={title} tone={tone}>
      <ul className="list-disc space-y-1 pl-5">
        {items.map((body, i) => (
          <li key={i}>{body}</li>
        ))}
      </ul>
    </Card>
  );
}

export function Steps({ items }: { items: ReactNode[] }) {
  return (
    <Card title="해 보기">
      <ol className="list-decimal space-y-1 pl-5">
        {items.map((body, i) => (
          <li key={i}>{body}</li>
        ))}
      </ol>
    </Card>
  );
}

/**
 * A picture of the app with its number badges laid over it (not baked in: the
 * capture script reads where each element is, so a new capture moves both).
 * Shown at its real size when it fits the column; a full-screen picture shrinks.
 */
export function Shot({ id, alt, caption }: { id: string; alt: string; caption?: ReactNode }) {
  const shot = SHOTS.shots[id];
  if (!shot) {
    // Not thrown: a missing picture must not take the whole guide down. The
    // guide's check script fails on it.
    console.warn(`[guide] no picture "${id}" in shots.json`);
    return (
      <p data-missing-shot={id} className="my-3 text-sm text-rose-400">
        (그림이 없습니다: {id})
      </p>
    );
  }
  return (
    <figure className="my-2.5">
      <div data-shot={id} className="relative inline-block max-w-full">
        <Image
          src={`${SHOTS.base}/${shot.file}`}
          width={shot.w}
          height={shot.h}
          alt={alt}
          unoptimized
          className="block h-auto max-w-full rounded border border-zinc-800"
        />
        {shot.marks.map((m) => (
          <div
            key={m.n}
            aria-hidden="true"
            className="pointer-events-none absolute rounded-md border-2 border-amber-400/90 shadow-[0_0_0_1px_rgba(0,0,0,.6)]"
            style={{
              left: `${(m.x / shot.w) * 100}%`,
              top: `${(m.y / shot.h) * 100}%`,
              width: `${(m.w / shot.w) * 100}%`,
              height: `${(m.h / shot.h) * 100}%`,
            }}
          >
            <span
              className={`absolute ${BADGE_AT[m.pos ?? 'tl']} inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-amber-400 px-1 text-[13px] font-bold leading-none text-zinc-900 shadow-[0_0_0_2px_rgba(0,0,0,.75)]`}
            >
              {m.n}
            </span>
          </div>
        ))}
      </div>
      {caption && <figcaption className="mt-1 text-xs text-zinc-500">{caption}</figcaption>}
    </figure>
  );
}
