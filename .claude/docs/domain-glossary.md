# AI/3D 용어집
## Point Cloud, Bounding Box, COCO 등 용어 정의

# Domain Glossary

Beginner-friendly definitions of 3D and AI terms used in this project.
Always read this before explaining a 3D/AI concept to the user.

## AI / Detection Terms

**Object Detection**
The task of locating and classifying objects in an image. Output: list of
{class, confidence, location} per detected object.

**Bounding Box (bbox)**
A rectangular box marking where an object is.
- 2D bbox: rectangle on an image, usually `[x, y, width, height]` or `[x1, y1, x2, y2]`.
- 3D bbox: box in 3D space, usually `{center, size, rotation}`.

**Confidence (score)**
How sure the model is about a detection, from 0 to 1.
Filtering by threshold (e.g., 0.5) removes low-confidence predictions.

**Class / Category**
The label of a detected object (e.g., "car", "person").

**Annotation**
Human-created label data attached to an image, used for training or evaluation.
In this project, we consume annotations as if they were detection results.

**COCO (Common Objects in Context)**
A widely-used object detection dataset and JSON format.
Structure: `images[]`, `annotations[]`, `categories[]`. **2D only.**

## 3D / Graphics Terms

**Point Cloud**
A set of 3D points `{x, y, z}` representing space. Each point may have extra
attributes like intensity or color. Real point clouds usually come from LiDAR.
In this project there are TWO kinds: **COCO frames** show an *estimated* (fake)
cloud scattered inside each estimated bbox; **nuScenes frames** show a *real*
measured LiDAR cloud (F2-B). They are distinguished internally by `Point3D.detectionId`
— estimated points carry the owning bbox's id (and follow its filter), real LiDAR
points carry none (environment, always shown).

**LiDAR**
A sensor that measures distance with laser, producing a real point cloud (it spins,
firing laser beams and timing the reflections). nuScenes frames now show the real
LiDAR_TOP cloud (F2-B); COCO has no sensor so its cloud stays estimated.

**Three.js**
A JavaScript 3D library that wraps WebGL.

**WebGL**
A browser API for GPU-accelerated 3D rendering.

**React Three Fiber (R3F)**
A React renderer for Three.js. Lets you write 3D scenes using JSX components.

**@react-three/drei**
A helper library for R3F. Provides ready-made components like `<OrbitControls />`.

**OrbitControls**
A camera controller that lets users orbit, pan, and zoom around a target point with the mouse.

**`<Html>` (drei)**
A drei helper that pins a normal HTML/CSS node to a 3D coordinate inside the
scene. Each frame it projects that 3D point to screen space and moves the DOM
node there, so a styled `div` "hangs" off a point and tracks it as the camera
orbits/zooms — like a name tag over a game character or a map pin. Bridges the
2D (HTML/React) and 3D (WebGL) worlds without drawing text as 3D geometry.
- Without `distanceFactor` it keeps a constant on-screen size (a UI label);
  with it, the node scales with 3D distance.
- It renders a DOM overlay ON TOP of the `<canvas>`, so if it captures pointer
  events it can swallow the canvas's empty-space click (`onPointerMissed`) and
  silently break deselect — use `pointer-events-none` unless the label is meant
  to be interactive. `occlude` optionally hides it when geometry is in front.
Used in F1-C for bbox info labels (class + confidence). See Edge_F#1 Case 5.

**BufferGeometry**
A Three.js class storing geometry as raw arrays (positions, colors, etc.).
Efficient for large data like point clouds.

**Per-vertex Color Attribute**
A `color` array on a `BufferGeometry` holding one RGB triple (0..1, not 0..255)
per vertex/point, uploaded to the GPU alongside `position`. Lets every point
carry its own color instead of one uniform material color. Used in F1-A to color
each point cloud point by its depth.

**Vertex Colors (material flag)**
A material setting (`vertexColors` on `pointsMaterial`) that tells WebGL to shade
each vertex by its own color attribute. The material's base `color` is then
MULTIPLIED into the per-vertex color, so it must stay white (`#ffffff`, the
multiplicative identity) for the per-vertex colors to show unchanged.

**Color Ramp**
A gradient between two (or more) colors used to encode a scalar value as color —
here, mapping a point's depth `z` to a near→far color. F1-A normalizes `z` into
`[0,1]` and linearly interpolates between a "near" and a "far" color.

**Tone Mapping**
A final image step that compresses a scene's brightness range into what a screen
can show, often with a filmic curve (e.g. ACES) that desaturates bright colors
toward white for a cinematic look. Great for photoreal scenes, bad for data viz
where you want exact colors. R3F enables ACES by default; F1-A turns it off with
`<Canvas flat>` so the depth colors render true. See Edge_F#1 Case 3.

**Domain Fitting (ramp domain)**
The input value range a ramp is normalized over. If the domain is much wider than
where the data actually lies, the data maps to a tiny slice of the ramp and the
color variation becomes invisible. F1-A fits the domain PER FRAME to that frame's
real point-z `[min, max]` instead of the estimator's theoretical `[1, 8]`, so the
gradient fills the whole ramp. See Edge_F#1 Case 1.

**Raycaster**
A Three.js helper that shoots a virtual ray from a point (e.g. the mouse on the
screen) into the 3D scene and reports which meshes it intersects, nearest first.
R3F uses it every pointer move to decide which mesh the cursor is "over". Thin
line segments are hard to hit, so this project gives each 3D bbox an invisible
full-volume mesh as the ray target (Step 5 for clicks, reused in F1-B for hover).
The raycaster tests an object's **layers and geometry, not its `visible` flag** —
so that mesh can be `visible={false}` (never drawn) and still be clicked (F6.5).
It does read `material.side`: `DoubleSide` is what lets a click register from
inside a box.

**Pointer Events (R3F)**
Mouse/touch events R3F forwards to a mesh based on the raycaster: `onClick`,
`onPointerOver` (ray enters the mesh), `onPointerOut` (ray leaves it), etc.
`event.stopPropagation()` stops the event from also reaching meshes behind the
front one — used in F1-B so only the front box highlights when boxes overlap.
F1-B's hover state hangs off the same invisible click mesh (not drawn since F6.5;
see "`visible` vs `opacity: 0`").

**Mesh**
A 3D object made of geometry (shape) + material (color/texture).

**InstancedMesh**
A mesh that renders many copies of the same geometry efficiently in one draw call.
Useful for many similar objects (e.g., 50 3D bboxes).

**Draw Call**
One "draw this object now" order sent to the GPU. Roughly one per visible object
per frame (a transparent double-sided object costs two). Each has a fixed CPU
price — set the material, set the matrices, issue the call — so the *count*
matters more than how many triangles each one draws. Read it from
`renderer.info.render.calls`. This project's nuScenes frame went 119 → 41 in F6.5.

**Shader / Shader Program**
A shader is a small program that runs on the GPU and decides where each vertex
lands and what colour each pixel gets. three.js writes one for you from the
material's settings (lit or not, fog, vertex colours, which side, …) and compiles
it once. Different settings → a different program; same settings → the same
program reused. The compile is expensive, so three.js keeps a **program cache**.

**Program Cache Key (`getParameters` / `getProgramCacheKey`)**
To find a material's program in the cache, three.js first collects every setting
that could affect the shader (`getParameters`, a long list) and joins them into
one long string (`getProgramCacheKey`). That look-up is cheap once, but it is pure
JS work on the main thread — done thousands of times per second it shows up in a
CPU profile even though no shader is ever recompiled. This was the F6.5 cost.

**`material.needsUpdate` / `material.version`**
Setting `needsUpdate = true` tells three.js "this material's settings changed —
check its program again". Internally it just adds 1 to `material.version`; the
renderer re-does the cache look-up whenever the version differs from the one it
last saw. A `version` that keeps growing while nothing on screen changes is the
sign of wasted look-ups (how F6.5 found the cause: 40 materials rose by 2 per frame).

**Two-pass Transparent Rendering (`forceSinglePass`)**
A see-through object that shows both faces must draw its far side before its
near side to blend correctly. So for a material that is `transparent` AND
`side: DoubleSide`, three.js draws the object twice — back faces, then front
faces — flipping `side` and setting `needsUpdate` each time. Two draw calls and
two program look-ups per object per frame. `forceSinglePass: true` turns this off
(one draw, both faces at once).

**`visible` vs `opacity: 0`**
Two different kinds of "invisible". `opacity: 0` (with `transparent`) is still
**drawn**: it costs draw calls and still writes depth, it just adds no colour.
`visible = false` is **not drawn at all** — but it stays in the scene graph, keeps
its transform, and can still be hit by the raycaster. A click target should be the
second kind (F6.5).

**Depth Buffer / Depth Write**
A hidden image where the GPU stores, per pixel, how far away the nearest thing
drawn so far is. A new fragment is thrown away if something nearer is already
there — that is how near objects hide far ones. Drawing an object *writes* its
depth even when its colour is fully transparent, so an `opacity: 0` box can hide
whatever is drawn after it and behind it. In this project that erased the floor
grid behind COCO boxes until F6.5.

**Frame Loop (`frameloop`)**
How often R3F redraws. The default `"always"` redraws every animation frame
(~60 times a second) whether or not anything changed; `"demand"` redraws only
when something calls `invalidate()`. This project uses the default because the
selection pulse, camera damping, the playback tween and the `<Html>` label all
need continuous frames. The price is an idle cost that scales with the scene.

**Idle Cost**
What the page spends (CPU, battery) while the user does nothing. For a 3D view it
is "the cost of one frame × 60 per second", so a small per-object waste becomes a
permanent load. Invisible on a frame-rate counter as long as each frame still
fits in 16 ms; visible in a CPU profile.

**Software GL (SwiftShader)**
WebGL drawn by the CPU instead of a graphics card. The headless Chromium used for
this project's captures runs it (`--use-angle=swiftshader`), which makes captures
identical from run to run but makes timings unlike a real GPU's. Measurements
state which one was used.

## Real-3D / Coordinate Terms (F2 — nuScenes)

Introduced for the F2 nuScenes integration. Background: `docs/learning/REAL_3D_DATASET_STUDY.md`
(private study notes, git-ignored, not in the repository).
<!-- KO (move to a localized file)
F2 nuScenes 통합 때 들어온 용어들이다. 배경: `docs/learning/REAL_3D_DATASET_STUDY.md`(개인 학습 노트, `.gitignore`에 걸려
저장소에 없다).
-->

**Ego Vehicle (에고 차량)**
The vehicle carrying all the sensors — the car doing the recording. "Ego" is Latin for "self."
In autonomous-driving datasets, every other object's position is expressed *relative to the ego
vehicle* (see Ego Frame below). In this project the ego is always at the origin (0, 0, 0) of
the 3D viewer; other boxes appear at their measured distance and direction from it.
Distinct from the ego *frame* (which is the coordinate system): the ego vehicle is the physical
thing; the ego frame is the mathematical abstraction anchored to it.

**Coordinate Frame (좌표계)**
An agreed origin `(0,0,0)` and axis directions for measuring positions. The SAME real
point gets DIFFERENT numbers in different frames. A "transform" is the rule that converts
coordinates from one frame to another. Analogy: "2 m to my right" vs "2 m to my friend's
left" describe one outlet with different numbers.

**Global / Ego / Sensor Frame**
The three frames nuScenes uses. **Global** = fixed to the world/map. **Ego** = fixed to the
car (car at origin). **Sensor** = fixed to one device (a camera or the LiDAR). nuScenes
annotations live in the **global** frame, so rendering relative to the car needs a
`global → ego` transform (and `ego → sensor` to involve a specific camera/LiDAR).

**Calibration**
Knowing where each sensor sits and how it is oriented relative to the car, expressed as
transform matrices. Lets you convert a point from one sensor's frame to another's (or to the
car). In nuScenes this is split across `ego_pose` and `calibrated_sensor`.

**ego_pose**
A nuScenes record giving the car's position + orientation in the **global** frame at one
timestamp. Because the car moves, ego_pose differs every frame. Used for `global ↔ ego`.

**calibrated_sensor**
A nuScenes record giving a sensor's fixed position + orientation relative to the **car**,
plus (for cameras) the `intrinsic` matrix. Used for `ego ↔ sensor` and projection.

**Quaternion**
A 4-number `[x, y, z, w]` representation of a 3D rotation ("rotation axis + how much"). Used
instead of 3 Euler angles because angles suffer gimbal lock, order-dependence, and ugly
interpolation. Three.js is quaternion-native (`mesh.quaternion.set(x,y,z,w)`), and nuScenes
stores box orientation this way. A KITTI single yaw angle converts to a quaternion in one line.
Stored in this project as the optional `Detection3D.bbox3D.rotation`.

**Camera Intrinsics (intrinsic matrix, K)**
A 3×3 matrix describing a camera's lens (focal length, image centre). The final step that turns
a 3D point already in the camera's frame into a 2D pixel.

**Extrinsics**
The position + orientation of a camera relative to the world/car (the transform INTO the camera
frame). Intrinsics then map that to pixels. Extrinsics + intrinsics together = full projection.

**Projection (3D → 2D)**
Computing where a 3D point lands as a pixel on a camera image: transform the point into the
camera frame (extrinsics), then apply the intrinsic matrix and divide by depth. F2 projects each
3D bbox to get a 2D box, because nuScenes provides no 2D boxes — this is how the 2D↔3D sync
signature is preserved on nuScenes data. A point is "in front of" the camera when its
camera-frame depth (z) is positive; points behind (z ≤ 0) project to garbage and are culled.

**AABB (Axis-Aligned Bounding Box)**
The smallest upright (un-rotated) rectangle that contains a set of points — here, the min/max of
the eight projected 3D-box corners. F2 uses an AABB for the projected 2D box because our
`Detection2D.bbox {x, y, width, height}` is axis-aligned by definition, so it drops straight into
the existing SVG overlay. A tightly-rotated object is enclosed a little loosely, but selection and
2D↔3D sync are unaffected. (An *oriented* 2D box would need a different, 4-corner type.)

**Handedness (right-handed coordinate frame)**
Whether a frame's axes follow the right-hand rule (x × y = z). A transform with matrix determinant
+1 is a pure rotation and preserves handedness; a determinant of −1 mirrors it. The nuScenes→Three.js
axis flip is deliberately det = +1 so box orientations / quaternions are not accidentally mirrored.

**Prepped JSON (offline prep contract)**
The compact static JSON our offline build-time script (F2) emits from nuScenes-mini's relational
tables. It carries RAW nuScenes-native values (quaternion `[w,x,y,z]`, size `[w,l,h]`, GLOBAL-frame
boxes, `ego_pose`, `calibrated_sensor` + intrinsic, `instance` token) and does NO coordinate math —
all transforms live in `lib/` and are unit-tested (Immutable Rule #3). It is the contract the script
must satisfy; the browser parses it like COCO. Schema: `lib/nuscenes/types.ts`.

**track id / instance token**
A stable id for the SAME physical object across frames of a sequence. nuScenes' `instance` token
provides it. It is what lets `selectedObjectId` survive a frame change (F2-C) and makes [[autoplay]]
show real motion — COCO has no such cross-frame identity.

**autoplay** *(F2-C)*
Stepping through a frame sequence on a timer so the scene "plays" like a video. Here it advances the
selected keyframe every `AUTOPLAY_INTERVAL_MS = 500` ms (≈ nuScenes' real ~2 Hz keyframe cadence) and
loops at the end. The *which-frame-next* decision is the pure `nextFrameIndex` in `lib/sequence`; the
React `setInterval` only owns the timing. Meaningful only with a **track id** (so the same object is
seen moving) — wired for nuScenes, hidden on COCO (independent frames → a slideshow, not motion).

**tween / lerp / slerp** *(F2-C snap → F2-D-2 shipped)*
*Tween* (in-be**tween**ing) = generating smooth intermediate frames between two keyframes so motion
looks continuous instead of snapping. *lerp* (linear interpolation) blends two positions: `a + (b−a)·t`
for `t ∈ [0,1]`. *slerp* (spherical linear interpolation) is the rotation equivalent — it interpolates
between two **quaternions** along the shortest arc at constant angular speed (a plain lerp of
quaternions would distort orientation). F2-C shipped **snap**; **F2-D-2** adds the box tween: during
autoplay each box lerps its center + slerps its rotation between consecutive keyframes (pure
`lerpVec3`/`slerpQuat` in `lib/geometry/interpolation.ts`), paced by a `useFrame` clock advancing
`t ∈ [0,1]` over `AUTOPLAY_INTERVAL_MS`. **Honesty (Rule #6):** an interpolated in-between pose is NOT
a measurement, so the tween runs ONLY while playing — paused / scrubbing shows the exact measured
keyframe. The LiDAR cloud stays per-keyframe (box-smooth / points-snap dissonance, accepted). See
Edge_F#2 Case 8.

**Camera Follow (look-at target tracking)** *(F2-D-1)*
An opt-in 3D-viewer camera mode that keeps the SELECTED object centered as it moves across keyframes.
[[OrbitControls]] orbits the camera around a `target` (its look-at pivot); follow mode just moves that
pivot to the selected box's current center each frame, so the camera stays 3rd-person and
user-orbitable (the camera POSITION is unchanged — only the aim point tracks; this is NOT a
first-person / dashcam view). The pure lookup is `selectFollowTarget(detections3D, selectedId)` →
center | null; `null` (nothing selected, or the object isn't in this frame) falls back to the fixed
overview framing, so follow never aims at empty space. The default + fallback is the F2-C fixed camera.
Uses a [[track id / instance token]] indirectly (it follows whatever `selectedObjectId` points at,
which on nuScenes is a stable instance). See Edge_F#2 Case 7.

**nuScenes**
A modern (2019) autonomous-driving dataset: 360° cameras + LiDAR + radar, 3D annotations in the
global frame, organized as a relational token graph (`sample`, `sample_data`, `ego_pose`,
`calibrated_sensor`, `sample_annotation`, `instance`, `category`). Real measured 3D — the F2
upgrade from COCO's estimated 3D. **3D-only** (no 2D boxes; we project) and large (we use the
**mini** split, a few keyframes, prepped offline into static JSON).

**`.pcd.bin` (LiDAR sweep file)** *(F2-B)*
nuScenes stores each LiDAR sweep as a header-less binary blob: point after point, each point being
**5 `float32`** = `x, y, z, intensity, ring` (20 bytes/point, little-endian). A full sweep is ~34k
points. Decoding needs only Python's stdlib `struct` (unpack `'<fffff'` in a loop) — no numpy or
nuscenes-devkit. We keep `x, y, z` and drop intensity/ring. The points are in the LiDAR **sensor
frame** and must be transformed to align with the boxes (see Global / Ego / Sensor Frame,
`sensorToGlobal`).

**Decimation (point-cloud downsampling)** *(F2-B)*
Reducing a point cloud's size by keeping a representative subset. A 34k-point sweep × 10 frames is too
big/heavy to ship and draw, so the offline prep decimates each sweep to ~6.5k points. Decimation is
**subsampling, not a coordinate transform**, so doing it in the prep script does not violate Immutable
Rule #3 (the actual alignment math stays in `lib/`). Methods include uniform-random (simple, but
density follows the raw cloud — clumpy near the sensor) and voxel grid (even spatial density).

**Voxel Grid Downsampling** *(F2-B)*
A decimation method: overlay a 3D grid of cubic cells ("voxels", e.g. 0.6 m per side) and keep at most
one point per cell. This spreads the kept points evenly through space — near and far regions end up at
similar density — which reads cleaner than uniform-random sampling (where the already-dense near-sensor
returns stay dense). The cell size trades density for count: bigger cells → fewer, more-spread points.
A LiDAR sweep is spatially spread, so a fairly coarse 0.6 m voxel is what lands ~6.5k points.

## Camera Model Terms

**Pinhole Camera Model (핀홀 카메라 모델)**
The standard mathematical model of how a camera captures 3D space onto a 2D image. Imagine a
box with a single tiny hole (the "pinhole") in one wall: light from every point in the scene
travels through that hole and lands on the opposite wall, forming an image.

Key behaviors that matter for this project:
- **Distance → size**: an object twice as far away appears half as tall in the image.
  (A car at 10 m fills more of the frame than the same car at 30 m.)
- **FOV boundary**: anything outside the camera's angular cone is not captured at all —
  even a 1 m-tall sign *right beside* the car is invisible if it's outside the FOV angle.
- **Behind the camera**: objects with a negative depth (behind the pinhole) project to garbage
  and are culled. `projectCornersToBbox` in this project guards this case.
Real cameras use lenses (not a literal pinhole), but the same projection math applies once lens
distortion is corrected. The **intrinsic matrix K** encodes the pinhole parameters (focal
length, image centre). See also: Camera Intrinsics, Projection.

**Field of View (FOV, 시야각)**
The angular cone of the world a camera can capture. nuScenes CAM_FRONT is approximately 70°
horizontal. A physical object *inside* that cone is visible in the 2D image; one *outside* it
is invisible even if it is directly adjacent to the ego vehicle.
Consequence for this project: a 3D-measured box may have no 2D projection (it is outside the
70° FOV), so the 2D viewer shows nothing for that object while the 3D viewer still renders its
box. The `Selected` panel shows "—" for the 2D bbox row in this case (Edge_F#2 Case 1).

**Chase Cam (체이스 캠, 3인칭 추격 시점)**
The 3D viewer's default camera perspective: the Three.js camera is placed *behind and above*
the ego vehicle's box cloud, looking forward and downward at the scene — identical to the
"follow cam" used in car-racing video games. Computed by `frameBoxesForCamera`
(`lib/geometry/camera-framing.ts`): the camera sits at `cloud_centre + back + up`, where
`back` and `up` scale with the cloud's horizontal spread so the whole scene fits in view.

This is fundamentally different from the 2D camera (which is mounted on the ego, looking
horizontally forward at ~eye level). Because of that difference, the *same ego-relative
position* looks very different in the two views:

```
2D view (front camera):       3D view (chase cam):
┌──────────────────────┐      👁 (behind + above)
│  namu  [🚗]  namu    │        ╲
│    (car fills image) │         ╲
└──────────────────────┘     ─────[ego]──[🚗]─────
  car appears LARGE             car appears SMALL
```

This visual discrepancy is expected and is not a bug. The coordinate data is identical in both
views; only the camera vantage point differs.

## State Management Terms

**Zustand**
A small, simple state management library for React. Hook-based, no boilerplate.

**Single Source of Truth**
The principle that one piece of data lives in exactly one place.
In this project: `selectedObjectId` is the only place object selection state lives.

**persist (Zustand middleware, 저장)** *(F4)*
An add-on that saves a store's state to browser storage and reads it back later, so data survives a
reload. Analogy: an auto-save slot in a game. Here only `review-store` is persisted (key
`ai-detection-viewer.review` in localStorage); the viewer store (selection, filters) is not.

**localStorage**
A small key → text store every browser gives each site (about 5 MB, kept until cleared, shared by
all tabs of the site, synchronous). Enough for review records (~150 bytes each). It can be blocked or
full — the app then shows "Not saved" and keeps working (Edge_F#4 Cases 2, 7).

**Hydration / hydration mismatch (하이드레이션 불일치)** *(F4)*
Next.js first sends HTML rendered on the server, then React "hydrates" it in the browser by rendering
again and attaching to that HTML. If the browser's first render differs from the server's (e.g.
because it already read saved data the server could not see) React reports a mismatch. F4 avoids it
by loading saved reviews only AFTER the first render (`skipHydration` + `persist.rehydrate()` in an
effect), so both first renders start from the same empty state.

**`storage` event (탭 간 동기화)** *(F4)*
The browser tells every OTHER tab of a site when one tab writes to localStorage. The page listens for
it and re-reads the reviews, so two open tabs cannot overwrite each other's work (Edge_F#4 Case 4).

## Project-Specific Terms

**Estimated 3D**
3D coordinates inferred from 2D bbox data, not from real depth sensors.
This is the core simplification of this portfolio project.

**Frame**
A single unit of data: one image + its 2D detections + estimated 3D detections + estimated point cloud.

**2D ↔ 3D Synchronization**
When the user selects an object in the 2D view, the same object highlights in the 3D view,
and vice versa. Implemented via shared `selectedObjectId`.

**In camera (카메라에 보임)** *(F3)*
A 3D box is "in camera" when it has a 2D projection in the camera image — i.e. a `detections2D`
entry with the same id (Immutable Rule #1). Boxes beside or behind the front camera are outside its
[[Field of View (FOV, 시야각)]] and have no projection (Edge_F#2 Case 1). Since F3 the object list
shows every 3D box and marks this with a camera icon (dim and struck through = not in camera); the
list header reads e.g. "13 in camera" out of 40. Analogy: everything the car's LiDAR "felt" around it
vs. what the single front photo happens to show.

**Distance from ego (자차와의 거리)** *(F3 list column; F2-A filter)*
How far a box's centre is from the [[Ego Vehicle (에고 차량)]], in metres: `|center|` in the ego
frame (`detectionDistance` in `lib/selectors/distance-filter.ts`). Real metres only on measured
(nuScenes) frames; on COCO the 3D position is estimated, so the value is not shown (Rule #6). The
distance slider and the list's "22 m" column use the same function.

**Display id (short id)** *(F3)*
The first 6 characters of a long id, shown in the object list instead of the 32-character nuScenes
[[track id / instance token]] (`displayId` in `lib/ui/display-id.ts`). Display only — the real id is
unchanged (Rule #1) and appears in the row tooltip and the details panel. Because the token is a
track id, the same short id means the same object across frames ("`ca5b3c` is that car again").

**Letterbox / Pillarbox (빈 띠)**
The empty bands that appear when a picture is fitted inside a box of a different shape without
stretching it: bands above/below = letterbox, bands left/right = pillarbox. The camera cell is 4:3 on
COCO, so a portrait COCO photo gets pillar-boxed. Clicking a band deselects (Edge_#9.5 Case B).

**Workspace layout (작업 화면 배치)** *(F3)*
The no-scroll, full-viewport layout introduced in F3 (`components/workspace/WorkspaceShell.tsx`):
fixed zones (top bar, filter bar, list, 3D, camera, details, timeline) whose sizes are decided by the
shell, with only the list and details panels scrolling inside. Real data-labelling tools are laid out
this way so the user never scrolls away from the view they are checking.

## Review Terms (F4 — 3D box review)

**Review / QA of labels (라벨 검수)** *(F4)*
Checking that human-made annotations are right before they are used to train or score a model.
Analogy from the F5 hand-off: the photo is the exam question, the model's prediction the answer
sheet, the annotation the answer key — reviewing is proofreading the answer key. Tools such as CVAT
and Label Studio have a review stage for this.

**Verdict (판정)** *(F4)*
The reviewer's decision on one box: `approved` (right), `rejected` (wrong — with reasons) or `unsure`
(looked at it, but this view cannot settle it). A box with no verdict is "not reviewed", which is not
a verdict. `unsure` counts as reviewed and is kept apart so it can be revisited with more cameras (F6).

**Reject reason (반려 사유)** *(F4)*
Why a box is wrong: wrong class / size / position / heading, not an object, other. Several can apply
to one box. The codes (`wrong_size` …) are what is stored and exported; number keys 1–6 toggle them.

**Review unit / review key (검수 단위)** *(F4)*
One box in one frame. The object id ([[track id / instance token]]) is the same in every frame, but
each frame's box is drawn separately — frame 3 can be right and frame 7 wrong — so a review is
identified by the pair (frame id, object id). The dataset's own per-box id (`sample_annotation.token`)
travels along as `annotationToken` in exports.

**Review queue (대기열)** *(F4)*
The boxes to go through, in order: the object list's order restricted to the boxes that pass the
filters. `J` / `K` walk it; after Approve or Unsure the selection moves to the next box in it that has
no verdict. Three orders: scene order, fewest LiDAR points first, in camera first.

**LiDAR point count (`num_lidar_pts`, 박스 안 LiDAR 점 개수)** *(F4)*
How many LiDAR points fell inside a box, as counted by nuScenes on the original sweep of that frame
(NOT on the thinned cloud this app draws). 0 does not mean the box is wrong: annotators carry a box
through frames where the sensor barely saw the object. It means the box cannot be confirmed from the
points — "weak evidence" (≤ 4 points here) — so it is worth looking at first. Of the 583 sample boxes,
72 have 0 points and 164 have 1–4.

**Visibility (nuScenes, 가려짐 단계)** *(F4)*
nuScenes' record of how much of an object is visible, in four bins: 0–40 %, 40–60 %, 60–80 %,
80–100 %. Per the nuScenes schema it is "the fraction of annotation visible in all 6 images" — across
the six cameras together, not the one camera this app shows. F5 uses it to leave hidden objects out
of the evaluation ([[Not scored / ignore (채점 제외)]]).

**Projected 3D box (투영한 3D 박스)** *(F4)*
The 3D box drawn onto the photo: its 8 corners are each projected to a pixel
([[Projection (3D→2D, 투영)]]) and joined by the box's 12 edges, with the front (heading) face marked.
Unlike the bounding rectangle used before ([[Projected 2D box (AABB of corners)]]) it shows whether
the box's depth and orientation fit the object. Drawn in the camera cell's zoom view.

**Camera zoom (카메라 확대)** *(F4)*
The camera cell cropped to the area around the selected box (`zoomRegion`), because a distant object
is only ~14×24 px in the full view. The crop keeps the photo's aspect ratio. It enlarges, it does not
sharpen: the source photo is 1600×900.

**Practice set / practice mode (연습용 데이터)** *(F4)*
The real scene with a few boxes deliberately made wrong (about 10 % per frame: moved, resized, turned,
or given another class), so that a reviewer — and the tool — can be tested against a known answer key.
Built in memory from the original data each time; the file is never changed, the screen always says
"Practice · labels modified", and practice verdicts are stored separately.

**Seed (시드)** *(F4)*
The starting number of a pseudo-random generator. The same seed always produces the same sequence, so
"random" choices become repeatable — the practice set changes the same boxes in the same way every
time (seed 42), which makes it testable.

**Found / Missed / False alarm (찾음 / 놓침 / 헛짚음)** *(F4)*
How a practice review is scored: a planted error the reviewer rejected is *found*; one the reviewer
approved is *missed*; a rejected box that was not planted is a *false alarm*. Same structure as scoring
a detector in F5: true positive / false negative / false positive.

**IME / input method (입력기)** *(F4)*
The system component that turns key presses into non-Latin text (e.g. Hangul). While it is active the
same physical key reports a different character (`key: "ㅁ"` instead of `"a"`), so shortcuts fall back
to the physical key position (`code: "KeyA"`) — Edge_F#4 Case 5.

## Evaluation Terms (F5 — camera detection evaluation)

The running analogy is **marking an exam**: the photo is the question, the model's boxes are the
student's answers, the dataset's boxes are the answer key. (F4's practice mode marked the *reviewer*
the same way — found / missed / false alarm.)

**Prediction (예측, 모델 박스)** *(F5)*
A box the model drew on a photo: a class, a 2D rectangle and a score. It has **no depth** — it is a
shape on the image, not a place in the world — so this app never draws one in the 3D view. Kept as
its own type (`Prediction2D`) and in its own file (`predictions.json`), apart from the labels.

**Label / ground truth (정답, 라벨)** *(F5)*
What the dataset says is there: the human-made annotation the model is scored against. On nuScenes a
label is a 3D box; on the photo it appears as the rectangle around the box's 8 projected corners
([[Projected 2D box (AABB of corners)]]). That rectangle is **approximate** — looser than the object,
because a 3D box seen at an angle has a bigger outline than the thing inside it. nuScenes has no
hand-drawn 2D boxes.

**Score (점수, model confidence)** *(F5)*
The model's own 0–1 estimate of how sure it is about one prediction (0.9 "almost certain", 0.1 "a
guess"). Only predictions have one. A label's `confidence: 1.0` in this codebase is a placeholder to
fill the type and is never shown ([[Confidence (score)]], F2-E).

**Min score / score threshold (최소 점수, 점수 기준)** *(F5)*
The cut-off below which a prediction is treated as if the model had not made it — the slider in
evaluate mode. Raising it keeps only confident answers: fewer false alarms, more misses. Lowering it
does the opposite. Default 0.25 (YOLO's own default). The file holds predictions down to 0.05, so the
slider has nothing more to add below that.

**IoU — Intersection over Union (겹친 정도)** *(F5)*
How much two rectangles overlap: the area they share divided by the area they cover together. Two
sheets of paper laid on each other — "overlapping part ÷ total covered part". 0 = apart, 1 =
identical. Benchmarks usually require 0.5; this app uses **0.3** because its labels are loose
projections (a correct detection of a pedestrian overlaps its label by only about 0.5 here).

**Matching (짝짓기)** *(F5)*
Deciding which prediction answers which label. The standard greedy rule: go through the predictions
from the highest score down; each takes the still-free label **of its class** that it overlaps most,
and the pair counts if the IoU reaches the threshold. A label can be taken once, so a second box on
the same object is left over.

**Found / true positive, TP (찾음)** *(F5)*
A label that a prediction of the same class matched. A right answer.

**Missed / false negative, FN (놓침)** *(F5)*
A label nothing matched. An answer the student did not write. The panel shows the closest model box
and the one fact that kept it from counting (another class, a score under the minimum, too little
overlap, already matched to another label).

**False alarm / false positive, FP (헛짚음)** *(F5)*
A prediction with no label of its class under it. An answer that is not in the answer key. **Not
always the model's mistake**: of the 13 in the sample, 3 look like real cars whose label was already
matched by a stronger box, and 3 are motorcycles the model called a person or a car (each of those
also counts once as a miss).

**Precision (정밀도)** *(F5)*
Of what the model reported, how much was right: found ÷ (found + false alarms). "How far can I trust
a box the model draws?"

**Recall (재현율, 탐지율)** *(F5)*
Of what was there, how much the model found: found ÷ (found + missed). "How much does it overlook?"
Precision and recall pull against each other — that trade is what the score slider shows.

**Not scored / ignore (채점 제외)** *(F5)*
A label left out of the score either way: finding it earns nothing, missing it costs nothing, and a
box drawn on it is not a false alarm. Used here for objects less than 40 % visible ([[Visibility
(nuScenes, 가려짐 단계)]]) — the model found 3 of 26 such objects, which says more about the occlusion
than about the model. Benchmarks call these "ignore" or "don't care" regions.

**Not evaluated (평가하지 않음)** *(F5)*
A 3D box that takes no part at all: outside the camera image (about two thirds of the boxes, with one
camera), or of a class the model cannot name. Different from *not scored*, which is a label in the
photo. Both are grey in the 3D view.

**Recall by distance (거리별 탐지율)** *(F5)*
Recall computed separately for labels 10–20 m, 20–30 m, … from the car. Possible only because every
label is a measured 3D box with a real distance — a 2D-only dataset such as COCO cannot give it.
There is no "precision by distance": a false alarm has no label, hence no distance.

**NMS — non-maximum suppression** *(F5)*
The step inside a detector that removes its own duplicate boxes on one object. Done by the model
before the app sees anything (`nmsIou: 0.7` in the predictions file); mentioned because a crowd can
still leave two overlapping boxes, one of which becomes a false alarm.

**Sample size (표본 수)** *(F5)*
How many things a percentage was computed from. "0 % of 40" and "0 % of 2" are different findings, so
every percentage in the panel has its counts beside it. The whole evaluation is 10 frames of one
scene from one camera: it shows that the analysis works, not how good the model is.

## Multi-Camera Terms (F6 — six cameras)

The running picture: **six cameras on the roof of the car, facing outward in a ring** — as if one
person turned on the spot and took six photos. (Added with the F6 design doc, 2026-11-26; checked
against the implementation at the end of F6.)

**Camera channel (카메라 이름)** *(F6)*
Which way a camera faces. nuScenes names six: `CAM_FRONT`, `CAM_FRONT_LEFT`, `CAM_FRONT_RIGHT`,
`CAM_BACK`, `CAM_BACK_LEFT`, `CAM_BACK_RIGHT`. The UI shortens them to F, FL, FR, B, BL, BR. Every
camera takes a 1600×900 photo at each keyframe, so one frame has six photos.

**Camera rig (카메라 묶음, 리그)** *(F6)*
All the cameras fixed on one vehicle, taken together. "Seen by the rig" = seen by at least one of
them.

**Calibration (보정값)** *(F6)*
The numbers that say where a camera sits on the car, which way it points ([[Extrinsics]]) and what
its lens does ([[Camera Intrinsics (intrinsic matrix, K)]]). Each camera has its own; without them a
3D box cannot be drawn in the right place on that camera's photo. In nuScenes they are the
`calibrated_sensor` record, constant over a drive.

**Field of view, FOV (시야)** *(F6)*
The angle a camera takes in at once — the cone of a torch beam. Five of the nuScenes cameras are
alike; **CAM_BACK has a wider lens** (smaller focal length: 809 vs about 1260 px), so it sees more
to the sides and draws the same object about 1.56× smaller.

**Field-of-view overlap (시야 겹침)** *(F6)*
The strip of the world two neighbouring cameras both see. An object there appears in two photos. In
the sample, 140 of 583 boxes are seen by two cameras and 443 by one; none is seen by no camera.
Always neighbouring pairs (e.g. FRONT_RIGHT + BACK_RIGHT).

**Seen by a camera (보는 카메라)** *(F6)*
A camera "sees" a 3D box when the box, projected into that camera's photo, leaves a rectangle
inside the image ([[Projected 2D box (AABB of corners)]]). The same rule as before F6, applied per
camera. The 2D boxes of one object in different photos all share the object's id (Immutable Rule
#1) — one object, several views.

**Per-camera ego pose (카메라별 차 위치)** *(F6)*
The six cameras do not fire at the same instant (up to 35 ms apart in the sample; the car moves
3–17 cm in between), so nuScenes stores the car's position ([[ego_pose]]) separately for every
photo. Projecting a box into a photo with *that photo's* ego pose puts it where the camera actually
saw it; reusing the front camera's pose shifts the rectangle by a median of 2.8 px and up to 41 px.

**Per-photo scoring (사진 단위 채점)** *(F6)*
Scoring each photo on its own and adding the results. A 2D detector looks at one photo at a time
and does not know what the next camera sees, so one photo is one exam sheet. An object seen by two
cameras is therefore two questions — it can be found in one photo and missed in the other (usually
the photo where it is cut off by the image edge).

**Found by any camera (어느 카메라에서든 찾음)** *(F6)*
The per-OBJECT summary of per-photo results: an object counts as found if at least one camera's
photo found it. Used for the colour of a 3D box (one box, one colour), not for precision / recall.

**Bicycle rack rule / group region (자전거 거치대 규칙, 묶음 정답)** *(F6)*
nuScenes labels a bike rack as ONE box (`static_object.bicycle_rack`); the bikes parked in it get
no boxes of their own. A detector that correctly finds those bikes would be charged a false alarm
for each. The rule: a bicycle / motorcycle prediction whose centre lies inside a rack's rectangle is
neither right nor wrong — the same idea as [[Not scored / ignore (채점 제외)]], for a region instead
of an object. The official nuScenes detection evaluation filters such boxes too (by centre).

**Image-edge truncation (사진 가장자리에 잘림)** *(F6)*
An object only partly inside a photo because it sits at the border of the camera's view. Detectors
find such objects much less often (in the sample: 38 % when under half of the box is inside the
photo, 68 % when all of it is). With six cameras the neighbouring camera often sees the whole object.

**Best view (가장 잘 보이는 카메라)** *(F6)*
Of the cameras that see an object, the one whose photo contains the largest share of its projected
box (then the one where it is larger). The photo the app switches to when the object is selected,
and the camera named first in the list tag ("B+") and the evidence line ("Seen by B · BR").

**Active camera (지금 보는 카메라)** *(F6)*
The camera whose photo the large camera image shows. A view setting — it follows from the selected
object and can be overridden with a thumbnail click or `[` / `]`; it is NOT a second selection
(Immutable Rule #2).

**Photo (사진) vs frame (프레임)** *(F6)*
A frame is one moment (a keyframe); with six cameras it has six photos. Evaluation counts per
photo; review counts per box of a frame. "60 photos" in the sample are 10 frames × 6 cameras — ten
moments, not sixty.

**Preloading (미리 받기)** *(F6)*
Fetching photos before they are needed, so a frame switch or playback shows them at once. One frame
is six photos (about 0.8 MB); playback advances every 0.5 s.

---

## Scene Terms (F7 — scene exploration)

**Scene (장면)** *(F7)*
One continuous clip of driving in nuScenes, about 20 seconds long. A scene has about 40
[[Keyframe (키프레임)]]s (2 per second). nuScenes-mini has 10 scenes (404 keyframes). The app opens
one scene at a time; the timeline shows that scene's frames.

**Keyframe (키프레임)** *(F7)*
A moment for which nuScenes provides hand-checked 3D boxes: 2 per second. The sensors record much
faster (cameras 12 photos per second, LiDAR 20 sweeps), but only keyframes are annotated. Every
"frame" in this app is a keyframe.

**Log / drive (주행 기록, 주행)** *(F7)*
One recording session of the car: one day, one place, one vehicle. Several scenes can be cut from
the same log. Scenes of one log are NOT independent samples — the same streets, light and weather.
In nuScenes-mini the three night scenes come from a single log (one evening in Holland Village),
the seven day scenes from seven different logs. So "night" in this data means "one drive", and the
independent units are 8 drives, not 10 scenes or 404 frames.

**Independent sample (독립 표본)** *(F7)*
A measurement that does not repeat information another measurement already gave. Frames 0.5 s
apart show mostly the same objects (an object appears in 20 frames on average here), so 404 frames
are far fewer than 404 independent looks at a detector. A number built on few independent samples
can be stated as "observed here", not as a general property of the model.

**Scene catalog (목차 파일, `scenes.json`)** *(F7)*
The small file the app fetches first: every scene's name, description, drive, frame and box counts,
and where its own files are. It holds no boxes. From it the app builds the scene picker and knows
which files to fetch next.

**Frames file (`frames.json`)** *(F7)*
One per scene: the boxes and the camera calibration of every frame of that scene — everything
except the LiDAR points and the photos. All ten together are about 7.5 MB (1.3 MB compressed), so
the app can hold every scene's boxes in memory and search them directly.

**Points file (점 파일)** *(F7)*
One per frame: that frame's LiDAR points plus the calibration needed to align them to the boxes.
Fetched when the frame is opened. Points are about 85 % of the data, which is why they are not
shipped together with the boxes.

**Lazy loading (지연 로딩, 나눠 받기)** *(F7)*
Fetching a piece of data only when it is needed, instead of everything up front. Here: the catalog
first, then the open scene's frames file, then the points and photos of the frame on screen.
The opposite, "eager", is what the app did with ten frames (one file with everything).

**Reduced photo vs original (줄인 사진, 원본)** *(F7)*
The photos the app shows are 960×540 WebP copies of the 1600×900 originals (about a quarter of the
bytes). Box coordinates, camera intrinsics and model predictions stay in ORIGINAL pixels; the viewer
stretches the smaller file onto that coordinate system, so boxes land in the right place. The
detector was run on the originals, not on the copies.

**WebP** *(F7)*
An image file format that is smaller than JPEG at similar quality (about 40 % smaller in this
project's measurement). Every current browser reads it.

**Thumbnail (썸네일, 작은 사진)** *(F7)*
A 192×108 copy of a frame's front-camera photo (about 3 KB), used where many frames are shown at
once (timeline preview, search results) so that the full photos need not be fetched.

**Camera plane / behind the camera (카메라 평면, 카메라 뒤)** *(F7)*
The flat surface through the camera, at right angles to the direction it looks. A point behind it
cannot be projected into the photo. A large object right beside the car can have some corners in
front of the plane and some behind; the app then makes NO 2D label for it in that photo (77 such
cases in the 404 frames, 10 objects). Such a box is neither found nor missed there, and a model box
on it counts as a false alarm — a known limit, not yet changed.

**Explore mode (탐색 모드)** *(F7)*
The third way of working in the nuScenes workspace, next to Review and Evaluate. It answers "where
in the data is …?": conditions go in, the frames that meet them come out — from every scene, not
only the one on screen. It changes nothing: no verdicts, no scores.

**Search condition (검색 조건)** *(F7)*
One question asked of a frame, of the form "how many X are there — at least N?". For example
"pedestrians within 20 m ≥ 5". A condition measures ONE number on a frame and compares it with a
minimum; the same function also names the boxes it counted, which is why the number in the result
list, the number in the panel and the boxes left coloured in 3D always agree. Several conditions are
combined with AND (a frame must meet all of them).

**Hit (검색 결과 한 건)** *(F7)*
A frame that meets every condition: its scene, its position in that scene, and the value of each
condition there. J / K step through the hits, across scenes.

**Preset (프리셋, 미리 만든 조건)** *(F7)*
A ready-made set of conditions behind one button ("Crowded", "Night", "Model missed ≥ 15" …), so a
useful search is one click away and shows what conditions look like.

**False alarm with no label nearby ("Unlabelled?")** *(F7)*
A model box that matched no label AND does not overlap any label of any class. Two very different
things end up here: the model seeing something that is not there, and the model correctly seeing an
object that nuScenes did not label (labels in a photo are made from 3D boxes, and not everything has
one). The app cannot tell which — hence the question mark. 1,452 of the 3,514 false alarms in the
404 frames (41 %) are of this kind. A few dozen are explained by known limits (design doc F7 §2.7);
for the remaining ~1,380 nobody has counted how many are real objects.

**Scrubber (눈금 막대 타임라인)** *(F7)*
A timeline that shows each frame as a narrow cell with a bar instead of a picture. 41 frames fit in
one row without scrolling; the bar's height is the number of boxes and its colour depends on the
mode (review progress, missed labels, search matches). The picture appears when the pointer rests
on a cell.

**Concurrency limit (동시에 받는 개수)** *(F7)*
How many files are being fetched at the same moment. Scenes load two at a time in the background,
photos three at a time. Too few and one slow file holds up everything queued behind it (that
happened with "one at a time"); too many and the files the screen needs right now wait behind files
it may never need.

**Bounded cache / least recently used (크기 제한 캐시)** *(F7)*
A store that remembers only the last N things it was asked for and forgets the one unused for the
longest time when a new one arrives. The app keeps 24 point clouds and 72 photos this way, so memory
stays flat however many frames are visited (measured: 53.8 MB after all ten scenes, against 267 MB
when everything was loaded at once).

**Settle delay / debounce (멈춘 뒤에 계산하기)** *(F7)*
Doing an expensive computation only after its input has stopped changing for a short time (here
250 ms), instead of on every change. While the score slider is being dragged only the scene on
screen is re-scored; all ten scenes are re-scored once, when the slider rests. The "All scenes" block
is dimmed in between so stale numbers are not read as current.

**Cache header (`Cache-Control`)** *(F7)*
A line the server sends with a file that tells the browser how long it may reuse its saved copy
without asking again. The scene files are sent with one day (`max-age=86400`): a second visit does
not download them again. The files only change when the prep script is re-run.

**Same-session A/B measurement (같은 자리에서 번갈아 재기)** *(F7)*
Measuring two builds alternately, minutes apart, on the same machine — instead of comparing today's
number with one written down last week. On this machine the same build measured 34 ms/s one day and
57 ms/s another; only the alternating comparison could say that F7 did not make the 3D view slower.

---

## Evaluation-Trust Terms (F7.5 — making the results checkable)

**Population (모집단)** *(F7.5)*
The whole set a question is about. Here: the 1,452 false alarms that have no label nearby. Looking
at all of them one by one would take hours; so a part is looked at instead (a sample).

**Sample / random sample (표본 / 무작위 표본)** *(F7.5)*
A part of the population, chosen by chance, that is looked at instead of the whole. "By chance" is
the point: every box must have had the same chance of being picked. If a person picked the boxes
that look interesting, what they find would say something about their taste, not about the 1,452.
The app shuffles the population once and takes the first 100.

**Seed (시드)** *(F7.5)*
The starting number of a random-number generator. The same seed gives the same "random" order every
time, on every machine — so the sample is random (nobody chose it) AND reproducible (reopening the
app shows the same 100 boxes in the same order, and someone else can check them). The practice mode
of F4 uses the same idea.

**Estimate (추정)** *(F7.5)*
What a sample says about the whole set. "41 of the 100 sampled boxes were real objects" is a count;
"so about 41 % of all 1,452 are" is an estimate — a careful guess, never a count. An estimate is
always stated with the sample size and a range.

**Confidence interval / range (신뢰 구간, 범위)** *(F7.5)*
The "give or take" of an estimate: a range built so that, in about 95 of 100 samples drawn this way,
the true value lies inside it. 41 of 100 → about 32–50 %. A small sample gives a wide range (5 of 12
→ 19–68 %), a large one a narrow range, and doubling the sample does not halve it (100 → ±9 points,
200 → ±6, 300 → ±5). The app uses the Wilson interval (it never leaves 0–100 %) with the
finite-population correction.

**Finite-population correction (유한 모집단 보정)** *(F7.5)*
When the population has a known size and the sample is taken without putting boxes back, the more of
it has been looked at, the less is left to be uncertain about. With all 1,452 judged there would be no
uncertainty at all — the range shrinks to the count.

**Independent (독립)** *(F7.5)*
Two observations are independent when knowing one tells nothing about the other. Frames 0.5 s apart
are not: they show the same cars again. So 12,018 scored labels are really 654 distinct objects, and
the 1,452 boxes include the same parked car boxed again in the next frame. Numbers computed as if
everything were independent look more certain than they are — which is why the UI says "per box" and
"the true range is somewhat wider".

**Drive / log (주행)** *(F7.5; first mentioned in F7)*
One outing of the recording car. nuScenes cuts several 20-second scenes out of one drive; scenes of
the same drive share the day, the streets, the weather and the light. The independent units of
nuScenes-mini are therefore its 8 drives, not its 10 scenes or 404 frames — and "night" is ONE drive
(three scenes). The report has one row per drive for this reason.

**Distinct objects (서로 다른 물체 수)** *(F7.5)*
How many different objects (nuScenes instance ids) stand behind a number of labels. 12,018 scored
labels are 654 distinct objects, each photographed about 18 times.

**Distance-matched comparison (거리 구간을 맞춘 비교)** *(F7.5)*
Comparing two groups inside the same distance band instead of overall. Far objects are found less
often, so a group whose objects are simply farther away would have a lower overall recall for that
reason alone. Band by band, that reason is taken out: in 0–50 m the night scenes' recall is lower in
every band.

**Standardisation / re-weighting (분포 맞추기)** *(F7.5)*
Answering "what would group B's recall be if its objects were at the same distances as group A's?" by
weighting B's per-band recall with A's label counts. Night re-weighted to the day mix: 33.9 % instead
of 32.7 % (day: 64.1 %) — the distance mix accounts for 1.2 of the 31.4 points. What accounts for the
rest, this cannot say.

**IoU threshold: 0.3 vs 0.5 (겹침 기준)** *(F7.5; IoU itself: F5)*
How much a model box must overlap a label to count as having found it. 0.5 is the value benchmarks
usually report. This tool's default is 0.3 because its labels are 3D boxes projected into the photo
and looser than the object. Switching between the two moves the totals by 10–15 points — the choice
of threshold is part of every number.

**Fine-tuning (추가 학습)** *(F7.5)*
Training an already-trained model further on new data so it does better on that kind of data. The
YOLOv8n used here is NOT fine-tuned: it is the released file, trained on COCO (everyday photos), run
as it is on nuScenes street scenes. A fine-tuned model would score higher, so "no fine-tuning" is
part of the conditions next to every number.

**Input size (입력 크기)** *(F7.5; chosen in F5)*
The size a photo is resized to before the model sees it (here: longer side 1280 px; YOLO's default is
640). Larger input keeps distant objects from shrinking to a few pixels and raises recall — a chosen
condition, so it is stated.

**Center-distance matching (중심 거리로 짝짓기)** *(F7.5)*
How the official nuScenes detection benchmark decides that a predicted 3D box "is" a labelled one:
by the distance between the two box centres on the ground (0.5 / 1 / 2 / 4 m), not by overlap. It
evaluates 3D boxes; this tool evaluates 2D boxes in photos by IoU. Different objects, different
rule — so this tool's numbers cannot be put next to the benchmark's leaderboard.

**Sample check (표본 검수)** *(F7.5)*
The screen where a person judges the sampled model boxes one by one: real object with no label /
model wrong / unclear. It reuses the keys and the storage of the label review (F4), but what is
reviewed is the model's box, not the dataset's label.

---

## Box-Editing Terms (F8 — editing a 3D box in the top view)

> Added with the F8 design doc (2026-11-27), before the feature is built. What was actually built is
> in `post-mvp-checklist.md` → F8 once it lands.

**Bird's-eye view / top view (BEV, 위에서 본 화면)** *(F8)*
The scene looked at straight down from above, like a map. Height disappears; only "how far ahead"
and "how far to the side" remain. A 3D box becomes a rotated rectangle, which is why editing is done
here: position, length / width and direction are all 2D operations in this view. In this project the
front of the car points up.

**Yaw (요)** *(F8)*
The rotation of a box as seen from above — the way a compass needle turns. The other two rotations
are pitch (tipping forward / back) and roll (leaning sideways). nuScenes boxes have yaw ONLY: measured
on all 18,538 shipped boxes, the box's vertical axis is off the world's vertical by at most 0.000001°.

**Heading (방향)** *(F8)*
Which way the front of the box points. The same thing yaw describes; the UI says "heading". In the
top view the front edge of the box is drawn in sky blue, and in the camera image the front face is.

**Footprint (바닥 사각형)** *(F8)*
The rectangle a 3D box makes in the top view: its length and width, turned by its yaw.

**Handle (손잡이)** *(F8)*
A small mark on the footprint that is dragged to change it: squares on the four corners (length and
width together) and on the four sides (one of them), and a round knob in front of the box (heading).
Handles exist only in the top view, on the one box being edited — nothing is added to the 3D scene.

**The seven numbers of a box (박스의 숫자 7개)** *(F8)*
How nuScenes writes a box, and how an edit is stored: centre x, y, z in the global frame, size as
width / length / height, and one yaw angle. The app's own `Detection3D` (render-frame centre and a
quaternion) converts to these and back without loss (measured: 2.3e-13 m at most).

**Edit / overlay record (덮어쓰는 기록)** *(F8)*
What is saved when a box is edited: not a changed copy of the data, but a separate note "this box,
in this frame, now has these seven numbers". The screen draws the original data with the edits laid
over it. Deleting the note ("Revert to label") brings the dataset's box back exactly.

**Label vs edited box (라벨 / 수정됨)** *(F8)*
The label is the box nuScenes ships. An edited box is one reviewer's correction of it. The UI, the
export and the README call it "edited" — never "correct" or "ground truth".

**Gravity axis vs the car's vertical axis (전역 수직축 / 차의 수직축)** *(F8)*
"Up" for the world (the direction of gravity) and "up" for the car are not the same on a slope: in the
shipped data the car is tilted by up to 4.59°. nuScenes turns boxes about the WORLD's up, so an edit
turns a box about that axis too; turning about the car's up would produce a box nuScenes cannot
express with yaw alone.

**Undo history (실행 취소 이력)** *(F8)*
The list of states a box went through while it was being edited, so the last change can be taken
back (Ctrl+Z) and put back again. One drag — press, move, release — is one step.

**Nudge (조금씩 옮기기)** *(F8)*
Moving a box by a small fixed step with a key instead of dragging it: one arrow press is 5 cm, with
Shift 50 cm, in the direction the top view shows. For the last few centimetres a mouse is too coarse
(at the usual zoom 5 cm is 2 pixels). A run of presses — a held key repeats about 30 times a second —
counts as ONE step of the undo history, so one Ctrl+Z takes the whole run back.

**Export `review@3` (내보내기 형식 3판)** *(F8)*
The downloaded review file since F8. A row is a box that has a verdict OR an edit; every row carries
`edit`: `null`, or the box as the dataset has it (`original`), as the reviewer left it (`edited`), the
difference (`change`: moved, lift, size delta, turn) and when. A box that was edited but never judged
has `verdict: null` — that is why the version number went up: a reader of `review@2` could assume
every row had a verdict. Values are in nuScenes terms (global centre, width / length / height, yaw and
the quaternion `[w, x, y, z]`), six decimals. The file never calls an edit "correct".

**Distance to the real label (진짜 라벨과의 거리)** *(F8, practice mode)*
On the practice set a few boxes were deliberately made wrong, and the app still knows the real ones.
So an edit made there can be measured: how far is the box from the real label — centre (metres), size
(the largest of the three differences, metres), heading (degrees) — as the practice set showed it, and
after the edit. 0 = the same as the real label. Shown only after "Reveal answers": while a box is being
edited these numbers would say which way to drag it. On the REAL data there is nothing to measure an
edit against — the label is the thing being questioned.

**Second pass over the rejected boxes (반려 박스 다시 돌기)** *(F8)*
Reviewing and editing are two passes: first every box gets a verdict (F4), later the reviewer comes
back to the rejected ones and edits them. In the editor `N` / `P` go to the next / previous rejected
box — in scene order, then frame order, then the frame's own box order, wrapping around — and the
editor follows into another frame or scene. A box the filters hide is not part of the walk; a box
marked "unsure" is not either.

**SVG vs Canvas 2D (두 가지 그리기 방법)** *(F8)*
SVG draws shapes as elements of the page (each one can be styled and clicked): right for a few
hundred boxes and the handles. Canvas 2D paints pixels directly: right for thousands of LiDAR points.
Measured on the largest frame (156 boxes, 5,659 points): the points as 5,659 SVG circles tripled the
work per mouse move; one Canvas draws them in under a millisecond.

## Terms added while fixing usage findings (2026-11-30)

**Damping (감속, 관성)** *(3D view; three.js OrbitControls)*
What makes the 3D view glide to a stop after a drag instead of stopping dead. The controls do not
apply a drag when it happens: they keep it as "rotation still to do" and apply a small share of what
is left on every frame (a twentieth here), so the movement fades out. Two consequences in this
project: a script that reads the camera right after a drag reads a camera that is still moving (wait
about 2.6 s), and code that MOVES the camera must first let go of what is left, or the leftover is
applied on top of the new position — "Reset view" pressed during the glide did nothing until that
was done (`Scene.tsx`, `CameraPlacement`; Edge_usage-fixes-2 Case 1).

**Look-at point / orbit target (바라보는 점, 조준점)** *(3D view)*
The point the camera turns around. Orbiting moves the camera on a sphere around it; zooming moves
the camera towards or away from it; **panning moves the point itself**. That is why "back to the
first view" has to restore two things — where the camera stands and this point — and why resetting
only the camera position left a panned view panned.

<!-- KO (move to a localized file)
## 찾은 것 고치기 중에 더한 용어 (2026-11-30)

**Damping (감속, 관성)** — 3D 화면을 끈 뒤 뚝 멈추지 않고 미끄러지듯 멈추게 하는 것. 조작기는 끈 만큼을 바로 적용하지 않고
"아직 할 회전"으로 들고 있다가 프레임마다 남은 것의 일부(여기서는 20분의 1)씩 적용한다. 그래서 ① 끈 직후에 카메라를 읽는
스크립트는 아직 움직이는 카메라를 읽는다(약 2.6초 기다린다) ② 카메라를 코드로 옮길 때는 남은 것을 먼저 비워야 한다(안 그러면
새 위치 위에 남은 회전이 적용된다. 미끄러지는 중에 누른 `Reset view`가 듣지 않던 이유다).

**Look-at point / orbit target (바라보는 점, 조준점)** — 카메라가 그 둘레를 도는 점. 돌리면 카메라가 이 점을 중심으로 한 구
위를 움직이고, 확대하면 이 점 쪽으로 다가가고, **옆으로 밀면 이 점 자체가 옮겨진다.** 그래서 "처음 모습으로"는 카메라가 선
자리와 이 점, 둘을 되돌려야 한다.
-->

## Trajectory Terms (F9 — the path of an object through a scene)

**Track (트랙)** *(F9)*
The same object's boxes, frame after frame, in frame order. Possible on nuScenes because the object
id is the same in every frame ([[track id / instance token]]). A track is data: one box position per
frame the object is in. `lib/tracks` builds it (`trackOf`) and keeps each position in the global
frame, so it does not depend on which frame is on screen.

**Trajectory / path (궤적, 길)** *(F9; the screen says `Path`)*
A track DRAWN: a dot where the box is in each frame, and a straight line between neighbouring
frames. Think of footprints in snow: each box position is one footprint, and joining them in order
gives the way the object went — roughly. Two things on screen, with two different standings
(Immutable Rule #6): the DOTS are box positions that are in the data (or in the reviewer's edit of
it); the LINES are only a join — keyframes are about 0.5 s apart and nothing is known in between. A
kink in the line does not mean a box is wrong; it says which frame to check against the photo.

**Keyframe (키프레임)** *(F2, used by F9)*
A frame that HAS boxes. nuScenes annotates about two frames per second (measured on the shipped
scenes: 0.40 – 0.60 s apart, median 0.50); the sensors record more often, but those in-between
moments have no boxes. Every frame of this app is a keyframe. (Not the animation sense of the word,
although the idea is the same: the known states, between which something else must fill in.)

**Global frame vs ego frame (전역 좌표 / 차 기준 좌표)** *(F2, the reason F9 needs a conversion)*
Two ways to say where something is. GLOBAL = fixed to the map; a parked car has the same global
position in every frame. EGO = relative to our car at that moment; the same parked car has a
different ego position in every frame, because our car moved. Each frame stores its boxes in ITS
OWN ego frame (that is what the 3D view draws). To draw another frame's box in the frame on screen,
the position is taken out to the global frame with that frame's [[ego_pose]] and brought back in
with the pose of the frame on screen — otherwise it is off by exactly as far as our car drove
(median 25 m, up to 96 m in the default scene).

**Past / future part of a path (지나온 길 / 갈 길)** *(F9)*
The path split at the frame on screen: the frames before it are drawn bright, the frames after it
dim. "Future" only means "later frames of the recording" — the whole scene is already recorded;
nothing is predicted.

<!-- KO (move to a localized file)
## 궤적 용어 (F9 — 물체가 장면을 지나간 길)

**Track (트랙)** — 같은 물체의 박스를 프레임 순서로 모은 것. nuScenes에서는 물체 ID가 모든 프레임에서 같아서 만들 수 있다.
트랙은 데이터다: 그 물체가 나오는 프레임마다 박스 위치 하나. `lib/tracks`의 `trackOf`가 만들고, 위치를 전역 좌표로 들고
있어서 어느 프레임이 화면에 있는지와 무관하다.

**Trajectory / path (궤적, 길)** — 트랙을 그린 것(화면의 글자는 `Path`): 프레임마다의 박스 자리에 점, 이웃한 프레임 사이에
곧은 선. 눈밭의 발자국으로 생각하면 된다. 박스 자리 하나가 발자국 하나이고, 차례로 이으면 물체가 지나간 길이 "대략" 나온다.
화면의 두 가지는 믿을 수 있는 정도가 다르다(규칙 #6): **점**은 데이터에 있는(또는 검수자가 고친) 박스의 자리이고, **선**은
이은 것일 뿐이다. 키프레임은 약 0.5초 간격이고 그 사이는 모른다. 선이 꺾였다고 박스가 틀린 것은 아니다. 어느 프레임을 사진과
대 볼지를 알려 준다.

**Keyframe (키프레임)** — 박스가 **있는** 프레임. nuScenes는 초당 약 두 프레임에만 박스를 붙인다(실려 있는 장면에서 잰 값:
0.40 ~ 0.60초 간격, 가운데 값 0.50). 센서는 더 자주 기록하지만 그 사이의 순간에는 박스가 없다. 이 앱의 프레임은 모두
키프레임이다.

**Global frame vs ego frame (전역 좌표 / 차 기준 좌표)** — 어디에 있는지를 말하는 두 가지 방법. 전역 = 지도에 고정. 주차된
차는 모든 프레임에서 전역 위치가 같다. 차 기준 = 그 순간의 우리 차 기준. 같은 주차된 차도 프레임마다 값이 다르다(우리 차가
움직였으므로). 프레임마다 박스를 **그 프레임의** 차 기준 좌표로 들고 있다(3D 화면이 그리는 것). 다른 프레임의 박스를 지금
화면에 그리려면, 그 프레임의 차 위치로 전역으로 꺼냈다가 지금 프레임의 차 위치로 다시 들여와야 한다. 안 그러면 우리 차가
달린 만큼 어긋난다(처음 여는 장면에서 가운데 값 25m, 최대 96m).

**Past / future part of a path (지나온 길 / 갈 길)** — 길을 지금 프레임에서 나눈 것. 앞의 프레임은 밝게, 뒤의 프레임은 흐리게.
"갈 길"은 "녹화의 뒤쪽 프레임"이라는 뜻일 뿐이다. 장면 전체가 이미 녹화돼 있고, 예측한 것은 없다.
-->

## Dataset-Split Terms (2026-11-30 — needed by F10, 3D detection results)

**Train / validation / test split** — A dataset is cut into three parts before any model is
trained, and each part has one job. Think of a school year: the **training set** is the workbook
(problems WITH answers, studied over and over), the **validation set** is the mock exam (answers
exist, but the student never studied these problems — the teacher uses it to see how the student
is doing), the **test set** is the real exam (the answers are kept by the examiner).
- nuScenes: train 700 scenes, validation 150 scenes (confirmed from the devkit's `splits.py`, see
  `F7_scene_exploration.md` 13.2); test 150 scenes whose labels are not published — a result is
  scored by the official server (general knowledge, NOT verified in this project).
- The split is by SCENE: a scene is in exactly one part.

**Seen data** — Scenes a model was trained on. A score on them says how well the model memorised,
not how well it detects: it looks better than the truth. The 10 shipped scenes (nuScenes-mini) are
4 validation scenes (scene-0103, 0553, 0796, 0916) and 6 training scenes (0061, 0655, 0757, 1077,
1094, 1100 — all three night scenes are among them). For a model trained on the nuScenes training
set, only the 4 validation scenes give a fair score. This holds for 3D detectors trained on
nuScenes; the shipped YOLO (trained on COCO photos) never saw any nuScenes scene.

**Result file (detection results)** — A model's answers for a set of frames: per frame, a list of
boxes with a class and a score. It contains no photos, no points and no labels. It can only be
scored against frames whose labels (the answer key) the app holds.

<!-- KO (move to a localized file)
## 데이터 묶음 용어 (2026-11-30 — F10 3D 탐지 결과에 필요)

**Train / validation / test split (학습용 / 검증용 / 시험용 묶음)** — 모델을 학습시키기 전에 데이터를 셋으로 나누고, 묶음마다
하는 일이 하나씩 있다. 학교에 비유하면 **학습용**은 문제집(답이 달린 문제를 여러 번 푼다), **검증용**은 모의고사(답은 있지만
학생이 공부한 적 없는 문제. 선생이 실력을 보려고 쓴다), **시험용**은 본시험(답을 출제자가 쥐고 있다)이다.
- nuScenes: 학습용 700개 장면, 검증용 150개 장면(devkit의 `splits.py`로 확인. `F7_scene_exploration.md` 13.2). 시험용 150개
  장면은 라벨이 공개되지 않고 공식 서버가 채점한다(일반 지식이며 이 프로젝트에서 확인하지 않았다).
- 장면 단위로 나눈다: 한 장면은 한 묶음에만 속한다.

**Seen data (이미 본 데이터)** — 모델이 학습에 쓴 장면. 그 장면의 점수는 얼마나 잘 찾는지가 아니라 얼마나 잘 외웠는지를
말한다: 실제보다 좋게 나온다. 실려 있는 10개 장면(nuScenes-mini)은 검증용 4개(scene-0103, 0553, 0796, 0916)와 학습용 6개
(0061, 0655, 0757, 1077, 1094, 1100. 밤 장면 3개가 모두 여기다)다. nuScenes 학습용으로 학습한 모델이라면 검증용 4개 장면만
공정한 점수를 준다. 이것은 nuScenes로 학습한 3D 탐지 모델의 이야기다. 실려 있는 YOLO는 COCO 사진으로 학습해서 nuScenes
장면을 하나도 본 적이 없다.

**Result file (결과 파일)** — 어떤 프레임들에 대한 모델의 답: 프레임마다 박스의 목록, 박스마다 클래스와 점수. 사진도 점도
라벨도 들어 있지 않다. 앱이 라벨(정답지)을 갖고 있는 프레임에 대해서만 채점할 수 있다.
-->

## 3D Detection-Scoring Terms (2026-11-30 — F10, design phase)

Facts below marked "devkit" were read from nuscenes-devkit's code (`eval/detection/algo.py`,
`eval/common/loaders.py`, `configs/detection_cvpr_2019.json`) on 2026-11-30. See
`docs/plan-feature/F10_3d_detection_results.md` section 2.

**Centre-distance matching** — How a model's 3D box is paired with a label in the nuScenes
benchmark: not by overlap (IoU) but by how far apart the two box CENTRES are on the ground (x, y
only, metres). Think of two people marking the same parked car with a pin on a map: the answer
counts if the pins are close enough, whatever the size of the box each drew. Rules (devkit):
highest-scoring model box first; it takes the NEAREST label of the same class in the same frame
that has no partner yet; it is a match only if that distance is BELOW the threshold (0.5, 1, 2 or
4 m). This app's 2D evaluation (F5) matches by IoU instead — a different rule for a different kind
of box.

**AP (average precision)** — One number for "how good are this model's answers for one class, over
ALL of its confidence levels", instead of at one minimum score. Sort the model's boxes by score,
walk down the list, and at every step note precision (how many so far were right) and recall (how
many labels were found so far): that is a curve. AP is the average height of that curve. In the
benchmark (devkit): the curve is sampled at 101 recall steps, the part up to recall 0.1 and the
precision below 0.1 are cut off, and what is left is averaged. AP does NOT depend on the Min score
slider; the found / missed / false-alarm counts do.

**mAP (mean AP)** — The mean of the APs: per class over the four distance thresholds, then over the
classes. The benchmark averages over its 10 classes and counts a class with NO label as 0 — on a
few scenes that pulls the number down for classes that simply do not occur (scene-0916: 0.434 by
that rule, 0.723 over the 6 classes that have labels; measured 2026-11-30 with the Megvii file).

**True-positive errors (ATE / ASE / AOE)** — For the pairs that DID match (at 2 m): how far off the
model's box is. ATE = centre distance in metres; ASE = 1 − overlap of the two boxes when centred
and aligned (size only); AOE = heading difference in radians. The benchmark has two more — AVE
(velocity) and AAE (attribute) — and combines all five with mAP into **NDS** (nuScenes detection
score). (Written in the design phase: "this app's labels carry no velocity or attribute". Since F10
step 0 a label carries its attribute, and step B computes a label's velocity from its neighbouring
frames the way the benchmark does — so all five and NDS are to be computed.)

**Detection range (class range)** — Before scoring, the benchmark drops every box — label and
model box — whose centre is at or beyond a per-class distance from the car: 50 m for car, truck,
bus, trailer, construction vehicle; 40 m for pedestrian, motorcycle, bicycle; 30 m for traffic
cone and barrier (devkit). It also drops labels with no LiDAR and no radar point, and bicycles /
motorcycles whose centre lies in a bicycle-rack box.

**Streaming read** — Reading a file as it flows past, a piece at a time, keeping only what is
needed — like checking parcels on a conveyor belt and taking 162 of 6,019 off it, instead of
unloading the whole truck into the room first. Needed because a result file can be larger than
the browser can hold as one text (a 1 GB file could not be read with `file.text()`; measured).

**Web Worker** — A second thread of the browser page: code that runs next to the page, so heavy
work there does not stop the screen from being redrawn. It cannot touch the DOM; the page and the
worker exchange messages. Measured 2026-11-30: reading a 214 MB result file on the main thread
froze the screen for 0.5–0.9 s; in a worker the longest gap between two screen frames was 26 ms.

<!-- KO (move to a localized file)
## 3D 탐지 채점 용어 (2026-11-30 — F10, 설계 단계)

아래에서 "devkit"이라고 적은 사실은 2026-11-30에 nuscenes-devkit의 코드에서 읽었다. `docs/plan-feature/F10_3d_detection_results.md` 2장.

**Centre-distance matching (중심 거리로 짝짓기)** — nuScenes 벤치마크가 모델의 3D 박스와 라벨을 짝짓는 방법. 겹침(IoU)이 아니라
두 박스의 **중심**이 바닥 위에서(x, y만) 몇 m 떨어졌는지로 본다. 두 사람이 지도에서 같은 주차된 차에 핀을 꽂는 것과 같다: 각자
그린 상자의 크기와 상관없이 핀이 충분히 가까우면 맞은 것이다. 규칙(devkit): 점수가 높은 모델 박스부터 / 같은 프레임, 같은
클래스의, 아직 짝이 없는 라벨 가운데 **가장 가까운 것** / 그 거리가 문턱(0.5, 1, 2, 4m) **미만**일 때만 짝. 이 앱의 2D 평가(F5)는
IoU로 짝짓는다: 다른 종류의 박스에 쓰는 다른 규칙이다.

**AP (average precision, 평균 정밀도)** — "이 모델이 한 클래스에 대해 낸 답이 얼마나 좋은가"를 최소 점수 하나가 아니라 **모든
점수 수준에 걸쳐** 한 숫자로 말한 것. 모델의 박스를 점수 순으로 늘어놓고 하나씩 내려가며, 그때까지의 정밀도(맞은 비율)와
재현율(찾은 라벨의 비율)을 적으면 곡선이 된다. AP는 그 곡선의 평균 높이다. 벤치마크(devkit): 재현율 101칸으로 곡선을 뜨고,
재현율 0.1까지와 정밀도 0.1 아래를 잘라 낸 뒤 평균한다. AP는 Min score 슬라이더와 무관하다. 찾음 / 놓침 / 헛짚음의 수는
슬라이더를 따른다.

**mAP (AP의 평균)** — 클래스마다 네 거리 문턱의 AP를 평균하고, 그것을 다시 클래스로 평균한 값. 벤치마크는 10개 클래스로
평균하면서 **라벨이 하나도 없는 클래스를 0으로** 센다. 장면이 적으면 그냥 나오지 않는 클래스 때문에 숫자가 내려간다(scene-0916:
그 방식으로 0.434, 라벨이 있는 6개 클래스만이면 0.723. Megvii 파일로 2026-11-30에 잰 값).

**True-positive errors (맞은 짝의 오차: ATE / ASE / AOE)** — (2m에서) 짝이 **된** 것들에 대해 모델의 박스가 얼마나 어긋났는가.
ATE = 중심 거리(m), ASE = 중심과 방향을 맞췄을 때의 1 − 겹침(크기만 본다), AOE = 방향의 차이(rad). 벤치마크에는 둘이 더 있고
(AVE 속도, AAE 속성), 다섯을 mAP와 합친 것이 **NDS**(nuScenes detection score)다. (설계 단계에서 "이 앱의 라벨에는 속도와 속성이
없다"고 적었다. F10 단계 0부터 라벨에 속성이 실려 있고, 속도는 단계 B에서 벤치마크와 같은 방법(앞뒤 프레임의 위치 차이)으로
계산한다. 그래서 다섯 오차와 NDS를 모두 낸다.)

**Detection range (클래스별 채점 거리)** — 벤치마크는 채점 전에, 중심이 차에서 클래스별 거리 이상인 박스를 라벨과 모델 박스
모두에서 뺀다: 차·트럭·버스·트레일러·공사차량 50m, 보행자·오토바이·자전거 40m, 콘·방호벽 30m(devkit). LiDAR 점도 레이더 점도
없는 라벨, 자전거 거치대 박스 안에 중심이 든 자전거·오토바이도 뺀다.

**Streaming read (흘려 읽기)** — 파일을 통째로 올려놓지 않고, 흘러가는 대로 한 토막씩 읽으며 필요한 것만 건지는 방법. 컨베이어
벨트 위의 소포 6,019개 가운데 162개만 집어 내리는 것과 같다(트럭의 짐을 방에 다 내려놓고 찾는 것이 아니라). 결과 파일이
브라우저가 글자 하나로 담을 수 있는 크기보다 클 수 있어서 필요하다(1GB 파일은 `file.text()`로 읽히지 않았다. 잰 값).

**Web Worker (웹 워커)** — 브라우저 페이지의 두 번째 스레드: 페이지 옆에서 따로 도는 코드. 거기서 무거운 일을 해도 화면을 다시
그리는 일이 멈추지 않는다. DOM은 만질 수 없고, 페이지와 메시지를 주고받는다. 2026-11-30에 잰 값: 214MB 결과 파일을 주
스레드에서 읽으면 화면이 0.5 ~ 0.9초 멈췄고, 워커에서 읽으면 화면 사이의 가장 긴 간격이 26ms였다.
-->

## 3D Detection-Result Terms (2026-11-30 — F10 step A, reading and drawing)

**Detection result file** — What a 3D detector writes after it has looked at a set of frames, in
the nuScenes benchmark's format: `{"meta": {…}, "results": {<frame id>: [box, …]}}`. Each box has a
centre (`translation`, global frame), a `size` ([width, length, height]), a `rotation`
(quaternion, w first), a `velocity`, a class name (`detection_name`), a score
(`detection_score`) and an attribute. It is the model's ANSWER SHEET for frames the dataset
already has — no photos, no points, no labels are in it. The file names no model.

**Model box (3D)** — One box of a detection result file: "the model says there is a car here, and
it is 94 % sure". Not a measurement and not a label. In the 3D view it is always DASHED (a label
is solid), its name tag starts with "model ·", and its id is `det3d:<frame id>:<position in the
file's list for that frame>` — it belongs to one frame and is not followed into the next.

**Detection class / label category** — Two vocabularies for "what kind of object". The dataset's
labels use 23 category names (`human.pedestrian.adult`, `vehicle.bus.bendy`, …); the detection
task folds them into TEN detection classes (`pedestrian`, `bus`, …) and leaves nine categories out
(animals, strollers, bicycle racks, ambulances, …). A result file speaks detection classes; this
app's label chips speak a shortened form of the categories (`person`). While 3D results are on
screen the class chips are the ten detection classes, and a label follows the chip of the class it
COUNTS as (`lib/nuscenes/results/classes`).

**Byte scanner (streaming JSON scan)** — How the result file is read without ever holding it as
text. The scanner looks at each byte once and remembers only two things: how many brackets deep it
is, and whether it is inside a quoted string. That is enough to know "this is where frame X's list
starts and ends". It copies the bytes of the frames the app holds and counts the rest. Like
walking down a library aisle reading only the shelf labels, and pulling out 162 folders of 6,019
without opening the others.

**Nesting depth** — How many `{` or `[` are open at a point of a JSON text. In a result file the
whole document is depth 1, `results` and `meta` are at depth 2, each frame's list at depth 3 and
each box at depth 4 — which is how the scanner tells a frame's list from a box's `size` list.

**NaN in JSON** — "Not a number", the value a broken calculation produces (0 ÷ 0). JSON has no way
to write it, but Python's `json` writes the bare word `NaN` anyway, and detectors do produce NaN
velocities. A browser's `JSON.parse` refuses such a file whole. The reader replaces the bare words
`NaN` / `Infinity` by `null`, so one NaN costs at most the box that has it.

**Dashed geometry** — A dashed line made by cutting the line itself into short pieces, instead of
asking the material to draw dashes. It lets many boxes live in ONE three.js object with ONE plain
material (one draw call), and every edge starts and ends on a dash so a dashed box keeps its
corners. (three.js' own `LineDashedMaterial` restarts its pattern at every vertex and leaves short
edges bare.)

**Click target (pick mesh)** — An invisible shape that exists only to be hit by the mouse ray: a
wire box is thin lines, nearly impossible to click. For the labels it is one hidden box per label;
for model boxes it is one [[InstancedMesh]] — one object holding a copy of a unit cube per box,
each stretched and turned into place — with `visible = false`, so it is never drawn (0 draw calls)
and still answers the [[Raycaster]], which does not look at `visible`.

**Structured clone** — How a value travels between the page and a [[Web Worker]]: the browser
copies it (objects, arrays, `Map`s, a `File` handle) instead of sharing it. The page hands the
worker the `File` (a handle — not the 214 MB), the worker posts back the 13,279 boxes it kept.

<!-- KO (move to a localized file)
## 3D 탐지 결과 용어 (2026-11-30 — F10 단계 A, 읽기와 보기)

**Detection result file (탐지 결과 파일)** — 3D 탐지 모델이 프레임들을 보고 나서 쓰는 파일. nuScenes 벤치마크의 형식이다:
`{"meta": {…}, "results": {<프레임 ID>: [박스, …]}}`. 박스마다 중심(`translation`, 전역 좌표), 크기(`size`, [폭, 길이, 높이]),
방향(`rotation`, w가 앞인 쿼터니언), 속도(`velocity`), 클래스 이름(`detection_name`), 점수(`detection_score`), 속성이 있다.
데이터셋이 이미 가진 프레임에 대한 모델의 **답안지**다: 사진도, 점도, 라벨도 들어 있지 않다. 모델의 이름도 없다.

**Model box (모델 박스, 3D)** — 탐지 결과 파일의 박스 하나: "모델이 여기 차가 있다고 하고, 94% 자신한다". 측정도 아니고 라벨도
아니다. 3D 화면에서는 항상 **점선**이고(라벨은 실선), 이름표가 "model ·"로 시작하며, ID는 `det3d:<프레임 ID>:<그 프레임
목록에서의 순서>`다. 한 프레임에만 속하고 다음 프레임으로 이어지지 않는다.

**Detection class / label category (탐지 클래스 / 라벨 카테고리)** — "무슨 종류의 물체인가"를 말하는 두 가지 낱말 묶음. 데이터셋의
라벨은 23가지 카테고리 이름을 쓰고(`human.pedestrian.adult`, `vehicle.bus.bendy` 등), 탐지 과제는 그것을 **10개의 탐지 클래스**로
모으며(`pedestrian`, `bus` 등) 9가지는 뺀다(동물, 유모차, 자전거 거치대, 구급차 등). 결과 파일은 탐지 클래스로 말하고, 이 앱의
라벨 칩은 카테고리를 줄인 이름(`person`)으로 말한다. 3D 결과를 보는 동안 클래스 칩은 10개의 탐지 클래스이고, 라벨은 자기가
**치는** 클래스의 칩을 따른다(`lib/nuscenes/results/classes`).

**Byte scanner (바이트 스캐너, 흘려 읽는 JSON 훑기)** — 결과 파일을 글자로 통째로 들지 않고 읽는 방법. 스캐너는 바이트를 한 번씩
보면서 두 가지만 기억한다: 괄호가 몇 겹 열려 있는가, 따옴표로 묶인 글자 안인가. 그것만으로 "여기가 프레임 X의 목록이 시작하고
끝나는 곳"을 안다. 앱이 가진 프레임의 바이트만 복사하고 나머지는 센다. 서가를 걸으며 선반의 이름표만 읽고, 6,019개의 서류철
가운데 162개만 뽑아 드는 것과 같다(나머지는 펼치지 않는다).

**Nesting depth (겹친 깊이)** — JSON 글의 어느 자리에서 `{`나 `[`가 몇 개 열려 있는가. 결과 파일에서 문서 전체는 깊이 1, `results`와
`meta`는 깊이 2, 프레임마다의 목록은 깊이 3, 박스 하나는 깊이 4다. 스캐너가 프레임의 목록과 박스 안의 `size` 목록을 가리는 방법이다.

**NaN in JSON (JSON 속의 NaN)** — "숫자가 아님". 깨진 계산(0 ÷ 0)이 내는 값이다. JSON에는 이것을 적는 방법이 없는데, Python의
`json`은 그냥 `NaN`이라는 낱말을 적고, 탐지 모델은 실제로 NaN 속도를 낸다. 브라우저의 `JSON.parse`는 그런 파일을 통째로 거절한다.
읽는 함수가 따옴표 밖의 `NaN` / `Infinity`를 `null`로 바꿔서, NaN 하나는 많아야 그 박스 하나만 잃게 한다.

**Dashed geometry (선을 잘라 만든 점선)** — 재질에게 점선을 그리라고 하지 않고 **선 자체를 짧은 토막으로 잘라** 만든 점선. 박스가
아무리 많아도 three.js 물체 **하나**, 평범한 재질 **하나**(그리기 호출 한 번)에 담을 수 있고, 모서리마다 토막으로 시작해 토막으로
끝나서 점선 박스가 꼭짓점을 잃지 않는다. (three.js의 `LineDashedMaterial`은 꼭짓점마다 무늬를 다시 시작해서 짧은 모서리가 빈다.)

**Click target (누르기용 상자, pick mesh)** — 마우스가 쏘는 선에 맞기 위해서만 있는 보이지 않는 도형. 선으로 된 박스는 가늘어서
누르기 어렵다. 라벨은 박스마다 숨긴 상자가 하나씩 있고, 모델 박스는 [[InstancedMesh]] 하나다: 단위 정육면체의 복사본을 박스마다
하나씩 늘이고 돌려서 제자리에 둔 물체 하나. `visible = false`라서 그려지지 않고(그리기 호출 0), [[Raycaster]]는 `visible`을 보지
않으므로 눌림은 받는다.

**Structured clone (구조화된 복사)** — 페이지와 [[Web Worker]] 사이로 값이 건너가는 방법: 브라우저가 값을(객체, 배열, `Map`, `File`
손잡이) 함께 쓰지 않고 **복사해** 넘긴다. 페이지는 워커에게 `File`(손잡이일 뿐 214MB가 아니다)을 건네고, 워커는 남긴 박스
13,279개를 돌려준다.
-->

## 3D Detection-Result Terms — the way in (2026-11-30 — F10 step C)

**Box limit per frame (`max_boxes_per_sample`, 500)** — The most boxes the nuScenes detection
benchmark lets one frame of a result file hold (the value is in the devkit's configuration; its
loader refuses a file with even one frame over it — both read in the code). WHY 500 was not looked
up; my understanding, not confirmed from the benchmark's own text: it bounds how many guesses a
submission can pour into one frame, since average precision rewards ranking the right answers
high and ten thousand low-score guesses cost a model little. This app reads such a file anyway and says so next to every number:
`2 frames of the file hold more than 500 boxes (the most: 733)`. Like a marker who takes an answer
sheet with too many answers written in one box, marks it, and notes on the cover that the exam
board would have sent it back.

**Score range (0 … 1) and a score outside it** — A detector's score says how sure it is. The
result format documents it as a number from 0 to 1, but nothing forces a detector to write it that
way: some write the raw number that comes out of the network (a *logit*, which can be −5 or 12)
and never squeeze it into 0 … 1. Scoring only needs the ORDER of the scores (which box the model
is surer about), so such a file can still be matched and scored. What breaks is a control that
assumes 0 … 1: this app's MIN SCORE slider then runs over the file's own range.

**Dataset split, as a property of a result (val / train totals)** — See "Train / validation / test
split". When a result file covers scenes of the TRAINING split, a model trained on that split has
already seen those scenes with their answers — like being examined on the practice questions. Its
numbers there say little about new data, so this app never adds them to the numbers of the
validation scenes: it gives one set of totals per split. The app only knows the scene's split (it
is in the data); what a model was trained on is not in a result file, so the screen says "a model
trained on that split has seen those scenes" and never "this model has".

**Candidate (a file that was read and not yet used)** — What an upload is between "the reader
accepted it" and "the user said use it". The reader's summary of it — frames in the file, used,
skipped, not covered, boxes read and left out — is what the dialog shows. Nothing on screen
changes while a file is only a candidate.

<!-- KO (move to a localized file)
## 3D 탐지 결과 용어 — 입구 (2026-11-30 — F10 단계 C)

**Box limit per frame (프레임당 박스 한도, `max_boxes_per_sample`, 500)** — nuScenes 탐지 벤치마크가 결과 파일의 한 프레임에 허락하는
박스의 최대 수(값은 devkit의 설정에 있고, 읽는 코드가 한도를 넘는 프레임이 하나라도 있으면 파일을 거절한다. 둘 다 코드에서 읽었다).
**왜 500인지는 찾아보지 않았다.** 벤치마크의 글로 확인하지 않은 내 이해로는, 한 프레임에 쏟아 넣을 수 있는 추측의 수를 묶어 두는 것이다(평균
정밀도는 맞는 답을 높은 순위에 둔 모델에게 점수를 주고, 점수 낮은 추측 만 개는 거의 손해가 되지 않는다). 이 앱은 그런 파일도
읽고, 숫자 옆에 그렇다고 적는다: `2 frames of the file hold more than 500 boxes (the most: 733)`. 답 칸 하나에 답을 너무 많이 쓴 답안지를
받아 채점은 하되, 표지에 "시험 본부라면 돌려보냈을 답안지"라고 적어 두는 채점자와 같다.

**Score range (점수의 범위, 0 … 1)와 그 밖의 점수** — 탐지 모델의 점수는 "얼마나 자신하는가"다. 결과 형식의 문서는 0에서 1 사이의 수라고
하지만, 그렇게 쓰라고 강제하는 것은 없다. 어떤 모델은 신경망에서 나온 값 그대로(*로짓*. −5일 수도 12일 수도 있다)를 쓰고 0 ~ 1로 눌러 담지
않는다. 채점에 필요한 것은 점수의 **순서**뿐이라(모델이 어느 박스를 더 자신하는가) 그런 파일도 짝짓고 채점할 수 있다. 깨지는 것은 0 ~ 1을
가정한 조작기다: 그래서 이 앱의 MIN SCORE 슬라이더는 그때 파일의 범위로 움직인다.

**Dataset split, as a property of a result (결과의 묶음별 합계, val / train)** — "Train / validation / test split"을 볼 것. 결과 파일이
**학습용** 묶음의 장면을 다루면, 그 묶음으로 학습한 모델은 그 장면을 정답과 함께 이미 봤다. 연습 문제로 시험을 보는 것과 같다. 거기서의 숫자는
새 데이터에 대해 말해 주는 것이 적으므로, 이 앱은 그것을 검증용 장면의 숫자와 더하지 않는다: 묶음마다 합계를 한 벌씩 낸다. 앱이 아는 것은
장면의 묶음뿐이다(데이터에 있다). 모델이 무엇으로 학습했는지는 결과 파일에 없으므로, 화면은 "그 묶음으로 학습한 모델은 그 장면을 봤다"고
하고 "이 모델이 봤다"고는 하지 않는다.

**Candidate (후보: 읽었지만 아직 쓰지 않는 파일)** — "읽는 함수가 받아들였다"와 "사용자가 쓰라고 했다" 사이의 파일. 읽는 함수가 낸 요약(파일의
프레임, 쓴 것, 건너뛴 것, 파일에 없는 것, 읽은 박스와 빠진 박스)이 창에 나온다. 파일이 후보인 동안 화면은 아무것도 바뀌지 않는다.
-->

## 3D Detection-Scoring Terms (2026-11-30 — F10 step B, scoring)

Numbers below were measured on 2026-11-30 with the public Megvii result file on this app's four
validation scenes (162 frames), by the app and by a reference calculation that agree.

**Rule table (`ScoringRules`)** — Everything a benchmark decides, written down as DATA and handed
to the scorer: which classes count, how far from the car each class is scored, how the distance
between a label and a box is measured, the match distances, which labels are left out, which
errors a class has. Like the rule sheet a referee is given before a match: the referee (the
scorer in `lib/detection3d`) knows how to referee, not which league it is. The nuScenes sheet is
`NUSCENES_DETECTION_RULES` in `lib/nuscenes/results/rules.ts` — the only place those values exist.

**Outcome of a 3D result (found / missed / false alarm / not scored)** — What became of each box
once the file was compared with the labels at ONE match distance and ONE minimum score. *Found*:
a label that a model box matched (the pair is one row of the list). *Missed*: a scored label no
counted model box matched. *False alarm*: a model box with no free label of its class within the
distance. *Not scored*: a label or a model box the rules leave out before any matching (wrong
kind of object, beyond its class range, no LiDAR or radar point, inside a bike rack) — it is
neither right nor wrong, and it is in none of the numbers. In the 3D view the LINE says whose box
it is (solid = label, dashed = model) and the COLOUR says the outcome.

**Missed because of the minimum score** — A label can be missed although a model box sits right on
it: the box scores below the Min score slider, so it does not count. The panel then says "a model
box is within 2 m of it, but scores 0.22". Lower the slider and that label turns green. This is
why precision and recall move with the slider and AP does not: AP already looked at every score.

**NDS (nuScenes detection score)** — The benchmark's one combined number:
`NDS = (5 × mAP + the five error scores) ÷ 10`, where an error score is `1 − error`, never below
0. Half of it is "did it find the objects" (mAP), half is "how well do the found boxes fit"
(position, size, heading, velocity, attribute). Megvii on the four scenes: mAP 0.601, errors
0.304 / 0.314 / 0.252 / 0.313 / 0.385 → NDS **0.644**. On ONE scene it is lower (scene-0916:
0.496), mostly because classes that do not occur there count as AP 0.

**AVE and AAE (velocity and attribute error)** — The two true-positive errors the design had left
out. AVE: the difference between the model's velocity and the label's, in m/s (x, y). A label has
no velocity of its own in nuScenes — it is computed from where the same object is in the frame
before and the frame after (position difference ÷ time difference), exactly as the devkit's
`box_velocity` does; with no neighbour it is "unknown" and that pair is not measured. AAE: 1 if
the model's attribute (`vehicle.moving`, `pedestrian.standing`, …) differs from the label's, 0 if
it is the same; a label without an attribute is not measured. Traffic cones have neither;
barriers have neither.

**Official mAP and the mean over labelled classes** — Two means of the same per-class APs. The
official one divides by all 10 classes and counts a class with no scored label as 0 (so it can be
compared with the published leaderboard, which is computed on 150 scenes where every class
occurs). The secondary one divides by the classes that do have labels here. scene-0916: 0.434 and
0.723 (6 classes labelled). The screen shows the official one large, the other next to it, and
names the classes that count as 0.

**Reference calculation** — A second, independent program that computes the same numbers from the
ORIGINAL dataset tables, sharing no code with the app (`docs/plan-feature/assets/F10/checks/
reference_eval2.js`). If the app and the reference agree, a mistake would have to be made the
same way twice. It is not the official tool; comparing with the devkit itself is a separate step.

**Time slicing (cooperative scheduling)** — Doing a long calculation in short pieces and giving
the page a turn in between, so the screen keeps redrawing. Like a cook who stirs one pot for a
few seconds and then looks at the other pans, instead of standing at one pot for a minute. Here:
the matching of a whole file (0.14 s) runs in 8 ms slices — a generator function that pauses
after each class and distance, driven by `setTimeout`. Different from a Web Worker (a second
thread): slicing stays on the page's thread and needs no copying of data.

**Linear and sRGB colour (three.js)** — A colour written `#34d399` is an sRGB value: the numbers
are spaced the way the eye sees brightness. The GPU calculates with LINEAR values (spaced the way
light adds up). three.js converts a colour to linear when it is stored (in a material or in
per-vertex colours) and back to sRGB when the picture is written to the screen. So the numbers in
a geometry's colour attribute are not the hex code you typed — `#34d399` is stored as about
(0.034, 0.651, 0.319). A check script that read them raw reported `#09a651` (Edge_F#10 Case 10).

<!-- KO (move to a localized file)
## 3D 탐지 채점 용어 (2026-11-30 — F10 단계 B, 채점)

아래 숫자는 2026-11-30에 공개된 Megvii 결과 파일을 이 앱의 네 검증 장면(162프레임)에 견주어 잰 값이다. 앱과 참조 계산이 같은 값을 낸다.

**규칙표 (`ScoringRules`)** — 벤치마크가 정하는 모든 것을 **데이터**로 적어 채점기에 건네는 것: 어떤 클래스를 세는가, 클래스마다 차에서 몇 m까지
채점하는가, 라벨과 박스 사이의 거리를 어떻게 재는가, 짝짓는 거리, 어떤 라벨을 빼는가, 클래스마다 어떤 오차가 있는가. 경기 전에 심판이 받는
규칙지와 같다: 심판(`lib/detection3d`의 채점기)은 심판 보는 법을 알 뿐, 어느 리그인지는 모른다. nuScenes의 규칙지는
`lib/nuscenes/results/rules.ts`의 `NUSCENES_DETECTION_RULES`이고, 그 값은 거기에만 있다.

**3D 결과의 판정 (found / missed / false alarm / not scored)** — 파일을 **짝짓는 거리 하나, 최소 점수 하나**로 라벨과 견준 뒤 박스마다 무엇이
됐는가. *찾음*: 모델 박스가 짝지은 라벨(짝은 목록의 한 줄이다). *놓침*: 세는 모델 박스 가운데 아무것도 짝짓지 못한 라벨. *잘못 찾음*: 그 거리
안에 같은 클래스의 남은 라벨이 없는 모델 박스. *채점 안 함*: 짝짓기 전에 규칙이 빼는 라벨이나 모델 박스(채점하지 않는 종류, 클래스의 거리 밖,
LiDAR·레이더 점이 없음, 자전거 거치대 안). 맞지도 틀리지도 않았고 어떤 숫자에도 들어가지 않는다. 3D 화면에서 **선**이 누구의 박스인지(실선 =
라벨, 점선 = 모델)를, **색**이 판정을 말한다.

**최소 점수 때문에 놓침** — 모델 박스가 바로 위에 있는데도 라벨이 놓침일 수 있다: 그 박스의 점수가 Min score 슬라이더보다 낮아서 세지 않는
것이다. 그때 패널이 "a model box is within 2 m of it, but scores 0.22"라고 적는다. 슬라이더를 내리면 그 라벨이 초록이 된다. 정밀도와 재현율은
슬라이더를 따라 움직이고 AP는 움직이지 않는 까닭이 이것이다: AP는 이미 모든 점수를 다 보았다.

**NDS (nuScenes detection score)** — 벤치마크의 합친 숫자 하나: `NDS = (5 × mAP + 오차 점수 다섯) ÷ 10`. 오차 점수는 `1 − 오차`이고 0 아래로
내려가지 않는다. 절반은 "물체를 찾았는가"(mAP), 절반은 "찾은 박스가 얼마나 잘 맞는가"(위치, 크기, 방향, 속도, 속성)다. 네 장면의 Megvii:
mAP 0.601, 오차 0.304 / 0.314 / 0.252 / 0.313 / 0.385 → NDS **0.644**. 장면 **하나**에서는 더 낮다(scene-0916: 0.496). 그 장면에 나오지 않는
클래스가 AP 0으로 세어지는 것이 큰 이유다.

**AVE와 AAE (속도 오차와 속성 오차)** — 설계가 뺐던 두 오차. AVE: 모델의 속도와 라벨의 속도의 차이(m/s, x와 y). nuScenes의 라벨에는 속도가
적혀 있지 않다. 같은 물체가 앞 프레임과 뒤 프레임에서 어디 있는지로 계산한다(위치의 차 ÷ 시간의 차). devkit의 `box_velocity`와 똑같이. 이웃
프레임이 없으면 "모름"이고 그 짝은 재지 않는다. AAE: 모델의 속성(`vehicle.moving`, `pedestrian.standing` 등)이 라벨과 다르면 1, 같으면 0.
속성이 없는 라벨은 재지 않는다. 콘과 방호벽은 둘 다 재지 않는다.

**공식 mAP와 라벨이 있는 클래스만의 평균** — 같은 클래스별 AP의 두 가지 평균. 공식 방식은 10개 클래스 전부로 나누고, 채점되는 라벨이 없는
클래스를 0으로 센다(그래서 공개된 순위표와 견줄 수 있다. 순위표는 모든 클래스가 나오는 150개 장면으로 계산한다). 보조 숫자는 여기에 라벨이 있는
클래스로만 나눈다. scene-0916: 0.434와 0.723(라벨이 있는 클래스 6개). 화면은 공식 숫자를 크게, 다른 하나를 옆에 보이고 0으로 세는 클래스의
이름을 적는다.

**참조 계산** — 같은 숫자를 데이터셋의 **원본 표**에서 계산하는, 앱과 코드를 나누지 않는 두 번째 프로그램
(`docs/plan-feature/assets/F10/checks/reference_eval2.js`). 앱과 참조가 같으면, 틀리려면 같은 실수를 두 번 따로 해야 한다. 공식 도구는
아니다: devkit 자체와 견주는 것은 별도의 일이다.

**시간 쪼개기 (time slicing, 협력적 스케줄링)** — 긴 계산을 짧은 토막으로 나누고 사이사이에 페이지에게 차례를 주어, 화면이 계속 그려지게
하는 것. 냄비 하나를 1분 내내 젓는 대신 몇 초 젓고 다른 팬을 살피는 요리사와 같다. 여기서는 파일 전체의 짝짓기(0.14초)를 8ms 토막으로
돌린다: 클래스와 거리마다 멈추는 제너레이터 함수를 `setTimeout`이 이어 돌린다. [[Web Worker]](두 번째 스레드)와 다르다: 쪼개기는 페이지의
스레드에 남아 있고 데이터를 복사해 넘길 일이 없다.

**선형 색과 sRGB 색 (three.js)** — `#34d399`라고 쓴 색은 sRGB 값이다: 눈이 밝기를 느끼는 간격으로 매긴 숫자다. GPU는 **선형** 값(빛이 더해지는
간격으로 매긴 숫자)으로 계산한다. three.js는 색을 저장할 때(머티리얼이나 꼭짓점 색에) 선형으로 바꾸고, 그림을 화면에 쓸 때 sRGB로 되돌린다.
그래서 지오메트리의 색 속성에 든 숫자는 적어 넣은 16진수 코드가 아니다. `#34d399`는 약 (0.034, 0.651, 0.319)로 저장된다. 그 숫자를 그대로
읽은 확인 스크립트가 `#09a651`이라고 알렸다(Edge_F#10 Case 10).
-->

---

## Terms added in the third round of usage fixes (2026-11-30 — the short panel, the car's marker, moments)

**Ego marker (우리 차 표시)** *(3D view)*
The flat arrow drawn on the ground at the origin of a measured (nuScenes) frame: where the
[[Ego Vehicle (에고 차량)]] is and which way it faces. Every box of such a frame is stored relative to
the car, so the car is always at (0, 0, 0) and forward is −z in the render frame — but nothing was
drawn there: its place had to be guessed from the empty patch in the LiDAR points (a LiDAR does not
see the roof it stands on), and its heading could not be seen at all. **It is a marker, not a
measurement**: its size (4 m long, 2.2 m wide) is chosen to be visible and is not the car's outline
— the legend next to it says "a marker, not its size" (Immutable Rule #6). One object, one draw
call; it never changes, because the car is the origin of every frame. The top-view editor has had
the same arrow since F8.

**Moment (순간)** *(Explore, "Largest value first")*
One row of the value-ordered result list: the best frame of a short stretch of a scene, standing for
the neighbouring frames that also match. Keyframes are about 0.5 s apart and neighbouring frames
hold nearly the same objects, so a list sorted by value was rows of the same stretch — the 20 largest
values came from 3 scenes, 17 of them within 2 s of a row above. A frame within **4 frames (about
2 s)** of a better frame of the same scene is **folded** into that frame's row, which then says
`+8 · #3–11` (eight frames folded, frames 3 to 11 covered). Nothing is removed from the search: the
counts ("177 of 404 frames match"), the timeline's bars and scene order still show every frame.
`lib/search/moments.ts` (`foldMoments`).

**Non-maximum suppression, NMS (비최대 억제)** *(detection; the idea behind "moment")*
What a detector does with its own overlapping answers: it usually proposes many boxes around one
object, so it keeps the box with the highest score and drops the others that overlap it too much,
then repeats with what is left. "Keep the best, drop what is close to it." Folding moments is the
same idea along TIME instead of over the image: take the hits from the largest value down, keep one,
and fold the hits that are close to it (here: within 4 frames in the same scene, where NMS would say
"IoU above a threshold"). Worth knowing by name because a model's result file has usually been
through NMS already — which is why two model boxes rarely sit on the same object.

**Scrolling part / pinned part (굴러가는 부분 / 고정된 부분)** *(the details panel)*
A panel of this app is a title row, a PINNED part that never scrolls (the verdict buttons, the
selected result, the conditions line) and a SCROLLING part under it. On a short window the pinned
part can eat the panel: at 1536×700 the details panel is 232 px tall, and a rejected box's reasons
and note — then pinned — left the scrolling part 0 px. The rule since this round: pin only what must
be reachable at every moment; what is needed now and then goes first in the scrolling part, and the
panel scrolls back to its top when that appears.

<!-- KO (move to a localized file)
## 찾은 것 고치기 세 번째에서 더한 용어 (2026-11-30 — 좁은 패널, 차 표시, 순간)

**Ego marker (우리 차 표시)** — 실측(nuScenes) 프레임의 원점 바닥에 그리는 납작한 화살표. 우리 차가 어디 있고 어느 쪽을 보는지를
보인다. 그런 프레임의 박스는 전부 차를 기준으로 저장돼 있어서 차는 늘 (0, 0, 0)이고 앞은 화면 좌표의 −z인데, 그 자리에는 아무것도
그려지지 않았다: 점이 비어 있는 곳(LiDAR는 자기가 올라앉은 지붕을 보지 못한다)으로 짐작해야 했고 방향은 알 수 없었다.
**표시이지 잰 것이 아니다**: 크기(길이 4m, 폭 2.2m)는 보이도록 정한 것이고 차의 윤곽이 아니다. 옆의 글이 "a marker, not its
size"라고 말한다(규칙 6). 물체 하나, 그리기 호출 한 번. 차가 모든 프레임의 원점이라 바뀌지 않는다. 위에서 본 편집 화면에는 F8부터
같은 화살표가 있었다.

**Moment (순간)** — 값 순서로 놓은 검색 목록의 한 줄. 한 장면의 짧은 구간에서 값이 가장 큰 프레임이, 함께 맞는 이웃 프레임들을
대표한다. 프레임은 약 0.5초 간격이고 이웃 프레임에는 거의 같은 물체가 들어 있어서, 값으로 줄 세우면 같은 구간이 줄지어 나왔다(위
20줄이 장면 3개, 그 가운데 17줄이 더 위에 있는 줄의 2초 안). 같은 장면의 더 좋은 프레임에서 **4프레임(약 2초)** 안에 있는
프레임은 그 줄에 **접힌다**. 줄에는 `+8 · #3–11`(여덟 프레임을 접었고 3 ~ 11번 프레임을 덮는다)이 붙는다. 검색에서 빠지는 것은
없다: 개수(`177 of 404 frames match`), 타임라인의 막대, 장면 순서는 모든 프레임을 그대로 보인다. `lib/search/moments.ts`.

**Non-maximum suppression, NMS (비최대 억제)** — 탐지 모델이 자기가 낸 겹치는 답을 정리하는 방법. 모델은 보통 물체 하나 둘레에
박스를 여러 개 내놓는다. 그래서 점수가 가장 높은 박스를 남기고, 그것과 너무 많이 겹치는 다른 박스를 지우고, 남은 것으로 같은 일을
되풀이한다. "가장 좋은 것을 남기고 가까운 것을 지운다." 순간을 접는 것은 같은 생각을 사진 위가 아니라 **시간** 위에서 하는 것이다:
값이 큰 것부터 하나를 남기고, 그것과 가까운 것(여기서는 같은 장면의 4프레임 안. NMS라면 "IoU가 기준보다 큼")을 접는다. 모델의 결과
파일은 대개 이미 NMS를 거친 것이라 같은 물체 위에 모델 박스 둘이 겹쳐 있는 일이 드물다.

**굴러가는 부분 / 고정된 부분** — 이 앱의 패널은 제목 줄, 굴러가지 않는 **고정된 부분**(판정 버튼, 고른 결과, 조건 줄), 그 아래의
**굴러가는 부분**으로 돼 있다. 세로가 짧은 창에서는 고정된 부분이 패널을 다 차지할 수 있다: 1536×700에서 패널은 232px이고, 반려한
박스의 사유와 메모(그때는 고정)가 굴러가는 부분을 0px로 만들었다. 이번부터의 규칙: 늘 닿아야 하는 것만 고정한다. 가끔 필요한 것은
굴러가는 부분의 맨 앞에 두고, 그것이 나타나면 패널을 맨 위로 되돌린다.
-->

## Side / Front View Terms (F11 — dragging a box's height)

> Added with the F11 design doc (2026-12-02), before the feature was built; brought in line with
> what was built the same day (`post-mvp-checklist.md` → F11).

**Side view / front view (옆에서 본 화면 / 앞에서 본 화면)** *(F11)*
Two more drawings of the ONE box being edited, next to the top view — like the elevations next to
a floor plan. The side view looks at the box from its right-hand side: across is the box's length,
up is its height. The front view faces the front of the box: across is its width, up is its height.
A top view cannot show height; these two can, so the height and how high the box sits are dragged
here. Showing all three (top, side, front) is a common layout in 3D box labelling tools.

**Box axes (박스의 축)** *(F11)*
The box's OWN directions: front–back (along its length), left–right (along its width), up–down.
A box that stands at an angle has axes that are not the screen's. The side and front views are
drawn along the box's axes, so the box is always an upright rectangle in them; the top view is
drawn along the car's (front of the car up). "Front", "Length" and "Width" always mean the box's.

**Slab (조각)** *(F11)*
Which LiDAR points a side or front view draws: only those within the box's thickness (plus a
small margin) in the direction the view looks along — one slice of bread, seen from its cut face.
Without it the parked car next door and the wall behind would be drawn on top of the box.

**Top handle / bottom handle (윗변 손잡이 / 아랫변 손잡이)** *(F11)*
The two squares of a side / front view. Dragging the top one changes the height and leaves the
bottom of the box where it is; dragging the bottom one moves the bottom and leaves the top where
it is (so both "Height" and "Up/down" change). Dragging the box itself moves it up or down whole.
The whole edge is the handle, not only its square; on a box under 18 px high on screen only the
box is offered and the view says "Zoom in for the edges".

<!-- KO (move to a localized file)
## 옆 / 앞 화면 용어 (F11 — 박스의 높이를 끌어서 고치기)

> F11 설계 문서와 함께 적었다(2026-12-02, 만들기 전). 실제로 만든 것은 기능이 끝나면
> `post-mvp-checklist.md`의 F11 항목에 있다.

**옆에서 본 화면 / 앞에서 본 화면 (side view / front view)** — 고치는 박스 하나를 그린 그림 둘. 위에서 본 화면 옆에 놓인다.
집의 평면도 옆에 놓는 옆모습 그림(입면도)과 같다. 옆 화면은 박스의 오른쪽 옆구리에서 본 것으로 가로가 길이, 세로가 높이다.
앞 화면은 박스의 앞을 마주 본 것으로 가로가 폭, 세로가 높이다. 위에서 보면 높이가 보이지 않지만 이 둘에서는 보이므로, 높이와
위아래 자리는 여기서 끌어서 고친다. 셋(위, 옆, 앞)을 함께 놓는 것은 3D 박스 라벨링 도구에서 흔한 배치다.

**박스의 축 (box axes)** — 박스 자신의 방향: 앞-뒤(길이 방향), 왼쪽-오른쪽(폭 방향), 위-아래. 비스듬히 선 박스의 축은 화면의
가로세로와 다르다. 옆 / 앞 화면은 박스의 축을 따라 그리므로 박스가 언제나 반듯한 직사각형이다. 위에서 본 화면은 우리 차의 축
(차의 앞이 위)을 따른다. "앞(front)", "Length", "Width"는 언제나 박스의 것이다.

**조각 (slab)** — 옆 / 앞 화면이 그리는 점의 범위. 화면이 바라보는 방향으로 박스의 두께(와 조금의 여유) 안에 든 점만 그린다.
식빵 한 장을 잘라 단면을 보는 것과 같다. 자르지 않으면 옆에 주차된 차와 뒤의 벽이 박스 위에 겹쳐 그려진다.

**윗변 손잡이 / 아랫변 손잡이 (top handle / bottom handle)** — 옆 / 앞 화면의 작은 네모 둘. 윗변의 것을 끌면 높이가 바뀌고
박스의 바닥은 그 자리에 있다. 아랫변의 것을 끌면 바닥이 움직이고 윗면은 그 자리에 있다(그래서 "Height"와 "Up/down"이 함께
바뀐다). 박스 안쪽을 잡고 끌면 박스가 통째로 위아래로 움직인다. 네모만이 아니라 변 전체가 잡힌다. 화면에서 박스가 18px보다 낮으면
박스만 잡히고 화면이 "Zoom in for the edges"라고 적는다.
-->

## Terms added in the fourth round of usage fixes (2026-12-02 — box editing: #24, #28, #25, #26)

> Written with the fixes. What was built is in `post-mvp-checklist.md` → "Usage findings fixed —
> fourth round".

**Left (rejected, not edited yet / 남은 반려)** *(#24)*
A rejected box that has no edit yet — still to be corrected. Shown as `· 2 left` after the
rejected count. Like a to-do list where the job (the verdict "rejected") is not erased when it is
done; it gets a tick (an edit) instead. The verdict stays `rejected` because the label WAS wrong;
"left" is worked out from "is there an edit?", never stored. The rejected walk (N / P, ‹ ›) visits
only boxes left.

**Distance to the real label, live (진짜 라벨과의 거리, 바로)** *(#28)*
In practice mode, after "Reveal answers": how far the box ON SCREEN — also while it is being
dragged, before anything is stored — is from the nuScenes label the practice set was made from:
centre (m), size (m), heading (°), each "as the practice set had it → as it is now", green when
closer. Like a GPS that keeps saying "120 m → 80 m" while you walk, instead of once at the end.

**View under the pointer (포인터 아래 화면)** *(#25)*
Which of the editor's three views the arrow keys follow. Over the top view (or anywhere else) they
move the box along the screen of the top view, as before; over the side or front view they move
it along THAT view's screen — so → in the side view is "toward the box's front", whatever its
heading. The front view looks AT the box's front, so its → is the box's LEFT (like a person facing
you: your right is their left). The view in charge gets a sky border and a keys line.

**Lit size edges (켜지는 크기 변)** *(#26)*
Pointing at (or typing in) the Length or Width field lights, in amber, the edges whose length that
number is: Width = the front (sky) edge and the back edge; Length = the two side edges; plus the
matching side or front view. A name such as `Width 4.74 m` is put next to them where it covers
nothing. Like a ruler laid on the drawing when you read a dimension off a plan. Needed because a
box's Length / Width are the box's own (front–back / left–right), not the screen's — 27% of the
boxes are wider than long (a bicycle rack: Width 4.74 m, Length 1.34 m).

<!-- KO (move to a localized file)
## 찾은 것 고치기 네 번째에서 더한 용어 (2026-12-02 — 박스 수정: 24, 28, 25, 26)

**남은 반려 (left)** — 반려했고 아직 고치지 않은 박스. 반려 개수 뒤의 `· 2 left`. 할 일 목록에서 끝낸 일을 지우지 않고 체크 표시를
하는 것과 같다: 판정("반려")은 그대로 두고(라벨이 틀렸던 것은 사실이므로) 수정이 있으면 끝난 것으로 친다. 저장하지 않고 "수정이
있는가"에서 계산한다. 반려 넘기기(N / P, ‹ ›)는 남은 박스만 간다.

**진짜 라벨과의 거리, 바로 (distance to the real label, live)** — 연습 모드에서 `Reveal answers`를 누른 뒤, 화면의 박스(끄는 중의
저장 전 모습까지)가 연습 세트를 만든 원래 nuScenes 라벨에서 얼마나 떨어졌는지: 가운데(m), 크기(m), 방향(°)을 "연습 세트의 값 →
지금 값"으로, 가까워지면 초록. 걷는 동안 "120m → 80m"를 계속 말해 주는 내비게이션과 같다.

**포인터 아래 화면 (view under the pointer)** — 화살표 키가 따르는 화면. 위에서 본 화면(또는 그 밖)이면 전처럼 그 화면의 방향,
옆 / 앞 화면이면 그 화면의 방향으로 옮긴다. 그래서 옆 화면의 →는 박스가 어느 쪽을 보든 "박스의 앞으로"다. 앞 화면은 박스의 앞을
마주 보므로 그 화면의 →는 박스의 왼쪽이다(마주 선 사람의 오른손은 내 왼쪽에 있다). 키를 받는 화면은 하늘색 테두리와 안내 한 줄.

**켜지는 크기 변 (lit size edges)** — Length나 Width 칸을 가리키거나 칸에 입력하면, 그 숫자가 길이인 변이 호박색으로 켜진다: Width =
앞(하늘색) 변과 뒤 변, Length = 두 옆 변, 그리고 그 치수가 가로인 옆 / 앞 화면. `Width 4.74 m` 같은 이름이 아무것도 덮지 않는 자리에
붙는다. 도면에서 치수를 읽을 때 자를 대 보는 것과 같다. 박스의 Length / Width는 화면이 아니라 박스 자신의 것(앞뒤 / 좌우)이고, 박스의
27%는 길이보다 폭이 길다(자전거 거치대: 폭 4.74m, 길이 1.34m).
-->

## Streaming Replay Terms (F14, 2026-12-08)

**Sweep (스윕)**
One full turn of the LiDAR: about 34,700 points, 20 times a second. nuScenes stores every sweep,
but puts hand-made labels only on some of them — the keyframes. The rest of the app shows keyframes
only (2 a second, thinned to about 5,400 points); the Stream mode shows every sweep. Like a film
where only every tenth frame has subtitles: the other frames exist, they just have no subtitle.

**Keyframe vs sweep (키프레임과 sweep)**
A keyframe is a moment with labels (boxes a person drew). Between two keyframes there are about nine
more sweeps with points but NO boxes. Any box drawn there is filled in, not measured.

**Log replay (로그 재생) / streaming replay (스트리밍 재생)**
Sending a RECORDED drive again at the pace it was recorded at, so the receiving side has to cope
with it the way it would with a live source. The industry term is log replay. It is not live data:
the drive ended long ago, you can pause and jump, and labels exist. Like watching a recorded match
"as live" — the broadcast runs in real time, but the match is over.

**Recording bundle (녹화 묶음)**
What the replay server reads: one folder per scene with `index.json` (every message in sending
order, with times, ego poses, the boxes) and `data.bin` (the points and photos back to back). Made
once by `scripts/prep_replay.py`; kept outside the repository.

**WebSocket**
One connection that stays open, over which both sides can send a message at any moment. `fetch` is
"ask once, get one answer"; a WebSocket is a phone call that stays connected. The stream uses it
because the server pushes 30 messages a second and the browser sends commands back.

**Schema / Protobuf (스키마 / 프로토버프)**
A schema is a file that writes down the shape of every message (`proto/replay/v1/replay.proto`).
Protobuf is the format and the tool: from that one file it generates Java code for the server and
TypeScript code for the browser, so the two cannot disagree about a field. Like one TypeScript
`interface` shared by two programs written in different languages. Messages are compact bytes, not
readable text.

**Backpressure (밀림) and the drop rule (버리는 규칙)**
Backpressure is what happens when messages arrive faster than they can be handled: they pile up. If
they are simply queued, memory grows and the screen shows an ever older moment. The drop rule: keep
only the NEWEST sweep waiting; when a newer one arrives, throw the waiting one away and count it.
Like a live scoreboard that shows the latest score instead of working through every score it missed.
The same rule runs on the server for a slow connection, and the screen shows both counts.

**Web Worker**
A second thread in the browser, with no access to the page. Work done there does not stop the
screen from drawing. The stream's worker owns the WebSocket, decodes the messages, does the point
math and decodes the photos.

**Transfer (소유권 넘기기) and the buffer pool (버퍼 풀)**
Handing a block of memory from one thread to another WITHOUT copying it: afterwards the sender can
no longer use it. The stream has three pairs of point buffers that travel worker → screen → worker,
again and again — a pool. Nothing new is allocated per sweep, and because a sweep can only be handed
over in a free pair, the pool also limits how many sweeps can be in flight. Like three trays in a
canteen: food is served only when a tray has come back.

**Epoch (세대 번호)**
A number the browser raises with every "open scene" and every jump; the server stamps everything it
sends afterwards with it. A message that was already on its way when the user jumped carries the old
number and is ignored. Like a queue ticket series that restarts: tickets of the old series are no
longer called.

**Measured / interpolated / held box (잰 / 채운 / 붙잡아 둔 박스)**
What a box on the stream is. `measured`: the label of this very moment (a keyframe) — solid line.
`interpolated`: between two keyframes, the box partway along a straight line from one label to the
next — dashed. `held`: after the last label there is nothing to interpolate towards, so the last
label is kept as it is — dashed. Only `measured` is data; the other two are estimates and are always
shown as such (Immutable Rule #6).

**Time alignment (시각 맞추기) / photo offset (사진 시각 차이)**
The camera and the LiDAR do not fire together (sweeps every 50 ms, photos about every 83–100 ms). The
stream shows, next to each sweep, the photo whose time is CLOSEST, and writes the difference
(`photo −35 ms` = the photo was taken 35 ms before the sweep) instead of pretending they are the same
instant.

**Ego pose per sweep (sweep마다의 차 위치)**
Every sweep and every photo comes with where the car was at that instant. The stream draws each
sweep in the frame of the car AT THAT SWEEP (the car at the origin) and brings the boxes — stored in
the map frame — into the same frame with that pose. So a parked car stays put on screen relative to
the ground while our car drives past it.

**Playback clock (재생 시계)**
The server's answer to "where in the recording are we now?", computed from one remembered pair
("at real time A we were at position P") and the speed. Each message is sent when this clock reaches
its time — not "50 ms after the previous one" — so one late message does not make every later one
late.

**Reconnect with backoff (간격을 늘려 가며 다시 연결)**
When the connection drops the browser tries again after 1 s, then 2, 4, 8, and then every 10 s, and
on success sends again which scene, where, how fast and whether it was playing. Waiting longer each
time keeps a dead server from being hammered.

**Virtual thread (가상 스레드, Java)**
A very cheap thread managed by the Java runtime instead of the operating system (Java 21+). The
server gives every connection two, so "sleep until the next message is due, then send it" can be
written as plain step-by-step code. Node does the same job with one event loop and callbacks.

**WebSocket compression (permessage-deflate, WebSocket 압축)**
An optional add-on of WebSocket: both sides agree, when the connection opens, to compress every
message (the same algorithm as a zip file). Browsers always offer it and most servers accept it by
default. It pays for text; it does not pay for this stream — LiDAR points already cut to small
integers shrink to about two thirds, a JPEG photo not at all, and the server spent most of its
time between two sweeps compressing. The replay server refuses the offer.

**System timer tick (타이머 한 칸)**
"Wait 20 ms" is not exact: the operating system wakes waiting programs on a tick. On Windows the
tick can be as coarse as 15.6 ms (and Windows decides, per process), so a wait can end up to one
tick late. The server's sending times therefore jitter by up to a tick; they do not drift, because
each message is scheduled against the playback clock.

**Thread interrupt (스레드 인터럽트, Java)**
The Java way to tell a thread "stop what you are doing". It has one surprising side effect: if the
thread is reading a file through a `FileChannel` at that moment, Java closes the channel — for
every thread that uses it. The replay server shares one recording file between all connections, so
it wakes its threads instead of interrupting them and reopens the file if it was closed anyway.

**Moment bridge (순간을 이어 가는 다리) — F14 follow-up**
Carrying the MOMENT (a time inside a scene) between the keyframe view and Stream, the way the
selected object is already carried between all modes. Going over, the frame on screen gives its
time and Stream opens there, paused; coming back, the labelled frame nearest to the sweep on screen
is opened. It needs no conversion because a frame's `timestamp` and the stream's label times are
the same nuScenes clock value. Like a bookmark that works in both a book's chapter list and its
audiobook: one position, two ways of reading it.

**Nearest labelled frame (가장 가까운 라벨의 프레임)**
Stream can stop at any of about 400 sweeps; the keyframe view has only the 41 moments with labels.
Coming back, the frame whose label time is closest to the sweep on screen is chosen (exactly
halfway: the earlier one). After the last label that is the last frame.

<!-- KO (move to a localized file)
## 스트리밍 재생 용어 (F14, 2026-12-08)

**sweep (스윕)** — LiDAR가 한 바퀴 돈 것 하나: 점 약 34,700개, 초당 20번. nuScenes는 sweep을 모두 저장하지만 사람이 그린 라벨은
그 가운데 일부(키프레임)에만 붙인다. 앱의 다른 모드는 키프레임만(초당 2번, 약 5,400개로 솎은 점) 보여 주고 Stream은 sweep을 모두
보여 준다. 열 장에 한 장만 자막이 있는 영화와 같다: 나머지 장면도 있지만 자막이 없을 뿐이다.

**키프레임과 sweep** — 키프레임은 라벨(사람이 그린 박스)이 있는 순간이다. 두 키프레임 사이에는 점은 있고 박스는 **없는** sweep이
아홉 개쯤 더 있다. 거기 그려지는 박스는 잰 것이 아니라 채운 것이다.

**로그 재생 (log replay) / 스트리밍 재생** — **녹화한** 주행을 원래 찍힌 속도로 다시 보내서, 받는 쪽이 실제 원천을 대하듯 다루게
하는 것. 업계 말이 로그 재생이다. 실시간 데이터가 아니다: 주행은 오래전에 끝났고, 멈추고 건너뛸 수 있고, 라벨이 있다. 끝난 경기를
"생중계처럼" 다시 보는 것과 같다 — 방송은 실제 속도로 흐르지만 경기는 끝나 있다.

**녹화 묶음** — 재생 서버가 읽는 것. 장면마다 폴더 하나: `index.json`(보낼 순서의 메시지 목록, 시각, 차 위치, 박스)과
`data.bin`(점과 사진을 이어 붙인 것). `scripts/prep_replay.py`가 한 번 만들고 저장소 밖에 둔다.

**WebSocket** — 열어 둔 채로 양쪽이 아무 때나 메시지를 보낼 수 있는 연결. `fetch`가 "한 번 묻고 한 번 답 받기"라면 WebSocket은
끊지 않은 전화 통화다. 서버가 초당 30개쯤을 밀어 보내고 브라우저가 명령을 되보내야 해서 쓴다.

**스키마 / Protobuf** — 스키마는 메시지의 모양을 적어 둔 파일(`proto/replay/v1/replay.proto`). Protobuf는 그 형식이자 도구다: 그
파일 하나에서 서버의 Java 코드와 브라우저의 TypeScript 코드를 만들어 내므로 두 쪽이 칸 하나를 두고 어긋날 수 없다. 다른 언어로 쓴
두 프로그램이 TypeScript `interface` 하나를 함께 쓰는 것과 같다. 메시지는 읽을 수 있는 글자가 아니라 압축된 바이트다.

**밀림 (backpressure)과 버리는 규칙** — 밀림은 메시지가 처리 속도보다 빨리 올 때 생기는 일: 쌓인다. 그냥 줄 세우면 메모리가 늘고
화면은 점점 과거를 보여 준다. 버리는 규칙: 기다리는 sweep은 **가장 새 것 하나만**. 더 새 것이 오면 기다리던 것을 버리고 센다.
놓친 점수를 하나하나 보여 주지 않고 지금 점수를 보여 주는 전광판과 같다. 서버도 느린 연결에 같은 규칙을 쓰고, 화면은 두 숫자를 다 보인다.

**Web Worker** — 브라우저의 두 번째 스레드. 페이지에 닿지 못한다. 거기서 하는 일은 화면 그리기를 멈추지 않는다. Stream의 Worker가
WebSocket을 쥐고, 메시지를 풀고, 점 계산을 하고, 사진을 푼다.

**소유권 넘기기 (transfer)와 버퍼 풀** — 메모리 덩어리를 **복사하지 않고** 한 스레드에서 다른 스레드로 건네는 것. 건넨 쪽은 더 쓸 수
없다. Stream에는 점 버퍼가 세 쌍 있고 Worker → 화면 → Worker로 계속 돈다(풀). sweep마다 새로 잡는 것이 없고, sweep은 빈 쌍에 담겨야
건넬 수 있으므로 풀이 "동시에 떠 있는 sweep의 수"도 정한다. 식당의 쟁반 세 개와 같다: 쟁반이 돌아와야 음식이 나간다.

**세대 번호 (epoch)** — 브라우저가 "장면 열기"와 이동 때마다 올리는 번호. 서버는 그 뒤에 보내는 모든 것에 그 번호를 찍는다. 이동하는
순간 이미 오고 있던 메시지는 옛 번호라 무시된다. 번호표가 새 묶음으로 바뀌면 옛 묶음의 번호는 부르지 않는 것과 같다.

**잰 / 채운 / 붙잡아 둔 박스 (measured / interpolated / held)** — Stream의 박스가 무엇인가. `measured`: 바로 이 순간(키프레임)의
라벨 — 실선. `interpolated`: 두 키프레임 사이에서 앞 라벨과 뒤 라벨을 직선으로 이은 길의 중간 — 점선. `held`: 마지막 라벨 뒤에는
이어 갈 곳이 없어 그 라벨을 그대로 둔 것 — 점선. 데이터는 `measured`뿐이고 나머지 둘은 추정이며 늘 그렇게 보인다(규칙 #6).

**시각 맞추기 / 사진 시각 차이** — 카메라와 LiDAR는 같은 순간에 찍히지 않는다(sweep은 50ms마다, 사진은 약 83 ~ 100ms마다). Stream은
sweep 옆에 **가장 가까운 시각의** 사진을 보이고 차이를 적는다(`photo −35 ms` = 사진이 sweep보다 35ms 먼저). 같은 순간인 척하지 않는다.

**sweep마다의 차 위치** — sweep과 사진마다 그 순간 차가 어디 있었는지가 함께 온다. Stream은 sweep을 **그 sweep의 순간의 차** 기준(차가
원점)으로 그리고, 지도 기준으로 저장된 박스를 그 위치로 같은 기준에 옮긴다. 그래서 우리 차가 지나가는 동안 서 있는 차는 땅에 붙어 있다.

**재생 시계** — "지금 녹화의 어디인가"에 대한 서버의 답. "실제 시각 A에 위치 P였다"는 기억 하나와 속도에서 계산한다. 메시지는 이
시계가 그 시각에 닿을 때 보낸다("앞 것 뒤 50ms"가 아니다). 그래서 하나가 늦어도 그 뒤가 줄줄이 늦지 않는다.

**간격을 늘려 가며 다시 연결 (backoff)** — 연결이 끊기면 1초 뒤, 다음은 2 · 4 · 8초, 그 뒤로는 10초마다 다시 해 보고, 붙으면 어느
장면 · 어디 · 속도 · 재생 중이었는지를 다시 보낸다. 점점 길게 기다려서, 죽은 서버를 두드려 대지 않는다.

**가상 스레드 (Java)** — 운영체제가 아니라 Java 실행 환경이 관리하는 아주 가벼운 스레드(Java 21부터). 서버는 연결마다 둘을 주어
"다음 메시지 시각까지 잔다 → 보낸다"를 차례대로 읽히는 코드로 쓴다. Node는 같은 일을 이벤트 루프 하나와 콜백으로 한다.

**WebSocket 압축 (permessage-deflate)** — WebSocket의 선택 기능: 연결을 맺을 때 양쪽이 합의하면 메시지마다 압축한다(zip과 같은
방식). 브라우저는 늘 제안하고 서버는 대개 기본으로 받아들인다. 글자에는 이득이지만 이 스트림에는 아니다: 작은 정수로 깎은 LiDAR
점은 3분의 2로만 줄고 JPEG 사진은 줄지 않는데, 서버는 두 sweep 사이 시간의 대부분을 압축에 썼다. 재생 서버는 이 제안을 받지 않는다.

**타이머 한 칸 (system timer tick)** — "20ms 기다리기"는 정확하지 않다. 운영체제는 기다리는 프로그램을 일정한 칸마다 깨운다.
Windows에서는 그 칸이 15.6ms까지 거칠 수 있고(프로세스마다 Windows가 정한다), 그래서 기다리기가 한 칸까지 늦게 끝날 수 있다.
서버가 보내는 시각은 한 칸만큼 흔들리지만 밀려 쌓이지는 않는다(메시지마다 재생 시계에 맞춰 보내므로).

**스레드 인터럽트 (Java)** — 스레드에게 "하던 일을 멈춰라"고 알리는 Java의 방법. 뜻밖의 부작용이 하나 있다: 그 스레드가 그 순간
`FileChannel`로 파일을 읽고 있으면 Java가 그 채널을 닫는다 — 그 채널을 쓰는 모든 스레드에게. 재생 서버는 녹화 파일 하나를 모든
연결이 함께 쓰므로, 스레드를 인터럽트하지 않고 깨우며, 그래도 닫혔으면 파일을 다시 연다.

**순간을 이어 가는 다리 (moment bridge) — F14 후속** — 장면 안의 한 시각(순간)을 키프레임 화면과 스트리밍 사이에서 넘겨 주는 것.
고른 물체는 이미 모든 모드를 넘어간다. 가는 길에는 지금 프레임의 시각에서 스트리밍이 멈춘 채 열리고, 오는 길에는 화면에 보이던
sweep과 가장 가까운 라벨의 프레임이 열린다. 프레임의 `timestamp`와 스트림의 라벨 시각이 같은 시계의 값이라 변환이 없다. 책의
목차와 오디오북 양쪽에서 통하는 책갈피와 같다: 자리는 하나, 읽는 방식이 둘.

**가장 가까운 라벨의 프레임** — 스트리밍은 약 400개의 sweep 어디에서나 멈출 수 있지만 키프레임 화면에는 라벨이 있는 41개의 순간뿐이다.
돌아올 때는 화면의 sweep과 라벨 시각이 가장 가까운 프레임을 고른다(딱 가운데면 앞 프레임). 마지막 라벨 뒤라면 마지막 프레임이다.
-->
