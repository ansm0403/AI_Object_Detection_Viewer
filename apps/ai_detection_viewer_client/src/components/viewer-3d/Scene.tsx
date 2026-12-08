'use client';

import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { Grid, OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import type { Detection3D, Frame } from '@/lib/types';
import { frameHasConfidence } from '@/lib/selectors';
import type { Path } from '@/lib/tracks';
import { PointCloud } from './PointCloud';
import { BBox3D } from './BBox3D';
import { TrackPath } from './TrackPath';
import { EgoMarker } from './EgoMarker';
import { ModelBoxes, type ModelBoxView } from './ModelBoxes';

type Props = {
  frame: Frame;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  visibleIds?: Set<string>;
  // (F2-A) OrbitControls look target. Defaults to the COCO scene center; the
  // nuScenes path passes a target fit to the measured box cloud.
  target?: [number, number, number];
  // (F2-A) Whether to render the depth fog. The fog range is tuned for COCO's
  // compact z∈[1,8] scene; on nuScenes (boxes tens of metres out) it would
  // fully occlude every box, so the nuScenes path disables it. Default = on.
  fog?: boolean;
  // (F2-D-2) The NEXT keyframe (nuScenes autoplay) + whether playback is running.
  // Each box looks up its OWN next-keyframe pose by stable instance id and tweens
  // toward it while playing (paused → exact measured keyframe, Rule #6).
  nextFrame?: Frame | null;
  playing?: boolean;
  // (F5) Wire colour per box id, replacing the class colour (see Viewer3D).
  boxColors?: ReadonlyMap<string, string>;
  // (F7) Camera position for the current framing, and the key of that framing.
  // The Canvas sets the initial position itself; this only acts when the key
  // CHANGES (a different scene), see `CameraPlacement`.
  cameraPosition?: readonly [number, number, number];
  placementKey?: string;
  // (usage finding #4) A counter the "Reset view" button bumps: when it changes
  // the camera goes back to `cameraPosition` and looks at `target` again,
  // although the framing (`placementKey`) is the same.
  viewResetKey?: number;
  // (F9) The selected object's path through the scene, already in this frame's
  // coordinates (`lib/tracks`). Absent / null → nothing is added to the scene.
  path?: Path | null;
  // (F10) A model's 3D boxes for this frame, drawn dashed over the labels as one
  // object. Absent or empty → nothing is added to the scene.
  modelBoxes?: readonly ModelBoxView[];
  // (F10) The model box to draw as selected. A found label and the model box
  // that found it are ONE result: selecting either highlights both, so the two
  // ids are passed apart. Omitted → `selectedId`.
  selectedModelBoxId?: string | null;
  // (usage finding #5) Draw the marker of our own car at the origin. Only for
  // frames whose boxes are measured relative to the car (nuScenes): in an
  // estimated (COCO) scene the origin is not a car. One draw call.
  egoMarker?: boolean;
  // (F14) Extra scene content from the caller (the Stream mode's layers).
  children?: ReactNode;
};

// Roughly the midpoint of MIN_Z..MAX_Z in bbox-estimator.ts. Both the camera
// and OrbitControls target use it so the user starts looking at the scene
// rather than past it.
const SCENE_CENTER_Z = 4.5;

// Floor plane y. Empirically below estimator's y range so objects sit above
// the grid. Tune in 1-unit steps if objects clip through or float.
const GRID_Y = -3;

export function Scene({
  frame,
  selectedId,
  onSelect,
  visibleIds,
  target = [0, 0, SCENE_CENTER_Z],
  fog = true,
  nextFrame,
  playing = false,
  boxColors,
  cameraPosition,
  placementKey,
  viewResetKey = 0,
  path,
  modelBoxes,
  selectedModelBoxId,
  egoMarker = false,
  children,
}: Props) {
  const visibleDetections3D = visibleIds
    ? frame.detections3D.filter((d) => visibleIds.has(d.id))
    : frame.detections3D;

  // (F2-D-2) Map each instance id → its pose in the NEXT keyframe, so a box can
  // tween from its current pose toward where the SAME object is next. Built once
  // per frame; a box whose id is absent (the object appears/disappears) gets no
  // next pose and simply holds at its current measured pose (no tween, no NaN).
  const nextPoseById = useMemo(() => {
    const m = new Map<string, Detection3D['bbox3D']>();
    if (nextFrame) {
      for (const d of nextFrame.detections3D) m.set(d.id, d.bbox3D);
    }
    return m;
  }, [nextFrame]);

  // 빈 공간 클릭 시 선택 해제를 보장하는 코드. drei <Grid infiniteGrid>는
  // 실제로는 거대한 plane mesh라 raycast가 항상 grid에 맞아 <Canvas
  // onPointerMissed>가 발화 안 함 → mesh의 raycast를 no-op으로 덮어써
  // raycaster에 "보이지 않게" 만듦으로써 Step 5의 deselect 계약을 복구.
  const gridRef = useRef<THREE.Mesh>(null);
  useEffect(() => {
    if (gridRef.current) gridRef.current.raycast = () => undefined;
  }, []);

  return (
    <>
      {fog && <fog attach="fog" args={['#0a0a0a', 10, 28]} />}

      <ambientLight intensity={0.6} />
      <hemisphereLight args={['#a3a3a3', '#27272a', 0.35]} />
      <directionalLight position={[5, 8, 10]} intensity={0.5} />

      <Grid
        ref={gridRef}
        position={[0, GRID_Y, SCENE_CENTER_Z]}
        args={[40, 40]}
        cellSize={0.5}
        cellThickness={0.6}
        cellColor="#3f3f46"
        sectionSize={2}
        sectionThickness={1}
        sectionColor="#52525b"
        fadeDistance={25}
        fadeStrength={1.2}
        infiniteGrid
      />

      <PointCloud points={frame.pointCloud} visibleIds={visibleIds} />

      {/* key=d.id. On nuScenes d.id is the `instance` token (track id), stable
          for the SAME object across frames — and the Canvas is not remounted per
          frame (F2-C) — so React REUSES each BBox3D component as the object moves
          frame to frame, just updating its position/rotation props (a snap, the
          F2-C MVP choice). ── Extension seam (box tween, decision 4-B, deferred):
          because the component persists, it can later interpolate between its
          previous and current pose over AUTOPLAY_INTERVAL_MS (position lerp +
          quaternion slerp, pure fns in lib/geometry) for smooth motion. The
          LiDAR cloud stays per-keyframe, so only the box would be tweened. */}
      {visibleDetections3D.map((d) => {
        const next = nextPoseById.get(d.id);
        return (
          <BBox3D
            key={d.id}
            detection={d}
            isSelected={d.id === selectedId}
            onClick={() => onSelect?.(d.id)}
            // Measured frames have no model score → label omits the percent
            // (Rule #6). Same provenance flag as the Header badge.
            showConfidence={frameHasConfidence(frame)}
            // (F5) Same component, same key — only its colour prop changes, so
            // switching to outcome colours rebuilds nothing.
            color={boxColors?.get(d.id)}
            // (F2-D-2) tween inputs. `frameId` resets each box's interpolation
            // clock on a keyframe switch; `playing` gates the tween (off → exact
            // measured pose). `next*` is the same object's next-keyframe pose, or
            // undefined when it has no match next frame (→ hold current pose).
            frameId={frame.id}
            playing={playing}
            nextCenter={next?.center}
            nextRotation={next?.rotation}
          />
        );
      })}

      {/* (usage finding #5) Where our own car is, and which way it faces. */}
      {egoMarker && <EgoMarker />}

      {children}

      {path && <TrackPath path={path} />}

      {modelBoxes && modelBoxes.length > 0 && (
        <ModelBoxes
          boxes={modelBoxes}
          selectedId={selectedModelBoxId === undefined ? selectedId : selectedModelBoxId}
          onSelect={(id) => onSelect?.(id)}
        />
      )}

      {cameraPosition && (
        <CameraPlacement
          position={cameraPosition}
          placementKey={placementKey}
          target={target}
          resetKey={viewResetKey}
        />
      )}
      <OrbitControls
        target={target}
        enableDamping
        makeDefault
        rotateSpeed={0.5}
        zoomSpeed={0.6}
        panSpeed={0.6}
      />
    </>
  );
}

/**
 * (F7) Move the existing camera to a new framing when the scene changes.
 *
 * `<Canvas camera={{ position }}>` only applies the position when the Canvas is
 * created, and the Canvas is deliberately kept across frames and scenes (its
 * WebGL context, buffers and shaders are expensive to rebuild, and rebuilding
 * makes the view flash). So a new scene's framing is applied here, by hand:
 * the camera is moved, and OrbitControls — which received the new `target`
 * through its prop in the same render — is asked to re-aim.
 *
 * Nothing happens on mount (the Canvas already placed the camera) and nothing
 * happens while the key stays the same, so frame switches, playback and the
 * user's own orbiting are left alone. Renders nothing; adds no 3D object.
 */
function CameraPlacement({
  position,
  placementKey,
  target,
  resetKey,
}: {
  position: readonly [number, number, number];
  placementKey: string | undefined;
  /** Where the view looks (the framing's target, or the followed box). */
  target: readonly [number, number, number];
  /** Bumped by "Reset view": put the camera back although the framing is the same. */
  resetKey: number;
}) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as {
    update?: () => void;
    target?: { set: (x: number, y: number, z: number) => void };
    enableDamping?: boolean;
  } | null;
  const invalidate = useThree((state) => state.invalidate);
  const applied = useRef(placementKey);
  const appliedReset = useRef(resetKey);
  const [x, y, z] = position;
  const [tx, ty, tz] = target;
  useEffect(() => {
    const newFraming = applied.current !== placementKey;
    const reset = appliedReset.current !== resetKey;
    if (!newFraming && !reset) return;
    applied.current = placementKey;
    appliedReset.current = resetKey;
    // First let go of what is left of the last drag. With damping the controls
    // apply a drag over many frames: right after a fast drag most of its
    // rotation is still pending, and it would be applied to the position set
    // below — "Reset view" pressed while the view was still gliding ended where
    // the drag had been heading, as if nothing had been pressed (Edge case of
    // the second usage-fix round, measured). One update with damping off
    // applies the remainder at once and clears it.
    if (controls && controls.enableDamping) {
      controls.enableDamping = false;
      controls.update?.();
      controls.enableDamping = true;
    }
    camera.position.set(x, y, z);
    // (usage finding #4) "Reset view" must also undo a PAN. Orbiting and
    // zooming move the camera, which the line above puts back; panning moves
    // the point the controls look at, and that point only follows the `target`
    // prop when the prop changes — it has not, so it is set by hand.
    if (reset) controls?.target?.set(tx, ty, tz);
    controls?.update?.();
    invalidate();
  }, [placementKey, resetKey, x, y, z, tx, ty, tz, camera, controls, invalidate]);
  return null;
}

export { SCENE_CENTER_Z };
