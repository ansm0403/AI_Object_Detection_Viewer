'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import type { Frame } from '@/lib/types';
import {
  EGO_MARKER_LEGEND,
  EGO_MARKER_LEGEND_KO,
  egoMarkerOutline,
  frameBoxesForCamera,
  selectFollowTarget,
} from '@/lib/geometry';
import type { Path } from '@/lib/tracks';
import { Scene } from './Scene';
import type { ModelBoxView } from './ModelBoxes';
import { EGO_MARKER_COLOR } from './EgoMarker';
import { HintBox } from './HintBox';
import { ViewerLabel } from '@/components/workspace';
import { useTr } from '@/components/language';

// The marker's outline, for its sample in the legend (x right, z backwards:
// seen from above, the tip points up).
const EGO_SAMPLE = egoMarkerOutline();

type Viewer3DProps = {
  frame: Frame;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  visibleIds?: Set<string>;
  // (F2-D-1) Camera mode (nuScenes only). 'fixed' = the frozen overview framing
  // (F2-C default); 'follow' = aim the OrbitControls target at the selected
  // object each frame so it stays centered as it moves. Falls back to fixed when
  // there is no selection / the object isn't in this frame.
  cameraMode?: 'fixed' | 'follow';
  // (F8) The frame the follow target is read from; defaults to `frame`. The
  // box editor passes the frame WITHOUT the box that is being dragged, so the
  // view holds still during a drag (the box is seen moving) and re-aims when
  // the change is stored.
  aimFrame?: Frame;
  // (F2-D-2) The NEXT keyframe + whether autoplay is running, threaded to Scene
  // so each box can tween from its current pose toward its next-keyframe pose
  // WHILE PLAYING (paused/scrubbing shows the exact measured keyframe — Rule #6).
  nextFrame?: Frame | null;
  playing?: boolean;
  // (F3) Name tag in the top-left corner (e.g. "3D · estimated from 2D").
  label?: string;
  // (F5) Wire colour per box id, used INSTEAD of the class colour. The viewer
  // does not know what the colours mean (evaluate mode passes found / missed /
  // not evaluated). A box without an entry keeps its class colour. Changing or
  // dropping the map only recolours the existing boxes: no remount, the camera
  // stays where it is.
  boxColors?: ReadonlyMap<string, string>;
  // (F5) A legend for those colours, shown under the name tag.
  legend?: ReactNode;
  // A caveat about what is drawn, on its own line under the legend (evaluate
  // mode: "original labels · your 1 box edit is not applied here").
  note?: ReactNode;
  // (usage finding #4) Offer "Reset view": back to the first view of the scene
  // (camera position, where it looks, zoom). Off while a box is being edited —
  // the view then follows that box by design.
  canResetView?: boolean;
  // What the key hints say Escape does here ("deselect"); omitted → no line.
  escHint?: string;
  // (F9) The selected object's path, drawn in the scene (two draw calls while
  // it is there, none otherwise), and what the view says about it: the legend
  // of the path, or why there is none. Under the legend and the note.
  path?: Path | null;
  pathLegend?: ReactNode;
  // (F10) A model's 3D boxes for this frame (an uploaded result). Drawn dashed,
  // all in one object (+1 draw call; +1 more while one is selected or hovered),
  // and selectable through the same `onSelect`. Absent → the scene is exactly
  // what it is without them.
  modelBoxes?: readonly ModelBoxView[];
  // (F10) The model box drawn as selected, when it is not `selectedId` itself
  // (the box that found the selected label).
  selectedModelBoxId?: string | null;
  // (F7) What the camera framing belongs to — the scene's name. While it stays
  // the same the framing is frozen (frame switches and playback do not move the
  // camera). When it changes, the camera is fitted again to the frame shown at
  // that moment: same Canvas, same WebGL context, only the camera moves. Left
  // undefined (COCO, one-scene data) the framing is fixed for the component's life.
  framingKey?: string;
  // (F14) More things to draw INSIDE the same canvas, after the frame's own
  // points and boxes (the Stream mode's layers). The canvas is not re-created.
  sceneExtra?: ReactNode;
  // (F14) Something laid over the whole view (the "no replay server" message).
  cover?: ReactNode;
  // (F14 follow-up) The button left of "Reset view" that shows the moment on
  // screen in the other kind of view: `to: 'stream'` in the keyframe view,
  // `to: 'review'` in Stream — the same place both ways. It is here because
  // what it changes is what this view shows. The view only draws the button;
  // what going over means is the page's (`onGo`). Absent → no button.
  momentBridge?: { to: 'stream' | 'review'; onGo: () => void };
};

// The button's picture on the way to Stream: two waves (something that keeps
// coming). On the way back it is an arrow pointing back.
const STREAM_WAVES = (
  <svg width="13" height="12" viewBox="0 0 13 12" aria-hidden="true" className="shrink-0">
    <path
      d="M1 4c2-2.4 3.5 2.4 5.5 0s3.5-2.4 5.5 0M1 8.4c2-2.4 3.5 2.4 5.5 0s3.5-2.4 5.5 0"
      stroke="currentColor"
      fill="none"
      strokeWidth={1.3}
      strokeLinecap="round"
    />
  </svg>
);

export function Viewer3D({
  frame,
  selectedId,
  onSelect,
  visibleIds,
  cameraMode = 'fixed',
  aimFrame,
  nextFrame,
  playing = false,
  label,
  boxColors,
  legend,
  note,
  canResetView = true,
  escHint,
  path,
  pathLegend,
  modelBoxes,
  selectedModelBoxId,
  framingKey,
  sceneExtra,
  cover,
  momentBridge,
}: Viewer3DProps) {
  const t = useTr();
  // Bumped by the "Reset view" button; the scene puts the camera back when it
  // changes. No remount, no new WebGL context — only the camera moves.
  const [viewResetKey, setViewResetKey] = useState(0);
  // nuScenes boxes sit at real measured positions (tens of metres ahead, Three
  // forward = −z) so the COCO camera (at −z looking +z) faces away from them.
  // Fit the camera to the actual box cloud and look forward instead. COCO keeps
  // its tuned camera + scene fog (Edge_#4 Case 2).
  const isMeasured = frame.source === 'nuscenes-measured';

  // (F2-C) Freeze the framing to the MOUNT frame. On nuScenes this component is
  // NOT remounted per frame (stable `key` in page.tsx, Edge_F#2 Case 6), so the
  // Canvas camera + OrbitControls persist across frame switches and autoplay.
  // The camera position is one-time `<Canvas>` init anyway, but the `target` is
  // re-applied to OrbitControls whenever it changes — so if we recomputed
  // `frameBoxesForCamera` from the moving box cloud each frame, the camera would
  // re-aim every 0.5 s and defeat the stable-camera goal. Capturing the first
  // frame's framing keeps target stable; the scene's box cloud is consistent
  // across the short sequence, so frame 0's fit is representative.
  //
  // ── Camera follow (F2-D-1, built below as `followTarget`): `target` is the
  // single point the camera aims at. In 'follow' mode the selected object's
  // current center replaces this frozen framing as `target`; this framing stays
  // the default AND the fallback (nothing selected / object not in this frame).
  // Only the aim point changes — no remount, no key change.
  //
  // (F7) "The mount frame" generalised to "the frame shown when `framingKey`
  // last changed": a new scene sits somewhere else, so the framing is taken
  // again from its first frame — once, and then frozen as before. The value is
  // remembered in state and replaced while rendering when the key differs
  // (React's pattern for "derive from props, but keep the previous value").
  const [anchor, setAnchor] = useState({ key: framingKey, frame });
  if (anchor.key !== framingKey) setAnchor({ key: framingKey, frame });
  const mountFrame = anchor.key === framingKey ? anchor.frame : frame;
  const framing = useMemo(
    () =>
      isMeasured
        ? frameBoxesForCamera(mountFrame.detections3D.map((d) => d.bbox3D.center))
        : null,
    [isMeasured, mountFrame],
  );
  const cameraPosition = framing ? framing.position : ([0, 0, -10] as const);
  // nuScenes boxes can be ~90 units from the fitted camera — well past COCO's
  // far=100 only by a little, but the camera also backs off, so widen it.
  const cameraFar = isMeasured ? 600 : 100;

  // (F2-D-1) Camera-follow target. In 'follow' mode aim OrbitControls at the
  // selected object's CURRENT center (recomputed each frame from the live
  // `frame`, so it tracks the moving box — decision Q2 = snap). The camera
  // POSITION stays the one-time init, so the view stays 3rd-person/orbitable;
  // only the pivot tracks. `selectFollowTarget` returns null when nothing is
  // selected or the object is absent in this frame → fall back to the frozen
  // fixed framing (never aim at empty space). COCO (no framing) keeps undefined.
  const followTarget =
    isMeasured && cameraMode === 'follow'
      ? selectFollowTarget((aimFrame ?? frame).detections3D, selectedId)
      : null;
  const target = followTarget ?? (framing ? framing.target : undefined);

  return (
    // Sized by the parent cell (F3: WorkspaceShell); this only fills it. A size
    // change resizes the existing Canvas (R3F ResizeObserver) — no remount.
    // Same rounded corner + border as every other pane (F3-D); the dark scene
    // background stays (bg-neutral-950 behind the #0a0a0a canvas clear color).
    <div className="relative overflow-hidden w-full h-full bg-neutral-950 rounded-lg border border-zinc-800">
      {/* 3D 씬을 렌더링하는 R3F Canvas. COCO estimator는 "큰 bbox = 작은 z =
          가까움"으로 깊이를 인코딩 → 카메라를 -z 위치에 두고 +z 방향을 응시.
          nuScenes는 실측 위치라 박스 클라우드에 맞춰 카메라를 -z(전방)로 향함. */}
      {/* `flat` disables R3F's default ACES filmic tone mapping. ACES desaturates
          bright colors toward white, which washed out the point cloud's depth
          colors (and the bbox wires) — verified by rendering, see Edge_F#1 Case 3.
          For a data-viz scene we want true colors, not a filmic look. */}
      <Canvas
        flat
        camera={{ position: cameraPosition, fov: 50, near: 0.1, far: cameraFar }}
        dpr={[1, 2]}
        onPointerMissed={() => onSelect?.(null)}
      >
        <color attach="background" args={['#0a0a0a']} />
        <Scene
          frame={frame}
          selectedId={selectedId}
          onSelect={onSelect}
          visibleIds={visibleIds}
          target={target}
          // (F7) Where the camera stands, and for which framing. The Canvas
          // places the camera once, at creation; after that the scene moves it
          // only when `placementKey` changes.
          cameraPosition={cameraPosition}
          placementKey={framingKey}
          viewResetKey={viewResetKey}
          fog={isMeasured ? false : undefined}
          nextFrame={nextFrame}
          playing={playing}
          boxColors={boxColors}
          path={path}
          modelBoxes={modelBoxes}
          selectedModelBoxId={selectedModelBoxId}
          // (usage finding #5) Measured frames are relative to our own car.
          egoMarker={isMeasured}
        >
          {sceneExtra}
        </Scene>
      </Canvas>
      {cover}
      {label && <ViewerLabel>{label}</ViewerLabel>}
      {(legend || note || pathLegend) && (
        // Under the name tag. pointer-events-none: drags and clicks go to the scene.
        <div className="absolute top-8 left-2 right-2 z-10 pointer-events-none select-none flex flex-col items-start gap-1">
          {legend && (
            <span className="inline-flex items-center gap-2.5 rounded px-1.5 py-0.5 text-[10px] text-zinc-300 bg-zinc-950/70 ring-1 ring-zinc-700">
              {legend}
            </span>
          )}
          {note && (
            <span
              data-part="view-note"
              className="rounded px-1.5 py-0.5 text-[10px] text-amber-300 bg-zinc-950/80 ring-1 ring-amber-500/40"
            >
              {note}
            </span>
          )}
          {pathLegend}
        </div>
      )}
      {/* Top-right corner: the buttons that act on this view, in one row. The
          row itself lets clicks through (the 6px between the buttons belongs
          to the scene); "Reset view" stays where it always was, at the right. */}
      <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5 pointer-events-none">
      {momentBridge && (
        <button
          type="button"
          data-part="moment-bridge"
          data-to={momentBridge.to}
          title={
            momentBridge.to === 'stream'
              ? t(
                  'Opens Stream at this frame’s moment, paused, with the same box selected. Press Play there to see the seconds around it, 20 sweeps a second.',
                  '이 프레임의 순간에서 스트리밍을 멈춘 채로 엽니다. 고른 박스는 그대로입니다. 거기서 Play를 누르면 앞뒤 몇 초를 초당 20번으로 볼 수 있습니다.',
                )
              : t(
                  'Opens Review at the labelled frame nearest to the moment on screen. The selected box stays selected.',
                  '화면에 보이는 순간과 가장 가까운 라벨의 프레임을 검수에서 엽니다. 고른 박스는 그대로입니다.',
                )
          }
          aria-label={momentBridge.to === 'stream' ? t('View in Stream', '스트리밍으로 보기') : t('View in Review', '검수에서 보기')}
          onClick={(event) => {
            momentBridge.onGo();
            // Like "Reset view": a mouse click must not leave the focus here
            // (the same button is the way back, so Space would bounce between
            // the two views).
            if (event.detail > 0) event.currentTarget.blur();
          }}
          // The colours of a mode button that is on (sky), so it reads as "to
          // another mode"; the size of "Reset view" next to it.
          className="pointer-events-auto inline-flex items-center gap-1.5 h-6 px-1.5 xl:px-2 rounded-md text-[11px] whitespace-nowrap text-sky-200 bg-zinc-900/85 ring-1 ring-inset ring-sky-400/50 transition-colors hover:text-sky-100 hover:ring-sky-400"
        >
          {momentBridge.to === 'stream' ? STREAM_WAVES : <span aria-hidden="true">◂</span>}
          {/* Below 1280px only the picture, like "Reset view" (the view is as
              narrow as 392px there). */}
          <span className="hidden xl:inline">
            {momentBridge.to === 'stream' ? t('View in Stream', '스트리밍으로 보기') : t('View in Review', '검수에서 보기')}
          </span>
        </button>
      )}
      {canResetView && (
        <button
          type="button"
          data-part="reset-view"
          title={t(
            'Back to the first view of this scene: where the camera stands, where it looks and the zoom. The frame, the selection and the filters stay as they are.',
            '이 장면을 처음 열었을 때의 시점으로 돌아갑니다. 프레임, 고른 박스, 필터는 그대로입니다.',
          )}
          onClick={(event) => {
            setViewResetKey((n) => n + 1);
            // A mouse click must not leave the focus here: Space / Enter would
            // reset the view again while the reviewer is judging a box.
            if (event.detail > 0) event.currentTarget.blur();
          }}
          aria-label="Reset view"
          className="pointer-events-auto inline-flex items-center gap-1.5 h-6 px-1.5 xl:px-2 rounded-md text-[11px] text-zinc-300 bg-zinc-900/85 ring-1 ring-inset ring-zinc-700 transition-colors hover:text-zinc-100 hover:ring-zinc-500"
        >
          <span aria-hidden="true">↺</span>
          {/* Below 1280px the view is as narrow as 390px and the practice name
              tag ("LIDAR MEASURED · BOXES MODIFIED (PRACTICE) · 1 EDITED") is
              338px of it: the words ran 40px into the tag (measured), so only
              the arrow is shown there. The name is in the tooltip and for
              assistive tech. */}
          <span className="hidden xl:inline">Reset view</span>
        </button>
      )}
      </div>
      {/* (usage finding #5) What the arrow on the ground is. Bottom-left: the
          one corner nothing else uses (name tag and legends top-left, "Reset
          view" top-right, key hints bottom-right). The sample is the marker's
          own outline, seen from above. */}
      {isMeasured && (
        <span
          data-part="ego-legend"
          className="absolute bottom-2 left-2 z-10 pointer-events-none select-none inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[10px] leading-[15px] text-zinc-300 bg-zinc-950/70 ring-1 ring-zinc-700 whitespace-nowrap"
        >
          <svg width="9" height="11" viewBox="-1.3 -2.8 2.6 4.4" aria-hidden="true" className="shrink-0 overflow-visible">
            <path
              d={`M${EGO_SAMPLE.map(([x, , z]) => `${x} ${z}`).join(' L')} Z`}
              fill="none"
              stroke={EGO_MARKER_COLOR}
              strokeWidth={0.35}
            />
          </svg>
          {t(EGO_MARKER_LEGEND, EGO_MARKER_LEGEND_KO)}
        </span>
      )}
      <HintBox escHint={escHint} />
      <span className="sr-only">
        {t('3D scene; drag to orbit, scroll to zoom.', '3D 화면입니다. 끌면 돌고, 휠을 굴리면 확대됩니다.')}
      </span>
    </div>
  );
}
