'use client';

import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { Detection3D } from '@/lib/types';
import { boxWireSegments, dashSegments } from '@/lib/geometry';
import { getClassColor, SELECTED_COLOR } from '@/lib/ui/class-colors';
import { classLabel } from '@/lib/ui/class-label';
import { BBoxLabel } from './BBoxLabel';

/** One model box as the 3D view needs it. The view does not know where it came from. */
export type ModelBoxView = {
  id: string;
  class: string;
  /** The model's score, shown in the name tag. */
  score: number;
  /** The box in the render frame — the same terms as a label's `bbox3D`. */
  bbox3D: Detection3D['bbox3D'];
  /** Wire colour; omitted → `MODEL_BOX_COLOR`. */
  color?: string;
};

type Props = {
  boxes: readonly ModelBoxView[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
};

/**
 * The colour of a model box nothing else is known about: sky — the colour of
 * no label class (labels are drawn in their class colour, solid).
 */
export const MODEL_BOX_COLOR = '#7dd3fc';

/** Names the check scripts find the objects by. */
const MODEL_BOXES_NAME = 'model-boxes';
const MODEL_BOXES_HIGHLIGHT_NAME = 'model-boxes-highlight';

const HOVER_TINT_AMOUNT = 0.6; // as `BBox3D`: the wire colour, 60 % toward white
const LABEL_Y_PAD = 0.15;
const IDENTITY: [number, number, number, number] = [0, 0, 0, 1];

// One unit cube and one material for every click target of every frame. Made
// on first use (not at import: this module is also loaded on the server).
let pickGeometry: THREE.BoxGeometry | null = null;
let pickMaterial: THREE.MeshBasicMaterial | null = null;
const pickParts = () => {
  pickGeometry ??= new THREE.BoxGeometry(1, 1, 1);
  // DoubleSide: a click from INSIDE a box (the camera orbited in) still hits it
  // — the raycaster reads `material.side` (as in `BBox3D`).
  pickMaterial ??= new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  return { geometry: pickGeometry, material: pickMaterial };
};

/** Dashed wires of some boxes as one geometry, coloured per vertex. */
function wireGeometry(items: readonly { box: ModelBoxView; color: THREE.ColorRepresentation }[]) {
  const positions: number[] = [];
  const colors: number[] = [];
  const colour = new THREE.Color();
  for (const { box, color } of items) {
    const dashes = dashSegments(boxWireSegments(box.bbox3D));
    colour.set(color);
    for (let i = 0; i < dashes.length; i += 3) {
      positions.push(dashes[i], dashes[i + 1], dashes[i + 2]);
      colors.push(colour.r, colour.g, colour.b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
  return geometry;
}

/**
 * (F10) Every model box of the frame, as ONE dashed wire object.
 *
 * A label is its own object (`BBox3D`): fine for 40 – 70 labels, but a result
 * file has up to 145 boxes for a frame and one object each took the frame from
 * 74 draw calls to 215 (measured 2026-11-30, design doc §2.6). So:
 *  - all wires are one `LineSegments` — the dashes are in the geometry
 *    (`lib/geometry/box-wire`), the colour is per vertex: +1 draw call;
 *  - the selected / hovered box is drawn again on top in a second small
 *    object, only while there is one: +1;
 *  - the click targets are one instanced mesh that is never DRAWN
 *    (`visible = false`; the raycaster does not look at `visible` — the same
 *    trick as the labels' click boxes, Edge_F#6.5): +0.
 * With no result in use this component is not mounted and the scene holds
 * exactly what it held before F10.
 *
 * Dashed = "the model's answer", solid = "the label" (Immutable Rule #6: a
 * model box is not a measurement, and must not look like one).
 */
export function ModelBoxes({ boxes, selectedId = null, onSelect }: Props) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const wires = useMemo(
    () => wireGeometry(boxes.map((box) => ({ box, color: box.color ?? MODEL_BOX_COLOR }))),
    [boxes],
  );
  // Geometries made by hand are not disposed by R3F (see PointCloud).
  useEffect(() => () => wires.dispose(), [wires]);

  // The click targets: instance i is box i, a unit cube stretched and turned
  // into the box's place.
  const pick = useMemo(() => {
    const { geometry, material } = pickParts();
    const mesh = new THREE.InstancedMesh(geometry, material, boxes.length);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    boxes.forEach((box, index) => {
      const [x, y, z, w] = box.bbox3D.rotation ?? IDENTITY;
      position.set(...box.bbox3D.center);
      rotation.set(x, y, z, w);
      scale.set(...box.bbox3D.size);
      mesh.setMatrixAt(index, matrix.compose(position, rotation, scale));
    });
    mesh.instanceMatrix.needsUpdate = true;
    // The raycaster first tests the sphere around ALL instances.
    mesh.computeBoundingSphere();
    mesh.visible = false;
    return mesh;
  }, [boxes]);
  useEffect(() => () => void pick.dispose(), [pick]);

  // A hovered box can leave under the pointer (frame switch, score slider):
  // it is then simply not found, and no stale highlight is drawn.
  const hovered = hoveredId === null ? undefined : boxes.find((box) => box.id === hoveredId);
  const selected = selectedId === null ? undefined : boxes.find((box) => box.id === selectedId);

  const highlight = useMemo(() => {
    const items: { box: ModelBoxView; color: THREE.ColorRepresentation }[] = [];
    // Selection wins over hover, as for a label.
    if (hovered && hovered !== selected) {
      items.push({
        box: hovered,
        color: new THREE.Color(hovered.color ?? MODEL_BOX_COLOR).lerp(
          new THREE.Color('#ffffff'),
          HOVER_TINT_AMOUNT,
        ),
      });
    }
    if (selected) items.push({ box: selected, color: SELECTED_COLOR });
    return items.length > 0 ? wireGeometry(items) : null;
  }, [hovered, selected]);
  useEffect(() => () => highlight?.dispose(), [highlight]);

  // Cursor feedback, with the same unmount-safe reset as `BBox3D`.
  const hovering = hovered !== undefined;
  useEffect(() => {
    if (!hovering) return;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovering]);

  if (boxes.length === 0) return null;

  const idAt = (instanceId: number | undefined) =>
    instanceId === undefined ? undefined : boxes[instanceId]?.id;
  const tagged = [selected, hovered !== selected ? hovered : undefined].filter(
    (box): box is ModelBoxView => box !== undefined,
  );

  return (
    <>
      <lineSegments name={MODEL_BOXES_NAME} geometry={wires}>
        <lineBasicMaterial vertexColors toneMapped={false} />
      </lineSegments>
      {highlight && (
        // Drawn after the wires, over the same dashes (equal depth passes the
        // default depth test), so the box changes colour without a second
        // dash pattern showing through.
        <lineSegments name={MODEL_BOXES_HIGHLIGHT_NAME} geometry={highlight} renderOrder={5}>
          <lineBasicMaterial vertexColors toneMapped={false} />
        </lineSegments>
      )}
      <primitive
        object={pick}
        onClick={(event: { stopPropagation: () => void; instanceId?: number }) => {
          event.stopPropagation();
          const id = idAt(event.instanceId);
          if (id !== undefined) onSelect?.(id);
        }}
        onPointerOver={(event: { stopPropagation: () => void; instanceId?: number }) => {
          event.stopPropagation();
          setHoveredId(idAt(event.instanceId) ?? null);
        }}
        onPointerOut={(event: { instanceId?: number }) => {
          const id = idAt(event.instanceId);
          setHoveredId((current) => (current === id ? null : current));
        }}
      />
      {tagged.map((box) => (
        // The name tag says whose box this is: "model · car 47%". A label's tag
        // has no "model" and — on measured frames — no percent.
        <BBoxLabel
          key={box.id}
          position={[
            box.bbox3D.center[0],
            box.bbox3D.center[1] + box.bbox3D.size[2] / 2 + LABEL_Y_PAD,
            box.bbox3D.center[2],
          ]}
          label={`model · ${classLabel(box.class)}`}
          confidence={box.score}
          color={getClassColor(box.class)}
        />
      ))}
    </>
  );
}
