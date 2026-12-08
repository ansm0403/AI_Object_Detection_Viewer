# Post-MVP 기능 체크리스트
## MVP 완료 이후 추가 기능 진행 상태 추적

# Post-MVP Checklist

> **Active progress log.** The MVP (Steps 1–11) shipped; `mvp-checklist.md` is now a 🔒 frozen
> baseline. All new feature work is tracked here.

## How this doc works

- **Unit is a loose "Feature", not a strict "Step."** Post-MVP work is optional and may be
  reordered or dropped (e.g. KITTI is still undecided). Features are numbered `F1`, `F2`, … in
  the order they are *started*, not in any mandatory sequence.
- **Per-feature template** (carried over from the MVP checklist):
  Goal / Scope / Done when / Tests / Decisions / Edge case refs.
- **Living spec stays in `architecture.md`.** Update it (data model, folder structure, component
  contracts) when a feature lands — this doc is the *log*, `architecture.md` is the *current truth*.
- **New domain terms → `domain-glossary.md` immediately.**
- **Edge cases → `docs/edgecases/Edge_F#N.md`** (F = Feature), created only when a feature actually
  surfaces edge cases, and cross-referenced from the feature's entry below.
- **Testing Policy unchanged:** test only pure logic in `lib/coco`, `lib/geometry`, `lib/selectors`,
  `store/`. Do NOT test React/R3F rendering. UI-only features add no tests.

---

## F1 — Visual Impact Pass ✅ Done (1A + 1B + 1C)

A bundle of three independent 3D-viewer enhancements chosen for high visual payoff and (near-)zero
domain-learning cost. Goal: make the 3D viewer read as genuinely three-dimensional and interactive
in a demo screenshot/video, before deciding whether to take on KITTI.

No new dependencies — `@react-three/drei` (already installed) provides `<Html>`.

Sub-features can ship independently; recommended order **1A → 1B → 1C** (1C reuses 1B's hover state).

### F1-A — Point cloud depth color encoding ✅ Done

- [x] Goal: Color each point by its depth so the cloud looks 3D instead of a flat gray blob.
- Scope: `lib/geometry/depth-color.ts` (new, pure) + `depth-color.test.ts`;
  `components/viewer-3d/PointCloud.tsx` (add per-vertex `color` BufferAttribute, set
  `vertexColors` on `<pointsMaterial>`).
- Background (beginner): a `BufferGeometry` can carry a **per-vertex color attribute** — an array
  with one RGB triple per point, uploaded to the GPU alongside `position`. Setting
  `vertexColors` on the material tells WebGL to shade each point by its own color. We map a point's
  `z` (depth) through a **color ramp** (a gradient between two colors) so near points and far points
  read differently.
- Done when:
  - [x] Each point's color is derived from its `z` via a pure `depthToColor(z, minZ, maxZ)` function
        living in `lib/` (NOT in the component — Immutable Rule #3 spirit: conversion logic outside
        React). → `lib/geometry/depth-color.ts`.
  - [x] The cloud shows a visible near→far gradient in the viewer (per-vertex `color` BufferAttribute
        + `vertexColors` on `<pointsMaterial>`).
  - [x] `visibleIds` filtering still works (colors computed on `visiblePoints`, the filtered set).
  - [x] GPU dispose pattern preserved (the color attribute lives on the same geometry that
        `useEffect` already disposes — Edge_#4 Case 4).
- Decisions made during impl:
  - **z range source (REVISED after visual review):** initially reused estimator's fixed `[1,8]`, but
    the gradient was invisible. **Measured cause:** the estimator compresses COCO objects to the far end
    — ~85% of the 47 sample detections sit in `z∈[7,8]`, so `[1,8]` used only the top ~15% of the ramp
    (mean normalized `t ≈ 0.93`). **Fix:** fit the ramp **per frame** to that frame's actual point-z range
    via `depthRange(points)` (pure, in `depth-color.ts`), computed pre-filter so class toggles don't
    recolor. Trade-off accepted: same object may shade differently across frames (depth is an approximation,
    Rule #6). Even "all-similar-depth" frames (e.g. span ≈ 0.9) now fill the full ramp. See Edge_F#1 Case 1.
  - **Ramp colors (finalized after render verification):** **Cyan → Violet** (`#22d3ee` → `#a855f7`)
    — cool/on-theme and clearly readable. Two constraints learned by screenshotting the live app
    (Edge_F#1 Case 3): both ends must be bright (a dark far end vanishes on the near-black bg) AND
    differ in hue (two light-blues read as one color). `cyanMagenta` (higher punch) and `skyIndigo`
    alternates kept; swap via the one-line `ACTIVE_PALETTE`.
  - **Point size (finalized after render verification):** `0.04 → 0.2` (with `sizeAttenuation`).
    At small sizes the per-point color was unreadable specks; verified by screenshot.
  - **Tone mapping:** added `flat` to `Viewer3D`'s `<Canvas>` — R3F's default ACES tone mapping
    desaturated the colors toward white. A scene-wide change, appropriate for data-viz. (Edge_F#1 Case 3.)
  - **Degenerate range:** `minZ === maxZ` (all-equal z) → returns the **ramp midpoint** (`t = 0.5`),
    no divide-by-zero. Clamping is also retained as defense. Base material color kept white so
    `vertexColors` multiply shows the ramp unchanged.
- Tests (done — pure fn): `depth-color.test.ts`, **15 tests** — `depthToColor`: exact ramp endpoints,
  channel-wise monotonic mapping (smaller z → near end), clamping outside `[minZ, maxZ]`, degenerate
  `minZ === maxZ` midpoint + stability, all channels ∈ `[0,1]`; `depthRange`: min/max, single point,
  all-equal (→ midpoint), negatives, empty placeholder.
- Edge cases: `Edge_F#1.md` Case 1 (domain mismatch [1,8] → per-frame fit), Case 2 (degenerate range → midpoint).

### F1-B — 3D hover highlight ✅ Done

- [x] Goal: Hovering a 3D bbox highlights it and the cursor signals "clickable."
- Scope: `components/viewer-3d/BBox3D.tsx` (add `onPointerOver` / `onPointerOut` on the existing
  invisible click mesh, local `hovered` state, hover wire tint, cursor change). **Single file —
  no Scene/store/type change.**
- Background (beginner): R3F forwards pointer events to 3D meshes. `onPointerOver` /
  `onPointerOut` fire when the raycaster enters/leaves a mesh. We already have an invisible
  full-volume click mesh for reliable clicking (Step 5) — hover hangs off the same mesh.
- Done when:
  - [x] Hovering a non-selected bbox visibly highlights it (distinct from the selected look:
        selected = white + scale pulse; hover = lighter class tint + static `1.02` scale, no pulse).
  - [x] Cursor becomes `pointer` over a bbox, resets on leave.
  - [x] Hover does not fight selection: a selected box keeps its selected look while hovered
        (selection branch wins in both color and scale).
- Decisions made during impl:
  - **Hover look = lighter class tint + static +6% scale (no pulse).** Tint is
    `THREE.Color(getClassColor(class)).lerp(white, 0.6)`, memoized so the material isn't handed a
    fresh `THREE.Color` per render. A static scale was added (over tint-only) for a touch more
    pop while staying clearly separate from the selected white+pulse look (whose scale stays in
    `0.96–1.04`, so the static `1.06` is also size-distinguishable). Priority is
    **selected > hovered > normal** in both `wireColor` and the `useFrame` scale branch.
    **Render-verified bump:** started at `0.45`/`1.02`, but a Playwright hover screenshot showed it
    barely read on the near-black bg with 1px wires (same lesson as F1-A Case 3) → raised to
    `0.6`/`1.06`. The cursor→`pointer` change is the primary, unambiguous hover affordance; tint+scale
    are secondary polish.
  - **Cross-view hover sync is OUT of scope.** Syncing hover to 2D/ObjectList would need a new
    `hoveredObjectId` store field — that is scope expansion (touches Immutable Rule #2's
    single-selection design). Hover is kept local to the 3D viewer. Noted as a possible later
    feature.
  - **`stopPropagation` on `onPointerOver`/`onPointerOut`** (matching the existing `onClick`), so
    only the front box highlights when boxes overlap.
  - **Cursor reset (defensive, Edge_F#1 Case 4):** cursor is driven by an effect that only acts
    when `hovered` is true (`document.body.style.cursor = 'pointer'`) and whose cleanup resets to
    `'auto'`. That cleanup also runs on unmount, so a hovered box that disappears (frame switch /
    filtered out) before `onPointerOut` fires still resets the cursor. React runs cleanups before
    new effects, so moving pointer box→box never leaves the cursor stuck on `'auto'`.
- Tests: none (UI interaction, no pure logic — per Testing Policy). Suite unchanged at **114/114**.
  **Render-verified via Playwright** (headless chromium/SwiftShader): probed a click to locate a
  bbox, then hovered it (move, no click) — confirmed cursor `auto`→`pointer`→`auto` (incl. reset on
  leave), the hovered box stays non-selected, and the tint+scale read against the no-hover crop.
- Edge cases: `Edge_F#1.md` Case 4 (cursor reset when a hovered box unmounts before `onPointerOut`;
  also notes the tint/scale render-verification).

### F1-C — 3D `<Html>` anchor labels ✅ Done

- [x] Goal: A floating info label anchored to a bbox in 3D space, following it as the camera
  orbits. Directly satisfies the earlier wish: "click an object → an info box appears at it."
- Scope: `components/viewer-3d/BBoxLabel.tsx` (new — drei `<Html>` pill) + `BBox3D.tsx` (group
  split + conditional mount). No store/type/Scene change.
- Background (beginner): drei's **`<Html>`** renders ordinary HTML/CSS and pins it to a 3D
  coordinate, so a normal styled `div` "hangs" off a point in the scene and tracks it through
  camera rotation/zoom (like a map pin or a name tag over a game character). This bridges the
  2D (HTML/React) and 3D (WebGL) worlds without drawing text as 3D geometry.
- Done when:
  - [x] Selected (and hovered, reusing F1-B state) bboxes show a label with class + confidence
        (`● class NN%`). Data comes straight off `Detection3D` (class + confidence) — no 2D lookup.
  - [x] The label tracks the box as the camera orbits/zooms (render-verified: orbit screenshot
        shows the pill following its box).
  - [x] The label never breaks deselect: `pointer-events-none` on both the `<Html>` container and
        the inner node; render-verified that empty-space click still fires `onPointerMissed`.
- Decisions made during impl:
  - **Label size = constant on-screen (no `distanceFactor`).** Reads at any zoom; a name-tag look.
  - **Group split to stabilize the anchor.** `BBox3D` now nests an inner (pulse/hover-scaled) group
    inside an outer (position-only) group, and the label mounts on the OUTER group. Without this the
    selected-box pulse (±4%) would jitter the label. The click/hover mesh + wireframe stay on the
    inner group (their scale behavior is unchanged).
  - **Which boxes get labels:** selected + hovered only (`isSelected || hovered`) — one label per
    box, ≤2 on screen at once, no clutter. Always-on rejected.
  - **Anchor point:** box top (`size.y/2 + LABEL_Y_PAD`, pad `0.15` world units) so the pill sits
    just above the wireframe; the pill's own CSS `translate(-50%, -120%)` lifts it clear of the edge.
  - **Occlusion (`<Html occlude>`):** OFF for F1 — acceptable with ≤2 labels; revisit if a label
    behind geometry looks wrong on a denser dataset.
  - **Relation to `SelectedObjectInfo`:** panel card kept; the `<Html>` label is an *additional*
    in-scene affordance, not a replacement.
  - **Extensibility — intentionally minimal now (class + confidence only).** `BBoxLabel` takes flat
    scalar props (`label`, `confidence`, `color`) to match the current scope; NOT generalized for
    arbitrary fields (avoiding speculative generalization, per CLAUDE.md). This is cheap to extend
    later because `BBox3D` already holds the whole `detection: Detection3D` object, so adding a field
    is ~1–2 lines in `BBoxLabel.tsx` + one passthrough line in `BBox3D.tsx` (plus whatever
    data-model/enricher change the new field itself needs — a cost paid regardless of label shape).
    The label depends only on the internal `Detection3D` (not COCO raw schema), so a KITTI swap
    won't break its contract — just enrich `Detection3D` and read the new field (conditional render
    for optional KITTI-only fields like distance / 3D dims / truncation).
    **🔖 Refactor trigger (refactor-on-second-use):** when the FIRST extra info field is added
    (likely during a KITTI migration), switch `BBoxLabel` from scalar props to taking the
    `detection` object directly — after that, further fields touch only `BBoxLabel.tsx` (no
    passthrough). Do NOT pre-do this refactor; the second-field moment is the trigger.
- Tests: none (UI — per Testing Policy). Suite unchanged at **114/114**. Render-verified via
  Playwright: label appears on select + hover, tracks through an orbit drag, stays constant-size,
  box stays unselected on hover, and empty-space click still deselects (label count 1→0).
- Edge cases: `Edge_F#1.md` Case 5 (`<Html>` overlay vs `onPointerMissed` deselect — guarded by
  `pointer-events-none`, render-verified).

### F1 — to fill on completion
- Files changed / added:
  - F1-A: **added** `lib/geometry/depth-color.ts` (`depthToColor` + `depthRange`),
    `lib/geometry/depth-color.test.ts`; **changed** `lib/geometry/index.ts` (barrel exports
    `depthToColor`, `depthRange`), `components/viewer-3d/PointCloud.tsx` (per-vertex color +
    `vertexColors`, per-frame `depthRange` domain, point size `0.04→0.2`, dropped unused `color` prop),
    `components/viewer-3d/Viewer3D.tsx` (`flat` tone mapping). Final look render-verified via screenshot.
  - F1-B: **changed** `components/viewer-3d/BBox3D.tsx` only — local `hovered` state,
    `onPointerOver`/`onPointerOut` (+`stopPropagation`) on the invisible click mesh, lightened
    class-tint wire (`lerp(white, 0.6)`) + static `1.06` hover scale, cursor `pointer`↔`auto`
    via hover effect (cleanup doubles as defensive unmount reset). No store/type/Scene change.
    Render-verified (Playwright); tint/scale raised from `0.45`/`1.02` after the screenshot review.
  - F1-C: **added** `components/viewer-3d/BBoxLabel.tsx` (drei `<Html>` info pill, constant size,
    `pointer-events-none`); **changed** `components/viewer-3d/BBox3D.tsx` (outer position-only group +
    inner scaled group, conditional `<BBoxLabel>` mount on select/hover at box top). No store/type/
    Scene change. Render-verified: tracking on orbit + deselect intact.
- Suite total: **114/114 passing** (F1-B and F1-C add no tests — UI only, per Testing Policy).
- Edge cases (Edge_F#1.md): Case 1 (ramp domain mismatch [1,8] → per-frame fit), Case 2 (degenerate
  range → midpoint), Case 3 (point size + tone mapping, render-verified), Case 4 (F1-B hover cursor
  reset on unmount + tint/scale render-review), Case 5 (F1-C `<Html>` overlay vs `onPointerMissed`
  deselect, guarded by `pointer-events-none`).
- Architecture.md updates made: PointCloud contract (depth color), BBox3D contract (F1-B hover +
  F1-C group split/label), new `BBoxLabel` contract row, `viewer-3d/` folder listing
  (`BBoxLabel.tsx`, `HintBox.tsx`), `lib/geometry/` listing (`depth-color.ts` + `.test.ts`).
  domain-glossary.md: per-vertex color attribute, vertex colors, color ramp, tone mapping, domain
  fitting, Raycaster, Pointer Events (R3F), `<Html>` (drei).

<!-- KO (move to a localized file)
## F1 — 시각적 임팩트 묶음 (계획)
3D 뷰어가 데모에서 "진짜 3D + 인터랙티브"하게 보이도록 하는 3종 묶음. 도메인 학습 부담 거의 0,
신규 의존성 없음(`<Html>`은 이미 설치된 drei 제공). 권장 순서 1A → 1B → 1C.

- **1A 점 구름 깊이 색상**: 점마다 z(깊이)로 색을 매겨 평면 회색 덩어리 → 입체감.
  - per-vertex color attribute(점마다 RGB 한 개)를 BufferGeometry에 올리고 `vertexColors` 켬.
  - 변환 로직은 컴포넌트 밖 `lib/geometry/depth-color.ts` 순수 함수로(규칙 #3 정신) → 유닛 테스트.
  - z 범위는 estimator의 MIN_Z=1 ~ MAX_Z=8 재사용(프레임 간 색 안정). minZ===maxZ 0division 가드.
  - 램프 색은 zinc/sky 테마 유지(가까움=밝은 sky/cyan, 멀음=어두운 deep-blue 제안).
- **1B 3D 호버 강조**: bbox 위에 마우스 올리면 강조 + 커서 pointer.
  - 기존 invisible click mesh에 onPointerOver/Out + 로컬 hovered 상태.
  - 선택(흰색+펄스)과 구분되는 호버 룩(밝은 클래스 틴트). 2D/리스트 호버 동기화는 범위 밖(store 확장).
- **1C 3D `<Html>` 앵커 라벨**: 객체에 매달려 카메라 따라다니는 정보 말풍선.
  - drei `<Html>`로 평범한 HTML을 3D 좌표에 고정. "클릭 위치에 정보 박스" 욕구 해소.
  - 선택+호버 객체에만 표시(클러터 방지). pointer-events-none으로 deselect 안 막게.
  - 기존 SelectedObjectInfo 패널은 유지(추가 affordance지 대체 아님).
- 테스트: 1A만 순수 함수 유닛 테스트. 1B/1C는 UI라 테스트 없음(Testing Policy).
-->

---

## F2 — nuScenes Real-3D Integration — core ✅ Done (F2-A ✅, F2-B ✅, F2-C ✅); F2-D ✅ Done (motion/camera polish)

Replace *estimated* 3D (COCO → invented depth) with *measured* 3D from **nuScenes**,
added **alongside** COCO via a dataset switcher (not a replacement — the Step 11 YOLO /
confidence / histogram work stays live). This removes the project's headline weakness
("3D is estimated") for nuScenes frames while keeping the estimated-3D story for COCO.

Decided in the F2 study + planning sessions (`docs/learning/REAL_3D_DATASET_STUDY.md` — private study
notes, git-ignored, not in the repository; the decision and its reasons are the ones recorded here):
nuScenes over KITTI/Waymo. Web-friendly JSON, modern/360°, leverages the user's relational-DB
experience; KITTI was the cheap stepping-stone to learn label structure + coordinate frames.
<!-- KO (move to a localized file)
F2 학습·계획 세션에서 정했다(`docs/learning/REAL_3D_DATASET_STUDY.md` — 개인 학습 노트로 `.gitignore`에 걸려 저장소에 없다.
결정과 그 이유는 아래에 적은 그대로다).
-->

Structure/contract notes live in `architecture.md` ("nuScenes Integration").

### Two facts that shape the whole feature (verified in planning — do not re-litigate)
1. **No zero-transform path.** nuScenes annotations are in the **global** frame, so even
   "boxes only" needs a real `global→ego` transform + the z-up→y-up axis convention. Unlike
   KITTI Level 1, there is no calibration-free path.
2. **No 2D boxes in nuScenes.** Core annotations are 3D-only. To keep the 2D↔3D sync signature,
   `lib/` **projects** each 3D box into the camera image. 2D + 3D come from the same `instance`
   annotation → they share one id → **Immutable Rule #1 preserved**.

### Locked decisions (from the planning AskUserQuestion)
- **A. First slice = F2-A only:** measured 3D boxes + projected 2D boxes + 2D↔3D sync.
  No real point cloud (F2-B), no sequence (F2-C).
- **B. Pipeline = offline prep → static JSON, transforms in `lib/` TS.** One-time build-time
  script (`scripts/`, like Step 11's `generate_predictions.py`) flattens nuScenes-mini's
  relational tables and emits a compact static JSON carrying **raw** values (global boxes +
  `ego_pose` + `calibrated_sensor` + camera `intrinsic` + `instance` token). The browser parses
  it like COCO; **all coordinate math stays in `lib/` and is Vitest-tested** (Rule #3). No runtime
  backend → Vercel-static identity intact.
- **C. Filter = add a distance(z) selector; keep confidence for COCO.** Real metres now exist, so
  "hide beyond 50 m" is a real filter. Confidence slider is a no-op on nuScenes (annotation = 1.0)
  but stays live for COCO/YOLO. **No fake confidence injected** (Rule #6).
- **D. rotation = optional quaternion** `bbox3D.rotation?: [x,y,z,w]`. Absent = identity, so COCO
  estimated boxes / F1 / existing tests are untouched.
- **(default, no objection) Coexistence via dataset switcher**, not replacement.
- **(default, no objection) Rule #6 → `source` flag.** `Frame.source: 'coco-estimated' |
  'nuscenes-measured'` drives an "Estimated"/"Measured" UI badge. Rule #6's spirit (never
  misrepresent depth provenance) is upheld across both datasets, not dropped.

### Immutable Rule interactions
- **#1 (2D.id == 3D.id):** preserved — projected 2D + source 3D share the `instance`-derived id.
  The projection step MUST carry the id through unchanged.
- **#3 (conversion logic outside React/store):** all transforms/projection in `lib/`
  (`lib/geometry/transforms.ts`, `projection.ts`) + `lib/nuscenes/parser.ts`. The offline script
  only flattens/copies — it does no coordinate math.
- **#6 (3D estimated, never claim real):** scoped, not dropped. COCO frames keep "Estimated";
  nuScenes frames are truthfully "Measured" via the `source` flag. Injecting fake confidence is
  still forbidden.
- **#7 (COCO is 2D-only):** untouched. nuScenes has its own parser; we never read 3D from COCO JSON.

### F2-A — Measured 3D boxes + projected 2D + sync ✅ Done (lib + data + UI)

- [x] Goal: A nuScenes keyframe renders real measured 3D boxes (with rotation) in the 3D viewer
      and projected 2D boxes on the camera image, fully selection-synced — picked via the dataset
      switcher, badged "Measured".
- Scope (planned): `scripts/` offline prep; `public/sample-data/nuscenes/`; `lib/nuscenes/`
  (parser + prepped-JSON types); `lib/geometry/transforms.ts` + `projection.ts` (+ tests);
  `lib/types` (`Frame.source`, `bbox3D.rotation?`); `lib/selectors/` distance filter (+ test);
  a dataset-source switcher + "Estimated/Measured" badge in the UI; `BBox3D` reads `rotation`.
- Done when:
  - [x] A dataset switcher toggles between the COCO sample and the nuScenes sample. (Segmented
        control in the Header; switching clears selection + `resetFilters()`, frame auto-re-homes.)
  - [x] nuScenes 3D boxes render at measured positions with correct orientation (quaternion).
        (`BBox3D` applies `bbox3D.rotation` as the inner-group quaternion; render-verified — parked
        cars show consistent diagonal headings.)
  - [x] Projected 2D boxes appear on the camera image and select-sync with the 3D boxes (shared id).
        (13/40 project on frame 0; the rest are 3D-only, Edge_F#2 Case 1. Sync via shared
        `selectedObjectId`, render-verified 2D→3D.)
  - [x] Distance filter hides boxes beyond a threshold (metres); confidence slider no-ops gracefully.
        (Per-dataset slider swap: nuScenes shows the Distance slider, COCO the Confidence slider —
        no fake-confidence metre filter over estimated depth, Rule #6. Render-verified 40→19 @ 25 m.)
  - [x] The frame shows a "Measured" badge; COCO frames still show "Estimated".
        (`enrichFrame` now stamps `source: 'coco-estimated'`; nuScenes parser stamps
        `'nuscenes-measured'`. Both render-verified.)
  - [x] COCO path, F1 visuals, and the full suite are unaffected. (`source`/`rotation` are optional →
        existing COCO frames and F1 tests untouched; full suite 114 → 147 → **166 passing**. COCO
        camera/fog/depth-color render-verified unchanged.)
- Tests (required — pure logic): `transforms.test.ts` (global→ego round-trip, axis convention,
  quaternion identity when absent), `projection.test.ts` (known 3D point → expected pixel; behind-camera
  cull), `lib/selectors` distance-filter test, `lib/nuscenes/parser` test (prepped JSON → Frame, id
  shared across 2D/3D). UI (switcher/badge/rotation render) — no tests, per Testing Policy.

#### Progress — lib pure core ✅ Done (this session); data + UI ⏳ next

The coordinate math + parser landed first, TDD with synthetic fixtures (no real nuScenes data, no
download, no UI). **Done this session:**
- [x] `lib/geometry/transforms.ts` (+13 tests) — `quatNuToThree` ([w,x,y,z]→[x,y,z,w], absent→identity),
      `globalToEgo` (`R_ego⁻¹·(p−t_ego)`), `globalQuatToEgo`, `egoToThree` axis flip `(x,y,z)→(-y,z,-x)`
      (det=+1, up→y, fwd→−z), `egoQuatToThree`, `nuSizeToLocal` ([w,l,h]→[l,w,h]).
- [x] `lib/geometry/projection.ts` (+10 tests) — `egoToCamera`, `cameraToPixel` (K·p, in-front=z>0),
      `boxCornersEgo` (8 corners), `projectCornersToBbox` (AABB of projected corners; behind-camera or
      fully off-screen → `null`; image-edge clamp).
- [x] `lib/nuscenes/types.ts` — prepped static-JSON schema (the contract the future offline script must
      satisfy). Carries RAW nuScenes-native values (quaternion [w,x,y,z], size [w,l,h], global boxes,
      `ego_pose`, `calibrated_sensor`+intrinsic, `instance` token); no coordinate math (Rule #3).
- [x] `lib/nuscenes/parser.ts` (+10 tests) — `parseNuScenes(raw)→Frame[]`, COCO-parser defensive style.
      id = `instanceToken` shared by 2D+3D (**Rule #1 locked by test**); `confidence=1.0` (annotation,
      **Rule #6** — no fake score); `source='nuscenes-measured'`; `pointCloud:[]`; behind-camera/off-screen
      box → 3D kept, 2D dropped; small `CATEGORY_MAP` (`vehicle.car→car`, `human.pedestrian.*→person`,
      `vehicle.bicycle→bicycle`; unmapped → raw passthrough).
- [x] `lib/types`: `Frame.source?`, `Detection3D.bbox3D.rotation?` added (optional → no breakage).
- [x] Barrels: `lib/nuscenes/index.ts` (new), `lib/geometry/index.ts` (+transforms/projection exports).

**Offline prep + sample data ✅ Done (follow-up session):**
- [x] `scripts/prep_nuscenes.py` — stdlib-only (NO nuscenes-devkit; Python 3.13 + a beginner, so the
      heavy devkit install was avoided). JOINs the nuScenes-mini tables by token and flattens to the
      `NuScenesPrepped` schema; copies RAW values only, **no coordinate math** (Rule #3). CLI:
      `--dataroot` (default `C:\data\sets\nuscenes`), `--scene-index` (0), `--num-keyframes` (10).
- [x] Generated `public/sample-data/nuscenes/nuscenes.json` + `cam_front/` (10 jpgs) from
      **scene-0916** (first 10 keyframes, 583 boxes — daytime parking lot/intersection).
- [x] **Real-data validation** (temp test, since removed): `parseNuScenes` on the real JSON → 10 frames,
      583 3D boxes, **200** project into CAM_FRONT (the rest behind/off-screen → 2D dropped, 3D kept;
      Edge_F#2 Case 1 confirmed on real data). 2D ⊆ 3D, shared ids, rotation present, source measured.
- **Scene choice** was data-driven: surveyed all 10 mini scenes' first-10-keyframe class composition
      and picked **scene-0916** for variety + cleanliness — car 253 / person 217 / bicycle 19 (all three
      palette classes) with near-zero clutter (10 boxes) and daytime lighting. The initial scene-0061 was
      rejected (dense construction: ~100 boxes/frame, ~half `barrier`/`trafficcone`). Swap any time via
      `--scene-index` (the prep script clears `cam_front/` on re-run). Density is still ~58/frame → the
      distance filter (next) earns its keep.

**UI integration ✅ Done (this session):** the remaining Done-when items all landed.
- [x] `lib/selectors/distance-filter.ts` (+`distance-filter.test.ts`, 10 tests) — `detectionDistance`
      = `|bbox3D.center|` (euclidean; the ego→three axis flip is a pure rotation so magnitude = real
      metres from the car) + `selectIdsWithinDistance(detections3D, max)` (inclusive boundary,
      NaN → hides all).
- [x] `lib/selectors/visible-detections.ts` — added `selectVisibleDetectionIds3D` (filters
      `detections3D`, same confidence + permissive-empty class semantics). **Why:** the existing 2D
      visible-id set is built from `detections2D`; on nuScenes a measured box can have NO 2D
      projection (Edge_F#2 Case 1), so a 2D-derived set would silently drop those 3D-only boxes from
      the 3D viewer. COCO is 1:1 → identical there (no regression). `page.tsx` now passes a 2D set
      (Viewer2D + ObjectList) and a 3D set (Viewer3D), each intersected with the distance set.
- [x] store `maxDistance` (+ `setMaxDistance`, non-finite guard mirroring confidence; in
      `resetFilters`/`createInitialState`; default `DISTANCE_MAX=90` from `lib/ui/distance.ts`).
- [x] `BBox3D` applies `bbox3D.rotation` (quaternion `[x,y,z,w]`) on the inner (scaled) group;
      absent → identity `[0,0,0,1]` so COCO/F1 are unchanged. The F1 label stays on the unrotated
      outer group.
- [x] UI: `Header` dataset switcher (segmented `COCO | nuScenes`) + Estimated/Measured badge
      (reads `Frame.source`); `Filters` swaps Confidence↔Distance slider on `filterMode`;
      `DistanceSlider` (new, metres, "All" at max). `enrichFrame` now stamps `source:'coco-estimated'`.
- [x] **nuScenes camera framing + fog** (`lib/geometry/camera-framing.ts` `frameBoxesForCamera`,
      +5 tests): the COCO camera (at −z looking +z) and fog (`[10,28]`) are tuned for the compact
      estimator scene and **face away from / fully occlude** the real nuScenes cloud (boxes tens of
      metres out along three −z). Render-verification caught this — only ~2 boxes showed. Fix:
      nuScenes fits the camera to the box cloud (behind+above, looking forward), widens `far` to 600,
      and disables fog. COCO keeps its tuned camera/fog (branch on `source`). See Edge_F#2 Case 3.
- **Render-verified (Playwright):** dataset toggle + Measured/Estimated badges; ~40 measured 3D
      boxes with correct per-box heading (parked cars in consistent diagonal rows); projected 2D
      boxes land on the actual person/bikes in CAM_FRONT; 2D→3D selection sync; distance filter
      40→19 @ 25 m; COCO path (camera/fog/depth-color/confidence) unchanged.
- [x] **Default dataset = nuScenes** (post-verification tweak): `page.tsx` initial
      `datasetId = 'nuscenes'` so the app lands on the measured-3D headline feature; the Header
      switcher flips to COCO. Verified the first paint shows the Measured badge + 3D boxes.

Locked decisions made this session (via AskUserQuestion): render frame = **ego**; axis rule =
**`(x,y,z)→(-y,z,-x)`** (fwd→−z); 2D box = **AABB of 8 projected corners**; culling = **all-8-in-front
or skip 2D (keep 3D), clamp AABB to image, drop if fully off-screen**.
- Decisions to make during impl: render frame choice (ego vs first-box-centred) for numerical sanity;
  which camera (`CAM_FRONT`); how many keyframes; 2D box = projected-corner AABB vs oriented; class
  subset to mirror COCO (person/bicycle/car) or nuScenes-native classes.
- Edge cases: `Edge_F#2.md` Case 1 ✅ created — a 3D box can have NO 2D box (behind camera /
  off-screen) and that is correct; Rule #1 = "same object ⇒ same id", not "every 3D has a 2D".
  Deferred/to-watch: partial-visibility near-plane clipping, large-magnitude global-coord precision.

### F2-B — Real LiDAR point cloud ✅ Done (prep + lib + render)

- [x] Goal: Replace the empty `pointCloud` with real decimated LiDAR points, correctly aligned to
      the boxes.
- Scope: offline `pcd.bin` decode + **voxel-grid decimation** in `scripts/prep_nuscenes.py`;
  `lib/geometry/transforms.ts` gains `sensorToGlobal`; `lib/nuscenes` carries a `lidar` payload;
  `lib/nuscenes/parser.ts` builds the aligned `pointCloud`; `Point3D.detectionId` becomes optional;
  a pure `selectVisiblePoints` selector; `PointCloud` consumes the real points (F1-A depth color now
  shows real depth).
- Background (beginner): a LiDAR sweep (`.pcd.bin`) is a header-less binary, 5 × `float32` per point
  (`x,y,z,intensity,ring` = 20 bytes); `struct` decodes it with no numpy/devkit. The points are born
  in the **LiDAR sensor frame**, while the boxes live in the **CAM_FRONT ego frame**, so they must be
  brought together: `sensorToGlobal` (LiDAR calib → LiDAR ego_pose) → `globalToEgo` (the frame's
  CAM_FRONT ego_pose) → `egoToThree`. Routing through GLOBAL absorbs the small LiDAR-vs-camera
  capture-time offset (the car moved a few cm between the two sensor triggers).
- Done when:
  - [x] `pcd.bin` is decoded offline (stdlib `struct`, no devkit/numpy) and **voxel-grid decimated**
        (~6.5k pts/frame at voxel 0.6 m), then carried inline in `nuscenes.json` as a flat
        `lidar.points: [x,y,z,…]` array (sensor-frame raw; **no coordinate math in prep**, Rule #3).
  - [x] `lib/geometry/transforms.ts` gains `sensorToGlobal(pSensor, sensorCalib, egoPose)` (+4 tests),
        composed in the parser with the existing `globalToEgo` + `egoToThree` to align points to boxes.
  - [x] The point cloud renders, filling the environment and **aligned to the boxes** — render-verified:
        the concentric LiDAR rings are centred on the ego/sensor origin and the boxes are embedded in
        the surrounding point field (misalignment would separate them). F1-A per-vertex depth color +
        `flat` tone mapping reused unchanged; real `z` now drives the gradient.
  - [x] `Point3D.detectionId` is optional; LiDAR (environment) points carry none and are **always
        shown** regardless of the distance slider / class toggles (the box filters act on boxes). COCO's
        estimated points still filter by their owning box's id — `selectVisiblePoints` (pure, +4 tests)
        encodes both, so PointCloud no longer holds the rule inline.
  - [x] COCO path, F1 visuals, F2-A, and the full suite are unaffected (`pointCloud` was already a
        first-class field; `detectionId` optional is backward-compatible). Suite **166 → 179**.
        COCO estimated cloud / fog / confidence slider render-verified unchanged.
- Decisions (this session, via AskUserQuestion):
  - **Decimation = voxel grid, ~6k pts/frame.** A LiDAR sweep is ~34.7k pts and spatially spread, so a
    coarse-ish 0.6 m voxel is what lands ~6.5k by voxel alone (finer voxels barely thin it → would lean
    on the random `--max-points` cap). Voxel gives even spatial density (cleaner than uniform-random's
    near-clumping). `--voxel-size` / `--max-points` are CLI-tunable; coords rounded to 3 dp (mm).
  - **Transport = inline flat array in `nuscenes.json`.** ~6.5k × 10 frames ≈ 1.4 MB (compact dump, no
    indent — pretty-printing the point arrays alone tripled the file). One fetch, simplest wiring; fine
    for a 10-frame demo. (Separate per-frame files / binary rejected as over-scope.)
  - **Filter = LiDAR points always shown (environment), independent of box filters.** Simplest and
    truthful — the cloud is context, the sliders curate boxes. (Per-point distance filtering rejected
    as extra per-point cost with little demo value.)
  - **Alignment = full sensor→global→cam-ego correction** (vs LiDAR-calib-only). Routing through GLOBAL
    corrects the ego_pose timestamp mismatch; correctness over a marginally simpler path.
  - **Color = reuse F1-A depth color** (decided up front — zero new UI; nuScenes runs fog-off so depth
    color is the only depth cue, and `depthRange` already fits per-frame `z`). Intensity color rejected
    (new ramp + domain-fit UI for no clear gain).
  - **Point size / count kept at F1-A's `0.2` and ~6.5k** — render-verified legible at the nuScenes
    scale; left tunable (`--voxel-size` for density, `size` prop for radius) if a future scene needs it.
- Tests: `transforms.test.ts` +4 (`sensorToGlobal`: identity, translation-only, sensor-mount+ego-yaw,
  global round-trip recovers the sensor→ego point); `lib/nuscenes/parser.test.ts` +5 (lidar →
  pointCloud length, sensor→…→three alignment value, no `detectionId`, absent lidar → `[]`, malformed
  lidar → `[]`+warn); `lib/selectors/visible-detections.test.ts` +4 (`selectVisiblePoints`: owned obey
  set, env always shown, mixed, `undefined` keeps all). UI (PointCloud filter swap) — no test, per
  Testing Policy; render-verified.
- Edge cases: `Edge_F#2.md` Case 4 (alignment must route through GLOBAL, render-verified by the
  sensor-centred rings; sensor-frame voxel decimation is subsampling, not a Rule #3 transform).

### F2-C — Sequence + tracking + autoplay ✅ Done (tracking + autoplay + camera stability)

- [x] Goal: The nuScenes scene sequence (scene-0916, 10 keyframes already in `nuscenes.json`,
      time-ordered ~0.5 s apart) gains cross-frame **tracking**: `selectedObjectId` (= `instance`
      token) survives frame changes, so **autoplay** shows the SAME object actually moving — and the
      camera stops bouncing on every frame.
- Scope: `lib/sequence/` (new — pure `nextFrameIndex` + `AUTOPLAY_INTERVAL_MS`); `app/page.tsx`
  (dataset-aware frame-switch selection policy, autoplay timer, dataset-aware `Viewer3D` key,
  Timeline wiring); `Viewer3D.tsx` (freeze initial camera framing on mount); `Timeline.tsx`
  (play/pause button); `Scene.tsx` (tween extension comment); `tests/integration/frame-switch.test.ts`
  (parametrized COCO-clears / nuScenes-keeps). **COCO path untouched** — every change is dataset-gated.
- Background (beginner):
  - **track id / instance token** — nuScenes gives each physical object a stable `instance` token
    that is the SAME across frames; the parser already uses it as `Detection*.id`. That stability is
    the whole basis of tracking: keep `selectedObjectId` and the same object re-highlights frame to
    frame. COCO ids (`imageId-annId`) are NOT stable across frames, which is exactly why COCO clears
    the selection on a frame switch (Edge_#5 Case 6) — the F2-C split is the principled inverse.
  - **autoplay** — a `setInterval` that steps the selected frame on a timer (here 500 ms = the real
    ~2 Hz keyframe cadence). The *which-frame-next* math is the pure `nextFrameIndex` (loops at the
    end); the React effect only owns the timer (Rule #3 spirit).
  - **camera remount** — `<Viewer3D key={frame.id}>` forced a full Canvas remount per frame so
    OrbitControls reset cleanly (Edge_#4 Case 6). During autoplay that resets the camera every
    0.5 s (a bounce). Giving nuScenes a *stable* key keeps the Canvas mounted, so the camera holds
    and the boxes move within a still view.
- Done when:
  - [x] On nuScenes, selecting an object and switching frames KEEPS it selected/highlighted; if the
        object leaves the camera then returns, it re-highlights (render-verified: a `person`
        instance stayed selected across frame 1→2, the SELECTED panel showed the same id). COCO still
        clears on every switch (render-verified: placeholder after switch). Edge_F#2 Case 5.
  - [x] A play/pause control (Timeline header, nuScenes only) steps the keyframes at ~2 fps and loops
        at the end; pausing stops it (render-verified: Frame 2→6→10 while playing, sky "Pause" label).
  - [x] During frame switches / autoplay the nuScenes camera holds its position+orbit (no remount;
        initial framing frozen so `target` doesn't re-aim) — render-verified: identical viewpoint
        across autoplay frames while the box cloud moved. COCO keeps remount-reset. Edge_F#2 Case 6.
  - [x] Snap, not tween (decision 4-A): every rendered box pose is a real measured keyframe (Rule #6
        honesty; the LiDAR cloud is per-keyframe anyway). Extension seams for box-tween (4-B) and
        camera-follow (3-B) are left clean + commented, not built (no speculative code, per CLAUDE.md).
  - [x] COCO path, F1, F2-A/B and the full suite are unaffected (all changes dataset-gated;
        179 → **190 passing**).
- Decisions (this session, via AskUserQuestion):
  - **1-A — keep the selection when the object disappears** (re-highlights on re-appearance). With a
    stable `instance` id, re-appearance is the SAME object, so re-highlighting is correct — the exact
    inverse of COCO's clear-on-switch (unstable ids). Implemented as `tracksAcrossFrames` gating the
    `setSelectedObject(null)` call; **Rule #2 intact** (still one `selectedObjectId`, only *when* it
    clears differs).
  - **2-A — 0.5 s/frame + loop.** Matches the real nuScenes keyframe cadence (honest real-time
    motion); loops for a continuous demo. `AUTOPLAY_INTERVAL_MS = 500`.
  - **3-A — fixed camera now, follow later.** Remove the per-frame remount on nuScenes + freeze the
    initial framing so `target` is stable. Camera-follow (3-B) deferred; seam = the `target` prop
    (pass the selected box center per frame). Manual frame click during autoplay keeps playing
    (simplest; user can pause).
  - **4-A — snap now, box-tween later.** No interpolation; seam = `BBox3D` is keyed on the stable
    instance id so the component persists across frames and could later lerp/slerp between poses
    (lib/geometry pure fns). Box-only tween would desync from the per-keyframe LiDAR cloud — accepted
    as a later, opt-in polish.
- Tests (pure logic only, per Testing Policy): `lib/sequence/autoplay.test.ts` (8) — `nextFrameIndex`
  advance / loop-wrap / stop-at-end / not-found→0 / single-frame / empty / stale-index, plus the
  cadence constant; `tests/integration/frame-switch.test.ts` (+3) — nuScenes KEEPS selection across a
  switch, keeps it across a multi-frame walk (re-appearance), still no-ops on same-frame re-select
  (COCO-clears cases retained). Autoplay timer / play button / camera (UI) — no tests, render-verified.
- Edge cases: `Edge_F#2.md` Case 5 (dataset-aware selection persistence — the inverse of Edge_#5
  Case 6), Case 6 (camera remount-for-reset vs no-remount-for-stability — resolved by dataset-aware
  key + frozen framing).

### F2-D — Motion & camera polish ✅ Done (after F2-C)

Two viewing-smoothness upgrades layered on F2-C's tracking. Neither adds data nor a new view — they
make the existing autoplay *read* smoother and let the user focus on one tracked object. Both bridge
the same gap (the scene renders at ~60 fps, but keyframes update at only ~2 Hz) via a time-based
interpolation in `useFrame` — that frame-rate-decoupling idea is the one genuinely new concept here.

**Split into two independently-shippable sub-features; recommended order F2-D-1 → F2-D-2** (D-1 is
smaller / lower-risk and carries no honesty caveat; D-2 is the bigger plumbing job and reopens the
Rule #6 question that got it deferred in the first place).

**Locked from the planning chat (do not re-litigate):**
- Both sub-features ship.
- **Camera follow is an OPT-IN mode; the F2-C fixed camera stays the DEFAULT and the fallback.**
  Keeping the fixed mode is *cheaper*, not costlier: follow's hard edges ("nothing selected" / "the
  selected object isn't in this frame") resolve to the already-built, already-verified fixed
  behavior. Coexistence lowers risk vs replacing.
- **Tween is box-only**; the LiDAR cloud stays per-keyframe (snap). Accepted dissonance: the box
  glides while the points jump.

#### F2-D-1 — Camera follow mode (toggle) ✅ Done

- [x] Goal: An opt-in camera mode that keeps the SELECTED object centered as it moves across
      keyframes, while the fixed overview camera remains the default.
- Scope: a camera-mode flag (UI state — store or page; **NOT** a new selection field, so Immutable
  Rule #2 is untouched); a toggle control (Timeline area or 3D corner, nuScenes only); branch the
  `target` source in `Viewer3D`/`Scene` — fixed = frozen framing (current F2-C behavior), follow =
  the selected box's current center each frame; fall back to fixed when there is no selection or the
  selected instance is absent in the frame. Reuses the existing `target` prop seam (Edge_F#2 Case 6) —
  no remount/key change.
- Background (beginner): OrbitControls means the camera ORBITS around a `target` (its look-at pivot).
  Follow moves only that pivot to the selected object — it stays **3rd-person and user-orbitable**
  (NOT first-person / dashcam; the camera position stays user-controlled, only the aim point tracks).
- Done when:
  - [x] A toggle switches Fixed (default) ↔ Follow; in Follow the selected box stays centered as
        autoplay / manual scrubbing advances. (Timeline header `Fixed/Follow` button, nuScenes only;
        render-verified: toggling Follow re-aims the camera onto the selected box, which stays
        centered as frames advance.)
  - [x] No selection (or the selected object isn't in the current frame) → behaves exactly as Fixed
        (the built-in fallback) — no camera jump to empty space, no crash. (`selectFollowTarget`
        returns `null` in both cases → `target` falls back to the frozen framing.)
  - [x] The user can still orbit / zoom in Follow (only the pivot moves); COCO shows no toggle
        (nuScenes only); Rule #2 (single `selectedObjectId`) intact; F2-C fixed mode unchanged.
        (`cameraMode` is a separate page-level VIEW flag, never a selection field; render-verified
        Follow button hidden on COCO.)
- Decisions made during impl (via AskUserQuestion — all recommended options chosen):
  - **Trigger = explicit Fixed/Follow toggle button** (predictable; a plain object click does not
    move the camera). Placed in the Timeline header next to Play (nuScenes only).
  - **`target` update = snap** (re-aim each frame to the selected box center; matches the box snap
    pre-D-2 and keeps D-1 isolated/low-risk — no shared clock pulled in early).
  - **Mode persistence:** the flag persists across frame switches (just page state), resets to Fixed
    on a dataset switch; default on load = Fixed.
  - **State location = page-level** `cameraMode` (mirrors `isPlaying` — both nuScenes-only, ephemeral
    view flags; kept out of the persisted Zustand store).
- Tests: camera / OrbitControls is UI → no unit tests (Testing Policy); render-verified (Playwright).
  The pure helper that emerged — `selectFollowTarget(detections3D, selectedId)` → center | null — is
  unit-tested in `camera-framing.test.ts` (+4: found / null id / absent id / empty), per Rule #3.
- Edge refs: `Edge_F#2.md` Case 7 (follow↔fixed fallback + camera position stays frozen so a
  far-moving object recedes — accepted for the short sequence).

#### F2-D-2 — Inter-frame box tween ✅ Done

- [x] Goal: Between keyframes, smoothly interpolate each tracked box's pose (position + rotation) so
      autoplay motion is continuous instead of snapping every ~0.5 s.
- Scope: pure interpolation in `lib/geometry` (`lerpVec3` + a quaternion `slerp` — thin, tested
  wrappers over Three.js `Vector3.lerp` / `Quaternion.slerp`, kept pure per Rule #3); a per-frame
  clock (`useFrame`) advancing `t ∈ [0,1]` over `AUTOPLAY_INTERVAL_MS`, synced to autoplay; thread
  the SAME instance's NEXT-keyframe pose down to `BBox3D` (Scene already keys `BBox3D` on the stable
  instance id — the persistence seam noted in F2-C). LiDAR cloud stays snap.
- Background (beginner): **lerp** (linear interpolation) blends two positions on a straight line
  (`a + (b−a)·t`); **slerp** (spherical linear interpolation) blends two **quaternions** along the
  shortest arc at constant angular speed — a plain quaternion lerp distorts the rotation. Three.js
  provides both; the work is the plumbing, not the math.
- Done when:
  - [x] During autoplay a tracked box GLIDES between its keyframe poses (position lerp + rotation
        slerp); at each ACTUAL keyframe it sits exactly on the measured pose (t snaps to 0/1).
        (`BBox3D` useFrame: `lerpVec3` on the outer group position + `slerpQuat` on the inner group
        quaternion; the per-box clock resets to 0 on each keyframe switch so t starts on the measured
        pose. Render-verified: boxes advance smoothly under autoplay.)
  - [x] Objects with no match in the next keyframe (appear / disappear) are handled gracefully — no
        jumps, no NaN. (No next pose → the box simply holds its current measured pose; the next-pose
        Map lookup returns `undefined` → tween is skipped for that box.)
  - [x] LiDAR stays per-keyframe (documented dissonance: box smooth, points snap); COCO unaffected;
        only nuScenes autoplay tweens. (`PointCloud` untouched; tween props are nuScenes-only and the
        tween is gated on `playing` — COCO passes neither.)
- Decisions made during impl (via AskUserQuestion — all recommended options chosen):
  - **Honesty (Rule #6) = tween ONLY while playing.** Paused / manual scrubbing shows the EXACT
    measured keyframe (the useFrame gate is `playing && nextCenter`, so `t=0`/no-tween off-play). Every
    statically-viewed pose is therefore a real measurement; the "Measured" badge keeps referring to the
    keyframe data. No "interpolating" affordance added (kept the UI clean; the honesty is structural).
  - **Appear / disappear = hold-last-pose** (no next match → the box stays on its current measured
    pose, then is simply gone at the next keyframe when it leaves `detections3D`).
  - **Scrub / pause mid-tween:** covered by the play-gate — pausing snaps every box to its exact
    current keyframe pose (t effectively 0).
  - **Scope = all boxes** (every visible box with a next-keyframe match glides; ~58 boxes ×
    lerp+slerp/frame is negligible). The whole scene reads smooth, not just the selected one.
- Tests: `lib/geometry/interpolation.ts` `lerpVec3` / `slerpQuat` unit-tested in `interpolation.test.ts`
  (+9: lerp endpoints/midpoint/clamp; slerp endpoints/half-angle shortest-arc/unit-norm/identity). The
  clock + data threading is UI → render-verified (Playwright).
- Edge refs: `Edge_F#2.md` Case 8 (box-smooth / points-snap dissonance + the Rule #6 tween-only-while-
  playing honesty handling).

#### F2-D — to fill on completion
- Files changed / added:
  - F2-D-1: **added** `selectFollowTarget` to `lib/geometry/camera-framing.ts` (+4 tests in
    `camera-framing.test.ts`); **changed** `lib/geometry/index.ts` (barrel), `app/page.tsx`
    (`cameraMode` page state + reset on dataset switch + Timeline/Viewer3D wiring),
    `components/timeline/Timeline.tsx` (Fixed/Follow toggle button, nuScenes only),
    `components/viewer-3d/Viewer3D.tsx` (follow `target` branch via `selectFollowTarget`, fallback to
    frozen framing). No store/type change (Rule #2 intact — `cameraMode` is a view flag, not a
    selection field).
  - F2-D-2: **added** `lib/geometry/interpolation.ts` (`lerpVec3` + `slerpQuat`, pure) +
    `interpolation.test.ts`; **changed** `lib/geometry/index.ts` (barrel), `app/page.tsx` (`nextFrame`
    memo threaded to Viewer3D), `components/viewer-3d/Viewer3D.tsx` (`nextFrame`/`playing` →Scene),
    `components/viewer-3d/Scene.tsx` (next-pose-by-id Map, per-box tween props), `components/viewer-3d/
    BBox3D.tsx` (useFrame position lerp + quaternion slerp + per-box tween clock; outer-group `ref`;
    position/quaternion now driven imperatively, JSX values kept as first-render seeds). No store/type
    change; `PointCloud` untouched (LiDAR stays snap).
- Suite total: **190 → 203 passing** (+13: 4 `selectFollowTarget`, 9 interpolation). `tsc --noEmit` 0
  errors. UI (camera mode, tween clock) render-verified, no tests per Testing Policy.
- Edge cases (Edge_F#2.md): Case 7 (D-1 follow↔fixed fallback; camera position stays frozen so a
  far-moving followed object recedes — accepted for the short sequence), Case 8 (D-2 box-smooth /
  points-snap dissonance + Rule #6 tween-only-while-playing honesty).
- Architecture.md updates made: Viewer3D contract (`cameraMode` + follow `target` branch + `nextFrame`/
  `playing` threading), Scene contract (next-pose Map + per-box tween props), BBox3D contract (useFrame
  pose tween + clock), page.tsx description (`cameraMode`, `nextFrame`), Timeline contract (Follow
  toggle), `lib/geometry/` folder listing (`interpolation.ts` + `selectFollowTarget`), Separation of
  Concerns (`lib/geometry` interpolation), a new "Camera mode + inter-frame tween (F2-D)" subsection.
- domain-glossary.md terms added/updated: `tween / lerp / slerp` (deferred → shipped), new
  **Camera Follow (look-at target tracking)** entry.

<!-- KO (move to a localized file)
## F2-D — 모션·카메라 마감 (계획, F2-C 이후)
F2-C 추적 위에 얹는 "보이는 매끄러움" 2종. 새 데이터/새 화면이 아니라 기존 자동재생을 더 부드럽게 보이게.
둘 다 같은 간극(씬은 ~60fps로 그려지지만 키프레임은 ~2Hz)을 `useFrame` 시간보간으로 메움.
독립 출시 가능한 2개 서브로 분리, 권장 순서 D-1 → D-2(D-1이 더 작고 안전·정직성 이슈 없음).

[기획 확정 — 재논의 금지]
- 둘 다 구현. 카메라 추적은 **옵트인 모드**, F2-C 고정 카메라가 **기본값이자 폴백**(고정 모드를 남기는 게
  더 싸다 — 추적의 까다로운 엣지 "선택 없음/객체 사라짐"이 이미 만든 고정 동작으로 폴백). 교체보다 저위험.
- tween은 박스만. 점구름은 키프레임 스냅 유지(박스는 미끄럽고 점은 튀는 부조화 수용).

- F2-D-1 카메라 추적(토글): OrbitControls의 target(바라보는 중심점)만 선택 박스로 옮김 → 3인칭·orbit 유지
  (1인칭 아님). 선택 없으면 고정으로 폴백. Rule #2(단일 selectedObjectId) 유지. 열린 결정: 트리거(토글
  버튼[권장] vs 자동), target 스냅 vs 시간 lerp, 모드 지속/기본값. UI라 렌더 검증, 순수 헬퍼 생기면 테스트.
- F2-D-2 박스 tween: lerp(위치)+slerp(회전)를 lib/geometry 순수 함수로(Rule #3) + `useFrame` clock(t 0→1,
  AUTOPLAY_INTERVAL_MS 동기). BBox3D는 instance id keying으로 이미 유지됨(이음새). LiDAR는 스냅. 열린 결정:
  정직성(Rule #6 — 보간 사이값은 측정 아님; 재생 중에만 tween 등) **출시 전 명시 결정**, 등장/소멸 처리,
  스크럽/일시정지 시 t clamp, 전체 vs 선택만. lerp/slerp 유닛 테스트 + 렌더 검증.
-->

### F2-A — completion record (UI integration session)
- Files **added**: `lib/selectors/distance-filter.ts` (+`.test.ts`),
  `lib/geometry/camera-framing.ts` (+`.test.ts`), `lib/ui/distance.ts`,
  `components/filters/DistanceSlider.tsx`.
- Files **changed**: `lib/selectors/visible-detections.ts` (+`selectVisibleDetectionIds3D`),
  `lib/selectors/index.ts` + `lib/geometry/index.ts` (barrels), `lib/geometry/frame-enricher.ts`
  (`source:'coco-estimated'`), `lib/nuscenes/parser.ts` (CATEGORY_MAP +truck/bus/motorcycle) +
  `parser.test.ts`, `lib/ui/class-colors.ts` (+3 colors), `store/viewer-store.ts` (`maxDistance` +
  `setMaxDistance`) + `viewer-store.test.ts`, `components/header/Header.tsx` (+`index.ts`, switcher +
  badge), `components/filters/Filters.tsx` (slider swap), `components/viewer-3d/BBox3D.tsx`
  (rotation), `Viewer3D.tsx` + `Scene.tsx` (per-dataset camera framing + fog), `app/page.tsx`
  (dataset load/switch/reset, distance + 2D/3D visible-id wiring).
- Suite total: **147 → 166 passing** (15 files). New pure-logic tests: distance-filter (10),
  camera-framing (5), store maxDistance (3), parser mapping (2 added). UI = no tests (Testing Policy),
  render-verified via Playwright.
- Edge cases (Edge_F#2.md): Case 2 (visible-id set must be 3D-based or 3D-only boxes vanish),
  Case 3 (COCO-tuned camera + fog hid the nuScenes cloud → per-dataset framing, found by rendering).
- Architecture.md updates: Store Schema (`maxDistance`/`setMaxDistance` + validation row), nuScenes
  Integration status → F2-A done, BBox3D contract (rotation), Viewer3D/Scene contract (per-dataset
  camera framing + fog), selectors (distance filter + 3D visible-id), Header contract (switcher +
  badge), Filters `filterMode`, folder structure (new files), Separation-of-Concerns (camera-framing).
- domain-glossary.md terms added: none new (quaternion / projection / coordinate frames already
  defined in the F2 lib-core session; distance filter + camera framing are UI mechanics, not domain
  terms).

### F2-B — completion record (LiDAR point cloud session)
- Files **changed**: `scripts/prep_nuscenes.py` (LIDAR_TOP join + `.pcd.bin` decode + voxel-grid
  decimate + inline `lidar` payload; compact JSON dump), `lib/geometry/transforms.ts`
  (+`sensorToGlobal`) + `transforms.test.ts` + `lib/geometry/index.ts` (barrel),
  `lib/nuscenes/types.ts` (+`NuScenesLidar` / `NuScenesLidarCalibratedSensor`, `lidar?` on the frame),
  `lib/nuscenes/parser.ts` (build aligned `pointCloud` + `isLidar` guard) + `parser.test.ts`,
  `lib/types/index.ts` (`Point3D.detectionId?` optional), `lib/selectors/visible-detections.ts`
  (+`selectVisiblePoints`) + `visible-detections.test.ts` + `lib/selectors/index.ts` (barrel),
  `components/viewer-3d/PointCloud.tsx` (filter via `selectVisiblePoints`). Regenerated
  `public/sample-data/nuscenes/nuscenes.json` (scene-0916, +~6.5k pts/frame, ~1.4 MB).
- Suite total: **166 → 179 passing** (13 new pure-logic tests: transforms 4, parser 5, selectors 4).
  UI = no tests (Testing Policy), render-verified via Playwright.
- Edge cases (Edge_F#2.md): Case 4 (alignment routes sensor→global→cam-ego; verified by the
  sensor-centred LiDAR rings; voxel decimation in the sensor frame is subsampling, not a Rule #3
  coordinate transform).
- Architecture.md updates: nuScenes Integration status → F2-B done; prepped-JSON schema (`lidar`
  fields); `sensorToGlobal` in the transform pipeline; `Point3D.detectionId?` optional + Core Data
  Types; PointCloud contract (real LiDAR + `selectVisiblePoints`); Data Flow (nuScenes pointCloud);
  selectors (`selectVisiblePoints`); Separation-of-Concerns (`scripts/` decode+decimate).
- domain-glossary.md terms added: `.pcd.bin` (LiDAR sweep binary), Decimation, Voxel Grid Downsampling;
  LiDAR / Point Cloud entries updated (real measured points now exist on nuScenes frames).

### F2-C — completion record (sequence + tracking + autoplay session)
- Files **added**: `lib/sequence/autoplay.ts` (`nextFrameIndex` + `AUTOPLAY_INTERVAL_MS`) +
  `autoplay.test.ts` (8) + `lib/sequence/index.ts` (barrel).
- Files **changed**: `app/page.tsx` (`tracksAcrossFrames` flag; dataset-aware `handleSelectFrame` —
  keep selection on nuScenes / clear on COCO; `isPlaying` state + `setInterval` autoplay effect using
  `nextFrameIndex` + `getState()`; dataset-aware `Viewer3D` key; stop autoplay on dataset switch;
  Timeline `isPlaying`/`onTogglePlay` wiring), `components/viewer-3d/Viewer3D.tsx` (freeze initial
  `frameBoxesForCamera` to the mount frame via `useRef`+`useMemo` so the persistent nuScenes camera's
  `target` doesn't re-aim per frame; camera-follow extension comment), `components/timeline/Timeline.tsx`
  (optional play/pause button), `components/viewer-3d/Scene.tsx` (box-tween extension comment on the
  stable-key map), `tests/integration/frame-switch.test.ts` (parametrized by `tracksAcrossFrames`;
  +3 nuScenes-keep cases).
- Suite total: **179 → 190 passing** (11 new: `nextFrameIndex` 8, frame-switch nuScenes 3). UI
  (autoplay timer / play button / camera stability) — no tests, render-verified via Playwright.
- Edge cases (Edge_F#2.md): Case 5 (dataset-aware selection persistence — inverse of Edge_#5 Case 6),
  Case 6 (camera remount-for-reset vs no-remount-for-stability).
- Architecture.md updates: nuScenes Integration status → F2-C done; Data Flow (autoplay timer +
  tracking); Viewer3D/Scene contract (dataset-aware key + frozen framing, stable-key tracking);
  Timeline contract (play/pause); page wiring (`tracksAcrossFrames`); folder structure (`lib/sequence/`);
  Separation of Concerns (`lib/sequence/`); extension seams (camera-follow, box-tween).
- domain-glossary.md terms added: `autoplay`, `tween / lerp / slerp` (track id / instance token
  already present, cross-linked).

### F2 (overall) — Done (F2-A + F2-B + F2-C)
- **What shipped:** COCO's *estimated* 3D is now joined by nuScenes *measured* 3D via a dataset
  switcher — measured 3D boxes (+ quaternion rotation) + projected 2D + 2D↔3D sync + distance filter
  + Estimated/Measured badge (F2-A); real decimated LiDAR_TOP point cloud aligned to the boxes (F2-B);
  cross-frame tracking (`instance` token survives frame switches) + autoplay + a stable camera (F2-C).
  COCO / Step 11 / F1 all stay live and unchanged.
- Files changed / added: see the F2-A, F2-B, F2-C completion records above (lib core
  `lib/geometry/{transforms,projection,camera-framing}` + `lib/nuscenes/{parser,types}` +
  `lib/selectors/distance-filter` + `lib/sequence/autoplay`; offline `scripts/prep_nuscenes.py`;
  sample data `public/sample-data/nuscenes/`; UI across Header/Filters/Timeline/Viewer3D/Scene/BBox3D
  + `app/page.tsx`).
- Suite total: **114 (pre-F2) → 147 → 166 → 179 → 190 passing.**
- Edge cases (Edge_F#2.md): Case 1 (3D box may have no 2D box), Case 2 (3D-based visible-id set),
  Case 3 (COCO camera/fog hid the cloud), Case 4 (LiDAR routes through GLOBAL), Case 5 (dataset-aware
  selection persistence), Case 6 (camera remount vs stability).
- Architecture.md updates made: "nuScenes Integration" section (F2-A/B/C status + transform pipeline
  + prepped schema), Core Data Types (`Frame.source`, `bbox3D.rotation?`, `Point3D.detectionId?`),
  Data Flow, Store Schema (`maxDistance`), all Viewer-3D contracts, Timeline contract, Header/Filters
  contracts, folder structure (`lib/nuscenes`, `lib/sequence`, `scripts/`), Separation of Concerns.
- domain-glossary.md terms added across F2: quaternion / projection / coordinate frames / `.pcd.bin` /
  decimation / voxel grid / track id / instance token / autoplay / tween-lerp-slerp.
- **Out of scope of the A/B/C core (intentionally):** multi-camera / 6-up, radar, additional scenes
  (swap via `--scene-index`), COCO tracking (unstable ids). Inter-frame tween + camera-follow were
  deferred here as clean seams and are now **planned as F2-D** (D-2 tween, D-1 camera-follow) — see
  the F2-D section above.

## F2-E — Hide the nuScenes confidence placeholder (Rule #6) ✅ Done (2026-10-25)
- **Goal:** stop presenting measured (human-labelled) nuScenes annotations as "100 %-confident AI
  detections". `lib/nuscenes/parser.ts` fills `confidence: 1.0` only because the `Detection` type
  requires a number; five UI surfaces rendered that placeholder as a real score — 2D bbox label
  `person 1.00`, 3D label pill `person 100%`, ObjectList gauge + `1.00`, SelectedObjectInfo `1.000`,
  and the histogram collapsing to one bar in the top bucket. Surfaced by the résumé/portfolio
  consistency review (the app lands on nuScenes, so it was the first number a reviewer saw).
- **Scope:** new pure selector `lib/selectors/frame-has-confidence.ts` — `frameHasConfidence(frame)`
  = `frame.source !== 'nuscenes-measured'` (absent `source` → true, legacy COCO) + 3 tests, exported
  from the barrel. UI: `Viewer2D` (label = class only), `BBoxLabel` (`confidence?` optional → percent
  omitted), `BBox3D` (`showConfidence` prop, default `true`), `Scene` (passes
  `frameHasConfidence(frame)`), `ObjectList` (gauge + number → "—"), `SelectedObjectInfo` (Confidence
  row → "—"), `AnalyticsPanel` (histogram → local `NoConfidenceNote`, same section slot so no reflow).
  Parser, sample data, store, and the whole COCO path untouched.
- **Done when:** nuScenes shows no confidence number on any surface; COCO unchanged. ✅
- **Tests:** 203 → **206 passing** (+3 `frameHasConfidence`). `tsc --noEmit` 0 errors. UI
  render-verified with Playwright, not unit-tested (Testing Policy): nuScenes → 2D labels `person`,
  3D pill `person`, list `—`, panel `—`, note shown; COCO → `car 0.35`, `person 85%`, `0.85`,
  `0.849`, histogram drawn.
- **Decisions:** (1) keyed on `Frame.source` (provenance — the same flag as the Estimated/Measured
  badge), not on the dataset id, so any future measured dataset inherits the rule. (2) The data stays
  `1.0` and the parser test "measures (not fakes) confidence as 1.0" still holds — this is a display
  rule, the same shape as `Filters` swapping the confidence slider for the distance slider. (3) "—"
  rather than removing rows, for consistency with the 2D/3D bbox "—" rows (Edge_F#2 Case 1).
- **Edge refs:** Edge_F#2 Case 9.

<!-- KO (move to a localized file)
## F2-E — nuScenes confidence 자리 채움 값 숨김 (Rule #6) ✅ 완료 (2026-10-25)
- 목표: 사람이 라벨링한 nuScenes 어노테이션을 "100% 확신하는 AI 탐지"처럼 보이지 않게. 파서는 타입이
  숫자를 요구해서 `confidence: 1.0`을 채울 뿐인데, 2D 라벨 `person 1.00`·3D 라벨 `person 100%`·객체 리스트
  게이지+`1.00`·선택 패널 `1.000`·히스토그램(마지막 구간 막대 하나) 다섯 곳이 이를 실제 점수처럼 그렸다.
  이력서·포트폴리오 정합성 검토에서 발견(앱이 nuScenes로 진입하므로 검토자가 가장 먼저 보는 숫자).
- 범위: 순수 셀렉터 `frameHasConfidence(frame)` (= `source !== 'nuscenes-measured'`, source 없으면 true)
  + 테스트 3개. UI 5곳은 "—" / 클래스만 / 안내문("Measured annotations · no confidence scores")으로 대체.
  파서·데이터·스토어·COCO 경로는 그대로.
- 테스트 203 → 206. Playwright 렌더 검증 완료.
- 결정: 데이터셋 id가 아니라 출처 플래그(`Frame.source`) 기준. 데이터는 1.0 유지(표시 규칙일 뿐). 행 삭제
  대신 "—"로 통일(2D/3D bbox "—" 행과 동일).
- Edge refs: Edge_F#2 Case 9.
-->

<!-- KO (move to a localized file)
## F2 — nuScenes 실측 3D 통합 (계획)
COCO의 "추정 3D"를 nuScenes "실측 3D"로 교체 — 단 COCO를 대체하지 않고 **데이터셋 토글로 공존**
(Step 11 YOLO/confidence/히스토그램 작업 보존). 약점("3D는 추정")을 nuScenes 프레임에서 제거.

[기획에서 확정 — 재논의 금지]
- nuScenes엔 KITTI Level 1 같은 무변환 경로가 **없다**: 어노테이션이 global 좌표라 박스만 그려도
  global→ego 변환 + 축관례가 필요.
- nuScenes 코어엔 **2D 박스가 없다**: 3D 전용. 2D↔3D 동기화를 위해 lib/에서 3D→2D **투영**.
  2D·3D가 같은 instance에서 나오므로 id 동일(Rule #1) 보존.

[잠긴 결정 — AskUserQuestion]
- A. 첫 슬라이스 = F2-A만(박스 2D투영+3D+동기화). 점구름(F2-B)·시퀀스(F2-C) 제외.
- B. 오프라인 prep 스크립트 → 정적 JSON(원시 행렬 포함). 좌표변환은 lib/ TS + Vitest(Rule #3). 런타임 백엔드 X.
- C. 거리(z) 필터 추가, confidence는 COCO용 유지(nuScenes에선 no-op). 가짜 confidence 금지(Rule #6).
- D. rotation = 옵셔널 쿼터니언 [x,y,z,w]. 없으면 회전 없음(기존 COCO/F1/테스트 안 깨짐).
- (기본값) COCO와 공존(토글), Rule #6은 source 플래그('estimated'/'measured' 배지)로 정신 보존.

[Rule 상호작용] #1 보존(instance 기반 공유 id), #3 변환은 lib/, #6 source로 스코핑, #7 무관(별도 파서).

- F2-A: 실측 3D박스(+회전) + 투영 2D박스 + 동기화 + 거리필터 + 배지. 점구름 빈 배열.
  테스트(필수): transforms / projection / distance-filter / nuscenes parser 순수 로직. UI는 테스트 없음.
- F2-B: 실측 LiDAR 점구름(sensor→ego + 오프라인 decimation). F1-A 깊이색이 진짜 깊이를 보임.
- F2-C: 시퀀스 + tracking(instance token → 프레임 간 id) + 자동재생. Step 9.5 tween 제외 재검토 가능.
-->

---

## F3 — No-scroll Workspace Layout ✅ Done (2026-11-25; F3-A + F3-B + F3-C + F3-D)
- **Design doc:** `docs/plan-feature/F3_workspace_layout.md` (provisionally approved: build the
  recommended options for all 9 decisions, adjust after seeing them). Captures + mockup:
  `docs/plan-feature/assets/F3/` (before / mockup / after, timestamped KST).
- **Goal:** work on one screen without page scrolling — object list, 3D view, camera image, details
  and timeline visible together — and fix the 7 defects found in the 2026-11-25 render (design doc §2).
- **Scope:**
  - **Mockup first (decision 9).** Static HTML at real colours and sizes (Tailwind 3.4.3, same as the
    app), 1440×900 and 1280×720, beside captures of the current app. The 3D pane was the real 3D view
    re-rendered at the mockup's cell size; the camera pane was the app's own 2D SVG. The user approved
    the direction and 4 extra proposals (below).
  - **F3-A — frame.** New `components/workspace/WorkspaceShell.tsx` (zones only, no state); `page.tsx`
    renders loading / error / empty / loaded inside it; `Viewer2D` / `Viewer3D` fill their cell
    (`aspect-[4/3]` removed); camera cell ratio per dataset (`cameraAspect`: nuScenes 16:9, COCO 4:3);
    `ObjectList` / `AnalyticsPanel` fill their cell; Header and Filters became flush bars; Timeline
    became one 84px row (Play / Reset / Follow on the left).
  - **F3-B — one counting basis (decision 4).** `selectClassCounts` counts `detections3D`;
    `ObjectList` lists every 3D box (visible set = 3D set) with an in-camera icon and the distance from
    the ego vehicle on measured frames; Timeline badges count 3D boxes.
  - **F3-C — small fixes.** `lib/ui/display-id.ts` (6-char display id, decision 7); histogram tick
    labels moved out of the stretched SVG (fixed 10px); HintBox text in English (decision 8).
  - **F3-D — one panel look.** New `components/workspace/Panel.tsx` (`PANEL_CLASS`,
    `SECTION_TITLE_CLASS`, `PanelTitle`, `PanelHeader`, `ViewerLabel`) used by every pane; real border
    instead of `ring-inset`; 32px title rows on data panels, corner tags on viewers (text from
    `Frame.source`, Rule #6); 32px list rows; class-name column widened in `ClassCountBar`.
- **Done when (design doc §8) — all met, render-verified with Playwright:**
  - No page scroll at 1440×900 and 1280×720 (also 1536×700 / 1536×730 / 1280×700) for nuScenes and
    COCO, with a selection and during autoplay. 390×844 stacks and scrolls.
  - Selecting in the list never moves the page (list `scrollTop` 606, page `scrollY` 0).
  - 7 zones visible; 3D is the largest (736×708 at 1440×900).
  - Loading skeleton and loaded page: all five pane rectangles identical.
  - 2D ↔ 3D ↔ list sync; deselect on 3D empty space, 2D background, COCO pillar-box band; nuScenes
    camera holds across frame switch + autoplay; COCO camera resets on frame switch; the 3D canvas
    follows window resizes and is the same element after 5 resizes (not remounted).
  - Header = list = class-count sum = timeline badge (frame 1: 40, frame 7: 66).
  - Tests **206 → 213** (`selectClassCounts` +2, `displayId` +5). `tsc --noEmit` 0 errors.
- **Changes from the plan, and why:**
  1. **Flush top bars and the one-row timeline moved from F3-D into F3-A.** Their heights decide the
     grid rows; fixing them in A was needed for the loading skeleton and the loaded page to share the
     same pane positions.
  2. **List shows distance (m) instead of "—" on measured frames.** Not in the design doc; proposed in
     the mockup and approved by the user. Uses `detectionDistance`, the distance filter's own function,
     so the two can never disagree. Added in F3-B (the step that rewrote the list).
  3. **Viewers got corner tags instead of title rows; top bars are flush bars, not cards; the timeline
     is one row (84px instead of the ~112px estimate).** Mockup proposals, approved by the user.
  4. **F3-B gave the list's id cell a temporary truncate** so class names stayed visible until F3-C
     shortened the ids (the full 32-char id had pushed the class name out of the 272px column in A).
  5. **Bug found and fixed in F3-A:** the COCO camera cell grew to 400×600 on a portrait photo
     (`aspect-ratio` box sized by its content). Fixed with `min-h-0 overflow-hidden` (Edge_F#3 Case 1).
  6. **3D empty space above the scene at 1440×900 — left as is (user decision).** The design doc's
     risk §11 allowed adjusting the camera init. The user's laptop viewport (~1536×700) gives a wide,
     short 3D cell where the gap does not appear (Edge_F#3 Case 3).
  7. **Next.js dev indicator over the Play button — left as is (user decision; dev server only)**
     (Edge_F#3 Case 2).
- **Decisions kept from the design doc:** camera image top-right (cost: 510×287 → 400×225 at
  1440×900 and 360×203 at 1280×720 — half the area at 1280); filters in a bar under the header;
  narrow screens stack (< 1024px); no resizable panels; no Server Component data loading (decision
  6 — still unmeasured; measure load time first, as a separate item); English UI.
- **Not done / open:**
  - **COCO mode — keep or retire: on hold.** F3 left it functionally unchanged inside the new layout
    (estimated 3D, confidence slider, 4:3 camera cell). Asked after F3; the user kept it on hold
    (2026-11-25).
  - Camera image size for review work is judged in F4 (decision 5).
  - GPU memory during resize was not measured (canvas identity was).
- **Edge refs:** Edge_F#3 Cases 1–3.

<!-- KO (move to a localized file)
## F3 — 스크롤 없는 작업 화면 ✅ 완료 (2026-11-25; F3-A + B + C + D)
- 설계 문서: `docs/plan-feature/F3_workspace_layout.md`(임시 승인: 결정 9개 모두 추천안으로 만들고 보면서 조정).
  시안과 캡처: `docs/plan-feature/assets/F3/`(전 / 시안 / 후, 한국 시간 표시).
- 목표: 페이지 스크롤 없이 목록, 3D 뷰, 카메라 이미지, 정보 패널, 타임라인을 한 화면에서 보며 작업. 2026-11-25
  캡처에서 찾은 문제 7가지 해결.
- 범위:
  - 시안 먼저(결정 9): 실제 색·크기의 정적 HTML, 1440×900·1280×720, 지금 화면 캡처와 비교. 3D 칸은 실제 3D 화면을
    시안 칸 크기로 다시 그린 캡처, 카메라 칸은 앱의 2D SVG 그대로. 사용자가 방향과 추가 제안 4개를 승인.
  - F3-A 화면 틀: `WorkspaceShell`(자리만 정의, 상태 없음). 로딩·오류·빈 데이터도 틀 안에. 두 뷰어는 칸을 채움.
    카메라 칸 비율은 데이터셋별(nuScenes 16:9, COCO 4:3). 상단 바·필터 바는 붙은 막대, 타임라인은 84px 한 줄.
  - F3-B 개수 기준 통일(결정 4): 클래스 집계·목록·타임라인 배지 모두 3D 박스 기준. 목록에 카메라 아이콘과 거리.
  - F3-C: ID 6자리(`lib/ui/display-id.ts`), 차트 축 글자 10px 고정, 3D 조작 안내 영어.
  - F3-D: `Panel.tsx`로 패널 모양 한 규칙(배경, 1px 테두리, 모서리, 32px 제목 줄, 뷰어 이름표).
- 완료 기준(설계 문서 8장): 모두 충족, Playwright 캡처로 확인. 1440×900·1280×720(그리고 1536×700 등)에서 스크롤
  없음, 목록 선택 시 페이지 고정, 로딩 전후 칸 위치 같음, 선택 동기화·해제, 카메라 유지(nuScenes)·초기화(COCO),
  창 크기 변경 5번에도 같은 3D 캔버스, 개수 일치(프레임 1: 40, 프레임 7: 66). 테스트 206 → 213, tsc 오류 0.
- 계획과 달라진 점과 이유:
  1. 붙은 상단 바와 한 줄 타임라인을 F3-D에서 F3-A로 당김. 이 높이들이 칸 높이를 정해서, 로딩 전후 위치를 맞추려면
     A에서 확정해야 했다.
  2. 목록 숫자 칸을 "—" 대신 거리(m)로. 설계 문서에 없던 시안 제안, 사용자 승인. 거리 필터와 같은 함수 사용.
  3. 뷰어는 제목 줄 대신 모서리 이름표, 상단은 카드 대신 붙은 막대, 타임라인 한 줄(예상 112px → 84px). 시안 제안, 승인.
  4. F3-B에서 ID 칸에 임시 말줄임. A에서 32자 ID가 클래스 이름을 밀어낸 문제를 C 전까지 막기 위해.
  5. F3-A에서 버그 발견·수정: 세로 COCO 사진에서 카메라 칸이 400×600으로 커짐. `min-h-0 overflow-hidden`(Edge_F#3 Case 1).
  6. 1440×900에서 3D 위쪽 빈 공간은 그대로 둠(사용자 결정). 사용자 노트북 창(~1536×700)에서는 생기지 않음(Case 3).
  7. Next.js 개발 표시 "N"이 Play 버튼을 가림. 개발 서버에서만 보여 그대로 둠(사용자 결정, Case 2).
- 설계대로 유지: 카메라 오른쪽 위(대가: 510×287 → 400×225, 1280에서는 360×203으로 넓이 절반), 필터는 헤더 아래,
  1024px 미만은 세로 쌓기, 패널 크기 조절 없음, 서버 컴포넌트 전환 안 함(결정 6, 로딩 시간을 먼저 재야 함), 영어 UI.
- 남은 것: **COCO 모드를 남길지는 보류**(F3에서 기능 변화 없이 새 화면 안에 둠. F3 종료 후 다시 물었고 보류 유지). 카메라 이미지가 검수에
  충분한지는 F4에서 판단. 창 크기 변경 시 GPU 메모리는 재지 않음(캔버스가 같은 요소인지만 확인).
- Edge refs: Edge_F#3 Case 1~3.
-->

---

## F4 — 3D Box Review ✅ Done (2026-11-25; F4-A … F4-F)
- **Design doc:** `docs/plan-feature/F4_box_review.md` (provisionally approved: decision 1 chosen by
  the user, decisions 2–16 built as recommended and adjusted from captures). Mockup + per-step
  captures: `docs/plan-feature/assets/F4/` (`compare.html`, `steps.html`).
- **Goal:** turn the read-only nuScenes view into a review tool — approve / reject / mark unsure each
  measured 3D box, record why, resume later, export the result.
- **Scope (as built):**
  - **F4-A — data + logic (no visual change).** `scripts/prep_nuscenes.py` copies three more raw
    values per box (`annotationToken`, `numLidarPts`, `visibility`; prepped format 1.0 → 1.1) and
    `nuscenes.json` was regenerated (verified identical apart from the new fields, LiDAR arrays and
    images included). Parser carries them as optional `Detection3D.annotation`. New `lib/review/`
    (records, progress, queue, export, stored-data validation) and `store/review-store.ts`
    (persisted).
  - **F4-B — verdict UI.** `ReviewControls` pinned above the details scroll area (the panel is titled
    "Review" on nuScenes), reject reasons + note, verdict icon + LiDAR evidence bars per list row,
    overall progress in the top bar, "reviewed/total" timeline badges; verdicts survive a reload.
  - **F4-C — queue + shortcuts.** List order (scene / fewest LiDAR points / in camera first), J K,
    A R U, C, 1–6, N; auto-advance after Approve / Unsure; filtered-out boxes skipped.
  - **F4-D — camera zoom + evidence.** Full / Zoom (Z): the camera cell crops to the selected box and
    draws the projected 3D box (12 edges, front face marked); notice for boxes outside the camera;
    evidence strip (LiDAR points, visibility, in camera) above the buttons.
  - **F4-E — export + reset.** JSON / CSV download built by pure functions; two-click reset;
    "Not saved" when browser storage fails.
  - **F4-F — practice mode.** Seeded, deliberate box errors on a copy of the raw data + scoring
    (found / missed / false alarms); own review scope; labelled "Practice · labels modified".
  - **Edge-case review** after F4-F (the user's request): five more fixes, see below.
- **Done when (design doc §8) — all met, verified by driving the real app with Playwright**
  (mouse flow 40 checks, keyboard 37, zoom / evidence 35, export / storage 31, practice 31, edge
  re-check 17, outdated-script regression 11):
  - Verdicts update list, top bar and timeline at once; the same object is reviewed per frame.
  - Reasons (several per box) and note; everything is restored after a reload; reset clears only the
    current scope; storage full / blocked → app keeps working and says "Not saved".
  - A whole frame can be reviewed with the keyboard alone; typing in the note never triggers a
    shortcut; no verdict during playback; filtered-out boxes are skipped.
  - Zoom shows the projected 3D box; a box outside the camera shows the notice; weak evidence
    (≤ 4 points) is marked in the list and the strip.
  - Exported summary equals the on-screen progress.
  - Practice: never "Measured" on screen; same seed → same errors; practice verdicts never mix with
    the real ones; score matches the verdicts.
  - Unchanged: no page scroll at 1536×700 / 1440×900 / 1280×720 (and 1024 / 1100 after the edge
    fix) including the rejected state; 2D ↔ 3D ↔ list sync on one `selectedObjectId`; deselect on
    empty space; nuScenes camera persistence (canvas never remounted by review actions); COCO renders
    as after F3.
  - Tests **213 → 386** (`lib/review` 132, `review-store` 19, parser +5 +1, projection +8,
    camera-zoom 8). `tsc --noEmit` 0 errors. Production build passes.
- **Changes from the plan, and why:**
  1. **A third verdict, "unsure", and the practice mode** were not in the HANDOFF outline; both were
     settled in the design doc (practice: the user's choice for "almost nothing to review"; unsure:
     about two thirds of the boxes are outside the single camera, so without it the reviewer must
     guess or can never finish a frame).
  2. **`visibility` is exported as nuScenes' own level names** (`v0-40` …), not 1–4 — the script's
     rule is "copy raw values".
  3. **A safe-storage wrapper around `persist`.** Reading zustand's source showed a failed `setItem`
     escapes from `set()` and that a blocked `localStorage` leaves the store without its `persist`
     API (Edge_F#4 Case 2). The design doc had this as "to verify".
  4. **The note is kept for "unsure" too** (a place to say why it could not be judged); approving
     clears reasons and note.
  5. **Evidence moved from rows inside "Selected" to a strip above the buttons.** At 1536×700 a
     rejected box left one line of "Selected" visible; the facts needed for the decision now never
     scroll away. Consequently the **Confidence row was NOT removed** — F2-E's display is untouched.
  6. **The projected 3D box is drawn only when zoomed.** In the full view the box is ~14×24 px and
     the lines merge; the full view stays exactly as before.
  7. **Zoom is on by default** (not specified in the design).
  8. **Buttons drop focus after a mouse click; an open Export menu blocks shortcuts; CSV gets a BOM
     at download** — found while building (a verdict moves the selection, so Space would re-fire it
     on the next box; Excel garbles UTF-8 without a BOM).
  9. **Practice errors are placed by camera visibility** (≥ half in camera, class errors only in
     camera, heading errors only on long boxes). The first version put 2 of 13 errors in the camera —
     most were undiscoverable in the thinned 3D view. Costs one extra parse when entering practice
     (~0.55 s to switch, measured).
  10. **N follows the filters** (design: "next frame with unreviewed boxes"). Without it N bounced
      between frames whose remaining boxes were hidden, and the panel claimed "Every box is reviewed"
      (Edge_F#4 Case 6).
  11. **Not in the design, from the edge-case review:** cross-tab sync through the `storage` event
      (Case 4), shortcuts under a Korean input method via `event.code` (Case 5), "Not saved" clears
      after a successful save (Case 7), top-bar width budget below 1280px (Case 3).
  12. **A pre-existing list-scroll bug was fixed** because J / K depend on it (Case 1).
  13. **An optimisation was tried and reverted.** Memoising `Viewer3D` looked justified on the dev
      server (~110 ms per keystroke in the note); the production-build CPU profile showed ~2 ms of
      application JS per keystroke. No measurement, no change (HANDOFF 3.7).
- **Decisions kept from the design doc:** review key = (frame id, object id), box token only in the
  export; reasons multi-select and optional; separate persisted store with `skipHydration`; queue =
  filtered boxes, progress denominator = all boxes; Reject stays / Approve advances / frame never
  changes by itself; all boxes reviewable (not only in-camera); export = reviewed boxes + summary;
  COCO has no review UI; the 3D view is unchanged (no verdict colours, no auto-focus).
- **Not done / open:**
  - **three.js idle cost on nuScenes — found, not caused by F4, deferred.** Production CPU profile:
    ~0.4–0.55 s of JS per second in shader-program bookkeeping at idle (COCO ~0.05 s). A separate
    measured item (roadmap: tech upgrades are trigger-based); should be done before F7 grows the
    scene.
  - **Loader reports a JSON parse error on an HTTP failure** (no `response.ok` check) — pre-F4, a
    one-line `fix:`; left out of this feature by the user's decision to wrap up first.
  - At 1536×700 the practice score and "Selected" need scrolling inside the panel while a box is
    rejected. Accepted.
  - 3D inspection is manual (Follow + wheel). Revisit if review proves awkward (design decision 15).
  - Measurements were taken in headless software GL; frame rate on the user's laptop not measured.
  - COCO mode: still on hold (unchanged by F4).
- **Edge refs:** Edge_F#4 Cases 1–7 + "measured and not changed" + "found, deferred".

<!-- KO (move to a localized file)
## F4 — 3D 박스 검수 ✅ 완료 (2026-11-25; F4-A ~ F4-F)
- 설계 문서: `docs/plan-feature/F4_box_review.md`(임시 승인: 결정 1은 사용자가 선택, 결정 2~16은 추천안으로 만들고
  캡처를 보며 조정). 시안과 단계별 캡처: `docs/plan-feature/assets/F4/`(`compare.html`, `steps.html`).
- 목표: 읽기 전용이던 nuScenes 화면을 검수 도구로. 실측 3D 박스를 승인 / 반려 / 판단 불가로 판정하고, 사유를 남기고,
  이어서 하고, 결과를 내보낸다.
- 범위(만든 것):
  - F4-A 데이터와 로직(화면 변화 없음): 준비 스크립트가 박스마다 값 3개(박스 고유 ID, LiDAR 점 개수, 가려짐 단계)를
    더 복사(포맷 1.1). `nuscenes.json` 재생성(새 값 외에는 이전과 같음을 확인). `lib/review/`와 저장되는 `review-store`.
  - F4-B 판정 화면: 정보 패널 맨 위에 고정된 버튼, 사유와 메모, 목록 행의 상태 아이콘과 LiDAR 막대, 상단 진행률,
    타임라인 배지. 새로고침 후에도 유지.
  - F4-C 대기열과 단축키: 정렬 3가지, J K, A R U, C, 1~6, N. 승인·판단 불가 뒤 자동 이동. 필터로 가려진 박스는 건너뜀.
  - F4-D 카메라 확대와 근거: Full / Zoom(Z), 투영한 3D 박스(모서리 12개, 앞면 표시), 카메라 밖 안내, 버튼 위 근거 한 줄.
  - F4-E 내보내기와 초기화: JSON / CSV, 두 번 눌러 초기화, 저장 실패 시 "Not saved".
  - F4-F 연습 모드: 시드로 정해진 변형 + 채점. 기록은 별도 범위, 화면에는 "Practice · labels modified".
  - F4-F 뒤 엣지 케이스 검증(사용자 요청): 수정 5건 추가.
- 완료 기준(설계 문서 8장): 모두 충족. 실제 앱을 Playwright로 조작해 확인(마우스 40, 키보드 37, 확대·근거 35,
  내보내기·저장 31, 연습 31, 엣지 재확인 17, 회귀 11항목). 테스트 213 → 386개, tsc 오류 0개, 배포용 빌드 성공.
- 계획과 달라진 점과 이유:
  1. "판단 불가" 판정과 연습 모드는 HANDOFF 개요에 없던 것. 설계 단계에서 정함(연습 모드는 사용자 선택, 판단 불가는
     박스의 약 3분의 2가 카메라 밖이라 필요).
  2. 가려짐 단계는 1~4가 아니라 nuScenes의 이름 그대로 내보냄(스크립트 원칙: 원본 값 복사).
  3. `persist`를 감싸는 안전한 저장소 래퍼 추가. 저장 실패가 판정 동작을 죽일 수 있었음(Edge_F#4 Case 2).
  4. 메모는 판단 불가에서도 유지. 승인하면 사유와 메모가 지워짐.
  5. 근거 표시를 "Selected" 안이 아니라 버튼 위 한 줄로 옮김. 1536×700 반려 상태에서 가려지던 문제 때문.
     그래서 Confidence 줄은 빼지 않음(F2-E 표시 유지).
  6. 투영한 3D 박스는 확대했을 때만 그림. 전체 보기에서는 14×24px라 선이 뭉침.
  7. 확대가 기본값(설계에 정하지 않았던 것).
  8. 마우스로 누른 버튼은 포커스를 뺌, Export 메뉴가 열려 있으면 단축키 차단, CSV에 BOM 추가.
  9. 연습 모드의 오류를 카메라에 보이는지에 따라 배치(절반 이상은 카메라에 보이는 박스, 클래스 오류는 카메라에
     보이는 박스에만, 방향 오류는 긴 박스에만). 처음 구현은 13개 중 2개만 카메라에 보여 찾기 어려웠음.
  10. N이 필터를 따르게 함. 그렇지 않으면 프레임 사이를 오가고 "Every box is reviewed"라고 잘못 말함(Case 6).
  11. 엣지 검증에서 추가: 탭 간 동기화(Case 4), 한글 입력 상태의 단축키(Case 5), 저장 성공 시 "Not saved" 해제(Case 7),
      1280px 미만의 상단 바 폭(Case 3).
  12. 기존 목록 스크롤 버그를 고침. J / K가 여기에 의존(Case 1).
  13. 최적화 하나를 넣었다가 되돌림. 개발 서버에서는 글자당 110ms였지만 배포용 빌드에서는 약 2ms.
- 설계대로 유지: 키는 (프레임 ID, 객체 ID), 사유는 여러 개·선택 사항, 별도 저장 store, 대기열은 필터 통과 박스·진행률
  분모는 전체, 반려는 머묾·승인은 이동·프레임은 자동으로 안 넘어감, 모든 박스가 검수 대상, 내보내기는 검수한 박스 + 요약,
  COCO에는 검수 UI 없음, 3D 뷰는 그대로.
- 남은 것:
  - nuScenes에서 three.js가 가만히 있어도 쓰는 비용(F4가 만든 것이 아님, 보류). 배포용 빌드 기준 1초에 0.4~0.55초의
    JS 시간(COCO는 약 0.05초). 별도의 측정 항목으로, F7 전에 다룰 것.
  - 데이터 요청 실패 시 오류 문구가 JSON 해석 오류로 나옴(F4 이전부터, 한 줄짜리 `fix:`). 사용자 결정으로 이번에는 넣지 않음.
  - 1536×700에서 반려 상태일 때 연습 채점 칸과 "Selected"는 패널 안에서 스크롤해야 보임(수용).
  - 3D에서 자세히 보려면 직접 확대해야 함(결정 15). 써 보고 불편하면 다시 본다.
  - 측정은 GPU 없는 환경에서 했음. 사용자 노트북에서의 프레임 수는 재지 않음.
  - COCO 모드: 계속 보류.
- Edge refs: Edge_F#4 Case 1~7, "측정하고 바꾸지 않은 것", "발견했으나 보류".
-->

---

## F5 — Camera Detection Evaluation ✅ Done (2026-11-26; F5-0, F5-A … F5-D)
- **Design doc:** `docs/plan-feature/F5_camera_detection_eval.md` (provisionally approved: decision 1
  — a Review | Evaluate mode — chosen by the user from mockups, decisions 2–13 built as recommended
  and adjusted from captures). Mockups + per-step captures: `docs/plan-feature/assets/F5/`
  (`compare.html`, `steps.html`).
- **Goal:** score a 2D camera detector (YOLOv8n, run offline) against the nuScenes labels on the
  camera image, and show **where in 3D** the missed objects are and how recall changes with distance.
  The second pillar of the roadmap ("does the model get it right"), next to F4 ("is the label right").
- **Scope (as built):**
  - **F5-0 — loader fix (separate `fix:`).** `lib/data/fetch-json.ts`: an HTTP failure is reported as
    its status, not as a JSON parse error (the item deferred in F4).
  - **F5-A — data + logic (no visual change).** `scripts/predict_nuscenes.py` →
    `predictions.json` (428 predictions on the 10 CAM_FRONT photos, score ≥ 0.05, 32 KB; the model's
    raw output, nothing filtered). `lib/evaluation/`: types, parser, IoU, class map, matching,
    metrics — all pure.
  - **F5-B — mode + summary.** `Review | Evaluate` in the top bar; predictions loaded next to the
    dataset; `EvaluationPanel` (Precision / Recall with counts, this frame's outcomes, recall by
    distance and by class, notes); "Min score" slider; "N missed" timeline badges.
  - **F5-C — photo + list.** Camera cell draws labels dashed and model boxes solid in outcome
    colours (generic `overlay` input of `Viewer2D`); `ResultList`; false alarms selectable through
    the one `selectedObjectId`; pinned one-line explanation of the selected result; J / K / Z.
  - **F5-D — 3D + finish.** 3D boxes take their outcome colour (`boxColors`) with a legend; states
    of a missing / partial / malformed / late predictions file.
  - **Edge-case review** after F5-D: four more fixes, see below.
- **Done when (design doc §8) — all met, verified by driving the real app with Playwright** (F5-0 10
  checks, F5-B 59, F5-C 47, F5-D 33, edge review 26, regression of pre-F5 behaviour 30, plus a
  3D-click probe):
  - Evaluate mode shows Precision 88% / Recall 52%; 0.40 → 100% / 41%; the slider updates the top
    bar, panel, list, photo, 3D colours and timeline badges together.
  - Selecting a miss highlights its 3D box and zooms the photo on its label; clicking in the photo or
    the 3D view selects the same row (3D: 31 different boxes clicked — the 10 evaluated ones
    highlighted their row with the same outcome, the 21 outside the camera read "Not evaluated").
  - A false alarm highlights in the photo, nothing in 3D, and the panel gives the reason.
  - Labels never show a score (F2-E intact); only model boxes do. The "approx." legend is always on.
  - A label selection survives a mode or frame switch; a false-alarm selection is dropped.
  - Predictions request fails → review unaffected, evaluate mode says why. HTTP 500 on the dataset →
    the status is shown.
  - Evaluate is blocked in practice mode; COCO has no mode switch.
  - No page scroll and a one-line top bar at 1024 / 1100 / 1279 / 1280 in review, practice and
    evaluate, and at 1440×900, 1536×700, 1920×1080 in evaluate.
  - Unchanged: 2D ↔ 3D ↔ list sync on one `selectedObjectId`; deselect on empty space; the nuScenes
    canvas is never re-created (also not by mode switches, slider moves or recolouring — checked on
    the canvas element and by counting wire colours in the live three.js scene); the whole F4 review
    flow; COCO.
  - Tests **386 → 530** (`lib/evaluation` 139, `lib/data` 5). `tsc --noEmit` 0 errors. CI lint 0
    errors (19 pre-existing warnings). Production build passes. `predict_nuscenes.py` run twice →
    byte-identical file.
- **Changes from the plan, and why:**
  1. **Two numbers in the design doc's score-sweep table were wrong.** False alarms at min score 0.05
     / 0.10 are **243 / 104**, not 220 / 98 (precision 34% / 53%, not 37% / 54%). The planning probe
     dropped a prediction lying on *any* unscored label; the designed rule drops only one of the
     label's own class. Re-measured independently; the tests lock the corrected values. The default
     (0.25) and above were right. The design doc is left as written (Edge_F#5 Case 7).
  2. **F5-0 became a small helper with tests** (`fetchJson`) instead of a one-line change, because
     the predictions request needs the same check.
  3. **More modules in `lib/evaluation` than the design listed** (`evaluate`, `outcomes`, `list`,
     `describe`, `box-colors` next to the planned `overlay`): each piece of "what to show" that could
     be a pure function was made one, so the components only lay things out. The type contract
     between the overlay builder and `Viewer2D` lives in `lib/ui/image-overlay.ts`.
  4. **"No entry in the file" is distinct from "an empty entry"** (`evaluateFrames`): the first is
     not evaluated at all, the second is all misses. The design said "예측 없음, not 0"; the two-case
     split is the implementation of it.
  5. **Wording that does not blame the model.** "91 of 104 model boxes matched a label" (mockup:
     "were right"), "labelled objects" (mockup: "real objects"); the model name is shown as written
     in the file ("yolov8n").
  6. **The selected miss / false alarm also shows its "companion" box** — the box the explanation
     refers to, drawn in a neutral colour even when it is below the minimum score. Without it the
     sentence "closest model box: person 0.15" pointed at nothing on screen.
  7. **Outcome chips filter the list and the photo** (design: the list). Not the 3D view — it answers
     "where", and hiding by outcome would remove the context.
  8. **List rows drop the short id below 1400px** (full id in the tooltip): the mockup's truncated
     class names at 240px.
  9. **Panel density.** The frame row shows "not scored" as icon + number only, and paddings were
     tightened, so that at 1536×700 (275px-tall panel) all three distance bands stay visible under
     the pinned strip. Recall by class needs a scroll at that size (as the design predicted).
  10. **Not scored and not evaluated share one grey in the 3D view** (legend: "not evaluated"); the
      list and the panel tell them apart.
  11. **The list's scroll-into-view logic moved from `ObjectList` into a shared hook** (unchanged
      behaviour) — a file the design had not listed, touched because the result list needs the same,
      twice-fixed logic.
  12. **From the edge-case review (not in the design):** Reset in evaluate mode keeps review mode's
      distance filter (Case 1); the panel states the score actually in effect when the slider is
      below the file's minimum (Case 2); the selected row follows when the slider moves it (Case 3);
      the top bar's left group wraps on phone widths (Case 4).
  13. **Measured, not optimised.** Scoring all frames: 0.2–0.4 ms. A slider step: ≈ 105 ms in
      evaluate mode vs ≈ 80 ms for the distance slider, on an idle baseline of ≈ 48 ms (production
      build, software GL).
- **Decisions kept from the design doc:** mode as page-level view state; predictions outside `Frame`
  with ids `pred:<frame>:<index>`; IoU 0.3, same class, greedy by score; visibility 0–40% not
  scored; `yolov8n.pt` at 1280 px, file down to score 0.05, slider default 0.25; `frameHasConfidence`
  and `viewer-store` untouched (the slider is the existing `confidenceThreshold`); class chips never
  change a number; every percentage shown with its counts and "small sample"; `null` → "—"; no new
  shortcuts and no review writes in evaluate mode; practice and evaluate exclude each other; no new
  library.
- **Not done / open:**
  - **The numbers are a demonstration, not a result**: 10 frames, one camera, one scene, the smallest
    YOLO without fine-tuning. Do not quote them as model performance before F6 / F7.
  - **Bicycle racks** (HANDOFF "to verify"): none of the 10 rack boxes or 19 bicycle boxes is in
    CAM_FRONT, so no rule was needed or testable. Re-check with six cameras (F6).
  - **No human verdict on predictions, no export of evaluation results, no mAP / PR curve, no model
    comparison** — out of scope by design.
  - **three.js idle cost on nuScenes** — unchanged, still its own item (the user chose a separate
    session). It is the ≈ 48 ms baseline in the measurement above.
  - Visibility is nuScenes' six-camera figure; an object hidden only from the front camera may still
    be scored. Stated in the panel.
  - Measurements were taken in headless software GL; frame rate on the user's laptop not measured.
  - Windows shorter than ~700 px scroll 40 px (identical in review; pre-existing).
  - COCO mode: still on hold.
- **Edge refs:** Edge_F#5 Cases 1–7 + "measured and not changed" + "observed, accepted".

<!-- KO (move to a localized file)
## F5 — 카메라 탐지 평가 ✅ 완료 (2026-11-26; F5-0, F5-A ~ F5-D)
- 설계 문서: `docs/plan-feature/F5_camera_detection_eval.md`(임시 승인: 결정 1 "검수 / 평가 모드 전환"은 사용자가
  시안을 보고 선택, 결정 2~13은 추천안으로 만들고 캡처를 보며 조정). 시안과 단계별 캡처: `docs/plan-feature/assets/F5/`.
- 목표: 2D 카메라 탐지 모델(YOLOv8n, 미리 실행)을 카메라 사진 위에서 nuScenes 정답과 비교해 채점하고, 놓친 물체가
  **3D 공간의 어디에** 있는지와 거리에 따라 탐지율이 어떻게 달라지는지 보여준다. 로드맵의 두 번째 기둥이다.
- 범위(만든 것):
  - F5-0 불러오기 수정(별도 `fix:`): 요청이 실패하면 JSON 해석 오류가 아니라 HTTP 상태를 보여준다(F4에서 미룬 항목).
  - F5-A 데이터와 로직(화면 변화 없음): `scripts/predict_nuscenes.py` → `predictions.json`(사진 10장에 예측 428개,
    점수 0.05 이상, 32KB, 모델 출력 그대로). `lib/evaluation/`(타입, 파서, IoU, 클래스 대응, 짝짓기, 지표).
  - F5-B 모드와 요약: 상단의 `Review | Evaluate`, 예측 파일 불러오기, 평가 패널, "Min score" 슬라이더, 타임라인의 "N missed".
  - F5-C 사진과 목록: 정답은 점선·모델은 실선·색은 결과, 결과 목록, 헛짚음 선택(선택 상태는 하나 그대로),
    선택한 결과의 이유 한 줄, J / K / Z.
  - F5-D 3D와 마무리: 3D 박스를 결과 색으로 + 범례, 예측 파일이 없거나 일부만 있거나 깨졌거나 늦게 올 때의 화면.
  - F5-D 뒤 엣지 케이스 검증: 수정 4건 추가.
- 완료 기준(설계 문서 8장): 모두 충족. 실제 앱을 Playwright로 조작해 확인(F5-0 10항목, B 59, C 47, D 33, 엣지 26,
  기존 동작 회귀 30, 3D 클릭 확인). 테스트 386 → 530개, tsc 오류 0개, CI 린트 오류 0개, 배포용 빌드 성공,
  스크립트를 두 번 돌려 같은 파일이 나옴을 확인.
- 계획과 달라진 점과 이유:
  1. **설계 문서의 점수별 표에서 숫자 2개가 틀렸다.** 점수 기준 0.05 / 0.10의 헛짚음은 220 / 98이 아니라 **243 / 104**다
     (Precision 34% / 53%). 사전 조사 스크립트가 채점 제외 규칙을 클래스와 무관하게 적용했고, 설계한 규칙은 같은
     클래스만이다. 독립 계산으로 다시 확인했고 테스트가 올바른 값을 고정한다. 기본값 0.25 이상은 맞았다. 설계 문서는 그대로 둔다.
  2. F5-0은 한 줄 수정이 아니라 작은 함수 + 테스트(`fetchJson`)가 됐다. 예측 파일 요청에도 같은 확인이 필요해서다.
  3. `lib/evaluation`의 모듈이 설계보다 많다(`evaluate`, `outcomes`, `list`, `describe`, `box-colors`). "무엇을 보여줄지"를
     순수 함수로 빼서 컴포넌트는 배치만 하게 했다. `Viewer2D`와의 약속은 `lib/ui/image-overlay.ts`의 타입이다.
  4. "파일에 그 프레임이 없음"과 "예측이 0개"를 구분한다. 앞의 것은 평가하지 않고, 뒤의 것은 전부 놓침이다.
  5. 모델을 탓하지 않는 문구로 바꿨다("matched a label", "labelled objects"). 모델 이름은 파일에 적힌 그대로.
  6. 선택한 놓침 / 헛짚음에는 설명이 가리키는 "상대 박스"를 함께 그린다(점수가 기준보다 낮아도 회색으로).
  7. 결과 칩은 목록과 사진을 함께 거른다(설계는 목록만). 3D는 거르지 않는다.
  8. 1400px 미만에서 목록의 짧은 ID를 숨겼다(클래스 이름이 잘리던 문제).
  9. 패널을 촘촘하게 했다(채점 제외는 아이콘과 숫자만, 여백 축소). 1536×700에서 거리별 막대 3줄이 보인다.
  10. 3D에서 채점 제외와 평가하지 않음은 같은 회색이다. 목록과 패널에서는 구분한다.
  11. 목록의 "선택한 행으로 스크롤" 코드를 `ObjectList`에서 공용 훅으로 옮겼다(동작 변화 없음).
  12. 엣지 검증에서 추가: 평가 모드의 Reset이 검수 모드의 거리 필터를 지우지 않음(Case 1), 슬라이더가 파일의 최소
      점수보다 낮으면 실제로 적용되는 점수를 표시(Case 2), 슬라이더로 행이 옮겨져도 선택한 행이 보임(Case 3),
      휴대폰 폭에서 상단 바 왼쪽 묶음이 줄바꿈(Case 4).
  13. 재고 최적화하지 않음: 전체 채점 0.2~0.4ms, 슬라이더 한 칸은 평가 모드 약 105ms / 거리 슬라이더 약 80ms /
      가만히 있을 때 약 48ms(배포용 빌드, GPU 없는 환경).
- 설계대로 유지: 모드는 page의 화면 설정, 예측은 `Frame` 밖 + `pred:` ID, IoU 0.3·같은 클래스·점수순, 가시성 0~40% 채점 제외,
  입력 1280·저장 0.05 이상·기본 0.25, `frameHasConfidence`와 `viewer-store`는 그대로, 클래스 칩은 숫자를 바꾸지 않음,
  모든 비율 옆에 개수와 "small sample", 분모 0이면 "—", 새 단축키 없음, 연습 모드와 평가 모드는 서로 막음, 새 라이브러리 없음.
- 남은 것:
  - **숫자는 시연이지 결과가 아니다.** 프레임 10개, 카메라 1대, 장면 1개, 추가 학습 없는 가장 작은 YOLO. F6 / F7 전에는
    모델 성능으로 인용하지 않는다.
  - 자전거 거치대: 앞 카메라에 잡히는 것이 0개라 규칙이 필요 없었고 검증할 수도 없었다. 카메라 6대(F6)에서 다시 본다.
  - 예측에 대한 사람의 판정, 평가 결과 내보내기, mAP / PR 곡선, 모델 비교는 범위 밖.
  - three.js 상시 비용은 그대로다(별도 세션). 위 측정의 바닥 48ms가 이것이다.
  - 가시성은 카메라 6대 기준 값이다. 패널에 밝혀 두었다.
  - 측정은 GPU 없는 환경에서 했다. 높이 700px 미만의 창은 40px 스크롤된다(검수 모드와 같음, 기존).
  - COCO 모드: 계속 보류.
- Edge refs: Edge_F#5 Case 1~7, "측정하고 바꾸지 않은 것", "관찰하고 그대로 둔 것".
-->

---

## F6 — Six Cameras ✅ Done (2026-11-26; F6-A … F6-D)
- **Design doc:** `docs/plan-feature/F6_six_cameras.md` (provisionally approved: the user looked at
  the mockups and said "proceed as recommended" — all 17 decisions built as recommended and adjusted
  from captures). Mockups + per-step captures: `docs/plan-feature/assets/F6/` (`compare.html`,
  `steps.html`).
- **Goal:** use all six nuScenes cameras. Selecting a 3D box shows the camera that sees it, and both
  pillars — label review (F4) and detector evaluation (F5) — work around the whole vehicle instead of
  in front of it only. Answers the posting's "multimodal data".
- **Scope (as built):**
  - **F6-A — data + logic (no visual change).** `prep_nuscenes.py` exports six cameras per frame
    (photo, that photo's own `ego_pose`, calibration) as `cameras[]` — `nuscenes.json` format 1.2,
    +50 photos (60, 8.04 MB), JSON 1,497 → 1,535 KB. The parser builds one 2D-box list per camera
    (`Frame.cameras`). `lib/cameras`: `frameAsCamera`, `camerasSeeing`, `camerasByBestView`,
    `pickCamera`, `stepCamera`, display order / short names, `preloadOrder`.
  - **F6-B — camera cell + review.** Thumbnail row under the large photo (`CameraStrip`), the camera
    follows the selection (`useActiveCamera`), `[` / `]`, "outside CAM_X · seen by B, BR", camera tags
    in the object list and the evidence line, orders "By camera" and "Unsure first", practice mode
    over all cameras, background photo preload.
  - **F6-C — evaluation over six cameras.** `predict_nuscenes.py` runs all 60 photos →
    `predictions.json` format `@2` (1,597 predictions, 120 KB). Each PHOTO is scored on its own and the
    counts are added; a per-object outcome ("found by any camera") colours the 3D boxes. Bicycle-rack
    rule. List and photo show the camera on screen; thumbnails carry that photo's miss count; the
    panel adds recall by camera.
  - **F6-D — finish.** Audit of every direct read of `frame.detections2D` / `imageUrl`, wording that
    still described one camera, measurements on the production build.
  - **Edge-case review** after F6-D: two more fixes, see below.
- **Done when (design doc §8) — all met, verified by driving the real app with Playwright** (F6-A 41
  checks, F6-B 58, F6-C 56, edge review 45; B and C re-run after the edge fixes):
  - 583 boxes: 443 seen by one camera, 140 by two, **0 by none** (before F6: 383 could not be checked
    against a photo). Boxes per camera 200 / 79 / 184 / 55 / 36 / 169.
  - The front camera's 2D boxes, every 3D box and every LiDAR point are deep-equal to the pre-F6
    file's; every pre-existing field of `nuscenes.json` is unchanged; a format-1.1 file still works as
    one camera.
  - Selecting a box behind the car shows the rear camera with the projected 3D box; a thumbnail click
    keeps the selection; the photo follows a tracked object through playback; the canvas is never
    re-created.
  - **Front camera alone: found 91, missed 83, false alarms 13, not scored 26 — unchanged.** All 60
    photos: **349 / 182 / 107 / 180**, Precision 77%, Recall 66%; rack rule off → 121 false alarms.
    Per object: 295 of 418 found by at least one camera. Frame 6 in 3D: 28 green, 16 red, 17 grey
    (was 12 / 10 / 39).
  - A missing predictions file, a format-`@1` file (front camera only) and a missing photo each leave
    review working and are reported, never counted as "0 found".
  - No page scroll and a one-line top bar at 1024 / 1100 / 1280 / 1440 / 1536 / 1920 in review and
    evaluate; no sideways scroll down to 320 px. COCO unchanged (no thumbnail row, no mode switch).
  - Tests **530 → 688** (`lib/cameras` 62, parser +15, review +16, evaluation +65). `tsc --noEmit` 0
    errors. CI lint 0 errors (19 pre-existing warnings). Production build passes. Both data scripts
    run twice → byte-identical files.
- **Changes from the plan, and why:**
  1. **List tags show the best camera + "+", not every camera** ("B+" instead of "BR·B"). The full
     names truncated "person" to "pers…" in the 240 px list. The complete list is in the tooltip and
     in the evidence line. The distance column lost 8 px below 1400 px to pay for the tag.
  2. **Camera names are listed best view first**, not in thumbnail order (mockup): the first name is
     the camera the photo switches to, so the list, the evidence line and the photo agree.
  3. **The per-object line sits under "Recall by camera"**, not under Precision / Recall (mockup). At
     1536×700 it pushed the distance bars out of the 232 px panel.
  4. **The panel's frame row is the sum over the frame's six photos** (19 / 5 / 35 / 17 for frame 6)
     while the list is one photo. The list title carries the camera tag ("F", "FR") to tell them
     apart. The design had not said which of the two the frame row is.
  5. **Rack-ignored model boxes are drawn in grey on the photo** (the design only said "left out").
     The model did report them; hiding them would hide a fact. They are not results and select
     nothing; the rack label is selectable and explains itself.
  6. **Four "not evaluated" reasons instead of two** in the pinned strip: not in this photo (with what
     the other cameras made of it), seen by no camera, a class the model cannot name, a bicycle rack.
  7. **"Unsure first" needed its own auto-advance** (`nextUnsure`): after re-judging an unsure box the
     reviewer wants the next unsure one, not the next unreviewed one. Not in the design.
  8. **`FrameEvaluation` kept its name and now means one photo**; the frame-level result is the new
     `FrameCamerasEvaluation`. `evaluateFrame` is unchanged apart from the rack rule — it is handed
     `frameAsCamera(frame, name)`.
  9. **The size of `nuscenes.json` was estimated at +2–3 KB per frame; measured +3.8 KB** (+38 KB).
  10. **From the edge-case review (not in the design):** the object list keeps the selected row
      visible when a verdict moves it (Case 1); the thumbnail row has a fixed number of cells so
      frames with fewer cameras do not move the panes (Case 2).
  11. **Measured, not optimised.** Scoring 60 photos: 1.1 ms. Six cameras add no measurable
      interaction latency over one camera. Preload concurrency 2 → 4 tried and reverted.
- **Decisions kept from the design doc:** thumbnail row under the photo (cost: details panel 43 px
  shorter — 275 → 232 at 1536×700); look-around order BL FL F FR BR B; automatic camera on selection
  / frame change, manual choice until then; `[` `]`; per-photo counting; 3D colour = found by any
  camera; list = the photo on screen; rack rule by centre, bicycle + motorcycle; no rule for labels
  cut off by the image edge (it would change the front camera's numbers); `predictions@2` with the
  camera in the id; `Frame.cameras` beside the existing fields; each photo's own ego pose, 3D frame
  still CAM_FRONT's; preload all ten frames, thumbnails reuse the photo file; practice mode over any
  camera; active camera as page view state (Rule #2); no new library.
- **Not done / open:**
  - **The numbers are still a demonstration, not a result**: one scene, ten frames. Sixty photos of
    the same ten moments are not more evidence about the model.
  - **Labels cut off by the image edge are scored like any other** (38% recall when less than half of
    the box is in the photo vs 68% when all of it is). Stated in the panel; the per-object line and
    "other camera: …" show what the neighbouring camera did.
  - **Practice sets differ from F5's for the same seed** (the candidate pool grew from 200 to 583
    boxes). Practice records are their own scope; real review records are unaffected.
  - **Photos lag playback on slower connections** if Play is pressed at once (≈ 10 photos/s arrive at
    20 Mbps, playback needs 12). Boxes and numbers do not depend on photos. F7 must bound the preload.
  - **Memory held by preloaded photos not measured.** Frame rate on the user's laptop not measured
    (headless software GL here).
  - **three.js idle cost** — unchanged; the user chose to do it after F6, before F7.
  - ~~**Found, not caused by F6, not changed:** the last class chip is cut off at 1024 px; "5 false
    alarm" is not pluralised. Reported to the user.~~ **Fixed afterwards on the user's request**, in a
    separate `fix:` commit (`classLabel` for the long chip + tighter chips below 1280 px;
    `outcomeCountLabel`). Tests 688 → **695**. See Edge_F#6.
  - Whether the nuScenes benchmark's bike-rack filter is applied to predictions, ground truth or both
    was not confirmed from the source file read.
  - COCO mode: still on hold.
- **Edge refs:** Edge_F#6 Cases 1–6 + "measured and not changed" + "observed, accepted".

<!-- KO (move to a localized file)
## F6 — 카메라 6대 ✅ 완료 (2026-11-26; F6-A ~ F6-D)
- 설계 문서: `docs/plan-feature/F6_six_cameras.md`(임시 승인: 사용자가 시안을 보고 "추천대로 진행하라"고 함. 결정 17개를
  모두 추천안으로 만들고 캡처를 보며 조정). 시안과 단계별 캡처: `docs/plan-feature/assets/F6/`.
- 목표: nuScenes 카메라 6대를 모두 쓴다. 3D 박스를 고르면 그 박스를 보는 카메라를 보여주고, 검수(F4)와 평가(F5)가
  차 앞쪽만이 아니라 차 주위 전체에서 동작한다. 공고의 "멀티모달 데이터"에 답한다.
- 범위(만든 것):
  - F6-A 데이터와 로직(화면 변화 없음): 준비 스크립트가 프레임마다 카메라 6대(사진, 그 사진의 `ego_pose`, 보정값)를
    `cameras[]`로 내보냄. `nuscenes.json` 형식 1.2, 사진 50장 추가(60장, 8.04MB), JSON 1,497 → 1,535KB.
    파서가 카메라마다 2D 박스를 만듦(`Frame.cameras`). `lib/cameras`의 순수 함수들.
  - F6-B 카메라 칸과 검수: 큰 사진 아래 썸네일 줄, 선택을 따라가는 카메라, `[` `]`, 안내문, 목록과 근거 줄의 카메라 표시,
    정렬 "By camera"와 "Unsure first", 연습 모드의 6대 기준, 사진 미리 받기.
  - F6-C 평가 6대: 예측 스크립트가 60장을 돌림 → `predictions.json` 형식 @2(예측 1,597개, 120KB). 사진 한 장씩 채점해
    더하고, 물체 단위 결과("어느 카메라에서든 찾음")로 3D 박스를 칠함. 거치대 규칙. 목록과 사진은 지금 보는 카메라,
    썸네일에 놓친 개수, 패널에 카메라별 Recall.
  - F6-D 마무리: `frame.detections2D` / `imageUrl`을 직접 읽는 곳 전수 확인, 카메라 한 대를 전제로 한 문구 정리,
    배포용 빌드 측정.
  - F6-D 뒤 엣지 케이스 검증: 수정 2건 추가.
- 완료 기준(설계 문서 8장): 모두 충족. 실제 앱을 Playwright로 조작해 확인(F6-A 41항목, B 58, C 56, 엣지 45).
  - 박스 583개: 1대에 443개, 2대에 140개, **0대에 0개**(F6 전에는 383개를 사진으로 확인할 수 없었음).
  - 앞 카메라의 2D 박스, 모든 3D 박스, LiDAR 점이 F6 전 파일로 만든 것과 완전히 같다. 형식 1.1 파일도 카메라 하나로 동작.
  - **앞 카메라만: 찾음 91, 놓침 83, 헛짚음 13, 채점 제외 26 그대로.** 사진 60장: **349 / 182 / 107 / 180**, Precision 77%,
    Recall 66%. 거치대 규칙을 끄면 헛짚음 121. 물체 단위로는 418개 중 295개. 프레임 6의 3D: 초록 28, 빨강 16, 회색 17
    (이전 12 / 10 / 39).
  - 예측 파일이 없거나, @1 형식이거나, 사진 한 장이 없어도 검수는 동작하고, "0개 찾음"으로 세지 않고 이유를 알린다.
  - 1024 ~ 1920px에서 스크롤 없음·상단 바 한 줄(검수, 평가). 320px까지 가로 넘침 없음. COCO는 그대로.
  - 테스트 530 → 688개, tsc 오류 0개, CI 린트 오류 0개(기존 경고 19개), 배포용 빌드 성공, 두 스크립트 모두 두 번 돌려 같은 파일.
- 계획과 달라진 점과 이유:
  1. 목록의 이름표는 모든 카메라가 아니라 "가장 잘 보이는 카메라 + '+'"("BR·B" 대신 "B+"). 다 적으면 240px 목록에서
     "person"이 잘렸다. 전체는 툴팁과 근거 줄에 있다. 1400px 미만에서 거리 칸을 8px 줄여 자리를 맞췄다.
  2. 카메라 이름은 썸네일 순서가 아니라 잘 보이는 순서로 적는다. 첫 이름이 큰 사진이 가는 카메라라서 서로 맞는다.
  3. "물체 단위" 한 줄은 Precision / Recall 아래가 아니라 "Recall by camera" 아래에 둔다. 1536×700에서 거리별 막대를
     화면 밖으로 밀어냈다.
  4. 패널의 프레임 줄은 그 프레임의 사진 6장 합계이고 목록은 사진 한 장이다. 목록 제목에 카메라 이름표를 붙여 구분한다.
  5. 거치대 규칙으로 뺀 모델 박스를 사진에 회색으로 그린다(설계는 "뺀다"만). 모델이 그린 것은 사실이라 숨기지 않았다.
  6. 선택한 박스가 "평가하지 않음"인 이유를 2가지에서 4가지로 나눴다(이 사진에 없음, 어느 카메라에도 안 보임,
     모델이 모르는 클래스, 자전거 거치대).
  7. "Unsure first"에는 자체 넘김 규칙이 필요했다(`nextUnsure`). 다시 판정한 뒤에는 다음 판단 불가 박스로 간다.
  8. `FrameEvaluation`은 이름을 유지하고 "사진 한 장"을 뜻하게 됐다. 프레임 단위 결과는 새 `FrameCamerasEvaluation`이다.
  9. `nuscenes.json` 증가량은 프레임당 2~3KB로 추정했는데 실측은 3.8KB(전체 +38KB)였다.
  10. 엣지 검증에서 추가: 판정으로 줄이 옮겨져도 선택한 줄이 보임(Case 1), 썸네일 줄의 칸 수를 고정해 카메라 수가 다른
      프레임에서도 칸이 움직이지 않음(Case 2).
  11. 재고 최적화하지 않음: 60장 채점 1.1ms, 카메라 6대가 조작 시간에 더한 것은 측정되지 않음, 미리 받기 동시 요청 2 → 4는
      시험해 보고 되돌림.
- 설계대로 유지: 사진 아래 썸네일 줄(대가: 패널 43px 감소), 둘러본 순서, 선택·프레임 전환 때 자동 카메라, `[` `]`,
  사진 단위 합계, 3D 색은 "어느 카메라에서든 찾음", 목록은 지금 보는 사진, 거치대 규칙(중심 기준, 자전거와 오토바이),
  가장자리에 잘린 정답에는 규칙 없음, `predictions@2`, `Frame.cameras`를 기존 필드 옆에, 사진마다 자기 ego pose,
  10개 프레임 전부 미리 받기, 지금 보는 카메라는 page의 화면 설정(규칙 #2), 새 라이브러리 없음.
- 남은 것:
  - 숫자는 여전히 시연이지 결과가 아니다. 장면 하나, 프레임 10개다.
  - 사진 가장자리에 잘린 정답도 그대로 채점한다(절반도 안 들어온 정답의 Recall 38%, 온전히 들어온 정답 68%).
  - 연습 세트가 같은 시드라도 F5 때와 다르다(후보가 200개에서 583개로).
  - 느린 회선에서 화면이 뜨자마자 재생하면 사진이 재생을 따라오지 못한다. F7에서 미리 받는 범위를 정해야 한다.
  - 미리 받은 사진의 메모리, 사용자 노트북의 프레임률은 재지 않았다.
  - three.js 상시 비용은 그대로다(사용자 결정: F6 뒤, F7 전).
  - (끝남) F6이 만든 것이 아니라 고치지 않았던 2건(1024px에서 마지막 클래스 칩이 잘림, "5 false alarm"의 복수형)은
    사용자 요청으로 별도 `fix:` 커밋에서 고쳤다. 테스트 688 → 695개.
  - nuScenes 공식 평가의 거치대 처리가 예측과 정답 중 어디에 적용되는지는 확인하지 못했다.
  - COCO 모드: 계속 보류.
- Edge refs: Edge_F#6 Case 1~6, "측정하고 바꾸지 않은 것", "관찰하고 그대로 둔 것".
-->

## F6.5 — three.js idle cost (performance fix, not a feature) ✅ Done (2026-11-26)
- **What this is:** not a feature. One performance problem found in F4 and carried through F5 and
  F6, done in its own session between F6 and F7 (user decision): measure → find the cause → fix →
  measure again. No design doc (nothing to design before the cause was known). The number "6.5" only
  places it between F6 and F7.
- **Goal:** stop the nuScenes 3D scene from spending CPU on shader-program bookkeeping while nothing
  happens, without changing how the 3D view looks or behaves.
- **Cause (fact, see Edge_F#6.5 Case 1):** every `BBox3D` has a full-volume pick mesh. It was made
  invisible with `transparent opacity={0}` on a double-sided material; three.js draws such a material
  in two passes and flags it `needsUpdate` each time, so each box re-evaluated its shader program
  twice per frame (≈ 78 look-ups per frame on a 40-box frame, and 78 of 119 draw calls).
- **Fix (one file, `components/viewer-3d/BBox3D.tsx`):** the pick mesh is `visible={false}` with a
  plain `<meshBasicMaterial side={DoubleSide} />`. The raycaster ignores `visible`, so clicks and
  hover are unchanged; `side` stays because the raycaster reads it (click from inside a box).
- **Before → after** (production build, idle, JS ms per second of wall time, median of three 5 s
  CPU profiles; software GL / integrated-GPU GL):

  | Case | Software GL | Hardware GL | Draw calls / frame |
  |---|---|---|---|
  | nuScenes, no selection | 67.7 → **15.0** | 114.3 → **34.1** | 119 → 41 |
  | nuScenes, one box selected | 81.3 → **14.2** | 116.5 → **27.3** | 119 → 41 |
  | COCO, no selection | 16.1 → 9.9 | 39.0 → 24.6 | 17 → 7 |
  | COCO, one box selected | 13.6 → 10.2 | 35.8 → 16.8 | 17 → 7 |

  Shader bookkeeping (`getParameters` + `getProgramCacheKey`): 29.5 / 53.6 ms/s → 0. GPU geometries
  80 → 41, shader programs 5 → 3. Frame rate ~59 fps before and after (it was CPU cost, not jank).
- **Done when — all met, verified on the fixed production build:**
  - nuScenes 3D pane pixel-identical (0 of 521,088 pixels, default + three orbited views).
  - Hover and click results identical at 135 grid points on both datasets; click from inside a box
    works.
  - Regression script 46 / 46: selection, pulse, label, deselect, Follow, playback tween and exact
    pose on pause, canvas never re-created (selection, Follow, playback, mode, frame, five window
    sizes), evaluate colours on frame 6 = 28 / 16 / 17, Precision 77% / Recall 66%, 349 of 456,
    349 of 531, front camera 91/174, review A / U / J / K, six thumbnails + auto camera, COCO.
  - Tests **695** (unchanged — no pure logic changed, UI-only per the Testing Policy), `tsc --noEmit`
    0 errors, CI lint 0 errors (19 pre-existing warnings), production build passes.
- **One visible change, approved by the user before the fix:** on **COCO** the floor grid now shows
  through the boxes. The old invisible mesh still wrote depth and erased the grid lines behind a box
  (1.6–1.8% of the pane in two of four views). The alternative (`forceSinglePass`, pixel-identical
  everywhere, ≈ 2× the remaining cost because 40 invisible boxes are still drawn) was offered and not
  chosen. See Edge_F#6.5 Case 2.
- **Decisions:** option A (`visible={false}`) over B (`forceSinglePass`). `frameloop="demand"` and
  `instancedMesh` not attempted (measured, no hot spot left — Edge_F#6.5 "Measured and NOT changed").
  A new R3F Performance Rule records the cause (`architecture.md`).
- **Open / not measured:** F4's absolute numbers (≈ 420–560 ms/s) were not reproduced — today's
  "before" is 6–7× lower with the same share for the program functions; reason not found. Not
  measured: the discrete GPU, GPU-process time, the user's own browser, the dev server.
- **Captures:** `docs/plan-feature/assets/F6.5/` (`compare.html`).
- **Edge refs:** Edge_F#6.5 Case 1–2, "Measured and NOT changed", "Could not be measured".

<!-- KO (move to a localized file)
## F6.5 — three.js 상시 비용 (기능이 아니라 성능 수정) ✅ 완료 (2026-11-26)
- 무엇인가: 기능이 아니다. F4에서 찾아 F5, F6 동안 그대로 둔 성능 문제 하나를 F6과 F7 사이의 별도 세션에서
  처리했다(사용자 결정). 재고 → 원인을 찾고 → 고치고 → 다시 쟀다. 설계 문서는 없다. "6.5"는 F6과 F7 사이라는 뜻일 뿐이다.
- 목표: 아무 일도 없을 때 nuScenes 3D 장면이 셰이더 정보 계산에 CPU를 쓰지 않게 한다. 3D 화면의 모습과 동작은 그대로 둔다.
- 원인 (사실, Edge_F#6.5 Case 1): 박스마다 클릭을 받는 속이 찬 상자가 있다. 이 상자를 "투명 + 양면 + 투명도 0"으로 안 보이게
  해 두었는데, three.js는 그런 재질을 두 번에 나눠 그리고 그때마다 "바뀌었음" 표시를 붙인다. 그래서 박스마다 프레임당 두 번씩
  셰이더 정보를 다시 따졌다(박스 40개 프레임에서 프레임당 약 78번, 그리기 호출 119번 중 78번).
- 수정 (파일 하나, `BBox3D.tsx`): 클릭용 상자를 `visible={false}`로 하고 재질은 `side={DoubleSide}`만 남겼다. 클릭 판정은
  `visible`을 보지 않으므로 클릭과 마우스 올림은 그대로다. `side`는 클릭 판정이 읽으므로 남겼다(박스 안에서의 클릭).
- 전후 (배포용 빌드, 가만히 둔 상태, 1초당 JS ms, 5초 프로파일 3번의 가운데 값. 소프트웨어 렌더링 / 내장 GPU):
  nuScenes 선택 없음 67.7 → 15.0 / 114.3 → 34.1, 선택 있음 81.3 → 14.2 / 116.5 → 27.3.
  COCO 선택 없음 16.1 → 9.9 / 39.0 → 24.6, 선택 있음 13.6 → 10.2 / 35.8 → 16.8.
  그리기 호출 119 → 41 (COCO 17 → 7). 셰이더 정보 계산 29.5 / 53.6 → 0. GPU에 올린 도형 80 → 41. 프레임률은 전후 모두 약 59fps.
- 완료 기준 (모두 충족, 고친 배포용 빌드에서 확인): nuScenes 3D 칸 픽셀 동일(521,088개 중 0개, 기본 + 돌린 화면 3개).
  두 데이터셋의 격자 135곳에서 마우스 올림과 클릭 결과 동일. 박스 안에서의 클릭 동작. 확인 스크립트 46 / 46(선택, 맥동,
  이름표, 선택 해제, 따라가기, 재생 중 이동과 멈췄을 때의 정확한 위치, 캔버스가 다시 만들어지지 않음, 프레임 6의 색
  28 / 16 / 17, 평가 숫자, 검수 키, 썸네일 6개와 자동 카메라, COCO). 테스트 695개(그대로), tsc 0, 린트 오류 0(경고 19), 빌드 성공.
- 눈에 보이는 변화 하나 (고치기 전에 사용자가 승인): COCO에서 바닥 격자가 박스 너머로 보인다. 예전의 안 보이는 상자는
  깊이 값을 써서 박스 뒤의 격자 줄을 지우고 있었다(네 방향 중 두 방향에서 1.6~1.8%). 대안(`forceSinglePass`, 픽셀이 모두
  같지만 안 보이는 상자 40개를 계속 그려 남는 비용이 약 2배)도 제시했고 사용자가 A를 골랐다. Edge_F#6.5 Case 2.
- 결정: A(`visible={false}`). `frameloop="demand"`와 `instancedMesh`는 하지 않았다(재 보니 남은 곳에 두드러진 비용이 없다).
  원인을 R3F Performance Rules에 새 규칙으로 적었다.
- 남은 것 / 재지 못한 것: F4의 절대 숫자(초당 약 420~560ms)는 재현되지 않았다. 오늘의 "전" 숫자는 그 6~7분의 1이고
  셰이더 정보 계산의 비율은 같다. 이유는 찾지 못했다. 외장 GPU, GPU 프로세스의 시간, 사용자의 실제 브라우저, 개발 서버는 재지 않았다.
- 캡처: `docs/plan-feature/assets/F6.5/`(`compare.html`).
- Edge refs: Edge_F#6.5 Case 1~2, "측정하고 바꾸지 않은 것", "재지 못한 것".
-->

## F7 — Scene Exploration ✅ Done (2026-11-27; prep, F7-A … F7-E)
- **Design doc:** `docs/plan-feature/F7_scene_exploration.md` (approved 2026-11-27: decisions 1–3 as
  recommended — all of nuScenes-mini, 960×540 WebP photos, files in the repo's `public/`; the other
  14 built as recommended and adjusted from captures). Mockups, per-step captures and edge captures:
  `docs/plan-feature/assets/F7/` (`compare.html`, `steps.html`).
- **Goal:** go from ten frames of one scene to every keyframe of nuScenes-mini, without loading it
  all at once, and find scenes and frames by condition.
- **Scope (as built):**
  - **Prep — loader out of `page.tsx`** (no visual change): pure `lib/data/buildFrames` + hook
    `components/dataset/useDataset`.
  - **F7-A — data** (no visual change): `prep_nuscenes.py` exports all ten scenes as split files —
    catalog `scenes.json`, per scene `frames.json` (boxes + cameras, prepped format **1.3**) and
    `predictions.json`, per frame a self-contained points file, six reduced photos and a front-camera
    thumbnail. `predict_nuscenes.py` runs YOLOv8n on the ORIGINAL 1600×900 photos, one file per
    scene. `lib/nuscenes`: `parseSceneCatalog`, `parseNuScenesPoints`, 1.3 frames (`pointCloudSource`,
    `thumbnailUrl` on `Frame`). **3,253 files, 152.49 MB** (photos 98.33, points 42.39, boxes 7.45,
    predictions 3.22, thumbnails 1.09); the user confirmed the size before the files went in.
  - **F7-B — chunked loading + scenes:** `useScenes` (catalog → the scene on screen first → the other
    scenes' boxes in the background, two at a time), `useFramePoints` (per-frame points, 3 frames
    ahead, last 24 kept), bounded photo preload (72 kept), scene picker (`components/scenes`),
    scrubber timeline (one cell with a bar per frame, thumbnail on hover), the camera re-fits inside
    the SAME canvas on a scene change. The old single file, its 60 photos and predictions were removed.
  - **F7-C — search:** `lib/search` (conditions, hits, order, presets) and a third mode **Explore**
    (`components/explore`: condition bar, result list, Search panel; boxes that count stay coloured in
    3D; the timeline marks matching frames; J / K step through hits across scenes).
  - **F7-D — evaluation meets search:** `lib/evaluation/evaluateScenes`; the evaluation panel's "All
    scenes" block (total, recall per scene, day / night with the number of DRIVES, the limits in
    words); model conditions in Explore (missed labels, false alarms, false alarms with no label
    nearby) at the default rules, with the counted results drawn in the photo and a count per camera
    thumbnail.
  - **F7-E — finish:** measurements on the production build, short class names, "the model saw the
    original photos" in the panel, README data section + attribution, F4 / F5 / F6 flows re-checked.
  - **Edge-case review** after F7-E: five more fixes (Edge_F#7 Cases 1–5).
- **Done when (design doc §8) — met, verified by driving the real app with Playwright** (prep 17
  checks, F7-A 8, F7-B 45, F7-C 32, F7-D 28, F7-E 24, edge review 34; B–E and edge re-run on the final
  build, 163 checks):
  - 10 scenes, 404 frames, 18,538 boxes, 2,424 photos. The first ten frames of scene-0916 have boxes,
    per-camera 2D boxes, LiDAR points and predictions deep-equal to the pre-F7 files.
  - **Those ten frames: front camera 91 / 83 / 13 / 26, 60 photos 349 / 182 / 107 / 180, frame 6 in 3D
    28 / 16 / 17 — unchanged** (unit tests + on screen). All 404 frames: 6,726 / 5,292 / 3,514 / 5,278
    (P 65.7%, R 56.0%); day 5,711 / 8,916 (64%), night 1,015 / 3,102 (33%).
  - First screen needs 210 KB of data (compressed; was 594 KB + 60 photos). 4 points files and 24
    photos are fetched on opening, not 404 and 2,424. JS heap after visiting all ten scenes 53.8 MB
    (267 MB when everything was loaded at once in the design probe).
  - The 3D canvas is never re-created: frame, mode, scene (menu, ‹ ›, search result, scene row),
    practice toggle, playback, window size, a scene still loading, a scene that failed.
  - "person within 20 m ≥ 5" → 177 of 404 frames in 7 scenes; "model missed ≥ 15" → 135. The value in
    the list, the value in the panel and the number of coloured 3D boxes agree on an opened frame.
  - 41 frames fit the timeline row without scrolling at 1536 / 1440 / 1280 / 1024 px (cells 30 / 28 /
    24 / 18 px); no page scroll in the three modes; usable down to 390 px. COCO unchanged.
  - F4 (verdicts, reasons, note, persistence, export, practice), F5 (result list, outcome chips,
    explanations, slider) and F6 (thumbnails, automatic camera, `[` `]`) work in every scene.
  - Tests **695 → 861**. `tsc --noEmit` 0 errors. CI lint 0 errors (19 pre-existing warnings).
    Production build passes. Both data scripts run twice → identical files (329 of 329 for a scene).
- **Measurements (production build, 2026-11-27, medians of three):** first screen 0.97 s at 20 Mbps
  / 1.62 s at 9 Mbps; points drawn 1.34 / 2.01 s; all ten scenes' boxes 2.6 / 5.3 s. Playback over
  24 frames: points never late; photos 0 late frames at 20 Mbps, 11 at 9 Mbps (≤ 0.32 s). Search:
  preset click to next paint 105 ms, first model condition 198 ms. Slider step ≈ 1.4–1.5× pre-F7.
  3D idle cost on the shared 40-box frame equal to pre-F7 when measured alternately (GPU 57 vs 64
  ms/s, 42 draw calls, 60 fps); 156-box frame: GPU 60 fps / 159 ms/s, software 53 fps.
- **Changes from the plan, and why:**
  1. **A points file is self-contained** (it carries the frame's ego pose and the LiDAR calibration,
     ~300 bytes). The design left the alignment values in `frames.json`; putting them in the file
     keeps `Frame` free of dataset-specific poses and lets one pure function parse it.
  2. **Background scenes load two at a time, not one.** One slow file held up the six scenes behind it
     (Edge_F#7 Case 6).
  3. **`useDeferredValue` (decision 11) was replaced by a 250 ms settle delay.** Measured: the
     deferred scoring of all scenes still ran after every slider step and blocked the next paint (≈ 3×
     the pre-F7 step cost). Now it runs once when the slider rests (Case 8).
  4. **Preload: the 300 ms start delay is skipped during playback** and three photos load at a time.
     Measured: without this 18–19 of 24 frames showed before their photos had arrived (Case 7).
  5. **Review export is `review@2`:** every row names its scene, `frameIndex` counts within the scene,
     the file lists the scenes it covers. The design only said "the export holds every scene's
     records"; one global frame index would have been meaningless.
  6. **The export / reset menu counts all scenes' records** (edge review, Case 2).
  7. **Class filter across scenes:** a class that is switched on but absent from the new scene keeps
     its chip. Otherwise the filter hid boxes with nothing on screen to explain or undo it.
  8. **Explore with a model condition draws only the results the condition counts** (the missed
     labels, or the false alarms with no label nearby) and puts a count on each camera thumbnail. The
     design said "evaluation colours"; with all results drawn, the boxes that made the frame match
     could not be told apart, and nothing said which of the six photos to look at.
  9. **The scrubber is used for nuScenes only;** COCO keeps its ten thumbnails (the design did not
     say). Below 1024 px the scrubber stacks under its controls (Case 4).
  10. **`usePredictions` is gone:** predictions arrive with their scene (`loadScene`).
  11. **Decision 12 (merge the box lines above a threshold):** by the letter the threshold was
      exceeded on the 156-box frame (159 ms/s vs 150; software 53 fps). Not merged — the pre-F7 build
      itself measured 1.7× its recorded value that day, and alternating measurements show no F7
      regression. User decision; see Edge_F#7 "Measured and NOT changed".
  12. **The design doc was wrong on one fact:** §2.1 says the README had no nuScenes attribution. It
      had one (at the end); it was updated rather than added.
  13. `prep_nuscenes.py` now needs **Pillow** (already installed; nothing new was installed).
      Predictions total 3.22 MB, not the estimated 2.93 MB.
  14. **Edge review fixes:** an empty scene no longer replaces the scene on screen and the picker is
      reachable from the error state (Case 1); a points file must name the frame it is drawn on
      (Case 3); 390 px (Cases 4, 5).
- **Kept as designed:** all of mini, 960×540 WebP + 192×108 thumbnails, files in `public/`, search on
  the boxes in memory with the screen's own functions (no precomputed index), points stay JSON,
  scene / search state in page hooks (store untouched), Explore as a third mode, scrubber timeline,
  canvas kept on scene change (selection cleared, playback stopped, filters and mode kept, previous
  scene stays while the next loads), current scene scored at once, localStorage for reviews, YOLO on
  the original photos, only the F7-touched part of `page.tsx` extracted, short class names + grey
  default colour, day / night read from the scene description, a one-day cache header, no new library.
- **Portfolio wording (design doc §9, decided 2026-11-27):** option A — trends with their conditions.
  Day 64% vs night 33% is "observed", with "the night scenes are one drive" attached; the total is
  never called the model's performance; the cause is not claimed. The same limits are on screen.
- **Open / deferred:**
  - **Not deployed.** 152 MB of static files on Vercel is unverified (docs list no limit).
  - Merging the box lines into one geometry (decision 12) — follow-up if frame rate drops on a GPU.
  - At 9 Mbps photos lag playback on about half the frames (≤ 0.4 s). Entering Explore takes ~0.7 s.
  - What the ~1,380 "no label nearby" false alarms are is still unknown; Explore can now show them.
  - Evaluation-hardening candidates (per-drive table, distance-matched day / night, sample review of
    false alarms, labels for boxes cut by the camera plane, …): design doc §13. Not planned.
  - README beyond the data section is out of date (386 tests, nothing about F3–F6).
  - COCO mode: still on hold.
- **Edge refs:** Edge_F#7 Cases 1–9 + "Found, not caused by F7" + "Measured and NOT changed" + "Could
  not be verified".

<!-- KO (move to a localized file)
## F7 — 장면 탐색 ✅ 완료 (2026-11-27; 준비, F7-A ~ F7-E)
- 설계 문서: `docs/plan-feature/F7_scene_exploration.md`(2026-11-27 승인. 결정 1~3은 추천안: mini 전체, 960×540 WebP,
  저장소의 `public/`. 나머지 14개는 추천안으로 만들고 캡처를 보며 조정). 시안, 단계별 캡처, 엣지 캡처:
  `docs/plan-feature/assets/F7/`.
- 목표: 장면 하나의 프레임 10개에서 nuScenes-mini의 키프레임 전부로 늘리되 한꺼번에 받지 않고, 조건으로 장면과 프레임을 찾는다.
- 범위(만든 것):
  - 준비: `page.tsx`의 데이터 받는 부분을 순수 함수 `buildFrames`와 훅 `useDataset`으로 분리(화면 변화 없음).
  - F7-A 데이터(화면 변화 없음): 준비 스크립트가 장면 10개를 나눠 받을 수 있는 파일로 내보냄. 목차 `scenes.json`, 장면별
    `frames.json`(형식 1.3)과 `predictions.json`, 프레임별 점 파일, 줄인 사진 6장, 앞 카메라 썸네일. 예측 스크립트는 원본
    1600×900 사진으로 YOLOv8n을 돌림. **파일 3,253개, 152.49MB**(사진 98.33, 점 42.39, 박스 7.45, 예측 3.22, 썸네일 1.09).
    넣기 전에 용량을 말하고 사용자 확인을 받음.
  - F7-B 나눠 받기와 장면: `useScenes`(목차 → 지금 장면 → 나머지 장면의 박스를 뒤에서 2개씩), `useFramePoints`(프레임별 점,
    앞으로 3프레임, 최근 24개 보관), 사진 미리 받기에 한도(72장), 장면 고르기, 눈금 막대 타임라인, 장면을 바꿔도 같은
    캔버스에서 카메라만 다시 맞춤. 옛 파일(한 파일 데이터, 사진 60장, 예측) 삭제.
  - F7-C 검색: `lib/search`(조건, 결과, 정렬, 프리셋)와 세 번째 모드 Explore(조건 줄, 결과 목록, Search 패널, 조건에 든 박스만
    3D에서 색 유지, 타임라인에 맞는 프레임 표시, J / K로 장면을 넘어 결과 이동).
  - F7-D 평가와 만나기: `evaluateScenes`, 평가 패널의 "All scenes"(전체, 장면별 Recall, 낮/밤을 주행 수와 함께, 한계 문구),
    Explore의 모델 조건(놓친 정답, 헛짚음, 근처에 정답이 없는 헛짚음). 기본 규칙 고정, 조건이 세는 것만 사진에 그림, 썸네일에 개수.
  - F7-E 마무리: 배포용 빌드 측정, 짧은 클래스 이름, "모델은 원본 사진을 봤다" 표시, README 데이터 부분과 출처, F4 / F5 / F6 흐름 재확인.
  - 엣지 케이스 검증: 수정 5건 추가(Edge_F#7 Case 1~5).
- 완료 기준(설계 문서 8장): 충족. 실제 앱을 Playwright로 조작해 확인(준비 17항목, A 8, B 45, C 32, D 28, E 24, 엣지 34.
  마지막 빌드로 B~E와 엣지를 다시 돌림, 163항목).
  - 장면 10개, 프레임 404개, 박스 18,538개, 사진 2,424장. scene-0916의 앞 10프레임은 박스, 카메라별 2D 박스, LiDAR 점, 예측이
    F7 이전 파일과 완전히 같다.
  - **그 10프레임: 앞 카메라 91 / 83 / 13 / 26, 사진 60장 349 / 182 / 107 / 180, 프레임 6의 3D 색 28 / 16 / 17 그대로**(테스트와 화면).
    404프레임 전체 6,726 / 5,292 / 3,514 / 5,278(Precision 65.7%, Recall 56.0%). 낮 5,711 / 8,916(64%), 밤 1,015 / 3,102(33%).
  - 첫 화면에 필요한 데이터 210KB(압축. 이전에는 594KB + 사진 60장). 열 때 점 파일 4개와 사진 24장만 받는다. 장면 10개를 돌아본 뒤
    JS 힙 53.8MB(설계 조사에서 한꺼번에 넣었을 때 267MB).
  - 3D 캔버스는 다시 만들어지지 않는다: 프레임, 모드, 장면(목록, ‹ ›, 검색 결과, 장면 줄), 연습 모드, 재생, 창 크기, 받는 중인 장면,
    실패한 장면.
  - "보행자 20m 안 5명 이상" → 404개 중 177개 프레임, 장면 7곳. "모델이 15개 이상 놓침" → 135개. 연 프레임에서 목록의 값, 패널의 값,
    3D에서 색이 남은 박스 수가 같다.
  - 프레임 41개가 1536 / 1440 / 1280 / 1024px에서 타임라인 한 줄에 들어온다(칸 30 / 28 / 24 / 18px). 세 모드 모두 페이지 스크롤 없음.
    390px까지 쓸 수 있다. COCO는 그대로.
  - F4(판정·사유·메모·저장·내보내기·연습), F5(결과 목록, 종류 칩, 설명, 슬라이더), F6(썸네일, 자동 카메라, `[` `]`)이 모든 장면에서 동작.
  - 테스트 695 → 861개, tsc 오류 0개, CI 린트 오류 0개(기존 경고 19개), 배포용 빌드 성공, 두 스크립트 모두 두 번 돌려 같은 파일.
- 측정(배포용 빌드, 2026-11-27, 세 번의 가운데 값): 첫 화면 20Mbps 0.97초 / 9Mbps 1.62초. 점구름 1.34 / 2.01초. 장면 10개의 박스 정보
  2.6 / 5.3초. 재생 24프레임: 점은 늦지 않음, 사진은 20Mbps에서 늦은 프레임 0개, 9Mbps에서 11개(0.32초 이하). 검색: 프리셋을 누른 뒤
  다음 화면까지 105ms, 모델 조건 처음 198ms. 슬라이더 한 칸은 F7 이전의 약 1.4~1.5배. 3D 바닥 비용은 같은 프레임(박스 40개)을
  번갈아 재면 F7 이전과 같다(내장 GPU 57 대 64ms/초, 그리기 호출 42번, 60장). 박스 156개 프레임: 내장 GPU 60장 / 159ms/초, 소프트웨어 53장.
- 계획과 달라진 점과 이유:
  1. 점 파일이 혼자서 해석된다(프레임의 ego pose와 LiDAR 보정값을 함께 담음, 약 300바이트). 설계는 보정값을 `frames.json`에 두었다.
     `Frame`에 데이터셋 고유의 자세 값을 넣지 않아도 되고 순수 함수 하나로 해석된다.
  2. 뒤에서 받는 장면을 한 번에 1개가 아니라 2개씩 받는다. 느린 파일 하나가 뒤의 장면 6개를 막았다(Case 6).
  3. `useDeferredValue`(결정 11) 대신 0.25초 멈춤을 기다린다. 재 보니 전체 채점이 슬라이더 매 칸마다 시작돼 다음 화면을 막았다
     (F7 이전의 약 3배). 지금은 슬라이더가 멈췄을 때 한 번 한다(Case 8).
  4. 미리 받기: 재생 중에는 0.3초 대기를 건너뛰고 사진을 3장씩 받는다. 그대로 두면 24프레임 중 18~19프레임에서 사진이 늦었다(Case 7).
  5. 검수 기록 내보내기 형식이 `review@2`가 됐다: 줄마다 장면 이름, 프레임 번호는 장면 안에서의 순서, 파일이 담은 장면 목록.
     설계는 "모든 장면의 기록을 담는다"까지만 적었다. 전체에 걸친 프레임 번호 하나는 뜻이 없었다.
  6. 내보내기 / 지우기 메뉴가 모든 장면의 기록 수를 센다(엣지 검증, Case 2).
  7. 클래스 필터: 켜 둔 클래스가 새 장면에 없어도 그 칩은 남는다. 안 그러면 왜 박스가 숨었는지 화면에서 알 수 없다.
  8. Explore의 모델 조건에서는 조건이 세는 것(놓친 정답, 또는 근처에 정답이 없는 헛짚음)만 사진에 그리고, 카메라 썸네일마다 개수를
     붙인다. 설계는 "평가 색"이었다. 결과를 전부 그리면 그 프레임이 걸린 이유인 박스를 가릴 수 없었고, 6장 중 어느 사진을 볼지도
     알 수 없었다.
  9. 눈금 막대는 nuScenes에만 쓰고 COCO는 썸네일 10장 그대로다(설계에 없던 부분). 1024px 미만에서는 막대가 버튼 아래로 쌓인다(Case 4).
  10. `usePredictions`가 없어졌다. 예측은 장면과 함께 온다(`loadScene`).
  11. 결정 12(기준을 넘으면 박스 선을 하나로 합친다): 글자 그대로는 박스 156개 프레임에서 기준을 넘었다(159 대 150ms/초,
      소프트웨어 53장). 합치지 않았다. 그날 F7 이전 빌드도 기록의 1.7배로 재졌고, 번갈아 잰 비교에서 F7의 악화는 없었다.
      사용자 결정. Edge_F#7 "측정하고 바꾸지 않은 것".
  12. 설계 문서의 사실 하나가 틀렸다: 2.1절은 README에 nuScenes 출처 표시가 없다고 했지만 끝부분에 있었다. 새로 넣지 않고 고쳤다.
  13. 준비 스크립트가 Pillow를 쓴다(이미 설치돼 있어 새로 설치한 것은 없다). 예측 파일 합계는 추정 2.93MB가 아니라 3.22MB다.
  14. 엣지 검증 수정: 프레임이 없는 장면이 지금 화면을 밀어내지 않고, 오류 화면에서도 장면 고르기에 닿는다(Case 1). 점 파일은 자기
      프레임의 것이어야 한다(Case 3). 390px(Case 4, 5).
- 설계대로 유지: mini 전체, 960×540 WebP + 192×108 썸네일, `public/`, 메모리의 박스로 직접 검색(미리 계산한 요약 없음), 점은 JSON,
  장면·검색 상태는 page의 훅(store 그대로), 세 번째 모드 Explore, 눈금 막대, 장면을 바꿔도 캔버스 유지(선택 해제, 재생 정지,
  필터와 모드 유지, 다음 장면이 올 때까지 이전 장면 유지), 지금 장면은 바로 채점, 검수 기록은 localStorage, YOLO는 원본 사진,
  `page.tsx`는 F7이 건드리는 부분만 분리, 짧은 클래스 이름과 회색 기본색, 낮/밤은 장면 설명 글에서, 하루짜리 캐시 헤더, 새 라이브러리 없음.
- 포트폴리오 표기(설계 문서 9장, 2026-11-27 확정): 선택지 A(경향을 조건과 함께). 낮 64% 대 밤 33%는 "관찰됐다"로 쓰고 "밤 장면은 주행
  1회"를 붙인다. 전체 숫자를 모델 성능이라 부르지 않고 원인을 주장하지 않는다. 같은 한계가 화면에도 적혀 있다.
- 남은 것:
  - **배포하지 않았다.** Vercel에 정적 파일 152MB를 올려 본 적이 없다(문서에 한도가 없을 뿐이다).
  - 박스 선을 하나로 합치기(결정 12): GPU에서 프레임률이 떨어지면 할 일.
  - 9Mbps에서는 재생 중 절반쯤의 프레임에서 사진이 늦다(0.4초 이하). Explore에 들어가는 데 약 0.7초.
  - "근처에 정답이 없는 헛짚음" 약 1,380개가 무엇인지는 아직 모른다. 이제 Explore로 볼 수 있다.
  - 평가를 단단하게 만드는 후보(주행 단위 표, 거리를 맞춘 낮/밤 비교, 헛짚음 표본 검수, 카메라 평면에 걸친 박스의 정답 등)는
    설계 문서 13장에 있다. 계획된 것은 아니다.
  - README는 데이터 부분 말고는 오래됐다(테스트 386개, F3~F6 내용 없음).
  - COCO 모드: 계속 보류.
- Edge refs: Edge_F#7 Case 1~9, "F7이 만든 것이 아닌 것", "측정하고 바꾸지 않은 것", "확인하지 못한 것".
-->

## F7.5 — Evaluation you can trust ✅ Done (2026-11-27; F7.5-A … F7.5-F)
- **What this is:** not a new evaluation feature. F7 made the app score all of nuScenes-mini, and some
  of what it then showed could not be vouched for — above all 1,452 of the 3,514 false alarms (41 %)
  that have no label nearby: model mistakes, or real objects nuScenes did not label? "The limit is
  written down" is honest but does not make the result usable. F7.5 is "bundle A" of the re-check in
  `F7_scene_exploration.md` §13.1. The number 7.5 keeps "F8 = bird's-eye box editing" unchanged
  (as F6.5 did).
- **Design doc:** `docs/plan-feature/F7.5_trustworthy_evaluation.md` (approved 2026-11-27: decision 1 =
  start with a sample of 100, decision 2 = layout B, a report window; the other twelve built as
  recommended and adjusted from captures). Mockups, per-step captures, edge captures and the raw
  pass / fail output: `docs/plan-feature/assets/F7.5/` (`compare.html`, `steps.html`).
- **Goal:** make what the evaluation already shows trustworthy — without changing a scoring rule.
- **Scope (as built):**
  - **F7.5-A — logic** (no visual change): `lib/sampling` (seeded order and its first N, the 95 %
    interval of a share, verdict summary and "next unjudged", availability, wording, the export
    format `false-alarm-sample@1`); `lib/evaluation` (`listUnlabelledFalseAlarms` in a fixed order,
    `summarizeDrives`, `compareByDistance` + `distanceGap`, `describeWeights` /
    `describeModelConditions`, `cameraOfPredictionId`, `IOU_CHOICES`); `evaluateScenes` also returns
    the recall bands and the distinct scored objects of every scene and group; a third review scope
    `nuscenes-false-alarms`.
  - **F7.5-B — sample check:** "Sample check" in evaluate mode. A seeded random 100 of the 1,452 (the
    same boxes in the same order every time; 200 / 300 extend the same order), one box at a time: the
    scene, frame and camera of the box open and the photo zooms on it. `A` real object, label missing
    / `R` model wrong / `U` unclear (the F4 keys), auto-advance to the next unjudged box across scenes,
    `C`, `J` / `K`, export. Every result is worded as a sample: "41 of 100 sampled boxes → about
    32–50 % of all 1,452".
  - **F7.5-C — IoU choice + conditions line:** `Min overlap (IoU) [0.3 | 0.5]` next to the score
    slider (default 0.3, so no existing number moves); one line in the panel: `yolov8n · no
    fine-tuning · input 1280 · score ≥ 0.25 · IoU ≥ 0.3`.
  - **F7.5-D — report window:** "Report" in the top bar → laid over the list and the 3D view (canvas
    kept), Esc closes: conditions first, totals with "654 distinct objects in 8 drives", the
    unchecked false alarms / the sample's estimate, recall per drive (8 rows), day vs night at the
    same distance (10 rows, "night = 1 drive", how much of the gap the distance mix accounts for).
  - **F7.5-E — README:** a "카메라 탐지 평가 결과" section (conditions, totals at both IoUs, the drive
    table, day / night incl. per class and per band, the sample check's method, ten limits, the
    relation to the official nuScenes evaluation) and the stale parts (tests 386 → 989, single camera
    / single scene, structure, future work). A résumé one-liner was drafted for the user (three
    options; the user decides).
  - **F7.5-F — edge review** (run before fixing; two real problems, Edge_F#7.5 Cases 1–2, and a third —
    the report title cut at 390 px — found by eye in an edge capture), then these documents.
- **Done when (design doc §8) — met, verified by driving the real app with Playwright on the final
  production build** (B 135, C 74, D 51, edge 48, floor cost 5, and 30 regression checks of the F4–F7
  flows = 343 checks; 362 after the follow-up of change 14, which added 19):
  - Every number locked before F7.5 is unchanged: scene-0916 first ten frames 91 / 83 / 13 / 26 (front)
    and 349 / 182 / 107 / 180 (60 photos), frame 6 in 3D 28 / 16 / 17, all 404 frames 6,726 / 5,292 /
    3,514 / 5,278, "person within 20 m ≥ 5" 177 frames in 7 scenes, "model missed ≥ 15" 135.
  - Newly locked by tests on the shipped files: the population is 1,452 boxes and is the SAME set at
    IoU 0.3 and 0.5 (and equals Explore's "unlabelled" count); IoU 0.5 → 5,462 / 6,556 / 5,231 /
    5,278, P 51.1 % / R 45.4 %, day 4,659 / 8,916, night 803 / 3,102 — the values the F7 probe
    reported; 654 distinct scored objects (483 day, 171 night); the eight drive rows; the ten distance
    rows; night recall re-weighted to the day distance mix 33.9 % (plain 32.7 %); the first five boxes
    of the sample.
  - The sample is the same after a reload, another slider position or another IoU choice; verdicts
    survive a reload and never appear in the label review, its progress or the `review@2` export.
  - With IoU 0.5 chosen, Explore still finds 135 / 177 frames.
  - The 3D canvas is never re-created: entering / leaving the sample check, stepping across scenes,
    changing the IoU, opening / closing the report.
  - Text is checked BY POSITION at 1536×700, 1440×900, 1280×720, 1024×768 (and 390×844, 1536×640,
    1024×640 in the edge review): nothing cut (`scrollWidth ≤ clientWidth`), nothing outside its
    panel, the verdict buttons, the estimate sentence and the scene's precision / recall visible
    without scrolling, bars one line, no page scroll.
  - 3D floor cost unchanged: the 40-box frame draws in 41 calls (1440×900) / 42 (1536×700), also in
    evaluate mode and with the report open.
  - The F4–F7 flows that share code F7.5 touched still work (30 checks written for this, since the
    F7 scripts did not survive the session change): label verdicts / reasons / note / N / export
    (`review@2`, no sample records) / reload, `]` and the automatic camera, practice blocking
    evaluate, the outcome chip, a false-alarm selection, the score slider and Reset, "Crowded" 177,
    opening a hit in another scene (lands on its frame, selects nothing), K, the scene picker, COCO.
  - Tests **861 → 989**. `tsc --noEmit` 0 errors. CI lint 0 errors (19 pre-existing warnings).
    Production build passes.
- **Measurements (production build, software GL, 2026-11-27, ONE run each — indicative):** open the
  report 94 ms; enter the sample check (score all scenes, draw the sample, open box 1 in another scene)
  139 ms; verdict → next box in another scene 41 ms, in the same scene 24 ms.
- **Changes from the plan, and why:**
  1. **The photo follows a model box through `useActiveCamera(…, preferred)` + `cameraOfPredictionId`,
     not through `lib/cameras/pick.ts`** as the design listed. `lib/evaluation` already imports
     `lib/cameras`; the reverse import would be a cycle.
  2. **`match.ts` was touched in one word:** `NEAREST_MIN_IOU` is exported (it is the definition of "no
     label nearby", which the export states). Its value and use are unchanged; the design said the
     file would not be touched.
  3. **Verdict captions are `Real object` / `Model wrong` / `Unclear`** (full names in tooltips and the
     status line). The first captions ("Real · label missing") were cut at every width — the step
     script passed, the capture showed it. The script then got a check for truncated text.
  4. **The report has three columns only from 1536 px** (design: 1400), two from 1280, one below; a
     drive row is two lines (date / place); on a phone the tables scroll sideways inside their block.
     The place names ("singapore-hollandvillage") did not fit the planned single-line cell.
  5. **Entry points** (the design did not place them): "Sample check" in the filter bar and in the
     report; "Report" in the top bar and as a link under the panel's "All scenes".
  6. **Cost of the IoU control and the entry button: the class chips have less room** — 368 px at
     1024 px (measured; about 570 before, computed). Below 1280 px the captions shorten ("IoU",
     "Sample"), the notes show from 1440 px, and the 0.5 note is "benchmark value" (the long
     explanation is in the tooltip and the panel).
  7. **A verdict is accepted only after its box has been on screen for 400 ms** (not in the design).
     Edge review: "A" then "R" with no pause judged the second box unseen (Edge_F#7.5 Case 1).
  8. **J / K with no sampled box selected resume at the first box without a verdict** (was: box 1).
  9. **The sample-check handlers moved to `useSampleCheckController`** after the first cut put ~330
     lines into `page.tsx` against the design's own rule; the user approved the move. `page.tsx` is
     2,132 lines (1,904 before F7.5): the hook call, the mode flags and the slot wiring remain.
     "Open a frame and select something in it" is the one `handleOpenHit` for search hits and sampled
     boxes.
  10. **The distance sentence subtracts the PRINTED percentages** ("1.2 of the 31.4 points"): the
      unrounded difference is 31.3, which a reader subtracting 64.1 − 32.7 would see as an error.
  11. **The panel header now says what was scored** ("6 cameras · 246 photos"); how it was scored is
      the conditions line.
  12. **One existing test changed its expectation:** "the review store starts with two empty scopes"
      → three.
  13. **The README states the sample check's method but not its result** — the user had not judged
      the sample when the feature closed; the line says so.
  14. **(After the feature was pushed — found by the user on first real use.) Looking at another
      camera no longer loses the box.** A thumbnail click deselected the sampled box (the F6 rule "a
      prediction id is dropped when another camera's photo is shown") and it did not come back: no
      yellow box, ZOOM identical to FULL. Now, in the sample check, the box stays selected while
      another camera OF ITS OWN FRAME is on screen; the panel says "Showing FR — the box is in the F
      photo" with a "Show the box" button; the box's thumbnail carries the marker; its row in the
      list always returns to its photo. Another frame still deselects. None of the 313 + 30 checks
      had clicked a thumbnail during the sample check (Edge_F#7.5 Case 5).
  15. **(After the feature was pushed.) The user judged the sample, so change 13 no longer holds.**
      All 100 boxes, one reviewer, 2026-11-27: real object without a label 83, model wrong 5,
      unclear 12 → "real objects without a label" estimated at about 75–89 % of the 1,452 (model
      wrong about 2–11 %). The exported file is kept at
      `docs/evaluation/false-alarm-sample_20261127-1018.json` (47 KB); it was checked against the
      shipped sample (same 100 boxes in the same order, summary = sum of its items). The README
      carries the result with its conditions and one reading limit found while writing it: "no
      label" means no label of THIS project's ground truth (projected 3D boxes) in that photo —
      whether nuScenes has no annotation or the projection dropped it was not separated. Precision
      is not recomputed. Of the 83, 62 are boxes under 50 px high (of 900).
  16. **(Decision, 2026-11-27.) The UI stays English.** The user considered a Korean UI or a
      language toggle before recording GIFs and settled on English (HANDOFF 3.6).
- **Kept as designed:** simple random sample from a fixed order with a fixed seed; population at the
  FIXED default rules (never the slider's); the F4 keys and the review store (third scope); a separate
  export format (`review@2` untouched); estimates always with sample size and range, all three
  verdicts over the same denominator, no "≈ N boxes" conversion; a state of evaluate mode, not a
  fourth mode; judging on the shipped 960×540 photos; two IoU values, not a slider; "objects" =
  distinct objects with a scored label; bands need ≥ 50 labels in both groups; "no fine-tuning" read
  from the weights file name and claimed only for a known release; no re-scoring from the verdicts;
  no new library; `viewer-store`, `lib/search`, the data files and both scripts untouched.
- **Open / deferred:**
  - **The sample has not been judged** (the user does it; whether the result goes into the README is
    the user's decision). Verdicts live in the browser of the port they were given on — export them.
  - **Vercel deployment still unverified** (carried from F7; the user reported no status).
  - The evaluation panel's "… model boxes matched a la…" line is cut at 1024 px — present before F7.5
    (`truncate` at a 360 px panel), reported, not changed.
  - The official nuScenes evaluation removes rack bikes from BOTH labels and predictions; this tool
    removes predictions only (Edge_F#7.5 "Found, not caused by F7.5"). A scoring rule — not changed.
  - No "clear all sample verdicts" control and no import of an exported file.
  - The README's eight animated captures at the top show the pre-F3 screen; Lighthouse was not
    re-measured.
  - Bundles B and C of `F7_scene_exploration.md` §13.1 (PR curve / AP, confusion matrix, rule changes,
    2D drawing, prediction upload; night scenes from other drives, 3D predictions) — not started.
  - COCO mode: still on hold.
- **Edge refs:** Edge_F#7.5 Cases 1–4 + "Checked, no change needed" + "Found, not caused by F7.5" +
  "Could not be verified".

<!-- KO (move to a localized file)
## F7.5 — 평가 결과를 믿을 수 있게 ✅ 완료 (2026-11-27; F7.5-A ~ F7.5-F)
- 무엇인가: 새 평가 기능이 아니다. F7로 nuScenes-mini 전체를 채점하게 됐는데, 화면이 보여 주는 결과 중 맞는지 모르는 것이
  있었다. 가장 큰 것이 헛짚음 3,514개 중 "근처에 정답이 없는" 1,452개(41%)다: 모델이 틀린 것인지, nuScenes에 정답이 빠진
  실제 물체인지. "한계를 적어 두었다"는 정직하지만 결과를 쓸 수 있게 하지는 않는다. F7.5는 `F7_scene_exploration.md`
  13.1의 "묶음 가"다. 번호 7.5는 "F8 = 위에서 본 화면에서 3D 박스 수정"을 그대로 두기 위한 것이다(F6.5의 전례).
- 설계 문서: `docs/plan-feature/F7.5_trustworthy_evaluation.md`(2026-11-27 승인. 결정 1 = 표본 100개로 시작, 결정 2 = 배치
  B(보고서 창), 나머지 12개는 추천안으로 만들고 캡처를 보며 조정). 시안, 단계별 캡처, 엣지 캡처, 통과/실패 출력 원문:
  `docs/plan-feature/assets/F7.5/`.
- 목표: 평가가 이미 보여 주는 결과를 믿을 수 있게 한다. 채점 규칙은 바꾸지 않는다.
- 범위(만든 것):
  - F7.5-A 로직(화면 변화 없음): `lib/sampling`(고정 시드로 섞은 순서와 그 앞 N개, 비율의 95% 범위, 판정 요약과 "다음
    미판정", 표본을 만들 수 있는지, 문구, 내보내기 형식 `false-alarm-sample@1`), `lib/evaluation`(고정된 순서의
    `listUnlabelledFalseAlarms`, `summarizeDrives`, `compareByDistance` + `distanceGap`, `describeWeights` /
    `describeModelConditions`, `cameraOfPredictionId`, `IOU_CHOICES`). `evaluateScenes`가 장면과 무리마다 거리 구간과
    채점된 서로 다른 물체도 준다. 검수 기록의 세 번째 구역 `nuscenes-false-alarms`.
  - F7.5-B 표본 검수: 평가 모드의 "Sample check". 1,452개 중 고정 시드로 뽑은 100개(다시 열어도 같은 박스, 같은 순서.
    200 / 300은 같은 순서를 이어 쓴다)를 한 장씩: 그 박스의 장면, 프레임, 카메라가 열리고 사진이 그 박스로 확대된다.
    `A` 진짜 물체인데 정답 빠짐 / `R` 모델이 틀림 / `U` 애매함(F4의 키), 장면을 넘어 다음 미판정 박스로 자동 이동, `C`,
    `J` / `K`, 내보내기. 결과는 항상 표본으로 쓴다: "41 of 100 sampled boxes → about 32–50% of all 1,452".
  - F7.5-C IoU 고르기와 조건 한 줄: 점수 슬라이더 옆 `Min overlap (IoU) [0.3 | 0.5]`(기본 0.3이라 기존 숫자는 그대로),
    패널의 한 줄 `yolov8n · no fine-tuning · input 1280 · score ≥ 0.25 · IoU ≥ 0.3`.
  - F7.5-D 보고서 창: 맨 위 줄의 "Report" → 목록과 3D 화면 위에 뜬다(캔버스 유지), Esc로 닫는다. 조건이 먼저, 전체 숫자와
    "서로 다른 물체 654개, 주행 8번", 확인되지 않은 헛짚음 / 표본의 추정, 주행별 Recall 8줄, 같은 거리끼리의 낮/밤 10줄
    ("night = 1 drive", 차이 중 거리 분포가 설명하는 몫).
  - F7.5-E README: "카메라 탐지 평가 결과" 절(조건, 두 IoU의 전체 숫자, 주행 표, 낮/밤(클래스별, 구간별 포함), 표본 검수
    방법, 한계 10가지, nuScenes 공식 평가와의 관계)과 낡은 부분(테스트 386 → 989, 단일 카메라 / 단일 장면, 구조, 향후
    방향). 이력서 한 줄 초안 3개를 사용자에게 보였다(정하는 것은 사용자).
  - F7.5-F 엣지 검증(고치기 전에 먼저 돌림. 진짜 문제 2건, Edge_F#7.5 Case 1~2. 그리고 엣지 캡처를 눈으로 보다 찾은 세 번째:
    390px에서 보고서 제목이 잘림), 그리고 이 문서들.
- 완료 기준(설계 문서 8장): 충족. 마지막 배포용 빌드에서 실제 앱을 조작해 확인(B 135, C 74, D 51, 엣지 48, 바닥 비용 5
  = 313항목, 그리고 F4~F7의 기존 흐름 확인 30항목 = 343항목. 달라진 점 14의 수정 뒤에는 19항목이 늘어 362항목).
  - F7.5 전에 잠긴 숫자는 모두 그대로다: scene-0916 첫 10프레임 91 / 83 / 13 / 26(앞), 349 / 182 / 107 / 180(60장),
    6번 프레임 3D 28 / 16 / 17, 전체 404프레임 6,726 / 5,292 / 3,514 / 5,278, 검색 177프레임(장면 7개) / 135프레임.
  - 새로 잠근 것(실제 파일로 계산): 모집단 1,452개이고 IoU 0.3과 0.5에서 같은 박스들이다(Explore의 "unlabelled" 수와도
    같다). IoU 0.5 → 5,462 / 6,556 / 5,231 / 5,278, Precision 51.1% / Recall 45.4%, 낮 4,659 / 8,916, 밤 803 / 3,102
    (F7 때 조사한 값). 채점된 서로 다른 물체 654개(낮 483, 밤 171). 주행 8줄. 거리 구간 10줄. 거리 분포를 낮에 맞춘 밤
    Recall 33.9%(그대로는 32.7%). 표본의 첫 다섯 박스.
  - 표본은 새로 고쳐도, 슬라이더를 옮겨도, IoU를 바꿔도 같다. 판정은 새로 고쳐도 남고, 정답 박스 검수와 그 진행률,
    `review@2` 내보내기에는 나타나지 않는다.
  - IoU 0.5를 고른 채로도 Explore는 135 / 177프레임을 찾는다.
  - 3D 캔버스는 다시 만들어지지 않는다: 표본 검수 여닫기, 장면을 넘는 넘김, IoU 바꾸기, 보고서 여닫기.
  - 글자는 위치로 확인했다(1536×700, 1440×900, 1280×720, 1024×768. 엣지 검증에서 390×844, 1536×640, 1024×640): 잘린
    글자 없음(`scrollWidth ≤ clientWidth`), 패널 밖으로 나간 것 없음, 판정 버튼과 추정 문장과 이 장면의 Precision /
    Recall이 스크롤 없이 보임, 줄들이 한 줄, 페이지 스크롤 없음.
  - 3D 바닥 비용 그대로: 박스 40개 프레임의 그리기 호출 41번(1440×900) / 42번(1536×700). 평가 모드와 보고서를 연
    상태에서도 같다.
  - F7.5가 건드린 코드를 함께 쓰는 F4~F7의 흐름이 그대로다(이번에 새로 만든 30항목. F7 때의 스크립트는 세션이 바뀌며 남아
    있지 않았다): 정답 박스 판정 / 사유 / 메모 / N / 내보내기(`review@2`, 표본 기록 없음) / 새로 고침, `]`와 자동 카메라,
    연습 중 평가 막힘, 결과 칩, 헛짚음 선택, 점수 슬라이더와 Reset, "Crowded" 177, 다른 장면의 검색 결과 열기(그 프레임으로
    가고 아무것도 선택하지 않음), K, 장면 고르기, COCO.
  - 테스트 861 → 989. `tsc --noEmit` 오류 0. CI 린트 오류 0(기존 경고 19개). 배포용 빌드 성공.
- 측정(배포용 빌드, 소프트웨어 렌더링, 2026-11-27, 각각 한 번씩 잰 참고값): 보고서 열기 94ms, 표본 검수 들어가기(전체
  장면 채점, 표본 뽑기, 다른 장면의 1번 박스 열기) 139ms, 판정 → 다른 장면의 다음 박스 41ms, 같은 장면 24ms.
- 계획과 달라진 점과 이유:
  1. 사진이 모델 박스의 카메라를 따라가게 하는 것을 `lib/cameras/pick.ts`가 아니라 `useActiveCamera(…, preferred)` +
     `cameraOfPredictionId`로 했다. `lib/evaluation`이 이미 `lib/cameras`를 불러오고 있어 반대 방향은 순환이 된다.
  2. `match.ts`를 한 단어 건드렸다: `NEAREST_MIN_IOU`를 export 했다("근처에 정답 없음"의 정의이고 내보내기 파일이 그 값을
     적는다). 값과 쓰임은 그대로다. 설계는 이 파일을 건드리지 않는다고 했다.
  3. 판정 버튼 이름을 `Real object` / `Model wrong` / `Unclear`로 줄였다(풀어 쓴 이름은 툴팁과 상태 줄에). 처음 이름은
     모든 폭에서 잘렸다. 단계 스크립트는 통과했고 캡처를 눈으로 보다 찾았다. 그 뒤 스크립트에 잘린 글자 검사를 더했다.
  4. 보고서의 세 칸 배치는 1536px부터다(설계는 1400). 1280부터 두 칸, 그 아래 한 칸. 주행 표의 한 줄은 두 줄 높이(날짜 /
     장소)이고, 휴대폰에서는 표가 그 칸 안에서 옆으로 스크롤된다. 장소 이름이 계획한 한 줄 칸에 들어가지 않았다.
  5. 들어가는 자리(설계가 정하지 않았다): "Sample check"는 위쪽 줄과 보고서에, "Report"는 맨 위 줄과 패널의 "All
     scenes" 아래 링크에.
  6. IoU 버튼과 들어가는 버튼의 대가: 클래스 칩의 자리가 줄었다. 1024px에서 368px(잰 값. 그 전은 약 570px, 계산값).
     1280px 아래에서는 이름을 줄이고("IoU", "Sample"), 설명 글은 1440px부터 보이며, 0.5의 설명은 "benchmark value"다.
  7. 판정은 그 박스가 화면에 400ms 있은 뒤에만 받는다(설계에 없던 것). 엣지 검증: "A" 다음 바로 "R"을 누르면 두 번째
     박스가 보이기도 전에 판정됐다(Edge_F#7.5 Case 1).
  8. 표본의 박스가 선택돼 있지 않을 때 J / K는 판정이 없는 첫 박스로 간다(전에는 1번).
  9. 표본 검수의 핸들러를 `useSampleCheckController`로 옮겼다. 처음에는 약 330줄이 `page.tsx`에 들어가 설계 문서의
     규칙을 어겼고, 사용자가 옮기는 것을 승인했다. `page.tsx`는 2,132줄(F7.5 전 1,904줄)이다. "프레임을 열고 그 안의 것을
     선택"은 검색 결과와 표본의 박스가 `handleOpenHit` 하나를 쓴다.
  10. 거리 문장은 화면에 찍힌 퍼센트끼리 뺀다("31.4점 중 1.2점"). 반올림 전의 차이는 31.3이라, 64.1 − 32.7을 해 본
      사람에게는 틀린 숫자로 보인다.
  11. 패널 제목 옆은 무엇을 채점했는지("6 cameras · 246 photos")를 말한다. 어떻게 채점했는지는 조건 한 줄이다.
  12. 기존 테스트 한 곳의 기대값이 바뀌었다: "검수 저장소는 빈 구역 2개로 시작" → 3개.
  13. README에는 표본 검수의 방법만 있고 결과는 없다. 기능을 마칠 때까지 사용자가 표본을 판정하지 않았다(그렇게 적었다).
  14. (push한 뒤, 사용자가 처음 실제로 써 보다 찾음) 다른 카메라를 봐도 박스가 풀리지 않는다. 전에는 썸네일을 누르면 표본의
      박스 선택이 풀렸고(F6의 규칙 "다른 카메라의 사진이 나오면 예측 ID를 버린다") 돌아와도 살아나지 않았다: 노란 박스가 없고
      ZOOM이 FULL과 같았다. 이제 표본 검수에서는 **그 박스의 프레임을 다른 카메라로 보는 동안** 선택이 유지되고, 패널이
      "Showing FR — the box is in the F photo"와 "Show the box" 버튼을 보이며, 그 박스의 썸네일에 표시가 붙고, 목록의 줄을
      누르면 항상 그 사진으로 돌아간다. 다른 프레임으로 가면 여전히 풀린다. 확인 343항목 중 표본 검수에서 썸네일을 눌러 본
      것이 하나도 없었다(Edge_F#7.5 Case 5).
  15. (push한 뒤) 사용자가 표본을 판정했다. 그래서 달라진 점 13은 이제 맞지 않는다. 100개 전부, 검수자 1명, 2026-11-27:
      정답 없는 실제 물체 83, 모델이 틀림 5, 애매함 12 → "정답 없는 실제 물체"는 1,452개의 약 75~89%로 추정(모델이 틀림은
      약 2~11%). 내보낸 파일은 `docs/evaluation/false-alarm-sample_20261127-1018.json`(47KB)에 두었고, 프로젝트가 뽑는
      표본과 대조했다(같은 100개, 같은 순서, 요약 = 항목의 합). README에 조건과 함께 실었고, 쓰면서 찾은 읽는 법의 한계
      하나도 적었다: "정답이 없다"는 이 프로젝트의 정답(3D 박스의 투영)이 그 사진에 없다는 뜻이고, nuScenes에 라벨이 없는
      것인지 투영에서 빠진 것인지는 가리지 않았다. Precision은 고쳐 계산하지 않는다. 83개 중 62개는 높이 50px 미만(900 중)이다.
  16. (결정, 2026-11-27) 화면은 영어로 둔다. 사용자가 GIF를 찍기 전에 한글 화면과 한/영 전환을 검토하고 영어로 확정했다
      (HANDOFF 3.6).
- 설계대로 둔 것: 고정된 순서에서 고정 시드로 뽑는 단순 무작위 표본, 모집단은 고정 규칙(슬라이더의 값이 아님), F4의 키와
  검수 저장소(세 번째 구역), 별도의 내보내기 형식(`review@2`는 그대로), 추정에는 항상 표본 크기와 범위, 세 판정의 분모는
  같음, "약 N개"로 환산하지 않음, 평가 모드 안의 상태(네 번째 모드 아님), 실린 960×540 사진으로 판정, IoU는 두 값
  (슬라이더 아님), "물체 수"는 채점된 서로 다른 물체, 구간은 두 무리 모두 정답 50개 이상, "추가 학습 없음"은 가중치 파일
  이름으로 읽고 알려진 배포 파일일 때만 말함, 판정 결과로 다시 채점하지 않음, 새 라이브러리 없음, `viewer-store`와
  `lib/search`와 데이터 파일과 스크립트 두 개는 건드리지 않음.
- 남은 것 / 미룬 것:
  - 표본은 아직 판정하지 않았다(사용자가 한다. README에 넣을지도 사용자가 정한다). 판정은 그 포트의 브라우저에만 있다.
    내보내 둘 것.
  - Vercel 배포는 여전히 확인하지 못했다(F7에서 넘어온 것. 사용자가 결과를 알려 주지 않았다).
  - 평가 패널의 "… model boxes matched a la…" 줄이 1024px에서 잘린다. F7.5 전부터 있던 것(360px 패널의 말줄임)이라 알리고
    고치지 않았다.
  - nuScenes 공식 평가는 거치대 안의 자전거를 정답과 예측 양쪽에서 뺀다. 이 도구는 예측만 뺀다(Edge_F#7.5). 채점 규칙이라
    바꾸지 않았다.
  - "표본 판정 모두 지우기"와 내보낸 파일 다시 불러오기는 없다.
  - README 맨 위의 움직이는 그림 8장은 F3 전의 화면이다. Lighthouse는 다시 재지 않았다.
  - `F7_scene_exploration.md` 13.1의 묶음 나, 묶음 다는 시작하지 않았다.
  - COCO 모드: 계속 보류.
- Edge refs: Edge_F#7.5 Case 1~4, "확인했고 바꿀 것이 없던 것", "F7.5가 만든 것이 아닌 것", "확인하지 못한 것".
-->

## F8 — Editing a 3D box in the top view ✅ Done (2026-11-27 … 28; F8-0, A … G)

- **What it is:** the reviewer can now change a 3D box, not only judge it. Seen from above a 3D box
  is a rotated rectangle, so position, length / width and heading are edited there by dragging;
  height and the vertical position are numbers. **The dataset is never modified:** an edit is a
  separate record laid over the label, shown as "edited" (never "correct"), and can be taken back.
- **Design doc:** `docs/plan-feature/F8_bev_box_edit.md` (approved 2026-11-27: layout "A + B" —
  focus view by default, `V` puts the 3D view next to it; entrance animation ④; candidates ㉰ and ㉮
  in, ㉯ out; the three small extras in). Mock-ups, step captures, raw pass / fail output and the
  check scripts: `docs/plan-feature/assets/F8/` (`compare.html`, `motion.html`, `steps.html`,
  `checks/`).
- **Steps:**
  - **F8-0 — top bar** (found while measuring, not F8): in review mode the bar wrapped onto the
    filter bar at 1024 px. The app name is hidden below 1280 px.
  - **F8-A — logic and storage** (no visual change): `lib/editing` (the seven numbers of a box, the
    top-view projection, what a drag does, what changed, the overlay, the undo history, validation
    of stored values), `lib/nuscenes/box-views` (ONE function builds a box in the 3D view and in a
    photo — the parser and the editor both call it; the parser's output is byte-identical before and
    after, SHA-256 over 18,538 boxes and 22,081 rectangles), `store/edit-store`.
  - **F8-B — the editor's frame:** enter with `E` or the "Edit box" button, leave with `Esc`; focus
    view / split view; the top view (SVG for boxes and handles, one Canvas 2D for the points); the
    edit bar; the panel; the entrance animation (0.32 s, none with reduced motion).
  - **F8-C — changing a box:** drag to move, sides and corners to resize (the opposite side / corner
    stays), the knob to turn, five number fields. While dragging, the 3D view and all six photos
    follow; on release the edit is stored and is one undo step. Undo / Redo / Revert to label.
  - **F8-D — "edited" marks and keys:** a pencil on the list row, "· N edited" on the 3D name tag,
    "N edited" in the top bar, an "Edited" row in Selected, "in label" next to the LiDAR count;
    arrows 5 cm (Shift 50 cm), `Ctrl+Z`, `Ctrl+Shift+Z` / `Ctrl+Y`.
  - **F8-E — export and practice:** the export is `review@3` (a row = a box with a verdict OR an
    edit; `edit: null | {original, edited, change, editedAt}`; `verdict` may be null;
    `summary.edited`; 15 more CSV columns). In practice mode, after "Reveal answers", every edited
    box is measured against the real label (centre / size / heading, as shown → as edited).
  - **F8-F — the second pass:** in the editor "Rejected 2 / 4 ‹ ›", `N` / `P`: the next / previous
    rejected box in scene → frame → box order, across scenes, the editor following. The "N
    rejected" count in the top bar is a button that does the same from the review screen.
  - **F8-G — edge review** (run before fixing: 63 / 68; three real problems plus one the script did
    not catch — Edge_F#8 Cases 7–9), the final re-run and the documents.
- **Done when (all met):**
  - Scope ①–⑥ of the session brief: the top view with the nearby points ✓; move / length / width /
    heading by dragging, height by number ✓; the label is never modified, an edit is an overlay
    record, marked and revertible ✓; undo / redo ✓; the photos (six cameras) and the 3D view follow
    while editing ✓; the export carries what changed, format version raised ✓.
  - **Nothing that was locked changed.** Edited boxes take no part in evaluation, search or the
    sample check: scene-0916 first ten frames 91 / 83 / 13 / 26 (front), 349 / 182 / 107 / 180 (60
    photos), frame 6 colours 28 / 16 / 17; all 404 frames 6,726 / 5,292 / 3,514 / 5,278; IoU 0.5
    5,462 / 6,556 / 5,231 / 5,278; "Crowded" 177 frames in 7 scenes; the sample population 1,452 and
    its order. Checked with an edited box on screen (`checks/c.js`) and by the F7.5 scripts.
  - Stored reviews (three scopes) are read as before and are byte-identical after edits; edits live
    under their own key (`ai-detection-viewer.box-edits`, scopes `nuscenes` / `nuscenes-practice`).
  - `docs/evaluation/` and the README's 83 / 5 / 12 untouched.
  - The 3D canvas is never re-created (entering, leaving, switching the view, another scene). Floor
    cost unchanged: 41 draw calls (1440×900) / 42 (1536×700) for the 40-box frame; handles exist only
    for the box being edited, and in SVG, not in the 3D scene.
  - Immutable Rules: #1 ids untouched (an edit is keyed by the same frame id + object id); #2 the
    edited box is `(current frame, selectedObjectId)` — no second selection; #3 every calculation is
    a pure function outside components and the store, tested; #5 the editor is a state of Review —
    in focus view it covers the 3D view on purpose while a box is worked on, split view keeps both;
    #6 the screen says "edited", never "correct", and "practice label" on the practice set.
- **Tests / checks:**
  - Unit tests **989 → 1,183** (`lib/editing` 127, `box-views`, transforms, `edit-store`, export
    `review@3` 14, `closeness` 11, `rejected` 18, keys). `tsc --noEmit` 0 errors. CI lint 0 errors
    (19 pre-existing warnings). Production build passes.
  - Real app, production build, port 3100: step 0·B **142**, C **77**, D **85**, E **68**, F **52**
    + **14**, edge **73** — 511 checks, all passing on the final build — and the F7.5 scripts
    (**362**) on the same build. `checks/reg.js` of F7.5 had one expected string changed
    (`review@2` → `review@3`).
- **Measurements (production build, headless Chromium, 1536×700):**
  - Dragging, one pointer move per painted frame, integrated GPU (Intel UHD), median of 3 × 3 s:
    156-box frame 41–42 fps → **60 fps**, 72-box frame 59–60 fps. Software GL: 8–11 fps while
    dragging (a CPU-rendered check environment, not a user's).
  - Points: 5,659 SVG circles tripled the work per pointer move; one Canvas 2D draws them in under a
    millisecond (measured before the design).
  - The parser's values vs the file's: centre within 2.3e-13 m, size exact, rotation within
    0.000006° (18,538 boxes); every shipped box is a pure yaw (tilt ≤ 0.000001°).
  - Not measured: the user's own browser, the RTX 4060.
- **Changes from the plan, and why:**
  1. **Moving a box keeps its height above the map** (design: "along the car's floor plane"). With
     the floor plane, a drag changed the up / down number and resizing followed a different rule.
     Now the top view changes x, y, width, length and yaw only. Cost: on a slope a box moved far
     must be put back on the ground by number (about 8 cm per metre on the steepest frame).
  2. **"Up / down" is measured at the box's bottom** against the label's bottom, so that making a
     box taller does not also "raise" it.
  3. **Undo / Redo / Revert landed in step C**, not D — they are the same code as "store on release".
  4. **The list is not drawn while editing** (it cost the drag its frame rate), **a fully covered 3D
     cell is not painted** (also for the F7.5 report), **the 3D cell is `isolate`d** (its name tag
     showed through), **no handles below 24 px**, **small boxes are zoomed in further**, **the
     number fields are in two columns** — all found by the step scripts or captures.
  5. **"N edited" in the top bar appears from 1440 px** (design: 1280 px), 1536 px on the practice
     set: measured, the bar wrapped otherwise.
  6. **Two top-bar problems that predate F8 were fixed** because F8 adds to that bar: "Not saved" at
     1280–1320 px, and practice mode at 1280–1320 px (Edge_F#8 Cases 1–2).
  7. **There is no "Revert" outside the editor** — outside it there is no undo to take a wrong click
     back.
  8. **A run of arrow presses (less than 0.8 s apart) is one undo step** — a held key repeats about
     30 times a second.
  9. **The export's `change` also has `liftMetres`**, and the CSV 15 new columns, not 13: the screen
     says "raised 0.20 m", so the file must. **`review@2` is no longer written.**
  10. **"Reset reviews" keeps the edits** and says so; a file can be downloaded with edits and no
      verdicts.
  11. **In practice mode the editor says "practice label"** — steps B and C had called a
      deliberately wrong box "the nuScenes label" (Edge_F#8 Case 4).
  12. **The practice table also lists edited boxes nothing was planted on** (how far the edit took
      them from the real label). After an edit the answers are hidden again.
  13. **The walk (step F) was designed while building** — the design had one line. Keys `N` / `P`,
      order scene → frame → box, wrapping, filtered-out and "unsure" boxes excluded, the count in
      the top bar as the entry from the review screen (approved 2026-11-28).
  14. **A drag that ends on another box is dropped**, and the walk waits for a drag to end (Case 5).
  15. **The undo steps start again when the stored box changes from outside** (two tabs, Case 7).
  16. **`page.tsx` is 2,401 lines** (2,175 before F8). The editor's state and handlers are in hooks
      (`useBoxEditor`, `useBoxDraft`, `useStoredEdits`, `useEditShortcuts`, `useRejectedWalk`,
      `usePracticeCloseness`); what grew in the page is the wiring of slots and props.
  - Not started (by decision): dragging boxes in the 3D view; creating / deleting boxes, changing a
    class; editing predictions or 2D boxes; scoring-rule changes; candidate ㉯ (an Explore condition
    "frames with rejected boxes"); bundles B and C of `F7_scene_exploration.md` §13.1.
  - COCO mode: still on hold.
- **Follow-up after the merge (2026-11-29, PR #17 merged as `9264760`; branch
  `fix/f8-edit-preview-and-follow`).** The user tried the feature and reported three things; all
  three were done.
  1. **A number shows on the box while it is typed.** Until then a number field changed the box
     only on Enter (the usage notes had wrongly said the photo follows "while editing" — true for
     a drag only). Now the typed number is shown through the same draft a drag uses, 0.2 s after
     the last key (`PREVIEW_DELAY_MS`; the user proposed the debounce): "12.5" typed in one go
     never shows "1" or "12". Nothing is stored until Enter / leaving the field; Escape takes it
     back.
  2. **↑ / ↓ in a field step it** by 1 cm (Shift 10 cm), the heading by 0.5° (Shift 5°), shown at
     once; Enter stores all steps as one undo step. Chosen over sliders: the panel has no room for
     five (232 px tall at 1536×700), and a 150 px slider over 0.1–50 m is 33 cm per pixel. The
     logic is pure (`lib/editing/fields.ts`: `parseFieldText`, `formatFieldValue`,
     `stepFieldValue`; 12 tests).
  3. **While a box is edited the 3D view looks at it** (as if Follow were on; the Follow button
     keeps the user's own setting). Before, a wheel zoom in split view went to the middle of the
     scene and the box drifted out (reproduced: 116 px → 212 px from the centre after 12 steps).
     The aim is the STORED box (`Viewer3D` `aimFrame`), so the view holds still during a drag.
  - Found while building it (Edge_F#8 Case 11): a number typed and then a drag started without
    Enter lost the number. A press on the top view now takes the number first, and a drag starts
    from what the store holds at that moment.
  - Checks: `checks/h.js` **34 / 34**; every earlier script re-run on that build (F8 511, F7.5
    362). Tests 1,183 → **1,195**. `page.tsx` 2,407 lines.
- **Edge refs:** Edge_F#8 Cases 1–11 + "Found while building steps B and C" + "Checked, no change
  needed" + "Found, not caused by F8" + "Could not be verified" + "Known limits".

<!-- KO (move to a localized file)
## F8 — 위에서 본 화면에서 3D 박스 수정 ✅ 완료 (2026-11-27 ~ 28; F8-0, A ~ G)
- 무엇인가: 검수자가 3D 박스를 판정만 하는 것이 아니라 고칠 수 있다. 위에서 내려다보면 3D 박스는 회전된 사각형이므로
  위치, 길이 / 폭, 방향은 거기서 끌어서 고치고 높이와 위아래 위치는 숫자로 넣는다. **데이터는 바뀌지 않는다.** 수정은
  원본 위에 덮는 별도 기록이고, 화면에는 "edited"로 표시되며("정답"이라고 하지 않는다) 되돌릴 수 있다.
- 설계 문서: `docs/plan-feature/F8_bev_box_edit.md`(2026-11-27 승인: 배치 "A + B", 등장 움직임 ④, 후보 ㉰와 ㉮ 넣음,
  ㉯ 넣지 않음, 작은 것 셋 넣음). 시안, 단계별 캡처, 통과/실패 원문, 확인 스크립트: `docs/plan-feature/assets/F8/`.
- 단계: 0(맨 위 줄, F8과 무관하게 찾은 문제) → A(계산과 저장소) → B(편집 화면의 틀) → C(조작과 따라오기, 실행 취소)
  → D("수정됨" 표시와 키) → E(내보내기 `review@3`, 연습 모드의 가까움) → F(반려한 박스 차례로 넘기기 + 맨 위 줄의
  개수 버튼) → G(엣지 검증: 고치기 전 63 / 68, 실제 문제 셋 + 스크립트가 못 잡은 하나. 마지막 다시 돌리기와 문서).
- 끝났다고 보는 기준(모두 충족): 범위 ① ~ ⑥. **잠겨 있던 숫자는 하나도 바뀌지 않았다**(고친 박스는 평가, 검색, 표본
  검수에 들어가지 않는다). 저장된 검수 기록(세 범위)은 그대로 읽히고 수정 뒤에도 바이트 단위로 같다. 3D 캔버스는
  다시 만들어지지 않는다. 3D 바닥 비용 41 / 42번 그대로. 불변 규칙 #1, #2, #3, #5, #6.
- 테스트 989 → 1,183개. 실제 앱 확인 511개 + F7.5의 362개, 모두 마지막 빌드에서 통과.
- 측정: 끄는 동안 내장 GPU에서 박스 156개 프레임 41 ~ 42fps → 60fps. 사용자의 실제 브라우저와 RTX 4060은 재지 못했다.
- 계획과 달라진 점과 이유: 위의 영어 본문 1 ~ 16번(이동은 높이를 그대로 두는 수평 이동, Up/down은 바닥 기준, 실행
  취소가 C에 들어옴, 목록을 그리지 않음 등 성능과 표시의 수정, "N edited"는 1440px부터, F8 전부터 있던 맨 위 줄 문제
  둘을 고침, 편집 화면 밖에는 Revert가 없음, 이어 누른 화살표는 한 단계, 내보내기에 `liftMetres`, Reset은 수정을 남김,
  연습 모드의 "practice label", 넘기기는 만들면서 정함, 끄는 중의 넘기기를 막음, 탭 두 개의 실행 취소, `page.tsx` 2,401줄).
- 합친 뒤의 후속(2026-11-29, PR #17 `9264760`. 브랜치 `fix/f8-edit-preview-and-follow`): 사용자가 써 보고 알려 준 셋을 모두 했다.
  ① 숫자를 치는 동안 박스에 미리 보인다(마지막 키 0.2초 뒤. 사용자가 디바운스를 제안했다. 저장은 Enter에서). ② 숫자 칸에서
  ↑ / ↓로 1cm씩(Shift 10cm, 방향은 0.5° / 5°). 슬라이더 대신 고른 이유: 패널에 자리가 없고 0.1 ~ 50m를 150px에 담으면
  1px이 33cm다. ③ 편집 중에는 3D 화면이 고치는 박스를 바라본다(전에는 확대하면 박스가 화면 밖으로 밀려났다).
  만들다 찾은 것: 숫자를 치고 Enter 없이 끌면 숫자가 사라졌다(Case 11). 확인 `h.js` 34 / 34, 테스트 1,195개.
- 엣지: Edge_F#8의 Case 1 ~ 11과 그 아래 절들.
-->

## COCO mode hidden (screen clean-up, not a feature) ✅ Done (2026-11-29)
- **What this is:** not a feature and it has no F number. The app has become a nuScenes tool (3D
  label review, camera-detector evaluation, exploration, box editing) and the COCO mode had been "on
  hold" since the F3 direction. The user decided on 2026-11-29: "COCO는 없애자. 실제로 숨겨서 안보이게
  할것이다." It is the first step of the agreed order: hide COCO → more features → last, publish the
  usage page. No design doc (a small change; a short plan was shown and approved in the session).
- **Goal:** nothing on screen leads to COCO. Nothing else about the screen or the numbers changes.
- **Scope — decided by the user** from two options shown with "what changes / what stays":
  - **(가) screen only — chosen.** The header stops offering COCO; code, tests and data stay.
  - (나) remove the code too — **not done and not decided.** Facts gathered for it: code used only by
    COCO ≈ 420 lines (+ ≈ 540 lines of tests: `lib/coco`, `bbox-estimator`, `pointcloud-generator`,
    `frame-enricher`, `useDataset`), sample data 1.8 MB (10 photos + 2 JSON), "coco" appears 203 times
    in 59 `src` files (mostly comments, and branches inside components nuScenes also uses), and
    CLAUDE.md's Rules 3 and 7, Error Defaults and Testing Policy are written around COCO parsing.
- **Change:**
  - `components/header/Header.tsx` — `DATASETS` lists nuScenes only. The segmented switcher is
    rendered only when more than one dataset is listed; with one, the bar shows the dataset's name as
    plain text (`<span title="Dataset">nuScenes</span>`) in the switcher's place. `DatasetId` still
    includes `'coco'`. Listing COCO again brings the switcher back.
  - `app/page.tsx` — comments only. The `datasetId` state, `handleSelectDataset`,
    `useDataset('coco', …)` and every COCO branch are kept; they are unreachable from the UI.
  - Not touched: `lib/coco`, the 2D→3D estimator, `lib/data/build-frames`, `public/sample-data/`
    (the COCO files are still served if asked for by URL; the app does not request them), every test.
- **Top bar — the user chose C** from three mock-ups drawn on the real app before any code changed
  (A: keep a one-button control / B: remove the control / **C: the plain name**). The name keeps "which
  data is this" on screen and reads with the badge ("nuScenes · MEASURED"); a one-button control looks
  pressable and does nothing. Gap between the bar's two halves, review mode: 1536 px 312 → **390 px**,
  1280 px 56 → **134 px** ("before" measured on the dev server while making the mock-ups, "after" on
  the production build by `F8/checks/b.js`; the mock-up of C had predicted exactly 390 / 134). Widest
  case at 1024 px (every box reviewed + "Not saved"): 42 px (F8's record) → **119 px**. The width at
  which the app name is hidden (1280 px; 1400 px on the practice set) is **unchanged** although there
  is more room now — out of scope, and the check scripts lock it.
- **Done when — all met on the production build (:3100):**
  - `docs/plan-feature/assets/hide-coco/checks/hide.js` **67 / 67**: at seven widths (1024–1920 px)
    no COCO button, no dataset switcher, the word "COCO" nowhere on the page; the name is visible, not
    cut, a `<span>`, just before the badge (after the app name from 1280 px); the bar is one line and
    the page does not scroll. The same in every state at 1536 and 1024 px (Evaluate, Sample check,
    Report, Explore, a selected box, the box editor, Practice, another scene). The name is not a
    control (Tab skips it, a click changes nothing). The app requests no COCO file; the sample is
    still on the server. While the catalog loads and when it fails (HTTP 500) the name is there and
    there is no way to a COCO screen. 390 / 768 px: name shown, no sideways scroll. Captures looked
    at by eye.
  - Regression on the same build: F8 **544 / 545** (`b` `c` `d` `e` `f` `f2` `g` `h`), F7.5
    **360 / 360** (`b` `c` `d` `edge` `reg` `perf`; 360 since this change, was 362). The one F8
    failure was not an app fault: `f2.js` pinned the bar's free width to the values measured with the
    switcher (56 px at 1280, 312 px at 1536); all eight widths it prints now read exactly 78 px more
    (134 / 390). Its expected values were corrected and it passed **14 / 14** on the final build.
    Summary: `assets/hide-coco/2026-11-29_result/regression_summary.txt`.
  - The final source differs from the build the full regression ran on by one comment in
    `Header.tsx` (a stale "42px to spare" figure). It was rebuilt and `hide.js` (67 / 67) and
    `f2.js` were run again on it; the other scripts were not.
  - Tests **1,195** (unchanged — no pure logic changed; UI-only per the Testing Policy),
    `tsc --noEmit` 0 errors, CI lint 0 errors (19 warnings, as before), production build passes.
- **Check scripts that had to change:** five places clicked the `COCO` button. Without the button
  Playwright waits and the script stops at that line — in `F8/checks/b.js` that is step 0, so almost
  nothing of its 142 items would run. Changed: F8 `b.js` (the "COCO: one line" item → "no COCO, the
  bar names the dataset"), F8 `g.js` G6 (two items), F7.5 `c.js` (three items → one, 74 → 72; one of
  the three had checked nothing), F7.5 `edge.js` E11 (the door out of the sample check is now the mode
  switch), F7.5 `reg.js` (last two items). Each folder's README says so. **A sixth place was not found
  by reading and only showed up in the run:** F8 `f2.js` checks the bar's free width against fixed
  numbers (above). Searching for "COCO" could not find it; it clicks nothing.
- **Docs changed:** `README.md` (every sentence that said the two datasets are switched on screen;
  an addendum to design decision 7 "coexist, not replace"), `CLAUDE.md` (one note under "Project";
  asked first, the user approved; **no rule was changed** — Rules 3 and 7, the Error Defaults and the
  Testing Policy still describe code that exists), `architecture.md` ("COCO mode hidden"), the
  handoff.
- **Cost accepted with (가):** no screen check exercises the COCO screen any more, so it will rot
  silently as features are added ("can be brought back with one line" weakens over time; the unit
  tests of the parser and the estimator keep running). Before listing COCO again, drive it by hand.
- **Left as it is, by decision:** the usage page (`docs/learning/usage/`, outside the repository)
  still shows the `COCO` button in its 96 pictures — retaken when it is published (last step of the
  order). `docs/PROJECT_DESIGN.md` and `mvp-checklist.md` (frozen) still describe the COCO MVP. The
  animated pictures at the top of the README predate F3 (known since F7.5).
- **Captures:** `docs/plan-feature/assets/hide-coco/` (`compare.html`: now → A → B → C → built).
- **Edge refs:** none — no edge case surfaced (loading, failed load, narrow windows, practice, the
  editor and the sample check were each checked, see above).

<!-- KO (move to a localized file)
## COCO 모드를 화면에서 숨김 (기능이 아니라 화면 정리) ✅ 완료 (2026-11-29)
- 무엇인가: 기능이 아니고 F 번호도 없다. 앱이 nuScenes 도구(3D 라벨 검수, 카메라 모델 평가, 탐색, 박스 수정)가 됐고
  COCO 모드는 F3 방향 합의 때부터 "보류"였다. 사용자가 2026-11-29에 정했다: "COCO는 없애자. 실제로 숨겨서 안보이게
  할것이다." 정해진 순서(COCO 숨기기 → 추가 기능 → 맨 마지막에 사용법 페이지 공개)의 첫 단계다. 설계 문서는 없다
  (작은 변경이라 짧은 계획을 세션에서 보이고 승인받았다).
- 목표: 화면의 어떤 것도 COCO로 이어지지 않는다. 그 밖의 화면과 숫자는 그대로다.
- 범위(사용자가 정함. 두 선택지를 "바뀌는 것 / 남는 것"과 함께 보였다): **(가) 화면에서만 빼기를 골랐다.** (나) 코드도
  걷어내기는 **하지 않았고 정해지지도 않았다.** (나)를 위해 모은 사실: COCO만 쓰는 코드 약 420줄(+ 테스트 약 540줄),
  샘플 데이터 1.8MB(사진 10장, JSON 2개), `coco`라는 글자는 `src`의 59개 파일에 203번(대부분 주석, 그리고 nuScenes도
  쓰는 컴포넌트 안의 분기), CLAUDE.md의 규칙 3, 7과 오류 기본값, 테스트 정책이 COCO 파싱을 전제로 쓰여 있다.
- 바꾼 것: `Header.tsx`의 `DATASETS`가 nuScenes 하나만 갖는다. 목록이 둘 이상일 때만 버튼 묶음을 그리고, 하나면 그 자리에
  데이터 이름을 누를 수 없는 글자(`<span title="Dataset">nuScenes</span>`)로 그린다. `DatasetId`에는 `'coco'`가 남아 있다.
  `page.tsx`는 주석만 고쳤다(`datasetId` 상태, `handleSelectDataset`, `useDataset('coco', …)`, COCO 분기는 모두 남아 있고
  화면에서는 닿을 수 없다). `lib/coco`, 추정 3D, `build-frames`, 샘플 데이터, 테스트는 건드리지 않았다(COCO 파일은 주소를
  직접 치면 여전히 열린다. 앱은 받지 않는다).
- 맨 위 줄(사용자가 시안 셋 중 C를 골랐다. 시안은 코드를 고치기 전에 실제 앱 위에 그렸다): A 버튼 하나만 / B 통째로 뺌 /
  **C 이름 글자**. 이름이 있으면 "무슨 데이터인지"가 화면에 남고 배지와 함께 읽힌다. 버튼 하나는 눌릴 것처럼 보이는데 아무
  일도 하지 않는다. 맨 위 줄 두 묶음 사이의 여유(검수 모드): 1536px 312 → 390px, 1280px 56 → 134px("전"은 시안을 만들 때
  개발 서버에서, "후"는 배포용 빌드에서 `F8/checks/b.js`가 쟀다. 시안 C가 예고한 값과 같다). 1024px의 가장 넓은 경우(모두
  검수 + "Not saved"): 42px(F8의 기록) → 119px. 앱 이름이 숨는 폭(1280px, 연습 모드 1400px)은 자리가 늘었어도 **그대로다**
  (범위 밖이고 확인 스크립트가 그 값을 검사한다).
- 끝났다고 보는 기준(모두 충족, 배포용 빌드 3100번): `assets/hide-coco/checks/hide.js` 67 / 67(창 폭 일곱 가지에서 `COCO`
  버튼, 스위처, "COCO"라는 글자가 없음 / 이름이 보이고 잘리지 않고 버튼이 아니고 배지 바로 앞 / 한 줄, 스크롤 없음. 1536과
  1024px의 모든 상태: Evaluate, Sample check, Report, Explore, 박스 선택, 박스 편집, 연습 모드, 다른 장면. 이름은 Tab으로
  닿지 않고 눌러도 변화 없음. 앱이 COCO 파일을 받지 않음. 목차가 늦게 오거나 실패(HTTP 500)해도 이름이 있고 COCO로 갈 길이
  없음. 390 / 768px). 캡처를 눈으로 봤다. 같은 빌드의 회귀 확인: F8 544 / 545, F7.5 360 / 360(이번 변경으로 362 → 360항목).
  F8의 실패 하나는 앱 문제가 아니다: `f2.js`가 맨 위 줄의 여유 폭을 스위처가 있을 때의 숫자(1280px 56px, 1536px 312px)로
  고정해 두었고, 지금은 여덟 폭 모두 정확히 78px씩 크다(134 / 390). 기대값을 고쳐 마지막 빌드에서 14 / 14.
  마지막 소스는 회귀 확인을 돌린 빌드와 `Header.tsx`의 주석 한 줄(낡은 숫자 "42px")이 다르다. 다시 빌드해 `hide.js`(67 / 67)와
  `f2.js`만 다시 돌렸고, 나머지 스크립트는 다시 돌리지 않았다.
  테스트 1,195개(그대로. 순수 로직이 바뀌지 않았다), tsc 0, 린트 오류 0(경고 19개 그대로), 빌드 성공.
- 고쳐야 했던 확인 스크립트: 다섯 곳이 `COCO` 버튼을 눌렀다. 버튼이 없으면 기다리다 그 줄에서 멈춘다(`F8/checks/b.js`는
  맨 앞 단계라 142항목이 거의 돌지 않는다). F8 `b.js`, `g.js`(G6의 두 항목), F7.5 `c.js`(세 항목 → 하나, 74 → 72. 셋 중 하나는
  아무것도 확인하지 않던 항목), `edge.js`(E11: 표본 검수에서 나가는 문을 모드 전환으로), `reg.js`(마지막 두 항목).
  **여섯 번째는 읽어서는 찾지 못했고 돌려서야 나왔다:** F8 `f2.js`가 여유 폭을 숫자로 고정해 검사한다(위). "COCO"로
  찾아서는 나오지 않는다(아무것도 누르지 않는 항목이다).
- 고친 문서: `README.md`(두 데이터셋을 화면에서 오간다고 한 문장 전부, 설계 결정 7 "교체가 아닌 공존"의 덧붙임),
  `CLAUDE.md`("Project" 아래 한 줄. 먼저 물었고 사용자가 승인했다. **규칙은 바꾸지 않았다**), `architecture.md`, 인수인계.
- (가)의 대가: COCO 화면을 확인하는 스크립트가 없어졌다. 기능이 더해질수록 조용히 낡는다("한 줄로 되돌릴 수 있다"가 약해진다.
  파서와 추정 로직의 단위 테스트는 계속 돈다). 다시 켜기 전에 직접 눌러 본다.
- 그대로 둔 것(결정): 사용법 페이지(`docs/learning/usage/`, 저장소 밖)의 그림 96장에는 `COCO` 버튼이 남아 있다(공개할 때 다시
  찍는다). `PROJECT_DESIGN.md`와 `mvp-checklist.md`(고치지 않는 문서)는 COCO MVP를 그대로 적고 있다. README 맨 위의 움직이는
  그림은 F3 전의 화면이다(F7.5부터 알려진 것).
- 캡처: `docs/plan-feature/assets/hide-coco/`(`compare.html`: 지금 → A → B → C → 만든 결과).
- 엣지: 없다(경계 사례가 나오지 않았다. 로딩, 받기 실패, 좁은 창, 연습 모드, 편집 화면, 표본 검수를 위와 같이 확인했다).
-->

## Usage findings fixed — the nine that came first (not a feature) ✅ Done (2026-11-29)
- **What this is:** not a feature and it has no F number. The usage session (2026-11-29) drove the
  whole app and wrote down 49 "confusing / awkward" findings and three wrong sentences in documents
  (`HANDOFF.md` chapter 10). The user decided to fix those before choosing more features, starting
  with the six that can lose or mis-record real review records (group 가: #19, #35, #44, #45, #46,
  #20) and the three document errors. No design doc: each of the nine was first reproduced on the
  real app, shown with "now / what changes / options and size" and a recommendation, and the user
  chose ("너의 추천대로 전부 진행하라"); screens that change were drawn on the real app first
  (`assets/fix-usage/compare.html`) and approved ("시안대로 진행하라. 연습 파일은 추천대로").
- **Order (as recommended):** documents → #19 → #20 → #45 → #44 → #35 / #46.
- **#19 — a reload keeps practice mode.**
  - Before (reproduced): Practice on, "A" → practice record; reload → badge `MEASURED`, toggle off,
    nothing on screen says practice had been on; the next "A" went into the REAL records.
  - Now: the toggle is remembered per tab (sessionStorage key `ai-detection-viewer.practice`,
    value "1"). A reload stays in practice; a new tab starts on the real annotations. The review
    records and their storage format are not involved.
  - Code: `lib/review/practice-flag` (pure read / write that never throws), `usePracticeMode`
    (reads after mount, like the records). On a reload the practice set is the first data to reach
    the screen: the real boxes are never shown under a `MEASURED` badge in between (checked by
    polling the badge during the reload).
  - Touches finding #11 (a reload resets mode, scene, filters) for practice mode only.
- **#20 — a verdict is accepted only after the box was on screen for 0.4 s.**
  - Before (reproduced): thirty "A" presses with no pause approved thirty boxes (2.5 s); "A" then
    "R" typed ahead rejected the box that had just appeared. A HELD key was already ignored.
  - Now: the sample check's rule (`MIN_LOOK_MS`, Edge_F#7.5 Case 1) is shared —
    `lib/review/look` (`lookedLongEnough`) — and `handleVerdict` in `page.tsx` asks it, for the keys
    and for the buttons alike. "Shown" = the (frame, box) pair became the selection, so a frame
    switch with the same object selected counts as a new box. Reasons, clearing ("C") and stepping
    are not held back.
  - Thirty presses in 1.2 s now approve 3. The sample check's controller uses the shared function
    (its behaviour is unchanged).
- **#45 — the delete item of the Export menu says what it does.**
  - Before: `Reset reviews…`; only the small print after the first click said `in all scenes`,
    while the top bar beside it counts the scene on screen (`Reviewed 1 / 909` vs 33 deleted).
  - Now: `Delete all reviews…` with `all scenes` shown before any click. Armed, three lines:
    `Click again to delete all N reviews` / `your real reviews · in all 10 scenes · no undo` /
    `kept: practice reviews · sample-check verdicts · box edits` (in practice mode the record sets
    swap). Wording is data (`lib/review/reset-text`, tested). **What a click deletes is unchanged.**
    The menu is 300 px wide (was 256). One of the three "Reset" of finding #3 is renamed by this.
- **#44 — an exported review file can be read back.**
  - Before: the menu had two downloads and the delete; no file input anywhere; `export.ts` said
    "it never reads an export back". Cleared site data could not be restored inside the app.
  - Now: Export ▾ → `Import JSON…` → a dialog → `Import`. Choosing a file writes NOTHING: the
    dialog shows the file (format, local export minute, scenes, real or practice), a table (reviews
    and box edits in this browser / in the file, boxes with a record on both sides, rows that cannot
    be used) and the ways to bring it in: `Add what is missing` (default; the browser's records
    win) or `Replace with the file` (red; deletes the browser's records in the file's scenes first).
    An empty browser gets one choice, `Load the file`.
  - Reads `review@1`, `@2`, `@3` (JSON only; CSV is refused with the reason — it does not hold what
    a box was edited from). Every record goes through the SAME validators as the browser storage
    (`sanitizeReviews`, `sanitizeEdits`); a row about a box that is not in the data is left out and
    counted. A practice file goes only into the practice records, only with Practice on, only on
    its scene; a real file only with Practice off — the two never mix.
  - Round trip (locked by tests and on the real app): reviews come back field for field; an edit
    within the file's rounding (six decimals: 1e-6 m / rad). After delete → import the stored value
    equals the original string.
  - Code: `lib/review/import` (`readJsonExport`, `parseReviewExport`, `reviewImportBlock`,
    `planReviewImport`), `lib/review/import-text` (the dialog's sentences as data),
    `useReviewImport`, `ImportDialog`, `RecordsMenu`. Stores: one new action each, `replaceScope`.
    **The storage format did not change** (`STORAGE_VERSION` 1 in both stores; lock tests load a
    literal value written by the earlier build and compare the envelope written back).
- **#35 / #46 — the sample check's verdicts can be cleared and restored.**
  - Before: the sample bar had `Export` and `Exit sample check`; verdicts could only be cleared
    one by one ("C"), and never restored. So a browser holding the real 100 verdicts could not be
    used to practise the sample check.
  - Now: the bar's `Export` is the same menu as the label review's: `Download JSON` /
    `Import JSON…` / `Clear all verdicts…` (two clicks; armed: `Click again to clear all N
    verdicts` / `sample-check verdicts · no undo` / `kept: your reviews · practice reviews · box
    edits`). A menu instead of three buttons keeps the bar's width (one line at 1024 px).
  - Import reads `false-alarm-sample@1`; a verdict is usable when its box is in the app's drawn
    order. The judged file kept in the repository
    (`docs/evaluation/false-alarm-sample_20261127-1018.json`) reads back as 100 verdicts, 83 / 5 /
    12, none unusable — locked in `shipped-sample.test.ts`.
  - The loop "export → clear → practise → import (replace)" ends in exactly the stored value it
    started from (checked on the real app).
  - Code: `lib/sampling/import`, `import-text`, `clear-text`, `useSampleImport`; `SampleBar` uses
    `RecordsMenu`.
- **Documents (all three were still wrong when re-checked):**
  - `assets/F8/steps.html` (screen "H4") said the timeline's Reset brings the 3D view back to its
    first position. Re-checked: it goes to frame 1 and leaves the camera where it was. Corrected.
  - `assets/F8/checks/README.md` said clicking the selected row again deselects. Re-checked on the
    Review list: it stays selected (Evaluate list: by code only). Corrected.
  - `README.md`: the shortcut list lacked `C` and `Z`; the test count was 989 / 386 / 1,195 in three
    places. Corrected (one number, 1,294; the sentence that said 386 no longer carries one).
- **The user's records:** every check ran in a browser started by the script (its own storage).
  The user's 3000 tab was closed for the steps that changed saving and deleting code (asked first).
  Two real exports of the user were READ only (byte-identical before and after): the review backup
  (0 reviews, 1 box edit) imports and re-exports to the same rows; the sample export of 2026-11-29
  20:42 equals the repository file verdict for verdict, time for time.
- **Done when — all met on the production build (:3100):**
  - New checks `assets/fix-usage/checks/`: `a` (#19, #20, documents) **41 / 41**, `b` (#45)
    **26 / 26**, `c` (#44) **53 / 53**, `d` (#35 / #46) **43 / 43**, `e` (edge cases) **13 / 13** —
    176 items. Captures looked at by eye.
  - Regression on the final build: new checks **176 / 176** (`a` 41, `b` 26, `c` 53, `d` 43, `e` 13), `hide.js` **67 / 67**, F8 **545 / 545** (`b` `c` `d` `e` `f` `f2` `g` `h`), F7.5 **360 / 360** (`b` `c` `d` `edge` `reg` `perf`) — each script's last run on the final build. The first full run on that build had 6 failures (new `b` 1, F8 `e` 4, F8 `g` 1), every one a script that no longer matched a deliberate change (see Check
  - Tests **1,294** (were 1,195; +99), `tsc --noEmit` 0 errors, CI lint 0 errors (19
    warnings, as before), production build passes.
- **Check scripts that had to change** (their READMEs say so) — three reasons, each a deliberate
  change of this work:
  - The delete item's new name: F8 `e.js` (found by the new name; the armed text).
  - The menu has a fourth item, `Import JSON…`, always enabled: F8 `e.js` (four items compared the
    items' enabled / disabled state as a list of three) and the new `b.js` (B-05). **Found only on
    the final build** — 5 failures.
  - The 0.4 s look rule: ten places waited 0.4 s or less between selecting a row and a verdict key
    (under 0.4 s: F8 `f.js` ×2, `f2.js`, `g.js` ×2; exactly 0.4 s: `f.js` ×2, `e.js` ×2, `g.js`).
    They passed the first regression only because a click takes time; on the final build `g.js`
    failed one item (a reject in its set-up was not taken). All ten now wait 0.6 s.
  - The sample check's download is one click further, inside the menu: F7.5 `b.js`.
- **Deviations from the plan, and why:**
  - The 0.4 s rule moved from the sample check's controller into `lib/review/look`, so that file
    changed although #20 is about the review screen (one rule, two callers).
  - `ExportMenu` became a thin wrapper around a new `RecordsMenu` shared with the sample check —
    the mock-up had already put the same menu on both screens.
  - The import dialog shows ONE choice when the browser holds nothing in the file's scenes (the
    mock-up always showed two): with nothing to keep or delete there is nothing to decide.
  - "Replace" clears the browser's records in the scenes the file COVERS, not the whole record set
    (the mock-up's sentence did not say): a practice file covers one scene, and a real export made
    while scenes were still loading covers fewer than ten.
  - A check script was edited while a regression batch was running and the batch then ran the new
    script against the old build (F8 `e` stopped after 19 items). Not an app fault; re-run on the
    next build 68 / 68. Scripts are no longer touched while a batch runs.
  - After the look rule (#20) went in, the first regression passed and it was SAID that no old
    script presses a verdict key within 0.4 s. Not checked, and wrong: ten places waited 0.4 s or
    less and had passed by the time a click takes. The final-build run failed one of them. The
    scripts were corrected (0.6 s); the app was not changed.
- **Found while building (Edge_usage-fixes.md):** a double click on `Import` closed the dialog
  before its result could be read (two causes); the dialog's column heads wrapped (seen in the
  capture, not by the script); a literal byte-order mark in source failed lint.
- **Not checked:** the user's own browser (never read or written); a real GPU (software rendering
  only); the Vercel deployment; a tab running an OLDER build next to this one; an import of
  thousands of rows (largest tried: 100 verdicts); Ctrl+Z in the box editor after a "replace" that
  changed the box being edited (the import itself was checked with the editor open).
- **Not done, by decision:** the other 43 findings (groups 나 – 차: 49 minus the six of group 가; earlier notes say "40", which wrongly subtracted the three document errors too); a "this scene only" delete
  (option (b) of #45); a practice scope for the sample check (option (b) of #35); CSV import. The
  usage page (`docs/learning/usage/`, outside the repository) was not touched and is now out of
  date where it describes these nine — listed in the handoff under "순서 ㉡".
- **Captures:** `docs/plan-feature/assets/fix-usage/` (`compare.html`: step results and mock-ups).
- **Edge refs:** `docs/edgecases/Edge_usage-fixes.md`.

<!-- KO (move to a localized file)
## 사용법 세션에서 찾은 것 고치기 — 먼저 고친 아홉 가지 (기능이 아님) ✅ 완료 (2026-11-29)
- 무엇인가: 기능이 아니고 F 번호도 없다. 사용법 세션(2026-11-29)에서 앱 전체를 눌러 보며 "헷갈리는 것 / 불편한 것" 49가지와
  문서의 틀린 문장 셋을 적어 두었다(`HANDOFF.md` 10장). 사용자가 추가 기능을 고르기 전에 그것부터 고치기로 했고, 실제 기록을
  잃거나 잘못 남길 수 있는 여섯(가 묶음: 19, 35, 44, 45, 46, 20번)과 문서 3건이 먼저였다. 설계 문서는 없다: 아홉 가지를 하나씩
  실제 앱에서 다시 재현해 "지금 / 바뀌는 것 / 선택지와 크기"와 추천을 보였고 사용자가 골랐다("너의 추천대로 전부 진행하라").
  화면이 바뀌는 것은 실제 앱 위에 시안을 먼저 그려 승인받았다("시안대로 진행하라. 연습 파일은 추천대로").
- 순서(추천대로): 문서 → 19 → 20 → 45 → 44 → 35 · 46.
- 19번, 새로 고침해도 연습 모드가 남는다. 전(재현): 연습 중에 새로 고치면 배지가 `MEASURED`로 돌아가고 다음 `A`가 실제 기록에
  들어갔다. 지금: 연습 여부를 탭 단위로 기억한다(sessionStorage `ai-detection-viewer.practice`). 새로 고침하면 연습 그대로, 새 탭은
  실제 모드. 검수 기록과 그 저장 형식은 건드리지 않는다. 새로 고치는 동안 `MEASURED` 배지 아래에 실제 박스가 뜨는 순간이 없다
  (배지를 계속 읽어 확인). 11번(새로 고침하면 모드, 장면, 필터가 처음으로) 가운데 연습 모드만 함께 바뀐다.
- 20번, 박스가 화면에 나온 지 0.4초가 지나야 판정을 받는다. 전(재현): `A` 30번 → 30개 승인, `A` 다음 바로 `R` → 방금 나온
  박스에 반려. 지금: 표본 검수의 규칙을 `lib/review/look`으로 옮겨 두 화면이 함께 쓴다. 키와 버튼 모두 같다. 같은 물체를 고른 채
  프레임을 바꿔도 새 박스로 친다. 사유, `C`, 이동은 막지 않는다. 30번(1.2초)에 3개.
- 45번, Export 메뉴의 지우는 항목이 하는 일을 말한다. 전: `Reset reviews…`, 범위는 한 번 누른 뒤의 작은 글자에만. 지금:
  `Delete all reviews…` + 처음부터 보이는 `all scenes`. 한 번 누르면 세 줄(몇 개 / 어느 기록, 어디까지, 되돌릴 수 없음 / 남는 것).
  글자는 데이터다(`lib/review/reset-text`, 테스트). **지우는 동작은 그대로다.** 메뉴 폭 256 → 300px. 3번(`Reset`이 셋) 중 하나의
  이름이 바뀐다.
- 44번, 내보낸 검수 파일을 다시 불러온다. 전: 메뉴에 내려받기 둘과 지우기뿐, 파일 입력이 없었다. 지금: Export ▾ →
  `Import JSON…` → 창 → `Import`. 파일을 고르는 것만으로는 아무것도 쓰지 않는다. 창은 파일이 무엇인지, 브라우저와 파일에 각각
  몇 개인지, 겹치는 박스와 쓸 수 없는 줄이 몇 개인지를 보이고 넣는 방법을 고르게 한다: `Add what is missing`(기본, 브라우저의
  기록이 이긴다) / `Replace with the file`(빨강, 파일이 다루는 장면의 브라우저 기록을 먼저 지운다). 브라우저가 비어 있으면
  선택지는 `Load the file` 하나. `review@1` ~ `@3`의 JSON만 읽는다(CSV는 이유와 함께 거절). 기록은 브라우저 저장소와 **같은
  검증기**를 지난다. 데이터에 없는 박스의 줄은 빼고 센다. 연습 파일은 연습 기록에만, 연습 모드에서만, 그 장면에서만. 실제
  파일은 연습 모드가 꺼져 있을 때만. 둘은 섞이지 않는다. 왕복(테스트와 실제 앱으로 잠금): 판정은 필드 하나까지 같고, 수정은
  파일의 반올림(소수 6자리) 안에서 같다. 지운 뒤 불러온 저장값이 원래 문자열과 같다. store에는 `replaceScope` 하나씩이
  늘었고 **저장 형식은 바뀌지 않았다**(버전 1 그대로. 이전 빌드가 쓴 값을 그대로 읽는지와 다시 쓰는 봉투의 모양을 잠갔다).
- 35 · 46번, 표본 판정을 한꺼번에 지우고 되살린다. 전: 표본 검수 줄에 `Export`와 `Exit sample check`뿐, 지우기는 박스마다 `C`,
  되살리기는 없었다. 지금: 줄의 `Export`가 Review와 같은 메뉴다(`Download JSON` / `Import JSON…` / `Clear all verdicts…`, 두 번
  누르기). 버튼 셋 대신 메뉴라 줄의 폭이 그대로다(1024px에서 한 줄). 저장소의 판정 파일은 100개, 83 / 5 / 12, 쓸 수 없는 줄
  0개로 읽힌다(`shipped-sample.test.ts`로 잠금). "내보내기 → 지우기 → 연습 → 불러오기(바꾸기)"를 돌리면 처음의 저장값과 같다.
- 문서(다시 확인하니 셋 다 여전히 틀려 있었다): `F8/steps.html`의 "타임라인의 Reset이 3D 화면을 처음 모습으로" → 1번 프레임으로
  갈 뿐 카메라는 그대로. `F8/checks/README.md`의 "고른 줄을 다시 누르면 선택이 풀린다" → 풀리지 않는다(Evaluate 목록은 코드로만
  확인). `README.md`의 단축키 `C`, `Z` 누락과 세 군데의 테스트 수 → 고침(숫자는 하나로, 386이라던 문장은 숫자 없이).
- 사용자의 기록: 확인은 전부 스크립트가 띄운 브라우저에서 했다. 저장하고 지우는 코드를 고치는 동안 사용자의 3000번 탭은 닫혀
  있었다(먼저 물었다). 사용자의 실제 내보내기 파일 둘은 읽기만 했다(전후 바이트가 같다): 검수 백업(판정 0, 수정 1)은 불러온 뒤
  다시 내보내면 같은 줄이 나오고, 2026-11-29 20:42의 표본 파일은 저장소의 파일과 판정, 시각까지 같다.
- 끝났다고 보는 기준(모두 충족, 배포용 빌드 3100번): 새 확인 `a` 41 / 41, `b` 26 / 26, `c` 53 / 53, `d` 43 / 43, `e` 13 / 13
  (176항목, 캡처를 눈으로 봄). 마지막 빌드의 회귀: scripts. 테스트 1,294개(1,195 → +99), tsc 0, 린트 오류 0
  (경고 19개 그대로), 빌드 성공.
- 고쳐야 했던 확인 스크립트(이유 셋, 모두 이번에 일부러 바꾼 것): ① 지우는 항목의 새 이름: F8 `e.js`. ② 메뉴 항목이 넷
  (`Import JSON…`, 늘 켜져 있다): F8 `e.js`의 네 항목(항목들의 켜짐 / 꺼짐을 세 칸으로 비교했다)과 새 `b.js`의 한 항목.
  **마지막 빌드에서야 나왔다**(실패 5건). ③ 0.4초 규칙: 줄을 고른 뒤 판정 키까지 0.4초 이하로 기다리는 곳이 열 군데였다
  (0.4초 미만: F8 `f.js` 둘, `f2.js`, `g.js` 둘 / 정확히 0.4초: `f.js` 둘, `e.js` 둘, `g.js`). 첫 회귀는 클릭에 걸리는 시간 덕에
  통과했고, 마지막 빌드에서 `g.js`의 한 항목이 실패했다(준비 단계의 반려 하나가 들어가지 않음). 열 곳 모두 0.6초로.
  ④ 표본 검수의 내려받기가 메뉴 안으로: F7.5 `b.js`.
- 계획과 달라진 점과 이유: 0.4초 규칙을 `lib/review/look`으로 옮기느라 표본 검수 훅도 바뀌었다(규칙 하나, 쓰는 곳 둘) /
  `ExportMenu`가 새 `RecordsMenu`의 얇은 껍데기가 됐다(시안이 이미 두 화면에 같은 메뉴를 그렸다) / 브라우저가 비어 있으면
  선택지를 하나만 보인다(고를 것이 없다) / "바꾸기"는 기록 전체가 아니라 **파일이 다루는 장면**의 기록만 지운다(연습 파일은
  한 장면, 장면이 덜 받아졌을 때 내보낸 파일은 열 개보다 적다) / 회귀가 도는 도중에 확인 스크립트를 고쳐 F8 `e`가 19항목에서
  멈췄다(앱 문제가 아니다. 다음 빌드에서 68 / 68. 이제 도는 동안에는 스크립트를 건드리지 않는다) / 0.4초 규칙을 넣은 뒤 첫 회귀가
  통과하자 "기존 스크립트는 0.4초 안에 판정 키를 누르지 않는다"고 **확인 없이 말했고 틀렸다**(열 군데가 0.4초 이하로 기다렸고
  클릭에 걸리는 시간 덕에 통과했을 뿐이다. 마지막 빌드에서 하나가 실패했다. 스크립트를 0.6초로 고쳤고 앱은 바꾸지 않았다).
- 만들다 찾은 것(Edge_usage-fixes.md): `Import`를 더블 클릭하면 결과를 읽기도 전에 창이 닫혔다(원인 둘) / 창의 표 머리글이 두
  줄로 꺾였다(스크립트가 아니라 캡처에서 찾았다) / 소스에 BOM 문자가 글자 그대로 들어가 린트가 실패했다.
- 확인하지 않은 것: 사용자의 실제 브라우저, 실제 GPU, Vercel 배포, 옛 빌드가 떠 있는 탭과 함께 쓸 때, 수천 줄짜리 파일(가장
  큰 것이 판정 100개), 고치던 박스가 "바꾸기"로 바뀐 뒤의 Ctrl+Z(편집 화면이 열린 채 불러오는 것 자체는 확인했다).
- 하지 않기로 한 것: 나머지 43가지(나 ~ 차 묶음. 49 − 6이다. 전의 기록의 "40"은 문서 3건까지 뺀 잘못된 수), "이 장면만 지우기"(45번의 (b)), 표본 검수의 연습 구역(35번의 (b)), CSV
  불러오기. 사용법 페이지(`docs/learning/usage/`)는 건드리지 않았고, 이 아홉 가지를 설명한 곳이 낡았다(인수인계의 "순서 ㉡"에
  목록).
- 캡처: `docs/plan-feature/assets/fix-usage/`(`compare.html`). 엣지: `docs/edgecases/Edge_usage-fixes.md`.
-->

## Usage findings fixed — second round: wording, display, small behaviours (not a feature) ✅ Done (2026-11-30)
- **What this is:** not a feature and it has no F number. After the first nine (above), 43 of the
  usage session's 49 findings were left. The user chose the next slice at the end of that session:
  the 19 "wording and display" findings and the 10 "small behaviours" — 29 in all — and left the 10
  that need layout or design for later ("새롭게 추가할 기능이 있기때문이다"). No design doc. The order
  of work: reproduce all 29 on the real app → a table (now / change / size) with a recommendation →
  mock-ups drawn onto the real app at three widths (`assets/fix-usage-2/compare.html`) → the user
  chose ("추천대로") → a short plan of five bundles, approved ("좋다. 진행하라.") → each bundle built,
  checked on the production build and shown before the next ("넘어가자" five times).
- **Reproduction changed the list (the classification had been made without re-running anything):**
  - **Four of the 29 were already said on screen and were left alone** — #23 ("Next frame N" and
    the editor's "› N" each carry their own label), #36 (the sample check's buttons read "Real
    object / Model wrong / Unclear" under the question "Is the object really there?"), #18 (the
    FULL / ZOOM control shows which is on; Z flips it), #48 (the file's time is ISO-8601 with "Z";
    the import dialog already prints it in local time; changing it would change the export).
  - #47 was half said already (the practice menu's second line).
  - So **25 were fixed**: text and display #1, #2, #3, #7, #12, #21, #22, #27, #31, #32, #34, #37,
    #39, #40, #43, #47; behaviour #4, #8, #9, #10, #15, #17, #30, #33, #41.
- **Bundle A — top bar, filter bar, timeline (#1, #2, #3, #37).**
  - `Reviewed 0 / 2424 · this scene` (tooltip: "Reviewed boxes in this scene (all its frames): …" —
    it said "across all frames" while the Export menu beside it counts all scenes).
  - `Frame 1/41 · 40 boxes` on nuScenes (labels a person drew are not detections; COCO keeps the word).
  - The three "Reset": `Reset filters` (filter bar), `Clear search` (Explore), `↺ First frame`
    (timeline). What each does is unchanged.
  - Evaluate's top bar: `yolov8n  This scene  Precision 77%  Recall 68%` — the report shows 65.7 %
    (ten scenes) on the same screen.
  - The widest top bar (four-digit counts, "88 edited", "Not saved"; real and practice) is one line
    at 13 widths from 1024 to 1536 px, at least 54 px to spare — so "· this scene" is never hidden.
- **Bundle B — the Review list and panel (#17, #21, #22, #47).**
  - #17: the list prints the distance with one decimal, rounded UP (`formatListDistance`), so a row
    and the "≤ N m" filter cannot disagree: at eight filter settings × 40 rows a row is shown
    exactly when its printed distance is within the filter. The filter itself is untouched (changing
    it would have broken "an opened frame shows exactly the count in the list" of Explore).
  - #21: `5 to review · 35 hidden` (amber) and, when the list is done, `List done · 35 hidden by
    filters` — "0 to review" no longer reads as "this frame is done" (`queueRemainingText`,
    `queueDoneText`).
  - #22: the practice score card has a row per scope: `This frame  Found 0 / 4  Missed 0  False
    alarms 0` / `All frames  Found 0 / 242`.
  - #47: the download items say what the FILE covers: `all 10 scenes · for tools`, `this scene only
    · for tools` on the practice set (`exportReach`).
- **Bundle C — Evaluate (#7, #27, #30, #31, #32, #33, #34, #40).**
  - #7: `This scene scene-0916 · all classes`, amber `— not filtered` while a class chip is on.
  - #27: under the 3D legend, `original labels · your 1 box edit is not applied here` when the scene
    has edits (Evaluate draws and scores the labels as shipped).
  - #30: `Show only` and a tooltip per chip (the behaviour is unchanged).
  - #31: the list's tag is `BR photo`, not `BR`.
  - #32: legend `not scored · select a box for why` (Evaluate only — the panel there says why).
  - #33: the score slider stops at the file's minimum (0.05); it used to read 0.00 while 0.05 was
    in effect.
  - #34: `— same object in BR: found` in amber after the reason, on the same line.
  - #40: `J / K to step` in the list's footer.
- **Bundle D — Explore and the sample check, wording (#9, #12, #40, #41, #43, #39).**
  - #12: Explore's list is `Matches`; Evaluate's stays `Results`.
  - #40: `J / K to step` in Explore too (it said `K / J`).
  - #43: `23 labels missed, added over the 6 photos` (was `23 model missed`); the chip keeps its
    short name.
  - #9: a preset's tooltip says what a click does (`… Click: replaces the 2 conditions on screen.` /
    `… Click again: clear the search.`). The click still replaces.
  - #41: the condition form opens on "Objects of a class" every time; the class and the numbers of
    the last condition are kept.
  - #39: `100 of 200 judged · first 100 done` (was `— not final`); `SampleSummary.completeFirst`.
- **Bundle E — behaviours (#4, #8, #10, #15) and the Esc hints.**
  - #4: `↺ Reset view` in the 3D view: camera position, look-at point and zoom go back to the
    scene's first view; frame, selection and filters stay; the canvas is not rebuilt.
  - #8: in "Selected box is outside CAM_BACK_RIGHT · seen by FR" the camera name is a button that
    shows that photo, with the box still selected. The order "]" walks in is unchanged.
  - #15: Escape drops the selection (Review, Evaluate, Explore).
  - #10: Escape leaves the sample check (`Exit sample check [Esc]`), and leaving returns to where it
    was entered: scene, frame, selection and camera.
  - **One press, one thing** (`escapeTarget`): with the Export menu, the scene list, the condition
    form, the import dialog, the report or the box editor open, Escape closes that and the selection
    stays; while typing it only leaves the field.
  - The 3D view's key hints end with `Esc · deselect` (not in the sample check or the editor, where
    Escape is written on a button).
- **Deviations from the mock-ups and the plan, and why:**
  - Evaluate's list keeps the title "Results" (the mock-up's "Photo results" wrapped to two lines at
    1536 px); the scope went into the tag instead.
  - The panel's "Frame 1" row was not given "· 6 photos" (the fourth count was pushed out).
  - #34 stays on the reason's line (a line of its own pushed the row below it out of the panel at
    1536×700).
  - #9 is a tooltip, not the label "Replace with" (cut at 1024 px).
  - The practice menu's first line still says "in all scenes": the mock-up's "in this scene" would
    have been false — the count is of every practice record.
  - #17 changes the Review list only; "scripts read list distances in 66 places" (said when
    choosing) was wrong — two places at most.
  - "Reset view" is the arrow alone below 1280 px; the footer, the queue bar and the distance column
    each gave up a word or pixels (Edge_usage-fixes-2, Case 5).
  - Leaving the sample check also restores the camera (not in the plan; an edge case).
- **The user's records:** every check ran in a browser started by the script. No saving or deleting
  code was touched and no storage format changed (#47 is the menu's wording). The judged file in
  the repository was read by two scripts and is byte-identical afterwards (checked as an item).
- **Done when — all met on the production build (:3100), final build:**
  - Regression on the final build, 26 scripts run one at a time (02:01 – 02:59): new checks **179 / 179** (`a` 32, `b` 32, `c` 32, `d` 32, `e` 37, `f` 14), the earlier `fix-usage` checks **169 / 169** (`a` 41, `b` 26, `c` 50, `d` 39, `e` 13 — the items that need the user's own export files were skipped: 3 of `c`, 4 of `d`), `hide.js` **67 / 67**, F8 **545 / 545**, F7.5 **360 / 360**. The first full run had 3 failures, all in the new `a`: bundle A checked "one button with 'reset' in its text" and bundle E added "Reset view". The expectations were corrected and `a` re-run alone, 32 / 32 (`assets/fix-usage-2/2026-11-30_result/regression_summary.txt`). Captures of each bundle looked at by eye.
  - Tests **1,335** (were 1,294; +41), `tsc --noEmit` 0 errors, CI lint 0 errors (19 warnings, as
    before), production build passes.
- **Check scripts that had to change** (listed with reasons in `assets/fix-usage-2/README.md`):
  renamed texts — F7.5 `c` `d` `edge` `reg` `perf`, F8 `f2`, fix-usage `a` `b` `c` `d` `e`; a changed
  behaviour — F7.5 `edge` E12 (the slider's floor). One unit test pinned "Escape is not a shortcut"
  and was changed on purpose.
- **Found while building (Edge_usage-fixes-2.md):** "Reset view" did nothing while the view was
  still gliding; leaving the sample check came back to another photo of the same object; a click on
  the camera name also deselected; a hook below an early return; four places where longer text cut
  its neighbour (three seen in the captures, not by the scripts).
- **Not checked:** the user's own browser; a real GPU; the Vercel deployment; tooltips as they look
  on hover; "4 of 10 scenes" while scenes load and the edit note with several edits (unit tests only).
- **Not done, by decision:** #23, #36, #18, #48 (already said on screen — see above); the 10 that
  need layout or design (#5, #11, #16, #24, #25, #26, #28, #29, #38, #42); the 4 recommended against
  (#6, #13, #14, #49). The design-side alternatives of this round were not taken either: presets
  that ADD (#9), "]" that skips cameras (#8), two greys (#32). The usage page
  (`docs/learning/usage/`) was not touched and is out of date where it describes these 25 — listed
  in the handoff under "순서 ㉡".
- **Captures:** `docs/plan-feature/assets/fix-usage-2/` (`compare.html`: now ↔ mock-up at three
  widths, then the result of each bundle).
- **Edge refs:** `docs/edgecases/Edge_usage-fixes-2.md`.

<!-- KO (move to a localized file)
## 사용법 세션에서 찾은 것 고치기 — 두 번째: 글자와 표시, 작은 동작 (기능이 아님) ✅ 완료 (2026-11-30)
- **무엇인가:** 기능이 아니고 F 번호가 없다. 먼저 고친 아홉 가지 뒤에 49가지 가운데 43가지가 남았고, 사용자가 다음에 할 것을
  정했다: "글자와 표시" 19개와 "작은 동작" 10개, 모두 29가지. 배치나 설계가 필요한 10가지는 나중이다. 설계 문서 없이: 29가지를
  실제 앱에서 다시 재현 → 표(지금 / 바꿀 것 / 크기)와 추천 → 실제 앱 위의 시안(세 폭) → 사용자가 고름("추천대로") → 묶음 다섯의
  짧은 계획과 승인 → 묶음마다 배포용 빌드에서 확인해 보이고 "넘어가자"를 받음(다섯 번).
- **재현해 보니 목록이 바뀌었다:** 29가지 가운데 넷은 화면이 이미 말하고 있어 그대로 두었다(23, 36, 18, 48번). 47번은 절반이
  이미 있었다. 그래서 **25가지를 고쳤다**: 글자와 표시 1, 2, 3, 7, 12, 21, 22, 27, 31, 32, 34, 37, 39, 40, 43, 47 / 동작 4, 8, 9,
  10, 15, 17, 30, 33, 41.
- **묶음 A (1, 2, 3, 37):** `Reviewed 0 / 2424 · this scene`과 툴팁 / `40 boxes` / `Reset filters`, `Clear search`,
  `↺ First frame` / `This scene Precision 77%`. 맨 위 줄이 가장 빡빡한 경우도 13개 폭에서 한 줄(여유 최소 54px).
- **묶음 B (17, 21, 22, 47):** 목록의 거리가 소수 한 자리(올림)라 필터와 어긋나지 않는다(8가지 × 40줄에서 일치. 필터는 그대로) /
  `5 to review · 35 hidden`, `List done · 35 hidden by filters` / 연습 점수 칸의 두 줄 / 내려받기 항목의 범위
  (`all 10 scenes`, `this scene only`).
- **묶음 C (7, 27, 30, 31, 32, 33, 34, 40):** `· all classes — not filtered` / `original labels · your 1 box edit is not applied
  here` / `Show only`와 툴팁 / `BR photo` / `not scored · select a box for why` / 슬라이더가 0.05에서 멈춤 /
  `— same object in BR: found` / `J / K to step`.
- **묶음 D (9, 12, 40, 41, 43, 39):** Explore의 목록은 `Matches` / `J / K` / `23 labels missed, added over the 6 photos` /
  프리셋 툴팁 / 조건 창은 늘 `Objects of a class`로 / `100 of 200 judged · first 100 done`.
- **묶음 E (4, 8, 10, 15, `Esc` 안내):** `↺ Reset view` / 안내의 카메라 이름이 버튼 / `Esc`로 선택 풀기 / `Esc`로 표본 검수
  나가기, 나오면 들어가기 전의 장면, 프레임, 선택, 카메라로 / **한 번에 한 가지**(메뉴, 장면 목록, 조건 창, 불러오기 창, 보고서,
  편집 화면이 열려 있으면 그것만 닫는다) / 3D 안내 상자의 `Esc · deselect`.
- **시안, 계획과 달라진 점과 이유:** Evaluate 목록 제목은 `Results` 그대로(`Photo results`는 두 줄로 꺾였다) / 패널의 `Frame 1`
  줄에는 `· 6 photos`를 붙이지 않음(넷째 숫자가 밀려났다) / 34번은 같은 줄에(따로 한 줄이면 아래 줄이 패널 밖으로) / 9번은
  툴팁만(`Replace with`는 1024px에서 잘렸다) / 연습 메뉴의 첫 줄은 `in all scenes` 그대로(시안대로 쓰면 틀린 말) / 17번은 Review
  목록만, "스크립트 66곳"은 틀린 말이었다 / `Reset view`는 1280px 미만에서 화살표만 / 표본 검수에서 나올 때 카메라도 되돌린다
  (계획에 없던 것. 엣지에서 나왔다).
- **사용자의 기록:** 확인은 전부 스크립트가 띄운 브라우저에서. 저장하고 지우는 코드와 저장 형식은 건드리지 않았다. 저장소의
  판정 파일은 두 스크립트가 읽기만 했고 전후 바이트가 같다.
- **완료 기준:** (전체 회귀 결과는 영어 본문) 테스트 1,335개(1,294 + 41), 타입 오류 0, 린트 오류 0(경고 19개 그대로).
- **함께 고친 확인 스크립트:** 글자를 바꾼 탓 — F7.5 `c` `d` `edge` `reg` `perf`, F8 `f2`, fix-usage `a` `b` `c` `d` `e` / 동작이
  바뀐 탓 — F7.5 `edge`의 E12. 단위 테스트 한 줄("`Escape`는 단축키가 아니다")은 의도적으로 바꿨다.
- **만들다 찾은 것(Edge_usage-fixes-2.md):** 미끄러지는 중의 `Reset view`가 듣지 않음 / 표본 검수에서 나오면 같은 물체의 다른
  사진 / 카메라 이름을 누르면 선택이 풀림 / 일찍 끝나는 줄 아래의 훅 / 글자가 길어져 옆 칸이 잘린 곳 넷(셋은 캡처에서 찾음).
- **확인하지 않은 것:** 사용자의 실제 브라우저, 실제 GPU, Vercel 배포, 툴팁이 뜨는 모습, 단위 테스트로만 본 두 문장.
- **하지 않기로 한 것:** 23, 36, 18, 48번 / 배치나 설계가 필요한 10가지 / 고치지 않기를 권한 4가지 / 이번 묶음의 설계 쪽 대안
  (프리셋을 더하기로, `]`가 건너뛰기, 회색을 두 색으로). 사용법 페이지는 건드리지 않았고 이 25가지에 대해 낡았다(인수인계 "순서 ㉡").
-->

## F9 — Trajectory view: the path of the selected object ✅ Done (2026-11-30; F9-A … F9-E)
- **What this is:** the first feature after the roadmap (F3 – F8). The user chose it from the
  candidates of another session ("궤적 보기부터", 2026-11-30; `docs/plan-feature/candidates_2026-11-30.md`).
  Design doc `docs/plan-feature/F9_trajectory_view.md`; 30 mock-ups drawn onto the real app
  (`assets/F9/compare.html`); approved with "전부 추천대로 진행하자".
- **Goal:** show how ONE object's boxes sit across the frames of a scene, so a reviewer can see
  which frame to check: a dot where the box is in each frame, straight lines between neighbouring
  frames. A kink does not say "wrong" — it says where to look.
- **Facts established before the design (the handoff had them as guesses):**
  - All 404 frames carry the car's pose (`Frame.egoPose`); the object id is the same in every frame
    (`Detection3D.id` = nuScenes `instance` token): 911 objects, 18,538 boxes, **none** leaves and
    comes back, 30 are in one frame only. Keyframes are 0.40 – 0.60 s apart (median 0.50).
  - Each frame stores its boxes relative to the car AT THAT MOMENT, so another frame's position has
    to be converted: without it the default scene is off by a median of 25 m (up to 96 m; the car
    drives 93.5 m). The four steps already existed in `lib/geometry/transforms` (F8 uses them).
  - A scene's boxes are all in memory (`loadScene`); nothing more is fetched.
  - Draw calls, measured on the production build by adding lines to the running scene: one object
    +1; every object of the frame with a line each +40 (42 → 82) and +155 on the 156-box frame
    (158 → 313); merged into one object +1. JS time was too noisy to conclude from (the same
    setting differed 2× between two runs) and is not used.
  - Drawing every object shows little: 53 of the default scene's 95 objects move less than 0.5 m in
    the whole scene.
- **Decided by the user (all as recommended):** (1) the selected object only; (2) the 3D view AND
  the top-view editor; (3) behind bright, ahead dim; (4) our own car is NOT drawn (usage finding #5
  stays open); (5) the path follows the boxes the mode draws — edited positions in review, the
  dataset's in evaluate / explore; (6) a `Path` switch in the timeline next to `Follow`, no
  clicking on dots; (7) the number F9.
- **F9-A — the math (`lib/tracks`).** `trackOf` (an object's boxes in frame order, as the bottom
  centre of each box in the GLOBAL frame), `pathOf` (the track in the frame on screen: points with
  past / current / future, segments between NEIGHBOURING frames only), `nearestPoint`,
  `bottomCentreOf`; `describe.ts` holds the legend and the reasons for "no path" as data.
- **F9-B — the 3D view.** `TrackPath` (one `lineSegments` + one `points`: two draw calls whatever
  the length; brightness is a vertex colour, not a second material; no pointer handlers, so box
  clicks and click-to-deselect are untouched), `PathLegend`, the `Path` switch in `Timeline`,
  `useSelectedPath` (the wiring). Off by default, not stored.
- **F9-C — the top-view editor.** `BevPath` draws the same `Path` from above (SVG, under the box
  and its handles, no pointer events). It is built from the frame on screen AS DRAWN, so it bends
  with a box while it is dragged, nudged or undone. Two lines in the editor's legend.
- **F9-D — modes and edges.** The edge script was run before fixing: 4 of 38 items failed — one
  real problem and three wrong expectations (Edge_F#9).
- **Done when — all met on the production build (:3100):**
  - Switch off: **41 draw calls (1440×900) / 42 (1536×700)** on the 40-box frame — the floor before
    F9. On, with a box selected: **+2** (44; 158 → 160 on the 156-box frame). Same canvas element
    throughout; after 30 presses of the switch the number of GPU geometries is unchanged.
  - Every dot and line end is where the FILE puts the box, computed by the scripts with their own
    math: within 0.000002 m in the 3D view, 1 mm in the top view (its SVG prints three decimals).
  - Unit tests on the shipped data: all 18,538 boxes are placed where the file says (bottom centre),
    and a path passes through the box of the frame on screen for every object and frame; the bus
    `8a26f7` is in 41 frames, 46.5 m along the ground.
  - 1536 / 1280 / 1024 px: no sideways scroll, the four timeline buttons on one line (the control
    block 264 → 324 px), nothing cut; the legend is one row, two rows at 1024 px (inside the view).
  - New checks: `b` **50 / 50**, `c` **26 / 26**, `d` **39 / 39**.
  - Regression on the final build (HEAD `5f307b1`), 29 scripts run one at a time (05:23 – 06:10,
    47 min): F9 **115 / 115** (`b` 50, `c` 26, `d` 39), fix-usage-2 **179 / 179**, fix-usage
    **169 / 169** (the 7 items that need the user's own export files were skipped: 3 of `c`, 4 of
    `d`), F8 **545 / 545**, F7.5 **360 / 360**, `hide.js` **67 / 67** — 1,435 items, no failure,
    on the first run (`assets/F9/2026-11-30_result/regression_summary.txt`).
  - Tests **1,369** (were 1,335; +34), `tsc --noEmit` 0 errors, CI lint 0 errors (19 warnings, as
    before), production build passes.
  - Locked numbers untouched: the path is drawing only. No storage key and no export format was
    added or changed (checked: the storage keys are the same after using the switch).
- **Differences from the plan, and why:**
  1. **A path is not drawn for a box the filters hide** (the plan had this as "not checked yet").
     The selection survives a filter, so the path stayed on its own in empty space. It now uses
     the page's own visibility rule (`visibleIds3DOf`); in a frame the object is not in, its box of
     the nearest frame decides. New status `hidden`, with its own line of text.
  2. **No "length of a track" function.** Only a test used it, and it summed 3D distances (47.6 m)
     where the design doc's 46.5 m is along the ground. Removed; the test computes it.
  3. **Four files instead of one in `components/`** (`TrackPath`, `PathLegend`, `useSelectedPath`,
     `BevPath`): the hook keeps `page.tsx` to wiring (+ about 30 lines; the plan allowed for a hook
     "if it grows").
  4. **Playback (decision 14): kept as it is** — the box glides (F2), the path changes per frame
     like the LiDAR points. Shown with pictures, also for the worst case (a parked car while our car
     drives 8 m per frame); no objection. Gliding the path would draw positions between keyframes.
  5. **The legend says "~0.5 s"** (measured spacing 0.40 – 0.60 s), and "box position", not
     "labelled": an edited or practice box is not the dataset's label.
  6. **The editor got legend lines of its own** (the plan named only the 3D legend): in focus view
     the editor covers the 3D view. At 1024 px in split view (two views of 316 px) they wrap to four
     lines — inside the view, but large.
  7. **A mouse click does not leave the focus on the switch** (Space would switch it off again
     while judging) — the same rule as "Reset view"; not in the plan.
  8. Decision 12 (the path is drawn over points and boxes, `depthTest` off) and decision 11 (1 px,
     white) were built as recommended and shown in every capture; the user did not ask to change
     them.
- **Check scripts that had to change:** none. The switch was ADDED between two
  buttons, and no earlier script counted the timeline's buttons or fixed the width of a frame cell:
  all 26 earlier scripts passed unchanged, the draw-call floor checks (41 / 42) included.
- **Found while building (Edge_F#9.md):** the path of a filtered-out box (fixed); playback (kept);
  three wrong beliefs about the app in the edge script (a class chip means "show only", a filtered
  row is dimmed not removed, the practice set does not move a box in every frame); 46.5 m vs 47.6 m.
- **Not checked:** the user's own browser; how thin the 1 px line is on a high-DPI screen; the
  Vercel deployment; a real GPU for the built feature (the design-phase cost measurement was run on
  both; the checks run on software GL).
- **Not done, by decision:** every object's path; our own car and its path (#5); clicking a dot to
  open its frame; a keyboard shortcut; remembering the switch across a reload; marking "suspicious"
  frames automatically (a threshold would be a claim). The usage page (`docs/learning/usage/`) was
  not touched and is out of date wherever the timeline is shown — listed in the handoff under
  "순서 ㉡".
- **Captures:** `docs/plan-feature/assets/F9/` (`compare.html`: the mock-ups, then the real screens
  of each step; `2026-11-30_measure/`: the facts and the cost measurements).
- **Edge refs:** `docs/edgecases/Edge_F#9.md`.

<!-- KO (move to a localized file)
## F9 — 궤적 보기: 고른 물체의 길 ✅ 완료 (2026-11-30; F9-A ~ F9-E)
- **무엇인가:** 로드맵(F3 ~ F8) 뒤의 첫 기능. 사용자가 다른 세션의 후보 가운데서 골랐다("궤적 보기부터"). 설계 문서
  `F9_trajectory_view.md`, 실제 앱 위의 시안 30장, 승인 "전부 추천대로 진행하자".
- **목표:** 물체 **하나**의 박스가 장면의 프레임들에 걸쳐 어떻게 놓였는지 보인다: 프레임마다의 박스 자리에 점, 이웃한 프레임
  사이에 곧은 선. 선이 꺾였다고 "틀렸다"가 아니라 "여기를 보라"다.
- **설계 전에 사실로 바꾼 것:** 404프레임 모두에 차의 위치가 있다 / 물체 ID가 프레임을 넘어 같다(물체 911개, 박스 18,538개,
  중간에 빠지는 물체 0개, 한 프레임뿐인 물체 30개) / 키프레임 간격 0.40 ~ 0.60초 / 좌표를 옮기지 않으면 처음 여는 장면에서
  가운데 값 25m, 최대 96m 어긋난다. 옮기는 계산은 `lib/geometry/transforms`에 이미 있었다 / 장면의 박스는 모두 메모리에 있다 /
  그리기 호출: 물체 하나 +1, 물체마다 선 하나씩이면 물체 수만큼(42 → 82, 158 → 313), 묶으면 +1. JS 시간은 흔들려서 쓰지 않았다 /
  모든 물체를 그려도 보이는 것이 적다(95개 가운데 53개가 0.5m도 안 움직인다).
- **사용자가 정한 것(전부 추천대로):** ① 고른 물체 하나 ② 3D 화면과 편집 화면 둘 다 ③ 지나온 길은 밝게, 갈 길은 흐리게
  ④ 우리 차는 그리지 않는다(5번은 그대로 남는다) ⑤ 그 모드가 그리는 박스를 따른다 ⑥ 타임라인의 `Follow` 옆 `Path`, 점 누르기 없음
  ⑦ F9.
- **A — 계산(`lib/tracks`):** `trackOf`(전역 좌표의 박스 바닥 가운데), `pathOf`(지금 프레임에서 본 길, 이웃한 프레임만 이음),
  `nearestPoint`, `bottomCentreOf`, 범례와 "길 없음"의 글자(`describe.ts`).
- **B — 3D 화면:** `TrackPath`(선 하나 + 점 하나 = 그리기 호출 2. 밝기는 꼭짓점 색. 누를 수 없는 물체라 박스 누르기와 빈 곳
  눌러 선택 풀기는 그대로), `PathLegend`, 타임라인의 `Path`, `useSelectedPath`. 처음에는 꺼짐, 저장하지 않음.
- **C — 편집 화면:** `BevPath`가 같은 길을 위에서 본 모습으로 그린다(박스와 손잡이 아래, 마우스를 받지 않음). 화면에 그려지는
  그대로의 프레임으로 만들기 때문에 끌기, 화살표 키, 실행 취소를 따라 꺾인다. 편집 화면의 범례에 두 줄.
- **D — 모드와 경계:** 엣지 스크립트를 고치기 전에 먼저 돌렸다: 38항목 가운데 4개 실패(진짜 문제 하나, 틀린 기대 셋).
- **완료 기준:** 끈 상태 41 / 42번 그대로, 켜면 +2(44, 158 → 160), 캔버스 그대로, 스위치를 30번 눌러도 geometry 수 그대로 /
  모든 점이 파일의 박스 자리와 같다(3D 0.000002m, 편집 화면 1mm 안) / 단위 테스트: 박스 18,538개 전부가 파일의 자리,
  모든 물체와 프레임에서 길이 그 프레임의 박스를 지난다 / 세 폭에서 가로 스크롤 없음, 버튼 넷 한 줄(264 → 324px), 범례는
  1024px에서 두 줄 / 새 확인 `b` 50, `c` 26, `d` 39 / (전체 회귀는 영어 본문) / 테스트 1,369개(+34), 타입 오류 0, 린트 오류 0 /
  잠긴 숫자와 저장 형식, 내보내기 형식은 건드리지 않았다.
- **계획과 달라진 점과 이유:** ① 필터로 가려진 박스의 길은 그리지 않는다(계획에서는 "확인 필요". 선택이 필터를 넘어 남아서
  길만 빈 곳에 남았다. 박스와 같은 규칙을 쓴다) ② "길의 길이" 함수를 뺐다(테스트만 썼고, 46.5m는 바닥 거리인데 3D 거리
  47.6m를 냈다) ③ 컴포넌트 쪽 파일이 넷(`page.tsx`는 잇기만 하게 훅으로) ④ 재생 중은 그대로 둔다(그림을 보이고 이의 없음)
  ⑤ 범례는 `~0.5 s`, "labelled"가 아니라 `box position` ⑥ 편집 화면에도 범례 줄(초점 보기에서 3D 화면이 가려지므로. 1024px
  나란히 보기에서 네 줄이 된다) ⑦ 스위치를 마우스로 누르면 포커스가 남지 않는다 ⑧ 결정 11, 12는 추천대로 만들어 보였고
  바꾸자는 말이 없었다.
- **만들다 찾은 것:** `Edge_F#9.md`.
- **확인하지 않은 것:** 사용자의 실제 브라우저, 배율이 높은 화면에서의 선 굵기, Vercel 배포.
- **하지 않기로 한 것:** 모든 물체의 길, 우리 차(5번), 점을 눌러 그 프레임으로, 단축키, 새로 고침 뒤의 기억, 이상한 프레임 자동
  표시. 사용법 페이지는 건드리지 않았고 타임라인이 보이는 화면 전부에서 낡았다(인수인계 "순서 ㉡").
-->

## F10 — 3D detection results: upload and score ✅ Done (2026-11-30; steps 0, A, B, C — step D was decided against)

**Goal.** A result file written by a 3D detector outside this app (nuScenes detection format) is
uploaded on screen; its 3D boxes are drawn in the 3D view together with the labels, and it is scored
against the labels by the nuScenes detection benchmark's rules. The shipped 2D evaluation (YOLO)
stays as it is. Design: `docs/plan-feature/F10_3d_detection_results.md` (its "승인 기록" lists what
changed at approval). Mock-ups, measurements and scripts: `docs/plan-feature/assets/F10/`.

**Steps.** 0 data ✅ · A reading and drawing ✅ · B scoring ✅ · C entrance and edge cases ✅ ·
D — remember the uploaded results in IndexedDB — NOT done (the user, at the end of step C: finish F10
without it; a re-upload takes a second, storing would add a stored format and its failure paths).

**Decisions (user, 2026-11-30).**
- Format: the nuScenes detection result file as it is, and only that. The scorer does not know the
  format (a second reader could be added later); no format-plug-in framework is built now.
- Scoring: the benchmark's rules "without compromise" — centre-distance matching, the class ranges,
  the zero-point and bike-rack filters, per-class AP, **mAP by the official rule** (10 classes, a
  class without labels counts 0; the mean over labelled classes is shown next to it as a secondary
  number), the five true-positive errors and **NDS**. The design doc had left velocity / attribute
  errors and NDS out; the user's answer put them in.
- Screen: the model chip in the header becomes the model menu (also the upload entrance); labels
  solid and model boxes dashed, both in outcome colours; only the selected model box is drawn into
  the photo.
- Sample data: a SYNTHETIC result file made from the labels is shipped (not a model's output, and
  it says so); third-party result files are not shipped (no licence in the archive).
- Kept in the tab's memory only, unless step D is chosen. Sample check and Report are hidden while
  a 3D result is the model being scored; the locked numbers of the 2D evaluation do not change.
- The official tool (nuscenes-devkit) will be installed in step B to compare numbers — the user is
  asked again, with the size, before installing.

**Facts measured before the design** (design doc, section 2): the devkit's matching code read line
by line; drawing every model box as its own object costs +91 … +145 draw calls, all boxes in one
object +1, the floor (41 / 42) unchanged when off; reading the real 214 MB file freezes the screen
for 0.55 s on the main thread and not at all when streamed in a Web Worker (0.8 s; a 1 GB file:
whole-file reading fails, streaming takes 3.6 s); the labels carried no radar point count, which
would have dropped 147 more labels than the benchmark does on the four validation scenes.

### Step 0 — data ✅ (2026-11-30)
- [x] `scripts/prep_nuscenes.py` writes four more raw values (prepped format 1.3 → 1.4, all
      optional): `annotation.numRadarPts`, `annotation.attribute`, `frame.lidar.egoPose`,
      `scene.split` (in `scenes.json`). JSON regenerated with `--skip-photos`.
- [x] The 10 regenerated `frames.json` are byte-identical to the old ones once the three new fields
      are removed (compared by script); `scenes.json` differs by the version and `split` only; the
      404 point files and the photos did not change. 7,811,094 → 8,688,367 bytes (+11.2%).
- [x] `lib/nuscenes` (types, parser, catalog) and `lib/types` read the new values
      (`BoxAnnotationInfo.radarPoints` / `attribute`, `Frame.lidarEgoPose`, `SceneInfo.split`). No
      screen uses them yet.
- [x] `scripts/make_sample_results.py` → `public/sample-data/nuscenes/sample-results/synthetic_3d_results.json`
      (162 frames of the four validation scenes, 5,000 boxes, 1,305,779 bytes, fixed seed,
      `--check` reproduces it). `meta.synthetic: true`.
- **Tests:** 1,369 → 1,378 (9 new: annotation facts, LiDAR-time pose, split). Type errors 0, lint
  errors 0. On the real app (production build, :3100): `assets/F10/checks/step0.js` 12 / 12 (floor
  41 / 42 draw calls, the 2D scores as recorded), F9 `b.js` 50 / 50. The full regression was not
  run (no screen changed).
- **No stored format and no export format changed.** Not committed data outside the repository:
  the public Megvii result files stay in `C:\data\sets\nuscenes_detections\`.

### Step A — reading and drawing ✅ (2026-11-30; shown to the user, see "Decisions")
- [x] **Reading (pure, `lib/nuscenes/results/`).** `createResultScanner` reads the file as a stream
      of bytes (bracket depth + "inside a string"), keeps the lists of the app's frames and `meta`,
      counts the rest. `readResultBox` checks one box (six kinds of problem). `buildResultFile`
      accepts — with a summary of what was used, skipped and left out — or rejects with one of nine
      reasons and a sentence. `readResultStream` runs them over a stream.
- [x] **In a Web Worker** (`components/detection-results/result-file.worker.ts`, its own 7.8 KB
      chunk in the webpack production build — the design had the bundling as unverified).
- [x] **The common shape (`lib/detection3d/`).** `ModelBox3D`, `det3d:<frame>:<position>` ids,
      `selectModelBoxes` / `countModelBoxes` / `scoreSliderFloor`. No dataset knowledge.
- [x] **Drawing.** `lib/geometry/box-wire` (edges → dashes) and `components/viewer-3d/ModelBoxes`:
      all model boxes of the frame in ONE dashed `LineSegments`; the selected / hovered one drawn
      again in a second object; one invisible `InstancedMesh` for clicks.
- [x] **The model menu** (the chip of Evaluate's top bar): which model is on screen, `Upload 3D
      results…`, and — taken forward from step C because it is three lines — `Remove uploaded results`.
- [x] **Selecting a model box** through the one `selectedObjectId` (list row, click in the 3D
      view, J / K); dropped when its frame, the filters or the model on screen take it away.
- [x] The list (`ModelBoxList`), the panel (`DetectionResultsPanel`: the selected box, the file's
      counts, coverage per scene), the filter bar (min score with the file's floor, the ten
      detection classes), the timeline (model boxes per frame), the scene list ("In file").

**Done when (design doc, step A) — measured on the production build, `assets/F10/checks/a.js` 82 / 82:**
- The real file uploads unchanged: `megvii_val.json`, 224,899,254 bytes, 6,019 frames → on screen
  in **1.0 – 1.1 s** (three runs: 1,042 / 1,041 / 1,133 ms), longest gap between two frames of the page **17 ms** (limit 100 ms). 162 frames
  used, 5,857 skipped, 242 of the app's frames not covered, 13,279 boxes read, none left out.
- The corners in the scene equal an independent calculation (plain JS in the script, not the
  app's code): worst difference **0.0000026 m** (limit 0.002 m), checked on four frames of two
  scenes and with 50, 45, 145, 31, 13 and 11 boxes.
- Draw calls: without results 41 (1440×900) / 42 (1536×700) as before; with results **+1**,
  whether 50 or 145 boxes; **+2** with one selected. The canvas is the same element throughout.
- Back on `yolov8n` the bar reads `Report yolov8n This scene Precision 77% Recall 68%` again;
  `localStorage` and `sessionStorage` have no new key.
- 1536×700, 1280×720, 1024×768: one-line top bar and filter bar, no sideways scroll, no cut text.

**Tests.** 1,485 pass (107 new: scanner 24, read-file / read-box / classes 33, shipped sample
file 5, placing 5, wording and label classes 13, known frames 4, `lib/detection3d` 13, box wires 9,
track wording 1). Type errors 0, lint errors 0 (19 warnings as before). Real app: `a.js` 82 / 82;
regression of the folders whose screens were touched — 17 scripts, 733 / 733 (F10 step 0, F7.5, fix-usage-2, F9, COCO hidden), and on the final build 6 of them again, 201 / 201. The full regression (29 scripts,
about 47 min) is left for step C.

**Decisions made while building (not in the design).**
- **Boxes are kept in the world (global) frame, not the ego frame** the design named: nothing is
  converted at reading, drawing uses the labels' own `boxInFrame`, and step B can measure in the
  global x-y plane exactly as the devkit does.
- **Step A shows no score, and says so**: model boxes are one colour (sky, dashed), the panel
  states "not compared with the labels", the legend reads `model box · not scored`. The outcome
  colours of the approved mock-up (A1) arrive with the matching in step B.
- **The class chips are the ten detection classes while 3D results are on screen** (design
  decision 8), and the class filter is dropped whenever the vocabulary changes (Edge_F#10 Case 1).
- **A file is used as soon as it is accepted**; a rejected one is shown in the menu. The confirm
  dialog is step C.
- `page.tsx` grew from 2,627 to 2,845 lines: the derivations are in `useModelBoxesOnScreen` and
  `lib/`, what is left is connecting (the new branches, the menu's props, three handlers).
- **Edge refs:** `docs/edgecases/Edge_F#10.md` (7 cases, 7 recorded and not fixed).

### Step B — scoring ✅ (2026-11-30; shown to the user: "좋다". The official tool is not installed — the user's decision)
- [x] **The scorer (pure, `lib/detection3d/`, knows no dataset).** `rules.ts` (the rule table it
      is handed), `quat.ts`, `prepare.ts` (what is left out before matching), `match.ts`
      (centre-distance matching, every class at every distance; also as a generator),
      `metrics.ts` (AP, mAP, the five true-positive errors, the combined score), `outcomes.ts`
      (found / missed / false alarm at one distance and one minimum score), `rows.ts` (the list
      and one sentence per row).
- [x] **The nuScenes side (`lib/nuscenes/results/`).** `rules.ts` — `NUSCENES_DETECTION_RULES`,
      the only place the benchmark's values exist; `scoring-input.ts` — `scoringFramesOf` (labels
      back to the global frame, the car at LiDAR time, LiDAR + radar points, label velocity from
      the neighbouring frames, racks as regions); `photo.ts` — the selected model box in the photo.
- [x] **`useDetectionScoring`** connects them: matching once per file in 8 ms slices, scores per
      file and per scene, counts re-read on every slider step.
- [x] **Screen.** Labels solid and model boxes dashed, both in outcome colours; the list is the
      frame's RESULTS (missed → false alarms → found → not scored, "Show only" chips); a found
      label and its model box are one row and one selection; `MATCH WITHIN 0.5 | 1 | 2 | 4 m`;
      the panel (selected result and its one sentence, conditions line, precision / recall / mAP /
      NDS with the counts behind them, the frame's counts, AP and errors per class, one row per
      scene, the file's facts); top bar `3D <file> This scene Precision NN% Recall NN%`; timeline
      = labels missed per frame; scene list = recall per scene; the selected model box projected
      into the photo, the camera going to one that sees it.
- [x] `ModelBoxList` (step A's list of model boxes) is deleted; `ResultList3D` replaces it.

**Done when (design doc, step B) — production build, `assets/F10/checks/b.js` 54 / 54:**
- **The app's numbers equal the reference calculation** (`reference_eval2.js`: the original
  nuScenes tables, no code shared with the app), Megvii file, four validation scenes: labels
  scored 4,831 (left out: class 114, range 1,740, no points 536), boxes scored 10,960 (range
  2,293, rack 26); at 2 m / 0.30 **found 3,607 · missed 1,224 · false alarms 649**; mAP **0.601**
  (0.668 over the 9 labelled classes); ATE 0.304 · ASE 0.314 · AOE 0.252 · AVE 0.313 · AAE 0.385;
  NDS **0.644**; AP of every class to three decimals. Also per scene (scene-0916: precision 85 %,
  recall 81 %, mAP 0.434 / 0.723 over 6 classes, NDS 0.496), at 0.10, and for the shipped
  synthetic file (found 3,446 · missed 1,385 · false alarms 392, mAP 0.618, NDS 0.619).
- **649, not the design's 625**: the design-phase reference dropped the false alarms of classes
  with no label (24 boxes). Edge_F#10 Case 8.
- One frame (scene-0916, frame 19) counted a third way, in the check script: 43 found · 7 missed
  · 6 false alarms · 23 not scored — list, chips, panel and the colours in the 3D scene agree.
- MIN SCORE and MATCH WITHIN move the counts; mAP, NDS and every AP do not.
- The 214 MB file: on screen WITH scores in 1.1 s, longest gap between two frames 17 ms.
- Draw calls +1 with the scored boxes, +2 with one selected; without results 41 / 42 as before.
- Back on `yolov8n`: `Report yolov8n This scene Precision 77% Recall 68%`, score 0.25, IoU choice
  and Sample check; no new key in `localStorage` / `sessionStorage`; no export or stored format changed.
- 1536×700, 1280×720, 1024×768: one-line bars, no sideways scroll, no cut text (incl. the new
  check for text clipped by height, Edge_F#10 Case 11).
- **Not done, by the user's decision:** the design's optional second proof — the same numbers from
  nuscenes-devkit on `mini_val` (81 frames). Its newest version pins `numpy < 2`, which has no
  wheel for this machine's Python 3.13, so it would likely not run; the user: "안돌확률이 높으면 우선
  재지말자". The devkit only recomputes scores — it plays no part in reading an uploaded file.

**Tests.** 1,560 pass (75 new: scorer 41, rows 11, nuScenes rules / label velocity / scoring input
/ the synthetic file's numbers 20, model box in the photo 3). Type errors 0, lint errors 0 (19
warnings as before). Real app: `b.js` 54 / 54; `a.js` 82 / 82 after 30 of its items were rewritten
for the scored screen; regression of the folders whose screens were touched — 17 scripts, 733 / 733 (F10 step
0, F7.5, fix-usage-2, F9, COCO hidden). The full regression (about 47 min) is step C.

**Decisions made while building (not in the design).**
- **Counts are read off the all-score matching**, never matched again per slider step; a label
  held by a box below the minimum score is "missed", and the panel says which box and its score.
- **The matching runs on the page's thread in 8 ms slices**, not in the Worker (Edge_F#10 Case 9).
- **A false alarm of a class with no label counts** (Case 8).
- **The class chips never narrow the scores** — the panel says `all classes — not filtered`.
- `page.tsx` 2,845 → 2,957 lines: the derivations are in `useDetectionScoring` and `lib/`.
- **Edge refs:** `docs/edgecases/Edge_F#10.md` Cases 8 – 14 and "Not fixed, recorded (step B)".

### Step C — the way in and its edges ✅ (2026-11-30; shown to the user: "넘어가자")
- [x] **The question before a file is used.** Reading a usable file ends in a CANDIDATE
      (`useDetectionResults.candidate`), not in results on screen; `ResultFileDialogs` asks "Use
      these 3D results?" and only "Use these results" (`confirm`) puts the file on screen. Cancel,
      Escape and a click beside the dialog forget the candidate; the results in use stay.
- [x] **The refusal as a dialog.** "This file cannot be used": the reason (one of the nine
      sentences step A wrote) and what the upload DOES accept. It used to be a note inside the menu.
- [x] **Wording as data** — `lib/nuscenes/results/dialog-text.ts`: `describeResultFile` (the
      dialog's rows and notices), `describeSplits`, `describeBoxLimit`, `describeScoreOutliers`,
      `describePartialRead`, `describeAccepted`, `SPLIT_TEXT`. The component only lays them out.
- [x] **A file of which only a part is right** — the rows "Unreadable" / "Left out" in the warning
      colour and one sentence with the counts, in the dialog and (the same sentence) in the panel.
- [x] **val / train** — the scene's split is read from the data (`SceneInfo.split`): a mark on
      every row of the panel's scene table and, while 3D results are on screen, in the scene list;
      a sentence in the dialog and in the panel; **totals per split** as soon as the file covers a
      scene of the training split (`DetectionScoring.splits`).
- [x] **"Download sample results"** in the model menu (the shipped synthetic file, tagged), and a
      line saying where the results of a real model can be had (text, not a link).
- [x] **More than 500 boxes in a frame** — accepted and warned (`summary.framesOverBoxLimit`,
      counted by the scanner over the whole file); nothing is cut at 500.
- [x] **Scores outside 0 … 1** — accepted and warned (`summary.scoresOutOfRange`); the MIN SCORE
      slider runs over the file's range (`scoreSliderRange`, and the store's threshold accepts the
      file's bounds).
- [x] README: what the tool is modelled on, the new feature section, the stale sentence.
- "Remove uploaded results" was already done in step A.

**Decisions (user, this session).** A frame over 500 boxes: accept and warn (not: refuse like the
devkit). Scores outside 0 … 1: accept, warn, and the slider follows the file. README: add the
"internal tool of one organisation" framing to the introduction and write a feature section; give
the Megvii numbers only as evidence of the check. Step C's captures (26, 4.0 MB) go into the
repository. **Step D (IndexedDB) is not done: F10 ends with step C.**

**Done when (design doc, step C) — production build, `assets/F10/checks/c.js` 84 / 84:**
- **Every kind of wrong file gets its reason**: nine files, one per reason, each uploaded and its
  sentence compared (C-31 … C-39); after each the file in use is untouched.
- **Three widths without overflow** (1536×700, 1280×720, 1024×768) — and 390×844: the dialogs
  inside the window, nothing cut, both buttons on screen also for a file with five notices.
- The real 214 MB file: the dialog asks after **1.36 s** (the dialog itself says "read in 1.0 s"),
  longest gap between two frames **17 ms**. A **1.07 GB** file (five copies of it, the real frames
  in the middle copy): 4.4 s, 17 ms, 30,095 frames in the file / 162 used.
- Behind the open question nothing has changed (the bar still reads `yolov8n`, no model box in the
  scene, the same draw calls). Escape closes the dialog and keeps the selection behind it; a key
  typed in the dialog does not move the list; Tab stays inside the dialog; a double click on "Use
  these results" does not reach what was behind the button.
- A partly right file: `Unreadable 1`, `Left out 9 · 7 unknown detection_name · 2 no usable size`.
- Over 500 boxes: `2 frames of the file hold more than 500 boxes (the most: 733)`; the frame's 501
  boxes are all listed and drawn as one object (+1 draw call).
- Scores −0.10 … 3.46: the slider runs −0.1 … 3.46; at its low end all 33 boxes of the frame are
  listed (3 of them below 0), at 0.00 exactly those 3 are gone.
- A file that covers all ten scenes: totals per split, **each equal to the reference calculation
  for those scenes** — val 89 % / 71 % / 0.591 / 0.604, train 88 % / 68 % / 0.651 / 0.674
  (`reference_eval2.js --scenes=…`; the file is synthetic, so the numbers mean nothing — what is
  checked is that the app splits and scores correctly).
- "Download sample results" hands out the shipped file byte for byte.
- Back on `yolov8n`: `Report yolov8n This scene Precision 77% Recall 68%`, the same draw calls,
  the same canvas, no new key in `localStorage` / `sessionStorage`.

**Tests.** 1,598 pass (38 new: dialog wording 25, the store's threshold bounds 5, box limit and
score range in the reader 5, the scanner's count 1, the slider's range 2 net). Type errors 0, lint
errors 0 (19 warnings as before). Real app: `c.js` 84 / 84, `a.js` 82 / 82 (7 items brought up to
the dialog and the new menu entry), `b.js` 54 / 54 (1 item: the scene rows carry the split).
**Full regression on the last build** (33 scripts, one at a time, 19:21 – 20:15, 54 min):
**1,667 / 1,667**, no failure — `assets/F10/2026-11-30_stepC/regression_summary.txt`. The 29
scripts of the earlier features: 1,435 / 1,435, script by script the numbers of the last full run
(after F9); F10: `step0` 12, `a` 82, `b` 54, `c` 84. The runner is now in the repository
(`assets/F10/checks/regress_all.sh`).

**Decisions made while building (not in the design).**
- **The file-wide count of frames over 500 boxes is taken by the scanner** (it sees every frame,
  the reader only the app's), with the limit handed in — the scanner knows no format's limit.
- **The store's `setConfidenceThreshold` takes optional bounds.** It clamps to 0 … 1 as before
  unless the caller passes the range of the file on screen. A stored format did not change (the
  viewer store is not persisted).
- **Totals per split replace the one total** when a training scene is covered — one total would
  mix scenes a model may have been trained on with scenes it was not.
- **The split marks in the scene list are shown only while 3D results are on screen.**
- **The address of the public result files is text, not a link** (it starts a 437 MB download).
- **A click shield** (0.4 s) after a dialog is closed with the pointer, and **Tab kept inside the
  dialog** — neither is in `ImportDialog`, which this was modelled on.
- **The menu is placed inside the window** (measured when it opens): at 390 px it hung 249 px off
  the left edge since step A.
- `page.tsx` 2,957 → 3,042 lines.
- **Edge refs:** `docs/edgecases/Edge_F#10.md` Cases 15 – 19 and "Not fixed, recorded (step C)".

<!-- KO (move to a localized file)
## F10 — 3D 탐지 결과 올리기와 채점 ✅ 완료 (2026-11-30. 단계 0 · A · B · C. 단계 D는 하지 않기로 했다)

**목표.** 앱 밖의 3D 탐지 모델이 쓴 결과 파일(nuScenes 탐지 형식)을 화면에서 올리면, 그 3D 박스가 3D 화면에 라벨과 함께 그려지고
nuScenes 탐지 벤치마크의 규칙으로 채점된다. 실려 있는 2D 평가(YOLO)는 그대로다. 설계: `docs/plan-feature/F10_3d_detection_results.md`
(맨 위의 "승인 기록"에 승인 때 달라진 것). 시안, 측정, 스크립트: `docs/plan-feature/assets/F10/`.

**단계.** 0 데이터 ✅ · A 읽기와 보기 ✅ · B 채점 ✅ · C 입구와 경계 ✅ · D(올린 결과를 IndexedDB에 기억하기)는 **하지 않는다**(단계 C의 끝에 사용자가 정함: F10을 그것 없이 끝낸다. 다시 올리는 데 1초이고, 저장하면 저장 형식과 그 실패 경로가 생긴다).

**정한 것 (사용자, 2026-11-30).**
- 형식: nuScenes 탐지 결과 파일 그대로, 그것 하나. 채점기는 형식을 모른다(읽는 함수를 나중에 더할 수 있다). 형식을 고르는 틀은 지금 만들지 않는다.
- 채점: 벤치마크의 규칙을 "타협하지 말고" — 중심 거리 짝짓기, 클래스별 거리, 점 0개와 거치대 거르기, 클래스별 AP, **공식 방식의 mAP**(10개
  클래스, 라벨이 없는 클래스는 0. 라벨이 있는 클래스만의 평균은 옆에 보조로), 맞은 짝의 오차 다섯, **NDS**. 설계 문서는 속도·속성 오차와
  NDS를 뺐었는데 사용자의 답으로 들어갔다.
- 화면: 맨 위 줄의 모델 칩이 모델 메뉴가 된다(올리는 입구를 겸한다). 라벨은 실선, 모델 박스는 점선, 색은 둘 다 결과 색. 사진에는 고른 모델 박스만.
- 예시 데이터: 라벨로 만든 **연습용** 결과 파일을 싣는다(모델의 출력이 아니고, 그렇게 말한다). 남의 결과 파일은 싣지 않는다(묶음에 이용 조건이 없다).
- 단계 D를 고르지 않으면 탭의 메모리에만 둔다. 3D 결과를 채점하는 동안 Sample check와 Report는 감춘다. 2D 평가의 잠긴 숫자는 바뀌지 않는다.
- 공식 도구(nuscenes-devkit)는 단계 B에서 설치해 숫자를 대조한다. 설치 전에 용량을 말하고 다시 묻는다.

**설계 전에 잰 사실**(설계 문서 2장): devkit의 짝짓기 코드를 줄 단위로 읽음 / 모델 박스를 하나씩 그리면 그리기 호출 +91 ~ +145, 한 물체로 묶으면
+1, 끄면 바닥값(41 / 42) 그대로 / 실제 214MB 파일은 주 스레드에서 0.55초 화면이 멈추고 Web Worker에서 흘려 읽으면 멈추지 않는다(0.8초. 1GB
파일은 통째로 읽기가 실패하고 흘려 읽기는 3.6초) / 라벨에 레이더 점의 수가 없어서, 그대로였으면 네 검증 장면에서 벤치마크보다 라벨 147개를 더 뺐다.

### 단계 0 — 데이터 ✅ (2026-11-30)
- [x] `scripts/prep_nuscenes.py`가 원본 값 넷을 더 싣는다(형식 1.3 → 1.4, 모두 선택 필드): `annotation.numRadarPts`, `annotation.attribute`,
      `frame.lidar.egoPose`, `scene.split`(`scenes.json`). `--skip-photos`로 JSON만 다시 만들었다.
- [x] 다시 만든 `frames.json` 10개는 새 필드 셋을 빼면 이전 파일과 바이트까지 같다(스크립트로 비교). `scenes.json`은 판 번호와 `split`만 다르다.
      점 파일 404개와 사진은 바뀌지 않았다. 7,811,094 → 8,688,367바이트(+11.2%).
- [x] `lib/nuscenes`(타입, 파서, 목차)와 `lib/types`가 새 값을 읽는다(`BoxAnnotationInfo.radarPoints` / `attribute`, `Frame.lidarEgoPose`,
      `SceneInfo.split`). 아직 어느 화면도 쓰지 않는다.
- [x] `scripts/make_sample_results.py` → `public/sample-data/nuscenes/sample-results/synthetic_3d_results.json`(네 검증 장면의 162프레임, 박스
      5,000개, 1,305,779바이트, 난수 씨앗 고정, `--check`로 같은 파일이 다시 나온다). `meta.synthetic: true`.
- **테스트:** 1,369 → 1,378개(새 9개: 박스의 사실, LiDAR 순간의 차 위치, 묶음). 타입 오류 0, 린트 오류 0. 실제 앱(배포용 빌드, 3100번):
  `assets/F10/checks/step0.js` 12 / 12(바닥값 41 / 42, 2D 점수는 기록된 그대로), F9 `b.js` 50 / 50. 전체 회귀는 돌리지 않았다(화면이 바뀌지 않았다).
- **저장 형식과 내보내기 형식은 바뀌지 않았다.** 공개된 Megvii 결과 파일은 저장소 밖 `C:\data\sets\nuscenes_detections\`에 있다.

### 단계 A — 읽기와 보기 ✅ (2026-11-30. 사용자에게 보였다)
- [x] **읽기(순수 함수, `lib/nuscenes/results/`).** `createResultScanner`가 파일을 바이트의 흐름으로 읽어(괄호 깊이 + "문자열 안인가") 앱이 가진
      프레임의 목록과 `meta`만 남기고 나머지는 센다. `readResultBox`가 박스 하나를 검사한다(틀린 곳 여섯 가지). `buildResultFile`이 받거나
      (쓴 것, 건너뛴 것, 뺀 것의 요약과 함께) 아홉 가지 이유 가운데 하나와 문장으로 거절한다. `readResultStream`이 이것들을 스트림에 돌린다.
- [x] **Web Worker에서**(`result-file.worker.ts`. webpack 배포용 빌드에서 7.8KB 조각으로 따로 묶인다: 설계에서 "확인 필요"였다).
- [x] **공통 모양(`lib/detection3d/`).** `ModelBox3D`, `det3d:<프레임>:<순서>` ID, 선택자. 데이터셋을 모른다.
- [x] **그리기.** `lib/geometry/box-wire`(모서리 → 점선 토막)와 `ModelBoxes`: 프레임의 모델 박스 전부가 점선 `LineSegments` **하나**. 고른 /
      마우스를 올린 박스는 두 번째 물체로 다시 그린다. 누르기용은 보이지 않는 `InstancedMesh` 하나.
- [x] **모델 메뉴**(Evaluate 맨 위 줄의 칩): 화면의 모델 고르기, `Upload 3D results…`, 그리고 단계 C에서 당겨 온 `Remove uploaded results`(세 줄이다).
- [x] **모델 박스 고르기**: `selectedObjectId` 하나로(목록의 줄, 3D 화면에서 누르기, J / K). 프레임·필터·화면의 모델이 그 박스를 가져가면 풀린다.
- [x] 목록(`ModelBoxList`), 패널(`DetectionResultsPanel`: 고른 박스, 파일의 수, 장면별 범위), 필터 줄(파일의 가장 낮은 점수가 바닥인 점수
      슬라이더, 탐지 클래스 10개), 타임라인(프레임별 모델 박스 수), 장면 목록("In file").

**끝났다는 증거(설계 문서, 단계 A) — 배포용 빌드에서 잼, `assets/F10/checks/a.js` 82 / 82:**
- 실제 파일이 그대로 올라간다: `megvii_val.json`, 224,899,254바이트, 6,019프레임 → **1.0 ~ 1.1초**(세 번: 1,042 / 1,041 / 1,133ms)에 화면에 나오고, 그동안 화면 사이의 가장 긴
  간격은 **17ms**(한도 100ms). 162프레임을 쓰고 5,857개를 건너뛰고, 앱의 프레임 242개는 파일에 없다. 박스 13,279개를 읽었고 뺀 것은 없다.
- 장면의 꼭짓점이 따로 계산한 값(스크립트의 순수 JS. 앱의 코드가 아니다)과 같다: 가장 큰 차이 **0.0000026m**(한도 0.002m). 두 장면의 네
  프레임, 박스 50 · 45 · 145 · 31 · 13 · 11개로 확인.
- 그리기 호출: 결과가 없을 때 41(1440×900) / 42(1536×700) 그대로. 있으면 **+1**(50개든 145개든), 하나를 고르면 **+2**. 캔버스는 계속 같은 것이다.
- `yolov8n`으로 돌아가면 맨 위 줄이 다시 `Report yolov8n This scene Precision 77% Recall 68%`. `localStorage`와 `sessionStorage`에 새 키가 없다.
- 1536×700, 1280×720, 1024×768: 맨 위 줄과 필터 줄이 한 줄, 가로 스크롤 없음, 잘린 글자 없음.

**테스트.** 1,485개 통과(새 107개: 스캐너 24, 읽기·박스·클래스 33, 실려 있는 연습용 파일 5, 자리에 놓기 5, 문장과 라벨 클래스 13, 앱의
프레임 목록 4, `lib/detection3d` 13, 박스 선 9, 궤적 문장 1). 타입 오류 0, 린트 오류 0(경고 19개 그대로). 실제 앱: `a.js` 82 / 82, 건드린
화면을 지나는 폴더의 회귀 — 17 scripts, 733 / 733 (F10 step 0, F7.5, fix-usage-2, F9, COCO hidden), and on the final build 6 of them again, 201 / 201. 전체 회귀(스크립트 29개, 약 47분)는 단계 C에서 한다.

**만들면서 정한 것(설계에 없던 것).**
- **박스를 설계가 말한 차 기준 좌표가 아니라 전역 좌표로 들고 있다**: 읽을 때 아무것도 바꾸지 않고, 그릴 때 라벨을 놓는 `boxInFrame`을
  그대로 쓰며, 단계 B가 devkit과 똑같이 전역 x-y 평면에서 잴 수 있다.
- **단계 A는 점수를 보이지 않고, 그렇다고 말한다**: 모델 박스는 한 색(하늘색 점선)이고, 패널이 "not compared with the labels"라고 적으며,
  범례가 `model box · not scored`다. 승인된 시안(A1)의 결과 색은 단계 B의 짝짓기와 함께 온다.
- **3D 결과를 보는 동안 클래스 칩은 탐지 클래스 10개다**(설계 결정 8). 낱말 묶음이 바뀔 때마다 클래스 필터를 비운다(Edge_F#10 Case 1).
- **받아들여진 파일은 바로 쓰인다.** 거절된 파일은 메뉴에 보인다. 확인 창은 단계 C다.
- `page.tsx`가 2,627 → 2,845줄이 됐다: 계산은 `useModelBoxesOnScreen`과 `lib/`에 있고, 남은 것은 연결이다(새 갈림, 메뉴의 prop, 핸들러 셋).
- **엣지:** `docs/edgecases/Edge_F#10.md`(사례 7, 고치지 않고 적어 둔 것 7).

### 단계 B — 채점 ✅ (2026-11-30. 사용자에게 보였다: "좋다". 공식 도구는 설치하지 않는다 — 사용자의 결정)
- [x] **채점기(순수 함수, `lib/detection3d/`, 데이터셋을 모른다).** `rules.ts`(건네받는 규칙표), `quat.ts`, `prepare.ts`(짝짓기 전에 빼는 것),
      `match.ts`(중심 거리 짝짓기, 모든 클래스의 모든 거리. 제너레이터로도), `metrics.ts`(AP, mAP, 맞은 짝의 오차 다섯, 합친 점수),
      `outcomes.ts`(거리 하나와 최소 점수 하나에서의 찾음 / 놓침 / 잘못 찾음), `rows.ts`(목록과 줄마다 한 문장).
- [x] **nuScenes 쪽(`lib/nuscenes/results/`).** `rules.ts`: `NUSCENES_DETECTION_RULES`. 벤치마크의 값이 있는 유일한 곳. `scoring-input.ts`:
      `scoringFramesOf`(라벨을 전역 좌표로, LiDAR 순간의 차, LiDAR + 레이더 점, 이웃 프레임으로 구한 라벨의 속도, 거치대는 구역).
      `photo.ts`: 사진 위의 고른 모델 박스.
- [x] **`useDetectionScoring`**이 둘을 잇는다: 짝짓기는 파일마다 한 번 8ms 토막으로, 점수는 파일·장면마다, 수는 슬라이더를 움직일 때마다 다시 읽는다.
- [x] **화면.** 라벨은 실선, 모델 박스는 점선, 색은 둘 다 결과 색. 목록은 프레임의 **결과**(놓침 → 잘못 찾음 → 찾음 → 채점 안 함, "Show only"
      칩). 찾은 라벨과 그 모델 박스는 한 줄이고 한 선택이다. `MATCH WITHIN 0.5 | 1 | 2 | 4 m`. 패널(고른 결과와 한 문장, 조건 줄, 정밀도 /
      재현율 / mAP / NDS와 그 뒤의 수, 프레임의 수, 클래스별 AP와 오차, 장면마다 한 줄, 파일의 사실). 맨 위 줄
      `3D <파일> This scene Precision NN% Recall NN%`. 타임라인은 프레임마다 놓친 라벨 수, 장면 목록은 장면별 재현율. 고른 모델 박스를 사진에
      투영하고 카메라가 그것이 보이는 쪽으로 간다.
- [x] `ModelBoxList`(단계 A의 모델 박스 목록)를 지웠다. `ResultList3D`가 대신한다.

**끝났다는 증거(설계 문서, 단계 B) — 배포용 빌드, `assets/F10/checks/b.js` 54 / 54:**
- **앱의 숫자가 참조 계산과 같다**(`reference_eval2.js`: nuScenes의 원본 표를 읽고 앱과 코드를 나누지 않는다). Megvii 파일, 네 검증 장면:
  채점된 라벨 4,831개(뺀 것: 클래스 114, 거리 1,740, 점 없음 536), 채점된 박스 10,960개(거리 2,293, 거치대 26). 2m / 0.30에서
  **찾음 3,607 · 놓침 1,224 · 잘못 찾음 649**. mAP **0.601**(라벨이 있는 9개 클래스로는 0.668). ATE 0.304 · ASE 0.314 · AOE 0.252 ·
  AVE 0.313 · AAE 0.385. NDS **0.644**. 클래스별 AP가 소수 셋째 자리까지. 장면별로도(scene-0916: 정밀도 85%, 재현율 81%, mAP 0.434 /
  6개 클래스로 0.723, NDS 0.496), 0.10에서도, 실려 있는 연습용 파일로도(찾음 3,446 · 놓침 1,385 · 잘못 찾음 392, mAP 0.618, NDS 0.619).
- **설계의 625가 아니라 649**: 설계 단계의 참조 계산이 라벨이 없는 클래스의 잘못 찾음(박스 24개)을 뺐다. Edge_F#10 Case 8.
- 한 프레임(scene-0916의 19번)을 확인 스크립트에서 세 번째 방법으로 셌다: 찾음 43 · 놓침 7 · 잘못 찾음 6 · 채점 안 함 23. 목록, 칩, 패널,
  3D 장면의 색이 모두 같다.
- MIN SCORE와 MATCH WITHIN은 수를 움직이고 mAP, NDS, 클래스별 AP는 움직이지 않는다.
- 214MB 파일: 점수까지 1.1초에 화면에 나오고, 화면 사이의 가장 긴 간격은 17ms.
- 그리기 호출: 채점된 박스가 있으면 +1, 하나를 고르면 +2. 결과가 없으면 41 / 42 그대로.
- `yolov8n`으로 돌아가면 `Report yolov8n This scene Precision 77% Recall 68%`, 점수 0.25, IoU 고르기와 Sample check. `localStorage` /
  `sessionStorage`에 새 키 없음. 내보내기 형식과 저장 형식은 바뀌지 않았다.
- 1536×700, 1280×720, 1024×768: 줄들이 한 줄, 가로 스크롤 없음, 잘린 글자 없음(높이로 잘리는 글자를 보는 새 검사 포함. Edge_F#10 Case 11).
- **하지 않은 것(사용자의 결정):** 설계의 두 번째(선택) 증거. `mini_val`(81프레임)에서 nuscenes-devkit이 내는 숫자와 같은가. 최신판이
  `numpy < 2`를 요구하는데 그 numpy는 이 기계의 Python 3.13용 설치 파일이 없어 돌지 않을 가능성이 크다. 사용자: "안돌확률이 높으면 우선
  재지말자". devkit은 점수를 다시 계산해 볼 뿐이고, 올린 파일을 읽는 일과는 관계가 없다.

**테스트.** 1,560개 통과(새 75개: 채점기 41, 줄 11, nuScenes 규칙·라벨의 속도·채점 입력·연습용 파일의 숫자 20, 사진 위의 모델 박스 3). 타입
오류 0, 린트 오류 0(경고 19개 그대로). 실제 앱: `b.js` 54 / 54. `a.js`는 30항목을 채점된 화면에 맞게 다시 쓴 뒤 82 / 82. 건드린 화면을
지나는 폴더의 회귀 — 17 scripts, 733 / 733 (F10 step 0, F7.5, fix-usage-2, F9, COCO hidden). 전체 회귀(약 47분)는 단계 C다.

**만들면서 정한 것(설계에 없던 것).**
- **수는 모든 점수의 짝짓기에서 읽는다.** 슬라이더를 움직일 때마다 다시 짝짓지 않는다. 최소 점수 아래의 박스가 잡고 있는 라벨은 "놓침"이고,
  패널이 어느 박스이고 점수가 몇인지 말한다.
- **짝짓기는 Worker가 아니라 페이지의 스레드에서 8ms 토막으로 돈다**(Edge_F#10 Case 9).
- **라벨이 없는 클래스의 잘못 찾음도 센다**(Case 8).
- **클래스 칩은 점수를 좁히지 않는다.** 패널이 `all classes — not filtered`라고 적는다.
- `page.tsx` 2,845 → 2,957줄: 계산은 `useDetectionScoring`과 `lib/`에 있다.
- **엣지:** `docs/edgecases/Edge_F#10.md`의 Case 8 ~ 14와 "고치지 않고 적어 둔 것 (단계 B)".

### 단계 C — 입구와 경계 ✅ (2026-11-30. 사용자에게 보였다: "넘어가자")
- [x] **쓰기 전에 묻는다.** 쓸 수 있는 파일을 읽으면 화면의 결과가 아니라 **후보**(`useDetectionResults.candidate`)가 된다. `ResultFileDialogs`가
      "Use these 3D results?"를 묻고, `Use these results`(`confirm`)를 눌러야 화면에 올라간다. Cancel, Esc, 창 옆 누르기는 후보를 잊는다.
      쓰고 있던 결과는 그대로다.
- [x] **거절은 창으로.** "This file cannot be used": 이유(단계 A가 쓴 아홉 문장 가운데 하나)와 이 입구가 **받는 것**. 전에는 메뉴 안의 알림이었다.
- [x] **문장은 데이터로** — `lib/nuscenes/results/dialog-text.ts`: `describeResultFile`(창의 줄과 알림), `describeSplits`, `describeBoxLimit`,
      `describeScoreOutliers`, `describePartialRead`, `describeAccepted`, `SPLIT_TEXT`. 컴포넌트는 늘어놓기만 한다.
- [x] **일부만 맞는 파일** — 호박색 줄 "Unreadable" / "Left out"과 수를 말하는 한 문장. 창과 패널이 같은 문장을 쓴다.
- [x] **val / train** — 장면의 묶음을 데이터(`SceneInfo.split`)에서 읽는다: 패널의 장면 표 줄마다, 그리고 3D 결과를 보는 동안 장면 목록에 표시.
      창과 패널의 한 문장. 파일이 학습용 묶음의 장면을 다루면 **묶음별 합계**(`DetectionScoring.splits`).
- [x] 모델 메뉴의 **`Download sample results`**(실려 있는 연습용 파일, 표시가 붙음)와 실제 모델의 결과를 받는 곳을 적은 한 줄(링크가 아니라 글자).
- [x] **한 프레임에 박스 500개 초과** — 받고 경고한다(`summary.framesOverBoxLimit`. 스캐너가 파일 전체에서 센다). 500에서 자르지 않는다.
- [x] **0 ~ 1 밖의 점수** — 받고 경고한다(`summary.scoresOutOfRange`). MIN SCORE 슬라이더가 파일의 범위를 따른다(`scoreSliderRange`, 그리고
      store의 기준값이 파일의 범위를 받는다).
- [x] README: 이 도구가 본뜬 것, 새 기능 절, 낡은 문장.
- `Remove uploaded results`는 단계 A에서 이미 했다.

**정한 것(사용자, 이 세션).** 500개 초과 프레임: 받고 경고(공식 도구처럼 거절하지 않는다). 0 ~ 1 밖의 점수: 받고 경고하고 슬라이더가 파일을
따른다. README: 소개에 "한 조직의 내부 도구"라는 말을 더하고 기능 절을 쓴다. Megvii의 숫자는 확인의 증거로만 적는다. 단계 C의 화면(26장,
4.0MB)을 저장소에 넣는다. **단계 D(IndexedDB)는 하지 않는다: F10은 단계 C로 끝난다.**

**끝났다는 증거(설계 문서, 단계 C) — 배포용 빌드, `assets/F10/checks/c.js` 84 / 84:**
- **틀린 파일 종류마다 이유가 나온다**: 이유마다 하나씩 파일 아홉 개를 올려 문장을 견주었다(C-31 ~ C-39). 그때마다 쓰고 있던 파일은 그대로다.
- **좁은 폭 세 가지에서 넘침 없음**(1536×700, 1280×720, 1024×768), 그리고 390×844: 창이 화면 안에 들고, 잘린 글자가 없고, 알림이 다섯인
  파일에서도 버튼 둘이 보인다.
- 실제 214MB 파일: **1.36초** 뒤에 창이 묻는다(창에는 "read in 1.0 s"), 화면 사이의 가장 긴 간격 **17ms**. **1.07GB** 파일(그 파일을 다섯 번
  이어 붙인 것. 진짜 프레임은 가운데 복사본에): 4.4초, 17ms, 파일의 프레임 30,095 / 쓴 것 162.
- 열린 창 뒤는 그대로다(맨 위 줄은 여전히 `yolov8n`, 모델 박스 없음, 그리기 호출 같음). Esc는 창을 닫고 뒤의 선택을 두며, 창에서 친 키는 목록을
  움직이지 않고, Tab은 창 안에 머물고, `Use these results`의 더블 클릭은 버튼 뒤에 있던 것에 닿지 않는다.
- 일부만 맞는 파일: `Unreadable 1`, `Left out 9 · 7 unknown detection_name · 2 no usable size`.
- 500개 초과: `2 frames of the file hold more than 500 boxes (the most: 733)`. 그 프레임의 501개가 전부 목록에 있고 물체 하나로 그려진다(+1).
- 점수 −0.10 ~ 3.46: 슬라이더가 −0.1 ~ 3.46. 아래 끝에서 그 프레임의 33개가 전부 나오고(3개가 0 아래), 0.00에서는 딱 그 3개가 빠진다.
- 열 장면을 다 다루는 파일: 묶음별 합계가 **그 장면들의 참조 계산과 같다** — val 89% / 71% / 0.591 / 0.604, train 88% / 68% / 0.651 / 0.674
  (`reference_eval2.js --scenes=…`. 연습용 파일이라 숫자에 뜻은 없다. 확인한 것은 앱이 맞게 나누어 채점하는가이다).
- `Download sample results`가 실려 있는 파일을 바이트까지 그대로 준다.
- `yolov8n`으로 돌아가면 `Report yolov8n This scene Precision 77% Recall 68%`, 그리기 호출과 캔버스 그대로, `localStorage` / `sessionStorage`에
  새 키 없음.

**테스트.** 1,598개 통과(새 38개: 창의 문장 25, store의 기준값 범위 5, 읽는 함수의 박스 한도와 점수 범위 5, 스캐너의 세기 1, 슬라이더의 범위 +2).
타입 오류 0, 린트 오류 0(경고 19개 그대로). 실제 앱: `c.js` 84 / 84, `a.js` 82 / 82(7항목을 창과 새 메뉴 항목에 맞게 고침), `b.js` 54 / 54
(1항목: 장면 줄에 묶음이 붙는다).
**마지막 빌드에서 전체 회귀**(스크립트 33개를 하나씩, 19:21 ~ 20:15, 54분): **1,667 / 1,667**, 실패 없음 —
`assets/F10/2026-11-30_stepC/regression_summary.txt`. 앞 기능들의 29개 스크립트는 1,435 / 1,435로 지난 전체 회귀(F9 뒤)와 스크립트마다
숫자가 같다. F10: `step0` 12, `a` 82, `b` 54, `c` 84. 묶어 돌리는 스크립트를 저장소에 넣었다(`assets/F10/checks/regress_all.sh`).

**만들면서 정한 것(설계에 없던 것).**
- **500개를 넘는 프레임의 수는 스캐너가 파일 전체에서 센다**(스캐너는 모든 프레임을 보고, 읽는 함수는 앱의 프레임만 본다). 한도는 밖에서 건넨다:
  스캐너는 어느 형식의 한도도 모른다.
- **store의 `setConfidenceThreshold`가 선택 인자로 범위를 받는다.** 주지 않으면 전처럼 0 ~ 1로 자르고, 화면의 파일의 범위를 주면 그 안에서 자른다.
  저장 형식은 바뀌지 않았다(viewer store는 저장되지 않는다).
- **학습용 장면이 들어 있으면 합계 한 줄 대신 묶음별 합계**를 낸다. 한 줄로 합치면 모델이 학습했을 수 있는 장면과 아닌 장면이 섞인다.
- **장면 목록의 묶음 표시는 3D 결과를 보는 동안에만** 붙는다.
- **공개된 결과 파일의 주소는 링크가 아니라 글자**다(누르면 437MB를 받기 시작한다).
- 포인터로 창을 닫은 뒤 0.4초의 **클릭 막**, 그리고 **Tab을 창 안에 가두기** — 본보기로 삼은 `ImportDialog`에는 둘 다 없다.
- **메뉴를 창 안에 놓는다**(열 때 잰다): 390px에서 단계 A부터 왼쪽 밖으로 249px 나가 있었다.
- `page.tsx` 2,957 → 3,042줄.
- **엣지:** `docs/edgecases/Edge_F#10.md`의 Case 15 ~ 19와 "고치지 않고 적어 둔 것 (단계 C)".
-->

## Usage findings fixed — third round: the short panel, the car's marker, moments, the report's pointer (not a feature) ✅ Done (2026-11-30)
- **What this is:** not a feature and it has no F number. Of the usage session's 49 findings, 14 were
  untouched after the second round: the 10 that need layout or design and the 4 recommended against
  (the user: those four are not fixed — not asked again). This round took five of the ten: **#16 and
  #29** (the details panel is too short on the user's 1536×700 window) and **#5, #38, #42**. No
  design doc. The order of work, as in the two rounds before: reproduce on the real app and measure
  again → a table with a recommendation → mock-ups drawn onto the real app at 1536×700, 1280×720 and
  1024×768 (`assets/fix-usage-3/compare.html`) → the user chose ("전부 추천대로 진행하자") → built →
  the new checks and their captures shown → one full regression at the end.
- **Reproduction changed the list (measured before anything was changed):**
  - #16 is worse than written: with a box selected the scrolling part of the Review panel is 97 px
    for 542 px of content — and **once the box is rejected it is 0 px**: the reject reasons and the
    note were pinned and took the whole 232 px panel, so a rejected box's "Selected" facts could not
    be reached at all (32 px at 1280×720, 80 px at 1024×768).
  - #29 as written: 111 px for 1,347 px; none of the five blocks under the scene's two scores fits.
    The 3D results panel of F10: 89 px for 837 px.
  - **#38 is not what the finding says.** The filter bar is outside the report and stays live while
    it is open; the report follows it (score 0.25 → 0.50: 65.7 % / 56.0 % → 83.5 % / 42.7 %; then IoU
    0.5: 69.5 % / 36.2 %). "Close, change, reopen" was never necessary — the usage session wrote it
    without trying. What is left: the report did not say where its thresholds are set.
  - #42: "person within 20 m ≥ 5" by value — 177 rows; the 20 on top come from 3 scenes, 17 of them
    within 2 s of a row above; the longest run of neighbouring frames is 31 rows.
  - #5: nothing in the 3D scene marks the car.
- **What was built**
  - **#16 — the Review panel.** The "Selected" facts in short rows: the class on the title line, then
    Centre, Size, 2D box, then the long tokens (Frame, Id); no "Confidence" row and no "Confidence"
    block on measured data (it only said there are no scores). The reject reasons and the note are
    the first thing in the SCROLLING part (`ReviewReasons`), and the panel goes to its top when they
    appear. At 1536×700: class, centre, size and 2D box are visible without scrolling (content 542 →
    374 px); a rejected box 0 → 97 px (32 → 130 at 1280×720, 80 → 178 at 1024×768).
  - **#29 (and the 3D results panel) — "Hide photo".** A switch at the right end of the details
    panel's title row, the same in every mode. The photo cell is not displayed (still mounted), the
    thumbnails stay, the panel takes the height: 232 → 465 px. Scrolling part at 1536×700: Evaluate
    111 → 344 px (the tables by distance, by camera and by class each fit when scrolled to; before,
    none of the five blocks did), 3D results 89 → 322, Review 97 → 330. Not stored.
  - **#42 — one row per moment.** In "Largest value first" a frame within 4 frames (about 2 s) of a
    better frame of the same scene is folded into that frame's row, which says `+8 · #3–11`; a line
    above says `36 moments · ±4 frames (~2 s) each`. 177 rows → 36 (the 12 on top from 5 scenes);
    "model missed ≥ 15": 135 → 30. J / K walk the rows; a folded frame counts as being on its row.
    The counts of frames, the timeline and scene order are unchanged. `lib/search/moments.ts`.
  - **#5 — the car's marker.** A flat arrow on the ground at the origin, tip forward, and the legend
    "ego vehicle · a marker, not its size" in the 3D view's bottom-left corner. One line loop, one
    draw call, measured frames only. `lib/geometry/ego-marker.ts`, `components/viewer-3d/EgoMarker`.
  - **#38 — a pointer.** "↑ score and IoU: set in the bar above" in the report's title row ("↑ set
    above" below 1280 px; the sentence is the tooltip). No behaviour changed.
- **Decisions (the user, 2026-11-30: "전부 추천대로 진행하자"):** all five in scope / Review: compact
  rows, and the "Confidence" row and block removed on nuScenes / Evaluate and 3D results: "Hide
  photo" only — the wide sheet (every table at once, over the list and the 3D view) and the tabs
  were drawn and not built / #42 as the behaviour of "Largest value first", not a third option / the
  marker and its legend always drawn, the draw-call floor one higher accepted / #38 a one-line
  pointer.
- **Deviations from the mock-ups, and why:**
  - #38's pointer is in the report's TITLE row, not at the end of the conditions row: there it added
    a line at 1280 px (36 → 58 px) — the mock-up had been looked at at 1536 and 1024 px only.
  - The sample check has no switch and always shows the photo (not in the plan): its question is
    about the photo, and its title row ("box 1 of 100 · scene … · frame … · F") was cut by 43 px
    with a switch next to it — found by an old check (F7.5 `b`) in the full regression.
  - A click shield for 0.4 s after a mouse press on "Hide photo" (not in the plan): the press moves
    the switch, and the second click of a double click landed in the panel.
  - The moments line reads "±4 frames (~2 s) each", not "frames within 2 s are one row": the
    keyframes are 0.40 – 0.60 s apart, and the list is 240 px wide on a small window.
- **Numbers that moved:** the 3D view's draw calls at rest are **42 at 1440×900 and 43 at 1536×700**
  (were 41 and 42 since F6.5): the marker is one call. The path (+2) and the model boxes (+1, +2)
  are unchanged. The 2D evaluation, the locked numbers and F10's scores were not touched; no storage
  format and no export format changed; no new key in the browser's storage.
- **Done when — all met on the production build (:3100), final build:**
  - New checks **126 / 126**: `a` 52 (the panel), `b` 52 (#42, #5, #38), `c` 22 (edge conditions).
  - Full regression: 36 scripts, one at a time (22:11 – 23:19, 67 min): **1,787 passed, 5 failed**. One failure was a stale expectation (F9 `b`, B-35: the 156-box frame draws 159 calls, not 158 — the marker). Four were ONE real problem that an OLD check found (F7.5 `b`: the sample panel's title text cut by the new switch; the new checks skipped truncated text and missed it) — fixed by taking the switch out of the sample check. On the rebuilt app those two scripts and every other script that mentions the sample check were run again: **20 scripts, 943 / 943** (F10 `a` only on its second run, alone: its first failed one frame-gap timing item while this session was re-encoding captures alongside). The 16 scripts not run again do not go near the sample check. `assets/fix-usage-3/2026-11-30_result/`
  - Tests **1,628** (were 1,598; +30: moments 21, the marker 7, the pointer 2), `tsc --noEmit` 0
    errors, lint 0 errors (21 warnings, all in four files this round did not touch), production
    build passes.
- **Check scripts that had to change** (listed in `assets/fix-usage-3/README.md`): the draw-call
  floor in F7.5 `perf`, F9 `b` `d`, F10 `step0` `a` (twelve expectations); the regular expression
  that reads the box centre from the panel in fix-usage-2 `b`. The marker is a line LOOP, so the
  scripts that count box wires by `isLineSegments` needed nothing.
- **Found while building (Edge_usage-fixes-3.md):** the rejected box's 0 px (in the reproduction);
  a double click on "Hide photo" clicked into the panel; the report's pointer added a line at
  1280 px; the sample check asked about a folded photo, and its title was cut by the switch.
- **Not checked:** the user's own browser; a real GPU; a touch device; the Vercel deployment;
  tooltips as they look on hover; whether the user's window really leaves 508 px for the right
  column (a 1536×700 viewport was measured).
- **Known limits:** a box that is rejected AND edited, before a reason is chosen, cuts the note
  field by 4 px at 1536×700 (the status line wraps, as before); "Hide photo" is not stored; with the
  photo folded the Evaluate panel still scrolls (344 px for 1,347); J / K in value order skip the
  folded frames; the marker's place is the rear axle and its size is not the car's.
- **Not done, by decision or because it is another session:** the five other findings that need
  design — #11 (a reload resets everything) and the four of box editing (#24, #25, #26, #28); the 4
  recommended against (#6, #13, #14, #49); the 4 left alone in round two (#23, #36, #18, #48). The
  usage page (`docs/learning/usage/`) was not touched and is out of date where it shows the details
  panel, the 3D view or the value-ordered list — listed in the handoff under "순서 ㉡".
- **Captures:** `docs/plan-feature/assets/fix-usage-3/` (`compare.html`: now ↔ mock-up at three
  window sizes, then the results).
- **Edge refs:** `docs/edgecases/Edge_usage-fixes-3.md`.

<!-- KO (move to a localized file)
## 사용법 세션에서 찾은 것 고치기 — 세 번째: 좁은 패널, 차 표시, 순간, 보고서 안내 (기능이 아님) ✅ 완료 (2026-11-30)
- **무엇인가:** 기능이 아니고 F 번호가 없다. 두 번째 뒤에 손대지 않은 것이 14가지였다(설계가 필요한 10가지 + 고치지 않기를
  권한 4가지. 4가지는 고치지 않기로 사용자가 정했다). 이번에 10가지 가운데 다섯을 했다: **16, 29번**(사용자의 1536×700 창에서
  패널이 좁다)과 **5, 38, 42번**. 설계 문서 없이: 실제 앱에서 다시 재현해 다시 잼 → 표와 추천 → 실제 앱 위의 시안(세 가지 창
  크기) → 사용자가 고름("전부 추천대로 진행하자") → 만듦 → 새 확인과 캡처를 보임 → 맨 끝에 전체 회귀 한 번.
- **재현해 보니 달라진 것:** 16번은 적힌 것보다 나빴다(박스를 고르면 97px, **반려하면 0px**: 사유와 메모가 고정된 부분에서 패널을
  다 차지했다) / 29번은 그대로(111px에 1,347px. 다섯 칸 가운데 통째로 들어오는 것이 없다. F10의 3D 결과 패널은 89px에 837px) /
  **38번은 적힌 것과 다르다**(필터 줄은 보고서 밖에 있고 보고서를 연 채로 동작한다. 0.25 → 0.50에서 65.7% / 56.0% → 83.5% /
  42.7%. "닫고 바꾼 뒤 다시 열기"는 필요한 적이 없었다) / 42번은 그대로(177줄, 위 20줄이 장면 3개, 17줄이 더 위에 있는 줄의 2초
  안, 이웃 프레임이 가장 길게 31줄) / 5번은 그대로.
- **만든 것:** ① 16번: `SELECTED` 칸을 줄 수가 적게(클래스는 제목 줄, 가운데 · 크기 · 2D 박스, 긴 번호는 아래), 실측 데이터에서
  `Confidence` 줄과 칸을 뺌, 사유와 메모는 굴러가는 부분의 맨 앞(`ReviewReasons`)으로, 나타나면 패널을 맨 위로. 1536×700에서
  내용 542 → 374px, 반려한 박스 0 → 97px(1280×720에서 32 → 130, 1024×768에서 80 → 178) ② 29번과 3D 결과 패널: 패널 제목 줄의
  `Hide photo`(모든 모드 같은 자리). 사진은 숨길 뿐 그대로 있고 썸네일은 남는다. 패널 232 → 465px, 굴러가는 부분 Evaluate
  111 → 344px(거리 · 카메라 · 클래스 표가 각각 통째로 들어온다), 3D 결과 89 → 322, Review 97 → 330. 저장하지 않는다 ③ 42번:
  `Largest value first`에서 같은 장면의 더 좋은 프레임에서 4프레임(약 2초) 안의 프레임을 그 줄에 접는다(`+8 · #3–11`,
  `36 moments · ±4 frames (~2 s) each`). 177 → 36줄, 135 → 30줄. `J` / `K`는 줄을 넘긴다 ④ 5번: 원점 바닥의 화살표와 왼쪽 아래의
  `ego vehicle · a marker, not its size`. 닫힌 선 하나, 그리기 호출 한 번 ⑤ 38번: 보고서 제목 줄의 `↑ score and IoU: set in the
  bar above`(1280px 미만에서는 `↑ set above`).
- **정한 것(사용자: "전부 추천대로 진행하자"):** 다섯 가지 모두 / Review는 조밀하게, nuScenes에서 `Confidence`를 뺌 / Evaluate와 3D
  결과는 사진 접기만(넓은 창과 탭은 그리기만 함) / 42번은 `Largest value first`의 동작으로 / 차 표시와 이름은 늘 그리고 바닥
  호출 수 +1을 받아들임 / 38번은 한 줄 안내.
- **시안과 달라진 점과 이유:** 38번의 안내는 조건 줄 끝이 아니라 제목 줄에(1280px에서 줄이 하나 늘었다. 시안은 1536과 1024에서만
  봤다) / 표본 검수에는 버튼이 없고 사진이 늘 보인다(계획에 없던 것. 제목 줄의 글자가 버튼 옆에서 43px 잘렸다: 전체 회귀에서 옛 스크립트가 찾았다) / `Hide photo`를 마우스로 누른 뒤 0.4초 동안 클릭을 받는 막(계획에 없던
  것. 누르면 버튼이 움직여 더블 클릭의 두 번째 클릭이 패널 안에 떨어졌다) / 순간 안내의 글은 프레임 수로(프레임 간격이 0.40 ~
  0.60초다).
- **움직인 숫자:** 가만히 있을 때의 그리기 호출이 **1440×900에서 42, 1536×700에서 43**이 됐다(F6.5부터 41 / 42였다. 차 표시가
  한 번). 궤적(+2)과 모델 박스(+1, +2)는 그대로. 2D 평가, 잠긴 숫자, F10의 채점 숫자, 저장 형식, 내보내기 형식은 건드리지 않았다.
- **완료 기준(마지막 빌드, 3100번):** 새 확인 126 / 126(`a` 52, `b` 52, `c` 22) / 전체 회귀: 스크립트 36개를 하나씩(22:11 ~ 23:19, 67분) 1,787 통과 / 5 실패. 1건은 낡은 기대값(F9 `b`의 B-35: 박스 156개 프레임의 그리기 호출 158 → 159), 4건은 옛 스크립트가 찾은 진짜 문제 하나였다(F7.5 `b`: 표본 검수 패널의 제목 줄 글자가 새 버튼 옆에서 잘림. 새 스크립트는 말줄임 칸을 빼고 검사해서 놓쳤다). 표본 검수에서 버튼을 빼고 다시 빌드한 뒤, 그 둘과 표본 검수를 언급하는 스크립트 전부를 다시 돌렸다: 스크립트 20개 943 / 943(F10 `a`는 혼자 돌린 두 번째 실행의 값이다. 첫 실행은 내가 그림을 다시 저장하는 일을 같이 돌려서 시간을 재는 한 항목이 흔들렸다). 다시 돌리지 않은 16개는 표본 검수를 지나지 않는다. `assets/fix-usage-3/2026-11-30_result/` / 테스트 1,628개
  (1,598 + 30), 타입 오류 0, 린트 오류 0(경고 21개는 전부 건드리지 않은 파일 넷의 것).
- **함께 고친 확인 스크립트:** 그리기 호출의 바닥 — F7.5 `perf`, F9 `b` `d`, F10 `step0` `a`(기대값 열두 곳) / 패널에서 박스
  가운데를 읽는 정규식 — fix-usage-2 `b`. 차 표시는 닫힌 선이라 박스의 선을 세는 스크립트는 고칠 것이 없었다.
- **만들다 찾은 것(Edge_usage-fixes-3.md):** 반려한 박스의 0px(재현에서) / `Hide photo` 더블 클릭이 패널 안을 누름 / 보고서
  안내가 1280px에서 줄을 늘림 / 사진을 접은 채의 표본 검수, 그리고 버튼 옆에서 잘린 그 제목 줄.
- **확인하지 않은 것:** 사용자의 실제 브라우저, 실제 GPU, 터치 기기, Vercel 배포, 툴팁이 뜨는 모습, 사용자의 창에서 오른쪽 칸이
  정말 508px인지.
- **알려진 한계:** 고치고 반려했는데 사유를 아직 고르지 않은 박스에서 메모 칸의 아래 4px가 걸린다 / 사진 접기는 저장하지 않는다 /
  사진을 접어도 Evaluate 패널은 굴려야 한다 / 값 순서의 `J` / `K`는 접힌 프레임을 건너뛴다 / 차 표시의 자리는 뒷바퀴 축이고
  크기는 차의 크기가 아니다.
- **하지 않은 것:** 설계가 필요한 나머지 다섯(11번, 박스 수정의 24, 25, 26, 28번) / 고치지 않기를 권한 4가지 / 두 번째에서 그대로
  둔 4가지. 사용법 페이지는 건드리지 않았고 패널, 3D 화면, 값 순서 목록이 나오는 곳이 낡았다(인수인계 "순서 ㉡").
-->

## F11 — Side and front views of the box editor ✅ Done (2026-12-02; steps A–D, full regression run — one intermittent check is open, see "The full regression")

**Goal.** The top-view editor (F8) cannot show height, so a box's height and how high it sits were
typed as numbers. F11 puts the box seen from its side and from its front next to the top view and
lets the top edge, the bottom edge and the box itself be dragged there.

**Design:** `docs/plan-feature/F11_side_front_editor.md` (approved 2026-12-02: "전부 추천대로
진행하자" — layout "column on the right, strip below when narrow", the BOX's axes, vertical drags
only). **Structure:** `architecture.md` → "Side and front views (F11)". **Edge cases:**
`docs/edgecases/Edge_F#11.md`. **Screens and checks:** `docs/plan-feature/assets/F11/`
(`compare.html`: 26 mock-ups, 6 "now" screens, 27 built screens).

### Scope (as built)

- Two views of the ONE box being edited, drawn along the box's own axes: side (across = length,
  the front to the right) and front (across = width, facing the front). Box, the label as a dashed
  outline once edited, the LiDAR points of a slab as thick as the box (inside = yellow).
- Drags: top edge (height; the bottom stays), bottom edge (the top stays — "Height" and "Up/down"
  both change), the box (up / down, size kept). Limits of the number fields: 0.1–50 m, ±20 m.
- Wheel = zoom, background = pan, per view. Fitted when another box becomes the target and when
  the arrangement flips.
- Arrangement by the editor's width: ≥ 600 px a column on the right (28 % of the width, 240–320
  px), below that a strip under the top view (36 % of the height, 170–220 px).
- No new button, key, store, stored value or export field. Nothing added to the 3D scene.

### Done when — and what was measured (production build)

| Criterion | Result |
|---|---|
| Three views inside the editor, none on another, no page scroll — 5 window sizes × 2 views | `a.js` ✅ (1536×700, 1400×700, 1280×720, 1152×720, 1024×768) |
| No text cut, overlapping or outside (no element left out of the test) | `a.js` ✅ |
| Rectangles have the file's proportions (length : height, width : height) | `a.js` ✅ within 2 % |
| Yellow points = panel "In view" = counted from the file | ✅ truck 77, car 4, a box with none 0, an edited box |
| A drag changes exactly the vertical numbers; x, y, length, width, yaw untouched | `b.js` ✅ (stored record compared with the file) |
| Photo and 3D box follow while held; stored once on release; one drag = one undo step | `b.js` ✅ |
| Limits hold (0.10 m; 20.00 m) | `b.js` ✅ |
| Export is `review@3` with the same four fields of an edit | `b.js` ✅ |
| Draw calls: 43 at 1536×700, 42 at 1440×900 with the editor closed; equal with and without the views | `a.js` ✅ |
| The 3D canvas is the same element through open / V / close / window resize | `a.js`, `edge.js` ✅ |
| Evaluate header word for word as before an edit (Precision 77 % Recall 68 %) | `b.js` ✅ |
| Unit tests, types, lint | **1,672 passed** (44 new: `elevation` 29, `arrange` 15), 0 type errors, 0 lint errors (19 warnings as before) |
| **Full regression** | Run later the same day: 1,938 / 1,939, the one failure a real fault of F11, fixed; see "The full regression" below |

New checks: **146 / 146** on the last build (`a.js` 99, `b.js` 27, `edge.js` 20).

### Tests

- `lib/editing/elevation.test.ts` (29): the rectangles; the label's silhouette (moved, turned a
  quarter); `dragElevation` (each handle, back to the start, the limits, agreement with
  `setBoxField`); `fitElevation`; `slabPoints` with a tilted car (axes, the slab, the margin,
  the reach) and on the shipped reference scene (every box: inside count = `countInside`).
- `lib/editing/arrange.test.ts` (15): the ten measured cells, the clamps, the size line.

### Decisions made while building (differences from the plan, and why)

1. **Steps A, B and C were built in one go and shown together.** Step A has no screen; the drag
   code is part of the view component, so B and C came out of one build. Builds this session: 3
   (measuring, B + C, the fixes of D).
2. **The label is drawn as its silhouette**, not as "the label's rectangle": once the box has been
   moved or turned in the top view the label is seen at an angle. Exact in height (what these
   views edit); wider across after a turn (`elevationSilhouetteOf`).
3. **A whole edge is grabbed, not only its square.** The square marks the edge; the band along the
   edge takes the press (14 px, at most a third of the box).
4. **The views are re-created when the arrangement flips** (a React key), instead of "adding the
   arrangement to the fit key" as planned: the top view's own size arrives one render later than
   the key, so a fit computed at the key change used the old size.
5. **`V` is ignored while a handle is held, and a view that unmounts mid-drag cancels the drag**
   (Edge_F#11 Case 1 — a consequence of 4, found by reading before it was shown).
6. **"Zoom in for the edges"** on a box under 18 px high on screen (not in the design).
7. **No line was added to the top view's legend** (decision 7 left it open): the tooltips of the
   handles and the pointer shapes say it; the legend is already two lines.
8. **The full regression and the F8 scripts were not run** — the user: "회귀는 우선 기다리고
   문서까지만 진행하라". The feature is therefore not marked done.
9. **The frame time of a drag was not measured** with and without the views (a risk named in the
   design). Open.
10. The edge run used port 3101: another `next start` (not started by this session) held 3100.

### The full regression (2026-12-02, after the entry above was written; the user: "회귀시작하라")

- **39 scripts, one at a time, 13:19–14:25 (66 min): 1,938 passed, 1 failed**
  (`assets/F11/2026-12-02_result/regression_summary.txt`). No older script needed a new
  expectation — the F8 item that reads the operating hints (`d.js`) reads them at 1536×700 in focus
  view, where they are still shown.
- **The one failure was a real fault made by F11** (F8 `b.js`: "1440×900 split: the legend and the
  scale bar do not overlap"). The scale bar's length follows the zoom (68–121 px on screen); the top
  view is now fitted to a lower cell, and at 496–504 px wide the bar ran 2–10 px into the legend
  that carries the two operating lines. Measured over 5 windows × 4 boxes × 2 views: three cases,
  all at 1440×900 and 1920×1080 with the 3D view next to the editor. **Fix:** those two lines are
  shown from 540 px (`LEGEND_OPERATING_MIN_WIDTH`), where the legend (386 px) and the longest bar
  fit side by side; the same 40 cases then showed no overlap. Cost: no operating lines at 1440×900,
  1400×700 and 1920×1080 with the 3D view next to the editor, nor at 1152×720 in focus view (the
  tooltips remain).
- **Re-run on the build with that fix** (the 13 scripts that open the editor, one at a time,
  14:32–15:00): 768 passed, 1 failed (`rerun_after_legend_fix.txt`). F8 545 / 545, F9 `c` 26,
  fix-usage-3 `b` 52, F11 `a` 99, `b` 27. The 26 scripts not re-run never open the editor.
- **Open: one check is intermittent and unexplained.** `edge.js` E-50 (window 2560×1300 → 1536×700
  with the editor open) failed in that re-run and in the next run alone, then passed five times
  (and its scenario six times in a probe that prints every condition: all as expected). It had
  passed twice before the fix. The failing runs were slow (136 s against 89 s), so the machine was
  busy; WHICH condition failed is not known — the check did not print them then (it does now).
  Not concluded to be the script: a view that is created while the window is still changing size
  would keep a fit made for the wrong size, and nothing re-fits it afterwards. Not reproduced.
- Still not measured: the frame time of a drag with and without the views.
- Builds this session: 4. Unit tests 1,672, 0 type errors, 0 lint errors on the last source.

### Known limits (state them wherever this is described)

- On most boxes the views show almost no points (67 % of 18,538 boxes have fewer than 5 inside):
  they are a handle for the height; the photos remain the evidence. Do not write "fits the height
  to the points".
- Vertical only. Length, width and place are still changed in the top view.
- Usage findings #24, #25, #26, #28 are untouched (next). For #25 / #26 the rule set here:
  "front", "Length" and "Width" are always the BOX's; only the top view is laid along the car.

<!-- KO (move to a localized file)
## F11 — 편집 화면의 옆 / 앞 화면 ✅ 완료 (2026-12-02. 단계 A ~ D, 전체 회귀를 돌렸다. 흔들리는 확인 하나가 남아 있다: "전체 회귀")

**목표.** 위에서 본 편집 화면(F8)은 높이를 보여 줄 수 없어서 박스의 높이와 위아래 자리를 숫자로 쳤다. F11은 박스를 옆과 앞에서
본 화면을 그 옆에 놓고 윗변, 아랫변, 박스 몸통을 끌게 한다.

**설계:** `docs/plan-feature/F11_side_front_editor.md`(2026-12-02 승인: "전부 추천대로 진행하자" — 오른쪽 세로 / 좁으면 아래
가로, 박스의 축, 세로만 끌기). **구조:** `architecture.md`의 "Side and front views (F11)". **엣지:** `docs/edgecases/Edge_F#11.md`.
**화면과 확인:** `docs/plan-feature/assets/F11/`(`compare.html`: 시안 26, 지금 화면 6, 만든 화면 27).

### 범위 (만든 대로)
- 고치는 박스 하나를 박스 자신의 축으로 그린 화면 둘: 옆(가로 = 길이, 앞이 오른쪽)과 앞(가로 = 폭, 앞을 마주 봄). 박스, 고친 뒤의
  라벨 점선, 박스 두께만큼의 조각에 든 점(안은 노랑).
- 끌기: 윗변(높이, 바닥은 그 자리) / 아랫변(윗면은 그 자리. Height와 Up/down이 함께 바뀜) / 박스(위아래, 크기 그대로). 한계는
  숫자 칸과 같다: 0.1 ~ 50m, ±20m.
- 화면마다 휠 확대와 바탕 끌기. 다른 박스가 대상이 될 때와 배치가 뒤집힐 때 다시 맞춘다.
- 배치는 편집 화면의 폭으로: 600px 이상이면 오른쪽 세로(폭의 28%, 240 ~ 320px), 그보다 좁으면 아래 가로(높이의 36%, 170 ~ 220px).
- 새 버튼, 키, store, 저장값, 내보내기 필드 없음. 3D 장면에 더한 것 없음.

### 끝났다는 기준과 잰 것 (배포용 빌드)
세 화면이 칸 안에 들고 겹치지 않고 스크롤이 없다(창 크기 다섯 × 보기 둘) / 글자가 잘리거나 겹치거나 밖으로 나가지 않는다 /
직사각형의 비율이 파일과 같다(2% 안) / 노란 점 = 패널의 In view = 파일에서 센 값(트럭 77, 차 4, 점 없는 박스 0, 고친 박스) /
끌기는 세로의 숫자만 바꾼다(저장된 기록을 파일과 견줌) / 누르는 동안 사진과 3D 박스가 따라오고 놓을 때 한 번 저장, 끌기 하나 =
실행 취소 한 단계 / 한계(0.10m, 20.00m) / 내보내기는 `review@3` 그대로 / 그리기 호출 43(1536×700) · 42(1440×900) 그대로,
새 화면이 있을 때와 없을 때 같음 / 3D 캔버스가 같은 요소 / Evaluate 맨 위 줄이 글자까지 같음 / 단위 테스트 **1,672개**(새 44개:
`elevation` 29, `arrange` 15), 타입 오류 0, 린트 오류 0. **전체 회귀: 돌리지 않았다**(사용자가 미룸). F8 스크립트 여덟 개도 새
배치에서 돌리지 않았다. 새 확인은 마지막 빌드에서 **146 / 146**(`a.js` 99, `b.js` 27, `edge.js` 20).

### 만들면서 정한 것 (계획과 달라진 점과 이유)
1. **단계 A, B, C를 한 번에 만들고 함께 보였다.** A는 화면이 없고, 끌기 코드는 화면 컴포넌트의 일부라 B와 C가 한 빌드에서 나왔다.
   이 세션의 빌드는 3번(측정, B + C, D의 고침).
2. **라벨은 "라벨의 직사각형"이 아니라 윤곽으로 그린다.** 위에서 본 화면에서 박스를 옮기거나 돌리면 라벨은 비스듬히 보인다.
   높이는 정확하고(이 화면이 고치는 것), 돌린 뒤에는 가로가 넓다.
3. **네모만이 아니라 변 전체가 잡힌다.** 네모는 표시이고, 변을 따라 놓인 띠(14px, 박스의 3분의 1 이하)가 누름을 받는다.
4. **배치가 뒤집히면 화면을 새로 만든다**(React의 key). 계획은 "맞춤의 열쇠에 배치를 더한다"였는데, 위에서 본 화면의 크기가
   열쇠보다 한 번 늦게 와서 열쇠가 바뀔 때의 맞춤이 옛 크기로 계산됐다.
5. **손잡이를 잡은 동안 `V`는 무시하고, 끄는 도중에 사라지는 화면은 끌기를 취소한다**(Edge_F#11 Case 1. 4의 결과이고, 보이기 전에
   읽어서 찾았다).
6. **"Zoom in for the edges"**: 화면에서 18px보다 낮은 박스에(설계에 없던 것).
7. **위에서 본 화면의 안내 줄에는 글자를 더하지 않았다**(결정 7이 열어 둔 것): 손잡이의 툴팁과 커서 모양이 말하고, 안내는 이미 두 줄이다.
8. **전체 회귀와 F8 스크립트를 돌리지 않았다** — 사용자: "회귀는 우선 기다리고 문서까지만 진행하라". 그래서 "완료"로 표시하지 않았다.
9. **끄는 동안의 프레임 시간을 새 화면이 있을 때와 없을 때로 재지 않았다**(설계가 적은 위험). 남아 있다.
10. 엣지 확인은 3101번에서 돌렸다: 이 세션이 띄우지 않은 다른 `next start`가 3100번을 쓰고 있었다.

### 전체 회귀 (2026-12-02, 위 항목을 쓴 뒤. 사용자: "회귀시작하라")
- **스크립트 39개를 하나씩, 13:19 ~ 14:25(66분): 1,938 통과, 1 실패**(`assets/F11/2026-12-02_result/regression_summary.txt`).
  기대값을 새로 써야 하는 옛 스크립트는 없었다(조작 안내를 읽는 F8 `d.js`의 항목은 안내가 여전히 나오는 1536×700 모아 보기에서 읽는다).
- **그 하나는 F11이 만든 진짜 문제였다**(F8 `b.js`: 1440×900 나란히 보기에서 안내 상자와 축척 막대가 겹침). 막대의 길이는 확대를
  따른다(화면에서 68 ~ 121px). 위에서 본 화면이 더 낮은 칸에 맞춰지면서, 폭 496 ~ 504px에서 막대가 조작 안내 두 줄이 든 상자
  안으로 2 ~ 10px 들어갔다. 창 다섯 × 박스 넷 × 보기 둘을 재서 세 경우(모두 1440×900과 1920×1080의 나란히 보기). **고침:** 그 두 줄은
  540px부터 보인다(`LEGEND_OPERATING_MIN_WIDTH`). 같은 40가지에서 겹침 0. 대가: 1440×900 · 1400×700 · 1920×1080의 나란히 보기와
  1152×720의 모아 보기에서 조작 안내 두 줄이 나오지 않는다(툴팁은 남는다).
- **고친 빌드에서 다시 돌림**(편집 화면을 여는 13개, 14:32 ~ 15:00): 768 통과, 1 실패(`rerun_after_legend_fix.txt`). F8 545 / 545,
  F9 `c` 26, fix-usage-3 `b` 52, F11 `a` 99, `b` 27. 다시 돌리지 않은 26개는 편집 화면을 열지 않는다.
- **남은 것: 흔들리는 확인 하나, 원인을 모른다.** `edge.js`의 E-50(편집 화면을 연 채 창을 2560×1300 → 1536×700으로)이 그 실행과
  바로 다음의 단독 실행에서 실패했고, 그 뒤 다섯 번은 통과했다(조건을 하나씩 찍는 조사 스크립트로 같은 장면을 여섯 번: 모두 정상).
  고치기 전에는 두 번 통과했었다. 실패한 실행은 느렸다(89초 → 136초: 컴퓨터가 바빴다). **어느 조건이 깨졌는지는 모른다**(그때는
  스크립트가 조건별 값을 찍지 않았다. 지금은 찍는다). 스크립트 탓이라고 결론짓지 않았다: 창 크기가 아직 바뀌는 중에 만들어진
  화면은 틀린 크기로 맞춘 채 남고, 그 뒤에 다시 맞추는 길이 없다. 재현하지 못했다.
- 여전히 재지 않은 것: 끄는 동안의 프레임 시간. 이 세션의 빌드는 4번. 마지막 소스에서 단위 테스트 1,672개, 타입 · 린트 오류 0.

### 알려진 한계 (이 기능을 설명하는 곳마다 밝힐 것)
- 대부분의 박스에서 이 화면에는 점이 거의 없다(18,538개 가운데 67%가 안의 점 5개 미만): 높이를 끄는 손잡이이고 근거는 사진이다.
  "점에 맞춰 높이를 고친다"고 쓰지 않는다.
- 세로만. 길이, 폭, 자리는 여전히 위에서 본 화면에서 고친다.
- 사용법 세션의 24, 25, 26, 28번은 건드리지 않았다(다음). 25 / 26번에 대해 여기서 정한 원칙: "front", "Length", "Width"는 언제나
  박스의 것이고, 위에서 본 화면만 우리 차를 따른다.
-->

## Usage findings fixed — fourth round: box editing (#24, #28, #25, #26) (not a feature) ✅ Done (2026-12-02 – 03)
- **What it is:** not a feature, no F number. The four box-editing findings of the usage session
  (HANDOFF ch.10 "사. 박스 수정"), in the order 24 → 28 → 25 → 26. No design doc: reproduce in the
  real app → table and recommendation → mock-up on the real app at five window sizes
  (`assets/fix-usage-4/compare.html`) → the user chose ("전부 추천대로 진행하자") → build → new check,
  captures, "넘어가자" for each → one full regression at the end. Branch `fix/box-edit-four`.
- **Reproduced (`2026-12-02_repro_*.txt`):**
  - #24: as written. After an edit, "Rejected 1 / 1" and the top bar's "1 rejected" stay; the panel
    says "The verdict stays Rejected"; A pressed in the editor does nothing to the stored verdict.
  - #28: as written. "Reveal answers", then the editor → back: "Reveal answers" again, and the
    editor itself shows no distance at all.
  - #25: as written. On the oblique bus (32.6°) one ↑ moved the box 4.21 cm forward and 2.69 cm
    sideways (in the box's axes); no tooltip names the arrow keys.
  - #26: as written. The bicycle rack 44ee4e: Width 4.74, Length 1.34; the tooltips said only
    "Length of the box, metres."
- **What was built**
  - **#24 — "left".** A rejected box with an edit is done: `3 rejected · 2 left` in the top bar
    and `Rejected 2 / 3 · 2 left` in the edit bar, green at `· 0 left` (the button and ‹ › turn
    off); "(2 not edited yet)" in the tooltip; the edit panel says "The verdict stays Rejected ·
    edited, so not counted as left". N / P, ‹ › and the top bar's button walk only the boxes left.
    **The verdict stays `rejected`** and nothing new is stored: "left" is worked out from "has an
    edit". "Revert to label" makes the box left again. `lib/review/rejected.ts`.
  - **#28 — the answer key across the editor.** The reveal is held by the page for the frame, so it
    survives the editor; another frame hides it, as before. While revealed, the editor shows
    "To the real label · centre 1.29 → 1.44 m · size 0.00 m · heading 0.0°" under the view's name
    (short form "Real label · …" when the top view is under 420 px), live while dragging, the
    measure tinted green / rose / plain against the practice set. `boxCloseness`, `closenessParts`,
    `distanceTone` in `lib/review/closeness.ts`.
  - **#25 — arrow keys follow the view under the pointer.** Over the side view: ← → the box's back /
    front, ↑ ↓ up / down; over the front view: ← → the box's right / left (the view faces the box).
    Over the top view or elsewhere: as before. The view in charge has a sky border and
    "← → back / front · ↑ ↓ up / down" ("← → · ↑ ↓" below 200 px), and its box's tooltip names
    the keys. Same 5 cm / 50 cm steps, same undo grouping, same 0.4 s guard, heading never changes.
    `nudgeInElevation` (`lib/editing/elevation.ts`), `elevationKeysLine` (`arrange.ts`).
  - **#26 — lit size edges.** Pointing at or focusing Length / Width lights, in amber, the edges
    whose length it is — Width: the front (sky) and back edges; Length: the two side edges — plus
    the matching side / front view's top and bottom edges and size line, and a name such as
    `Width 4.74 m` placed where it covers nothing. The pointer wins over the focus; the edges follow
    a typed preview. Tooltips: "Width … from its left side to its right — as long as the sky (front)
    edge"; "Length … from its back to its front". `lib/editing/size-edges.ts`.
- **Decisions (the user, 2026-12-02: "전부 추천대로 진행하자"):** #24 derived "left", not a "Mark done"
  the user presses (that would change the stored format and `review@3`) / #28 kept per frame visit,
  plus the line in the editor / #25 the view under the pointer, the top view unchanged / #26 lit
  edges and a name, plus the tooltips.
- **Deviations from the mock-ups, and why:**
  - #25's line reads "↑ ↓ up / down" and the front view "right / left" — the mock-up had "down / up"
    and "left / right"; the front view looks at the box, so its → is the box's left
    (Edge_usage-fixes-4 Case 2). Reported when #25 was shown.
  - #26's name is not at one fixed place: four candidate places, measured keep-outs (the first build
    put it on the legend at 1536 split — Case 1).
  - #24's `· N left` in the edit bar sits 4 px after the count (`-ml-0.5`), measured against the
    bar's gap.
- **Numbers that did not move:** the edit store and the review store are v1; the export is
  `review@3`; edited boxes stay out of evaluation, search and the sample check; the 2D evaluation,
  the locked numbers and F10's scores were not touched; no 3D object was added. MIN_LOOK_MS (0.4 s)
  and the fast-repeat guard are unchanged.
- **Done when — all met on the production build (:3100), final build:**
  - New checks **214 / 214**: `a` 59 (#24), `b` 35 (#28), `c` 54 (#25), `d` 66 (#26; 64 / 66 on its
    first run — the name on the legend, fixed). `assets/fix-usage-4/2026-12-02_result/`.
  - Full regression: 43 scripts, one at a time: 2,111 passed / 12 failed on the first run (1 did not finish). 11 failures were old scripts made stale by #24 / #28 (fix-usage `c.js` C-21, C-44; F8 `d.js` ×2, `e.js` ×1, `f.js` ×4 plus a timeout, `f2.js` ×2) — their expectations were updated and each was rerun alone: 50/50, 85/85, 68/68, 53/53, 14/14. The 12th, F10 `c.js` C-62 (a 1.07 GB file read with no drawing gap of 100 ms or more), failed twice (133 ms, 150 ms): every file read on this machine was about 13× slower that night (225 MB: 1.0 s → 13–14 s; 1.07 GB: 4.3 s → 60–66 s) with 2 GB of 16 GB RAM free, and the reading code was not touched. Counted as the machine — not verified against a build of `main`. Summary: `docs/plan-feature/assets/fix-usage-4/2026-12-02_result/regression_summary.txt`
  - Tests 1,715 passed (43 new: the new file `lib/editing/size-edges` 11, the rest added to `lib/review/rejected`, `closeness`, `progress` and `lib/editing/elevation`, `arrange`), `tsc --noEmit` 0 errors, lint 0 errors.
- **Found while building (Edge_usage-fixes-4.md):** the name on the legend (Case 1); the mock-up's
  front-view directions (Case 2); a "nothing happened" check that could pass without trying
  (Case 3); hover / focus that disappears (Case 4).
- **Not checked:** the user's own browser; a real GPU; a touch device; the Vercel deployment;
  tooltips as they look on hover; a side view removed by `V` while the pointer is over it (only
  the code path — C-23 ended over the top view).
- **Known limits:** while Width is lit the sky front edge is under the amber one; the name can sit
  next to another edge when its own places are blocked (bus, 1536 split); the arrow keys follow
  the POINTER, so a keyboard-only user has the top view's keys only; an edited box is still
  `rejected` in the export.
- **Not done:** #11 (a reload resets everything) is the last usage finding that needs design; the 4
  recommended against (#6, #13, #14, #49); the 4 left alone (#23, #36, #18, #48). The usage page
  (`docs/learning/usage/`) was not touched and is out of date where it shows the edit screen
  (bundle 4) and the rejected count (bundle 3).
- **Captures:** `docs/plan-feature/assets/fix-usage-4/` (`compare.html`: now ↔ mock-up at five window
  sizes; `2026-12-02_result/`: the checks' captures).
- **Edge refs:** `docs/edgecases/Edge_usage-fixes-4.md`.

<!-- KO (move to a localized file)
## 사용법 세션에서 찾은 것 고치기 — 네 번째: 박스 수정 (24, 28, 25, 26) (기능이 아님) ✅ 완료 (2026-12-02 ~ 03)
- **무엇인가:** 기능이 아니고 F 번호가 없다. 10장 "사. 박스 수정"의 네 가지를 24 → 28 → 25 → 26 순서로. 설계 문서 없이: 실제 앱에서
  재현 → 표와 추천 → 실제 앱 위의 시안(창 다섯 가지, `assets/fix-usage-4/compare.html`) → 사용자가 고름("전부 추천대로 진행하자") →
  만듦 → 번호마다 새 확인과 캡처를 보이고 "넘어가자" → 맨 끝에 전체 회귀 한 번. 브랜치 `fix/box-edit-four`.
- **재현:** 네 가지 모두 적힌 대로였다. 24번: 고친 뒤에도 `Rejected 1 / 1`, `1 rejected` 그대로 / 28번: 편집 화면을 다녀오면 다시
  `Reveal answers`, 편집 화면에는 거리가 아예 없다 / 25번: 비스듬한 버스(32.6°)에서 ↑ 한 번이 박스 기준 앞 4.21cm, 옆 2.69cm /
  26번: 거치대 44ee4e는 Width 4.74, Length 1.34, 툴팁은 "Length of the box, metres."뿐.
- **만든 것:** ① 24번: 반려했고 고친 박스는 끝난 것. `3 rejected · 2 left`, `Rejected 2 / 3 · 2 left`, 0이면 초록(버튼과 ‹ › 꺼짐),
  툴팁 "(2 not edited yet)", 패널 "The verdict stays Rejected · edited, so not counted as left". N / P, ‹ ›, 맨 위 줄 버튼은 남은
  박스만. **판정은 `rejected` 그대로, 새로 저장하는 것 없음**("수정이 있다"에서 계산). `Revert to label`이면 다시 남음 ② 28번: 펼친
  답을 page가 프레임 단위로 들고 있어 편집 화면을 지나도 남는다. 펼친 동안 편집 화면에 "To the real label · centre 1.29 → 1.44 m ·
  …"(420px 미만 짧은 꼴), 끄는 중에도 바로, 가까워지면 초록 ③ 25번: 화살표 키는 포인터 아래 화면을 따른다. 옆: ← → 박스의 뒤 /
  앞, ↑ ↓ 위 / 아래. 앞: ← → 박스의 오른쪽 / 왼쪽. 그 밖은 전과 같다. 하늘색 테두리와 안내 한 줄, 박스 툴팁. 5cm / 50cm, 실행 취소
  묶음, 0.4초 지킴은 같다 ④ 26번: Length / Width 칸을 가리키거나 칸에 들어가면 그 길이의 변이 호박색으로(Width = 앞(하늘색)·뒤 변,
  Length = 두 옆 변), 옆 / 앞 화면의 위아래 변과 크기 줄도, `Width 4.74 m` 이름표는 아무것도 덮지 않는 자리에. 포인터가 커서를 이긴다.
  툴팁에 "left side to its right — as long as the sky (front) edge" / "back to its front".
- **정한 것(사용자: "전부 추천대로 진행하자"):** 24번은 계산한 left(직접 누르는 `Mark done`은 저장 형식과 `review@3`가 바뀐다) /
  28번은 프레임 단위 + 편집 화면의 줄 / 25번은 포인터 아래 화면, 위에서 본 화면은 그대로 / 26번은 켜지는 변과 이름표, 툴팁.
- **시안과 달라진 점:** 25번 안내는 "↑ ↓ up / down", 앞 화면 "right / left"(시안은 거꾸로였다. 앞 화면은 박스를 마주 본다) / 26번
  이름표는 한 자리가 아니라 후보 넷과 잰 피할 자리(첫 빌드에서 1536 나란히 보기의 범례 위에 놓였다) / 24번 편집 줄의 `· N left`는
  개수 뒤 4px.
- **움직이지 않은 것:** 두 store v1, 내보내기 `review@3`, 고친 박스는 평가·검색·표본 검수 밖, 2D 평가·잠긴 숫자·F10 채점 그대로,
  3D 물체 없음, MIN_LOOK_MS(0.4초)와 빠른 반복 지킴 그대로.
- **완료 기준(마지막 빌드, 3100번):** 새 확인 214 / 214(`a` 59, `b` 35, `c` 54, `d` 66. `d`는 첫 실행 64 / 66 → 고침) / 전체 회귀:
  스크립트 43개를 하나씩 돌려 첫 실행 2,111 통과 / 12 실패(1개는 끝나지 못함). 11개는 24 · 28번 때문에 낡은 옛 스크립트였다(fix-usage `c.js` 2, F8 `d.js` 2 · `e.js` 1 · `f.js` 4와 시간 초과 · `f2.js` 2). 기대값을 고쳐 하나씩 다시 돌려 모두 통과(50, 85, 68, 53, 14). 남은 1개는 F10 `c.js` C-62(1.07GB 파일을 읽는 동안 화면이 100ms 넘게 멈추지 않는다): 두 번 다 실패(133ms, 150ms). 그날 밤 이 컴퓨터의 파일 읽기가 모두 약 13배 느렸다(225MB 1.0초 → 13~14초, 1.07GB 4.3초 → 60~66초, 남은 메모리 2GB / 16GB). 읽는 코드는 건드리지 않았다. 컴퓨터 탓으로 보았고, `main`의 빌드와 견주어 확인하지는 않았다. 요약: `assets/fix-usage-4/2026-12-02_result/regression_summary.txt` / 테스트 1,715개 통과(새 43개), 타입 오류 0, 린트 오류 0.
- **만들다 찾은 것(Edge_usage-fixes-4.md):** 범례 위의 이름표 / 시안의 앞 화면 방향 / 시도 없이 통과할 수 있던 확인 / 사라지는 요소의
  포인터·커서.
- **확인하지 않은 것:** 사용자의 브라우저, 실제 GPU, 터치, Vercel, 툴팁이 뜨는 모습, 포인터가 올라간 옆 화면이 `V`로 지워지는 경우(코드로만).
- **알려진 한계:** Width가 켜진 동안 하늘색 앞 변이 덮인다 / 이름표가 다른 변 옆에 붙을 수 있다 / 키는 포인터를 따르므로 키보드만으로는
  위에서 본 화면의 키뿐 / 내보내기에서 고친 박스는 여전히 `rejected`.
- **하지 않은 것:** 설계가 필요한 마지막 하나 11번, 권하지 않은 넷, 그대로 둔 넷. 사용법 페이지는 건드리지 않았고 편집 화면(묶음 4)과
  반려 개수(묶음 3)가 낡았다.
-->

## F12 — The language button: sentences in English or Korean ✅ Done (2026-12-03 – 04; steps A–D, full regression)

**Goal.** Sentences on screen (tooltips, hints, explanations, warnings, dialogs) can be read in Korean. Names stay
English: buttons, headings, terms, class names, short counts.

**Design:** `docs/plan-feature/F12_korean_sentences.md` (approved 2026-12-03: "처음부터 한글로 열린다면 C가 좋다 … C로
가자", "라이브러리 없이 코드에 영어와 한글을 나란히 적자", "말투 좋다"). **Structure:** `architecture.md` → "The language of
the sentences (F12)". **Edge cases:** `docs/edgecases/Edge_F#12.md`. **Screens, the sentence list and checks:**
`docs/plan-feature/assets/F12/` (`compare.html`: 7 mock-ups and 29 built screens; `sentences.html`: 612 sentences as they
appear on screen). Branch `feat/ko-sentences`, from `main` `6dab3fa`.

### Scope (as built)

- **The first language:** the stored choice → the browser's language (`ko…` → Korean) → English. A `English` / `한국어`
  button in the timeline's scene row switches without a reload and is remembered (`localStorage`
  `ai-detection-viewer.lang`). A browser that refuses storage still switches, for that visit.
- **Every nuScenes screen:** Explore, Review, Evaluate, the box editor, practice, the sample check, the report, the 3D
  result upload, dialogs and error screens. Both versions are written next to each other in the code (`t(en, ko)`); the
  `lib/` wording functions take `lang` as their last argument, default `'en'`.
- **Not translated, on purpose:** names (above); exported files (JSON, CSV — byte-identical in both languages apart from
  the export time); console messages; `data-part` and most `aria-label`s; the nuScenes scene descriptions (dataset text);
  the hidden COCO screen; the usage page and the README. The kept names are listed with reasons in `checks/b.js` /
  `c.js` (`KEPT`).
- **Korean style:** short polite form; the conclusion first, one idea per sentence, common words ("모델 예측", "비교",
  "채점 대상 라벨", "개" after a count); the glossary words 찾음 / 놓침 / 헛짚음 / 채점 제외. **Every number and every
  caveat is kept** (Rule #6, "sample", "range", "not the model's performance"); `lib/i18n/korean-*.test.ts` pin the
  important ones.

### Done when — and what was measured (production build, :3100)

1. `ko-KR` and `ko` browsers open in Korean, `en-US` and `ja-JP` in English; a stored choice wins — `checks/a.js`.
2. Switch without reload, the choice survives a reload, storage refused does not stop the app — `a.js`.
3. Switching keeps the selected box, frame, filters, verdicts and the 3D canvas, in every mode — `edge.js`.
4. English unchanged apart from the button: the full regression with `--lang=en-US` (below).
5. Korean at 1024, 1280 and 1536 px: no text newly cut or overflowing, by walking the same path in both languages and
   comparing — `b.js`, `c.js`.
6. English left on a Korean screen is listed by the scripts; only the kept names and the scene descriptions remain
   (`english_left*.txt`).
7. Exports are the same in both languages — `b.js`. The report shows the same 165 numbers in both — `edge.js` D-03.
8. Unit tests **1,737 passed** (1,715 + 22: `lib/i18n/language`, `korean-wording`, `korean-evaluation`), `tsc` 0 errors,
   lint 0 errors (the usual 19 warnings).
9. The user read the sentences on `sentences.html` and passed them (2026-12-04: "지금 보여준 목록은 통과").

Final build: `a` 26 / 26, `b` 42 / 42, `c` 85 / 85, `edge` 16 / 16.

### Decisions made while building (differences from the plan, and why)

- **The button is not drawn while a scene loads** (Edge_F#12 Case 1): it widened the timeline's controls by 34 px.
- **`html:lang(ko) body { word-break: keep-all }`** (Case 2): Korean broke inside words.
- **The result-file Worker gets the language in its request** (`ReadRequest.lang`, Case 4).
- **An English sentence was wrong and was fixed:** the import dialog called records "boxes" (Case 5).
- **The Korean was rewritten after the user read the first list** (Case 6): "말투의 문제가 아니라 이해와 표현의 문제다".
  The list itself had shown code; it now shows each sentence with sample values.
- `edge.js` D-03 compares the numbers without `%`: the Korean report writes "31.4%p" where the English writes "31.4".

### The full regression (2026-12-04)

- Run on a build made **before** the Korean rewrite; only Korean changed afterwards, so the English results stand. **Stopped
  by hand at 02:05** with 44 of the 47 scripts done (2,175 passed, 5 failed): the last three were F12's own, which had to
  run on the final build anyway.
- F8 `f.js`: one item pressed A 0.3 s after selecting a box; the app ignores a verdict within 0.4 s. The wait was raised to
  0.6 s like the other scripts' → 53 / 53.
- The other four failures fail **without F12** too — the same scripts were run against a build of `6dab3fa`: F10 `a` A-11
  and `b` B-01 (no drawing gap of 100 ms or more while a file is read) failed there too; F8 `h` (the panel must still be
  empty 0.1 s after typing, the preview comes after 0.2 s) failed there in 2 of 4 runs; F10 `c` C-62 failed in the
  regression of 2026-12-02 as well. Every script ran about twice as long as on 2026-12-02. Counted as this machine, not F12.
- Summary: `docs/plan-feature/assets/F12/2026-12-04_result/regression_summary.txt`.

### Known limits

- The server renders English and the language is set after mount: a Korean visitor may see an English flash. The first
  screen is the loading skeleton with almost no text; not measured.
- A `lib/` wording function called without `lang` stays English silently; only the scripts' "English left" lists catch it.
- A refused result file keeps the language it was refused in until it is dismissed.
- Not checked: the user's own browser, a real GPU, a touch device, the Vercel deployment, tooltips as they look on hover
  (read in the list instead).

### Not done

- The usage page (`docs/learning/usage/`) is English-screen and was not touched. Next: the small public usage guide
  (HANDOFF section 1).

<!-- KO (move to a localized file)
## F12 — 한/영 전환 버튼: 문장을 영어 또는 한글로 ✅ 완료 (2026-12-03 ~ 04. 단계 A ~ D, 전체 회귀)
- **목표:** 화면의 문장(툴팁, 안내, 설명, 경고, 창의 글)을 한글로도 읽는다. 이름(버튼, 칸 이름, 용어, 클래스 이름, 짧은 개수)은 영어 그대로.
- **설계:** `docs/plan-feature/F12_korean_sentences.md`(2026-12-03 승인: 자리 C, 라이브러리 없이 나란히, 짧은 존댓말). 구조는 `architecture.md`의 "The language of the sentences (F12)", 경계 사례는 `Edge_F#12.md`, 화면 · 문장 목록 · 확인은 `assets/F12/`(`compare.html` 시안 7장과 만든 화면 29장, `sentences.html` 문장 612개). 브랜치 `feat/ko-sentences`(`main` `6dab3fa`에서).
- **만든 것:** 첫 언어는 저장된 선택 → 브라우저 언어 → 영어. 타임라인 장면 줄의 `English` / `한국어` 버튼으로 새로 고침 없이 바꾸고 기억한다(저장이 막혀도 그 방문 동안은 바뀐다). nuScenes 화면 전부. `t(영어, 한글)`로 나란히, `lib/`의 문구 함수는 마지막 인자 `lang`(기본 `'en'`).
- **일부러 번역하지 않은 것:** 이름, 내보내는 파일(두 언어에서 내보낸 시각 말고는 같다), 콘솔, `data-part`와 대부분의 `aria-label`, nuScenes 장면 설명(데이터), 숨긴 COCO 화면, 사용법 페이지와 README. 남긴 이름은 `checks/b.js` · `c.js`의 `KEPT`에 이유와 함께.
- **한글의 기준:** 짧은 존댓말, 결론 먼저, 한 문장에 한 가지, 흔한 말. 숫자와 주의 문구는 모두 남긴다(규칙 #6). `lib/i18n/korean-*.test.ts`가 고정한다.
- **완료 기준(배포용 빌드):** 첫 언어(`ko-KR`, `ko`는 한글, `en-US`, `ja-JP`는 영어, 저장된 선택 우선) / 새로 고침 없이 바뀌고 기억, 저장이 막혀도 동작 / 바꿔도 선택 · 프레임 · 필터 · 판정 · 3D 캔버스 그대로 / 영어는 버튼 말고 같다(전체 회귀) / 세 폭에서 한글이 새로 잘리지 않음 / 남은 영어는 남긴 이름과 장면 설명뿐 / 내보내기가 두 언어에서 같고 보고서의 숫자 165개가 같다 / 테스트 1,737개(새 22개), 타입 오류 0, 린트 오류 0 / 사용자가 문장 목록을 읽고 통과("지금 보여준 목록은 통과"). 마지막 빌드: `a` 26, `b` 42, `c` 85, `edge` 16 모두 통과.
- **만들면서 정한 것:** 장면을 불러오는 동안 버튼을 그리지 않는다 / 한글 `keep-all` / Worker에 언어를 넘긴다 / 영어 문장 하나를 고쳤다(`boxes` → `records`) / 사용자가 처음 목록을 읽고 한글을 다시 썼다("이해와 표현의 문제") / `edge.js` D-03은 `%`를 빼고 비교한다(한글은 "31.4%p").
- **전체 회귀(2026-12-04):** 한글을 다시 쓰기 전의 빌드로 돌렸다(그 뒤 바뀐 것은 한글뿐). 02:05에 내가 멈췄다: 47개 중 44개, 2,175 통과 / 5 실패. 남은 셋은 F12의 것이라 마지막 빌드에서 돌렸다. F8 `f`는 A를 0.3초 뒤에 눌렀다(앱은 0.4초 안의 판정을 무시한다) → 0.6초로 고쳐 53 / 53. 나머지 넷은 F12 없이도 실패한다: `6dab3fa` 빌드로 같은 스크립트를 돌려 F10 A-11, B-01이 거기서도 실패했고, F8 `h`(입력 0.1초 뒤에는 아직 비어 있어야 한다. 미리 보기는 0.2초 뒤)는 거기서 네 번 중 두 번 실패했다. F10 C-62는 2026-12-02 회귀에서도 실패했다. 모든 스크립트가 2026-12-02보다 두 배쯤 오래 걸렸다. 이 컴퓨터 탓으로 본다. 요약: `assets/F12/2026-12-04_result/regression_summary.txt`.
- **알려진 한계:** 서버는 영어로 그리고 화면이 붙은 뒤에 언어를 정한다(영어가 잠깐 보이는지는 재지 않았다) / `lang`을 넘기는 것을 잊으면 조용히 영어 / 거절된 결과 파일의 문장은 닫을 때까지 그때의 언어 / 사용자의 브라우저, 실제 GPU, 터치, Vercel, 툴팁이 뜨는 모습은 확인하지 않았다.
- **하지 않은 것:** 사용법 페이지(영어 화면, 건드리지 않음). 다음은 사용법의 작은 공개판.
-->

## F13 — The usage guide: a "Guide" link that opens `/guide` in a new tab ✅ Done (2026-12-04; steps A–D, full regression)

**Goal.** Someone who opens the app for the first time (a reviewer of the portfolio, anyone with the link) can find
and read how to use it from inside the app, and the page has an address of its own for README and the portfolio.

**Design:** `docs/plan-feature/F13_usage_guide.md` (approved 2026-12-04: "전부 추천대로 진행하자" — the `?` at the
right end of the top bar; Korean only; 15 sections; WebP, about 1–2 MB; the guide check at the end of every feature
session). **Structure:** `architecture.md` → "The usage guide (F13)". **Edge cases:** `docs/edgecases/Edge_F#13.md`.
**Screens and checks:** `docs/plan-feature/assets/F13/` (`compare.html`: mock-ups, the built steps A–C; `checks/a.js`,
`checks/edge.js`). **Pictures and facts:** `scripts/guide/`. Branch `feat/f13-guide-page`, from
`docs/handoff-after-f12` (`b9e8f86` = `main` `fbd6ca2` + three HANDOFF commits).

### Scope (as built)

- **The link `Guide` / `가이드`** after Practice in Review, after the mode switch in Evaluate and Explore (also
  while loading); first built as a `?` at the right end of the bar (see the last decision below). A link to `/guide` in a new tab,
  no prefetch; the English tooltip says the guide is in Korean.
- **`/guide`**: a static page in Korean (`lang="ko"` on its root), contents on the left (on top below 860 px),
  15 sections on the right, each with the date it was checked against: 0 what the tool is (and what to know before
  reading the numbers) · 1 the seven areas · 2 scene / frame / box, the language button · 3 one box · 4 Follow and
  Path · 5 verdicts · 6 practice mode · 7 fixing a rejected box · 8 reading the scoring · 9 the numbers (thresholds,
  day / night, distance, camera) · 10 the report and the sample check · 11 3D detection results · 12 Explore ·
  13 records · 14 keys and terms.
- **Pictures**: 34 WebP pictures, about 1 MB, of the production build in a Korean browser at 1536×700 (the report:
  1536×1000), cut to what each section explains; numbers laid over them, not baked in.
- **Facts**: `scripts/guide/capture.js` takes the pictures and checks every sentence about behaviour —
  **171 confirmed, 0 different** (`scripts/guide/facts.txt`).
- README links the guide. The learning page `docs/learning/usage/` is untouched.

### Done when — and what was measured (production build, :3100)

1. The `?` opens `/guide` in a new tab; the app tab keeps its URL, top bar, panel and 3D canvas — capture fact (s00),
   `edge.js` E-06 (keyboard), E-07 (no focus left after a click).
2. The top bar keeps its line count with the `?` at 1024 / 1152 / 1280 / 1400 / 1536 px in Review, Explore,
   Evaluate, the sample check, the box editor, the widest state and with 3D results on screen — `edge.js` E-01–E-05,
   and the older top-bar checks (fix-usage-2 `a`, F8 `d` / `e` / `f2`) after the progress bar was shortened.
   The widest state wraps at 1400 px with and without the `?` (Edge_F#13 Case 1, not F13's).
3. No sideways scroll at 1536×700, 1280×720, 1024×768, 390×844, 859 / 860 / 861 px; all 15 contents links land on
   their section — `a.js`, `edge.js` E-12, E-14.
4. Every picture loads; every number on a picture has its line in "보이는 것" — `a.js` A-02, A-06.
5. Every sentence about behaviour is a checked fact: 171 / 0.
6. The caveats are on the page (12 phrases, Rule #6) and no section is unwritten — `a.js` A-11, A-12.
7. Every section shows its date — `a.js` A-05.
8. `/guide` loads 123 KB of compressed JavaScript (framework + a 2 KB page) against 497 KB for `/`; the app does not
   fetch `/guide` ahead — `edge.js` E-08.
9. Opening the guide stores nothing; it works with storage blocked and without JavaScript — `a.js` A-09,
   `edge.js` E-09, E-10.
10. Pictures about 1 MB (decision 4: 1–2 MB).
11. Unit tests 1,737 passed (no new: no logic in `lib/`), `tsc` 0 errors, lint 0 errors (the usual 19 warnings).
    Full regression: 49 scripts one at a time (2026-12-04 17:44–19:33): **2,408 passed / 3 failed**; the three are timing items that also failed in F12's regression (F10 A-11 200 ms, B-01 183 ms, F8 `h`'s 0.1 s preview) and passed rerun alone (`h` 34 / 34, F10 `a` 82 / 82 and `b` 54 / 54, gaps 33 ms). The first run (2,396 / 15) found Case 6 (`assets/F13/2026-12-04_result/`).
12. `docs/learning/usage/` unchanged: 96 pictures, 17,134,911 bytes — `edge.js` E-15.
13. The user read the guide in the running app after each step ("넘어가자" after A, B and C).

Final: `a.js` 68 / 68, `edge.js` 20 / 20, capture 171 / 0. After the `?` became "가이드" (Case 7): `a.js` 70 / 70,
`edge.js` 20 / 20, capture 173 / 0.

### Decisions made while building (differences from the plan, and why)

- **After the commits: the `?` became the word `Guide` / `가이드` next to Practice, and in Review the app name
  shows only from 1600 px** (Edge_F#13 Case 7). The user did not find the `?` at the right end ("오른쪽 끝이 눈에
  잘 들어오지 않네"), asked for a word ("물음표를 떼고 글자만 붙여줘. 한글판에는 '가이드'": an exception to F12's
  English control names), and, when the wider word wrapped the Review bar again at 1280 / 1400 / 1440 / 1536 px,
  chose hiding the app name over showing fewer counts. Rerun: fix-usage-2 `a`, F8 `b` / `d` / `e` / `f2`, hide-coco,
  `edge.js`, `a.js`, the capture. The other scripts that read the top bar's text were not rerun (Case 7).
- **The review progress bar is 40 px instead of 80 px** (not planned). The first full regression found the `?`
  wrapping the top bar at 1280 px with "2 edited", and in other states the design had not measured (Edge_F#13
  Case 6). The design's "no cost in every measured case" held only for the cases it measured. The shorter bar gives
  back 40 px for the `?`'s 38 px, so every width keeps the breakpoints measured before. The user agreed after the
  regression ("진행 막대 줄인 건 좋다").
- **"앱 열기" opens the app in the same tab** (planned: a new tab). A second app tab would write the same records.
- **`prefetch={false}` on both links** (Edge_F#13 Case 2).
- **Badges can sit top-right or outside on the left** (`pos`) and frames can be widened (`pad`): the top-left badge
  hid the word it pointed at on small buttons and lines.
- **Some pictures re-chosen after looking at them**: the path section shows the bus 8a26f7 (38.2 m through the
  scene; the parked car first chosen showed no path); the practice score is taken with the photo hidden so the
  answers fit; the note is typed before the shortcut test so the test letters are not in the picture.
- **The report in a 1536×1000 window, one picture per column** (Edge_F#13 Case 3).
- **Text corrected by the facts**: `N` / `P` skip edited boxes (Case 4); sentences that a script of this feature
  did not check were removed or narrowed (the "no results for this scene" notice, exports being language-free, keys
  "everywhere" → where they were pressed); two "why it was built this way" sentences removed.
- **The check pairs a picture with the next "보이는 것" list** (pictures side by side share one).

### Known limits

- The guide is Korean only; an English-screen visitor reads Korean (the tooltip says so).
- At 390 px the badges cover more of the shrunken full-screen pictures.
- The facts are of 2026-12-04; a later feature that changes a screen must rerun the capture (HANDOFF section 6).
- Not checked: a screen reader, a real GPU, touch, browsers other than Chromium, the Vercel deployment.

### Not done

- "The help in place" (opening the section of the current mode) — left for later, as the design said.
- The 1400 px wrap of the widest top bar (HANDOFF section 10).

<!-- KO (move to a localized file)
## F13 — 사용법 공개판: "가이드"가 새 탭으로 `/guide`를 연다 ✅ 완료 (2026-12-04. 단계 A ~ D, 전체 회귀)
- **목표:** 처음 보는 사람이 앱 안에서 사용법을 찾아 읽는다. 주소가 있어 README와 포트폴리오에서 링크한다.
- **설계:** `docs/plan-feature/F13_usage_guide.md`(2026-12-04 승인 "전부 추천대로 진행하자": 맨 위 줄 오른쪽 `?`, 한국어 하나, 15절, WebP 1 ~ 2MB, 기능 세션의 끝에 사용법 확인). 구조는 `architecture.md`의 "The usage guide (F13)", 경계 사례는 `Edge_F#13.md`, 화면과 확인은 `assets/F13/`, 그림과 사실은 `scripts/guide/`. 브랜치 `feat/f13-guide-page`(`docs/handoff-after-f12`의 `b9e8f86`에서).
- **커밋 뒤에 바꾼 것(Edge_F#13 Case 7):** 사용자가 오른쪽 끝의 `?`를 찾지 못했다 → Practice 옆의 글자 `가이드` / `Guide`(F12의 "버튼 이름은 영어" 규칙의 예외, 사용자가 정함) → 글자가 더 넓어 Review의 맨 위 줄이 1280 · 1400 · 1440 · 1536px에서 다시 꺾였다 → Review에서는 앱 이름을 1600px부터만 보인다(개수를 덜 보이는 대신 사용자가 고름). 다시 돌린 것: fix-usage-2 `a`, F8 `b` · `d` · `e` · `f2`, hide-coco, `edge.js`, `a.js`, 캡처. 맨 위 줄 글자를 읽는 나머지 스크립트는 다시 돌리지 않았다.
- **만든 것:** 모든 모드의 맨 위 줄 오른쪽 끝 `?`(처음 만든 것. 위에서 바꿈. 새 탭, 미리 받기 끔, 영어 툴팁은 "in Korean") / `/guide`: 한국어 정적 페이지, 왼쪽 목차(860px 아래에서는 위), 15절, 절마다 기준 날짜 / 그림 34장 약 1MB(배포용 빌드, 한국어 브라우저, 1536×700. 보고서만 1536×1000), 번호는 위에 얹음 / 캡처 스크립트가 동작 문장을 모두 확인: 확인 171, 다름 0 / README 링크 / 학습용 페이지는 그대로.
- **완료 기준:** 새 탭과 앱 탭 그대로(키보드도) / 폭 다섯 × 화면 일곱 상태에서 `?` 때문에 맨 위 줄이 늘지 않음(1400px 가장 긴 상태는 `?` 없이도 꺾임) / 가로 스크롤 없음, 목차 15개 / 그림과 "보이는 것"의 번호 / 사실 171 / 0 / 주의 문구 12개, 빈 절 없음 / 절마다 날짜 / `/guide` JS 123KB(`/` 497KB), 미리 받지 않음 / 저장 없음, 저장 막힘과 JavaScript 꺼짐에서도 / 그림 약 1MB / 테스트 1,737개(새 테스트 없음), 타입 0, 린트 0 / 학습용 폴더 그대로 / 사용자가 단계마다 실제 페이지를 읽음. 마지막: `a.js` 68, `edge.js` 20, 캡처 171 / 0. 전체 회귀: 스크립트 49개를 하나씩(17:44 ~ 19:33) 2,408 통과 / 3 실패. 셋은 F12 회귀에서도 실패한 타이밍 항목(F10 A-11 200ms, B-01 183ms, F8 `h`의 0.1초 미리 보기)이고 혼자 다시 돌려 통과(`h` 34, F10 `a` 82, `b` 54, 간격 33ms). 첫 회(2,396 / 15)가 Case 6을 찾았다.
- **만들면서 정한 것:** 검수 진행 막대 80px → 40px(사용자: "진행 막대 줄인 건 좋다". 첫 전체 회귀가 `?` 때문에 1280px에서 "2 edited"일 때 맨 위 줄이 꺾이는 것을 찾았다. 설계의 측정이 그 상태를 재지 않았다. Edge_F#13 Case 6) / "앱 열기"는 같은 탭 / 두 링크 모두 미리 받기 끔 / 번호를 오른쪽 위나 왼쪽 바깥에도 / 그림을 다시 고름(움직이는 버스, 사진을 접은 연습 점수, 메모를 먼저) / 보고서는 1000px에서 칸마다 / 사실이 글을 고침(`N` / `P`는 고친 박스를 건너뜀), 이번에 확인하지 않은 문장은 빼거나 좁힘 / 확인 스크립트는 그림과 그다음 "보이는 것"을 짝지음.
- **알려진 한계:** 한국어만 / 390px에서 번호가 그림을 많이 가림 / 사실은 2026-12-04 기준(화면을 바꾸는 기능은 캡처를 다시) / 화면 읽기 프로그램, 실제 GPU, 터치, 다른 브라우저, Vercel은 확인하지 않음.
- **하지 않은 것:** "그 자리의 도움말", 1400px 꺾임(HANDOFF 10장).
-->

## F14 — Streaming replay: a recorded drive, sent by a server at its original pace and drawn as it arrives ✅ Done (2026-12-08)

**Goal.** A recorded nuScenes drive is sent by a thin Java Spring server at the pace it was recorded at, and the
browser draws it as it arrives: 20 LiDAR sweeps a second with every point (about 34,700 per sweep, against about 5,400
in a keyframe of the rest of the app), the front camera, and the boxes. Play, pause, seek and speed are commands to the
server. What the feature shows is the RECEIVING side: no allocation per sweep on our point path, decoding off the
screen's thread, dropping instead of queueing when the screen cannot keep up, reconnecting. **It is a log replay, not
live vehicle data** — the screen says `RECORDED DRIVE` and nothing calls it live.

**Design:** `docs/plan-feature/F14_streaming_replay.md` (approved 2026-12-08: "전부 추천대로 진행하자"; the mode is
named `Stream`, JDK 25 installed machine-wide). **This is the one backend of the project**: the user chose a server for
this feature only; database, auth and multi-user state stay forbidden (`CLAUDE.md` was changed to say so).
**Edge cases:** `docs/edgecases/Edge_F#14.md` (steps A–E, Cases 1–12). **Screens, measurements, checks:**
`docs/plan-feature/assets/F14/` (`compare.html`: built screens and the mock-ups; one `result.md` per step).
Branch `feat/f14-streaming-replay`.

### Scope (as built)

- **Recording bundle** — `scripts/prep_replay.py` turns one scene into `index.json` + `data.bin`: every LiDAR sweep
  (all points, x y z as 16-bit integers in 1 cm steps, sensor frame), the front camera photos (960×540 WebP), the
  keyframe boxes (global frame), each with its ego pose. No coordinate math (Rule #3). Outside the repository
  (about 93 MB per scene). Boxes are logged one keyframe EARLY — only a recording can do that — so the browser knows
  the labels on both sides of "now".
- **Contract** — `proto/replay/v1/replay.proto`. Java classes are generated by Gradle; the TypeScript
  (`src/lib/replay/gen`) by `npm run proto` (buf) and committed.
- **Server** — `apps/replay_server` (Spring Boot 4.2, JDK 25, WebSocket `/replay` on port 9090, `GET /api/scenes`).
  `PlaybackClock` (position as a function of real time: a late message does not make the next one late),
  `Timeline.planAt` (a seek sends that moment at once: two box sets, the newest sweep and photo), epochs,
  `OutboundQueue` (a slow connection loses its OLDEST sweep / photo and is told how many), two virtual threads per
  connection, a connection limit. It stores nothing.
- **Receiving side** — `src/lib/replay` (pure, tested): `codec`, `point-transform` (typed arrays, no object per
  point), `inbox` (one newest sweep / photo waits), `buffer-pool` (three buffer pairs travel between worker and
  screen — the pool is also the flow control), `photo-sync`, `box-track` (`measured` / `interpolated` / `held`),
  `connection` + `backoff`, `receiver`, `box-lines`, `render-queue`. `components/replay/replay.worker.ts` only wires it.
- **Screen** — a fourth mode, `Stream` (`components/replay/`): the stream's points and boxes as layers INSIDE the
  existing canvas (`Viewer3D` gained `sceneExtra` and `cover`), a time bar in seconds with a tick per labelled
  moment, the stream's numbers (left pane: "스트리밍" in Korean — the user's exception to "names stay English"), the
  nearest photo with its time offset, the selected object with where its box comes from, the connection chip, and a
  cover with the three commands when no server answers.
- **Around it (step E)** — the guide's section 15 "녹화한 주행을 흘려 보기" (`/guide#stream`; its capture needs the
  replay server), a screen recording for where there is no server (`public/demo/stream.webm`, made by
  `scripts/guide/record_stream_demo.js`; the cover and the guide link to it), the README's Stream section, and the
  top bar's rule for the dataset's name.

### Done when — and what was measured

All on the production build; the browser has **no GPU here (software rendering)**; server and browser on one machine.

- Server (`checks/a.mts` 40 / 40, JUnit 57): 399 sweeps / 240 photos / 41 box sets once each and in order; sweeps
  50.0 ms apart (median); 19.92 s for 19.90 s; 2× in 9.96 s; a seek's first sweep after 10 ms; a connection that
  read nothing for 6 s lost 115 sweeps (284 + 115 = 399) while another kept its pace.
- Receiving side (`checks/b.js` 28 / 28 on the temporary `/stream-check` page, since removed): every point of every
  sweep reached the screen's thread (13,854,496); 0.45–0.58 ms per sweep in the worker; no task over 50 ms; a page
  that held each sweep 400 ms showed 150 and dropped 249, within 0.2 s of the server's clock.
- Screen (`checks/c.js` 41 / 41, `c_edge.js` 18 / 18): 19.98 s, 20 received and 20 drawn a second, 398–399 of 399
  drawn; boxes turn `interpolated` between keyframes with the note naming the two labels; the object selected in
  Review is selected in Stream and still selected back in Review; leaving the mode keeps the same `<canvas>`, closes
  the connection and leaves the browser's review records and box edits byte-for-byte unchanged.
- Before / after, alternately, ten seconds each (`checks/d.js`): screen thread script 116 / 121 → 44 / 38 ms per
  second; new JS memory 45.8 / 49.5 → 7.7 / 7.3 MB per second; large collections 42 / 44 → 2 / 3. With the screen's
  thread slowed 6×: before 19 fps, 23 long tasks, 2.7 s behind; after 58 fps, none, 0.07 s behind.
- Tests: 1,829 in the app (was 1,737; +92 in `lib/replay`), 60 JUnit in the server. Lint 0 errors (19 warnings, as before).
- **The numbers above were taken on an idle machine, before WebSocket compression was turned off in step E, and were
  not taken again** (the software renderer of the checks was not in a state to trust — see below).
- Step E, the full regression (`checks/regress.js`, 51 scripts, 13:03–14:36): **2,308 passed, 26 failed, 2 did not
  start.** Sorted: caused by F14 — the widest top bars wrap (fixed); caused by that fix — "the bar names the dataset"
  (expectations updated); not the app — the Stream screen starved by the checks' software renderer (9 items); stale
  scripts — three mode buttons expected, room pinned to the pixel, the guide link's word in both languages (stale since
  the F13 follow-up); the runner's own argument mistakes (2 script errors, 2 not started). After the fixes, on the
  final build: **358 / 358** over the nine scripts that had failed or that read the top bar (F14's two drawn with the
  graphics card). F10 `b.js` 53 / 54 (B-01, the known timing item: 283 ms; 183 ms in the F13 regression) and `c.js` 84 / 84, run after the runner was fixed.
- The guide (`scripts/guide/capture.js`, drawn with the graphics card): **183 facts, 0 different, 36 pictures.**
- **In the user's own Chrome** (2026-12-08, production build on :3100, after the compression fix, the replay server on
  the same machine; read from screen captures during playback, four plays, a reload before the fourth): **20.0
  received and 20.0 drawn a second** (4.6–4.7 MB/s, 34,656–34,784 points) at about 5, 10 and 15 s; **dropped here 0,
  dropped by server 0**; the largest "Behind" seen was 270 ms. **That Chrome was drawing in software too**:
  `chrome://gpu` reported `ANGLE (Microsoft, Microsoft Basic Render Driver … Direct3D11)`, Windows' software
  renderer — hardware acceleration was switched off. **With hardware acceleration on** (`ANGLE (Intel, Intel(R) UHD
  Graphics … Direct3D11)`, the same procedure, four plays): again **20.0 received, 20.0–21.0 drawn, nothing dropped on
  either side**, largest "Behind" 257 ms; the two rates flicked between 19 and 21 more often than without the GPU
  (a one-second window over 20 arrivals a second; with nothing dropped it is not loss — why more often was not
  established). These two are the only measurements of the shipped code in a real browser; the tables above are the
  headless ones.
- **"Behind" on the panel cannot be read finer than about a quarter of a second.** It subtracts the moment on
  screen as of the panel's last refresh (every 250 ms) from the server's last clock message (every 250 ms), so a
  screen that is exactly in step can show up to about 250 ms + one sweep. The 257 and 270 ms above are that
  granularity, not a lag — which is why the GPU did not lower them. A finer readout would compare the two at the same
  instant; not done.

### Tests

- `lib/replay/*.test.ts` (92): the codec round trip, the point transform against the app's own transform, the drop
  rule, the pool refusing detached buffers, nearest photo, box sources, reconnect and restore, the receiver with fake
  sockets, box edges against three.js, the render queue.
- `apps/replay_server` (JUnit 60): clock, seek plan, outbound queue, bundle reading and broken bundles, the session
  with real threads, a real WebSocket round trip, the connection limit; (step E) a client that offers compression is
  not given it, an interrupted reader does not break the recording for the others, a closed recording stays closed.
  The three session tests that count sweeps play at the recorded speed, not 4× (a coarse system timer makes the pacer
  skip sweeps at 4×, as designed).

### Decisions made while building (differences from the plan, and why)

- **Playback starts at the first moment EVERY sensor has delivered something**, not at the first message: in every
  scene the front camera's first photo is about 35 ms before the first sweep, and the scene would open on a photo with
  no points. Nothing is lost (that photo is part of the opening preroll). 19.90 s instead of 19.94 s.
- **The slow-connection rule is our own queue and sender thread**, not Spring's `ConcurrentWebSocketSessionDecorator`:
  with one sender thread that class never fills; the socket write just blocks.
- **Port 9090, not 8080**: Windows reserved 8025–8124 on the development machine.
- **The unused NestJS skeleton's folders and config references were removed, its nine root dependencies were not**:
  the committed lockfile has vitest's `magic-string` only through them, and removing them breaks the test runner.
- **Every sweep allocated a 208 KB copy until it was found by reading the code** (Edge_F#14 Case 5): the points start
  at byte 83 of the decoded message, always odd, so a "rare" fallback ran every time. A reusable scratch buffer now.
- **Boxes keep their class colour when interpolated; only the line is dashed.** The mock-up's amber is used for the
  note and the text. (The user, on the built screen: points and boxes are easy to tell apart; small boxes depend on
  colour contrast; keep the colours and change them only if they get in the way.)
- **The temporary check page `/stream-check` was removed in step C**, so `checks/b.js` and `b_edge.js` are records now.
- **Found by the edge checks and fixed** (Edge_F#14): one broken bundle took the scene list down and closed the
  connection; a short data file gave one error per message; a 5,000-character name was echoed back; while paused the
  photo pane stayed empty; Stream had no language button; at 390 px it stuck out 95 px sideways.
- **(Step E) The server refuses WebSocket compression** (`NoCompressionFilter`, Case 10). The plan never mentioned
  it: a browser offers `permessage-deflate` and the container accepts by default, so every sweep was deflated in 8 KB
  pieces — about 17 writes instead of one, for 67 % of the size (photos 100 %). Invisible on an idle machine; on a
  slower one the sender fell behind and dropped. Found by profiling the server while chasing a failing check.
- **(Step E) The pacing thread is woken, not interrupted, and `Recording` reopens its file** (Case 11). An interrupt
  during a read closed the shared `FileChannel` for every connection until a restart. It happened once, by chance.
- **(Step E) The dataset's name gives way in the top bar**: hidden on the fixed layout below 1280 px, and in Review
  below 1400 px (Case 9). The mock-up had measured the default bars only ("44 px, one line, in every mode") — the
  widest states were left for the regression, which found three. It took three rounds, each found by a script.
- **(Step E) The checks can draw with the graphics card** (`CHECK_GL=gpu`, `GUIDE_GL=gpu`; Case 12). The plan said
  every automatic check runs without a GPU. On a machine that is in use the software renderer starves the page and
  the receiving checks fail for a reason that is not the app's; the same playback with the integrated GPU received
  and drew 20 a second with nothing dropped. The default stays software rendering.
- **(Step E) The demo is a screen recording in the app** (`public/demo/stream.webm`, 27 s, 5.2 MB), linked from the
  no-server cover and from the guide's new section 15 — not a GIF in the README.
- **(Step E) One full regression, then the affected scripts again** — not a second full run on the final build.
- **(After step E, the user's decision) The four mode buttons are Korean on the Korean screen**: 탐색 / 검수 / 평가 /
  스트리밍 (`ModeSwitch`, `data-mode` for scripts). The seven Korean sentences of the app that named a mode, the
  guide's text, its 36 pictures and the demo video follow (guide: 183 facts, 0 different). 57 check scripts were
  rewritten to find the buttons by `data-mode` — **not run**: the user asked for no regression here and checks the
  widths by hand. The scripts' own syntax was checked; ones that read the top bar's Korean text may still fail.
- **(The user's decisions on what they saw)** hiding the dataset's name in narrow bars is fine; a tab left in the
  background keeps receiving and comes back to the current moment — kept as designed (the source does not wait for
  the viewer; that is the point of the mode), not paused to save traffic.

### Known limits (state them wherever this is described)

- **Not live.** A recording replayed at its original pace. Never "real-time vehicle data".
- **Boxes between keyframes are filled in** on a straight line between two labels (and held after the last one).
  They are drawn dashed and named as such; they are not measurements. An object in only one of two keyframes is not
  filled in.
- **Coordinates are rounded to 1 cm** on the wire.
- **Needs a server and a bundle made from the nuScenes download**; the public site has neither (it shows how to start
  one). Not deployed.
- **Measured without a GPU** and on one machine: no network between server and browser. The screen numbers predate
  the compression fix. One run with a GPU exists (headless, integrated Intel): 20 received, 20 drawn, none dropped.
- **On Windows the sending times jitter by up to one timer tick** (15.6 ms when Windows gives the server the coarse
  timer). Not cumulative. Above about 3× the pacer skips sweeps in that state.
- **No compression on the wire**: 4.2 MB/s. Whether to compress is a question for a deployment over a real network.
- **Not all per-sweep allocation is ours to avoid**: the browser's WebSocket hands over each message as its own
  `ArrayBuffer` (about 208 KB per sweep), inside the worker. The worker's memory was not measured.
- One camera (front), no 2D boxes on the photo, no review / evaluation / editing in this mode.

### Not done

- The deployment decision (the user's). Materials: about 93 MB per scene, 4.2 MB/s per viewer uncompressed, the
  server process about 200 MB; an https page can reach a `ws://localhost` server whose allowed origins include it.
- A second full regression on the final build; re-measuring the screen numbers after the compression fix.
- A "like live" switch (no seeking, detections instead of labels, injected delay) — a possible later feature.
- Six cameras by subscription; MCAP or another standard recording format.

<!-- KO (move to a localized file)
## F14 — 스트리밍 재생: 녹화한 주행을 서버가 원래 속도로 보내고 받는 대로 그린다 ✅ 완료 (2026-12-08)
- **목표:** 녹화한 nuScenes 주행을 얇은 Java Spring 서버가 원래 찍힌 간격대로 보내고, 브라우저가 받는 대로 그린다: 초당 20번의 LiDAR sweep(점 전부, 약 34,700개 — 앱의 키프레임은 약 5,400개), 앞 카메라, 박스. 재생 · 멈춤 · 이동 · 속도는 서버에 시킨다. 보여 주려는 것은 받는 쪽이다: 점 처리 경로가 sweep마다 버퍼를 새로 잡지 않고, 풀기는 화면 스레드 밖에서, 못 따라가면 쌓지 않고 버리고, 끊기면 다시 붙는다. **로그 재생이지 달리는 차의 실시간 데이터가 아니다.**
- **설계:** `docs/plan-feature/F14_streaming_replay.md`(2026-12-08 승인 "전부 추천대로 진행하자". 모드 이름 `Stream`, JDK 25는 PC 전체에). **이 프로젝트의 하나뿐인 백엔드다**: DB, 로그인, 다중 사용자는 그대로 금지(`CLAUDE.md`를 그렇게 고쳤다). 경계 사례 `docs/edgecases/Edge_F#14.md`, 화면 · 측정 · 확인 `docs/plan-feature/assets/F14/`.
- **만든 것:** 녹화 묶음(`scripts/prep_replay.py`: sweep 전부를 1cm 단위 16비트 정수로, 사진 960×540, 키프레임 박스, 각각의 차 위치. 좌표 계산 없음. 저장소 밖, 장면당 약 93MB. 박스는 한 키프레임 일찍 보낸다) / 약속(`proto/replay/v1/replay.proto` → Java와 TS 코드 생성) / 서버(`apps/replay_server`: Spring Boot 4.2, JDK 25, 9090번. 재생 시계, 이동 계획, 세대 번호, 느린 연결에서 가장 오래된 것부터 버리기, 연결마다 가상 스레드 둘, 연결 수 한도. 저장하는 것 없음) / 받는 쪽(`src/lib/replay`: 풀기, 점 변환, 가장 새 것 하나만 기다리는 칸, 버퍼 세 쌍 돌려 쓰기, 사진 짝짓기, 박스의 출처, 다시 연결, 수신기) / 화면(네 번째 모드 `Stream`: 같은 캔버스 안의 점 층과 박스 층, 초 단위 시간 막대, 왼쪽 숫자 칸(한글 화면 "스트리밍"), 가장 가까운 사진과 시각 차이, 고른 물체와 박스의 출처, 연결 칩, 서버 없음 안내).
- **잰 것(배포용 빌드, GPU 없음, 한 컴퓨터):** 서버 — sweep 간격 가운데 값 50.0ms, 19.92초(녹화 19.90초), 이동 뒤 첫 sweep 10ms, 6초 동안 읽지 않은 연결은 115개 버림. 받는 쪽 — 점 13,854,496개가 모두 화면 스레드에 도착, Worker에서 sweep 하나에 0.45 ~ 0.58ms. 화면 — 19.98초, 받음 20 · 그림 20 / 초, 399개 가운데 398 ~ 399개, 나가면 같은 캔버스 · 연결 0 · 브라우저의 기록 그대로. 전 / 후(번갈아 10초씩) — 화면 스레드의 스크립트 116 · 121 → 44 · 38 ms/s, 새 메모리 45.8 · 49.5 → 7.7 · 7.3 MB/s, 큰 쓰레기 치우기 42 · 44 → 2 · 3번. 화면 스레드를 6배 늦추면 전은 19fps · 2.7초 뒤처짐, 후는 58fps · 0.07초.
- **테스트:** 앱 1,829개(1,737에서 +92), 서버 JUnit 60개. 확인 스크립트 `a.mts` 40, `a_edge.mts` 52, `c.js` 41, `c_edge.js` 18, `d.js`.
- **단계 E(마무리):** 전체 회귀(스크립트 51개) 2,308 통과 / 26 실패 / 2개 시작 못 함. 가리면 — F14가 만든 것: 가장 긴 맨 위 줄의 꺾임(고침) / 그 수정이 만든 것: "맨 위 줄에 데이터셋 이름"(기대값을 고침) / 앱 문제가 아닌 것: 자동 확인의 소프트웨어 렌더러가 Stream 화면을 굶김(9개) / 낡은 스크립트 셋 / 실행기의 인자 실수. 고친 뒤 최종 빌드에서 9개를 다시 돌려 358 / 358. 사용법은 확인 183 · 다름 0 · 그림 36장.
- **단계 E에서 찾아 고친 것:** ① 서버가 WebSocket 메시지를 모두 압축하고 있었다(브라우저가 제안하면 기본으로 받아들임. sweep 하나가 8KB 조각 약 17번의 쓰기, 크기는 67%로만) → `NoCompressionFilter` ② 읽던 스레드가 인터럽트되면 녹화 파일이 모든 연결에 닫혔다 → 재생 스레드는 깨우고, `Recording`은 다시 연다 ③ `Stream` 버튼 58px 때문에 맨 위 줄이 세 군데서 꺾였다 → `nuScenes` 글자를 1280px 아래에서(Review는 1400px 아래에서) 숨김. 세 번에 걸쳐 고쳤고 매번 옛 스크립트가 찾았다 ④ 자동 확인을 그래픽 카드로도 돌릴 수 있게(`CHECK_GL=gpu`, `GUIDE_GL=gpu`) — 같은 재생이 그래픽 카드로는 받음 20 · 그림 20 / 초, 버림 0.
- **단계 E 뒤(사용자의 결정):** 모드 버튼 넷을 한글 화면에서 한글로(탐색 / 검수 / 평가 / 스트리밍). 앱의 한글 문장 7곳, 사용법의 글과 그림 36장, 시연 영상을 맞췄다(사용법 확인 183 · 다름 0). 확인 스크립트 57개가 버튼을 `data-mode`로 찾게 고쳤지만 **돌려 보지 않았다**(사용자가 회귀를 돌리지 말라고 했고 폭은 직접 본다). `nuScenes` 글자를 숨기는 것은 괜찮다고 했다. 숨은 탭에서도 계속 받고 돌아오면 지금 순간을 보이는 것은 설계대로 둔다.
- **사용자가 실제 Chrome에서 잰 값(2026-12-08, 배포용 빌드, 압축을 끈 뒤, 같은 컴퓨터의 재생 서버. 재생 중의 화면을 캡처해 읽음. 네 번, 네 번째 앞에 새로 고침):** 5 · 10 · 15초쯤에서 받음 20.0 · 그림 20.0 / 초(4.6 ~ 4.7MB/s, 점 34,656 ~ 34,784개), `Dropped here` 0, `Dropped by server` 0, `Behind`의 가장 큰 값 270ms. **그 Chrome도 소프트웨어로 그리고 있었다**: `chrome://gpu`의 `GL_RENDERER`가 `Microsoft Basic Render Driver`(Windows의 소프트웨어 렌더러)였다 — 그래픽 가속이 쓰이지 않는 상태다. **그래픽 가속을 켠 뒤**(`Intel(R) UHD Graphics`, 같은 절차, 네 번)에도 받음 20.0 · 그림 20.0 ~ 21.0 / 초, 버림 0, `Behind`의 가장 큰 값 257ms. 두 값이 19 ~ 21을 오가는 일이 가속을 껐을 때보다 잦았다(1초 창에 19개가 들어오느냐 21개가 들어오느냐의 차이이고 버린 것이 0이므로 빠진 것은 아니다. 왜 더 잦은지는 확인하지 못했다). 실제 브라우저에서 지금 코드를 잰 값은 이 둘이다. **칸의 `Behind`는 약 0.25초보다 곱게 읽을 수 없다**: 칸이 마지막으로 새로 고친 때(250ms마다)의 화면 순간을 서버의 마지막 시계 메시지(250ms마다)에서 빼기 때문에, 정확히 맞춰 그리고 있어도 250ms + sweep 하나까지 나올 수 있다. 257 · 270ms는 그 눈금이지 늦음이 아니다(그래서 GPU로도 줄지 않았다).
- **단계 E에서 만든 것:** 사용법 15절 "녹화한 주행을 흘려 보기", 시연 영상 `public/demo/stream.webm`(27초, 5.2MB. 서버 없음 안내와 사용법이 가리킨다), README의 Stream 절과 틀리게 된 줄.
- **계획과 달라진 점:** 재생은 모든 센서가 첫 데이터를 낸 순간에서 시작(앞 카메라가 약 35ms 먼저) / 느린 연결의 처리는 직접 만든 줄과 보내는 스레드 / 포트 9090(8080은 Windows 예약 구간) / NestJS 뼈대의 폴더와 설정은 지웠지만 루트 의존성 아홉 개는 남김(잠금 파일이 어긋나 있어 지우면 테스트 러너가 멈춘다) / sweep마다 208KB를 새로 잡던 것을 코드를 읽다 찾아 고침 / 채운 박스는 클래스 색 그대로 점선(사용자: 색은 이대로, 불편하면 바꾼다) / 임시 페이지 `/stream-check`는 단계 C에서 지움 / 엣지 검증이 찾아 고친 것 여섯(깨진 묶음, 짧은 데이터 파일, 긴 이름, 멈춘 화면의 사진, 언어 버튼, 390px).
- **알려진 한계:** 실시간이 아니다 / 키프레임 사이의 박스는 채운 값(점선과 글자로 구분) / 좌표는 1cm로 깎은 값 / 서버와 nuScenes 원본으로 만든 묶음이 필요하고 공개 사이트에는 없다 / GPU 없이, 한 컴퓨터에서 잼 / 브라우저의 WebSocket이 주는 메시지 버퍼는 피할 수 없다. Worker 쪽 메모리는 재지 못했다 / 앞 카메라 하나, 사진 위 2D 박스 없음, 이 모드에서 검수 · 평가 · 수정 없음.
- **하지 않은 것:** 서버의 공개 배포(사용자가 정한다) / 최종 빌드에서의 두 번째 전체 회귀 / 압축을 끈 뒤 화면 쪽 숫자를 다시 재기(위의 "잰 것"은 한가한 컴퓨터에서, 압축을 끄기 전의 값이다) / "라이브처럼" 스위치 / 카메라 6대 / 표준 기록 형식.
-->

## F14 follow-up — The moment bridge: the moment seen in Review opens in Stream, and back ✅ Done (2026-12-08)

**Goal.** A frame looked at in Review (or Evaluate, Explore) opens in Stream at that frame's moment, paused; coming
back, the labelled frame nearest to the moment the stream showed is opened. A button on the 3D view does it, and the
top bar's mode buttons do the same. The selected box already crossed the modes; now the time does too.

**Design:** `docs/plan-feature/F14_followup_moment_bridge.md` (approved 2026-12-08: "우선은 A만 하자", "추천대로
진행하자"). **Edge case:** `docs/edgecases/Edge_F#14.md` Case 13. **Screens and the check's output:**
`docs/plan-feature/assets/F14/2026-12-08_bridge/` (`compare.html#24` onward: the built screens after the mock-ups).
Branch `feat/f14-moment-bridge` (from `main` `f65605a`, after PR #31 was merged). The server was not changed; no new
library.

### Scope (as built)

- **Pure functions** — `lib/replay/moment.ts`: `frameTimeUs`, `nearestFrameId` (halfway → the earlier frame),
  `frameAfterStream` (null = leave the frame alone: another scene, or nothing drawn). A frame's `timestamp` and the
  stream's label times are the same clock value, so nothing is converted.
- **Over** — `useStream` takes a fourth argument, `startUs`; on entering it posts `open` and then `seek`. The
  connection remembers both and sends them in order when it opens (also after failed attempts).
- **Back** — `handleSelectMode` reads the sweep on screen from the stream's fast path at the click and calls
  `setSelectedFrame`. Every way out of Stream goes through it.
- **Button** — `Viewer3D`'s `momentBridge`: `스트리밍으로 보기` / `◂ 검수에서 보기` (`View in Stream` /
  `◂ View in Review`) left of "Reset view", picture only below 1280 px; not in practice mode, not while a box is
  edited. The way back always goes to Review.
- **Guide** — section 15: one picture (`stream-bridge`), two steps, one note; three new facts.

### Done when (all met)

- From frame 9 of scene-0916 the button opens Stream at 3.899 s (the label; the design says 3.90 ± 0.01), paused, the
  boxes `measured`, the selected box still selected; the top bar's `스트리밍` does the same.
- Paused at 12.250 s, `◂ 검수에서 보기` opens frame 26 (its label is at 12.400 s; the neighbours at 11.900 and
  12.901 s). Stopped at the end → frame 41.
- After another scene was opened inside Stream, Review is where it was left (scene and frame). With the app on a scene
  the server has no recording of, Stream opens the server's first scene at ITS start, and the way back leaves the
  app's frame alone.
- No button in practice mode or in the box editor. Without a server the button leads to the cover; when the server
  starts, the stream opens at the moment.
- 1024 / 1280 / 1536 px: inside the 3D view, clear of the name tag and of "Reset view", no page scroll; picture only at
  1024 px (25 px and 21 px wide; 127 px and 101 px with words).
- Review ↔ Evaluate ↔ Explore keep the frame as before. The review records and box edits in the browser are
  byte-for-byte the same after the trips.

### Tests

- App: **1,852** (1,829 + 23: `moment.test.ts` 16, `connection.test.ts` +3, `inbox.test.ts` +3,
  `receiver.test.ts` +1). `tsc --noEmit` 0 errors, lint 0 errors, production build ok. The server's JUnit tests were not
  run (no server code changed).
- `assets/F14/checks/bridge.js`: **45 / 45** (production build on :3100, drawn with the graphics card).
- Earlier scripts this change can reach, one at a time: 589 passed, 0 failed over 14 scripts (F13's two once more on the final build: 94 / 0) — fix-usage-2 `a` `e` `f`, F9 `b`, F10 `a` `b` (the
  3D view's top-right corner), F12 ×4, F13 ×2, F14 `c` `c_edge` (Korean browser). **The full regression was not run.**
- The guide: **186 facts, 0 different, 37 pictures.**

### Decisions made while building (differences from the design, and why)

- **The receiving side had to change** (the design said "an `open` followed by a `seek` is enough; nothing but the
  screen changes"). The server stamps the scene's description with the Open's epoch; the browser had already begun the
  Seek's epoch and dropped it as stale, so nothing could be drawn. Now the description stays valid across a jump
  inside the scene (`Inbox.setEpoch(epoch, sameScene)`, `onEpoch(epoch, sameScene)`). Edge_F#14 Case 13. The server
  is still untouched.
- **The way back picks the nearest FRAME by its own time**, not "the nearest value in `scene.keyframeTimesUs`, then
  the frame with that time" (design, chapter 5). The same result while both sides agree, and it still gives a frame if
  a bundle and the app's data ever disagree by a label.
- **The moment is read from the stream's fast path at the click** (`StreamSource.current`), not from `stream.shown`
  (design, chapter 5): React's copy is refreshed every 250 ms, which at 20 sweeps a second is five sweeps old.
- **Entering from frame 1 opens at the first label (0.000 s on the time bar)**, which is where Stream opened before:
  the first sweep IS the first label. Nothing changed for that case.
- **The helper is `frameTimeUs`**, not `momentOfFrame`: Explore already has a `momentOfFrame` with another meaning
  (`lib/search/moments.ts`).
- **Two F10 checks** (`a.js`, `b.js`: "the name tag does not run into Reset view") now measure against the corner's
  leftmost button.
- **The demo video was not recorded again** (5.2 MB): it shows playback; the corner's new button is not in it.

### Shown to the user after building — settled: both stay (2026-12-08, "둘 다 그대로 두고 커밋하자")

- Coming back from a Stream that was entered from Evaluate or Explore lands in Review (the design's open question).
- A trip by the top bar also returns to the frame of the last moment seen, not the frame left (the design's accepted
  price).

### Not done

- The button next to a box, "play only where this box is", approving inside Stream, the server's public deployment
  (all outside the approved scope).
- A second full regression; re-recording the demo video.

<!-- KO (move to a localized file)
## F14 후속 — 순간을 이어 가는 다리: 검수에서 보던 순간이 스트리밍에서 열리고, 돌아온다 ✅ 완료 (2026-12-08)
- **목표:** 검수(또는 평가, 탐색)에서 보던 프레임의 순간에서 스트리밍이 멈춘 채 열리고, 돌아오면 스트리밍이 보이던 순간과 가장 가까운 라벨의 프레임이 열린다. 3D 화면의 버튼과 맨 위 줄의 모드 버튼이 같은 일을 한다. 고른 박스는 이미 넘어갔고, 이제 시각도 넘어간다.
- **설계:** `docs/plan-feature/F14_followup_moment_bridge.md`(2026-12-08 승인: "우선은 A만 하자", "추천대로 진행하자"). 경계 사례 `Edge_F#14.md` Case 13. 화면과 확인 결과 `docs/plan-feature/assets/F14/2026-12-08_bridge/`(`compare.html#24`부터 만든 화면). 브랜치 `feat/f14-moment-bridge`(PR #31이 합쳐진 `main` `f65605a`에서). 서버는 고치지 않았고 새 라이브러리도 없다.
- **만든 것:** 순수 함수 `lib/replay/moment.ts`(`frameTimeUs`, `nearestFrameId` — 딱 가운데면 앞 프레임, `frameAfterStream` — 장면이 다르거나 그린 것이 없으면 그대로 둔다) / 가는 길: `useStream`의 넷째 인자 `startUs`(들어갈 때 `open` 뒤에 `seek`) / 오는 길: `handleSelectMode`가 누르는 순간의 화면 sweep 시각을 읽어 `setSelectedFrame` / 버튼: `Viewer3D`의 `momentBridge`(`스트리밍으로 보기` · `◂ 검수에서 보기`, `Reset view`의 왼쪽, 1280px 아래는 그림만, 연습 모드와 박스 편집 화면에는 없음, 돌아가는 곳은 늘 검수) / 사용법 15절에 그림 하나, 단계 둘, 알아 둘 것 하나.
- **완료 기준(모두 충족):** scene-0916의 9번 프레임 → 3.899초에서 멈춘 채, 박스 `measured`, 고른 박스 그대로(맨 위 줄로 넘어가도 같다) / 12.250초에서 멈추고 돌아오면 26번(라벨 12.400초), 끝에서 돌아오면 41번 / 스트리밍 안에서 다른 장면을 본 뒤 돌아오면 검수는 떠날 때 그대로, 서버에 녹화가 없는 장면에서는 서버의 첫 장면이 그 장면의 처음에서 열리고 돌아와도 프레임 그대로 / 연습 모드와 편집 화면에는 버튼 없음 / 서버 없이 누르면 안내, 서버가 켜지면 그 순간에서 열림 / 1024 · 1280 · 1536px에서 이름표 · `Reset view`와 겹치지 않고 스크롤 없음(글자 있을 때 127 · 101px, 그림만 25 · 21px) / 검수 · 평가 · 탐색 사이는 예전과 같음 / 브라우저의 검수 기록과 박스 수정은 바이트 그대로.
- **테스트:** 앱 1,852개(1,829 + 23). `tsc --noEmit` 오류 0, 린트 오류 0, 배포용 빌드 성공. 서버의 JUnit은 돌리지 않았다(서버 코드를 바꾸지 않았다). `bridge.js` 45 / 45. 이 변경이 닿는 옛 스크립트만 하나씩: 589 passed, 0 failed over 14 scripts (F13's two once more on the final build: 94 / 0)(fix-usage-2 `a` `e` `f`, F9 `b`, F10 `a` `b`, F12 넷, F13 둘, F14 `c` `c_edge`). **전체 회귀는 돌리지 않았다.** 사용법: 확인 186 · 다름 0 · 그림 37장.
- **계획과 달라진 점:** ① **받는 쪽을 고쳐야 했다.** 설계는 "`open` 바로 뒤에 `seek`을 보내면 된다"고 했지만, 서버가 장면 설명에 `open`의 세대 번호를 찍어 보내고 브라우저는 이미 `seek`의 세대로 넘어가 그 설명을 버려서 아무것도 그리지 못했다 → 장면 설명은 같은 장면 안의 점프를 넘어 유효하다(`Inbox.setEpoch(epoch, sameScene)`). 서버는 여전히 그대로다. ② 돌아올 때 `keyframeTimesUs`를 거치지 않고 프레임의 시각으로 바로 가장 가까운 프레임을 고른다(결과는 같고, 묶음과 앱의 데이터가 라벨 하나 어긋나도 프레임이 나온다). ③ 순간은 `stream.shown`이 아니라 누르는 순간의 `StreamSource.current`에서 읽는다(React 쪽 값은 250ms, sweep 다섯 개만큼 낡았다). ④ 1번 프레임에서 들어가면 예전과 같은 자리(첫 sweep이 첫 라벨이다). ⑤ 함수 이름은 `frameTimeUs`(탐색에 뜻이 다른 `momentOfFrame`이 이미 있다). ⑥ F10의 확인 둘은 모서리의 가장 왼쪽 버튼을 기준으로 잰다. ⑦ 시연 영상은 다시 찍지 않았다(5.2MB. 재생 장면이고 새 버튼은 영상에 없다).
- **만든 뒤 사용자에게 보인 것 — 둘 다 그대로 두기로 정해졌다(2026-12-08, 사용자: "둘 다 그대로 두고 커밋하자"):** 평가 · 탐색에서 들어갔다가 돌아오면 검수로 간다 / 맨 위 줄로 다녀와도 떠날 때의 프레임이 아니라 마지막으로 본 순간의 프레임으로 돌아온다.
- **하지 않은 것:** 박스 옆 버튼, "그 박스가 나오는 구간만 재생", 스트리밍 안에서의 승인 · 반려, 서버의 공개 배포(모두 승인된 범위 밖) / 두 번째 전체 회귀 / 시연 영상 다시 찍기.
-->

## Roadmap — F3+ direction (agreed 2026-11-25) 🧭 Direction only, nothing planned yet

> **Status:** direction agreed in discussion. **No feature below is planned or approved for
> implementation.** Each one needs its own `/plan-feature` pass (Immutable Rule #4), which replaces
> its row here with a full per-feature entry (Goal / Scope / Done when / Tests / Decisions / Edge
> refs). Feature numbers are **provisional** — per "How this doc works", a feature gets its number
> when it is *started*, and any item may still be reordered or dropped.
>
> **Design docs:** the pre-implementation design for each feature is written in
> `docs/plan-feature/F#_*.md` (index: `docs/plan-feature/README.md`), one doc per feature, written
> just before that feature starts. **F3 is done** (2026-11-25, see the F3 entry above; design doc
> `F3_workspace_layout.md`). **F4 is done** (2026-11-25, see the F4 entry above; design doc
> `F4_box_review.md`). **F5 is done** (2026-11-26, `F5_camera_detection_eval.md`). **F6 is done**
> (2026-11-26, see the F6 entry above; design doc `F6_six_cameras.md`). **The three.js idle-cost item
> is done** (2026-11-26, its own session, see the F6.5 entry above; no design doc). **F7 is done**
> (2026-11-27, see the F7 entry above; design doc `F7_scene_exploration.md`). **F7.5 is done**
> (2026-11-27, "evaluation you can trust" — see the F7.5 entry above; design doc
> `F7.5_trustworthy_evaluation.md`). **F8 is done** (2026-11-28, editing a 3D box in the top view —
> see the F8 entry above; design doc `F8_bev_box_edit.md`). The roadmap F3–F8 is complete; what
> comes next is decided by re-judging bundles B and C of `F7_scene_exploration.md` §13.1.
> (Before F8 this line read: Next: F8 — its design doc is written at the start of the F8
> session.
> Each large feature runs in its own session — **start from `docs/plan-feature/HANDOFF.md`**.

### Why change direction (the gap this closes)
- **The app is a read-only viewer.** A user can explore, filter and click, but leaves with no
  output and no decision made. Real AI-data tools exist to support one job (review labels, find
  model errors, curate data).
- **The page is laid out like a document, not a tool.** Rendered check (Playwright, 1440×900,
  2026-11-25): content is capped at `max-w-screen-xl`, and ObjectList + Analytics sit below the
  fold, so "click in the list → look at the 3D view" needs page scrolling.
- **Career target.** The project started from an autonomous-driving data-visualization frontend
  posting (`PROJECT_DESIGN.md` §1: AI data platform, multimodal data, 3D visualization, annotation,
  data-exploration UI). The strongest existing work against that list is F2 (measured 3D, LiDAR,
  coordinate frames), so the roadmap builds on nuScenes rather than on generic 2D (COCO) labeling.

### Identity after the roadmap
**A perception data quality tool**, nuScenes-centred. The 3D view stays the main view and the
camera image stays the supporting verification view (Immutable Rule #5).

| Pillar | Question it answers | Feature |
|---|---|---|
| Label quality | Is the human-made ground truth right? | 3D box review |
| Model quality | Does the model find what the ground truth says is there — and where/why not? | Camera detection evaluation |

The two pillars share one dataset and feed each other: fixing a wrong label makes the evaluation
more accurate; scenes where the model fails are the first place to suspect the labels.

### Sequence (provisional)

| # | Feature | What the user can do when it lands |
|---|---|---|
| F3 | No-scroll workspace layout | Work in a full-viewport, fixed-pane layout: list, 3D view and camera view visible together |
| F4 | 3D box review | Approve / reject each measured 3D box (checked against its projection on the camera image), record a reason, resume later, export the result |
| F5 | Camera detection evaluation | See TP / FP / FN for a 2D detector run on the nuScenes camera images, locate a missed object in the 3D view, read recall by distance |
| F6 | Six cameras | Review and evaluate around the whole vehicle; find which camera sees a given 3D box |
| F7 | Scene exploration | Search across many more keyframes by condition, including "scenes where the model missed something" |
| F8 (stretch) | 3D box editing in a bird's-eye view | Correct a rejected box (position / size / yaw as a rotated rectangle; height as a number) with undo/redo |

Order rationale: the layout (F3) is the surface every later feature sits on; review (F4) and
evaluation (F5) are the two pillars; F6/F7 widen the data both pillars run on; editing (F8) is the
hardest interaction and goes last.

**Tech upgrades are trigger-based, not features of their own** — measure first, change only when the
measurement justifies it, and record before/after numbers: Server Component data loading (F3
considered and deferred it — design doc decision 6: measure load time first, as a separate item); `useTransition` / `useDeferredValue` (only if
filtering measurably janks after F5); binary point clouds + lazy per-frame loading + Web Worker
parsing (becomes necessary in F7 when the frame count grows).
**F7 (2026-11-27):** lazy per-frame loading is done (points and photos per frame, scenes one by
one). Binary point clouds and Web Worker parsing were measured and NOT done: a points file is
120 KB of JSON (48 KB compressed) and parses in 0.7 ms (one frame, 5,991 points — design doc F7
§2.4); all ten scenes' boxes and predictions are 1.87 MB compressed and in memory after 2.6 s at
20 Mbps. `useDeferredValue` was tried for the all-scenes evaluation and replaced by a settle delay
(Edge_F#7 Case 8).

### Questions each plan must settle (carry into `/plan-feature`)
- **F3:** pane zones and sizes; mobile behaviour (tool layout is desktop-first — keep the stacked
  layout on narrow screens?); fix the defects found in the 2026-11-25 render (2D/3D pane height and
  frame mismatch; header says "40 detections" while ObjectList says 13 with no on-screen reason;
  unreadable hash ids in ObjectList; oversized histogram axis text; Korean hint box in an English UI).
- **F4:** shape of the review state and where it lives; persistence with no backend (IndexedDB?);
  reject-reason vocabulary; keyboard shortcuts; export format.
- **F5:**
  - **Prediction ids vs Immutable Rule #1.** A model prediction is a 2D-only object with no 3D
    counterpart and is a *different* object from the ground-truth box it matches. It needs its own
    id scheme that cannot collide with the `instance`-derived ids.
  - **How the ground-truth 2D box is derived.** nuScenes has no hand-drawn 2D boxes. Projecting the
    8 corners of a 3D box gives a loose rectangle (lower IoU across the board); tightening it with
    the LiDAR points inside the box helps but degrades for distant objects with few points.
  - **Matching rule** (IoU threshold and/or centre distance) given those loose boxes.
  - **Occlusion.** Fully hidden objects are still annotated; carry nuScenes `visibility` through the
    prep script and filter on it.
  - **Class mapping** between the detector's classes and nuScenes categories; classes the detector
    cannot output are excluded from the evaluation.
  - **Confidence returns on nuScenes frames.** Predictions carry a real score, so the confidence
    slider becomes meaningful again and must re-evaluate live at the selector level. This collides
    with F2-E, where `frameHasConfidence` is keyed on `Frame.source` (per frame): provenance now
    differs *per detection* within one frame.
  - **Honest labelling.** Derived ground-truth 2D boxes are approximations and must be presented as
    such — same spirit as Rule #6.
  - **Pipeline.** The detector runs offline in `scripts/` (as in Step 11); IoU and matching are pure
    functions in `lib/` with Vitest (Rule #3). No runtime backend.
- **F6:** data size with six images per keyframe; per-box "which camera sees it" lookup. *(Settled
  in F6: 60 photos = 8.04 MB, all preloaded for ten frames; `lib/cameras`.)*
- **F7:** how many of nuScenes-mini's keyframes (10 scenes, ~400 keyframes vs the 10 used today) to
  ship; searching on scene descriptions and per-frame counts with no backend; hosting size limits on
  Vercel; the binary / lazy-loading work above. *(Settled in F7: all 10 scenes / 404 keyframes,
  152 MB in `public/` as split files; search runs on the boxes in memory with pure functions.
  The Vercel deployment itself is still unverified.)*
- **F8:** rotated-rectangle editing interaction; undo/redo history model.

### Known limits (state them wherever results are shown)
- **Small sample.** With 10 keyframes × 1 camera, recall-by-distance has only a few boxes per
  distance bin. F5 proves the analysis works; the numbers become quotable only after F6/F7.
  **After F6 (2026-11-26):** six cameras give 531 scored labels in 60 photos and bands from 0 to
  70 m — but still ONE scene and ten moments. More photos of the same moments are not more
  evidence; quotable numbers need F7's additional scenes.
  **After F7 (2026-11-27):** 10 scenes, 404 moments, 2,424 photos, 12,018 scored labels. The numbers
  may now be quoted **as observations with their conditions** (wording rules: design doc F7 §9, and
  architecture.md "Evaluation over all scenes"). Still limits: ten scenes from eight drives; the
  three night scenes are ONE drive; one small general-purpose model without fine-tuning; 2D labels
  derived from 3D boxes. Not "the model's performance", and no cause is claimed.
- **Recall only by distance.** A false positive has no matched ground truth, hence no distance.
- **Derived 2D ground truth** is an approximation (see F5).
- **This evaluates a 2D camera detector, not 3D detection.**

### Out of scope
- Running a 3D detector (GPU-only research toolchains, multi-sweep input preparation, rotated-box
  matching).
- Backend, database, auth, multi-user roles, server-side storage. **(2026-12-08) Except the F14 replay server:** one thin server that replays a recording and stores nothing. Database, auth, multi-user roles and server-side storage stay out.
- WebGPU renderer migration; live streaming. **(2026-12-08) Streaming a RECORDED drive is F14.** Live data from a moving car stays out.
- 2D-only label types (polygons, masks, keypoints).

### Open / deferred
- **Found during F4, not part of any feature (2026-11-25):**
  - *Tech upgrade (trigger met by measurement):* three.js spends ~0.4–0.55 s of JS per second on
    shader-program bookkeeping at idle on nuScenes (production build; COCO ~0.05 s). Find which
    material / object forces the re-evaluation, fix, record before / after. Do before F7.
    **Still open after F5 (2026-11-26):** the user chose to do it in a separate session. F5 measured
    its effect as the idle baseline of every interaction (≈ 48 ms per two animation frames in
    software GL; Edge_F#5 "Measured and NOT changed").
  - ~~*Small fix:* the data loader does not check `response.ok`, so an HTTP error is reported as a
    JSON parse error.~~ **Done in F5-0** (`lib/data/fetch-json.ts`).
- **From F5 (2026-11-26):**
  - *F6:* re-check bicycle racks once six cameras are in (none is in CAM_FRONT, so F5 needed no
    rule); re-run `predict_nuscenes.py` per camera — the predictions file has one `camera` field and
    frame-keyed entries, so its format must grow a camera level.
  - *F6 / F7:* only then may the evaluation numbers be quoted (10 frames × 1 camera today).
    **F6 done: 60 photos, still one scene — wait for F7.**
  - *Possible later:* a human verdict on predictions ("this false alarm is really a missing label")
    and an export of evaluation results — would need a new review scope and UI.
- **From F6 (2026-11-26):**
  - *Before F7 (own session, user decision):* the three.js idle cost above. F6 measured that six
    cameras add no interaction latency of their own — the 3D scene is the whole baseline.
    **Done 2026-11-26 (F6.5 entry):** nuScenes idle JS 67.7 → 15.0 ms/s, draw calls 119 → 41.
  - *F7 (from F6.5):* re-measure the idle cost on the larger frames; the scene still renders every
    animation frame and draws one line object per box (`frameloop="demand"` and `instancedMesh` were
    looked at and not needed at 40 boxes).
  - *F7:* bound the photo preload (`PRELOAD_FRAMES_AHEAD` in `page.tsx`; today all ten frames =
    8 MB) and measure the memory the preloaded photos hold; the thumbnail row reuses the full
    1600×900 file, which stops being acceptable with hundreds of frames.
    **Both F7 items done 2026-11-27 (F7 entry):** idle cost re-measured on 40 and 156 boxes (no
    regression; box lines not merged — user decision); preload bounded to 3 frames ahead, 72
    photos kept; photos are 960×540 WebP; the timeline uses 192×108 thumbnails.
  - *Possible later:* a rule for labels cut off by the image edge (38% vs 68% recall; it would
    change the front camera's numbers); a 3×2 view of all six photos; the short class name
    (`classLabel`) in the object list and the 3D label, where the long name is still shown
    *(the short class name was done in F7-E)*.
- **From F7 (2026-11-27):** see the F7 entry's "Open / deferred" — deployment of 152 MB on Vercel
  unverified; merging the box lines (follow-up, only if the frame rate drops on a GPU); photos lag
  playback at 9 Mbps; what the ~1,380 "no label nearby" false alarms are; evaluation-hardening
  candidates (design doc F7 §13); the README beyond its data section is out of date.
- **COCO mode: left as it is for now.** Whether it stays as a secondary tab or is retired is decided
  after the F3 redesign shows what that tab looks like in the new layout (user decision, 2026-11-25).
  **F3 is done and COCO sits unchanged in the new layout; the user has not decided yet** (captures:
  `docs/plan-feature/assets/F3/2026-11-25_after/coco_*.jpg`).
- **Relation to earlier records:** F2's "out of scope" items *multi-camera* and *additional scenes*
  are now roadmap items (F6, F7). The COCO ground-truth-vs-prediction comparison (the data exists in
  `sample.gt_backup.json`) is superseded by F5 and remains optional.

<!-- KO (move to a localized file)
## 로드맵 — F3 이후 방향 (2026-11-25 합의) 🧭 방향만 정함, 아직 계획된 기능 없음

> **상태:** 논의로 방향만 합의했다. **아래 기능 중 구현이 계획되거나 승인된 것은 없다.** 각 기능은
> 시작할 때 `/plan-feature`를 거쳐야 하고(불변 규칙 #4), 그때 아래 표의 한 줄이 정식 항목(Goal / Scope /
> Done when / Tests / Decisions / Edge refs)으로 바뀐다. 번호는 **임시**다. 이 문서의 규칙대로 번호는
> 기능을 *시작할 때* 붙으며, 순서 변경이나 취소가 가능하다.
>
> **설계 문서:** 각 기능의 구현 전 설계는 `docs/plan-feature/F#_*.md`에 쓴다(목록:
> `docs/plan-feature/README.md`). 기능 하나에 문서 하나이며, 그 기능을 시작하기 직전에 쓴다. F3 문서가
> 있고 **F3은 구현 완료**(2026-11-25, 위 F3 항목 참고). 그 뒤 F4(2026-11-25), F5·F6·F6.5(2026-11-26),
> **F7(2026-11-27), F7.5(2026-11-27, 평가 결과를 믿을 수 있게), F8(2026-11-28, 위에서 본 화면에서 3D 박스 수정)까지
> 구현 완료**(각각 위의 항목 참고). 로드맵 F3 ~ F8이 끝났다. 다음은 `F7_scene_exploration.md` 13.1의 묶음 나와
> 묶음 다를 다시 판단해서 정한다. (F8 전에는 이렇게 적혀 있었다: 다음은 F8이며,
> 설계 문서는 F8 세션을 시작할 때 쓴다.
> 큰 기능 하나를 세션 하나에서 진행한다. **`docs/plan-feature/HANDOFF.md`부터 읽는다.**

### 방향을 바꾸는 이유
- **지금 앱은 읽기 전용 뷰어다.** 둘러보고 거르고 클릭할 수는 있지만, 사용자에게 남는 결과물이나 내린
  결정이 없다. 실제 AI 데이터 도구는 하나의 업무(라벨 검수, 모델 오류 찾기, 데이터 선별)를 위해 존재한다.
- **화면이 도구가 아니라 문서처럼 배치돼 있다.** 실제 렌더 확인(Playwright, 1440×900, 2026-11-25) 결과,
  폭이 `max-w-screen-xl`로 제한되고 ObjectList와 Analytics가 화면 아래에 있어 "목록 클릭 → 3D 확인"에
  페이지 스크롤이 필요하다.
- **목표 직무.** 이 프로젝트는 자율주행 데이터 시각화 프론트엔드 공고에서 시작했다(`PROJECT_DESIGN.md`
  §1: AI 데이터 플랫폼, 멀티모달 데이터, 3D 시각화, 어노테이션, 데이터 탐색 UI). 이 목록에 가장 잘 맞는
  기존 작업이 F2(실측 3D, LiDAR, 좌표계)이므로, 로드맵은 일반 2D(COCO) 라벨링이 아니라 nuScenes 위에 쌓는다.

### 로드맵 이후의 정체성
nuScenes 중심의 **인지 데이터 품질 도구**. 3D 뷰가 메인이고 카메라 이미지는 확인용 보조 화면이다(규칙 #5).

| 기둥 | 답하는 질문 | 기능 |
|---|---|---|
| 라벨 품질 | 사람이 만든 정답이 맞나? | 3D 박스 검수 |
| 모델 품질 | 모델이 정답에 있는 것을 찾아내나, 못 찾는다면 어디서 왜? | 카메라 탐지 평가 |

두 기둥은 같은 데이터를 쓰고 서로 이어진다. 틀린 라벨을 고치면 평가가 더 정확해지고, 모델이 많이
틀리는 장면은 라벨부터 의심해 볼 장면이다.

### 순서 (임시)

| # | 기능 | 끝나면 사용자가 할 수 있는 것 |
|---|---|---|
| F3 | 스크롤 없는 작업 화면 | 화면 전체를 쓰는 고정 배치에서 목록, 3D 뷰, 카메라 뷰를 한꺼번에 보며 작업 |
| F4 | 3D 박스 검수 | 실측 3D 박스를 카메라 이미지 위 투영과 대조해 승인/반려, 사유 기록, 이어하기, 결과 내보내기 |
| F5 | 카메라 탐지 평가 | nuScenes 카메라 이미지에 돌린 2D 탐지 모델의 맞힘/잘못 찾음/놓침 확인, 놓친 객체를 3D 뷰에서 찾기, 거리별 탐지율 보기 |
| F6 | 카메라 6대 | 차량 주변 전체를 검수·평가, 특정 3D 박스를 어느 카메라가 보는지 찾기 |
| F7 | 장면 탐색 | 훨씬 많은 키프레임을 조건으로 검색 ("모델이 놓친 객체가 있는 장면" 포함) |
| F8 (도전) | 위에서 본 화면에서 3D 박스 수정 | 반려한 박스 고치기 (위치/크기/방향은 회전된 사각형으로, 높이는 숫자로), 실행 취소 |

순서의 근거: 화면 배치(F3)는 이후 모든 기능이 올라가는 바탕이다. 검수(F4)와 평가(F5)가 두 기둥이고,
F6·F7은 두 기둥이 쓰는 데이터를 넓힌다. 수정(F8)은 인터랙션이 가장 어려워 마지막이다.

**기술 고도화는 독립 기능이 아니라 필요할 때 한다.** 먼저 측정하고, 측정 결과가 뒷받침할 때만 바꾸며,
전후 수치를 기록한다. 대상: 서버 컴포넌트 데이터 로딩(F3에서 검토 후 미룸. 설계 문서 결정 6: 로딩 시간을 먼저 재고 별도 항목으로 판단),
`useTransition` / `useDeferredValue`(F5 이후 필터링이 실제로 버벅일 때만), 포인트클라우드 바이너리 전환 +
프레임별 지연 로딩 + Web Worker 파싱(F7에서 프레임 수가 늘면 필요해짐).

### 각 계획에서 정해야 할 것 (`/plan-feature`로 가져갈 것)
- **F3:** 패널 구역과 크기. 모바일 동작(도구 배치는 데스크톱 기준, 좁은 화면은 지금처럼 세로로 쌓을지).
  2026-11-25 렌더에서 찾은 문제 수정(2D/3D 패널 높이와 테두리 불일치, 헤더는 "40 detections"인데 목록은
  13개이고 화면에 이유가 없음, 목록의 읽을 수 없는 해시 ID, 히스토그램 축 글자가 과하게 큼, 영어 UI 속
  한국어 조작 안내).
- **F4:** 검수 상태의 형태와 위치. 백엔드 없는 저장 방식(IndexedDB?). 반려 사유 목록. 단축키. 내보내기 형식.
- **F5:**
  - **예측 ID와 불변 규칙 #1.** 모델 예측은 3D 짝이 없는 2D 전용 객체이고, 짝지어진 정답 박스와도 *다른*
    객체다. `instance`에서 나온 ID와 겹칠 수 없는 별도 ID 체계가 필요하다.
  - **정답 2D 박스를 만드는 방법.** nuScenes에는 사람이 그린 2D 박스가 없다. 3D 박스의 꼭짓점 8개를
    투영하면 헐렁한 사각형이 나와 IoU가 전반적으로 낮아진다. 박스 안 LiDAR 점으로 좁히면 나아지지만 점이
    적은 먼 객체에서는 부정확해진다.
  - **짝짓기 규칙**(IoU 기준, 중심점 거리)을 그 헐렁한 박스에 맞게 정하기.
  - **가려짐.** 완전히 가려진 객체도 정답에 들어 있다. nuScenes의 `visibility`를 준비 스크립트에서 가져와 거른다.
  - **클래스 대응표.** 탐지 모델의 클래스와 nuScenes 카테고리를 맞추고, 모델이 출력할 수 없는 클래스는 평가에서 뺀다.
  - **nuScenes 프레임에 confidence가 돌아온다.** 예측에는 실제 점수가 있으므로 confidence 슬라이더가 다시
    의미를 갖고, selector 단계에서 실시간으로 재평가해야 한다. 이는 F2-E와 부딪힌다. `frameHasConfidence`는
    `Frame.source`(프레임 단위) 기준인데, 이제 한 프레임 안에서 출처가 *객체마다* 다르다.
  - **정직한 표시.** 만들어낸 정답 2D 박스는 근사치이며 그렇게 표시해야 한다(규칙 #6과 같은 태도).
  - **파이프라인.** 탐지 모델은 `scripts/`에서 오프라인으로 실행한다(Step 11과 동일). IoU와 짝짓기는
    `lib/`의 순수 함수 + Vitest(규칙 #3). 런타임 백엔드 없음.
- **F6:** 키프레임당 이미지 6장일 때의 데이터 크기. 박스별 "어느 카메라가 보는지" 조회.
- **F7:** nuScenes-mini 키프레임(장면 10개, 약 400개, 현재 사용은 10개) 중 몇 개를 넣을지. 백엔드 없이
  장면 설명과 프레임별 개수로 검색하기. Vercel 호스팅 용량 한도. 위의 바이너리·지연 로딩 작업.
  *(F7에서 정함: 장면 10개 / 프레임 404개 전부, 나눈 파일 152 MB를 `public/`에. 검색은 메모리에 있는 박스를
  순수 함수로 훑는다. Vercel 배포 자체는 아직 확인하지 못했다.)*
- **F8:** 회전된 사각형 편집 인터랙션. 실행 취소 이력 모델.

### 알려진 한계 (결과를 보여주는 곳마다 밝힐 것)
- **표본이 작다.** 키프레임 10개 × 카메라 1대에서는 거리 구간마다 박스가 몇 개뿐이다. F5는 분석이
  동작함을 보여주는 단계이고, 수치를 인용할 수 있는 건 F6/F7 이후다.
  **F7 이후(2026-11-27):** 장면 10개, 404순간, 사진 2,424장, 채점한 정답 12,018개. 이제 숫자를 **조건을 붙인 관찰**로
  인용할 수 있다(표현 방침: F7 설계 문서 9장). 남은 한계: 장면 10개는 주행 8번에서 나왔고, 밤 장면 3개는 주행 1번이다.
  추가 학습 없는 작은 범용 모델 하나, 3D 박스에서 만든 2D 정답. "모델 성능"이라 부르지 않고 원인을 주장하지 않는다.
- **거리별 지표는 탐지율(Recall)뿐이다.** 잘못 찾은 것(FP)은 짝지어진 정답이 없어 거리를 알 수 없다.
- **만들어낸 2D 정답**은 근사치다(F5 참고).
- **평가 대상은 2D 카메라 탐지 모델이며, 3D 탐지가 아니다.**

### 범위 밖
- 3D 탐지 모델 실행(GPU 전용 연구용 도구, 여러 스캔을 겹치는 입력 준비, 회전된 박스 짝짓기).
- 백엔드, DB, 인증, 다중 사용자 권한, 서버 저장.
- WebGPU 렌더러 전환, 실시간 스트리밍.
- 2D 전용 라벨 유형(폴리곤, 마스크, 키포인트).

### 미정 / 보류
- **F4에서 발견한 것 (2026-11-25):** three.js 상시 비용은 **2026-11-26 별도 세션에서 고쳤다**(위 F6.5 항목.
  nuScenes 가만히 둔 상태의 JS 초당 67.7 → 15.0ms, 그리기 호출 119 → 41). F7에서 프레임이 커지면 다시 잰다. 불러오기의 `response.ok` 미확인은 **F5-0에서 고쳤다**(`lib/data/fetch-json.ts`).
- **F5에서 넘긴 것 (2026-11-26):** F6에서 자전거 거치대를 다시 확인하고(앞 카메라에는 하나도 없어 규칙이 필요 없었다),
  예측을 카메라별로 다시 돌린다(예측 파일 형식에 카메라 단계가 필요하다). 평가 숫자는 F6 / F7 이후에만 인용한다.
  나중에 할 수 있는 것: 예측에 대한 사람의 판정과 평가 결과 내보내기.
- **F7에서 넘긴 것 (2026-11-27):** 위 F7 항목의 "남은 것" 참고. 152 MB의 Vercel 배포 미확인, 박스 선 합치기(GPU에서
  화면이 끊길 때만 하는 후속 작업), 9 Mbps에서 재생 중 사진 지연, "근처에 정답이 없는 헛짚음" 약 1,380개의 정체,
  평가를 더 단단하게 하는 후보들(F7 설계 문서 13장), 데이터 부분 외의 README가 낡았다.
- **COCO 모드는 일단 그대로 둔다.** 보조 탭으로 남길지 정리할지는 F3 재설계 후 새 배치에서 그 탭이 어떻게
  보이는지 확인한 뒤 정한다(2026-11-25 사용자 결정). **F3이 끝났고 COCO는 새 화면 안에 그대로 있다. 아직
  결정하지 않았다**(캡처: `docs/plan-feature/assets/F3/2026-11-25_after/coco_*.jpg`).
- **이전 기록과의 관계:** F2의 "범위 밖" 항목이던 *멀티 카메라*와 *추가 장면*은 이제 로드맵 항목이다(F6,
  F7). COCO 정답 vs 예측 비교(데이터는 `sample.gt_backup.json`에 있음)는 F5로 대체됐고 선택 사항으로 남는다.
-->
