'use client';

import { useTr } from '@/components/language';

/**
 * What the workspace is used for (F5, F7).
 *  - `explore`  — find frames by condition, across all scenes (F7).
 *  - `review`   — judge the dataset's 3D labels (F4).
 *  - `evaluate` — score a camera detector's predictions against those labels.
 *  - `stream`   — (F14) a recorded drive, replayed by the replay server at its
 *                 original pace and drawn as it arrives. Not live vehicle data.
 *
 * A VIEW setting, like the camera mode: the same frames and the same selected
 * object, shown for a different job. It is not a second selection
 * (Immutable Rule #2).
 */
export type WorkMode = 'explore' | 'review' | 'evaluate' | 'stream';

// (2026-12-08) The four names are Korean on the Korean screen — the user's decision, and an
// exception to "names stay English" (F12), like the "스트리밍" pane title. The sentences of the app
// and the guide still call the modes by their English names. `data-mode` is the name that does
// not change with the language (for scripts).
const MODES: { id: WorkMode; label: string; labelKo: string; hint: string; hintKo: string }[] = [
  {
    id: 'explore',
    label: 'Explore',
    labelKo: '탐색',
    hint: 'Find frames by condition, across all scenes',
    hintKo: '모든 장면에서 조건에 맞는 프레임을 찾습니다',
  },
  { id: 'review', label: 'Review', labelKo: '검수', hint: 'Review the 3D labels', hintKo: '3D 라벨을 검수합니다' },
  {
    id: 'evaluate',
    label: 'Evaluate',
    labelKo: '평가',
    hint: 'Score the camera detector against the labels',
    hintKo: '카메라 탐지 모델의 결과를 라벨과 비교해 채점합니다',
  },
  {
    id: 'stream',
    label: 'Stream',
    labelKo: '스트리밍',
    hint: 'A recorded drive, sent by the replay server at its original pace and drawn as it arrives',
    hintKo: '녹화한 주행을 서버가 원래 속도로 보내고, 받는 대로 그립니다',
  },
];

type Props = {
  mode: WorkMode;
  onSelect: (mode: WorkMode) => void;
  /**
   * Why evaluate mode cannot be entered right now (shown as the tooltip of the
   * disabled button). Omitted → it can.
   */
  evaluateBlocked?: string;
  /** (F7) The same for explore mode. */
  exploreBlocked?: string;
  /** (F14) The same for stream mode. */
  streamBlocked?: string;
};

/** Segmented control in the top bar, styled like the dataset switcher. */
export function ModeSwitch({ mode, onSelect, evaluateBlocked, exploreBlocked, streamBlocked }: Props) {
  const t = useTr();
  return (
    <div role="group" aria-label="Mode" className="flex items-center rounded-md bg-zinc-800 p-0.5">
      {MODES.map((m) => {
        const active = m.id === mode;
        const blocked = active
          ? undefined
          : m.id === 'evaluate'
            ? evaluateBlocked
            : m.id === 'explore'
              ? exploreBlocked
              : m.id === 'stream'
                ? streamBlocked
                : undefined;
        return (
          <button
            key={m.id}
            type="button"
            data-mode={m.id}
            aria-pressed={active}
            // aria-disabled, not `disabled`: a disabled button swallows hover in
            // some browsers and the tooltip that explains WHY would never show.
            aria-disabled={blocked ? true : undefined}
            title={blocked ?? t(m.hint, m.hintKo)}
            onClick={(e) => {
              if (blocked) return;
              onSelect(m.id);
              // Mouse click: give the keyboard back to the page shortcuts.
              if (e.detail > 0) e.currentTarget.blur();
            }}
            className={[
              'px-2.5 py-1 text-xs rounded transition-colors',
              active
                ? 'bg-sky-500/20 text-sky-200 ring-1 ring-inset ring-sky-400/40'
                : blocked
                  ? 'text-zinc-600 cursor-not-allowed'
                  : 'text-zinc-400 hover:text-zinc-200',
            ].join(' ')}
          >
            {t(m.label, m.labelKo)}
          </button>
        );
      })}
    </div>
  );
}
