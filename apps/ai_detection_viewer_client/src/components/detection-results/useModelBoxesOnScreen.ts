'use client';

import { useTr } from '@/components/language';
import { useEffect, useMemo } from 'react';
import { countModelBoxes, isModelBoxId } from '@/lib/detection3d';
import type { Frame } from '@/lib/types';
import type { LoadedResults } from './useDetectionResults';
import { useFrameModelBoxes, type FrameModelBox, type FrameModelBoxes } from './useFrameModelBoxes';

/** What the timeline shows for one frame while 3D results are on screen (the shape of its badges). */
export type ModelBoxBadge = { text: string; title: string; tone: 'muted'; value?: number };

export type ModelBoxesOnScreen = {
  /** The frame on screen: how many boxes the file has for it, and the ones the filters keep. */
  frame: FrameModelBoxes;
  /** The selected model box — `selectedObjectId` resolved — or `null`. */
  selected: FrameModelBox | null;
  /** Ids of the listed boxes in list order: what J / K walk. */
  queue: string[];
  /** One badge per frame of the scene; `undefined` when no result is on screen. */
  badges: Map<string, ModelBoxBadge> | undefined;
};

/**
 * (F10) Everything the panes derive from the uploaded results for the scene and
 * frame on screen. One hook, so the page only connects it (it is called above
 * the page's early return, like every hook).
 *
 * A 3D model box is selected by ITS id through the app's single
 * `selectedObjectId` (Immutable Rule #2), like a 2D false alarm. It belongs to
 * one frame and is only on screen while it passes the filters, so the
 * selection is dropped here when the frame changes, when the results leave the
 * screen, or when the score slider or a class chip takes the box away — an
 * invisible "selection" must not linger.
 */
export function useModelBoxesOnScreen(input: {
  /** The results Evaluate is showing; `null` → none on screen, nothing is computed. */
  loaded: LoadedResults | null;
  /** The frames of the scene on screen (for the timeline). */
  frames: readonly Frame[] | null;
  /** The frame on screen. */
  frame: Frame | null;
  /** The filter bar: minimum score and class chips (empty = every class). */
  minScore: number;
  classes: ReadonlySet<string>;
  selectedObjectId: string | null;
  deselect: () => void;
}): ModelBoxesOnScreen {
  const { loaded, frames, frame, minScore, classes, selectedObjectId, deselect } = input;
  const results = loaded?.results ?? null;

  const frameBoxes = useFrameModelBoxes({ results, frame, minScore, classes });
  const selected = useMemo(
    () =>
      selectedObjectId !== null && isModelBoxId(selectedObjectId)
        ? (frameBoxes.shown.find((box) => box.id === selectedObjectId) ?? null)
        : null,
    [frameBoxes, selectedObjectId],
  );
  const queue = useMemo(() => frameBoxes.shown.map((box) => box.id), [frameBoxes]);

  useEffect(() => {
    if (selectedObjectId === null || !isModelBoxId(selectedObjectId)) return;
    if (!selected) deselect();
  }, [selectedObjectId, selected, deselect]);

  // The filters are applied here, at the selector level: the results in memory
  // always hold every box of the file.
  const t = useTr();
  const badges = useMemo(() => {
    if (!results || !frames) return undefined;
    const out = new Map<string, ModelBoxBadge>();
    for (const item of frames) {
      const boxes = results.byFrame.get(item.id);
      if (!boxes) {
        out.set(item.id, {
          text: 'not in file',
          tone: 'muted',
          title: t('The result file has no entry for this frame', '결과 파일에 이 프레임이 없습니다'),
        });
        continue;
      }
      const shown = countModelBoxes(boxes, { minScore, classes });
      out.set(item.id, {
        text: `${shown} model box${shown === 1 ? '' : 'es'}`,
        value: shown,
        tone: 'muted',
        title: t(
          `${shown} of the ${boxes.length} model boxes the file has for this frame pass the filters`,
          `필터를 통과한 모델 박스는 ${shown}개입니다(이 프레임 전체 ${boxes.length}개)`,
        ),
      });
    }
    return out;
  }, [results, frames, minScore, classes, t]);

  return { frame: frameBoxes, selected, queue, badges };
}
