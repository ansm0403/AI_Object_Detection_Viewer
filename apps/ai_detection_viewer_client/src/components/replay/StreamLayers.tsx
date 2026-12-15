'use client';

/**
 * (F14) 스트리밍 모드가 3D 장면에 더하는 것: 화면에 보일 sweep의 점들과 그 순간의
 * 박스들. 둘 다 기존 캔버스 "안"에 키프레임 화면의 객체들과 나란히 있다(이 모드에서는
 * 키프레임 쪽에 그릴 것을 주지 않는다) — 캔버스를 다시 만들지 않는다.
 *
 * 여기서는 아무것도 React 상태를 거치지 않는다. 디스플레이 프레임마다 한 번(`useFrame`)
 * 스트림에 새 sweep이 있는지 묻고, 있으면 그 sweep의 버퍼를 geometry에 바꿔 끼운 뒤
 * 앞의 버퍼는 돌려준다. (sweep마다 setState를 하면 React가 초당 20번 다시 렌더링하게
 * 된다.)
 *
 *  - 점: geometry는 처음에 "한 번만" 만들고, 4만 점이 들어갈 자리를 둔다. sweep의 버퍼가
 *    정확히 그 크기라서 복사 없이 옛 버퍼 자리에 넣고, `setDrawRange`로 실제 점의
 *    수만큼만 그린다.
 *    (sweep마다 새 BufferGeometry를 만들고 버리지 않는다.)
 *  - 박스: 모든 박스를 선분 객체 "하나"로(그리기 호출 1번), 정점 버퍼를 제자리에서
 *    다시 쓴다. 그 순간에 라벨이 있는 박스는 실선, 두 라벨 사이를 채운 값이거나
 *    마지막 라벨을 붙잡아 둔 박스는 점선이다(불변 규칙 #6: 그 순간에 잰 값이 아니다).
 *  - 고르기: 라벨마다 그리지 않는 인스턴스 박스를 하나씩 두어, 클릭하면 그 아래의
 *    박스가 잡힌다. 고르는 id는 물체의 instance 토큰이다(불변 규칙 #1, #2).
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
/** nuScenes-mini의 어느 키프레임보다 많은 수(가장 많은 것이 156개). 넘는 것은 그리지 않는다. */
const BOX_CAPACITY = 320;
/** 화면의 점 크기(장면 단위). 키프레임 화면의 0.2보다 작다: 점이 6배 많다. */
const POINT_SIZE = 0.12;

type Props = {
  source: StreamSource;
  onSelect: (id: string | null) => void;
};

export function StreamLayers({ source, onSelect }: Props) {
  // --- 점: 처음 한 번만 만든다 ---------------------------------------------------------------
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

  // --- 박스: 처음 한 번만 만든다 -------------------------------------------------------------
  const boxes = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(BOX_CAPACITY * FLOATS_PER_BOX), 3);
    const color = new THREE.BufferAttribute(new Float32Array(BOX_CAPACITY * FLOATS_PER_BOX), 3);
    // 모서리를 따라간 거리: 점선 재질이 점선의 간격을 재는 기준.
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
    // 절대 그려지지 않는다. 레이캐스터는 `visible`을 보지 않아 클릭은 그대로 잡힌다(F6.5에서 배운 것).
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
    // 1. 새 sweep이 있나? 있으면 그 버퍼를 옛 버퍼 자리에 바꿔 끼운다.
    const sweep = source.takeSweep(); // RenderQueue에서 가장 새 sweep 하나(없으면 null)
    if (sweep) {
      const position = pointsGeometry.getAttribute('position') as THREE.BufferAttribute;
      const color = pointsGeometry.getAttribute('color') as THREE.BufferAttribute;
      position.array = new Float32Array(sweep.positions); // 복사가 아니다: 받은 버퍼 위에 '창'만 씌운다
      color.array = new Uint8Array(sweep.colors);
      position.needsUpdate = true;
      color.needsUpdate = true;
      pointsGeometry.setDrawRange(0, sweep.count); // 버퍼는 4만 점 크기로 고정, 실제 점 수만큼만 그린다
      // 앞 sweep의 버퍼를 Worker에 돌려주고(버퍼 풀로), 이 순간의 박스를 계산한다.
      source.shown(sweep);
    }

    // 2. 박스: 순간이나 선택이 바뀌었을 때만 다시 쓴다.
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
      // 모서리 하나는 정점 둘: 한쪽 끝은 거리 0, 다른 끝은 모서리의 길이.
      for (let e = 0; e < 12; e += 1) {
        const a = offset + e * 6;
        distances[i * VERTICES_PER_BOX + e * 2] = 0;
        distances[i * VERTICES_PER_BOX + e * 2 + 1] = Math.hypot(positions[a + 3] - positions[a], positions[a + 4] - positions[a + 1], positions[a + 5] - positions[a + 2]);
      }
      // 클릭이 맞히는, 그리지 않는 박스.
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
    // 인스턴스가 움직였다: 레이캐스터가 먼저 검사하는 경계를 다시 계산해야 한다.
    pick.boundingSphere = null;
    pick.boundingBox = null;
    // 바로 이 순간의 라벨일 때만 실선.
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
      {/* frustumCulled 끔: 버퍼를 바꿔 끼우므로 geometry의 처음 경계는 곧 낡은 값이 된다. */}
      <points geometry={pointsGeometry} frustumCulled={false}>
        <pointsMaterial size={POINT_SIZE} vertexColors sizeAttenuation />
      </points>
      <lineSegments ref={lines} geometry={boxes.geometry} material={boxes.dashed} frustumCulled={false} />
      <primitive object={pick} onClick={handleClick} />
    </>
  );
}
