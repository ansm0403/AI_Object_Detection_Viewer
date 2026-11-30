'use client';

import type { ReactNode } from 'react';
import {
  RESULT_KEPT,
  SYNTHETIC_RESULT,
  describeInputs,
  describeLeftOut,
  describeScoreRange,
  formatFileSize,
  formatReadTime,
} from '@/lib/nuscenes/results';
import { classLabel } from '@/lib/ui/class-label';
import { PANEL_CLASS, PanelHeader, SECTION_TITLE_CLASS } from '@/components/workspace';
import type { LoadedResults } from './useDetectionResults';
import type { FrameModelBox } from './useFrameModelBoxes';

type Props = {
  loaded: LoadedResults;
  /** 1-based position of the frame on screen. */
  frameIndex: number;
  /** Model boxes of this frame that pass the filters / that the file has (`null` = frame not in the file). */
  shownInFrame: number;
  inFileForFrame: number | null;
  minScore: number;
  /** The selected model box, when the selection is one. */
  selected: FrameModelBox | null;
  /** The selected LABEL (a solid box), when the selection is one of those instead. */
  selectedLabel: { class: string; distance: number } | null;
  currentScene?: string | null;
  onOpenScene?: (scene: string) => void;
};

const number = (n: number) => n.toLocaleString('en-US');

/**
 * (F10) The details panel while uploaded 3D results are on screen: what is
 * selected, and WHAT THE FILE IS — how much of it was used, skipped and left
 * out. The numbers are counts of the file's contents. None of them says how
 * good the boxes are: they are drawn next to the labels, not compared with
 * them here.
 */
export function DetectionResultsPanel({
  loaded,
  frameIndex,
  shownInFrame,
  inFileForFrame,
  minScore,
  selected,
  selectedLabel,
  currentScene,
  onOpenScene,
}: Props) {
  const { summary } = loaded;
  const inputs = describeInputs(summary.inputs);
  const leftOut = describeLeftOut(summary);

  let headline: ReactNode;
  let detail: string;
  if (selected) {
    const { box } = selected;
    const [w, l, h] = box.size;
    const speed = box.velocity ? Math.hypot(box.velocity[0], box.velocity[1]) : null;
    headline = (
      <>
        <span className="font-semibold text-sky-300">Model box</span>
        <span className="text-zinc-200">
          {box.class} · score {box.score.toFixed(2)} · {selected.distance.toFixed(1)} m
        </span>
      </>
    );
    detail = [
      `${l.toFixed(2)} × ${w.toFixed(2)} × ${h.toFixed(2)} m (length × width × height)`,
      speed === null ? 'no velocity in the file' : `velocity ${speed.toFixed(1)} m/s`,
      box.attribute ?? 'no attribute',
    ].join(' · ');
  } else if (selectedLabel) {
    headline = (
      <>
        <span className="font-semibold text-zinc-300">Label</span>
        <span className="text-zinc-200">
          {classLabel(selectedLabel.class)} · {selectedLabel.distance.toFixed(1)} m
        </span>
      </>
    );
    detail = 'A label of the dataset (a solid box). The model’s boxes are the dashed ones.';
  } else {
    headline = <span className="text-zinc-500">No box selected</span>;
    detail = 'Select a row, or a dashed box in the 3D view, to see what the file says about it.';
  }

  return (
    <aside className={`flex flex-col h-full ${PANEL_CLASS}`}>
      <PanelHeader title="3D results">
        <span className="text-[11px] text-zinc-500 tabular-nums truncate">
          Frame {frameIndex} ·{' '}
          {inFileForFrame === null ? 'not in the file' : `${shownInFrame} of ${inFileForFrame} boxes`}
        </span>
      </PanelHeader>

      <div className="shrink-0 px-3 py-1.5 border-b border-zinc-800 bg-zinc-950/40">
        <div
          data-part="selected-model-box"
          className="flex items-center gap-1.5 h-4 text-xs leading-4 tabular-nums whitespace-nowrap overflow-hidden"
        >
          {headline}
        </div>
        <p className="mt-0.5 h-8 overflow-hidden text-[11px] leading-4 text-zinc-400 tabular-nums" title={detail}>
          {detail}
        </p>
      </div>

      <p
        aria-label="Conditions"
        className="shrink-0 px-3 py-1.5 border-b border-zinc-800 text-[11px] leading-4 text-zinc-400 tabular-nums"
      >
        <span className="break-all font-mono text-zinc-300">{loaded.fileName}</span>
        {summary.synthetic && (
          <span
            title={SYNTHETIC_RESULT.title}
            className="ml-1.5 rounded-[3px] px-1 text-[9px] font-semibold uppercase leading-[14px] tracking-wider text-amber-300 ring-1 ring-inset ring-amber-400/40"
          >
            {SYNTHETIC_RESULT.tag}
          </span>
        )}{' '}
        · <span className="text-zinc-200">3D boxes</span> ·{' '}
        <span className="whitespace-nowrap">score ≥ {minScore.toFixed(2)}</span>
      </p>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <section className="px-3 py-2">
          {/* Step A of F10 draws the boxes; scoring them against the labels is
              the next step. Until then the panel says so in plain words. */}
          <p data-part="not-scored" className="text-[11px] leading-4 text-zinc-400">
            Dashed boxes are drawn where the file puts them, next to the labels (solid). They are{' '}
            <span className="text-zinc-200">not compared with the labels</span> here: this screen shows no score.
            {summary.synthetic && (
              <span className="text-amber-300"> This file is synthetic — made from the labels, not a model’s output.</span>
            )}
          </p>
        </section>

        <section className="px-3 py-2 border-t border-zinc-800">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <h3 className={SECTION_TITLE_CLASS}>File</h3>
            <span className="text-[11px] text-zinc-600 tabular-nums whitespace-nowrap">
              {formatFileSize(loaded.fileSize)} · read in {formatReadTime(loaded.readMs)}
            </span>
          </div>
          <dl className="grid grid-cols-[auto_auto_1fr] gap-x-3 gap-y-0.5 text-[11px] leading-4 tabular-nums">
            <Row term="Frames in the file" value={number(summary.framesInFile)} />
            <Row term="Used" value={number(summary.framesUsed)} note="frames of this app" tone="strong" />
            <Row
              term="Skipped"
              value={number(summary.framesSkipped)}
              note="frames of scenes this app does not hold"
            />
            <Row
              term="Not covered"
              value={number(summary.framesNotCovered)}
              note="frames of this app the file has no entry for"
            />
            {summary.framesUnreadable > 0 && (
              <Row
                term="Unreadable"
                value={number(summary.framesUnreadable)}
                note="frames of this app whose entry is not a list of boxes"
                tone="warn"
              />
            )}
            <Row
              term="Boxes read"
              value={number(summary.boxesRead)}
              note={`score ${describeScoreRange(summary)} · ${summary.classes.length} class${summary.classes.length === 1 ? '' : 'es'}`}
              tone="strong"
            />
            {leftOut && <Row term="Left out" value={number(summary.boxesLeftOut)} note={leftOut} tone="warn" />}
          </dl>
          <p className="mt-1.5 text-[11px] leading-4 text-zinc-500">
            {inputs ? `The file says: ${inputs}. ` : 'The file does not say what the model used. '}
            It names no model. {RESULT_KEPT.charAt(0).toUpperCase() + RESULT_KEPT.slice(1)}; nothing was sent to a
            server.
          </p>
        </section>

        <section className="px-3 py-2 border-t border-zinc-800">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <h3 className={SECTION_TITLE_CLASS}>Scenes in this file</h3>
            <span className="text-[11px] text-zinc-600 tabular-nums">frames · boxes</span>
          </div>
          <ul className="space-y-0.5" aria-label="Scenes in this file">
            {summary.scenes.map((scene) => {
              const covered = scene.framesUsed > 0;
              const current = scene.scene === currentScene;
              return (
                <li key={scene.scene}>
                  <button
                    type="button"
                    disabled={!onOpenScene || current}
                    onClick={() => onOpenScene?.(scene.scene)}
                    title={
                      covered
                        ? `Open ${scene.scene}: the file covers ${scene.framesUsed} of its ${scene.frames} frames`
                        : `Open ${scene.scene}: the file has no entry for any of its frames`
                    }
                    className={`w-full flex items-center gap-2 rounded px-1 text-left text-[11px] leading-5 tabular-nums enabled:hover:bg-zinc-800/60 ${current ? 'bg-zinc-800/40' : ''}`}
                  >
                    <span className={`w-[5.2rem] shrink-0 ${covered ? 'text-zinc-200' : 'text-zinc-600'}`}>
                      {scene.scene}
                    </span>
                    {covered ? (
                      <>
                        <span className="w-12 shrink-0 text-right text-zinc-300">
                          {scene.framesUsed}/{scene.frames}
                        </span>
                        <span className="flex-1 text-right text-zinc-500">{number(scene.boxes)}</span>
                      </>
                    ) : (
                      <span className="flex-1 text-right text-zinc-600">not in the file</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </aside>
  );
}

function Row({
  term,
  value,
  note,
  tone,
}: {
  term: string;
  value: string;
  note?: string;
  tone?: 'strong' | 'warn';
}) {
  return (
    <>
      <dt className="text-zinc-400 whitespace-nowrap">{term}</dt>
      <dd
        className={`text-right whitespace-nowrap ${tone === 'warn' ? 'text-amber-300' : tone === 'strong' ? 'font-semibold text-zinc-100' : 'text-zinc-200'}`}
      >
        {value}
      </dd>
      <dd className={tone === 'warn' ? 'text-amber-300/80' : 'text-zinc-500'}>{note ?? ''}</dd>
    </>
  );
}
