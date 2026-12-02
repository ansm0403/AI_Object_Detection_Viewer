'use client';

import { createContext, useContext, type ReactNode } from 'react';

/**
 * Shared panel look for the workspace (F3-D). One rule for every pane:
 * background, border, corner radius, title row. Kept as plain class strings and
 * two tiny components so each pane keeps its own markup and behaviour.
 *
 * Border, not `ring-inset`: an inset ring is painted UNDER the content, so a
 * camera photo or the 3D canvas filling the pane hid it. A real border sits
 * outside the content box and stays visible.
 */
export const PANEL_CLASS =
  'bg-zinc-900 rounded-lg border border-zinc-800 overflow-hidden';

/** Title style for a section inside a panel (e.g. "Selected", "Classes"). */
export const SECTION_TITLE_CLASS =
  'text-[11px] font-semibold text-zinc-400 uppercase tracking-wider';

/**
 * (usage findings #16 / #29) Something the WORKSPACE puts at the right end of a
 * panel's title row — today the "Hide photo" switch of the details panel. The
 * shell provides it around the details zone only, so whichever panel is shown
 * there (review, evaluation, search, box edit, 3D results) gets the same
 * control in the same place without knowing about it. The page gives the
 * shell no switch in the sample check, so that panel's row is as it was. Outside that
 * zone the value is `null` and the title row is exactly what it was.
 */
export const PanelHeaderActionContext = createContext<ReactNode>(null);

/** Panel / section title with an optional count, e.g. "OBJECTS 40". */
export function PanelTitle({
  title,
  count,
  className = '',
}: {
  title: string;
  count?: number;
  className?: string;
}) {
  return (
    <h2 className={`${SECTION_TITLE_CLASS} ${className}`.trim()}>
      {title}
      {count !== undefined && (
        <span className="ml-1.5 text-zinc-500 font-normal tracking-normal tabular-nums">
          {count}
        </span>
      )}
    </h2>
  );
}

/** The 32px title row at the top of a data panel (list, details). */
export function PanelHeader({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  /** Optional right-hand content (e.g. "13 in camera"). */
  children?: ReactNode;
}) {
  const action = useContext(PanelHeaderActionContext);
  // With an action the row holds three things: the title keeps its width and
  // pushes the rest to the right (`mr-auto`), the panel's own right-hand text
  // gives way first (those texts carry `truncate`), the action never shrinks.
  // Without one the markup and classes are the ones every panel had before.
  return (
    <div
      className={`flex items-center gap-2 h-8 px-3 border-b border-zinc-800 shrink-0 ${
        action ? '' : 'justify-between'
      }`}
    >
      <PanelTitle
        title={title}
        count={count}
        className={action ? 'mr-auto shrink-0 whitespace-nowrap' : ''}
      />
      {children}
      {action}
    </div>
  );
}

/**
 * Name tag in the top-left corner of a viewer (3D, camera). Viewers get a tag
 * instead of a title row so the image / scene keeps the full pane height.
 * `pointer-events-none`: clicks and drags pass through to the viewer.
 */
export function ViewerLabel({ children }: { children: ReactNode }) {
  return (
    <span className="absolute top-2 left-2 z-10 pointer-events-none select-none rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-300 bg-zinc-950/70 ring-1 ring-zinc-700">
      {children}
    </span>
  );
}
