'use client';

/**
 * (F14) What the Stream mode adds to the 3D scene: the points of the sweep on
 * screen and the boxes of that moment. Both live INSIDE the existing canvas, next
 * to the keyframe view's objects (which are given nothing to draw in this mode) —
 * the canvas is not re-created.
 *
 * Nothing here goes through React state. Once per display frame (`useFrame`) the
 * layer asks the stream for a new sweep; if there is one it swaps that sweep's
 * buffers into the geometry and gives the previous ones back.
 *
 *  - Points: ONE geometry created once, with room for 40,000 points. A sweep's
 *    buffers have exactly that size, so they are put in place of the old ones
 *    without copying, and `setDrawRange` says how many points are real.
 *  - Boxes: ONE line-segments object for all boxes (one draw call), its vertex
 *    buffer rewritten in place. Labels of that very moment are drawn solid;
 *    boxes filled in between two labels, or held after the last one, are drawn
 *    DASHED (Immutable Rule #6: they are not measurements of that moment).
 *  - Picking: one undrawn instanced box per label, so a click finds the box under
 *    it. The id it selects is the object's instance token (Rules #1, #2).
 */
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mapCategory } from '@/lib/nuscenes/parser';
import { FLOATS_PER_BOX, VERTICES_PER_BOX, writeBoxEdges } from '@/lib/replay/box-lines';
import { boxInSweepFrame } from '@/lib/replay/box-track';
import { DEFAULT_RECEIVER_OPTIONS } from '@/lib/replay/receiver';
import { getClassColor, SELECTED_COLOR } from '@/lib/ui/class-colors';
import type { StreamSource } from './stream-source';

const POINT_CAPACITY = DEFAULT_RECEIVER_OPTIONS.pointCapacity;
/** More boxes than any nuScenes-mini keyframe has (the largest has 156). Extra ones are not drawn. */
const BOX_CAPACITY = 320;
/** Size of a point on screen, in scene units. Smaller than the keyframe view's 0.2: there are 6x the points. */
const POINT_SIZE = 0.12;

type Props = {
  source: StreamSource;
  onSelect: (id: string | null) => void;
};

export function StreamLayers({ source, onSelect }: Props) {
  // --- points --------------------------------------------------------------------------------
  const pointsGeometry = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(POINT_CAPACITY * 3), 3);
    const color = new THREE.BufferAttribute(new Uint8Array(POINT_CAPACITY * 3), 3, true);
    position.setUsage(THREE.DynamicDrawUsage);
    color.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.setAttribute('color', color);
    geometry.setDrawRange(0, 0);
    return geometry;
  }, []);

  // --- boxes ---------------------------------------------------------------------------------
  const boxes = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(BOX_CAPACITY * FLOATS_PER_BOX), 3);
    const color = new THREE.BufferAttribute(new Float32Array(BOX_CAPACITY * FLOATS_PER_BOX), 3);
    // Distance along each edge: what a dashed line material measures its dashes by.
    const lineDistance = new THREE.BufferAttribute(new Float32Array(BOX_CAPACITY * VERTICES_PER_BOX), 1);
    for (const attribute of [position, color, lineDistance]) attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.setAttribute('color', color);
    geometry.setAttribute('lineDistance', lineDistance);
    geometry.setDrawRange(0, 0);
    const solid = new THREE.LineBasicMaterial({ vertexColors: true });
    const dashed = new THREE.LineDashedMaterial({ vertexColors: true, dashSize: 0.45, gapSize: 0.3 });
    return { geometry, position, color, lineDistance, solid, dashed };
  }, []);

  const pick = useMemo(() => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), BOX_CAPACITY);
    // Never drawn. The raycaster ignores `visible`, so clicks still find it (see R3F Performance Rules).
    mesh.visible = false;
    mesh.count = 0;
    return mesh;
  }, []);

  useEffect(
    () => () => {
      pointsGeometry.dispose();
      boxes.geometry.dispose();
      boxes.solid.dispose();
      boxes.dashed.dispose();
      pick.geometry.dispose();
      (pick.material as THREE.Material).dispose();
      pick.dispose();
    },
    [pointsGeometry, boxes, pick],
  );

  const lines = useRef<THREE.LineSegments>(null);
  const ids = useRef<string[]>([]);
  const drawnRevision = useRef(-1);
  const scratch = useMemo(
    () => ({ matrix: new THREE.Matrix4(), position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3(), color: new THREE.Color() }),
    [],
  );

  useFrame(() => {
    // 1. A new sweep? Put its buffers in place of the old ones.
    const sweep = source.takeSweep();
    if (sweep) {
      const position = pointsGeometry.getAttribute('position') as THREE.BufferAttribute;
      const color = pointsGeometry.getAttribute('color') as THREE.BufferAttribute;
      position.array = new Float32Array(sweep.positions);
      color.array = new Uint8Array(sweep.colors);
      position.needsUpdate = true;
      color.needsUpdate = true;
      pointsGeometry.setDrawRange(0, sweep.count);
      // Gives the previous sweep's buffers back and works out the boxes of this moment.
      source.shown(sweep);
    }

    // 2. The boxes, when the moment or the selection changed.
    if (drawnRevision.current === source.revision || !source.current) return;
    drawnRevision.current = source.revision;
    const egoPose = source.current.egoPose;
    const list = source.boxes.boxes;
    const count = Math.min(list.length, BOX_CAPACITY);
    const positions = boxes.position.array as Float32Array;
    const colors = boxes.color.array as Float32Array;
    const distances = boxes.lineDistance.array as Float32Array;
    ids.current.length = count;
    for (let i = 0; i < count; i += 1) {
      const box = list[i];
      const bbox = boxInSweepFrame(box, egoPose);
      const offset = i * FLOATS_PER_BOX;
      writeBoxEdges(bbox.center, bbox.size, bbox.rotation, positions, offset);
      scratch.color.set(box.id === source.selectedId ? SELECTED_COLOR : getClassColor(mapCategory(box.category)));
      for (let v = 0; v < VERTICES_PER_BOX; v += 1) {
        const o = offset + v * 3;
        colors[o] = scratch.color.r;
        colors[o + 1] = scratch.color.g;
        colors[o + 2] = scratch.color.b;
      }
      // Each edge is two vertices: distance 0 at one end, the edge's length at the other.
      for (let e = 0; e < 12; e += 1) {
        const a = offset + e * 6;
        distances[i * VERTICES_PER_BOX + e * 2] = 0;
        distances[i * VERTICES_PER_BOX + e * 2 + 1] = Math.hypot(positions[a + 3] - positions[a], positions[a + 4] - positions[a + 1], positions[a + 5] - positions[a + 2]);
      }
      // The undrawn box that a click hits.
      scratch.position.set(bbox.center[0], bbox.center[1], bbox.center[2]);
      const r = bbox.rotation ?? [0, 0, 0, 1];
      scratch.quaternion.set(r[0], r[1], r[2], r[3]);
      scratch.scale.set(bbox.size[0], bbox.size[1], bbox.size[2]);
      pick.setMatrixAt(i, scratch.matrix.compose(scratch.position, scratch.quaternion, scratch.scale));
      ids.current[i] = box.id;
    }
    boxes.position.needsUpdate = true;
    boxes.color.needsUpdate = true;
    boxes.lineDistance.needsUpdate = true;
    boxes.geometry.setDrawRange(0, count * VERTICES_PER_BOX);
    pick.count = count;
    pick.instanceMatrix.needsUpdate = true;
    // The instances moved: the bounds the raycaster tests first must be worked out again.
    pick.boundingSphere = null;
    pick.boundingBox = null;
    // Solid only for labels of this very moment.
    if (lines.current) lines.current.material = source.boxes.source === 'measured' ? boxes.solid : boxes.dashed;
  });

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.instanceId === undefined) return;
    const id = ids.current[event.instanceId];
    if (!id) return;
    event.stopPropagation();
    onSelect(id);
  };

  return (
    <>
      {/* frustumCulled off: the buffers are swapped, the geometry's first bounds would be stale. */}
      <points geometry={pointsGeometry} frustumCulled={false}>
        <pointsMaterial size={POINT_SIZE} vertexColors sizeAttenuation />
      </points>
      <lineSegments ref={lines} geometry={boxes.geometry} material={boxes.dashed} frustumCulled={false} />
      <primitive object={pick} onClick={handleClick} />
    </>
  );
}
