'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Detection3D } from '@/lib/types';
import { getClassColor, SELECTED_COLOR } from '@/lib/ui/class-colors';
import { classLabel } from '@/lib/ui/class-label';
import { lerpVec3, slerpQuat } from '@/lib/geometry';
import { AUTOPLAY_INTERVAL_MS } from '@/lib/sequence';
import { BBoxLabel } from './BBoxLabel';

// 크기 맥동(pulse) 상수. 나중에 다른 애니메이션으로 쉽게 바꿀 수 있다.
const PULSE_FREQUENCY = 4;   // rad/s (약 0.64 Hz)
const PULSE_AMPLITUDE = 0.04; // 크기 ±4%

// 호버(F1-B): 크기를 고정값만큼 키우고, 클래스 색을 흰색 쪽으로 밝게 한다.
// 선택된 모습(흰 선 + 맥동)과 눈에 띄게 다르도록 했다. 호버는 흰색이
// 아니라 밝게 한 클래스 색이고, 크기도 선택 맥동의 범위(0.96–1.04)보다
// 크다. 처음 값은 1.02/0.45였는데 렌더링한 화면을 보고 올렸다. 거의 검은
// 배경에 1px 선이라 은은한 값은 잘 보이지 않았다. Edge_F#1 Case 4 참고.
const HOVER_SCALE = 1.06;
const HOVER_TINT_AMOUNT = 0.6; // 클래스 색을 흰색 쪽으로 60% 섞는다

// 박스 윗면에서 F1-C 정보 라벨을 붙이는 자리까지의 세로 간격. 월드
// 단위다. 라벨이 멀리 떠 있지 않고 박스에 붙어 보이도록 작게 잡았다.
const LABEL_Y_PAD = 0.15;

// 회전 없음을 뜻하는 단위 쿼터니언 [x, y, z, w]. COCO의 추정
// 박스(와 측정된 방향이 없는 모든 박스)에 쓴다. 그래서 그
// 박스들은 F2 이전과 똑같이 축에 맞춰 정렬된 모습을 유지한다.
const IDENTITY_QUAT: [number, number, number, number] = [0, 0, 0, 1];

// (F2-D-2) 키프레임 하나의 길이(초). 트윈은 지난 시간을 이 값으로 나눈다.
// 그래서 자동 재생이 다음 키프레임으로 넘어가는 바로 그때 t가 1이 된다(둘 다
// AUTOPLAY_INTERVAL_MS를 쓰므로 움직임의 속도가 실제 재생 간격과 맞는다).
const INTERVAL_SEC = AUTOPLAY_INTERVAL_MS / 1000;

type Props = {
  detection: Detection3D;
  isSelected?: boolean;
  onClick?: () => void;
  // `detection.confidence`가 실제 모델의 점수인지. 측정된(nuScenes)
  // 프레임에서는 false다. 거기의 1.0은 파서가 넣은 자리표시 값이라서 라벨이
  // 퍼센트를 생략한다(Rule #6). Scene의 `frameHasConfidence(frame)`가 정한다.
  showConfidence?: boolean;
  // (F5) 클래스 색 대신 쓸 선 색(평가 모드가 결과 색을 넘긴다).
  // 색 값만 바뀌고 박스를 다시 만들지는 않는다. 선택(흰색)과
  // 호버(더 밝은 색)는 그 위에 그대로 적용되고, 라벨 알약은
  // 클래스 색을 유지한다. 생략하면 → 전처럼 클래스 색.
  color?: string;
  // (F2-D-2) 프레임 사이 트윈의 입력값(nuScenes 자동 재생용이고 COCO에는 없다).
  // `frameId`는 키프레임마다 바뀌며 트윈 시계를 되돌린다. `playing`은 트윈을
  // 켜고 끈다(꺼짐 → 측정된 pose 그대로, Rule #6). `nextCenter`/`nextRotation`은
  // 다음 키프레임에서 같은 물체의 pose다(없으면 → 현재 pose 유지).
  frameId?: string;
  playing?: boolean;
  nextCenter?: [number, number, number];
  nextRotation?: [number, number, number, number];
};

export function BBox3D({
  detection,
  isSelected = false,
  onClick,
  showConfidence = true,
  color,
  frameId,
  playing = false,
  nextCenter,
  nextRotation,
}: Props) {
  const [sx, sy, sz] = detection.bbox3D.size;
  const [hovered, setHovered] = useState(false);

  const geometry = useMemo(
    () => new THREE.EdgesGeometry(new THREE.BoxGeometry(sx, sy, sz)),
    [sx, sy, sz],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);

  // 안쪽 그룹: 방향(쿼터니언) + 맥동/호버의 크기.
  const groupRef = useRef<THREE.Group>(null);
  // 바깥쪽 그룹: 위치. 키프레임 사이에서 박스를 트윈할 수 있도록 코드로 직접
  // 움직인다. 아래 JSX의 `position`은 첫 프레임이 깜빡이지 않도록 초깃값을 준다.
  const outerRef = useRef<THREE.Group>(null);

  // (F2-D-2) 트윈 시계. `startRef`는 현재 키프레임이 시작된
  // 시각이고, t는 그때부터 지난 시간을 INTERVAL_SEC로 나눈 값이다.
  // 키프레임이 바뀔 때(frameId 변경)와 재생을 (다시) 시작할 때
  // 0으로 돌아가므로, 트윈은 항상 실제로 측정된 pose에서 시작한다.
  const startRef = useRef(0);
  const prevFrameId = useRef(frameId);
  const prevPlaying = useRef(playing);

  useFrame(({ clock }) => {
    const elapsed = clock.getElapsedTime();

    if (frameId !== prevFrameId.current) {
      prevFrameId.current = frameId;
      startRef.current = elapsed;
    }
    if (playing && !prevPlaying.current) {
      startRef.current = elapsed;
    }
    prevPlaying.current = playing;

    // 재생 중이고 물체에 다음 키프레임의 pose가 있을 때만
    // 트윈한다. 일시정지 / 프레임을 직접 넘길 때 / 사라지는 물체
    // → 측정된 pose 그대로(Immutable Rule #6: 보간한 중간 pose는
    // 측정값이 아니므로 멈춘 상태로 보여 주면 절대 안 된다).
    const t = Math.min(1, (elapsed - startRef.current) / INTERVAL_SEC);
    const center = detection.bbox3D.center;
    const rotation = detection.bbox3D.rotation ?? IDENTITY_QUAT;

    const outer = outerRef.current;
    if (outer) {
      const p =
        playing && nextCenter !== undefined ? lerpVec3(center, nextCenter, t) : center;
      outer.position.set(p[0], p[1], p[2]);
    }

    const inner = groupRef.current;
    if (inner) {
      const q =
        playing && nextCenter !== undefined && nextRotation !== undefined
          ? slerpQuat(rotation, nextRotation, t)
          : rotation;
      inner.quaternion.set(q[0], q[1], q[2], q[3]);

      if (isSelected) {
        const pulse = 1 + Math.sin(elapsed * PULSE_FREQUENCY) * PULSE_AMPLITUDE;
        inner.scale.setScalar(pulse);
      } else if (hovered) {
        inner.scale.setScalar(HOVER_SCALE);
      } else {
        inner.scale.setScalar(1);
      }
    }
  });

  // 클래스 색: 라벨 알약은 항상 이 색이다.
  const baseColor = getClassColor(detection.class);
  // (F5) 평소의 선 색: 덮어쓸 색이 주어지면 그 색.
  const restColor = color ?? baseColor;

  // 호버 모습에 쓰는 밝은 색. 렌더할 때마다 재질에
  // 새 THREE.Color를 넘기지 않도록 메모이제이션한다.
  const hoverColor = useMemo(
    () => new THREE.Color(restColor).lerp(new THREE.Color('#ffffff'), HOVER_TINT_AMOUNT),
    [restColor],
  );

  // 선택이 호버보다 우선한다. 그래서 선택된 박스는
  // 포인터가 올라가 있어도 흰색 + 맥동을 유지한다.
  const wireColor = isSelected ? SELECTED_COLOR : hovered ? hoverColor : restColor;

  // 커서 피드백. 호버 중일 때 실행되는 경로만 커서를 바꾸므로, 정리
  // 함수는 호버가 풀릴 때와 언마운트될 때 모두 실행된다. 언마운트
  // 쪽은 방어용이다. 호버 중인 박스가 onPointerOut이 오기 전에
  // 사라져도(프레임 전환 / 필터로 제외) 커서를 되돌린다. React는 새
  // effect보다 정리 함수를 먼저 실행하므로, 포인터가 한 박스에서
  // 다음 박스로 옮겨 가도 커서가 'auto'에 멈춰 있지 않는다.
  useEffect(() => {
    if (!hovered) return;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered]);

  const showLabel = isSelected || hovered;

  return (
    // 바깥쪽 그룹: 위치만 맡는다. 라벨을 여기에 두어서 선택된 박스의
    // 맥동(안쪽 그룹에 적용)이 라벨의 기준점을 흔들지 않는다. 여기의
    // `position`은 첫 렌더의 초깃값일 뿐이고, 그 뒤로는 useFrame이
    // 움직인다(그래서 키프레임 사이에서 트윈할 수 있다 — F2-D-2).
    <group ref={outerRef} position={detection.bbox3D.center}>
      {/* 안쪽 그룹은 맥동/호버의 크기와 측정된 방향을 함께 맡는다(F2-A).
          쿼터니언 [x,y,z,w]는 Detection3D에서 그대로 온다(측정된 박스는
          lib/nuscenes가 넣고, COCO처럼 없으면 → 회전 없음). 회전과 균일한
          크기 변화는 서로 독립적으로 합쳐지므로 F1의 맥동/호버 크기는 영향을
          받지 않는다. 와이어프레임과 클릭용 메시는 박스와 함께 회전하고,
          라벨은 회전하지 않는 바깥쪽 그룹에 남아 박스 위에 똑바로 떠 있다. */}
      <group ref={groupRef} quaternion={detection.bbox3D.rotation ?? IDENTITY_QUAT}>
        {/* 레이캐스팅이 확실히 되도록 박스 부피 전체를 채운 클릭 대상이다.
            선분만으로는 클릭하기 어렵다. DoubleSide 덕분에 카메라가 박스 안으로
            들어가도 안쪽에서 클릭이 잡힌다(레이캐스터는 `material.side`를
            읽는다). 호버(F1-B)도 이 메시에 건다. stopPropagation은 박스가
            겹쳤을 때 맨 앞의 박스만 강조되게 하고, 클릭의 동작과도 맞는다.

            `visible={false}`: 이 메시는 절대 그려지지 않는다. 클릭 판정에는 그릴 필요가
            없다. 레이캐스터는 geometry를 검사하고 `visible`은 무시한다. 이것을
            `transparent opacity={0}`으로 "안 보이게" 바꾸면 안 된다. three.js는 투명한 양면
            재질을 두 번에 나눠 그리고 그때마다 `needsUpdate`를 켠다. 그래서 박스마다 셰이더
            프로그램을 매 프레임 두 번씩 다시 확인했다(박스 40개인 nuScenes 프레임에서
            그리기 호출 119번 중 78번, 유휴 JS 시간의 78%. 프로덕션 빌드, 2026-11-26 측정).
            게다가 깊이 값도 기록해서 박스 뒤의 바닥 격자를 지웠다. Edge_F#6.5 참고. */}
        <mesh
          visible={false}
          onClick={(e) => {
            e.stopPropagation();
            onClick?.();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHovered(true);
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            setHovered(false);
          }}
        >
          <boxGeometry args={[sx, sy, sz]} />
          <meshBasicMaterial side={THREE.DoubleSide} />
        </mesh>
        <lineSegments geometry={geometry}>
          <lineBasicMaterial color={wireColor} />
        </lineSegments>
      </group>

      {/* F1-C: 박스 윗면 위에 붙는 정보 라벨. 선택했거나 호버 중인
          박스에만 보인다. BBoxLabel 안의 pointer-events-none 덕분에 빈
          곳을 눌러 선택을 해제하는 동작(onPointerMissed)이 유지된다. */}
      {showLabel && (
        <BBoxLabel
          position={[0, sy / 2 + LABEL_Y_PAD, 0]}
          label={classLabel(detection.class)}
          confidence={showConfidence ? detection.confidence : undefined}
          color={baseColor}
        />
      )}
    </group>
  );
}
