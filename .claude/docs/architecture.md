# 데이터 구조, 상태 흐름
## 데이터 모델, 상태 흐름, 폴더 구조 상세

# Architecture

**Current Status: MVP (Steps 1–11) complete.** Post-MVP: **F1 ✅** (visual impact pass — point-cloud
depth color, 3D hover, `<Html>` labels). **F2-A ✅ Done** (nuScenes real-3D): lib core (transforms /
projection / parser), offline prep + sample data (`scripts/prep_nuscenes.py` →
`public/sample-data/nuscenes/`, scene-0916), **and UI integration** — dataset switcher +
Estimated/Measured badge (Header), measured 3D boxes with quaternion rotation, projected 2D boxes +
selection sync, a `lib/selectors` distance filter (per-dataset slider swap), and per-dataset 3D camera
framing + fog. **F2-B ✅ Done** (real LiDAR point cloud): offline `.pcd.bin` decode + voxel-grid
decimation in the prep script, `sensorToGlobal` transform, aligned `pointCloud` from the parser,
optional `Point3D.detectionId`, and the `selectVisiblePoints` selector (LiDAR/environment points always
shown). **F2-C ✅ Done** (sequence + tracking + autoplay): the `instance` token gives cross-frame
identity, so on nuScenes `selectedObjectId` SURVIVES a frame switch (tracking; COCO still clears —
unstable ids), a Timeline play/pause control steps the keyframes at ~2 Hz (pure `nextFrameIndex` in
`lib/sequence/`), and the nuScenes 3D camera no longer remounts/bounces per frame (dataset-aware
`Viewer3D` key + frozen initial framing). **F2-D ✅ Done** (motion/camera polish): an opt-in
Fixed/Follow camera toggle aims OrbitControls at the selected box (`selectFollowTarget`, falls back to
fixed), and during autoplay every box tweens between keyframes (position `lerpVec3` + rotation
`slerpQuat` in `lib/geometry/interpolation.ts`) while paused/scrubbing shows the exact measured
keyframe (Rule #6); the LiDAR cloud stays per-keyframe snap. **F2-E** (2026-10-25): measured
frames no longer render the parser's placeholder `confidence: 1.0` as a score — `frameHasConfidence`
(pure, keyed on `Frame.source`) swaps every confidence surface to "—" / a note (Rule #6). 206 tests.
**F2 complete.** **F3 ✅ Done** (2026-11-25, no-scroll workspace): a full-viewport `WorkspaceShell`
grid (top bar · filter bar · list | 3D | camera / details · timeline) replaces the stacked 12-column
page; the shell sizes every pane and the viewers only fill their cell; the object list, class counts
and timeline badges all count `detections3D` (the 3D view's basis); shared panel styling lives in
`components/workspace/Panel.tsx`. 213 tests. See "Layout (F3 workspace)".
For step-by-step history and per-Step decisions, see `mvp-checklist.md` (🔒 frozen).
Post-MVP feature work (in progress) is tracked in `post-mvp-checklist.md`.
For the original vision behind these decisions, see `docs/PROJECT_DESIGN.md` (read-only).
For Step 9.5 UI feature candidates and adopt/exclude rationale, see `mvp-checklist.md` → "Step 9.5 — UI Density & Polish"
(adopted phases + "Excluded from Step 9.5"). The longer private note it was drawn from (`docs/etc/NEW_UI.md`) is no longer kept.
<!-- KO (move to a localized file)
Step 9.5 UI 기능 후보와 채택/제외 이유는 `mvp-checklist.md`의 "Step 9.5 — UI Density & Polish"(채택한 단계 + "Excluded from
Step 9.5")에 있다. 그 근거가 된 더 긴 비공개 메모(`docs/etc/NEW_UI.md`)는 더 이상 보관하지 않는다.
-->

## Folder Structure

The project is an **nx monorepo**. All Step 1–10 work happens inside the
`ai_detection_viewer_client` Next.js app. The backend app is out of MVP scope.

**(F14, 2026-12-08)** There is now one server, built by Gradle and not part of Nx:
`apps/replay_server/` (Spring Boot — see "Streaming replay (F14)"). The message contract is
`proto/replay/v1/replay.proto` at the repository root; the app's side of it is `src/lib/replay/`
(pure logic + the generated `gen/`) and `src/components/replay/` (worker, Stream mode). The unused
NestJS skeleton (`apps/ai_detection_viewer_server*`) was removed.

```
apps/ai_detection_viewer_client/
├── src/
│   ├── app/                # Next.js app router pages
│   │   └── page.tsx        # per-dataset load (COCO: parseCoco→enrich / nuScenes: parseNuScenes, F2-A) → auto-select frame → Header(switcher+badge) + Filters + Viewer2D + <Viewer3D/> + ObjectList + AnalyticsPanel + Timeline. Derives 2D + 3D visible-id sets (∩ distance filter). F2-C: `tracksAcrossFrames` (nuScenes) drives dataset-aware frame-switch selection (keep vs clear) + dataset-aware `Viewer3D` key (stable vs `frame.id`) + an `isPlaying` autoplay timer (nextFrameIndex @ ~2 Hz). F2-D: a page-level `cameraMode` (`'fixed'|'follow'`, nuScenes-only view flag, reset to fixed on dataset switch) + a `nextFrame` memo (the upcoming keyframe) are threaded to Viewer3D for camera-follow + box-tween. **F3:** renders every state (loading / error / empty / loaded) inside `WorkspaceShell` (one slot per pane; the Header stays live so the dataset switcher works while loading or after an error); `ObjectList` gets the 3D visible set; viewer name tags (`label3D` / `label2D`) are chosen from `Frame.source` (Rule #6).
│   │                       # F7: nuScenes comes from a scene catalog (useScenes); page state adds requestedScene,
│   │                       #     search conditions and hit order; three modes (explore | review | evaluate). See
│   │                       #     "Scenes, Chunked Loading and Search (F7)" below.
│   ├── components/
│   │   ├── workspace/      # ✅ F3 — the workspace frame + shared panel look
│   │   │   ├── WorkspaceShell.tsx  # zone layout only (no state): topBar, filterBar, list, main, camera, details, timeline slots + cameraAspect; exports TIMELINE_ROW_HEIGHT_CLASS
│   │   │   ├── Panel.tsx           # PANEL_CLASS, SECTION_TITLE_CLASS, PanelTitle, PanelHeader (32px title row), ViewerLabel (viewer corner tag)
│   │   │   ├── useScrollSelectedIntoView.ts  # ✅ F5 — keep the selected <li> of a scrolling list in view (moved out of ObjectList unchanged; shared with the result list)
│   │   │   └── index.ts            # barrel
│   │   ├── dataset/        # ✅ F7 — loading hooks (they hold results; parsing stays in lib/)
│   │   │   ├── useDataset.ts        # one single-file dataset (COCO): fetch → lib/data/buildFrames; state loading | ready | failed
│   │   │   ├── useScenes.ts         # nuScenes: catalog → the requested scene first → the other scenes in the background (2 at a time);
│   │   │   │                        #   returns {status, error, catalog, onScreen, pending, library, retry}; the previous scene stays
│   │   │   │                        #   on screen until the next is ready; a failed / empty scene never replaces it
│   │   │   ├── useFramePoints.ts    # the current frame's points file (+ N frames ahead), last `keep` kept; inline | ready | loading | failed
│   │   │   └── index.ts             # barrel
│   │   ├── scenes/         # ✅ F7 — choosing the scene
│   │   │   ├── ScenePicker.tsx      # button + ‹ › + list (day / night, drive, "1 drive · N scenes", frames, boxes, one stat per scene; (F10) an optional mark under the name — the page passes the dataset split)
│   │   │   └── index.ts             # barrel
│   │   ├── detection-results/ # ✅ F10 — uploaded 3D detection results (see "3D detection results (F10)" below). Presentation and hooks; reading, wording and scoring are in lib/
│   │   │   ├── useDetectionResults.ts   # the uploaded file: reading (Worker) → `candidate` → confirm / cancel → `loaded`; `upload` (reading / rejected). Tab memory only
│   │   │   ├── result-file.worker.ts    # feeds File.stream() to readResultStream; holds no logic
│   │   │   ├── ModelMenu.tsx            # the model chip as a menu: which model, Upload 3D results…, Download sample results, Remove uploaded results
│   │   │   ├── ResultFileDialogs.tsx    # (step C) "Use these 3D results?" and "This file cannot be used"; Escape / Tab stay in the dialog; click shield
│   │   │   ├── useModelBoxesOnScreen.ts, useFrameModelBoxes.ts   # the frame's model boxes at the bar's score and classes
│   │   │   ├── useDetectionScoring.ts   # matching once per file (8 ms slices), scores per file / scene / split, counts per slider step
│   │   │   ├── ResultList3D.tsx, DetectionResultsPanel.tsx, MatchChoice.tsx, ModelBoxLegend.tsx
│   │   │   └── index.ts                 # barrel
│   │   ├── explore/        # ✅ F7 — Explore mode UI. Presentation only; all logic is in lib/search
│   │   │   ├── ExploreBar.tsx       # filter slot: condition chips, "+ condition" dialog, presets, "N of M frames match", Reset
│   │   │   ├── ExploreResults.tsx   # list slot: one row per hit (thumbnail, scene, frame, value), order select
│   │   │   ├── SearchPanel.tsx      # details slot: this frame's value per condition, matches per scene, `pinned` slot
│   │   │   └── index.ts             # barrel
│   │   ├── camera/         # ✅ F6 — the six-camera UI (see "Six Cameras (F6)" below)
│   │   │   ├── CameraStrip.tsx      # the thumbnail row: props cameras (CameraThumb {name, imageUrl, marker?, badge?}), activeName, onSelect, shortcutHint?, slots? (fixed cell count). Knows nothing about review / evaluation. + CameraStripPlaceholder (loading)
│   │   │   ├── useActiveCamera.ts   # which camera the large image shows: follows the selection (pickCamera, decided while rendering), setCamera for a manual choice, resetCamera. View state, not a selection (Rule #2)
│   │   │   ├── usePhotoPreload.ts   # fetches a list of photo URLs in the background, 3 at a time (the list comes from lib/cameras/preload).
│   │   │   │                        #   F7: remembers only the last `keep` photos; no start delay when the list's first photo was already requested
│   │   │   └── index.ts             # barrel
│   │   ├── sample-check/   # ✅ F7.5 — the false-alarm sample check (see "Trustworthy Evaluation (F7.5)" below)
│   │   │   ├── useSampleCheck.ts            # derived state only: availability, population → seeded order → sample, summary, the current box (= selectedObjectId)
│   │   │   ├── useSampleCheckController.ts  # useSampleCheck + the actions (enter / exit, open, judge → next unjudged, clear, step, exportFile); SAMPLE_SCOPE; MIN_LOOK_MS
│   │   │   ├── SampleBar.tsx / SampleList.tsx / SamplePanel.tsx / icons.tsx   # filter-bar, list and details slots during the check. Presentation only
│   │   │   └── index.ts
│   │   ├── evaluation/     # ✅ F5 — camera-detection evaluation UI (see "Evaluation (F5)" below). Presentation only; all logic is in lib/evaluation
│   │   │   ├── IouChoice.tsx          # ✅ F7.5 — Min overlap (IoU) 0.3 | 0.5, in the filter bar's `afterMetric` slot
│   │   │   ├── EvaluationReport.tsx   # ✅ F7.5 — the report over the list + 3D view: conditions, totals, false alarms / sample estimate; hosts the two tables
│   │   │   ├── DriveTable.tsx         # ✅ F7.5 — recall per drive (8 rows on the shipped data)
│   │   │   ├── DayNightByDistance.tsx # ✅ F7.5 — day vs night per 10 m band, "night = 1 drive", the distance-mix sentence
│   │   │   ├── ModeSwitch.tsx         # top bar: Explore | Review | Evaluate (type WorkMode; Explore since F7); Evaluate blocked with a reason while practising
│   │   │   ├── EvaluationHeadline.tsx # top bar right: model name + overall Precision / Recall (or "Loading…" / "Predictions unavailable")
│   │   │   ├── EvaluationPanel.tsx    # the details panel in evaluate mode: pinned slot, Precision / Recall with counts, this frame's outcome counts, recall by distance / by class, notes F7: `scope` + the "All scenes" block (SceneScores), `photoNote`.
│   │   │   ├── SelectedResult.tsx     # pinned strip: outcome + class + distance + visibility, and the one-line reason (describeResult); "Not evaluated" for a box outside the evaluation
│   │   │   ├── ResultList.tsx         # the list in evaluate mode: one row per result, outcome chips ("Show"), footer "+ N boxes not evaluated"
│   │   │   ├── OverlayLegend.tsx      # camera legend: "model" (solid) / "label · approx. (projected 3D box)" (dashed)
│   │   │   ├── BoxColorLegend.tsx     # 3D legend: found / missed / not evaluated
│   │   │   ├── icons.tsx              # OutcomeIcon (check / cross / exclamation / dash — four shapes, not only four colours)
│   │   │   ├── SceneScores.tsx        # ✅ F7 — the "All scenes" block: total, recall per scene (row opens the scene), day / night with drives, limits
│   │   │   ├── useSettledValue.ts     # ✅ F7 — a value that follows its input only after it has rested N ms (all-scenes scoring waits for the slider)
│   │   │   ├── predictions-state.ts   # type only: none | loading | ready | failed. (F7: usePredictions.ts removed — predictions arrive with their scene)
│   │   │   ├── useFrameResults.ts     # memoises the per-frame derivations (order, queue, selected result, overlay, 3D colours)
│   │   │   └── index.ts               # barrel
│   │   ├── review/         # ✅ F4 — 3D box review UI (see "Review (F4)" below). Presentation only; all logic is in lib/review
│   │   │   │                          # (2026-11-30) the reject reasons + note are now `ReviewReasons` in the same file, placed INSIDE the scroll area (see "The short panel, the car's marker, moments")
│   │   │   ├── ReviewControls.tsx     # verdict buttons (Approve/Reject/Unsure) + reject reasons + note + queue-done banner; sits ABOVE the details scroll area
│   │   │   ├── EvidenceStrip.tsx      # one line above the buttons: LiDAR point count, visibility, in camera
│   │   │   ├── ReviewProgress.tsx     # top bar: reviewed / total + bar; "Not saved" when storage fails
│   │   │   ├── QueueBar.tsx           # under the list title: order dropdown + "N to review"
│   │   │   ├── ExportMenu.tsx         # top bar: Download JSON / CSV, two-click Reset F7: counts the records of ALL scenes (`scope`), `exportNote` when the file cannot cover everything.
│   │   │   ├── PracticeScoreCard.tsx  # practice mode: found / missed / false alarms, Reveal answers
│   │   │   ├── icons.tsx              # StatusIcon (verdict) + EvidenceBars (LiDAR points) for list rows
│   │   │   ├── labels.ts              # UI wording for verdicts / reasons / block messages
│   │   │   ├── download.ts            # downloadTextFile (Blob + <a download>), UTF8_BOM
│   │   │   ├── useReviewShortcuts.ts  # window keydown → resolveShortcut → page handler
│   │   │   └── index.ts               # barrel
│   │   ├── box-edit/       # ✅ F8 — the top-view box editor (see "Box Editing (F8)" below)
│   │   │   ├── BevEditor.tsx          # top view: SVG boxes + handles, pan / zoom, pointer → onDrag (one per painted frame)
│   │   │   ├── BevPoints.tsx          # the LiDAR points on one Canvas 2D; the ones inside the box in yellow
│   │   │   ├── EditBar.tsx            # filter-bar slot while editing: view toggle, Undo / Redo / Revert, Done, the rejected walk
│   │   │   ├── EditPanel.tsx          # details slot while editing: five number fields, the two point counts, "Changed from the label"
│   │   │   ├── useBoxEditor.ts        # the editor's state: target, lock, drag → draft → store, undo history, the 400 ms guard
│   │   │   ├── useBoxDraft.ts         # useBoxDraft, useDraftFrame — the box being dragged, laid over the current frame only
│   │   │   ├── useStoredEdits.ts      # useStoredEdits (rehydrate + sync between tabs), useEditedFrames, useEditedSummary, useEditCountIn
│   │   │   ├── useEditShortcuts.ts    # window keydown → resolveEditKey → handlers
│   │   │   ├── labels.ts              # EDIT_BLOCK_MESSAGES, labelNameOf(practice)
│   │   │   └── index.ts               # barrel
│   │   ├── viewer-2d/      # ✅ Step 2, 5 — 2D image + SVG overlay, selection sync
│   │   │   ├── Viewer2D.tsx    # props: frame, selectedId?, onSelect?, visibleIds?, label?, zoom?, onToggleZoom?, zoomShortcut? (F2-E: bbox label = class only on measured frames; F3: fills its cell, corner tag; F4: Full/Zoom + projected 3D box, see "Review (F4)"; F5: optional `overlay` (ready-made rectangles drawn INSTEAD of the frame's boxes; zoom follows `overlay.focus`) + `legend` — the viewer does not know what the rectangles mean)
│   │   │   └── index.ts        # barrel
│   │   ├── viewer-3d/      # ✅ Step 4, 5 — R3F canvas, point cloud, 3D bboxes, selection sync
│   │   │   ├── Viewer3D.tsx    # props: frame, selectedId?, onSelect?, label?; hosts Canvas (F3: fills its cell, resized not remounted). F5: optional `boxColors` (wire colour per box id, replacing the class colour — recolours only, no remount) + `legend` under the name tag
│   │   │   ├── Scene.tsx       # lights + PointCloud + BBox3D + OrbitControls; passes selection (F5: passes `boxColors.get(id)` to each box)
│   │   │   ├── PointCloud.tsx  # THREE.BufferGeometry via useMemo + dispose; per-vertex depth color (F1-A)
│   │   │   ├── BBox3D.tsx      # EdgesGeometry wireframe + pick mesh (`visible={false}`: never drawn, still raycast — F6.5); selection highlight + hover tint (F1-B); mounts BBoxLabel (F1-C). F5: optional `color` overrides the wire's resting colour (selection white and hover tint still apply; the label pill keeps the class colour)
│   │   │   ├── BBoxLabel.tsx   # ✅ F1-C — drei <Html> info pill (class + confidence) anchored above the box; pointer-events-none
│   │   │   ├── HintBox.tsx     # ✅ Step 9.5 — corner mouse-controls overlay (plain HTML sibling of Canvas; English since F3)
│   │   │   └── index.ts        # barrel
│   │   ├── object-list/    # ✅ Step 6 — detection list panel; selection sync with 2D/3D
│   │   │   ├── ObjectList.tsx  # props: frame, selectedId?, onSelect?, visibleIds?, verdicts?, boxes?, orderKey?, toolbar? (F3: lists every 3D box; measured rows show in-camera icon + distance; 6-char display id. F4: LiDAR evidence bars + verdict icon per row, order supplied by the page, toolbar slot)
│   │   │   └── index.ts        # barrel
│   │   ├── filters/        # ✅ Step 7 — confidence slider + class toggles
│   │   │   ├── Filters.tsx           # props: classes, threshold, visibleClasses, filterMode, maxDistance, callbacks. F5: thresholdLabel / thresholdTitle / defaultThreshold (Reset target) / countNoun — evaluate mode shows the confidence slider as "Min score" resting at 0.25 and counts "results"
│   │   │   ├── ConfidenceSlider.tsx  # 0..1 range input (shown for COCO; F5: also evaluate mode, via `label`)
│   │   │   ├── DistanceSlider.tsx    # ✅ F2-A — metres range input (shown for nuScenes; swapped with ConfidenceSlider by filterMode)
│   │   │   ├── ClassToggles.tsx      # color chips per class
│   │   │   └── index.ts              # barrel
│   │   ├── timeline/       # ✅ Step 8 — the frame row. Two variants: `thumbnails` (COCO) and `scrubber` (nuScenes, F7)
│   │   │   ├── Timeline.tsx     # (F5: optional `badges` Map<frameId, TimelineBadge {text, title?, tone}> → shown instead of the count; evaluate mode passes "N missed" / "no preds") (F4: optional reviewCounts → thumbnail badge "reviewed/total") props: frames, selectedFrameId, onSelectFrame; (F2-C) optional isPlaying/onTogglePlay → play/pause button (nuScenes only); (F2-D-1) optional cameraMode/onToggleCameraMode → Fixed/Follow toggle (nuScenes only). F3: one 84px row (title + Play/Reset/Follow left, 96×56 thumbnails right); badge = detections3D count
│   │   │   │                    # F7: `variant`, `leading` slot (the scene picker), bars from lib/ui/timeline-bars, thumbnail on hover, tone `match`
│   │   │   └── index.ts         # barrel
│   │   ├── header/         # ✅ Step 9.5 Phase 2 — app title + frame meta line
│   │   │   ├── Header.tsx       # props: frameIndex, frameCount, detectionCount, datasetId, onSelectDataset, source?, children?, practiceActive?, practiceRequested?, onTogglePractice?. F3: flush 44px app bar; meta hidden when frameCount is 0 (loading/error). F4: `children` slot at the right (review progress + Export); Practice toggle + "Practice · labels modified" badge; below 1280px the "N detections" text yields when children are present. F5: `modeSwitch` slot after the badge; the practice badge reads "Practice" below 1280px (full text in the tooltip); the left group wraps on phone widths
│   │   │   └── index.ts
│   │   ├── analytics/      # ✅ Step 9.5 Phase 3 — right-rail analytics container
│   │   │   ├── AnalyticsPanel.tsx  # composes Inspector + charts. F4: optional title / headerRight / controls (above the scroll area) / bodyTop (top of the scroll area) slots — the page turns it into the "Review" panel on nuScenes; the panel itself knows nothing about reviews
│   │   │   └── index.ts
│   │   ├── charts/         # ✅ Step 9.5 Phase 3 — pure SVG / CSS charts (no Recharts)
│   │   │   ├── ConfidenceHistogram.tsx  # SVG bars + slider-threshold overlay
│   │   │   ├── ClassCountBar.tsx        # CSS horizontal bars; clicking toggles class
│   │   │   └── index.ts
│   │   └── inspector/      # ✅ Step 9.5 Phase 3 — selected object info card
│   │       ├── SelectedObjectInfo.tsx   # class / confidence / bbox / frame; placeholder when none
│   │       └── index.ts
│   ├── lib/
│   │   ├── coco/           # COCO JSON parsing → internal Frame[]
│   │   │   ├── parser.ts
│   │   │   ├── parser.test.ts
│   │   │   ├── types.ts    # raw COCO schema types
│   │   │   └── index.ts    # barrel
│   │   ├── geometry/       # ✅ Step 4 — 2D bbox → 3D bbox/point cloud estimation
│   │   │   ├── bbox-estimator.ts            # Detection2D → Detection3D math
│   │   │   ├── bbox-estimator.test.ts       # 15 tests
│   │   │   ├── pointcloud-generator.ts      # scatter points within bbox volume
│   │   │   ├── pointcloud-generator.test.ts # 8 tests (incl. detectionId lock)
│   │   │   ├── depth-color.ts               # ✅ F1-A — pure depthToColor + depthRange (per-frame z domain)
│   │   │   ├── depth-color.test.ts          # 15 tests (endpoints, monotonic, clamp, degenerate, range)
│   │   │   ├── transforms.ts                # ✅ F2 — global→ego + axis convention z-up→y-up (THREE Quaternion/Matrix4)
│   │   │   ├── transforms.test.ts           # 13 tests — global→ego yaw, axis flip, quaternion order/absent, size reorder
│   │   │   ├── projection.ts                # ✅ F2 — ego→camera + intrinsic; 8-corner AABB; behind-camera/off-screen cull. F4: projectBoxCorners (8 corner pixels, order kept) + BOX_EDGES / BOX_FRONT_FACE; the corner ORDER of boxCornersEgo is now a contract (index = 4·ix + 2·iy + iz; corners 4–7 = front)
│   │   │   ├── projection.test.ts           # 18 tests — known 3D→pixel, behind-camera null, off-screen clamp; F4: corner order, edge table, front face, corners ↔ bbox agreement
│   │   │   ├── camera-zoom.ts               # ✅ F4 — zoomRegion(bbox, imageW, imageH): the image region to show when zooming on one box (image aspect kept, clamped inside the image)
│   │   │   ├── camera-zoom.test.ts          # 8 tests — aspect, containment, 2.4× height, wide boxes, min size, edges, whole-image fallbacks
│   │   │   ├── camera-framing.ts            # ✅ F2-A frameBoxesForCamera() (fit camera to box cloud) + ✅ F2-D-1 selectFollowTarget() (selected box center | null)
│   │   │   ├── camera-framing.test.ts       # 9 tests — framing (center/behind+above/ground-cap/wider→farther) + selectFollowTarget (found/null/absent/empty)
│   │   │   ├── interpolation.ts             # ✅ F2-D-2 — pure lerpVec3 (position) + slerpQuat (rotation) for inter-frame box tween
│   │   │   ├── interpolation.test.ts        # 9 tests — lerp endpoints/midpoint/clamp; slerp endpoints/half-angle/unit-norm/identity
│   │   │   ├── frame-enricher.ts            # orchestrator: enrichFrame() (stamps source:'coco-estimated')
│   │   │   └── index.ts                     # barrel
│   │   ├── nuscenes/       # ✅ F2 (parser+types) — prepped nuScenes static JSON → internal Frame[]
│   │   │   ├── parser.ts                     # ✅ parseNuScenes: prepped JSON → Frame[] (NOT raw relational tables)
│   │   │   ├── parser.test.ts                # 49 tests (F7: + 1.3 frames, points files, wrong-frame rejection) — id share (Rule #1), source/confidence, behind-camera 2D drop, defensive, LiDAR; F4: annotation info (token / LiDAR points / visibility, optional + per-field tolerant), projected corners
│   │   │   ├── types.ts                      # ✅ prepped-JSON schema (nuScenes-native: quat [w,x,y,z], size [w,l,h], global)
│   │   │   ├── catalog.ts                    # ✅ F7 — parseSceneCatalog (scenes.json → SceneCatalog / SceneInfo), isNightDescription
│   │   │   ├── catalog.test.ts               # 8 tests
│   │   │   ├── scene-files.test.ts           # ✅ F7 — 13 tests on the SHIPPED files: 10 / 404 / 18,538 / 2,424; the ten reference frames
│   │   │   │                                 #   still give 349/182/107/180 and 91/83/13/26; all scenes 6,726/5,292/3,514/5,278; night = one drive
│   │   │   ├── test-helpers.ts               # readPublicJson, readReferenceFramesRaw / PredictionsRaw (first ten frames of scene-0916)
│   │   │   └── index.ts                      # barrel
│   │   ├── selectors/      # ✅ Step 7 — pure store derivations
│   │   │   ├── visible-detections.ts        # filter by threshold + visibleClasses (2D ids; + selectVisibleDetectionIds3D for the 3D viewer, F2-A)
│   │   │   ├── visible-detections.test.ts   # 11 tests; locks permissive-empty semantic
│   │   │   ├── distance-filter.ts           # ✅ F2-A — detectionDistance + selectIdsWithinDistance (pure)
│   │   │   ├── distance-filter.test.ts      # 10 tests — magnitude, inclusive boundary, NaN→empty
│   │   │   ├── confidence-buckets.ts        # ✅ Step 9.5 Phase 3 — histogram buckets (BUCKET_COUNT=10)
│   │   │   ├── confidence-buckets.test.ts   # 7 tests; locks bucket count + boundary rules
│   │   │   ├── class-counts.ts              # ✅ Step 9.5 Phase 3 — class → count map (first-appearance order). F3: counts detections3D (was detections2D)
│   │   │   ├── class-counts.test.ts         # 7 tests; locks key-by-class + iteration order + 3D basis (3D-only boxes counted, 2D ignored)
│   │   │   ├── frame-has-confidence.ts      # ✅ F2-E — frameHasConfidence(frame): is `confidence` a real score? (false on measured frames, Rule #6)
│   │   │   ├── frame-has-confidence.test.ts # 3 tests; coco / absent source → true, nuscenes-measured → false
│   │   │   └── index.ts                     # barrel
│   │   ├── ui/             # ✅ Step 9 — shared UI-layer constants (no React/Zustand/Three.js)
│   │   │   ├── class-colors.ts              # CLASS_COLORS map (+truck/bus/motorcycle F2-A), getClassColor(), DEFAULT_COLOR, SELECTED_COLOR
│   │   │   ├── distance.ts                  # ✅ F2-A — DISTANCE_MAX / DISTANCE_STEP (distance-filter slider + store default)
│   │   │   ├── display-id.ts                # ✅ F3 — displayId(id): first 6 chars of a long id (nuScenes token), short ids (COCO) unchanged. Display only (Rule #1)
│   │   │   ├── display-id.test.ts           # 5 tests — 32-char → 6, COCO unchanged, ≤8 kept, >8 shortened, empty
│   │   │   ├── class-label.ts               # ✅ after F6 — classLabel(name): short display name of an unmapped class ("static_object.bicycle_rack" → "bicycle_rack"); used by the filter chips, full name kept as tooltip
│   │   │   ├── class-label.test.ts          # 4 tests
│   │   │   ├── timeline-bars.ts             # ✅ F7 — timelineBars(frames, {reviewCounts, badges}) → one bar per frame (height, tone); timelineTicks
│   │   │   ├── timeline-bars.test.ts        # 15 tests
│   │   │   └── image-overlay.ts             # ✅ F5 — types only: ImageRect {key, bbox, color, dashed, emphasis, caption?, selectId?}, ImageOverlay {rects, focus}. The contract between "what to draw" (lib/evaluation/overlay) and Viewer2D
│   │   ├── data/           # ✅ F5-0 — loading helpers
│   │   │   ├── fetch-json.ts                # fetchJson(url, {signal, fetchImpl}): rejects with "HTTP <status> while loading <url>" on a non-2xx answer (used for the dataset AND the predictions)
│   │   │   ├── fetch-json.test.ts           # 5 tests
│   │   │   ├── build-frames.ts              # ✅ F7 — buildFrames(kind, raw, {practice?}) → {frames, planted}: the parse / enrich pipeline out of page.tsx
│   │   │   ├── build-frames.test.ts         # 6 tests
│   │   │   ├── bounded-cache.ts             # ✅ F7 — BoundedCache<K, V>: keeps the most recently used N entries (points, preloaded photos)
│   │   │   └── bounded-cache.test.ts        # 10 tests
│   │   ├── cameras/        # ✅ F6 — reading a frame through its cameras, all pure. See "Six Cameras (F6)" below
│   │   │   ├── names.ts          # DEFAULT_CAMERA, CAMERA_DISPLAY_ORDER (BL FL F FR BR B), cameraShortName, inDisplayOrder
│   │   │   ├── views.ts          # cameraViews, frameAsCamera, camerasSeeing, camerasByObject, detectionInCamera, hasCamera, defaultCameraName, SINGLE_VIEW
│   │   │   ├── pick.ts           # visibleFraction, camerasByBestView, bestViewsByObject, pickCamera, stepCamera
│   │   │   ├── preload.ts        # preloadOrder(frames, index, framesAhead); F7: upcomingFrames(frames, index, ahead), shared with the points loader
│   │   │   ├── test-helpers.ts   # view / multiCameraFrame / singleImageFrame / cornersOf builders
│   │   │   ├── *.test.ts         # 62 tests — names 7, views 18, pick 20, preload 8, sample-data 9 (the shipped file: 60 photos, boxes per camera, seen by 1 / 2 / 0 cameras)
│   │   │   └── index.ts          # barrel
│   │   ├── evaluation/     # ✅ F5 — camera-detection evaluation, all pure (no React / Zustand / DOM). See "Evaluation (F5)" below
│   │   │   ├── types.ts          # Prediction2D (id `pred:<frame>:<index>`, `score`), PredictionSet, EvaluationRules, EvalResult (found / missed / false-alarm / not-scored), FrameEvaluation, EvalSummary
│   │   │   ├── parse.ts          # parsePredictions (null for a wrong root; malformed items skipped), predictionId, isPredictionId
│   │   │   ├── iou.ts            # iou(a, b)
│   │   │   ├── classes.ts        # EVALUATED_CLASSES, toEvaluatedClass (model class → app class | null)
│   │   │   ├── match.ts          # evaluateFrame (greedy, same class, IoU ≥ IOU_THRESHOLD 0.3; visibility v0-40 not scored), DEFAULT_MIN_SCORE 0.25, findResult, selectionIdOf, countResults
│   │   │   ├── metrics.ts        # ratio (null when the denominator is 0), precisionOf, recallOf, summarize (totals + recall by 10 m band + by class)
│   │   │   ├── evaluate.ts       # evaluateFrames(frames, predictionSet, rules): per-frame map + summary; a frame with no entry in the file is left out (not "all missed")
│   │   │   ├── scenes.ts         # ✅ F7 — evaluateScenes(scenes, rules) → per scene, total, day / night (with the number of drives). F7.5: + byDistance, scoredObjects, combineScores
│   │   │   ├── unlabelled.ts     # ✅ F7.5 — isUnlabelledFalseAlarm, listUnlabelledFalseAlarms (fixed order: scene → frame → camera → result)
│   │   │   ├── drives.ts         # ✅ F7.5 — summarizeDrives(sceneScores): one row per drive, oldest first
│   │   │   ├── distance-compare.ts # ✅ F7.5 — compareByDistance(a, b, {minLabels}) (rows + standardised recall), distanceGap
│   │   │   ├── iou-choices.ts    # ✅ F7.5 — IOU_CHOICES [0.3, 0.5], BENCHMARK_IOU, describeIouChoice
│   │   │   ├── model-info.ts     # ✅ F7.5 — describeWeights (release file name → "not fine-tuned"), describeModelConditions
│   │   │   ├── outcomes.ts       # EVAL_KINDS (display order), OUTCOME_LABEL / HINT / COLOR, NOT_EVALUATED_COLOR, CONTEXT_COLOR, countOf, formatPercent (null → "—")
│   │   │   ├── list.ts           # orderResults, ResultFilter, isResultVisible, resultQueue (ids J / K walk)
│   │   │   ├── overlay.ts        # buildOverlay → ImageOverlay (labels dashed, model boxes solid, outcome colours, companion box, focus), unionBox
│   │   │   ├── describe.ts       # describeResult (the one-line reason), visibilityText
│   │   │   ├── box-colors.ts     # boxOutcomeColors(frame, evaluation): colour of every 3D box (found / missed / grey)
│   │   │   ├── test-helpers.ts   # box / makeFrame / makePrediction builders
│   │   │   ├── *.test.ts         # 207 tests after F6 and its follow-up fix (139 after F5): + per-photo / per-object evaluation, the bicycle-rack rule, predictions@1 and @2, six-camera numbers of the shipped sample. F5 breakdown was: iou 8, classes 5, parse 11, match 30, metrics 10, evaluate 6, outcomes 6, list 11, overlay 21, describe 9, box-colors 6, sample-data 16 (the SHIPPED files: 91 found / 83 missed / 13 false alarms / 26 not scored)
│   │   │   └── index.ts          # barrel
│   │   ├── editing/        # ✅ F8 — box editing, all pure: box.ts (seven numbers), bev.ts (top-view projection, footprint),
│   │   │                   #   gestures.ts (dragBox, nudgeBox, setBoxField), diff.ts (boxChange, describeChange, boxDistance),
│   │   │                   #   records.ts (BoxEdit, EditMap), overlay.ts (replaceBoxes, applyEdits, countEdited), history.ts,
│   │   │                   #   fields.ts (parseFieldText, formatFieldValue, stepFieldValue),
│   │   │                   #   keys.ts (resolveEditKey), persisted.ts (sanitizeEdits), view.ts (zoom / pan), points.ts — 127 tests
│   │   ├── detection3d/    # ✅ F10 — 3D model boxes and their scoring, dataset-agnostic, all pure: types.ts (ModelBox3D, DetectionResults),
│   │   │                   #   ids.ts (modelBoxId, isModelBoxId, frameOfModelBoxId), select.ts (selectModelBoxes, countModelBoxes,
│   │   │                   #   scoreSliderRange, DEFAULT_MIN_SCORE_3D); step B: rules, quat, prepare, match, metrics, outcomes, rows.
│   │   │                   #   (lib/nuscenes/results/ — the nuScenes result FORMAT: scanner, read-box, read-file, classes,
│   │   │                   #   label-classes, place, known-frames, describe; step B: rules, scoring-input, photo; step C: dialog-text,
│   │   │                   #   limits, sample. See "3D detection results (F10)")
│   │   ├── tracks/         # ✅ F9 — the path of one object through a scene, all pure: track.ts (trackOf, pathOf, nearestPoint,
│   │   │                   #   bottomCentreOf), describe.ts (legend, switch wording, why there is no path) — 34 tests.
│   │   │                   #   See "Trajectory view (F9)" below
│   │   ├── sampling/       # ✅ F7.5 — drawing and reporting a sample, all pure. See "Trustworthy Evaluation (F7.5)" below
│   │   │   ├── order.ts          # SAMPLE_SEED, drawOrder(items, seed) (seeded Fisher–Yates), sampleOf(order, n) = the first n
│   │   │   ├── estimate.ts       # estimateShare(count, judged, population) → share + 95 % Wilson interval with finite-population correction; null when nothing judged
│   │   │   ├── sample-check.ts   # SampleVerdict ↔ review Verdict, summarizeSample, nextUnjudged, stepInSample, sampleSizeForRecords, SAMPLE_SIZES
│   │   │   ├── availability.ts   # sampleAvailability(scenes): ready only when EVERY scene is loaded with predictions
│   │   │   ├── describe.ts       # the wording: "41 of 100 sampled boxes → about 32–50% of all 1,452"; verdict labels / hints
│   │   │   ├── export.ts         # buildSampleExport → `ai-detection-viewer/false-alarm-sample@1`
│   │   │   └── *.test.ts         # 71 tests incl. the shipped data (population 1,452, same at IoU 0.5, the first five sampled boxes)
│   │   ├── review/         # ✅ F4 — review logic, all pure (no React / Zustand / DOM). See "Review (F4)" below
│   │   │   ├── types.ts          # Verdict, RejectReason (+ REJECT_REASONS order = keys 1–6), ReviewRecord, ReviewMap, ReviewScope
│   │   │   ├── records.ts        # reviewKey, getReview, withVerdict / withReasonToggled / withNote / withoutReview (return the SAME map on a no-op)
│   │   │   ├── progress.ts       # countFrameReviews, summarizeProgress, verdictsOfFrame (walk the data's boxes; stale records ignored)
│   │   │   ├── queue.ts          # orderBoxes (scene / evidence / camera), buildQueue (filtered), stepInQueue, nextUnreviewed, nextFrameWithUnreviewed (filter-aware)
│   │   │   ├── evidence.ts       # evidenceLevel / isWeakEvidence from the LiDAR point count (WEAK_EVIDENCE_MAX_POINTS = 4)
│   │   │   ├── availability.ts   # getReviewBlock: playing / no-selection / not-in-frame / hidden
│   │   │   ├── shortcuts.ts      # resolveShortcut(event) → ReviewAction | null; isTypingTarget; SHORTCUT_KEYS
│   │   │   ├── export.ts         # buildReviewExport, reviewExportToJson / ToCsv, reviewExportFilename. F7: buildSceneReviewExport → format review@2 (a `scene` on every row)
│   │   │   ├── persisted.ts      # sanitizeReviews: validate what was read back from storage
│   │   │   ├── practice.ts       # makePracticeSet (seeded box errors on the RAW prepped data) + scorePractice
│   │   │   ├── test-helpers.ts   # makeBox / makeFrame builders for the tests below
│   │   │   ├── *.test.ts         # records 16, progress 7, queue 30, evidence 10 (evidence + availability + verdictsOfFrame), shortcuts 19, export 17, persisted 9, practice 24
│   │   │   └── index.ts          # barrel
│   │   ├── scenes/         # ✅ F7 — which scenes to load, and loading one. Pure apart from the injected fetch
│   │   │   ├── load-order.ts     # SCENE_LOAD_CONCURRENCY (2), scenesToRequest (requested scene first, then catalog order), stepScene (wraps), countSceneStates
│   │   │   ├── load-scene.ts     # loadScene(scene, {signal, fetchImpl}) → frames + predictions in parallel, never rejects; loadPracticeScene
│   │   │   ├── *.test.ts         # 29 tests — load-order 20, load-scene 9
│   │   │   └── index.ts          # barrel
│   │   ├── search/         # ✅ F7 — search conditions, all pure (no React / Zustand / DOM). See "Explore mode and search"
│   │   │   ├── conditions.ts     # SearchCondition (objects | no-lidar | model | time), conditionValue, conditionBoxIds, matchesCondition,
│   │   │   │                     #   highlightedBoxIds, needsEvaluation, normalizeCondition, describeCondition / describeValue, sameCondition, resultsForConditions
│   │   │   ├── search.ts         # searchScenes → SearchResult {hits, frames, byScene, scenesWithMatches}, sortHits, stepHit, SEARCH_PRESETS (5)
│   │   │   ├── moments.ts        # ✅ 2026-11-30 — foldMoments (value order: one row per moment), momentOfFrame, stepMoment, the three sentences; 21 tests (incl. the shipped data: 177 → 36, 135 → 30)
│   │   │   ├── *.test.ts         # 49 tests — conditions 29, search 20 (incl. the shipped data: 177 frames / 7 scenes, 135 frames)
│   │   │   └── index.ts          # barrel
│   │   ├── sequence/       # ✅ F2-C — keyframe-sequence playback logic (pure; no React/Three.js)
│   │   │   ├── autoplay.ts                   # nextFrameIndex(index, count, {loop}) + AUTOPLAY_INTERVAL_MS (~2 Hz)
│   │   │   ├── autoplay.test.ts              # 8 tests — advance, loop-wrap, stop-at-end, not-found→0, single/empty/stale
│   │   │   └── index.ts                      # barrel
│   │   └── types/          # Frame, Detection2D, Detection3D, Point3D
│   └── store/          # ✅ Step 3 — Zustand stores
│       ├── viewer-store.ts        # UI state only (selection, filters). Never persisted
│       ├── viewer-store.test.ts
│       ├── review-store.ts        # ✅ F4 — review records, persisted to localStorage (zustand `persist`, skipHydration, safe storage wrapper)
│       ├── edit-store.ts          # ✅ F8 — box edits, persisted under their own key (scopes nuscenes / nuscenes-practice)
│       ├── edit-store.test.ts     # actions, scope isolation, never touches the review value, save / load / validate
│       ├── review-store.test.ts   # 19 tests — actions, scope isolation, no-op = no notify, save/load/validate, storage full / blocked / recovered
│       └── index.ts        # barrel
├── tests/
│   └── integration/        # ✅ Step 5, 8 — cross-module contract tests
│       ├── selection-sync.test.ts  # 5 tests
│       └── frame-switch.test.ts    # 3 tests — Edge_#5 Case 6 contract
├── public/
│   └── sample-data/        # sample COCO JSON + frame images
│       ├── sample.json
│       ├── frame_001.jpg ~ frame_010.jpg
│       └── nuscenes/       # ✅ F2 — offline-generated (scripts/prep_nuscenes.py). F7: all of nuScenes-mini, split files
│           ├── scenes.json           # ✅ F7 — the catalog (10 scenes): name, description, log, frameCount, boxCount, file paths
│           └── scenes/<scene>/       # ✅ F7 — per scene (format 1.3). 3,253 files, 152.49 MB in total
│               ├── frames.json       #   boxes + six cameras per frame; points are NOT here (lidar: {path, pointCount})
│               ├── predictions.json  #   predictions@2 — YOLOv8n on the ORIGINAL 1600×900 photos
│               ├── points/           #   one self-contained points file per frame
│               ├── cam_<channel>/    #   six photos per frame, 960×540 WebP
│               └── thumb/            #   front camera, 192×108 WebP
│                                     # (F2–F6: one nuscenes.json + predictions.json + cam_*/ jpgs for ten frames — removed in F7.)
└── vitest.config.ts        # include: src/**/*.test.ts + tests/**/*.test.ts

scripts/                    # ✅ F2 — offline, build-time only (repo root, like Step 11's
  prep_nuscenes.py          #   generate_predictions.py). Stdlib-only (NO nuscenes-devkit/numpy): JOINs
                            #   the nuScenes-mini tables (sample/sample_data/ego_pose/calibrated_sensor/
                            #   sample_annotation/instance/category) → public/sample-data/nuscenes/.
                            #   F2-B: also decodes LIDAR_TOP .pcd.bin (struct, 5×float32/pt) and
                            #   voxel-grid decimates it. Copies RAW values only, no coordinate math
                            #   (Rule #3; decimation is subsampling, not a transform). NOT a runtime backend.
                            #   F4: also copies per-box annotationToken / numLidarPts / visibility level (format 1.1).
                            #   Re-running is deterministic (verified: output identical apart from the new fields).
                            #   F6: exports all six cameras per frame as cameras[] (photo + its own ego_pose + calibration; format 1.2)
                            #   and copies their photos into cam_<channel>/. Still no coordinate math. Run twice → identical file.
                            #   F7: exports ALL scenes of the download as split files (scenes.json + scenes/<scene>/…, format 1.3):
                            #   frames without points, one points file per frame, photos reduced to 960×540 WebP and a 192×108
                            #   thumbnail (needs Pillow — the only non-stdlib import). Options --scenes, --out, --skip-photos.
                            #   Still no coordinate math. Run twice → identical files.
  predict_nuscenes.py       # ✅ F5 — runs YOLOv8n (ultralytics, CPU, imgsz 1280, conf 0.05) on the images listed in
                            #   nuscenes.json and writes predictions.json. Copies the model's output only: no class
                            #   filtering, no scoring (that is lib/evaluation's job, Rule #3). No timestamp in the file;
                            #   re-running is deterministic (verified: byte-identical). NOT a runtime backend.
                            #   F6: runs every camera's photo listed in nuscenes.json (60) and writes format predictions@2.
                            #   F7: reads scenes.json, opens the ORIGINAL photos (image.source under --dataroot) and writes one
                            #   predictions.json per scene. Options --data, --dataroot, --scenes.
```

Path alias `@/*` resolves to `apps/ai_detection_viewer_client/src/*`
(declared in the app's `tsconfig.json`).

## Core Data Types

```ts
type Frame = {
  id: string;
  imageUrl: string;
  imageWidth: number;   // original pixel width from CocoImage.width
  imageHeight: number;  // original pixel height from CocoImage.height
  detections2D: Detection2D[];
  detections3D: Detection3D[];
  pointCloud: Point3D[];
  // (F2 ✅ added; UI badge pending) Provenance of the 3D data. Drives the UI
  // "Estimated" vs "Measured" badge so we never misrepresent depth source
  // (Immutable Rule #6 honored across datasets, not dropped). COCO frames =
  // 'coco-estimated'; nuScenes frames = 'nuscenes-measured'. Optional, so
  // existing COCO frames (which omit it) are unaffected.
  source?: 'coco-estimated' | 'nuscenes-measured';
  // (F6) Every camera that photographed the frame, default camera first. nuScenes
  // only; absent on COCO. INVARIANT: cameras[0] IS the view in the top-level
  // image fields above (detections2D is the same array). So on a nuScenes frame
  // `detections2D` means "the default camera's boxes" — use lib/cameras for
  // anything about another camera or all of them. See "Six Cameras (F6)".
  cameras?: CameraView[];
};

// (F6) One camera's photo of a frame, with the frame's 3D boxes projected into it.
type CameraView = {
  name: string;      // camera channel, e.g. "CAM_FRONT_LEFT"
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  detections2D: Detection2D[];   // same ids as the 3D boxes (Rule #1), also when two cameras see one object
};

type Detection2D = {
  id: string;        // shared with Detection3D.id
  class: string;
  confidence: number;
  bbox: { x: number; y: number; width: number; height: number };
  // (F4) Pixel positions of the 3D box's 8 corners in this image, in the corner
  // order of `boxCornersEgo` (4–7 = front face). Only on PROJECTED 2D boxes
  // (nuScenes); `bbox` is then the rectangle around these points. Not clamped.
  corners?: [number, number][];
};

type Detection3D = {
  id: string;        // shared with Detection2D.id
  class: string;
  confidence: number;
  bbox3D: {
    center: [number, number, number];
    size: [number, number, number];
    // (F2 ✅ added) Orientation as a quaternion [x, y, z, w] (Three.js order).
    // Absent = no rotation (identity), so existing COCO estimated boxes stay
    // valid and F1 tests don't break. Three.js + nuScenes are quaternion-native
    // (nuScenes stores [w,x,y,z]; the parser reorders). See domain-glossary.
    rotation?: [number, number, number, number];
  };
  // (F4) Facts the DATASET records about this box's annotation — what a reviewer
  // needs besides geometry. nuScenes only; every field optional (format-1.0
  // sample files lack them; a wrong-typed value drops only that field).
  annotation?: {
    token?: string;        // sample_annotation.token — unique per box per frame (`id` repeats across frames)
    lidarPoints?: number;  // num_lidar_pts — counted by nuScenes on the ORIGINAL sweep, not our decimated cloud
    visibility?: 'v0-40' | 'v40-60' | 'v60-80' | 'v80-100';  // nuScenes bins: the object as a whole, across all 6 cameras (not one photo)
  };
};

type Point3D = {
  x: number;
  y: number;
  z: number;
  // (F2-B) Optional. COCO's estimated points set it (generatePointCloud) so they
  // filter by their owning bbox (Step 7 / Edge_#4 Case 5). Real LiDAR points
  // (nuScenes) have NO detectionId — they are environment, not owned by any one
  // detection — and are always shown (selectVisiblePoints).
  detectionId?: string;
  intensity?: number;
};
```

## Data Flow

```
COCO JSON
   ↓ lib/coco/parser.ts
Frame[] (parsed: id, imageUrl, imageWidth, imageHeight, detections2D)
   ↓ lib/geometry/frame-enricher.ts  (enrichFrame)
Frame[] (enriched: + detections3D + pointCloud)
   ↓ loaded into React state (top-level page component)
   ↓
Zustand store (selection / filters)
   ↓                                      ↓
   ↓   lib/selectors/visible-detections   ↓
   ↓   (frame, threshold, classes) →      ↓
   ↓        visibleIds: Set<string>       ↓
   ↓                                      ↓
   ↓→  Filters  Viewer-2D  Viewer-3D  ObjectList
```

The Zustand store holds UI state only. Frame data lives in React state at the page level.
(F4 adds a SECOND store, `review-store`, for review records — the only persisted state. It holds no
selection: see "Review (F4)".)

**F7 — nuScenes no longer arrives as one file.** The pipeline above is still what turns raw JSON
into `Frame[]` (`lib/data/buildFrames`), but it runs per scene, and the frames of a scene arrive
without their point cloud: scene catalog → the scene on screen → the other scenes in the background;
points and photos per frame, a few frames ahead. Frame data still lives in React state at the page
level (inside the `useScenes` / `useFramePoints` hooks); the store is unchanged. See "Scenes, Chunked
Loading and Search (F7)".

## Zustand Store Schema

```ts
type ViewerStore = {
  selectedFrameId: string | null;
  selectedObjectId: string | null;     // shared between 2D and 3D
  confidenceThreshold: number;         // 0.0 ~ 1.0
  visibleClasses: Set<string>;
  maxDistance: number;                 // F2-A — metres; nuScenes distance filter. Default DISTANCE_MAX (90, "off"). Inert on COCO (no distance slider shown).

  setSelectedFrame: (id: string) => void;
  setSelectedObject: (id: string | null) => void;
  setConfidenceThreshold: (v: number) => void;
  toggleClass: (className: string) => void;
  setMaxDistance: (v: number) => void; // F2-A
  resetFilters: () => void;            // Step 9.5 Phase 2 — restore filters to defaults (incl. maxDistance → DISTANCE_MAX)
};
```

### Store Validation Rules

See `docs/edgecases/Edge_#3.md` for discovery history.

| Setter | Input | Behavior |
|---|---|---|
| `setSelectedObject` | `null` | clear selection |
| `setSelectedObject` | nonexistent string | stored as-is; no highlight rendered (component id match is always false); see Edge_#5 Case 5 |
| `setSelectedFrame` | `string` only | no `null` deselect path — Step 8 finalized as intentional (always-one-frame policy); see Edge_#3 Case 3 |
| `setConfidenceThreshold` | finite number | clamp to `[0, 1]` |
| `setConfidenceThreshold` | finite number + `bounds` (F10 step C) | clamp to `[bounds.min, bounds.max]` — only the 3D-results screen passes bounds (the score range of the uploaded file, which may leave 0 … 1). Bounds that are not a range (a non-finite end, min > max) are ignored: `[0, 1]` |
| `setConfidenceThreshold` | `NaN` / `±Infinity` | `console.warn`, keep previous value |
| `toggleClass` | any string | toggle membership; emit a new `Set` instance |
| `setMaxDistance` | finite number | clamp to `[0, ∞)` (`Math.max(0, v)`) |
| `setMaxDistance` | `NaN` / `±Infinity` | `console.warn`, keep previous value (mirrors confidence; NaN would hide every box) |
| `resetFilters` | — | atomic: sets `confidenceThreshold = 0`, `visibleClasses = new Set()`, `maxDistance = DISTANCE_MAX`; selection slice untouched |

`visibleClasses` semantic (locked by `lib/selectors/visible-detections.test.ts`):
**empty Set means "show all classes"** (permissive empty). The initial state is
`new Set<string>()` so the user's first paint shows everything. A non-empty Set
acts as a whitelist.

## 2D → 3D Estimation Strategy

Because COCO has no real depth data, we estimate 3D coordinates from 2D bounding boxes.
This is a visualization approximation, not real perception.

- Larger bbox area → object is closer (smaller world z)
- bbox center maps to world x/y (aspect-corrected; y-axis flipped)
- Box size scales proportionally to bbox pixel dimensions
- A pseudo point cloud is generated by scattering points within each estimated bbox volume

Mapping constants (`SCENE_HALF_Y`, `MIN_Z`, `MAX_Z`, `MIN_SIZE_WORLD`) and formulas live
in `lib/geometry/bbox-estimator.ts`.

> **Note (F1-A finding).** The estimator compresses typical COCO detections toward the FAR
> end: `z = MAX_Z − areaRatio·(MAX_Z−MIN_Z)`, and COCO objects are small relative to the
> image, so on the sample data ~85% of detections land in `z∈[7,8]`. Depth-color therefore
> does NOT color over the fixed `[MIN_Z, MAX_Z]` (that used only the top ~15% of the ramp and
> looked flat); it fits the ramp per frame to the frame's actual point-z range. See the
> PointCloud contract and Edge_F#1.

### Camera setup (`components/viewer-3d/Viewer3D.tsx`)

Camera at `(0, 0, -10)` with OrbitControls target `(0, 0, 4.5)` — looks in the **+z** direction.
Smaller `world_z` = closer to camera, matching the estimator convention (larger bbox → smaller z).
For the full rationale, see `docs/edgecases/Edge_#4.md` Case 2.

## R3F Performance Rules

- Point cloud uses `THREE.BufferGeometry` directly. Manage it via `useRef`, not React state.
- Avoid re-creating geometries on every render. Memoize with `useMemo`.
- Imperatively-created geometries (`new THREE.BufferGeometry()`, `new THREE.EdgesGeometry()`, etc.)
  must be explicitly disposed — R3F only auto-disposes JSX-declared geometries.
  Pattern: `useEffect(() => () => geometry.dispose(), [geometry])`.
- Wrap heavy 3D components in `<Suspense>` where appropriate.
- Use `instancedMesh` if rendering many similar 3D bboxes. (Not used so far. Re-measured at 40 boxes
  in F6.5: no hot spot. Re-measured in F7 on the largest frame, 156 boxes, one draw call per box:
  integrated GPU 60 fps / 159 ms of JS per second at idle, software GL 53 fps / 583 ms. Merging the
  box lines into one draw call is a recorded follow-up, not done — Edge_F#7 "Measured and NOT changed".)
- **Compare builds in one session.** Absolute idle numbers on the development machine drift by
  several times between days (the pre-F7 build measured 57 ms/s on the frame recorded as 34 ms/s in
  F6.5). To say "no regression", build the previous commit next to the new one and measure them
  alternately (F7: `git archive` into a temporary folder, second port).
- **A pick-only mesh is `visible={false}`, never "transparent with `opacity={0}`"** (F6.5). The
  raycaster ignores `visible` (it tests layers and geometry) and still reads `material.side`, so
  clicks and hover work on a mesh that is never drawn. `opacity: 0` is still drawn, still writes
  depth (it erased the grid behind boxes), and costs draw calls.
- **Avoid `transparent` + `side={DoubleSide}` on anything drawn per object, every frame.** three.js
  draws such a material in two passes and sets `needsUpdate` before each, so the shader program is
  re-evaluated twice per object per frame (`getParameters` / `getProgramCacheKey`) even though
  nothing changed. If a transparent double-sided material is really needed, set
  `forceSinglePass`. Measured: 40 such meshes were 78% of the idle JS time on nuScenes. See
  Edge_F#6.5 Case 1.
- **Performance claims come from the production build**, at idle and per interaction, with the
  environment stated (software GL vs GPU). `renderer.info.render.calls` and a material's `version`
  growing while nothing changes are the two cheap signals (how to read them: HANDOFF §8).

<!-- KO (move to a localized file)
- `instancedMesh`: 비슷한 3D 박스가 많으면 쓴다. (아직 쓰지 않았다. F6.5에서 박스 40개로 다시 쟀는데 두드러진 비용이
  없었다. F7에서 가장 큰 프레임(박스 156개, 박스마다 그리기 호출 1번)을 쟀다: 내장 GPU 60 fps / 가만히 있을 때 JS 초당
  159 ms, 소프트웨어 렌더링 53 fps / 583 ms. 박스 선을 한 번에 그리도록 합치는 일은 후속 작업으로 적어 두고 하지 않았다.)
- **빌드끼리 비교할 때는 같은 자리에서 번갈아 잰다.** 이 컴퓨터의 절대 숫자는 날마다 몇 배씩 달라진다(F6.5에서 34 ms/s로
  적은 프레임을 F7 이전 빌드로 다시 재니 57 ms/s였다). "느려지지 않았다"고 말하려면 이전 커밋을 따로 빌드해 번갈아 잰다.
- **클릭만 받는 mesh는 `visible={false}`로 한다. "투명 + `opacity={0}`"으로 안 보이게 하지 않는다** (F6.5).
  클릭 판정(raycaster)은 `visible`을 보지 않고 `material.side`는 읽으므로, 그리지 않는 mesh도 클릭과 마우스 올림을 받는다.
  `opacity: 0`은 여전히 그려지고, 깊이 값을 쓰고(박스 뒤 격자를 지웠다), 그리기 호출을 쓴다.
- **매 프레임 객체마다 그리는 것에 `transparent` + `side={DoubleSide}`를 함께 쓰지 않는다.** three.js는 그런 재질을 두 번에
  나눠 그리고 그때마다 `needsUpdate`를 켠다. 바뀐 것이 없어도 객체마다 프레임당 두 번 셰이더 정보를 다시 따진다.
  꼭 필요하면 `forceSinglePass`를 켠다. 측정: 그런 mesh 40개가 nuScenes에서 가만히 있을 때 JS 시간의 78%였다. Edge_F#6.5 Case 1.
- **성능에 관한 말은 배포용 빌드에서 잰 값으로 한다.** 가만히 둔 상태와 조작별로 재고, 환경(소프트웨어 렌더링인지 GPU인지)을
  함께 적는다. 값싼 신호 두 가지: `renderer.info.render.calls`, 그리고 아무것도 바뀌지 않는데 올라가는 재질의 `version`
  (읽는 방법은 HANDOFF 8장).
-->

## 3D Viewer Component Contract

```ts
type Viewer3DProps = {
  frame: Frame;           // must be enriched (has detections3D + pointCloud)
  selectedId?: string | null;              // highlights the matching bbox (Step 5)
  onSelect?: (id: string | null) => void;  // wire to store.setSelectedObject in Step 5
  visibleIds?: Set<string>;                // Step 7 — filters out hidden bboxes + points
  label?: string;                          // F3 — corner name tag (page passes it from Frame.source)
};
```

**F3:** the `Viewer3D` wrapper is `w-full h-full` (was `aspect-[4/3]`) — the `WorkspaceShell` cell
decides its size. A cell resize resizes the existing `<Canvas>` through R3F's ResizeObserver; it does
NOT remount it (no `key` change), so the GPU-resource concern of Edge_#4 Case 4 does not reopen.
Render-verified 2026-11-25: the same `<canvas>` element survived five window resizes, including a
switch to the narrow stacked layout.

| Component | Responsibility |
|---|---|
| `Viewer3D` | Hosts R3F `<Canvas>`. Camera is one-time init; never remounts unless `key` changes (**F2-C:** the `key` is dataset-aware — COCO uses `frame.id` so it remounts/resets per frame as before, nuScenes uses one stable key so the Canvas + OrbitControls persist across frames and autoplay; the nuScenes framing is also **frozen to the mount frame** via `useRef`+`useMemo` so the OrbitControls `target` doesn't re-aim each frame. Extension seam for camera-follow: pass the selected box center as `target` per frame. See Edge_F#2 Case 6). `onPointerMissed` deselects. Also mounts `<HintBox>` as a `<Canvas>` sibling for the corner controls overlay. **F1-A:** `<Canvas flat>` disables ACES tone mapping so the point-cloud depth colors (and bbox wires) render with true, un-desaturated color — verified by screenshot, see Edge_F#1 Case 3. **F2-A:** the camera is **dataset-aware**. COCO keeps `position=[0,0,-10]` looking +z with `far=100`. nuScenes (`frame.source==='nuscenes-measured'`) fits the camera to the measured box cloud via `frameBoxesForCamera(centers)` (behind+above, looking forward/−z), widens `far=600`, and passes `target`+`fog={false}` to `Scene`. Without this the COCO camera faces away from the nuScenes cloud and the COCO fog occludes it — see Edge_F#2 Case 3. **F2-D-1 (camera follow):** with `cameraMode='follow'` the OrbitControls `target` is `selectFollowTarget(frame.detections3D, selectedId)` — the selected box's CURRENT center, recomputed each frame so it tracks the moving box (snap). When it returns `null` (no selection / object absent in this frame) `target` falls back to the frozen framing — follow degrades to the F2-C fixed camera, never aiming at empty space. The camera POSITION stays the one-time init, so the view stays 3rd-person/orbitable (only the pivot tracks). **F2-D-2:** passes `nextFrame` + `playing` to `Scene` for the box tween. Both are nuScenes-only; COCO gets the defaults (fixed, no tween). See Edge_F#2 Case 7. |
| `Scene` | Camera **target** (prop; default COCO `[0,0,SCENE_CENTER_Z]`, nuScenes = fitted target), lighting (ambient + hemisphere + directional), `<Grid>` floor, optional `<fog>` for depth (prop `fog`, default on; nuScenes passes `false`), and scene root. The `<Grid>` mesh's `raycast` is no-oped at mount so it does not hijack `<Canvas onPointerMissed>` — without that, empty-space deselect from Step 5 silently breaks. See Edge_#9.5 Case A. Passes `isSelected`/`onClick` to each `BBox3D`. OrbitControls `rotateSpeed=0.5 / zoomSpeed=0.6 / panSpeed=0.6` are tuned here. **F2-D-2:** builds a memoized `Map<instanceId, bbox3D>` from `nextFrame.detections3D` (the upcoming keyframe) and passes each `BBox3D` its own `nextCenter`/`nextRotation` (or `undefined` if the object has no next match → hold pose), plus `playing` (gates the tween) and `frameId` (resets the per-box tween clock on a keyframe switch). |
| `PointCloud` | `THREE.BufferGeometry` + `THREE.Points`. Memoizes geometry; disposes on change/unmount. **F1-A:** each point carries a per-vertex `color` attribute from `depthToColor(z, zMin, zMax)` (`lib/geometry/depth-color.ts`); `<pointsMaterial vertexColors>` with a white base (multiplicative identity) shades each point by depth. The `[zMin, zMax]` domain is `depthRange(points)` fit to the **full frame** point-z range (computed pre-filter, so class toggles do NOT recolor — only frame switches do). The visible set comes from `selectVisiblePoints(points, visibleIds)`, and the color attribute rides the same geometry the dispose `useEffect` already cleans up. Base point `size` is `0.2` (with `sizeAttenuation`) and palette is **cyan→violet**; both were finalized by render verification (smaller points / dark-far-end / ACES tone mapping all made the gradient invisible). See Edge_F#1 Case 3. **F2-B:** the cloud is now real LiDAR for nuScenes frames (COCO stays estimated). `selectVisiblePoints` (in `lib/selectors`, pure) keeps points whose `detectionId` is in `visibleIds` (COCO's owned points) AND **always keeps points with no `detectionId`** (LiDAR environment points), so the box filters (distance slider / class toggles) never thin the measured cloud. Real `z` drives the depth color; `size`/decimation density were render-verified legible at the nuScenes scale (Edge_F#2 Case 4). |
| `BBox3D` | `THREE.EdgesGeometry` wireframe + invisible click mesh. **F6.5:** that pick mesh is `visible={false}` with `<meshBasicMaterial side={DoubleSide} />` — it is never drawn, and the raycaster (which ignores `visible` and reads `side`) still hits it from outside and from inside. It used to be drawn with `transparent opacity={0}`, which cost two draw calls and two shader-program re-evaluations per box per frame (Edge_F#6.5). White color + scale pulse when selected. **F1-B:** `onPointerOver`/`onPointerOut` on the same invisible mesh drive a local `hovered` state; a non-selected hovered box renders a lightened class tint (`THREE.Color(classColor).lerp(white, 0.6)`) + a static `1.06` scale (no pulse — kept distinct from the selected white+pulse look, whose scale stays in `0.96–1.04`; selection wins when both apply). Tint/scale strengths were render-verified (the initial `0.45`/`1.02` barely read on the near-black bg with 1px wires). Cursor → `pointer` while hovered via an effect whose cleanup also fires on unmount, so a hovered box that disappears (frame switch / filtered out) before `onPointerOut` still resets the cursor. Hover is 3D-local only — no store field, no 2D/ObjectList sync (Immutable Rule #2). See Edge_F#1 Case 4. **F1-C:** split into an outer (position-only) group and an inner (pulse/hover-scaled) group; when `isSelected || hovered`, mounts `<BBoxLabel>` on the OUTER group at the box top (`size.y/2 + pad`) so the selected-box pulse doesn't jitter the label anchor. **F2-A:** the inner group also carries `quaternion={bbox3D.rotation ?? [0,0,0,1]}` — measured nuScenes boxes render at their real heading; absent (COCO) → identity, so estimated boxes / F1 are unchanged. Rotation and the uniform pulse/hover scale compose independently; the label stays on the unrotated outer group so it hangs upright. **F2-D-2 (box tween):** the outer-group position and inner-group quaternion are now driven imperatively in `useFrame` (the JSX `position`/`quaternion` are kept only as first-render seeds). While `playing` AND a `nextCenter` exists, the box GLIDES from its current measured pose toward the next keyframe's pose — `lerpVec3` on position, `slerpQuat` on rotation — with `t = (elapsed − keyframeStart) / AUTOPLAY_INTERVAL_MS` clamped to `[0,1]`; the per-box clock resets on each `frameId` change (and on a play restart), so a tween always begins exactly on a measured pose. When NOT playing (paused / scrubbed) or with no next match, it shows the EXACT measured pose (Rule #6 — interpolated in-between poses are never shown as a static state). |
| `BBoxLabel` | **F1-C:** drei `<Html>` info pill anchored to a 3D point, re-projected each frame so it tracks the box as the camera orbits/zooms. Constant on-screen size (no `distanceFactor`). Shows class-color dot + class + `confidence` as a percent (**F2-E:** `confidence` is optional; `BBox3D` passes `undefined` when `Scene`'s `frameHasConfidence(frame)` is false — measured frames — so the pill shows the class alone instead of a placeholder "100%", Rule #6). `pointer-events-none` on both the `<Html>` container and the inner node so empty-space clicks still reach `<Canvas onPointerMissed>` (deselect). `occlude` OFF for F1. Shown only for selected/hovered boxes (≤2 at once) to avoid clutter; it's an in-scene complement to `SelectedObjectInfo`, not a replacement. See Edge_F#1 Case 5. |
| `ObjectList` | **F3 (supersedes "raw detections" below):** lists every `detections3D` box, not `detections2D` — on nuScenes most boxes have no camera projection (Edge_F#2 Case 1) and were otherwise reachable only by clicking in 3D; `visibleIds` is the 3D visible set. Measured rows (`frame.source==='nuscenes-measured'`) show a camera icon (box has a 2D projection with the same id, Rule #1) and the distance from the ego vehicle (`detectionDistance`, the distance filter's own function) in place of the old "—"; COCO rows keep the confidence gauge. The id cell shows `displayId(id)` (6 chars) with the full id as a tooltip. Header row = `PanelHeader` ("OBJECTS 40" + "13 in camera"); rows are 32px. Original contract: Non-spatial selection panel. Shows all raw detections (class, confidence, id). Clicking a row sets `selectedObjectId`. Selected row highlighted with bg + ring. **Phase 2:** confidence rendered as a sky-tinted gauge bar (**F2-E:** gauge + number replaced by "—" when `frameHasConfidence(frame)` is false — the measured 1.0 is a placeholder, Rule #6); on `selectedId` change the selected row is scrolled into view by manually adjusting the `<ul>` `scrollTop` (NOT `Element.scrollIntoView` — that propagates to outer scroll containers and can move the page; see Edge_#9.5 Case C). |

`Viewer3D` receives an enriched `Frame` (output of `enrichFrame`). It does NOT call `enrichFrame` —
coordinate math is `lib/geometry/`'s responsibility.

Selection highlight: selected BBox3D renders in white (`#ffffff`) and pulses via `useFrame`
(scale ±4% at ~0.64 Hz). An undrawn (`visible={false}`, F6.5) `<mesh><boxGeometry>` provides a reliable full-volume
click target (line segments alone are difficult to raycast in WebGL2).

For camera reset across frame switches, see `docs/edgecases/Edge_#4.md` Case 6 — resolved in Step 8 via `<Viewer3D key={frame.id} />` remount; `page.tsx` is the single wire point. **F2-C** then made this `key` dataset-aware: nuScenes uses a *stable* key (no remount → the camera holds during tracking/autoplay), COCO keeps `frame.id` (remount-reset). See Edge_F#2 Case 6.

### Frame-switch selection policy (dataset-aware, F2-C)

`page.tsx`'s `handleSelectFrame` clears or keeps the object selection based on `tracksAcrossFrames`
(true on nuScenes):
- **COCO** clears `selectedObjectId` on every switch — ids are `imageId-annId`, unstable across frames,
  so a kept id could ghost-highlight or match a different object (Edge_#5 Case 6).
- **nuScenes** KEEPS it — the id is an `instance` token, stable for the same object across frames, so
  keeping it tracks that object; absence in a frame just draws no highlight, and re-appearance
  re-highlights correctly (Edge_F#2 Case 5).
Either way it is one `selectedObjectId` (Immutable Rule #2) — only *when* it clears differs.

### Autoplay (F2-C)

An `isPlaying` flag in `page.tsx` drives a `setInterval` (`AUTOPLAY_INTERVAL_MS = 500` ≈ the real
nuScenes ~2 Hz cadence). Each tick reads the current frame via `useViewerStore.getState()` (no stale
closure) and advances using the pure `nextFrameIndex(index, count, {loop:true})` from `lib/sequence`
(loops at the end; a hard stop would flip `isPlaying` off). On nuScenes, advancing keeps the tracked
selection (no clear). The play/pause control is passed to the Timeline **only on nuScenes** (COCO's
independent frames make playback a meaningless slideshow). The boxes snap between keyframes (decision
4-A; the LiDAR cloud is per-keyframe too) — `Scene` keys each `BBox3D` on the stable instance id, so
the component persists frame to frame and is the seam for a future box-tween (lerp/slerp in
`lib/geometry`).

### Camera mode + inter-frame tween (F2-D)

Two viewing-smoothness layers on top of F2-C, both nuScenes-only and both built on the same seams
F2-C left clean. They share the gap they bridge: the scene renders at ~60 fps but keyframes update at
only ~2 Hz.

**F2-D-1 — camera follow (toggle).** A page-level `cameraMode: 'fixed' | 'follow'` (a pure VIEW flag,
NOT a selection field — Immutable Rule #2 untouched; mirrors `isPlaying`, reset to `'fixed'` on a
dataset switch). The Timeline header shows a `Fixed/Follow` button (nuScenes only). In `'follow'`,
`Viewer3D` sets the OrbitControls `target` to `selectFollowTarget(frame.detections3D, selectedId)` —
the selected box's current center, recomputed each frame so the pivot tracks the moving box (snap,
decision Q2). `selectFollowTarget` (pure, in `lib/geometry/camera-framing.ts`, tested) returns `null`
when nothing is selected or the selected instance is absent in the frame, and the caller falls back to
the frozen framing — so follow degrades gracefully to the F2-C fixed camera, never aiming at empty
space. The camera POSITION stays the one-time init (3rd-person, user-orbitable; only the aim tracks).
A consequence: a followed object that travels far still recedes (position is fixed) — accepted for the
short sequence. See Edge_F#2 Case 7.

**F2-D-2 — inter-frame box tween.** During autoplay each box GLIDES from its current keyframe pose to
the next instead of snapping. `page.tsx` computes `nextFrame` (the upcoming keyframe via
`nextFrameIndex`) and threads it + `playing` through `Viewer3D` → `Scene`, which builds a
`Map<instanceId, bbox3D>` of next poses and hands each `BBox3D` its own `nextCenter`/`nextRotation`.
`BBox3D` interpolates in `useFrame`: position via `lerpVec3`, rotation via `slerpQuat` (both pure, in
`lib/geometry/interpolation.ts`, tested), over `t = (elapsed − keyframeStart)/AUTOPLAY_INTERVAL_MS`
clamped to `[0,1]`. The per-box clock resets on each `frameId` change (and on a play restart) so a
tween always begins on a real measured pose. **Honesty (Rule #6):** the tween is gated on `playing`,
so paused / manual scrubbing shows the EXACT measured keyframe — an interpolated in-between pose is
never a static state, and the "Measured" badge keeps referring to the keyframe data. The LiDAR cloud
stays per-keyframe (the accepted box-smooth / points-snap dissonance). Objects with no next match hold
their current pose (no jump, no NaN). All visible boxes tween (cost negligible). See Edge_F#2 Case 8.

## Step 9.5 Component Contracts

All Step 9.5 components follow the same controlled-component pattern as
Step 5+ (props in, callbacks out; `page.tsx` is the single wire point).
Adopt/exclude rationale lives in `mvp-checklist.md` → "Step 9.5 — UI Density & Polish" (the longer private
note `docs/etc/NEW_UI.md` is no longer kept).
<!-- KO (move to a localized file)
채택/제외 이유는 `mvp-checklist.md`의 "Step 9.5 — UI Density & Polish"에 있다(더 긴 비공개 메모 `docs/etc/NEW_UI.md`는
더 이상 보관하지 않는다).
-->

| Component | Phase | Responsibility |
|---|---|---|
| `Header` | 2 ✅ | **F3:** a flush 44px app bar (border-bottom, no card); the meta line is hidden while `frameCount` is 0 (loading / error), because the Header is rendered in every state. App title + frame meta (`Frame N/M · X detections`, X = `detections3D.length` — the 3D main view's count, F2-A). Pure presentation; reads no store directly. **F2-A:** also hosts the dataset switcher (segmented `COCO \| nuScenes`, props `datasetId`/`onSelectDataset`) and the Estimated/Measured badge driven by `Frame.source` (amber = estimated, emerald = measured) — provenance is surfaced here, app-level, not in the per-frame Filters. |
| `HintBox` (inside `Viewer3D`) | 1 ✅ | **F3:** text in English ("Drag · rotate / Scroll · zoom / Click · select") — it was the only Korean UI string. Small overlay in the 3D viewer corner showing mouse controls. Static text; no state. Mounted as a sibling of `<Canvas>` inside `Viewer3D`'s `relative` wrapper; `pointer-events-none` so OrbitControls still receives drag events over the hint area. |
| `AnalyticsPanel` | 3 ✅ | **F3:** the `details` zone of the workspace (right column, under the camera); `h-full` with a 32px `PanelHeader`, body scrolls inside. Right-rail container that composes `SelectedObjectInfo`, `ConfidenceHistogram`, `ClassCountBar`. Holds no state of its own. **F2-E:** when `frameHasConfidence(frame)` is false (measured frames) the histogram is swapped for a local `NoConfidenceNote` ("Measured annotations · no confidence scores") that keeps the same heading/spacing so the panel doesn't reflow on dataset switch — mirrors `Filters` swapping the confidence slider for the distance slider. Has no background-deselect handler — deselection stays scoped to Filters / ObjectList / Viewer empty-space (information panels deselecting on background click feels accidental). |
| `SelectedObjectInfo` | 3 ✅ | Renders class / confidence / 2D bbox / 3D bbox / frame id / detection id of the selected detection. **F2-E:** the Confidence row shows "—" when `frameHasConfidence(frame)` is false, the same affordance as the missing-modality bbox rows. Shows a placeholder card when `selectedObjectId` is null OR when the id is not found in the current frame (defensive — `handleSelectFrame` already clears on frame switch). |
| `ConfidenceHistogram` | 3 ✅ | **F3:** the SVG is stretched to the panel width at a fixed 48px height (`preserveAspectRatio="none"`, lines use `vector-effect: non-scaling-stroke`) and the 0 / 0.5 / 1 tick labels are HTML below it — text inside a width-scaled viewBox grew with the panel (8 units → ~28px in a 700px panel). Ticks are now 10px at any width. Pure SVG bars over `BUCKET_COUNT=10` buckets of `[0..1]`. Bars above the current `confidenceThreshold` render in sky; below-threshold bars in zinc. Threshold itself drawn as a dashed vertical line. Bucket data comes from `selectConfidenceBuckets(frame)`. Not mounted on measured frames (F2-E, see `AnalyticsPanel`). |
| `ClassCountBar` | 3 ✅ | **F3:** counts come from `detections3D` (same basis as the header, list and timeline badge); class-name column widened to `w-28` with the full name as a tooltip. CSS-only horizontal bars (one row per class), iteration order = `selectClassCounts` Map order (first-appearance). Clicking a row dispatches `toggleClass`, the same action `ClassToggles` uses — the chart is a second entry point to the same store slice. Permissive-empty visual matches `ClassToggles`. |

### Charting Policy (Step 9.5)

- **Recharts is NOT adopted in Step 9.5.** With ≤10 detections per frame and
  ≤5 chart elements at any time, hand-rolled SVG/CSS is simpler and avoids a
  new dependency. PROJECT_DESIGN.md lists Recharts but as a possible stack
  item, not a binding choice. Re-evaluate only when KITTI or multi-frame
  aggregation arrives.
- `ConfidenceHistogram` uses SVG so the slider-threshold overlay shares the
  same coordinate system as the bars.
- `ClassCountBar` uses CSS `flex` + width-% bars so it remains a single
  scannable row per class. Donut/pie was rejected: 3-class dataset makes the
  arcs hard to compare, and arc math adds SVG complexity for no readability
  win.

### Layout (F3 workspace) — current

Since F3 (2026-11-25) `page.tsx` renders everything inside `components/workspace/WorkspaceShell.tsx`.
The shell defines **where each zone sits and how big it is**; it holds no state and computes nothing.
Viewers no longer size themselves — they fill the cell they are given.

```
Wide (lg, ≥1024px): full viewport, the page never scrolls (lg:h-screen, min-h 640px)
[ topBar     (Header, 44px, flush bar)                                     ]
[ filterBar  (Filters, 40px, flush bar)                                    ]
[ list       | main = Viewer3D                 | camera = Viewer2D (aspect) ]
[ ObjectList |                                 | details = AnalyticsPanel   ]
[ timeline   (Timeline, 84px)                                              ]
  columns: 240px | 1fr | 360px   (≥1400px: 272px | 1fr | 400px), gap/padding 8px
```

| Zone | 1440×900 | 1280×720 |
|---|---|---|
| 3D view (main) | 736×708 | 648×528 |
| camera cell, nuScenes (16:9) | 400×225 | 360×203 |
| camera cell, COCO (4:3) | 400×300 | 360×270 |
| object list | 272×708 | 240×528 |

- **Only panels scroll inside.** The object list and the details panel scroll in place; the page does
  not (`document.documentElement.scrollHeight === clientHeight`, verified at 1440×900, 1280×720,
  1536×700 for both datasets, with a selection and during autoplay).
- **Camera cell ratio** comes from `cameraAspect` (page: nuScenes 16/9, COCO 4/3). The cell carries
  `min-h-0 overflow-hidden`: without them a box with `aspect-ratio` grows to fit its content, and a
  portrait COCO photo stretched the cell to 400×600 (Edge_F#3 Case 1).
- **Fixed bar heights on wide screens** (`lg:h-11`, `lg:h-10`, `TIMELINE_ROW_HEIGHT_CLASS`) so the
  loading skeleton and the loaded page have identical pane rectangles — the page does not jump when
  data arrives (verified: all five pane rects equal before/after load).
- **Narrow (< lg):** zones stack in one column and the page scrolls. Order via `order-*`:
  3D → camera → timeline → list → details (3D first, Rule #5). The right column uses
  `contents lg:flex` so camera and details can be ordered independently on narrow screens.
- **Loading / error / empty** render in the same shell: pane placeholders (pulsing while loading), the
  error message + Retry or "No frames." in the main slot. The Header stays live in every state. (Until
  2026-11-29 that kept the dataset switcher usable during loading and after a failed load; since COCO
  was hidden the bar shows the dataset's name there instead — see "COCO mode hidden".)
- **Panel look** (`Panel.tsx`): `PANEL_CLASS` = zinc-900 background, 1px zinc-800 **border**,
  `rounded-lg`. A border, not `ring-inset`: an inset ring is painted under the content, so a photo or
  the 3D canvas filling the pane hid it. Data panels (list, details) have a 32px `PanelHeader`; viewers
  (3D, camera) get a corner `ViewerLabel` instead so the image keeps the full pane height. Section /
  filter labels share `SECTION_TITLE_CLASS` (11px, uppercase, semibold). Counts read "OBJECTS 40"
  (no parentheses).
- **Viewer labels follow provenance** (Rule #6): `Frame.source === 'nuscenes-measured'` →
  "LiDAR · measured 3D" / the name of the camera on screen (F6; "CAM_FRONT" until then); otherwise
  "3D · estimated from 2D" / "Image".
- **(F4 filled its spots — see "Review (F4)" below. F5 did not stack onto them: it added a
  Review | Evaluate mode in which each zone changes ROLE while the frame stays the same — see
  "Evaluation (F5)" below. F6 added the thumbnail row between the camera cell and the details panel —
  see "Six Cameras (F6)" below; the details panel is 43 px shorter than in the table above.)**
- **(2026-11-30) The photo can be folded away** on the wide layout: the details panel then takes
  its height (232 → 465 px at 1536×700). See "The short panel, the car's marker, moments" below.
- **Reserved spots for later features** (F3 design doc §12): F4 review buttons at the top of the
  details panel and progress in the top bar, review status at the right of each list row; F5 summary
  in the details panel and a confidence slider in the filter bar; F6 cameras in the camera cell.

<!-- KO (move to a localized file)
### 배치 (F3 작업 화면) — 현재

F3(2026-11-25)부터 `page.tsx`는 모든 것을 `components/workspace/WorkspaceShell.tsx` 안에 그린다. 화면 틀은
각 영역의 **위치와 크기만** 정하고, 상태나 계산은 갖지 않는다. 뷰어는 더 이상 자기 크기를 정하지 않고 받은 칸을 채운다.

- 넓은 화면(lg, 1024px 이상): 화면 전체를 쓰고 페이지는 스크롤되지 않는다. 열 폭 240 | 나머지 | 360
  (1400px 이상은 272 | 나머지 | 400). 1440×900에서 3D 736×708, 카메라 400×225(nuScenes) / 400×300(COCO).
- 목록과 정보 패널만 패널 안에서 스크롤된다.
- 카메라 칸 비율은 `cameraAspect`(nuScenes 16:9, COCO 4:3). `min-h-0 overflow-hidden`이 없으면 `aspect-ratio`
  칸이 내용 크기만큼 늘어난다(세로 COCO 사진에서 400×600, Edge_F#3 Case 1).
- 넓은 화면에서 상단 바·필터 바·타임라인 높이를 고정해, 로딩 화면과 로딩 후 화면의 칸 위치가 같다.
- 좁은 화면: 세로로 쌓이고 페이지가 스크롤된다. 순서는 3D → 카메라 → 타임라인 → 목록 → 정보.
- 로딩·오류·빈 데이터도 같은 틀 안에 그린다. 헤더는 항상 살아 있다(2026-11-29까지는 그래서 로딩 중이나 오류 뒤에도
  데이터셋을 바꿀 수 있었다. COCO를 숨긴 뒤로는 그 자리에 데이터 이름이 있다: "COCO 모드 숨김" 참고).
- 패널 모양(`Panel.tsx`): 배경 zinc-900, 1px zinc-800 테두리(border), rounded-lg. `ring-inset`은 내용 아래에
  그려져 사진·3D가 덮으면 가려지므로 쓰지 않는다. 데이터 패널은 32px 제목 줄, 뷰어는 모서리 이름표.
- 뷰어 이름표는 `Frame.source`로 정한다(규칙 #6). 실측이면 "LiDAR · measured 3D" / "CAM_FRONT",
  아니면 "3D · estimated from 2D" / "Image".
- 뒤 기능 자리: F4 검수 버튼은 정보 패널 맨 위, 진행률은 상단 바, 검수 상태는 목록 행 오른쪽. F5 요약은 정보 패널,
  confidence 슬라이더는 필터 바. F6 카메라는 카메라 칸.
-->

## Review (F4) — current

> **F6 note:** written when there was one camera. What six cameras changed in review (camera tags,
> "Seen by …", the two new orders, `[` / `]`, practice mode) is in "Six Cameras (F6)" below.

F4 (2026-11-25) turns the nuScenes view into a review tool: every measured 3D box can be approved,
rejected (with reasons) or marked unsure; the records are saved in the browser and exported. COCO is
untouched — its 3D is estimated, so there is nothing to approve or reject (Rule #6) — and renders
exactly as after F3. Design: `docs/plan-feature/F4_box_review.md`; edge cases: `Edge_F#4.md`.

### Data flow

```
selectedFrameId + selectedObjectId   (viewer-store — the ONLY selection state, Rule #2)
        │  page derives the target of every review action from these two
        ▼
review-store.reviews[scope]["frameId/objectId"] = ReviewRecord      (persisted)
        │
        ├─ summarizeProgress(frames, reviews) ──▶ Header progress, Timeline badges, panel "Frame n · x/y"
        ├─ verdictsOfFrame(frame, reviews) ─────▶ ObjectList row icons
        ├─ orderBoxes → buildQueue(visibleIds) ─▶ list order, J / K, "N to review"
        ├─ nextUnreviewed / nextFrameWithUnreviewed ─▶ auto-advance, N
        └─ buildReviewExport ──▶ JSON / CSV download
```

- **Review unit = one box in one frame.** The object id (`instance` token) repeats across frames,
  but each frame's box is drawn separately, so the key is the pair `reviewKey(frameId, objectId)`.
  Both ids are stored inside the record too; nothing ever splits a key.
- **No "box under review" state.** The store's actions take the target as arguments; the page always
  passes the current selection. Nothing derived (progress, queue, next box) is stored.
- **Scopes.** `'nuscenes'` = verdicts on the real annotations; `'nuscenes-practice'` = verdicts on
  the practice set. Separate maps — they never mix.

### review-store

```ts
type ReviewStore = {
  reviews: Record<'nuscenes' | 'nuscenes-practice', Record<string, ReviewRecord>>;
  storageFailed: boolean;   // true while saving is failing; NOT persisted
  setVerdict(scope, frameId, objectId, verdict, now?): void;
  toggleReason(scope, frameId, objectId, reason): void;   // rejected boxes only
  setNote(scope, frameId, objectId, note): void;          // rejected / unsure boxes only
  clearReview(scope, frameId, objectId): void;
  resetScope(scope): void;
};
```

| Concern | Behaviour |
|---|---|
| Transitions | Pure functions in `lib/review/records.ts`; a no-op returns the same map → no subscriber notification |
| Verdict change | Reasons survive only while `rejected`; the note survives for `rejected` and `unsure`; `approved` clears both. Same verdict again = no-op (timestamp kept) |
| Persistence | zustand `persist`, key `ai-detection-viewer.review`, `partialize` → `reviews` only, `skipHydration: true` |
| Loading | `page.tsx` calls `persist.rehydrate()` in an effect after mount → server HTML and first client render both start empty (no hydration mismatch) |
| Stored data | Treated as outside input: `merge` runs `sanitizeReviews` (drops records with bad ids / verdict, repairs soft fields, rebuilds keys) |
| Storage failure | `createSafeStorage` wraps the backend: nothing throws into an action; `storageFailed` goes true on a failed read/write and back to false on the next successful write (Edge_F#4 Cases 2, 7) |
| Other tabs | `page.tsx` rehydrates on the `storage` event so an older tab cannot overwrite newer records (Edge_F#4 Case 4) |
| Stale records | A record whose box is not in the loaded data is ignored by progress / export; it is deleted only by Reset |

### What blocks a verdict (`getReviewBlock`)

`playing` (boxes are at interpolated poses, Rule #6) → `no-selection` → `not-in-frame` (the tracked
selection has no box in this frame) → `hidden` (filtered out, so not drawn in 3D). Buttons are
disabled and the reason is shown; the page handlers re-check the same value.

### Queue, auto-advance, shortcuts

- **Order** (`QueueOrder`, page-level view state, reset on dataset switch): `scene` (dataset order),
  `evidence` (fewest LiDAR points first; unknown counts last), `camera` (in-camera first). Stable sorts.
- **Queue** = the ordered boxes that pass the filters. The list still shows every box (hidden ones
  dimmed); J / K and auto-advance walk the queue only.
- **Auto-advance:** Approve and Unsure select `nextUnreviewed` (wraps within the frame, never returns
  the current box); Reject stays (reasons). The frame never changes on its own.
- **N** = `nextFrameWithUnreviewed` with the SAME filter rule as the queue (Edge_F#4 Case 6), then
  selects that frame's first unreviewed box and stops playback.
- **Shortcuts** (`resolveShortcut`, pure): `A` `R` `U` verdicts, `C` clear, `J` `K` step, `1`–`6`
  reasons, `N` next frame, `Z` camera zoom. Not while typing (`isTypingTarget`), not with
  Ctrl / Meta / Alt; only J / K auto-repeat. With a non-Latin input method (`key` = "ㅁ" / "Process")
  the physical key (`code`) decides (Edge_F#4 Case 5). An open `ExportMenu` stops key events before
  they reach the shortcut listener.
- **Focus rule:** verdict / reason / clear / zoom buttons blur after a MOUSE click (`event.detail > 0`),
  because a verdict moves the selection and Space would re-fire the button on the next box.

### Camera cell (Viewer2D) in review

- `zoom` (page state, default on) + a selected box that is in the image → the SVG `viewBox` becomes
  `zoomRegion(bbox)` and the selected box is drawn as its **projected 3D box**: 8 white edges, the
  front face in sky with diagonals (`Detection2D.corners`, `BOX_EDGES`, `BOX_FRONT_FACE`). Other boxes
  become faint, label-less, still clickable rectangles. Zoom strokes use `non-scaling-stroke`.
- Full view, no selection, or a filtered-out selection → the pre-F4 rendering, unchanged.
- Selected box exists in 3D but not in this image → notice "Selected box is outside {label} · check
  it in the 3D view". Only on viewers that have the zoom toggle (nuScenes).
- Limit: the photo is 1600×900; a distant object is enlarged, not sharpened.

### Evidence strip

Above the verdict buttons, always visible: LiDAR point count (amber + "weak" at ≤ 4), visibility bin,
"In camera" / "Not in camera". All three are the dataset's records; tooltips state that the LiDAR count
is nuScenes' count on the original sweep and that visibility is across all 6 cameras (wording checked
against the nuScenes schema docs).

### Export

`buildReviewExport(frames, reviews, { scope, exportedAt })` → `{ format: 'ai-detection-viewer/review@1',
exportedAt, dataset, practice, summary, reviews[] }`; rows = reviewed boxes only, frame order then box
order, each with `frameIndex`, `frameId`, `objectId`, `annotationToken`, `class`, `verdict`, `reasons`,
`note`, `reviewedAt`. CSV: RFC 4180 quoting, CRLF, reasons joined by `;`, a leading `'` on a note a
spreadsheet would run as a formula; a UTF-8 BOM is added at download time. File name:
`review_<scope>_<YYYYMMDD-HHmm>.<ext>`.

### Practice mode (F4-F)

- `makePracticeSet(raw, { seed, inCamera })` modifies ~10% of each frame's boxes in the RAW prepped
  data (position 1.0–1.6 m, size ×1.45–1.7 or ×0.55–0.65 with the bottom kept, heading ±30–60°,
  class swap) and returns the modified copy + the answer key. The parser then runs as usual, so the
  3D box, its projection and the 2D rectangle agree, and ids are unchanged (Rule #1). The sample file
  is never written.
- Fairness rules: candidates need ≥ 5 LiDAR points or to be in the camera; at least half of a frame's
  errors go to in-camera boxes; class errors only in the camera; heading errors only on boxes ≥ 2 m
  and ≥ 1.5× elongated. Deterministic per seed (per-frame generator).
- **Honesty (Rule #6).** `page.tsx` keeps `plantedErrors` (set together with `frames`) as the truth of
  what is on screen; badge ("Practice · labels modified", never "Measured"), the 3D tag, the review
  scope and the export flag key on it, not on the toggle.
- `scorePractice` → found / foundWithReason / missed / pending / falseAlarms, per frame and overall.

### Width budget of the top bar

The bar is a fixed 44px slot and must stay on one line from 1024px. Below 1280px (`xl`) the
"· N detections" text (when review content is present) and the "N rejected / N unsure" texts are
hidden (Edge_F#4 Case 3). Anything added to the bar must be checked at 1024px.

<!-- KO (move to a localized file)
## 검수 (F4) — 현재

F4(2026-11-25)부터 nuScenes 화면은 검수 도구다. 실측 3D 박스를 승인 / 반려(사유) / 판단 불가로 판정하고,
기록은 브라우저에 저장되며 내보낼 수 있다. COCO는 3D가 추정값이라 검수 대상이 아니며 F3 때와 같다.

- 검수 단위는 "한 프레임의 박스 하나". 키는 (프레임 ID, 객체 ID) 쌍. "검수 중인 박스" 상태는 없고, 항상
  `selectedFrameId` + `selectedObjectId`에서 대상을 정한다(규칙 #2). 진행률·대기열·다음 박스는 저장하지 않고 계산한다.
- 범위(scope): `nuscenes`(원본) / `nuscenes-practice`(연습). 서로 섞이지 않는다.
- review-store: 전이는 `lib/review/records.ts`의 순수 함수. zustand `persist`로 localStorage에 저장하되
  화면이 뜬 뒤 불러온다(hydration 불일치 방지). 불러온 값은 검증한다. 저장소 접근을 감싸 실패가 판정을
  죽이지 않게 하고 `storageFailed`로 알린다. 다른 탭이 저장하면 다시 읽는다.
- 판정 불가 조건: 재생 중 → 선택 없음 → 이 프레임에 없음 → 필터로 가려짐.
- 대기열: 정렬(장면 순서 / LiDAR 점 적은 순 / 카메라에 보이는 것 먼저) 후 필터를 통과한 박스. 승인·판단 불가는
  다음 미검수로 자동 이동, 반려는 머묾. `N`은 대기열과 같은 필터 규칙으로 다음 프레임을 찾는다.
- 단축키: A R U 판정, C 지우기, J K 이동, 1~6 사유, N 다음 프레임, Z 카메라 확대. 입력 중·조합키는 무시,
  J K만 반복. 한글 입력 상태에서는 물리 키로 판단.
- 카메라 칸: 확대(기본) + 선택한 박스가 사진에 있으면 그 주변으로 확대하고 3D 박스를 투영한 선을 그린다.
  사진에 없으면 안내 문구. 전체 보기는 F4 이전과 같다.
- 근거 줄: LiDAR 점 개수(4개 이하면 weak), 가려짐 단계, 카메라에 보이는지. 모두 nuScenes의 기록이다.
- 내보내기: 검수한 박스만, 요약 포함. JSON / CSV.
- 연습 모드: 원본 JSON 단계에서 프레임당 약 10%의 박스를 시드에 따라 어긋나게 한다. 원본 파일은 바뀌지 않는다.
  화면의 표시(배지, 3D 이름표, 범위, 내보내기)는 토글이 아니라 실제로 불러온 데이터에 따라 정해진다.
- 상단 바는 1024px부터 한 줄이어야 한다. 1280px 미만에서는 일부 글자를 숨긴다.
-->

## Evaluation (F5) — current

> **F6 note:** written when there was one camera. The rules below are unchanged and now apply PER
> PHOTO; the data flow, the totals, the 3D colours and the numbers of the shipped sample are in "Six
> Cameras (F6)" below (60 photos: 349 / 182 / 107 / 180; the front camera alone is still 91 / 83 / 13 / 26).

F5 (2026-11-26) adds a second job to the nuScenes workspace: **scoring a 2D camera detector against
the labels.** YOLOv8n is run offline on the ten CAM_FRONT photos; the app compares its boxes with the
labels' 2D projections and shows what was found, missed and falsely reported — and *where in 3D* the
misses are. This evaluates a 2D camera detector, not 3D detection. COCO has no evaluate mode.
Design: `docs/plan-feature/F5_camera_detection_eval.md`; edge cases: `Edge_F#5.md`.

### Two modes, one workspace

`page.tsx` holds `mode: 'review' | 'evaluate'` (a view setting like `cameraMode`; not stored, reset to
`'review'` on a dataset switch). The frame and `selectedObjectId` are shared by both modes. The
`WorkspaceShell` zones stay where they are; each changes role:

| Zone | Review (F4) | Evaluate (F5) |
|---|---|---|
| top bar, left | dataset, badge, Practice | + `ModeSwitch`; Practice hidden while evaluating |
| top bar, right | review progress, Export | `EvaluationHeadline`: model name, overall Precision / Recall |
| filter bar | distance slider, class chips | **"Min score"** slider (the store's `confidenceThreshold`), class chips, "n/m results" |
| list | `ObjectList` (every 3D box) | `ResultList` (this frame's results: missed → false alarm → found → not scored) |
| 3D view | class colours | **outcome colours** via `boxColors` + legend (found green, missed red, everything else grey) |
| camera cell | labels; zoom draws the projected 3D box | `overlay`: labels dashed, model boxes solid, outcome colours; zoom shows both |
| details | "Review" panel | `EvaluationPanel` with `SelectedResult` pinned on top |
| timeline badge | reviewed / total | "N missed" (or "no preds") |

`evaluating = mode === 'evaluate' && reviewEnabled && plantedErrors === null`. Practice and evaluate
exclude each other in both directions (a practice set has deliberately wrong labels and cannot be an
answer key): Evaluate is blocked, with the reason in its tooltip, while practising, and the Practice
toggle is hidden while evaluating.

### Data flow

```
predictions.json ── usePredictions(url) ── parsePredictions ──▶ PredictionSet { model, camera, byFrame }
                                                                 (nothing filtered at parse time)
frames + PredictionSet + { minScore: confidenceThreshold, iouThreshold: 0.3 }
        │  evaluateFrames  (page, useMemo — re-runs on every slider move; 0.2–0.4 ms for 10 frames)
        ▼
DatasetEvaluation { byFrame: Map<frameId, FrameEvaluation>, summary, evaluatedFrames, framesWithoutPredictions }
        ├─ summary ─────────────────────────▶ EvaluationHeadline, EvaluationPanel (totals, by distance, by class)
        ├─ byFrame.get(id).counts ──────────▶ Timeline badges, panel "Frame n" row, list chips
        └─ useFrameResults(frame, predictions, frameEvaluation, selectedObjectId, class chips, outcome chips)
              ├─ orderResults ──────────────▶ ResultList rows
              ├─ resultQueue ───────────────▶ J / K
              ├─ findResult ────────────────▶ SelectedResult (describeResult)
              ├─ buildOverlay ──────────────▶ Viewer2D `overlay` (ImageRect[] + focus)
              └─ boxOutcomeColors ──────────▶ Viewer3D `boxColors`
```

- **Predictions are a separate type and a separate file** (`Prediction2D`, field `score`; not in
  `Frame`). `detections2D` / `detections3D` stay the 2D / 3D halves of one object with one id
  (Rule #1); a prediction has no 3D half and is not the label it may match. Surfaces that draw labels
  therefore keep hiding the placeholder confidence with `frameHasConfidence` unchanged (F2-E), and
  only prediction-drawing surfaces show a score.
- **Scoring happens at the selector level**, from (frames, predictions, score). The file is never
  filtered when parsed, so the slider re-scores everything (CLAUDE.md: threshold filtering at the
  selector level).
- **Load.** `predictions.json` is requested next to the dataset (`PREDICTION_SOURCES`). It is
  independent of the dataset request: if it fails, review works and evaluate mode says "Predictions
  unavailable" with the reason. Both requests go through `fetchJson`, which reports an HTTP failure
  as its status instead of a JSON parse error (F5-0).

### The rules (`lib/evaluation/match.ts`)

1. **Labels** = the frame's `detections2D` (boxes that project into the camera image) of an evaluated
   class (`person, bicycle, car, motorcycle, bus, truck`). Their 2D rectangle is the projection of the
   3D box — **approximate**, looser than the object (Rule #6; stated in the camera legend and the
   panel).
2. **Predictions** that take part = an evaluated class and `score ≥ minScore` (default 0.25).
3. **Greedy matching**, highest score first: each prediction takes the still-unmatched label **of its
   class** it overlaps most; `IoU ≥ 0.3` → the label is **found**. One label, one prediction.
   0.3, not the benchmark 0.5, because the projected labels are loose: at 0.5 more than 20 correct
   detections are each counted as a miss plus a false alarm (`sample-data.test.ts` locks this; the
   design probe measured 28).
4. **Not scored** = labels with nuScenes visibility `v0-40`: neither found nor missed, and a
   prediction of the same class lying on one is dropped rather than called a false alarm. Caveat:
   nuScenes rates visibility over all six cameras, not the front camera alone.
5. Every other unmatched label is **missed**; every other unmatched prediction is a **false alarm**.
6. Each miss / false alarm carries its **nearest** box of the other kind and the one fact that kept
   it from counting (`wrong-class`, `below-min-score`, `low-overlap`, `matched-elsewhere`). These are
   facts for the reader, not a diagnosis of the model.

`Precision = found / (found + falseAlarm)`, `Recall = found / (found + missed)`; both are `null`
(shown "—", never 0%) when the denominator is 0. Breakdowns (10 m distance bands, class) are recall
only — a false alarm has no matched label, hence no measured distance.

**A frame with no entry in the file is not evaluated** (badge "no preds", left out of the totals); a
frame with an empty entry was run and all its scored labels are missed.

On the shipped sample at the default rules: found 91, missed 83, false alarms 13, not scored 26 →
Precision 88%, Recall 52%; recall by class car 18/22, person 73/112, motorcycle 0/40. **Ten frames,
one camera, one scene — a demonstration that the analysis works, not a statement about the model.**

### Selection (Rule #2)

Still one `selectedObjectId`. A label result (found / missed / not scored) is selected by its
**object id**, so the 3D box, the list row and both rectangles highlight together; a false alarm is
selected by its **prediction id** `pred:<frameId>:<fileIndex>` (cannot collide with a hex instance
token; carries the frame so a stale id can never point at another prediction). `findResult` resolves
either id; `selectionIdOf(result)` is the id to store. One page effect drops a prediction id when it
no longer names a result on screen (frame change, leaving evaluate mode, the slider passing it,
predictions unavailable). A false alarm highlights nothing in the 3D view: a model box is a 2D
rectangle with no depth, and no 3D position is invented for it (Rule #6).

### Viewer contracts added by F5

- **`Viewer2D` `overlay?: ImageOverlay`, `legend?`.** With an overlay the viewer draws
  `overlay.rects` instead of the frame's boxes and, in zoom mode, crops to `overlay.focus`. Strokes
  and dashes are in screen pixels (`non-scaling-stroke`); captions scale with the visible region so
  they are the same size on screen at any zoom. A rectangle without `selectId` lets clicks through.
  The viewer knows nothing about evaluation; `lib/evaluation/overlay.ts` decides what is drawn
  (labels dashed, model boxes solid, outcome colour, selected emphasised and captioned, the rest
  dimmed, plus the selected result's **companion** box — the one its explanation refers to, even if
  it is below the minimum score). Without an overlay the review / COCO paths are untouched.
- **`Viewer3D` `boxColors?: ReadonlyMap<id, colour>`, `legend?`.** Passed down to `BBox3D` as
  `color`. Only the material colour changes: same components, same keys, same Canvas — verified that
  mode switches, slider moves, frame switches and autoplay do not re-create the canvas.
- **`Timeline` `badges?`**, **`Header` `modeSwitch?`**, **`Filters` `thresholdLabel` /
  `defaultThreshold` / `countNoun`** — slots and labels; none of these components knows what
  evaluation is.

### Filters in evaluate mode

- The store's `confidenceThreshold` is the model's minimum score: set to 0.25 on entering, to 0 on
  leaving; it never filters labels in this mode (`labelThreshold = 0`), and the distance filter is
  off (`labelMaxDistance = DISTANCE_MAX`).
- **Class chips** hide (rows dimmed, boxes not drawn in the photo or the 3D view); **outcome chips**
  (`shownKinds`, page state) filter the list and the photo. **Neither changes a number** — totals
  are always over everything (the same principle as F4: the queue follows the filters, the progress
  denominator does not).
- **Reset** returns the score to 0.25 and clears the class chips; it leaves review mode's distance
  filter alone (Edge_F#5 Case 1).
- Below the file's own minimum (`model.minScore`, 0.05) the panel states the score actually in
  effect (Edge_F#5 Case 2).

### Shortcuts

`resolveShortcut` is reused unchanged. In evaluate mode the page handles `step` (J / K, over
`resultQueue`) and `toggle-zoom` (Z) and ignores every action that writes a review.

### Width budget

The mode switch (126px) is in the top bar's left group. Checked one line / no page scroll at 1024,
1100, 1279 and 1280 in review, practice and evaluate (evaluate also at 1440, 1536 and 1920); the
tightest is review at 1024 (68px between the groups). The practice badge reads "Practice" below 1280px. Below 1024px the layout
stacks (F3) and the left group wraps.

<!-- KO (move to a localized file)
## 평가 (F5) — 현재

F5(2026-11-26)는 nuScenes 화면에 두 번째 일을 더했다. **2D 카메라 탐지 모델을 정답과 비교해 채점**하는 것이다.
YOLOv8n을 앞 카메라 사진 10장에 미리 돌려 두고, 앱이 그 박스를 정답의 2D 투영과 비교해 찾음 / 놓침 / 헛짚음과
"놓친 것이 3D 어디에 있는지"를 보여준다. 3D 탐지 평가가 아니다. COCO에는 평가 모드가 없다.

- **모드:** `page.tsx`의 `mode`(`review` | `evaluate`). 화면 설정이며 저장하지 않는다. 프레임과 `selectedObjectId`는
  두 모드가 함께 쓴다. 화면 틀은 그대로이고 칸의 역할만 바뀐다(위 표). 연습 모드와 평가 모드는 서로 막는다.
- **데이터 흐름:** `predictions.json` → `parsePredictions`(읽을 때는 아무것도 거르지 않음) → 슬라이더 값과 함께
  `evaluateFrames`(page의 `useMemo`, 슬라이더가 움직일 때마다 다시 계산, 10개 프레임에 0.2~0.4ms) → 상단 숫자,
  패널, 타임라인 배지, 그리고 `useFrameResults`가 목록 순서, J/K 대기열, 선택한 결과, 사진에 그릴 사각형, 3D 색을 만든다.
- **예측은 별도 타입, 별도 파일**이다(`Prediction2D`, 필드 이름 `score`, `Frame`에 넣지 않음). 그래서 규칙 #1(2D와 3D의
  ID가 같다)이 그대로이고, 정답을 그리는 곳은 F2-E대로 점수를 숨긴다.
- **채점 규칙:** 정답 = 사진에 투영되는 박스 중 평가 대상 클래스(근사치임을 화면에 표시). 예측 = 평가 대상 클래스이고
  점수가 기준 이상(기본 0.25). 점수가 높은 예측부터 **같은 클래스**의 짝 없는 정답 중 가장 많이 겹친 것과 짝짓고
  IoU 0.3 이상이면 찾음. 가시성 0~40%인 정답은 채점 제외(그 위의 같은 클래스 예측도 헛짚음으로 세지 않음).
  나머지 정답은 놓침, 나머지 예측은 헛짚음. 놓침과 헛짚음에는 "가장 가까운 상대"와 이유 한 가지가 붙는다.
- Precision = 찾음 ÷ (찾음 + 헛짚음), Recall = 찾음 ÷ (찾음 + 놓침). 분모가 0이면 `null`이고 화면에는 "—".
  거리별·클래스별 지표는 Recall뿐이다.
- **예측 파일에 없는 프레임은 평가하지 않는다**("no preds", 합계에서 제외). 예측이 0개인 프레임은 돌린 것이므로 전부 놓침.
- 실제 데이터의 기본 결과: 찾음 91, 놓침 83, 헛짚음 13, 채점 제외 26 → Precision 88%, Recall 52%.
  **프레임 10개, 카메라 1대, 장면 1개다. 분석이 동작함을 보이는 것이지 모델 성능의 주장이 아니다.**
- **선택(규칙 #2):** 여전히 `selectedObjectId` 하나. 정답 쪽 결과는 객체 ID, 헛짚음은 예측 ID(`pred:<프레임>:<번호>`).
  예측 ID는 그 결과가 화면에서 사라지면(프레임·모드 전환, 슬라이더) 해제한다. 헛짚음은 3D에 표시하지 않는다(위치 정보가 없음).
- **뷰어에 더한 입력:** `Viewer2D`의 `overlay`(그릴 사각형 목록)와 `legend`, `Viewer3D`의 `boxColors`(박스별 색)와
  `legend`, `Timeline`의 `badges`, `Header`의 `modeSwitch`, `Filters`의 이름·기본값·개수 단위. 이 컴포넌트들은 평가가
  무엇인지 모른다. 3D는 색 값만 바뀌고 캔버스를 다시 만들지 않는다(확인함).
- **필터:** 평가 모드에서 `confidenceThreshold`는 모델의 최소 점수다(들어갈 때 0.25, 나올 때 0). 클래스 칩과 결과 칩은
  보이는 것만 거르고 숫자는 바꾸지 않는다. Reset은 검수 모드의 거리 필터를 건드리지 않는다.
- **단축키:** 평가 모드에서는 J / K / Z만 동작하고 검수 기록을 쓰는 키는 무시한다.
- **상단 바 폭:** 전환 버튼 126px. 1024px(검수 모드)에서 두 묶음 사이 여유 68px이 가장 빠듯하다.
-->

## Six Cameras (F6) — current

F6 (2026-11-26) makes the nuScenes workspace use all six cameras of the vehicle (`CAM_FRONT`,
`CAM_FRONT_LEFT`, `CAM_FRONT_RIGHT`, `CAM_BACK`, `CAM_BACK_LEFT`, `CAM_BACK_RIGHT`). Review (F4) and
evaluation (F5) keep their structure; what changes is that "the photo" became "one of six photos".
COCO is untouched (one image, no `cameras`). Design: `docs/plan-feature/F6_six_cameras.md`; edge
cases: `Edge_F#6.md`. **Where this section and the F4 / F5 sections above disagree about cameras,
this section is current** (those describe the single-camera state they were written in).

### Data: `Frame.cameras`

```ts
type Frame = {
  /* …existing fields… */
  cameras?: CameraView[];   // nuScenes only; default camera first
};
type CameraView = {
  name: string;             // "CAM_FRONT_LEFT"
  imageUrl: string; imageWidth: number; imageHeight: number;
  detections2D: Detection2D[];   // this frame's 3D boxes projected into THIS photo; same ids (Rule #1)
};
```

- **Invariant:** `frame.cameras[0]` IS the view in the top-level fields — `frame.detections2D ===
  frame.cameras[0].detections2D`. So on a nuScenes frame `frame.detections2D` means "the default
  camera's boxes", never "any camera's". Anything about another camera or all of them goes through
  `lib/cameras`. (Audited in F6-D: the only direct readers left are code that is handed a
  camera-view frame, the COCO paths, and the timeline's front-camera thumbnail.)
- **`frameAsCamera(frame, name)`** returns the frame with that camera's photo and 2D boxes in the
  top-level fields (3D boxes, points and id shared, not copied). It is what lets everything written
  for one photo — `Viewer2D`, `selectVisibleDetectionIds`, `evaluateFrame`, `buildOverlay`,
  `SelectedObjectInfo` — work on any camera unchanged. Returns the same object for the default
  camera / an unknown name / a frame without cameras.
- **Prepped file, format 1.2:** each frame gains `cameras: [{ channel, image, egoPose,
  calibratedSensor }]`; the top-level `image` / `egoPose` / `calibratedSensor` stay (= CAM_FRONT =
  `cameras[0]`). A 1.0 / 1.1 file has no `cameras` and parses as the one camera it always was.
- **Each photo's own ego pose.** The six cameras fire up to 35 ms apart (the car moves 3–17 cm), so
  nuScenes stores an `ego_pose` per photo. The parser projects into a camera with THAT pose
  (`globalToEgo(ann, camera.egoPose)` → camera calibration); reusing CAM_FRONT's shifted rectangles
  by a median of 2.8 px and up to 41 px. **The 3D frame is unchanged:** 3D boxes and LiDAR points
  are still expressed in the top-level (CAM_FRONT) ego pose, so nothing in the 3D view or in any
  distance moved.
- **Sample:** 60 photos (8.04 MB), `nuscenes.json` 1,535 KB. 583 boxes: 443 seen by one camera, 140
  by two, 0 by none; per camera 200 / 79 / 184 / 55 / 36 / 169.

### `lib/cameras` (pure)

| Function | What it answers |
|---|---|
| `cameraViews(frame)` | every view, default first; a frame without `cameras` → one unnamed view (`SINGLE_VIEW = ''`) |
| `frameAsCamera(frame, name)` | the frame as one camera sees it (above) |
| `camerasSeeing` / `camerasByObject` | which cameras have a 2D box of an object |
| `visibleFraction(detection)` | share of the projected box inside the photo: clamped `bbox` area ÷ area around the unclamped `corners` |
| `camerasByBestView` / `bestViewsByObject` | the cameras seeing an object, best first: larger visible share, then larger on the image, then camera order |
| `pickCamera(frame, objectId, current)` | the camera to show: keep `current` if it sees the object (the photo must not change under the user); otherwise the best view; nothing selected / seen by none → `current` |
| `stepCamera(row, current, ±1)` | neighbour in the thumbnail row, wrapping (the cameras form a ring) |
| `CAMERA_DISPLAY_ORDER`, `inDisplayOrder`, `cameraShortName` | look-around order BL FL F FR BR B (neighbours in the row are neighbouring cameras); "CAM_FRONT_LEFT" → "FL" |
| `preloadOrder(frames, index, framesAhead)` | photo URLs to fetch ahead: current frame, then following frames in playback order, wrapping, no duplicates |

### Active camera (page view state)

`useActiveCamera(frame, selectedObjectId)` → `{ activeCamera, setCamera, resetCamera }`. Which photo
the camera cell shows is a VIEW setting like `cameraMode` / `cameraZoom`: not stored, not a
selection — `selectedObjectId` stays the only selection (Rule #2), and the camera follows FROM it.

- **Automatic** when the selection or the frame changes: `pickCamera`. This also makes the photo
  follow a tracked object from one camera to the next during playback.
- **Manual:** a thumbnail click or `[` / `]` (`setCamera`) holds until the selection or frame changes.
- Chosen **while rendering** (state adjusted when the `(frame, selection)` key changes), not in an
  effect, so no frame is painted with the old photo and its "outside this camera" notice.
- `page.tsx` derives `viewFrame = frameAsCamera(currentFrame, activeCamera)`; `Viewer2D`, the 2D
  visible set, the details panel's 2D row and the per-photo evaluation take `viewFrame`; the 3D view,
  the object list and every review action take `currentFrame`.

### Layout: the thumbnail row

`WorkspaceShell` has an optional `cameraStrip` slot between the camera cell and the details panel
(same `order` as the camera cell, so on narrow screens it stays under the photo). `CameraStrip` is a
grid of `cameraSlots` cells — the largest camera count of any frame — so a frame with fewer cameras
leaves cells empty instead of resizing the row (Edge_F#6 Case 2); shown when `cameraSlots > 1`. Each
thumbnail: the photo (the same file as the large image), short name, sky ring on the active camera,
a white marker where the selected box is, and in evaluate mode a badge with that photo's miss count.
The row's height follows its width (16:9 cells): 400×35 in the 400 px column, 360×32 in the 360 px
one. **Cost:** the details panel is 43 px shorter than after F5 (232 px at 1536×700).

| Zone | 1536×700 | 1280×720 | 1440×900 |
|---|---|---|---|
| camera cell | 400×225 | 360×203 | 400×225 |
| thumbnail row | 400×35 | 360×32 | 400×35 |
| details panel | 400×232 | 360×278 | 400×432 |

Photos are preloaded in the background (`usePhotoPreload(preloadOrder(frames, index,
PRELOAD_FRAMES_AHEAD))`, 2 at a time, 300 ms after a change); all ten frames today. 60 photos are
fetched in exactly 60 requests — large image, thumbnail, timeline and preloader share a file.

### Review with six cameras

- Object-list rows show a **camera tag** instead of the camera icon: the short name of the box's best
  view, plus "+" when a second camera sees it ("B+"); full names in the tooltip. Single-camera
  frames keep the icon.
- The evidence line says **"Seen by B · BR"** (best view first) or "No camera sees it".
- `Viewer2D` `outsideNote`: "Selected box is outside CAM_FRONT_RIGHT · seen by B, BR".
- **Orders** (`QueueOrder`): `camera` now groups by best-view camera in look-around order, unseen
  boxes last ("By camera"; with one camera it is the old "in camera first"); `unsure` puts boxes
  marked unsure first ("Unsure first") and reads the live records — `orderBoxes(frame, order,
  reviews?)`. Under `unsure`, Approve / Unsure advance to `nextUnsure` before `nextUnreviewed`.
  Because a verdict can now move the selected row, `ObjectList` keys its scroll-into-view on the
  row's index as well (Edge_F#6 Case 1).
- **Shortcuts:** `[` / `]` → `{ type: 'camera', direction }` (once per press, not while typing).
- **Practice mode:** "the camera sees it" = any camera does (`cameraViews`). Same seed, different
  planted errors than before F6 (the candidate pool grew from 200 to 583 boxes).
- Review records are keyed by (frame, object) and are unaffected.

### Evaluation with six cameras

**One photo is the unit.** A 2D detector sees one photo at a time, so each photo is scored on its own
and the counts are added; an object in the overlap of two cameras is two labels.

```
predictions.json (@2) ── parsePredictions ──▶ PredictionSet { model, cameras, byFrame: Map<frameId, Map<camera, Prediction2D[]>> }
frames + PredictionSet + rules
        │  evaluateFrames
        ▼
DatasetEvaluation { byFrame: Map<frameId, FrameCamerasEvaluation>, summary (per photo), byCamera[], objects, ignored,
                    evaluatedFrames, evaluatedPhotos, framesWithoutPredictions, photosWithoutPredictions }
FrameCamerasEvaluation { byCamera: Map<camera, FrameEvaluation>, counts (sum), objects: Map<objectId, ObjectOutcome>,
                         camerasWithoutPredictions, ignored, notEvaluated }
        ├─ byCamera.get(activeCamera) ─▶ useFrameResults → ResultList, Viewer2D overlay, J / K   (the photo on screen)
        ├─ objects ────────────────────▶ boxOutcomeColors → Viewer3D                             (per object)
        ├─ counts ─────────────────────▶ Timeline badge, panel "Frame n" row                     (sum of the frame's photos)
        └─ byCamera.get(c).counts ─────▶ thumbnail badges
```

- **`FrameEvaluation` now means one photo** (name kept from F5). `evaluateFrame(frame, predictions,
  rules)` is unchanged apart from the rack rule; it is handed `frameAsCamera(frame, name)`.
- **Per object** (`mergeObjectOutcomes`): found if ANY camera's photo found it, else missed if any
  photo scored it, else not scored. Used for the 3D colour (one box, one colour; legend "found by a
  camera / missed by all") and the panel's "By object" line — never mixed into precision / recall.
- **Bicycle-rack rule** (`match.ts`, checked last): an unmatched bicycle / motorcycle prediction whose
  CENTRE lies inside a `static_object.bicycle_rack` label is `ignored` — not a result, not counted,
  not selectable; drawn grey on the photo with its rack. `EvaluationRules.ignoreRackRegions: false`
  turns it off. The nuScenes detection benchmark filters the same boxes, by centre.
- **Prediction ids** carry the camera: `pred:<frameId>:<camera>:<index>`. A false-alarm selection is
  dropped when another camera's photo is shown (Edge_F#6 Case 3). File format `@1` (one camera per
  file) is still read.
- **"Not run" vs "ran and found nothing" is per photo.** A frame entry without a camera → that photo
  is not evaluated (thumbnail "–", list message, left out of the totals); a frame none of whose photos
  was run is left out entirely (Edge_F#6 Case 4).
- **Pinned strip:** a label result adds what the other cameras made of the object ("other camera: F
  missed", `describeOtherViews`); a selected box without a result in this photo says which of four
  reasons applies (not in this photo — with where it is; seen by no camera; a class the model cannot
  name; a bicycle rack).
- **Panel:** precision / recall and every breakdown are per photo ("349 of 531 labels in 60 photos");
  "Recall by camera" is new, with the per-object line under it; the frame row is the sum over the
  frame's photos, the list is one photo (its title carries the camera tag).

On the shipped sample at the default rules: **349 found, 182 missed, 107 false alarms, 180 not scored
→ Precision 77%, Recall 66%** (rack rule off: 121 false alarms, 74%). The front camera alone is
unchanged: 91 / 83 / 13 / 26. Per camera (found / missed / false alarms / not scored): F 91/83/13/26,
FL 58/17/2/3, FR 102/34/40/48, B 19/21/1/8, BL 16/12/2/4, BR 63/15/49/91. Per object: 295 of 418
found by at least one camera. **One scene, ten moments — still a demonstration, not a statement about
the model.**

<!-- KO (move to a localized file)
## 카메라 6대 (F6) — 현재

F6(2026-11-26)부터 nuScenes 작업 화면은 차량의 카메라 6대를 모두 쓴다. 검수(F4)와 평가(F5)의 구조는 그대로이고,
"사진 한 장"이 "사진 6장 중 한 장"이 됐다. COCO는 그대로다(사진 하나, `cameras` 없음). **이 절과 위의 F4·F5 절이
카메라에 대해 다르게 말하면 이 절이 현재 상태다**(그 절들은 카메라가 한 대이던 때의 기록이다).

### 데이터: `Frame.cameras`
- `Frame`에 `cameras?: CameraView[]`(nuScenes만, 기본 카메라가 맨 앞). `CameraView`는 카메라 이름, 사진, 그 사진에
  비춘 2D 박스 목록이다. 같은 객체는 어느 카메라에서든 ID가 같다(규칙 #1).
- **불변 조건:** `frame.cameras[0]`이 곧 최상위 필드의 내용이다(같은 배열). 그래서 nuScenes 프레임의
  `frame.detections2D`는 "기본 카메라의 박스"이지 "어느 카메라든"이 아니다. 다른 카메라나 전체에 관한 것은 `lib/cameras`를 쓴다.
- `frameAsCamera(frame, 이름)`은 그 카메라의 사진과 2D 박스를 최상위 필드에 넣은 프레임을 돌려준다. 사진 한 장을
  다루던 코드(`Viewer2D`, 2D 필터, `evaluateFrame`, `buildOverlay`)가 고치지 않고 어느 카메라에서든 동작한다.
- 준비 파일 형식 1.2: 프레임마다 `cameras` 배열이 생겼고 최상위 필드는 그대로다. 1.0 / 1.1 파일은 카메라 하나로 읽는다.
- 사진마다 자기 차 위치(ego pose)를 쓴다. 카메라 6대는 최대 35ms 차이로 찍히고 그 사이 차가 3~17cm 움직인다.
  3D 장면의 기준은 그대로 CAM_FRONT의 차 위치다(3D 박스, 점, 거리가 하나도 바뀌지 않았다).

### `lib/cameras` (순수 함수)
한 카메라로 본 프레임, 박스를 보는 카메라들, 사진 안에 들어온 비율(`visibleFraction`), 잘 보이는 순서
(`camerasByBestView`), 보여줄 카메라 고르기(`pickCamera`: 지금 카메라가 보면 그대로, 아니면 가장 온전히 보이는 쪽),
옆 카메라(`stepCamera`, 끝에서 돈다), 썸네일 순서와 짧은 이름, 미리 받을 사진 순서(`preloadOrder`).

### 지금 보는 카메라 (page의 화면 설정)
`useActiveCamera`가 관리한다. 선택 상태가 아니라 화면 설정이다(규칙 #2). 선택이나 프레임이 바뀌면 자동으로 고르고
(재생 중에도 물체를 따라감), 썸네일 클릭이나 `[` `]`로 직접 고른 것은 그때까지 유지된다. 효과(effect)가 아니라
렌더 중에 정해서, 옛 사진과 "밖에 있음" 안내가 한 프레임 보이는 일이 없다.

### 배치: 썸네일 줄
`WorkspaceShell`의 `cameraStrip` 자리(카메라 칸과 정보 패널 사이). 칸 수는 데이터셋에서 가장 많은 카메라 수로 고정해,
카메라가 적은 프레임에서도 줄의 크기와 아래 패널이 움직이지 않는다. 대가: 정보 패널이 F5 뒤보다 43px 낮다
(1536×700에서 232px). 사진은 뒤에서 미리 받는다(지금은 10개 프레임 전부, 60장이 정확히 60번의 요청).

### 검수
목록에 카메라 이름표("B+"), 근거 줄 "Seen by B · BR", 안내문에 어느 카메라에 있는지, 정렬 "By camera"(잘 보이는 카메라별로
모음)와 "Unsure first"(다시 판정하면 다음 판단 불가 박스로), 단축키 `[` `]`, 연습 모드는 어느 카메라든 기준.
판정으로 선택한 줄이 옮겨질 수 있으므로 목록은 줄의 위치도 보고 스크롤한다. 검수 기록의 키는 그대로다.

### 평가
**사진 한 장이 채점 단위다.** 사진마다 따로 채점해 더하고, 두 카메라에 보이는 물체는 정답 두 개로 센다.
물체 단위 결과("어느 카메라에서든 찾음")는 3D 박스 색과 패널의 한 줄에만 쓴다. 거치대 규칙: 짝 없는 자전거·오토바이
예측의 중심이 거치대 정답 안이면 뺀다(결과가 아니고, 사진에 회색으로 그림). 예측 ID에 카메라가 들어간다.
"돌리지 않은 사진"과 "돌렸는데 아무것도 못 찾은 사진"을 사진 단위로 구분한다. 목록과 사진은 지금 보는 카메라,
3D 색은 물체 단위, 타임라인과 패널의 프레임 줄은 그 프레임의 6장 합계, 썸네일 숫자는 그 사진의 놓친 개수다.

실제 숫자(기본 규칙): 찾음 349, 놓침 182, 헛짚음 107, 채점 제외 180 → Precision 77%, Recall 66%(거치대 규칙을 끄면
헛짚음 121). 앞 카메라만은 그대로 91 / 83 / 13 / 26. 물체 단위로는 418개 중 295개. **장면 하나, 열 순간이다.
모델 성능이 아니라 분석이 동작한다는 시연이다.**
-->

## Scenes, Chunked Loading and Search (F7) — current

F7 (2026-11-27) grows the nuScenes side from ten frames of one scene to all of nuScenes-mini:
**10 scenes, 404 keyframes, 18,538 boxes, 2,424 photos.** Nothing is loaded "all at once" any more,
the scene on screen can be chosen, and frames can be found by condition in a third mode, **Explore**.
Review (F4), evaluation (F5) and the six cameras (F6) keep their structure. COCO is untouched.
Design: `docs/plan-feature/F7_scene_exploration.md`; edge cases: `Edge_F#7.md`. **Where this section
and the F4 / F5 / F6 sections above disagree about how much data there is or how it is loaded, this
section is current** (those describe the ten-frame, single-file state they were written in).

### Files (prepped format 1.3; F10 added four optional fields as 1.4 — see "3D detection results (F10)")

```
public/sample-data/nuscenes/
├── scenes.json                  # the catalog: per scene — name, description, log (the drive it was cut
│                                #   from: name, location, date), frameCount, boxCount, the two file paths
└── scenes/<scene>/
    ├── frames.json              # every frame's boxes + six cameras. NO points: `lidar: {path, pointCount}`
    ├── predictions.json         # predictions@2 for this scene's photos (YOLOv8n, run on the ORIGINAL photos)
    ├── points/<frame>.json      # one frame's LiDAR points + the pose / calibration needed to place them
    ├── cam_<channel>/*.webp     # six photos per frame, reduced to 960×540 (WebP q75)
    └── thumb/<frame>.webp       # front camera, 192×108 — the timeline's hover preview, search result rows
```

3,253 files, 152.49 MB (photos 98.33, points 42.39, boxes 7.45, predictions 3.22, thumbnails 1.09).

- **Pixel coordinates stay those of the original photo (1600×900).** `image.width / height` in
  `frames.json` are the original size; the reduced photo is only what is *displayed* (the SVG overlay
  scales with its viewBox). So projected boxes, predictions and IoU are unchanged by the reduction.
  `image.source` is the original's path in the nuScenes download — used only by
  `predict_nuscenes.py`, never by the app.
- **A points file is self-contained:** `{token, frameEgoPose, lidar: {egoPose, calibratedSensor,
  points}}`. `parseNuScenesPoints(raw, expectedToken)` turns it into `Point3D[]` with the same
  conversion the single file used, and **rejects a file that names another frame** (measured points of
  one moment are never drawn under another moment's boxes — Rule #6, Edge_F#7 Case 3).
- `next.config.js` sends `Cache-Control: public, max-age=86400` for `/sample-data/nuscenes/scenes/*`
  (the files only change when the prep script is re-run).
- Day / night is **not a nuScenes field**: `isNightDescription` reads the scene description
  ("Night, …"). Three scenes are night scenes, and all three were cut from **one drive** (one log).

### Loading (`components/dataset/`, `lib/scenes/`, `lib/data/`)

```
scenes.json ──parseSceneCatalog──▶ SceneCatalog                       (useScenes)
   │
   ├─ the scene on screen FIRST: frames.json + predictions.json in parallel
   │      loadScene → buildFrames('nuscenes') + parsePredictions → LoadedScene {frames, predictions}
   └─ then every other scene, in the background, two at a time (SCENE_LOAD_CONCURRENCY)
          → `library`: what search and the all-scenes evaluation read

frame on screen ──useFramePoints──▶ its points file (+ the next 3 frames'), last 24 kept (BoundedCache)
frame on screen ──usePhotoPreload─▶ the next 3 frames' photos, 3 at a time, last 72 kept
```

- `lib/scenes/load-order.ts` (pure) decides WHICH scenes to request next: the requested scene always,
  regardless of the limit; the rest in catalog order. `lib/scenes/load-scene.ts` fetches one scene
  and never rejects (a failed scene is a state, not an exception). Parsing stays in `lib/nuscenes`
  and `lib/evaluation` (Rule #3); the hooks only hold the results.
- `useScenes(catalogUrl, requested, defaultScene, practice)` returns `{status, error, catalog,
  onScreen, pending, library, retry}`. **`onScreen` is the last scene that finished loading** — while
  another scene is requested, the previous one stays on screen and `pending` names the one on its way
  (or its error). A scene that fails, or has no frames, never replaces the scene on screen.
- `Frame.pointCloud` is `[]` for a 1.3 frame and `Frame.pointCloudSource {url, count}` says where the
  points are. `page.tsx` builds `frame3D` = the frame + the fetched points and gives that to the 3D
  viewer; the tag in the 3D cell says "loading points…" / "points unavailable" otherwise. Points are
  stored by frame id and only returned for the frame on screen, so a late answer for an earlier frame
  cannot be drawn.
- Practice mode builds its set per scene (`loadPracticeScene`, same seeded errors as F4).
- React development mode runs effects twice; each file is still requested once (a per-catalog
  "requested" set; results are accepted only while their catalog is current).

### Changing the scene

`requestedScene` is page state (not the store — it is not selection and not a filter). The scene
picker (`components/scenes/ScenePicker`, in the timeline's leading slot) shows the scene, ‹ › and a
list with day / night, drive, frames, boxes and one number per scene (review progress, or recall in
evaluate mode). Scenes cut from one drive carry a "1 drive · N scenes" badge.

When the new scene is ready: selection is cleared, playback stops, the frame index goes to 0 (or to
the frame a search result asked for), filters and mode are kept. **The 3D canvas is not re-created.**
`Viewer3D` takes `framingKey` (the scene name); when it changes, `CameraPlacement` (inside the
canvas, `useThree`) moves the existing camera to the new scene's framing. A class that is switched on
in the filter but absent from the new scene keeps its chip, so the filter can still be undone.

### Timeline: the scrubber

`Timeline` has two variants. COCO keeps `thumbnails` (ten pictures). nuScenes uses `scrubber`: one
cell per frame with a bar, so 41 frames fit the row without scrolling (cells 30 / 28 / 24 / 18 px at
1536 / 1440 / 1280 / 1024 px). `lib/ui/timeline-bars.ts` (pure) computes each cell: bar height from
the box count, tone from the mode (`boxes` · review progress `good` · evaluation `alert` · search
`match` · `muted` for frames that do not match), and the tick labels. The thumbnail appears on hover
(`position: fixed`, the panel clips). Below 1024 px the cells stack under the controls.

### Explore mode and search (`lib/search/`, `components/explore/`)

`WorkMode = 'explore' | 'review' | 'evaluate'`. Explore answers "where in the data is …?".

- **A condition measures one number on a frame and compares it with a minimum** — and the same
  function names the boxes that were counted. So the number in the result list, the number in the
  panel and the coloured boxes in 3D cannot disagree.

  | `kind` | Counts | Example chip |
  |---|---|---|
  | `objects {class, within, min}` | 3D boxes of a class within a distance of the car (same distance as the filter, inclusive) | `person within 20 m ≥ 5` |
  | `no-lidar {min}` | boxes with 0 LiDAR points | `no-LiDAR boxes ≥ 10` |
  | `model {what, min}` | evaluation results of the frame's six photos: `missed`, `false-alarm`, or `unlabelled` (a false alarm with no label nearby) | `model missed ≥ 15` |
  | `time {night}` | the scene's day / night | `night scene` |

- Conditions are AND-ed. `searchScenes(scenes, conditions, evaluations)` walks the scenes already in
  memory with these functions — no precomputed index (measured: 105 ms from click to paint for a
  label condition, 198 ms the first time a model condition scores all ten scenes).
- **Model conditions use fixed rules** (`DEFAULT_EVALUATION_RULES`: score ≥ 0.25, IoU ≥ 0.3), not the
  evaluate mode's slider — a search result must not change because a slider elsewhere moved.
- **(2026-11-30) In value order the list is MOMENTS, not hits** — `foldMoments` (`lib/search/moments`)
  folds a hit within 4 frames of a better hit of the same scene into that hit's row; J / K then walk
  the rows (`stepMoment`). See "The short panel, the car's marker, moments" below.
- A hit is `{scene, frameId, frameIndex, values}`. `sortHits` orders by scene or by value; `stepHit`
  is what J / K walk — across scenes (opening a hit in another scene requests that scene and lands on
  the frame once it is ready). `SEARCH_PRESETS` are five ready-made condition sets.
- On screen: `ExploreBar` (chips, "+ condition", presets, "N of 404 frames match", Reset) in the
  filter slot; `ExploreResults` (rows with thumbnail and value) in the list slot; `SearchPanel` (this
  frame's value per condition, matches per scene) in the details slot. In 3D the boxes a condition
  counts keep their class colour and the rest are dimmed. With a model condition the photo draws only
  the results that condition counts, and each camera thumbnail carries its count.
- Search state (`conditions`, `hitOrder`) is page state. **`selectedObjectId` is untouched by Explore
  (Rule #2)**; the search highlight is a separate, derived colour map.
- Locked by tests on the shipped data: "person within 20 m ≥ 5" → 177 of 404 frames in 7 scenes;
  "model missed ≥ 15" → 135.

### Evaluation over all scenes (`lib/evaluation/scenes.ts`)

`evaluateScenes(scenes, rules)` → `{scenes: SceneScore[], notEvaluated, total, day, night}`; the day
and night groups carry `scenes` and `drives` (how many logs). The evaluation panel shows the scene on
screen as before, plus an "All scenes" block: the total, recall per scene (a row opens the scene),
day vs night **with the number of drives**, and the limits in words.

- The scene on screen is scored at once on every slider step. All scenes are re-scored only when the
  rules have rested for 250 ms (`useSettledValue`); meanwhile the block is dimmed (`aria-busy`).
  `useDeferredValue` was tried and measured: the deferred pass still ran after every step and blocked
  the next paint (Edge_F#7 Case 8).
- At the default rules, all 404 frames (2,424 photos): **6,726 found / 5,292 missed / 3,514 false
  alarms / 5,278 not scored → Precision 65.7%, Recall 56.0%.** Day 5,711 of 8,916 labels (64%), night
  1,015 of 3,102 (33%). The first ten frames of scene-0916 still give 349 / 182 / 107 / 180 and, front
  camera only, 91 / 83 / 13 / 26 (tests on the shipped files).
- **How these may be worded** (design doc §9): the day / night difference was *observed*; the night
  scenes are one drive, so it is not "the model is worse at night"; the total is not "the model's
  performance" (ten scenes, one small general-purpose model, labels projected from 3D boxes); no cause
  is claimed. The panel says the same.

### Review across scenes

Records are still keyed by frame id + object id in `review-store` (`reviewKey`, unchanged; a nuScenes
frame id is unique across scenes), so they survive scene changes. The top-bar progress is per scene. The export covers every scene:
`buildSceneReviewExport` writes format **`ai-detection-viewer/review@2`** — each row names its scene,
`frameIndex` counts within the scene, the file lists the scenes it covers; the CSV gains a leading
`scene` column. The export / reset menu counts the records of all scenes and says "in all scenes"
(Edge_F#7 Case 2); while some scenes are still loading it says the file cannot cover them yet.

### Measured (production build, 2026-11-27, headless Chromium; medians of three)

| | 20 Mbps | 9 Mbps |
|---|---|---|
| First screen (boxes, photo) | 0.97 s | 1.62 s |
| Points drawn | 1.34 s | 2.01 s |
| All ten scenes' boxes in memory | 2.6 s | 5.3 s |
| Photos late during playback (24 frames) | 0 | 11 (≤ 0.32 s) |

First screen needs 210 KB of data (compressed). JS heap after visiting all ten scenes: 53.8 MB.
3D idle cost on the 40-box frame equals the pre-F7 build when the two are measured alternately in
one session (integrated GPU: 57 vs 64 ms/s of JS, 42 draw calls, 60 fps both). On the largest frame
(156 boxes): integrated GPU 60 fps / 159 ms/s, software GL 53 fps / 583 ms/s — the box lines were
NOT merged (user decision; follow-up in HANDOFF §4, Edge_F#7 "Measured and NOT changed").
Not verified: a Vercel deployment with these 152 MB.

<!-- KO (move to a localized file)
## 장면, 나눠 받기, 검색 (F7) — 현재

F7(2026-11-27)부터 nuScenes 쪽은 장면 하나의 프레임 10개가 아니라 nuScenes-mini 전체를 쓴다:
**장면 10개, 프레임 404개, 박스 18,538개, 사진 2,424장.** 한꺼번에 받지 않고, 보는 장면을 고를 수 있고,
세 번째 모드 **Explore**에서 조건으로 프레임을 찾는다. 검수(F4), 평가(F5), 카메라 6대(F6)의 구조는 그대로다.
COCO는 그대로다. **이 절과 위의 F4·F5·F6 절이 데이터 양이나 받는 방법을 다르게 말하면 이 절이 현재 상태다.**

### 파일 (형식 1.3)

- `scenes.json`: 장면 목록(이름, 설명, 주행 기록(log), 프레임 수, 박스 수, 파일 경로).
- `scenes/<장면>/frames.json`: 프레임마다 박스와 카메라 6대. 점은 없고 "점 파일이 어디 있는지"만 있다.
- `scenes/<장면>/predictions.json`: 그 장면 사진의 예측(YOLOv8n, **원본 사진**으로 돌림).
- `scenes/<장면>/points/<프레임>.json`: 프레임 하나의 LiDAR 점 + 그 점을 제자리에 놓는 데 필요한 값.
- `cam_<채널>/*.webp`: 960×540으로 줄인 사진. `thumb/*.webp`: 앞 카메라 192×108.
- 파일 3,253개, 152.49 MB.
- **픽셀 좌표는 원본 사진(1600×900) 기준 그대로다.** 줄인 사진은 화면에 보이는 그림일 뿐이라, 투영한 박스·예측·IoU는
  바뀌지 않는다.
- **점 파일은 혼자서 완결된다.** `parseNuScenesPoints(raw, expectedToken)`은 다른 프레임의 파일이면 거절한다
  (한 순간의 측정 점을 다른 순간의 박스 밑에 그리지 않는다 — 규칙 6).
- 낮/밤은 nuScenes에 있는 값이 아니다. 장면 설명("Night, …")에서 읽는다. 밤 장면 3개는 모두 **주행 한 번**에서 잘라낸 것이다.

### 받기

- 목록 → **화면에 띄울 장면 먼저** → 나머지 장면은 뒤에서 두 개씩. 뒤에서 받은 장면들이 검색과 전체 장면 평가의 재료다.
- 점은 지금 프레임과 다음 3개만 받고 최근 24개를 기억한다. 사진은 다음 3프레임 것을 3장씩 받고 최근 72장을 기억한다.
- `useScenes`의 `onScreen`은 **마지막으로 다 받은 장면**이다. 다른 장면을 받는 동안 이전 장면이 화면에 남는다.
  실패하거나 프레임이 없는 장면은 화면의 장면을 밀어내지 않는다.
- 어느 장면을 먼저 받을지는 순수 함수(`lib/scenes/load-order.ts`)가 정한다. 변환은 `lib/nuscenes`, `lib/evaluation`에
  그대로 있다(규칙 3). 훅은 결과만 들고 있다.

### 장면 바꾸기

- `requestedScene`은 page의 상태다(선택도 필터도 아니므로 store에 넣지 않는다).
- 새 장면이 준비되면: 선택 해제, 재생 멈춤, 첫 프레임(또는 검색 결과가 가리킨 프레임)으로. 필터와 모드는 유지.
- **3D 캔버스를 다시 만들지 않는다.** `framingKey`가 바뀌면 캔버스 안의 `CameraPlacement`가 기존 카메라를 옮긴다.

### 타임라인: 눈금 막대

- COCO는 썸네일 10장 그대로. nuScenes는 프레임마다 막대가 있는 칸 하나(`scrubber`) — 41개가 스크롤 없이 들어간다.
- 칸의 높이·색은 순수 함수 `lib/ui/timeline-bars.ts`가 계산한다. 썸네일은 마우스를 올리면 나온다.

### Explore 모드와 검색

- **조건 하나는 프레임에서 숫자 하나를 재고 최솟값과 비교한다.** 같은 함수가 "센 박스"도 알려 준다. 그래서 목록의 숫자,
  패널의 숫자, 3D에서 색이 남은 박스가 어긋날 수 없다.
- 조건 종류: 물체(클래스·거리·최소 개수), LiDAR 점 0개 박스, 모델(놓침 / 헛짚음 / 근처에 정답 없는 헛짚음), 밤 장면.
  여러 조건은 "모두 만족"이다.
- 미리 만든 색인 없이, 메모리에 있는 장면을 화면이 쓰는 함수로 그대로 훑는다(측정: 105 ms, 모델 조건 첫 번째 198 ms).
- **모델 조건은 고정 규칙(점수 0.25, IoU 0.3)으로 계산한다.** 평가 모드의 슬라이더를 움직였다고 검색 결과가 바뀌면 안 된다.
- J / K는 결과를 장면을 넘나들며 이동한다.
- **Explore는 `selectedObjectId`를 건드리지 않는다(규칙 2).** 검색 강조는 따로 계산한 색 지도다.
- 실제 데이터로 잠근 값: "20 m 안 보행자 5명 이상" → 404개 중 177개(장면 7개), "모델이 15개 이상 놓침" → 135개.

### 전체 장면 평가

- `evaluateScenes`가 장면별·전체·낮/밤을 계산한다. 낮/밤에는 **주행이 몇 번인지**를 함께 낸다.
- 화면의 장면은 슬라이더를 움직일 때마다 바로 채점하고, 전체 장면은 슬라이더가 250 ms 멈춘 뒤에 한 번 채점한다
  (`useSettledValue`). `useDeferredValue`는 재 보니 매 단계마다 돌아서 화면을 막았다(Edge_F#7 Case 8).
- 기본 규칙, 404프레임(사진 2,424장): 찾음 6,726 / 놓침 5,292 / 헛짚음 3,514 / 채점 제외 5,278 → Precision 65.7%,
  Recall 56.0%. 낮 64%, 밤 33%. scene-0916의 첫 10프레임은 여전히 349 / 182 / 107 / 180, 앞 카메라 91 / 83 / 13 / 26.
- **표현 방침:** 낮/밤 차이는 "관찰됐다"고 쓴다. 밤 장면은 주행 1회라는 단서를 붙인다. 전체 숫자를 "모델 성능"이라
  부르지 않는다. 원인을 주장하지 않는다. 화면에도 같은 말이 있다.

### 장면을 넘는 검수

- 기록은 그대로 "프레임 ID + 물체 ID"로 저장한다(nuScenes의 프레임 ID는 장면이 달라도 겹치지 않는다). 그래서 장면을 바꿔도 남는다. 위쪽 진행률은 장면별이다.
- 내보내기는 전체 장면을 담는다(`review@2`: 줄마다 장면 이름, CSV 맨 앞에 `scene` 열). 메뉴의 개수도 전체 장면 기준이다.

### 측정 (배포용 빌드, 2026-11-27)

- 첫 화면 0.97초(20 Mbps) / 1.62초(9 Mbps). 점 1.34 / 2.01초. 장면 10개 전부 2.6 / 5.3초. 첫 화면 데이터 210 KB.
- 재생 중 늦은 사진: 20 Mbps 0프레임, 9 Mbps 11프레임(0.32초 이하).
- 박스 40개 프레임의 3D 비용은 F7 이전 빌드와 같다(같은 자리에서 번갈아 잼). 박스 156개 프레임: 내장 GPU 60 fps,
  소프트웨어 렌더링 53 fps. 박스 선을 합치지 않았다(사용자 결정, 후속 작업으로 기록).
- 확인하지 못한 것: 152 MB를 실은 Vercel 배포.
-->

## Trustworthy Evaluation (F7.5) — current

F7.5 (2026-11-27) adds nothing to WHAT is evaluated. It makes what evaluate mode already shows
checkable: a sample check of the false alarms that have no label nearby, a choice of the IoU
threshold, a report with the per-drive table and the day / night comparison at equal distance, and
the conditions next to every number. **No scoring rule changed** — every number locked before F7.5
is unchanged. Design: `docs/plan-feature/F7.5_trustworthy_evaluation.md`; edge cases: `Edge_F#7.5.md`.

### What is fixed and what follows the controls

| | Rules |
|---|---|
| Evaluate mode (scene on screen, "All scenes", the report's totals and tables) | `{ minScore: slider, iouThreshold: IoU choice }` |
| Explore's model conditions (F7) | `DEFAULT_EVALUATION_RULES` (0.25 / 0.3) — unchanged |
| The sample check: its population, AND everything on screen while it is open | `DEFAULT_EVALUATION_RULES` |
| The report's "1,452 of 3,514" block | `DEFAULT_EVALUATION_RULES` (it says so) |

`page.tsx`: `evaluationRules = sampleCheckOn ? DEFAULT_EVALUATION_RULES : { minScore, iouThreshold }`.
`iouThreshold` is page state (a view setting; `IOU_THRESHOLD` by default, reset by Reset and by a
dataset switch, kept across mode switches). The store is untouched. The slider's value is never
written by the sample check, so it is where it was on leaving.

### The sample check

```
all scenes in memory (useScenes.library) ── sampleAvailability ──▶ ready | loading n/N | unavailable(reason)
        │ ready
        ▼
evaluateFrames(scene, DEFAULT rules) per scene ─▶ listUnlabelledFalseAlarms   (POPULATION, fixed order: 1,452)
        ▼ drawOrder(population, SAMPLE_SEED)                                   (one seeded shuffle)
        ▼ sampleOf(order, size)                                               (SAMPLE = the first 100 / 200 / 300)
review-store.reviews['nuscenes-false-alarms']["frameId/predictionId"] = ReviewRecord
        ├─ summarizeSample ─▶ counts + estimateShare per verdict (Wilson 95 %, finite population)
        ├─ nextUnjudged ────▶ auto-advance after a verdict (across scenes)
        └─ buildSampleExport ─▶ false-alarm-sample@1 (JSON)
```

- **Population** = false alarms with `nearest === null` (IoU < `NEAREST_MIN_IOU` 0.1 with every label
  of the photo) at the default rules. It is the same set at IoU 0.3 and 0.5 (a box that overlaps
  nothing cannot be matched or absorbed at either), so the IoU choice cannot move the sample. Locked
  by tests: 1,452 boxes, equal to Explore's "unlabelled" count.
- **The sample exists only when every scene of the catalog is loaded with predictions.** Drawn from a
  part of the population it would be another list, and stored verdicts would silently stop matching.
  Until then: "n of N are loaded…"; a failed scene or a scene without predictions → no sample, with
  the reason (never "the other nine").
- **Order, not a subset.** The population is shuffled once; the sample of size N is its first N. So
  200 starts with the 100 already judged. The size is page-hook state; before the user picks one it
  is `sampleSizeForRecords` — the smallest offered size that contains every stored verdict.
- **Selection (Rule #2).** A sampled box is selected like any false alarm: `selectedObjectId` =
  its prediction id. There is no "box being judged" state — `current` is the sampled item whose id is
  selected. `useActiveCamera(frame, selectedId, enabled, preferred)` got `preferred =
  cameraOfPredictionId(selectedId)`: a model box belongs to exactly one photo and its id names it, so
  selecting it from anywhere shows that photo.
- **Opening a box** in another scene uses the same path as a search hit: `handleOpenHit({scene,
  frameId, objectId})` → request the scene, remember `pendingFrame`, and once that scene is on screen
  select the frame AND the object. The pending effect is declared after the scene-change effect that
  clears the selection (effects run in declaration order).
- **Verdicts** are ordinary review records in a third scope. `approved` / `rejected` / `unsure` read
  as a review of the model's box: real object with no label / model wrong / unclear
  (`toSampleVerdict`, spelled out in words in the export). Nothing that reads the two label scopes
  reads this one; the `storage` sync and `sanitizeReviews` cover it unchanged. A record whose box is
  not in the current sample is ignored.
- **Looking around.** While the check is on, the sampled box stays selected when another camera OF ITS
  FRAME is shown (`frameOfPredictionId(selectedId) === currentFrameId`) — the F6 rule that drops a
  prediction id not in the photo on screen has this one exception (Edge_F#7.5 Case 5). The panel then
  says where the box is and offers "Show the box"; the box's thumbnail carries the marker; opening a
  sampled box sets its camera explicitly (`handleOpenSampleBox`). Another frame still deselects.
- **Keys:** `resolveShortcut` unchanged; while the check is on, the page routes `verdict` / `clear` /
  `step` to the controller and ignores reasons and next-frame.
- **`MIN_LOOK_MS` = 400:** a verdict is accepted only after its box has been current for that long
  (Edge_F#7.5 Case 1). Blocked entirely while the sequence plays.
- **Wording (Rule #6):** `lib/sampling/describe.ts` builds every sentence — always "N of M" and, for
  the population, "about X–Y %". Never a count of the whole set, never "≈ N boxes".
- **What is NOT done with the verdicts:** nothing is re-scored. Precision still counts all 1,452 as
  false alarms; the panel and the report say so.

### IoU choice and the conditions line

- `IouChoice` sits in `Filters`' new `afterMetric` slot (`afterMetricIsDefault` keeps Reset honest).
  `Filters` also has an `extra` slot on the right (the "Sample check" entry). The bar still knows
  nothing about evaluation.
- `EvaluationPanel` renders `ConditionsLine` between the pinned result and the scrolling area:
  `describeModelConditions(model)` + score (the file minimum when the slider is below it) + IoU. "no
  fine-tuning" appears only when `describeWeights(model.weights)` recognises an Ultralytics release
  file name; any other name is shown as `weights <name>` with no claim. The panel header now states
  what was scored ("6 cameras · 246 photos").
- At IoU 0.5 the notes add why the benchmark value is strict for projected labels.

### The report

`WorkspaceShell` has an `overlay` slot: a grid item in the same cells as the list and the 3D view
(columns 1–2, row 1; `order-first` when stacked), above them (`z-20`). The zones underneath stay
mounted — the canvas is not re-created — and the review shortcuts are off while it is open.
`EvaluationReport` (role `dialog`, Esc closes, opened from the top bar's "Report" or the link under
"All scenes"):

| Block | From |
|---|---|
| "Measured with" chips | `describeModelConditions` + the rules in effect |
| Total (one decimal), "N labels are M distinct objects … in D drives" | `evaluateScenes(...).total` (`scoredObjects`, `drives`) |
| False alarms: "1,452 of 3,514 (41%)" + "Not checked yet" / the sample's progress and estimate | `useSampleCheck` (fixed rules) |
| Recall by drive | `summarizeDrives(scenes)` |
| Day vs night at the same distance | `compareByDistance(day.byDistance, night.byDistance)`, `distanceGap` |

- `evaluateScenes` now also returns, per scene and per group, `byDistance` (the 10 m recall bands) and
  `scoredObjects` (distinct object ids with a scored label; scenes also carry the id set so a group
  counts the union). `SceneInput` takes `driveDate` / `driveLocation` for the drive rows.
- Bands are listed up to the last one with ≥ 50 labels in BOTH groups; everything beyond is one
  open-ended row. The sentence under the table subtracts the percentages AS PRINTED.
- Columns: three from 1536 px, two from 1280 px, one below; the tables keep a minimum width and
  scroll sideways inside their block on a phone.
- **(2026-11-30) The report has no control for its two thresholds — the filter bar above it has.**
  The bar is outside the overlay and stays live while the report is open; the report follows it
  (`stale` dims it while it catches up). The title row says so: "↑ score and IoU: set in the bar
  above" (`REPORT_RULES_HINT`; "↑ set above" below 1280 px, not shown below 640 px).

### Numbers (shipped data, default rules unless said; locked by tests)

- Population 1,452 of 3,514 false alarms (41 %). By scene 0103: 445, 0655: 260, 0757: 154, 0553: 140,
  0061: 122, 0916: 94, 1094: 94, 1100: 62, 0796: 53, 1077: 28. By class car 1,129, person 238, bus 34,
  truck 30, bicycle 21.
- IoU 0.5: 5,462 / 6,556 / 5,231 / 5,278 → P 51.1 %, R 45.4 %; day 52.3 %, night 25.9 %.
- 12,018 scored labels = 654 distinct objects (483 day, 171 night) in 8 drives.
- Day vs night recall per band (found/labels): 0–10 m 838/1108 vs 154/280 … 80–90 m 42/115 vs 1/56,
  90 m+ 15/80 vs 3/77. Night recall re-weighted to the day distance mix: 33.9 % (plain 32.7 %; day
  64.1 %) — the distance mix accounts for 1.2 of the 31.4 points.
- `estimateShare(41, 100, 1452)` → 32.2–50.5 %.

<!-- KO (move to a localized file)
## 믿을 수 있는 평가 (F7.5) — 현재

F7.5(2026-11-27)는 무엇을 평가하는지에는 아무것도 더하지 않는다. 평가 모드가 이미 보여 주는 것을 확인할 수 있게 한다:
근처에 정답이 없는 헛짚음의 표본 검수, IoU 기준 고르기, 주행 단위 표와 같은 거리끼리의 낮/밤 비교가 든 보고서,
모든 숫자 옆의 조건. **채점 규칙은 바뀌지 않았다.** F7.5 전에 잠긴 숫자는 모두 그대로다.

### 고정된 것과 조작을 따르는 것
- 평가 모드(화면의 장면, "All scenes", 보고서의 전체 숫자와 표): 슬라이더의 점수 + 고른 IoU.
- Explore의 모델 조건(F7): 기본 규칙(0.25 / 0.3) 그대로.
- 표본 검수의 모집단, 그리고 표본 검수가 열려 있는 동안 화면의 모든 것: 기본 규칙.
- 보고서의 "1,452 of 3,514" 블록: 기본 규칙(그렇게 적혀 있다).
- `iouThreshold`는 page의 화면 설정이다(기본 0.3, Reset과 데이터셋 전환으로 되돌아가고 모드 전환에는 유지). store는
  바뀌지 않았다. 표본 검수는 슬라이더 값을 쓰지 않으므로 나올 때 그대로다.

### 표본 검수
- 흐름: 모든 장면이 메모리에 있는가(`sampleAvailability`) → 장면별 기본 규칙 채점 → `listUnlabelledFalseAlarms`
  (모집단, 고정된 순서, 1,452개) → `drawOrder`(고정 시드로 한 번 섞음) → `sampleOf`(앞의 100 / 200 / 300개).
  판정은 `review-store`의 `nuscenes-false-alarms` 구역에 (프레임 ID, 예측 ID)로 저장된다. `summarizeSample`이 개수와
  추정(Wilson 95%, 유한 모집단 보정)을, `nextUnjudged`가 판정 뒤의 다음 박스를, `buildSampleExport`가 내보내기를 만든다.
- 모집단은 기본 규칙에서 `nearest === null`인 헛짚음이다. IoU 0.3과 0.5에서 같은 집합이라 IoU 고르기가 표본을 바꿀 수 없다.
- 표본은 목차의 모든 장면이 예측과 함께 올라왔을 때만 있다. 일부만으로 뽑으면 다른 목록이 되고 저장된 판정이 조용히
  어긋난다. 그 전에는 "n of N are loaded…", 장면이 실패했거나 예측이 없으면 이유와 함께 표본 없음.
- 부분집합이 아니라 순서다: 한 번 섞은 순서의 앞 N개가 표본이라, 200개는 이미 판정한 100개로 시작한다. 크기를 고르기
  전에는 저장된 판정을 모두 담는 가장 작은 크기로 연다(`sampleSizeForRecords`).
- 선택(불변 규칙 #2): 표본의 박스도 `selectedObjectId`에 예측 ID를 넣어 고른다. "판정 중인 박스"라는 상태는 없다.
  `useActiveCamera`가 `preferred = cameraOfPredictionId(selectedId)`를 받는다(모델 박스는 한 사진에만 있고 ID에 카메라가
  들어 있다).
- 다른 장면의 박스 열기는 검색 결과를 여는 길과 같다(`handleOpenHit({scene, frameId, objectId})`). 장면이 올라온 뒤
  프레임과 물체를 함께 선택한다. 선택을 지우는 장면 전환 효과보다 뒤에 선언돼 있다(효과는 선언 순서로 실행된다).
- 판정은 세 번째 구역의 보통 검수 기록이다. `approved` / `rejected` / `unsure`를 모델 박스에 대한 판정으로 읽는다
  (진짜 물체인데 정답 없음 / 모델이 틀림 / 애매함). 정답 박스 구역을 읽는 코드는 이 구역을 읽지 않는다.
- 주변 보기: 표본 검수 중에는 **그 박스의 프레임을 다른 카메라로 보는 동안** 선택이 유지된다(사진에 없는 예측 ID를 버리는
  F6 규칙의 예외 하나, Edge_F#7.5 Case 5). 패널이 박스가 어느 사진에 있는지와 "Show the box"를 보이고, 그 박스의 썸네일에
  표시가 붙는다. 다른 프레임으로 가면 여전히 풀린다.
- 키: `resolveShortcut`은 그대로다. 표본 검수 중에는 page가 판정 / 지우기 / 이동을 컨트롤러로 보내고 사유와 다음
  프레임 키는 무시한다.
- `MIN_LOOK_MS` = 400: 박스가 화면에 그만큼 있은 뒤에만 판정을 받는다(Edge_F#7.5 Case 1). 재생 중에는 막는다.
- 문구(불변 규칙 #6): 모든 문장을 `lib/sampling/describe.ts`가 만든다. 항상 "N of M", 모집단에 대해서는 "about X–Y %".
- 판정으로 하지 않는 것: 다시 채점하지 않는다. Precision은 여전히 1,452개를 모두 헛짚음으로 센다(그렇게 적혀 있다).

### IoU 고르기와 조건 한 줄
- `IouChoice`는 `Filters`의 새 자리 `afterMetric`에 들어간다(`afterMetricIsDefault`로 Reset이 켜지고 꺼진다).
  오른쪽의 `extra` 자리에는 "Sample check" 버튼이 있다. `Filters`는 여전히 평가를 모른다.
- `EvaluationPanel`의 `ConditionsLine`: 모델, 학습, 입력 크기, 점수(슬라이더가 파일의 최솟값 아래면 그 최솟값), IoU.
  "no fine-tuning"은 가중치 파일 이름이 알려진 배포 파일일 때만 나온다. 패널 제목 옆은 무엇을 채점했는지를 말한다.

### 보고서
- `WorkspaceShell`의 `overlay` 자리: 목록과 3D 화면과 같은 칸에 놓이고 그 위에 그려진다. 밑의 칸은 그대로 있어 캔버스가
  다시 만들어지지 않고, 열려 있는 동안 검수 단축키는 꺼진다.
- `EvaluationReport`: 조건 칩, 전체(소수 한 자리)와 "정답 N개는 서로 다른 물체 M개, 주행 D번", 헛짚음("1,452 of 3,514"와
  "Not checked yet" 또는 표본의 진행과 추정), 주행 표(`summarizeDrives`), 같은 거리끼리의 낮/밤(`compareByDistance`,
  `distanceGap`).
- `evaluateScenes`가 장면과 무리마다 `byDistance`와 `scoredObjects`도 준다. 구간은 두 무리 모두 정답 50개 이상인 마지막
  구간까지 따로, 그 밖은 한 줄로 합친다. 표 아래 문장은 화면에 찍힌 퍼센트끼리 뺀다.
- 칸: 1536px부터 세 칸, 1280px부터 두 칸, 그 아래 한 칸. 휴대폰에서는 표가 그 칸 안에서 옆으로 스크롤된다.

### 숫자 (실린 데이터, 테스트가 잠금)
- 모집단 1,452 / 헛짚음 3,514(41%). IoU 0.5: 5,462 / 6,556 / 5,231 / 5,278 → Precision 51.1%, Recall 45.4%, 낮 52.3%,
  밤 25.9%. 채점된 정답 12,018개 = 서로 다른 물체 654개(낮 483, 밤 171), 주행 8번. 거리 분포를 낮에 맞춘 밤 Recall
  33.9%(그대로는 32.7%, 낮 64.1%). `estimateShare(41, 100, 1452)` → 32.2~50.5%.
-->

### Layout (after Step 9.5) — superseded by F3

Kept as history. Proposal B was the adopted layout from Phase 3 until F3. `page.tsx`
switched from the Step 6 three-column grid to a 12-column grid with two
content rows:

```
[ Header (col-span-12) ]
[ Filters (col-span-12) ]
[ Viewer2D (md:col-span-5) | Viewer3D (md:col-span-7) ]
[ Timeline (md:col-span-12) ]
[ ObjectList (md:col-span-5) | AnalyticsPanel (md:col-span-7) ]
```

The 5/7 split intentionally promotes `Viewer3D` as the main view
(Immutable Rule #5). Timeline sits directly under the viewers, not at the
page bottom, so frame-switch controls stay within reach of the viewers
they drive — the downstream `ObjectList` / `AnalyticsPanel` follow below.
On mobile (`< md`) all cells stack to full width. Both viewers share
`aspect-[4/3]`, which is what stabilizes the Timeline position across
frames — see "2D Viewer SVG Contract" below.

## Box Editing (F8) — current

F8 (2026-11-27 … 28) lets a reviewer change a measured 3D box. **The data is never changed**: an edit
is a record of its own, laid over the frames in review mode only. Design:
`docs/plan-feature/F8_bev_box_edit.md`; edge cases: `Edge_F#8.md`.

### The model

- **A box is seven numbers** in the dataset's own terms (`lib/editing/box.ts`, `BoxValues`): centre
  in the GLOBAL frame `[x, y, z]`, size `[width, length, height]`, and `yaw` (rotation about the
  global vertical axis). Every shipped box is a pure yaw, so nothing is lost. `boxValuesOf(bbox3D,
  egoPose)` takes a rendered box back to these numbers; `lib/nuscenes/box-views.ts`
  (`boxInFrame`, `boxInCamera`) builds the rendered box and its rectangle in a photo from them.
  **The parser and the editor call the same two functions** — an edited box is drawn exactly as a
  parsed one would be. `Frame.egoPose` and `CameraView.calibration` carry what that needs.
- **An edit record** (`lib/editing/records.ts`, `BoxEdit`): `{frameId, objectId, translation, size,
  yaw, editedAt}`, keyed `frameId/objectId` like a review. The dataset's values are NOT stored in
  it; they are read from the data when needed. A box equal to its label has no record.
- **Store:** `store/edit-store.ts` — `useEditStore`, persisted under
  `ai-detection-viewer.box-edits`, scopes `nuscenes` and `nuscenes-practice` (practice edits are
  never laid over the real boxes). Separate from the review store: neither touches the other's value.
  Stored data is validated like a parsed file (`sanitizeEdits`).

### Where edits are laid over the data

```
sceneFrames (data)
  └─ useEditedFrames(sceneFrames, edits, on = nuScenes && review mode)  → frames
       └─ storedFrame → useDraftFrame(storedFrame, draft)               → currentFrame (what is drawn)
```

- `frames` is what review mode draws. **Evaluate, Explore and the sample check never see an edit**:
  `on` is false there, and they also read `sceneLibrary`, which is never overlaid. Every locked
  number is therefore independent of edits.
- **A drag is a draft** (`useBoxDraft`): not stored, applied to the current frame only, so the 3D
  view and the six photos follow a pointer without a store write per move. On release the store is
  written once and the draft ends in the same update.
- Anything that must describe the DATA uses the un-overlaid frames: the export (`original`), the
  practice comparison, `labelFrame` in the editor.

### The editor

- **A state of Review, not a mode.** The box being edited is `(current frame, selectedObjectId)`
  (Rule #2) — `useBoxEditor` holds no id. `E` / "Edit box" enters, `Esc` / Done leaves; another
  mode or dataset closes it.
- **Layout:** `WorkspaceShell`'s overlay. Focus view = over the list and the 3D view (`overlaySpan
  'list+main'`; the covered 3D cell is not painted but its canvas stays mounted); split view (`V`) =
  over the list cell only, with the list and 3D columns equally wide (`evenColumns`). The list is
  not drawn while editing (`listEmpty`: its cell is left out on the stacked layout).
- **Top view (`BevEditor`):** the render frame's X / Z plane, the front of the car up. SVG for the
  boxes and the ten handles (`data-handle`), one Canvas 2D for the LiDAR points (`BevPoints`); the
  points inside the box are yellow and counted. Wheel = zoom, dragging the background = pan.
- **What a gesture does is `lib/editing/gestures.ts`** (pure): `dragBox(start, handle, from, to)` —
  always from the box as it was when the drag began; the opposite side / corner stays; sizes are
  clamped to 0.1–50 m. The top view changes x, y, width, length and yaw only. `setBoxField` for the
  five numbers (height keeps the bottom; "up / down" is the bottom against the label's bottom).
  `nudgeBox` for the arrow keys.
- **Undo** is a pure `History<T>` (`history.ts`, limit 100) per visit of a box: one drag, one
  number, one run of arrow presses (`amendHistory`) = one step. It restarts when the stored box
  changes from outside (another tab).
- **A number is shown before it is stored** (2026-11-29): `EditPanel`'s field calls
  `previewField(field, value)` 0.2 s after the last key (`PREVIEW_DELAY_MS`) and at once for ↑ / ↓
  (`stepFieldValue`: 1 cm / 10 cm, 0.5° / 5°). The preview is the same draft a drag uses — nothing
  is stored, no undo step. Enter / leaving the field → `setField` (store + one step, the draft ends
  in the same update); Escape or a text that is not a number → the draft goes away. Reading,
  writing and stepping a field's text is `lib/editing/fields.ts` (pure). A press on the top view
  first takes a number that is still being typed, and `beginDrag` reads the box from the store, so a
  drag never starts from a box without that number.
- **The 3D view looks at the box being edited** (2026-11-29): the page passes `cameraMode =
  'follow'` and `aimFrame = storedFrame` to `Viewer3D` while the editor is open. The aim is read
  from the stored box, not the dragged one, so the view holds still during a drag and re-aims when
  the change is stored. The Follow button keeps the user's setting.
- **Keys** are data: `resolveEditKey` (`keys.ts`) → `useEditShortcuts`. While the editor is open the
  review keys that write are off. Keyboard changes are accepted only after the box has been the
  target for `MIN_LOOK_MS` = 400 ms.
- **Blocked** by the same conditions as a verdict (playing, nothing selected, not in the frame,
  hidden by the filters) and while the points are still loading.

### What shows an edit

| Where | What |
|---|---|
| list row | a pencil mark (`ObjectList` `editedIds`) |
| 3D name tag | `· N edited` (boxes of the frame) |
| top bar | `N edited` (boxes of the scene; from 1440 px, 1536 px on the practice set; always in the tooltip) |
| Selected | an "Edited" row with the change in words |
| evidence strip | "in label" next to the LiDAR count (nuScenes counted ITS box) |
| editor | the label as a dashed outline; "Changed from the label: …" |

Wording: an edited box is "edited", the box it started from "the nuScenes label" ("practice label"
on the practice set). Nothing calls an edit correct.

### Export `review@3`

`buildSceneReviewExport(scenes, reviews, {scope, exportedAt, edits})`. A row is a box with a verdict
OR an edit; `edit: null | {original, edited, change: {movedMetres, liftMetres, sizeDelta,
turnedDegrees}, editedAt}`; `verdict` / `reviewedAt` are null for a box that was only edited;
`summary.edited`. Boxes are written as `ExportedBox` (global centre, width / length / height, yaw,
quaternion `[w, x, y, z]`; six decimals). The CSV gains 15 columns; the original box is in the JSON
only. **The scenes passed in must be the data's frames** (not overlaid). `review@2` is no longer
written; `buildReviewExport` (`review@1`) is unchanged.

### Practice: distance to the real label

`lib/review/closeness.ts` — `editCloseness(realFrame, practiceFrame, edits, planted)`: per edited
box, `boxDistance` (centre m, largest size difference m, heading °) of the practice box and of the
edited box from the real label. Shown by `PracticeScoreCard` only after "Reveal answers".

### The second pass over rejected boxes

`lib/review/rejected.ts` — `rejectedBoxes(scenes, reviews, isVisible)` (scene → frame → box order,
built from the records; filtered-out boxes excluded), `positionOf`, `stepRejected` (wraps),
`rejectedIndexAt`. `useRejectedWalk` connects it to the screen; moving is the existing
`handleOpenHit`. Entry points: the editor's "Rejected 2 / 4 ‹ ›" (`N` / `P`) and the "N rejected"
count in the top bar (a button; the count is of the scene on screen, the walk is over all scenes).

### Width budgets (measured, one line each)

| Bar | State | Least room |
|---|---|---|
| top bar, review | 2 edited / widest texts / "Not saved" / both | 56 / 35 / 63 / 42 px (at 1280, 1280, 1024, 1024 px) |
| top bar, practice | widest texts + "Not saved" | 47 px (1024 px) |
| edit bar | walk group / + "Not saved" (widest "1000 / 1000") | 34 / 88 px (1400 / 1536 px) |

(The two top-bar rows were measured with the dataset switcher in the bar. Since COCO was hidden the
bar has 77–78 px more room — see "COCO mode hidden".)

<!-- KO (move to a localized file)
## 박스 수정 (F8) — 현재

F8(2026-11-27 ~ 28)로 검수자가 실측 3D 박스를 고칠 수 있다. **데이터는 바뀌지 않는다.** 수정은 별도 기록이고 검수
모드에서만 프레임 위에 덮인다.

- 박스는 nuScenes 표현의 숫자 일곱 개다(전역 좌표의 중심, 폭 / 길이 / 높이, yaw). 그 숫자에서 3D 화면의 박스와 사진
  위의 사각형을 만드는 함수(`lib/nuscenes/box-views`)는 하나이고, 파서와 편집이 같이 쓴다.
- 수정 기록은 `frameId/objectId`로 저장된다(`store/edit-store`, 키 `ai-detection-viewer.box-edits`, 범위 둘).
  검수 기록과는 서로 건드리지 않는다.
- 덮는 곳은 한 군데다: `useEditedFrames`(검수 모드일 때만). 평가, 탐색, 표본 검수는 수정을 보지 않으므로 잠긴 숫자는
  수정과 무관하다. 끄는 동안의 박스는 저장하지 않는 초안이고 지금 프레임 하나에만 덮인다.
- 편집 화면은 모드가 아니라 검수의 한 상태이고, 고치는 박스는 (지금 프레임, `selectedObjectId`)다(규칙 #2).
- 끌기가 무엇을 하는지, 키가 무엇인지, 실행 취소, 내보내기 `review@3`, 연습 모드의 거리, 반려 박스의 순서는 모두
  컴포넌트와 store 밖의 순수 함수이고 테스트가 있다(규칙 #3).
- 화면의 말: 고친 박스는 "edited", 원본은 "nuScenes label"(연습 모드에서는 "practice label").
-->

## Side and front views (F11, 2026-12-02) — current

Two more views of the box being edited, next to the top view (`post-mvp-checklist.md` → F11;
design: `docs/plan-feature/F11_side_front_editor.md`; edge cases: `Edge_F#11.md`). No new store,
no stored value, no export field, nothing in the 3D scene. The top view still changes x, y,
length, width and yaw; these views change what it cannot show — the height and the z.

### What a view is

- **Laid along the BOX's axes, not the screen's.** Side view: seen from the box's right, across =
  its length, the front to the right. Front view: facing the front, across = its width. Up is the
  height in both — a nuScenes box is turned about the vertical only (`box.ts`), so its "up" is
  gravity's. A box at any heading is an upright rectangle here. **"front", "Length" and "Width"
  always mean the box's; only the top view is laid along the car** (the rule usage findings #25 /
  #26 must stay consistent with).
- **A view point is `[x, y]` in metres like a top-view point**, so `view.ts` (`BevView`,
  `viewBoxOf`, `zoomView`, `panView`) is shared: x = metres across from the box's centre, y =
  metres DOWN from the centre of the LABEL. The vertical origin is the label, not the box being
  edited — a lifted box moves in the view instead of the world moving around it.
- **Points are a slab** (`slabPoints`): only those within the box's thickness + 0.3 m
  (`SLAB_MARGIN`) along the direction the view looks, brought into the box's axes by the same
  per-point math as `makeInsideTest`. 0.026 ms per box (median, all 18,538 shipped boxes).
  Its inside count equals `countInside` — locked by a test on the shipped reference scene.

### Modules

| Module | What it holds |
|---|---|
| `lib/editing/elevation.ts` | Pure. `elevationRectOf(values, kind, reference)`; `elevationSilhouetteOf(other, values, kind, reference)` — the label as seen in the edited box's view (exact in height; wider across once the box was turned); `slabPoints`; `fitElevation` (box + 0.5–1.5 m, 56 px kept for the tags); `dragElevation(start, handle, metresUp, label)` for `'top' \| 'bottom' \| 'lift'` — from the box as it was when the drag began, limits of the number fields (0.1–50 m; bottom within ±20 m of the label's) |
| `lib/editing/arrange.ts` | Pure. `arrangeEditViews(width, height)` → `{ kind: 'column' \| 'strip', viewsExtent }`; `ELEVATION_NOTE_MIN_WIDTH` (200 px); `elevationSizeLine` |
| `components/box-edit/ElevationView.tsx` | One view: SVG (box, label outline, the two edge bands, the box as `lift`) over one canvas (the slab). Reports `onDragStart(handle)` / `onDrag(metresUp)` / `onDragEnd` / `onDragCancel`. `data-part="elevation"`, `data-kind`, `data-points`, `data-inside`; parts `elevation-box`, `elevation-label`, `elevation-front`, `elevation-note`, `elevation-size`, `elevation-zoom-hint`; svg `aria-label` "Side view of the box" / "Front view of the box" |
| `components/box-edit/EditViews.tsx` | The frame the page mounts in the overlay slot: measures its cell, applies `arrangeEditViews`, holds `BevEditor` (`embedded`) and the two `ElevationView`s. Carries the entrance animation (`bev-grow`) that `BevEditor` had. `data-part="edit-views"`, `data-arrangement` |
| `components/box-edit/useBoxEditor.ts` | `beginElevationDrag` / `dragElevationTo` / `endElevationDrag`, next to the top view's three. Same draft, same `commit` (store + one undo step). One gesture at a time across all three views (`gesture` / `rise` refs) |

`section[aria-label="Top view"]` and `svg[aria-label="Top view of the frame"]` are unchanged (the
F8 checks find the editor by them).

### Rules this feature adds

- **The arrangement is a function of the editor's width**, measured, not chosen: ≥ 600 px →
  column (28 % of the width, 240–320 px); below → strip (36 % of the height, 170–220 px). Focus
  view is a column and split view a strip at every supported window size.
- **The views are re-created when the arrangement flips** (`key={arrangement.kind}`): each fits
  itself to the box when first sized, and their cells change shape completely. Consequences that
  must hold: `toggleView` does nothing while a handle is held, and a view unmounting mid-drag
  calls `onDragCancel` (Edge_F#11 Case 1). The 3D canvas is not inside this frame.
- **A view never re-fits while its box is edited** (it would run from the pointer); it is fitted
  when the target changes. Zoom and pan are per view.
- **A whole edge is the handle**; under 18 px of box height on screen only `lift` is offered and
  the view says "Zoom in for the edges".
- **A view under 200 px wide** has no note and a short size line.
- **The top view's two operating lines need 540 px** (`LEGEND_OPERATING_MIN_WIDTH`; were shown
  from 460 px): the legend with them is 386 px and the scale bar, whose length follows the zoom,
  up to 121 px. In a lower cell the fit gives a longer bar (Edge_F#11 Case 4).
- **Honest about points (Rule #6):** nothing is drawn that was not measured — no ground line. Most
  boxes have few points here (67 % under 5); the views do not say otherwise and the docs must not.

### Measured (production build, 2026-12-02)

| Window | Editor cell (focus / split) | Top view | One new view | cm per px, side view of a 5.79 m truck |
|---|---|---|---|---|
| 1536×700 | 1112×508 / 552×508 | 793×508 / 552×317 | 311×250 / 272×183 | 3.1 / 4.8 |
| 1280×720 | 896×528 / 444×528 | 637×528 / 444×330 | 251×260 / 218×190 | 3.5 / 4.5 |
| 1024×768 | 640×576 / 316×576 | 392×576 / 316×361 | 240×284 / 154×207 | 3.7 / 5.8 |

Draw calls unchanged: 43 (1536×700) / 42 (1440×900) with the editor closed; with the 3D view next
to the editor, the same with the views and with them hidden. Full regression: 1,938 / 1,939, the
one failure fixed (the checklist → "The full regression"). **Not measured: frame time while
dragging.**

<!-- KO (move to a localized file)
## 옆 / 앞 화면 (F11, 2026-12-02) — 현재

고치는 박스를 그린 화면 둘이 위에서 본 화면 옆에 더해졌다. 새 store, 저장값, 내보내기 필드, 3D 장면의 물체는 없다. 위에서 본
화면은 여전히 x, y, 길이, 폭, 방향을 바꾸고, 이 화면들은 그것이 보여 줄 수 없는 높이와 z를 바꾼다.

### 화면 하나가 무엇인가
- **화면이 아니라 박스의 축을 따른다.** 옆 화면: 박스의 오른쪽에서 보고 가로가 길이, 앞이 오른쪽. 앞 화면: 앞을 마주 보고 가로가
  폭. 세로는 둘 다 높이다(nuScenes 박스는 수직축으로만 돌아 있다). **"front", "Length", "Width"는 언제나 박스의 것이고, 위에서
  본 화면만 우리 차를 따른다**(10장 25 / 26번이 어긋나면 안 되는 원칙).
- **화면의 점은 위에서 본 화면처럼 미터 단위의 `[x, y]`** 라서 `view.ts`를 그대로 쓴다: x는 박스 중심에서 가로로 몇 m, y는 **라벨**
  중심에서 아래로 몇 m. 세로의 원점이 라벨이라, 들어 올린 박스가 화면 안에서 움직인다.
- **점은 조각이다**(`slabPoints`): 화면이 보는 방향으로 박스의 두께 + 0.3m 안의 점만, `makeInsideTest`와 같은 계산으로 박스의 축에
  옮긴다. 박스 하나에 0.026ms(가운데 값). 안의 점의 수는 `countInside`와 같다(실린 장면으로 테스트가 잠금).

### 모듈
`lib/editing/elevation.ts`(순수: 직사각형, 라벨의 윤곽, 조각, 맞춤, `dragElevation`) / `lib/editing/arrange.ts`(순수: 배치 고르기,
200px 문턱, 크기 글자) / `components/box-edit/ElevationView.tsx`(화면 하나: SVG + 캔버스 하나, 그리고 알린다) /
`components/box-edit/EditViews.tsx`(page가 덮는 자리에 놓는 틀: 칸을 재고 배치를 적용, 등장 움직임을 가진다) /
`useBoxEditor.ts`(옆 / 앞 끌기 셋. 같은 초안, 같은 `commit`. 세 화면을 통틀어 한 번에 하나).
`section[aria-label="Top view"]`와 `svg[aria-label="Top view of the frame"]`는 그대로다.

### 이 기능이 더한 규칙
- **배치는 편집 화면의 폭이 정한다**(잰 숫자): 600px 이상 → 오른쪽 세로(폭의 28%, 240 ~ 320px), 미만 → 아래 가로(높이의 36%,
  170 ~ 220px). 지원하는 창 크기에서는 모아 보기가 세로, 나란히 보기가 가로다.
- **배치가 뒤집히면 화면을 새로 만든다.** 그래서 지켜야 하는 것: 손잡이를 잡은 동안 `toggleView`는 아무것도 하지 않고, 끄는 도중에
  사라지는 화면은 `onDragCancel`을 부른다(Edge_F#11 Case 1). 3D 캔버스는 이 틀 안에 없다.
- **박스를 고치는 동안 화면은 다시 맞추지 않는다**(포인터에서 달아난다). 대상이 바뀔 때 맞춘다. 확대와 옮기기는 화면마다 따로.
- **변 전체가 손잡이다.** 화면에서 박스가 18px보다 낮으면 `lift`만 주고 "Zoom in for the edges"라고 적는다.
- **200px보다 좁은 화면**은 안내가 없고 크기 글자가 짧다.
- **위에서 본 화면의 조작 안내 두 줄은 540px부터 보인다**(전에는 460px): 안내 상자가 386px이고 축척 막대는 확대에 따라 121px까지
  길어진다(Edge_F#11 Case 4).
- **점에 대해 정직하게(규칙 6):** 재지 않은 것(땅 선)을 그리지 않는다. 대부분의 박스는 여기서 점이 적다(67%가 5개 미만).

### 잰 것 (배포용 빌드, 2026-12-02)
위 영어 표와 같다. 그리기 호출은 그대로다. **재지 않은 것: 끄는 동안의 프레임 시간. 돌리지 않은 것: 전체 회귀.**
-->

## COCO mode hidden (2026-11-29) — current

The screen offers **nuScenes only**. COCO — the MVP's estimated-3D mode — is hidden, not removed
(user decision; the record is the "COCO mode hidden" entry of `post-mvp-checklist.md`).

- **The one switch:** `DATASETS` in `components/header/Header.tsx` is the list of datasets the bar
  OFFERS. It holds `{ id: 'nuscenes', label: 'nuScenes' }` only.
  - More than one entry → the segmented switcher (`role="group"`, `aria-label="Dataset"`), as before.
  - One entry → no control. In its place the bar shows the active dataset's name as plain text:
    `<span title="Dataset" class="text-xs font-medium text-zinc-300">nuScenes</span>`, between the app
    name and the provenance badge. It is not focusable and does nothing when clicked.
  - To bring COCO back: list `{ id: 'coco', label: 'COCO' }` again. Nothing else was taken out.
- **What is kept, unchanged:** the type `DatasetId = 'coco' | 'nuscenes'`; in `page.tsx` the
  `datasetId` state (initial `'nuscenes'`), `handleSelectDataset`, `useDataset('coco', …)` and every
  `datasetId === 'coco'` branch; the COCO branches inside shared components (`Timeline`, `Viewer3D`,
  `Scene`, `Filters`, …); `lib/coco`, the estimator (`lib/geometry/bbox-estimator`,
  `pointcloud-generator`, `frame-enricher`), `buildFrames('coco', …)`; `public/sample-data/sample.json`
  and its ten photos (still served by URL — the app requests none of them); every unit test.
- **Consequence to remember:** `datasetId` can no longer become `'coco'` from the UI, so those
  branches are unreachable, and **no screen check exercises the COCO screen any more** (the five
  script steps that switched to it were replaced). Everything this document says about COCO on screen
  — the 4:3 camera cell, the thumbnail strip, the confidence slider outside evaluate mode, the
  "3D · estimated from 2D" label, the `Estimated` badge, the per-frame `Viewer3D` remount — describes
  code that exists but was last verified before 2026-11-29. Drive it by hand before listing COCO again.
- **Rules:** none changed. Rules #3, #6, #7 and the Parser Validation Rules apply to the kept code;
  the badge and the viewer labels still come from `Frame.source`, never from the dataset id.
- **Top bar width:** the name is narrower than the switcher, so the gap between the bar's two halves
  grew by 78 px in review mode (1536 px: 312 → 390 px; 1280 px: 56 → 134 px) and the widest case at
  1024 px (every box reviewed + "Not saved") went from 42 to 119 px. The width below which the app
  name is hidden (1280 px; 1400 px on the practice set) was left as it is.
- **Checks:** `docs/plan-feature/assets/hide-coco/checks/hide.js` (67 items).

<!-- KO (move to a localized file)
## COCO 모드 숨김 (2026-11-29) — 현재

화면은 **nuScenes만** 보여 준다. COCO(MVP의 추정 3D 모드)는 지운 것이 아니라 숨긴 것이다(사용자 결정. 기록은
`post-mvp-checklist.md`의 "COCO mode hidden" 항목).

- 스위치는 한 곳이다: `Header.tsx`의 `DATASETS`(맨 위 줄이 **내놓는** 데이터셋 목록). 지금은 nuScenes 하나다.
  목록이 둘 이상이면 예전의 버튼 묶음을 그리고, 하나면 그 자리에 데이터 이름을 누를 수 없는 글자로 그린다
  (`<span title="Dataset">nuScenes</span>`, 앱 이름과 배지 사이). COCO를 다시 보이게 하려면 목록에 한 줄을 넣는다.
- 그대로 남은 것: `DatasetId` 타입의 `'coco'`, `page.tsx`의 `datasetId` 상태와 `handleSelectDataset`와
  `useDataset('coco', …)`와 모든 COCO 분기, 함께 쓰는 컴포넌트 안의 COCO 분기, `lib/coco`, 추정 3D, `buildFrames('coco')`,
  샘플 데이터(주소를 직접 치면 열린다. 앱은 받지 않는다), 단위 테스트 전부.
- 기억할 것: 화면에서는 `datasetId`가 `'coco'`가 될 수 없으므로 그 분기들은 닿을 수 없는 코드이고, **COCO 화면을 확인하는
  스크립트가 없다.** 이 문서가 COCO 화면에 대해 적은 것(4:3 카메라 칸, 썸네일 스트립, confidence 슬라이더,
  "3D · estimated from 2D", `Estimated` 배지, 프레임마다 다시 만드는 3D 캔버스)은 있는 코드를 적은 것이지만 마지막으로
  확인한 때는 2026-11-29 이전이다. 다시 켜기 전에 직접 눌러 본다.
- 규칙: 바뀐 것이 없다. 규칙 #3, #6, #7과 파서 검증 규칙은 남은 코드에 그대로 적용된다. 배지와 이름표는 여전히
  `Frame.source`에서 나온다.
- 맨 위 줄의 폭: 이름이 버튼 묶음보다 좁아서 두 묶음 사이의 여유가 검수 모드에서 78px 늘었다(1536px 312 → 390px,
  1280px 56 → 134px). 1024px의 가장 넓은 경우는 42 → 119px. 앱 이름이 숨는 폭(1280px, 연습 모드 1400px)은 그대로 두었다.
- 확인: `docs/plan-feature/assets/hide-coco/checks/hide.js`(67항목).
-->

## Records in and out: import, delete wording, practice memory (2026-11-29) — current

Added while fixing the first nine findings of the usage session (record: "Usage findings fixed" in
`post-mvp-checklist.md`). Nothing here changes a number the app reports or the storage format.

**What is stored, and where (unchanged unless marked NEW)**

| Storage | Key | Holds | Written by |
|---|---|---|---|
| localStorage | `ai-detection-viewer.review` (version 1) | `reviews`: three scopes — `nuscenes`, `nuscenes-practice`, `nuscenes-false-alarms` | `review-store` |
| localStorage | `ai-detection-viewer.box-edits` (version 1) | `edits`: two scopes — `nuscenes`, `nuscenes-practice` | `edit-store` |
| sessionStorage (NEW) | `ai-detection-viewer.practice` | `"1"` while practice mode is on in THIS tab; absent otherwise | `usePracticeMode` |

- **Practice memory.** `lib/review/practice-flag` (`readPracticeFlag`, `writePracticeFlag`) is pure
  apart from the storage handed in and never throws (blocked storage reads as "off"). The hook
  `components/review/usePracticeMode` returns `[practice, setPractice]`; it reads the flag AFTER
  mount (server HTML and first render both start "off") and writes it in the setter. Per tab on
  purpose: a reload must keep the mode, a tab opened later must start on the real annotations.
  What the screen claims still keys on `plantedErrors` (the data on screen), never on the toggle.
- **The look rule.** `lib/review/look`: `MIN_LOOK_MS = 400`, `lookedLongEnough(shownAt, now)`. Two
  callers: `handleVerdict` in `page.tsx` (a ref records when the (frame, box) selection changed) and
  the sample check's controller. A third use is unrelated to records: `ImportDialog` ignores a
  close by pointer for the same 0.4 s after "Import" (a double click must not hide the result).
- **Store actions.** Each store gained one action, `replaceScope(scope, records)`: the given set
  takes the place of that scope's, validated by `sanitizeReviews` / `sanitizeEdits` like stored
  data; the same object or empty-over-empty is a no-op (no save, no notification). Nothing else in
  the stores changed. `resetScope` is now also called for `nuscenes-false-alarms` (clear all).

**Import (the other half of export)** — every decision is a pure function; nothing is written
until the dialog's "Import".

```
file text ──readJsonExport──▶ { format, data }                      lib/review/import
   label review:  parseReviewExport(data) ─▶ ParsedReviewFile { practice, scenes, reviews, edits, invalid }
                  reviewImportBlock(file, { practice, sceneOnScreen, allScenesLoaded }) ─▶ why not here | null
                  planReviewImport(file, { reviews, edits }, scenes) ─▶ counts + outcome.add / outcome.replace
                  describeReviewImport(file, plan, sceneTotal) ─▶ ImportDialogModel      lib/review/import-text
   sample check:  parseSampleExport(data) ─▶ ParsedSampleFile { seed, size, records, unjudged, invalid }   lib/sampling/import
                  planSampleImport(file, records, drawnOrder) ─▶ counts + outcome.add / outcome.replace
                  describeSampleImport(file, plan) ─▶ ImportDialogModel                  lib/sampling/import-text
"Import" ──▶ replaceScope(scope, outcome[mode].…)   (reviews, and edits for a label-review file)
```

- **Formats read:** `review@1`, `review@2`, `review@3`; `false-alarm-sample@1`. JSON only.
- **Validation:** rows become candidate records and go through `sanitizeReviews` / `sanitizeEdits`
  (the storage loaders), so a file cannot put in anything the storage loader would refuse. A row
  can carry a verdict, an edit, or both; of an edit only `edit.edited` (the seven numbers that were
  set) and `editedAt` are read — `original` and `change` are derived from the data. The file
  rounds to six decimals, so an imported edit is within 1e-6 m / rad of the exported one.
- **Usable = the box is in the data.** `scenes` given to `planReviewImport` are the scenes an
  export of the current mode is built from (`exportScenes` in `page.tsx`: every loaded scene, or the
  practice scene on screen), AS THE DATA HAS THEM. For the sample check it is the drawn order (the
  whole shuffled population; `useSampleCheck` now also returns `order`).
- **add / replace.** `add`: the browser's records win (`{ ...file, ...browser }`). `replace`: the
  browser's records in the scenes the file COVERS are dropped, then the file's are put in; records
  of other scenes stay. Covered = the scenes the file names; a file that names none (`review@1`)
  covers the scenes its rows fall in. For the sample check `replace` is the whole scope.
- **Practice and real never mix.** The target scope is the one on screen; `reviewImportBlock`
  refuses a practice file unless Practice is on and the file's scene is on screen, and a real file
  unless Practice is off and every scene is loaded.
- **Components.** `RecordsMenu` (components/review) is the menu behind "Export ▾" on both screens:
  download items, an optional `Import JSON…` (a hidden `<input type="file">` kept OUTSIDE the menu so
  it survives the menu closing), and the two-click delete whose words come from a `ResetWording`.
  `ExportMenu` (label review) and `SampleBar` (sample check) only supply its lines.
  `ImportDialog` lays out an `ImportDialogModel`; `useReviewImport` / `useSampleImport` keep which
  file is on the table and call the stores. While the menu or the dialog is open a `keydown`
  listener on `document` stops the event before the window-level shortcuts see it.
- **Delete wording.** `lib/review/reset-text` (`resetWording`) and `lib/sampling/clear-text`
  (`clearWording`) return the same `ResetWording`: the label, its reach, and the three armed lines
  (action with the count / which records and that there is no undo / what is kept).
- **Checks:** `docs/plan-feature/assets/fix-usage/checks/` — `a` (practice memory, look rule,
  document sentences), `b` (delete wording), `c` (review import), `d` (sample menu), `e` (edge cases).

<!-- KO (move to a localized file)
## 기록을 넣고 빼기: 불러오기, 지우기의 글자, 연습 모드 기억 (2026-11-29) — 현재

사용법 세션의 찾은 것 가운데 먼저 고친 아홉 가지에서 더해진 구조다(기록은 `post-mvp-checklist.md`의 "Usage findings fixed").
앱이 보여 주는 숫자와 저장 형식은 바뀌지 않았다.

- 저장되는 것: localStorage `ai-detection-viewer.review`(버전 1, 구역 셋), `ai-detection-viewer.box-edits`(버전 1, 구역 둘)는
  그대로. **새로 생긴 것은 sessionStorage `ai-detection-viewer.practice` 하나**(이 탭에서 연습 모드가 켜져 있으면 `"1"`).
- 연습 모드 기억: `lib/review/practice-flag`(저장소가 막혀도 던지지 않고 "꺼짐"으로 읽는다)와 훅 `usePracticeMode`. 화면이 뜬
  뒤에 읽는다(서버가 그린 화면과 첫 화면이 같게). 탭 단위인 이유: 새로 고침은 모드를 지켜야 하고, 나중에 연 탭은 실제 라벨로
  시작해야 한다. 화면이 말하는 것(배지, 기록 구역)은 여전히 `plantedErrors`(화면의 데이터)를 따른다.
- 0.4초 규칙: `lib/review/look`의 `lookedLongEnough`. 쓰는 곳은 검수 화면의 `handleVerdict`와 표본 검수 훅. 기록과 무관한
  세 번째: 불러오기 창이 `Import` 직후 0.4초 동안 마우스로 닫히지 않는다(더블 클릭이 결과를 가리지 않게).
- store: 두 store에 `replaceScope(구역, 기록)` 하나씩. 받은 묶음을 저장소 로더와 같은 검증기로 거른 뒤 그 구역에 놓는다.
  같은 객체이거나 빈 것 위에 빈 것이면 아무 일도 하지 않는다. `resetScope`는 이제 표본 구역에도 쓰인다(전부 지우기).
- 불러오기(내보내기의 반대쪽): 판단은 모두 순수 함수이고 창의 `Import`를 누르기 전에는 아무것도 쓰지 않는다. 순서는
  파일 글자 → 형식 확인(`readJsonExport`) → 기록으로 검증(`parseReviewExport` / `parseSampleExport`) → 여기에 넣을 수 없는
  이유(`reviewImportBlock`) → 넣으면 어떻게 되는지(`planReviewImport` / `planSampleImport`) → 창에 보일 문장
  (`describe…Import`) → `replaceScope`.
  - 읽는 형식: `review@1` ~ `@3`, `false-alarm-sample@1`. JSON만.
  - 검증: 줄을 기록 후보로 바꿔 저장소 로더(`sanitizeReviews`, `sanitizeEdits`)에 통과시킨다. 수정은 `edit.edited`의 일곱 숫자와
    시각만 읽는다(`original`, `change`는 데이터에서 다시 나온다). 파일이 소수 6자리라 불러온 수정은 0.001mm 안에서 같다.
  - 쓸 수 있는 줄 = 그 박스가 데이터에 있다. 대조하는 장면은 지금 모드의 내보내기가 쓰는 장면과 같다(`exportScenes`). 표본
    검수는 뽑힌 순서 전체(`useSampleCheck`가 `order`도 돌려준다).
  - add: 브라우저의 기록이 이긴다. replace: **파일이 다루는 장면**의 브라우저 기록을 버리고 파일의 것을 넣는다(다른 장면은
    그대로). 장면 이름이 없는 파일(`review@1`)은 줄이 속한 장면을 다룬다. 표본 검수의 replace는 구역 전체다.
  - 연습과 실제는 섞이지 않는다: 연습 파일은 연습 모드 + 그 장면에서만, 실제 파일은 연습이 꺼져 있고 모든 장면이 받아졌을 때만.
- 컴포넌트: `RecordsMenu`가 두 화면의 "Export ▾" 메뉴다(내려받기, `Import JSON…`, 두 번 눌러 지우기). 파일 입력은 메뉴가
  닫혀도 남도록 메뉴 밖에 둔다. `ExportMenu`와 `SampleBar`는 줄의 내용만 준다. `ImportDialog`는 `ImportDialogModel`을 그리고,
  `useReviewImport` / `useSampleImport`가 고른 파일을 들고 있다가 store를 부른다. 메뉴나 창이 열려 있는 동안에는 `document`의
  `keydown`에서 이벤트를 멈춰 단축키가 뒤의 화면에 닿지 않는다.
- 지우기의 글자: `resetWording`(검수)과 `clearWording`(표본 검수)이 같은 모양(이름, 범위, 누른 뒤의 세 줄)을 돌려준다.
- 확인: `docs/plan-feature/assets/fix-usage/checks/`의 `a` ~ `e`.
-->

## Wording as data, Escape, Reset view (2026-11-30) — current

The second round of usage-finding fixes (25 findings; `post-mvp-checklist.md` → "Usage findings
fixed — second round"). No new screen and no new state shape. What it added to the structure:

### Sentences the screen shows are pure functions

Every sentence that had to say WHAT a number counts is produced outside React and tested, like
`lib/review/reset-text` before it. Components only place the result.

| Function (module) | Says | Used by |
|---|---|---|
| `describeProgress` (`lib/review/progress`) | the top bar's tooltip: "Reviewed boxes in this scene (all its frames): n of N — …". Starts with "Reviewed boxes" — the check scripts find the bar by it | `ReviewProgress` |
| `queueRemainingText`, `queueDoneText` (`lib/review/queue-text`) | "5 to review" + "35 hidden"; "List done · 35 hidden by filters" | `QueueBar`, `ReviewControls` |
| `exportReach` (`lib/review/export-text`) | what a downloaded file covers: "all 10 scenes", "4 of 10 scenes", "this scene only" | `ExportMenu` |
| `formatListDistance` (`lib/ui/distance`) | a box's distance in the Review list: one decimal, rounded UP, so the row agrees with `selectIdsWithinDistance` (`distance <= max`) at every whole metre | `ObjectList` |
| `describeScoreScope`, `describeUnappliedEdits`, `outcomeChipTitle`, `describeOtherViews` (`lib/evaluation/describe`) | "all classes" / "not filtered"; "original labels · your 1 box edit is not applied here"; the outcome chips' tooltips; "same object in BR: found" | `EvaluationPanel`, `Viewer3D` (through the page), `ResultList`, `SelectedResult` |
| `describeValue(condition, value, photos?)`, `presetTitle` (`lib/search`) | "23 labels missed, added over the 6 photos"; what a click on a preset does | `SearchPanel`, `ExploreResults`, `ExploreBar` |
| `describeProgress` (`lib/sampling/describe`) with `SampleSummary.completeFirst` | "100 of 200 judged · first 100 done" | `SamplePanel`, `EvaluationReport` |

`SampleSummary.completeFirst` is the one new field: the largest OFFERED sample size below the
current one whose items are all judged, counted from the start of the drawn order without a gap.
The sample export is built field by field and does not carry it (`false-alarm-sample@1` unchanged).

The page computes the two numbers these need and that did not exist: `hiddenUnreviewedInFrame`
(unreviewed boxes of the frame that the queue does not list) and `editsNotApplied`
(`useEditedSummary` switched on in evaluate mode — in review mode the edits ARE drawn).

### Escape: one press, one thing

`resolveShortcut` now returns `{ type: 'escape' }` (once per press; not with a modifier, not while
typing). What the press is for is decided by `escapeTarget` (`lib/review/escape`), a pure function
of what is on screen:

```
editing a box        → null                (the editor's own handler closes it; the box stays selected)
sample check         → 'exit-sample-check'
something selected   → 'deselect'
otherwise            → null
```

It only sees a press nobody else took. Who takes Escape first, and how the press is kept from
travelling on:

| Open | Listens on | Keeps the press by |
|---|---|---|
| `RecordsMenu`, `ImportDialog` | `document` | `stopPropagation()` on every key (as before) |
| `ScenePicker` list, `ExploreBar` condition form | `document` | `stopPropagation()` on Escape (added) |
| `EvaluationReport` | `window` | the review shortcuts are switched off while it is open (`!reportOn`, as before) |
| box editor (`useEditShortcuts`) | `window` | `escapeTarget` returns `null` while `editing` |
| a text field (note, number fields) | the field | `isTypingTarget` — the shortcut resolver ignores it |

`document` listeners run before `window` listeners, which is why stopping the event at `document`
is enough. A new overlay that closes on Escape must do one of these, or its Escape will also
deselect.

`escapeHint` (same module) is what the 3D view's hint box prints as its fourth line ("Esc ·
deselect"); `null` in the sample check and in the editor, where the key is written on a button.

### Leaving the sample check goes back

`page.tsx` keeps, in a ref, where the sample check was entered: scene, frame, selection, camera.
"Exit sample check" and Escape clear the selection, open that frame through `handleOpenHit` (the
same path a search hit takes, so another scene is loaded first if needed), and an effect puts the
camera back once scene, frame and selection are all on screen — a selection picks the camera that
shows the box best, so the camera has to be restored last. The effect gives up after 3 s. Leaving
through the mode switch does not go back.

### "Reset view" — the camera, without a new canvas

`Viewer3D` holds a counter (`viewResetKey`) that the button bumps; `Scene` hands it to
`CameraPlacement`, the component that already re-placed the camera when the scene changes. On a
change of either key it:

1. lets go of what is left of the last drag — with damping, OrbitControls applies a drag over many
   frames and the remainder would be applied to the new position (one `update()` with
   `enableDamping = false` applies and clears it);
2. sets the camera's position to the framing's;
3. on a reset, sets `controls.target` to the current target (a pan moves that point, and the
   `target` prop only reaches the controls when it changes);
4. calls `controls.update()` and `invalidate()`.

Same Canvas, same WebGL context. The button is not offered while a box is being edited (the view
follows that box).

### Rules this round adds

- **No hook below the page's early return.** `page.tsx` returns early while there is nothing to show
  (`error || !frames || …`, about two thirds down). Everything after it must be plain values. The
  repository's lint has no rules-of-hooks rule, so this is not caught automatically.
- **A button drawn over the photo stops its click** (`stopPropagation`): the photo's background
  click deselects.
- **Widths that were measured, not chosen** (each has a comment where it is set): the list's
  distance column 36 px; the queue bar drops the word "Order" below 1400 px while a hidden count is
  shown; the result list's footer drops "boxes" and its title line drops "distance · score" below
  1400 px; "Reset view" is the arrow alone below 1280 px; the top bar's "· this scene" is shown
  from 1024 px.

<!-- KO (move to a localized file)
## 문장은 데이터로, Esc, Reset view (2026-11-30) — 현재

찾은 것 고치기의 두 번째(25가지). 새 화면도, 새 상태 구조도 없다. 구조에 더해진 것:

- **화면의 문장은 순수 함수가 만든다.** "이 숫자가 무엇을 센 것인가"를 말해야 하는 문장은 모두 React 밖에서 만들고 테스트한다
  (전의 `reset-text`와 같은 방식). 위 표가 함수, 무엇을 말하는지, 쓰는 곳이다. 새 필드는 `SampleSummary.completeFirst` 하나다
  (지금 크기보다 작은 "고를 수 있는 표본 크기" 가운데, 처음부터 빈 곳 없이 다 판정된 가장 큰 것). 표본 내보내기 파일에는
  들어가지 않는다(형식 그대로). 페이지는 전에 없던 두 수를 센다: 필터에 가려진 이 프레임의 미검수 박스 수, 평가 모드에서의
  수정된 박스 수.
- **Esc는 한 번에 한 가지.** `resolveShortcut`이 `escape`를 돌려주고, 그것이 무엇에 닿는지는 순수 함수 `escapeTarget`이 정한다:
  편집 중이면 아무것도 아님(편집 화면이 스스로 닫고 박스는 고른 채로 남는다) → 표본 검수면 나가기 → 고른 것이 있으면 풀기.
  이 함수는 아무도 가져가지 않은 키만 본다. 메뉴와 창이 Esc를 먼저 가져가고 위로 보내지 않는 방법이 위 표다(`document`에서
  듣는 쪽이 `window`보다 먼저 받으므로 `document`에서 끊으면 된다). **Esc로 닫히는 새 창을 만들면 이 가운데 하나를 해야 한다.
  아니면 그 Esc가 선택까지 푼다.** `escapeHint`는 3D 안내 상자의 넷째 줄(`Esc · deselect`)이다.
- **표본 검수에서 나오면 돌아간다.** 들어갈 때의 장면, 프레임, 선택, 카메라를 ref에 적어 두고, 나갈 때 선택을 비우고 그 프레임을
  연 뒤(검색 결과를 여는 길과 같다), 자리와 선택이 다 돌아온 다음에 카메라를 되돌린다(박스를 고르면 카메라가 자동으로 골라지므로
  카메라는 맨 나중이어야 한다. 3초가 지나면 포기한다). 모드 버튼으로 떠나면 돌아가지 않는다.
- **Reset view.** `Viewer3D`의 숫자 하나(`viewResetKey`)를 버튼이 올리고, 장면이 바뀔 때 카메라를 옮기던 `CameraPlacement`가
  그것도 본다: ① 마지막 끌기의 남은 관성을 비운다(감속을 끈 채 한 번 갱신) ② 카메라 위치를 처음 값으로 ③ 조준점을 지금의
  목표로(옆으로 민 것을 되돌린다) ④ 갱신. 캔버스와 WebGL 컨텍스트는 그대로다. 박스를 고치는 중에는 버튼이 없다.
- **이번에 생긴 규칙:** 페이지의 "일찍 끝나는 줄" 아래에는 훅을 두지 않는다(이 저장소의 린트는 잡지 못한다) / 사진 위에 그린
  버튼은 클릭 전달을 끊는다(사진 바탕 클릭이 선택을 푼다) / 재서 정한 폭들: 목록의 거리 칸 36px, 1400px 미만에서 `Order` 낱말과
  `boxes` 낱말과 `distance · score`가 자리를 내준다, 1280px 미만에서 `Reset view`는 화살표만, `· this scene`은 1024px부터.
-->

## Trajectory view (F9, 2026-11-30) — current

The path of the SELECTED object through the scene on screen, in the 3D view and in the top-view
editor (`post-mvp-checklist.md` → F9; design: `docs/plan-feature/F9_trajectory_view.md`). One
switch, no new store, nothing stored. Off, the app is what it was before F9.

### Why a conversion is needed

Every frame stores its boxes relative to the car AT THAT MOMENT (`boxInFrame`: global → ego →
render). The same parked car therefore has different coordinates in every frame, and a position
taken from another frame as it is would be off by as far as our car drove in between (median 25 m,
up to 96 m in the default scene). A path keeps its positions in the GLOBAL frame and is brought
into the frame on screen when it is drawn.

### Data flow

```
frames (as the mode draws them)            page: `frames` = edits laid over in review,
  + currentFrame (as drawn right now)             the dataset's boxes in evaluate / explore;
  + selectedObjectId (Rule #2)                    `currentFrame` carries the box being dragged
  + visibleIds3DOf (the page's filter rule)
        │
        ▼   useSelectedPath (components/viewer-3d) — wiring only, called ABOVE the page's early return
        │
        ├─ trackOf(frames, id)            lib/tracks   Track: per frame the object is in,
        │                                              the box's BOTTOM CENTRE in the global frame
        ├─ nearestPoint(track, index)     lib/tracks   the box that decides "hidden by the filters"
        ├─ pathStatusOf(id, track, hidden) lib/tracks  shown | no-selection | model-box |
        │                                              one-frame | not-in-scene | hidden
        └─ pathOf(track, egoPose, index)  lib/tracks   Path: points (render frame of the frame on
                                                       screen; past / current / future) and
                                                       segments between NEIGHBOURING frames only
        │
        ├──▶ Viewer3D → Scene → TrackPath        one <lineSegments> + one <points>
        │     + PathLegend (legend, or the reason there is no path)
        └──▶ BevEditor → BevPath                 the same Path seen from above: [x, z] of each point
              + two lines in the editor's legend
```

### Modules

| Module | What it holds |
|---|---|
| `lib/tracks/track.ts` | `bottomCentreOf` (centre moved down half the height along the box's own vertical axis — no assumption about the frame's tilt), `trackOf`, `globalToRender`, `pathOf`, `nearestPoint`. Composes the existing `lib/geometry/transforms` (`threeToEgo` → `egoToGlobal` → `globalToEgo` → `egoToThree`); nothing new is derived. A frame without `egoPose` (COCO) contributes nothing. |
| `lib/tracks/describe.ts` | The wording as data: `PATH_LEGEND` (two entries), `PATH_SWITCH` (label, tooltip, aria), `pathStatusOf`, `describeNoPath`. |
| `components/viewer-3d/TrackPath.tsx` | Two objects, two draw calls, whatever the length. Brightness (behind / ahead) is a per-vertex colour, not a second material. `depthTest` off + late `renderOrder`: the path is an overlay. No pointer handlers — box clicks and click-on-empty-space-to-deselect are untouched. Geometries are made by hand and disposed by hand (like `PointCloud`). Objects are named `track-path-line` / `track-path-dots` (the check scripts find them by name). |
| `components/viewer-3d/PathLegend.tsx` | Two chips that wrap (one row from 1280 px, two at 1024 px), or one line with the reason. |
| `components/viewer-3d/useSelectedPath.ts` | The hook above. |
| `components/box-edit/BevPath.tsx` | SVG, under the box and its handles, `pointer-events: none`; dots keep 2.5 px on screen at any zoom. |
| `components/timeline/Timeline.tsx` | The `Path` switch (`data-part="path-switch"`), between Follow and First frame. A mouse click does not leave the focus on it. |

### Rules this feature adds

- **Dots are data, lines are not (Immutable Rule #6).** A dot is a box position that is in the data
  — or in the reviewer's edit of it, so the legend says "box position", never "labelled". A line
  only joins two neighbouring frames; the legend says "not measured". Frames the object is missing
  from are NOT bridged. Nothing marks a kink as an error.
- **The path follows what the mode draws.** It is built from the page's `frames`, so there is no
  second rule to keep in step: review → edited positions (and the box being dragged), evaluate /
  explore → the dataset's.
- **A hidden box has no path.** The selection survives a filter; the path does not. The decision
  uses the same function that hides the box (`visibleIds3DOf`); in a frame the object is not in,
  its box of the nearest frame decides.
- **During playback the path changes per frame**, like the LiDAR points; the box glides (F2). No
  position between keyframes is ever drawn.
- **Cost:** off → no object, no draw call (41 / 42 on the 40-box frame). On with a path → +2.
  Drawing EVERY object's path was measured and not built: one line per object costs one draw call
  per object (158 → 313 on the 156-box frame); it would have to be one merged object.
- **Width budgets (measured):** the timeline's control block is 324 px with the switch (was 264);
  the legend's two chips are 202 + 241 px and wrap at 1024 px, where the 3D view is 392 px.

<!-- KO (move to a localized file)
## 궤적 보기 (F9, 2026-11-30) — 현재

화면에 있는 장면에서 **고른** 물체의 길을 3D 화면과 위에서 본 편집 화면에 그린다. 스위치 하나, 새 store 없음, 저장하는 것 없음.
끄면 F9 전과 같다.

- **왜 좌표를 옮기는가.** 프레임마다 박스를 **그 순간의** 우리 차 기준으로 들고 있다. 같은 주차된 차도 프레임마다 좌표가 다르고,
  다른 프레임의 위치를 그대로 쓰면 우리 차가 달린 만큼 어긋난다(처음 여는 장면에서 가운데 값 25m, 최대 96m). 길은 위치를 전역
  좌표로 들고 있다가 그릴 때 지금 프레임으로 들여온다.
- **흐름.** 페이지의 `frames`(그 모드가 그리는 그대로) + `currentFrame`(끄는 중인 박스 포함) + `selectedObjectId` +
  `visibleIds3DOf` → `useSelectedPath`(잇기만 한다. 페이지의 일찍 끝나는 줄 **위**에서 부른다) → `lib/tracks`의 `trackOf`(물체가
  나오는 프레임마다 전역 좌표의 박스 바닥 가운데) → `pathStatusOf`(그릴지, 아니면 왜 아닌지) → `pathOf`(지금 프레임의 화면
  좌표, 지나온 / 지금 / 갈, **이웃한** 프레임 사이의 선분) → `TrackPath`(3D)와 `BevPath`(위에서 본 화면: 각 점의 [x, z]).
- **모듈.** `lib/tracks/track.ts`(계산. 이미 있는 `lib/geometry/transforms`의 네 함수를 잇는다), `lib/tracks/describe.ts`(범례,
  스위치의 글자, "길 없음"의 이유), `TrackPath`(물체 둘 = 그리기 호출 둘. 밝기는 꼭짓점 색. 누를 수 없음. 손으로 만든 geometry는
  손으로 정리), `PathLegend`(칩 둘, 1024px에서 두 줄), `useSelectedPath`, `BevPath`(SVG, 박스 아래, 마우스를 받지 않음),
  `Timeline`의 `Path` 스위치.
- **이 기능이 더한 규칙.** ① 점은 데이터, 선은 아니다(규칙 #6): 점은 데이터의(또는 고친) 박스 자리라 "labelled"가 아니라
  "box position", 선은 "not measured". 빠진 프레임은 잇지 않는다. 꺾인 곳을 오류로 표시하지 않는다. ② 길은 그 모드가 그리는
  박스를 따른다(페이지의 `frames`로 만든다: Review는 고친 자리와 끄는 중인 박스, Evaluate / Explore는 원본). ③ 가려진 박스에는
  길이 없다(선택은 필터를 넘어 남지만 길은 아니다. 박스를 가리는 것과 같은 함수로 판단하고, 그 프레임에 물체가 없으면 가장
  가까운 프레임의 박스로). ④ 재생 중에는 프레임마다 바뀐다(LiDAR 점처럼. 프레임 사이의 자리는 그리지 않는다). ⑤ 비용: 끄면
  물체도 호출도 없다(41 / 42), 켜면 +2. 모든 물체의 길은 재 보고 만들지 않았다(물체마다 선 하나면 158 → 313). ⑥ 잰 폭:
  타임라인 조작부 324px(전 264), 범례 칩 202 + 241px(1024px에서 접힌다).
-->

## 3D detection results (F10) — current: steps 0 (data), A (read and draw), B (scoring), C (the way in) (2026-11-30)

A result file is uploaded, read, drawn and — since step B — SCORED against the labels. Design: `docs/plan-feature/F10_3d_detection_results.md` (section 6; its "승인 기록" overrides
the body). What follows first is step 0's data, then step A's structure, then step B's, then step C's. (Step A's
text below is kept as written: where it says "not scored" or names `ModelBoxList`, step B replaced it.)

**Prepped format 1.4** (`scripts/prep_nuscenes.py`; every new field is optional, so 1.3 files still parse):

| In the file | Read into | Why |
|---|---|---|
| `annotation.numRadarPts` | `Detection3D.annotation.radarPoints` | The benchmark drops a label only when LiDAR points + radar points = 0 |
| `annotation.attribute` (string or null) | `Detection3D.annotation.attribute` (absent when null) | Attribute error (AAE) |
| `frame.lidar.egoPose` | `Frame.lidarEgoPose` | The benchmark measures a box's distance from the car AT LIDAR TIME; `Frame.egoPose` is the base camera's moment (median 0.18 m, up to 0.54 m away) |
| `scene.split` in `scenes.json` (`"train"` / `"val"`) | `SceneInfo.split` (`null` when absent or unknown) | Scenes of the training split may have been seen by an uploaded model — a property of the DATA, never a constant in the code |

- The parser treats the new fields like the F4 ones: a wrong-typed value drops only that field,
  the box and the frame stay valid, no warning (`parser.test.ts`, "scoring facts (F10, format 1.4)").
- `public/sample-data/nuscenes/sample-results/synthetic_3d_results.json` — a result file in the
  nuScenes detection format made FROM THE LABELS by `scripts/make_sample_results.py` (perturbed
  positions / sizes / headings, some labels dropped, some false boxes added, fixed seed). It is not
  a model's output; `meta.synthetic` is `true` and the app must say so wherever it is shown.
- Rules step A onward must keep (from the design): scoring maths knows nothing about nuScenes;
  everything nuScenes-specific about result files lives in `lib/nuscenes/results/`; a new branch
  asks "is there a 3D result" and not "is this nuScenes"; the 2D evaluation (`lib/evaluation`,
  `predictions`) is not touched; model boxes are ONE three.js object (+1 draw call), nothing is
  added to the scene when no result is in use; a result file is read as a stream in a Web Worker.

### Step A — reading a result file and drawing it (2026-11-30)

```
<input type=file>  (ModelMenu, the model chip of Evaluate's top bar)
   │ File
   ▼
useDetectionResults            components/detection-results   waits for `knownFrames`, starts the Worker
   │ postMessage({ file, frames })
   ▼
result-file.worker.ts          (its own 7.8 KB chunk — no three.js)  feeds file.stream() to ↓, posts progress
   ▼
readResultStream               lib/nuscenes/results/read-file
   ├─ createResultScanner      …/scanner     bytes → raw lists of the app's frames + meta + counts
   ├─ readResultBox            …/read-box    raw box → ModelBox3D, or the first thing wrong with it
   └─ buildResultFile          …/read-file   accepted (DetectionResults + summary) | rejected (reason, sentence)
   │ postMessage({ type: 'done', outcome })
   ▼
page.tsx   showing3D = evaluating && detection.active && detection.loaded
   ├─ useModelBoxesOnScreen    components/detection-results
   │     ├─ selectModelBoxes   lib/detection3d/select   min score + class chips, highest score first
   │     ├─ placeModelBoxes    lib/nuscenes/results/place  → boxInFrame (THE function that places a label)
   │     ├─ the selected box (from the one selectedObjectId), dropped when it leaves the screen
   │     └─ one timeline badge per frame (countModelBoxes)
   ├─ Viewer3D modelBoxes=…  → Scene → ModelBoxes   one dashed LineSegments (+1 draw call)
   ├─ ModelBoxList (list cell) · DetectionResultsPanel (details cell)
   └─ Filters: the ten detection classes as chips; labels follow through selectLabelIdsOfClasses
```

**Where the dataset knowledge sits.** `lib/detection3d/` knows no dataset: `ModelBox3D`
(`types.ts` — centre / [w, l, h] / [w, x, y, z] in the WORLD frame, class, score, velocity,
attribute), the id scheme (`ids.ts` — `det3d:<frame>:<position in the file>`; never a label id,
never a `pred:` id), the selectors (`select.ts` — `selectModelBoxes`, `countModelBoxes`,
`scoreSliderFloor` — since step C `scoreSliderRange` —, `DEFAULT_MIN_SCORE_3D = 0.3`). Everything about the nuScenes result FORMAT is
in `lib/nuscenes/results/`:

| File | What |
|---|---|
| `scanner.ts` | `createResultScanner(wanted)` — walks the bytes once, tracking bracket depth and "inside a string"; keeps the bytes of the wanted frames' lists (depth 3) and of `meta`, counts every frame and box of the file, the top-level keys and top-level strings (to recognise other kinds of file). Any chunk boundary. `parseLenientJson` / `replaceNonFinite`: Python's bare `NaN` / `Infinity` become `null`. |
| `read-box.ts` | `readResultBox` — one raw box → `ModelBox3D` or a `BoxProblem` (`not-an-object`, `position`, `size`, `rotation`, `class`, `score`). The values are kept as written (rotation scaled to length 1); a missing / NaN velocity is "none", not a problem. |
| `read-file.ts` | `buildResultFile` — the verdict. Rejected with one of nine `RejectReason`s (`empty`, `not-json`, `own-file`, `incomplete`, `no-results`, `results-not-map`, `no-frames`, `no-known-frame`, `no-readable-box`) and a sentence (`describeRejection`), or accepted with `ResultFileSummary` (frames in file / used / skipped / unreadable / not covered, boxes read / left out by reason, score range, classes, per-scene coverage, the `use_*` inputs, `synthetic`). `readResultStream` runs the three steps over a stream. |
| `classes.ts` | `DETECTION_CLASSES` (ten, benchmark order), `DETECTION_CLASS_CHIPS` (chip order), `detectionClassOfLabel` (this app's label class → detection class, or `null` for the nine categories the task leaves out). A test checks it against the parser's `CATEGORY_MAP`. |
| `label-classes.ts` | `selectLabelIdsOfClasses` — which labels a set of detection-class chips keeps. |
| `place.ts` | `placeModelBoxes(boxes, frame)` — through `boxInFrame` with `frame.egoPose`, i.e. the same function and pose as the frame's labels. |
| `known-frames.ts` | `knownFramesOf` — frame id → scene for every frame of the app; `null` until every scene has settled. |
| `describe.ts` | Wording as data: `describeCoverage`, `describeInputs`, `describeScoreRange`, `describeLeftOut`, `formatFileSize`, `formatReadTime`, `SYNTHETIC_RESULT`, `RESULT_KEPT`. |

**The world frame, not the ego frame.** The design said "boxes in ego coordinates". They are kept
in the frame the file writes them in (global), and each use derives what it needs: drawing takes a
box into the frame on screen with `boxInFrame`; scoring (step B) will measure in the global x-y
plane like the devkit does (`center_distance`, `ego_dist` both use global x, y — an ego frame's
slight pitch would change those distances by a few millimetres at 50 m, enough to move a box
across a class-range limit).

**Drawing (`components/viewer-3d/ModelBoxes.tsx`, `lib/geometry/box-wire.ts`).**
- `boxWireSegments` (12 edges from `boxCornersEgo` / `BOX_EDGES`) → `dashSegments` (every edge
  gets ≥ 2 dashes and starts and ends on one, so all eight corners are vertices) → ONE
  `LineSegments` named `model-boxes`, colour per vertex.
- The selected and the hovered box are drawn again, over the same dashes, in a second object
  (`model-boxes-highlight`) that exists only while there is one.
- Click targets: ONE `InstancedMesh` (a unit cube per box, scaled and turned), `visible = false`.
  `instanceId` → the box. Hover sets the cursor and shows the name tag `model · <class> NN%`.
- Draw calls (production build, measured by `assets/F10/checks/a.js`): frame 19 of scene-0916
  74 → **75** with 50 or with all 145 boxes, **76** with one selected; 1440×900 41 → 42 → 43.
  Off: 41 / 42, the same canvas, no object of the model boxes in the scene.
- Model boxes do not tween during playback (nothing links a box of one frame to the next); the
  labels do, as before.

**The page (`app/page.tsx`).** One new question — `showing3D` — next to `evaluating`:
- `useDetectionResults` and `useModelBoxesOnScreen` are called ABOVE the early return.
- While `showing3D`: the 2D evaluation is not computed (`evaluation`, `scenesEvaluation` → `null`),
  `Report`, `Sample check` and the IoU choice are not rendered, the sample check and the report
  cannot be on screen, the photo shows the labels as in Review.
- `applyModelFilters`: switching the model on screen (menu, upload accepted, remove) resets the
  class filter and puts the score at that model's resting value (0.30 for 3D results, 0.25 for
  the 2D model). `handleSelectMode` drops the class filter when Evaluate is entered or left while
  the 3D results are the active model — chips of one vocabulary must not filter by the other.
- `predictions` (the 2D set) is not touched. No store was added; nothing is written to
  `localStorage` (checked: no new key).

**The header.** `EvaluationHeadline` takes `model?: ReactNode` in place of its name chip and shows
it in every state (also while the 2D predictions are loading or failed). The chip's TEXT is still
`yolov8n` (the caret is an SVG), so the bar still reads `yolov8n This scene Precision 77% Recall 68%`.

### Step B — scoring (2026-11-30)

The uploaded boxes are compared with the labels by the nuScenes detection benchmark's rules, and
every pane shows the result. Two halves, kept apart on purpose:

```
lib/detection3d/        knows NO dataset — it is handed ONE rule table (ScoringRules) and frames
   rules.ts     ScoringRules, ScoringLabel, ScoringFrame, centerGroundDistance
   quat.ts      unitQuat · conjugate · rotateVec · yawOf · angleDiff · pointInBox
   prepare.ts   prepareFrame       what the rules leave out BEFORE matching (class → range → points → region)
   match.ts     matchClass · matchFrames · matchFramesInSteps (a generator: one class at one distance per step)
   metrics.ts   interp · cumulativeMean · accumulate · averagePrecision · meanError · scoreMatching
   outcomes.ts  frameOutcomes · countsByFrame · countOutcomes   (found / missed / false alarm at ONE distance and ONE minimum score)
   rows.ts      resultRows · filterRows · countRows · rowOfSelection · describeRow   (the list, and one sentence per row)

lib/nuscenes/results/   everything that IS nuScenes
   rules.ts          NUSCENES_DETECTION_RULES (the table), NUSCENES_ERROR_NAMES (ATE … AAE), NUSCENES_COMBINED_SCORE = 'NDS'
   scoring-input.ts  scoringFramesOf(scenes, results) — this app's frames in the scorer's terms; labelVelocity
   photo.ts          frameWithModelBox — the selected model box as a projected 3D box in every camera that sees it
```

**The rule table (`ScoringRules`).** `classes` (ten), `classRange` (m, per class), `distance(label,
box)` (centre distance over the ground), `matchThresholds` (0.5 / 1 / 2 / 4 m), `errorThreshold`
(2 m: the errors are measured on the pairs matched within it), `minRecall` / `minPrecision` (0.1),
`dropLabelsWithoutPoints`, `regionExcludedClasses` (bicycle, motorcycle — inside a bike rack),
`errors` + `errorsNotScored` (cone: no heading / velocity / attribute; barrier: no velocity /
attribute), `headingPeriod` (barrier: π), `meanApWeight` (5), `maxBoxesPerFrame` (500). The
values were read from the devkit's `detection_cvpr_2019.json` and code; `scoring.test.ts` locks them.

**What is computed when** (`components/detection-results/useDetectionScoring.ts`):

| What | When | Cost (Megvii, 162 frames, Node) |
|---|---|---|
| `scoringFramesOf` — labels back to the global frame, the car's position at LiDAR time, points = LiDAR + radar, label velocity from the neighbouring frames, racks as regions | once per file | 25 ms |
| the matching — every class at every distance, all frames | once per file, **in 8 ms slices** (`matchFramesInSteps` driven by `setTimeout`) | 140 ms |
| `scoreMatching` — AP, mAP, the five errors, NDS, for the file and for the scene on screen | once per file / per scene | 21 ms |
| `countsByFrame` — found / missed / false alarm | on every step of MIN SCORE or MATCH WITHIN | 0.9 ms |

- The counts are READ OFF the all-score matching, not matched again: the benchmark matches in
  score order, so the boxes at or above a score are a prefix of that order, and a box below it
  that holds a label is reported as `missed { below }` ("a model box is within 2 m, but scores
  0.22"). MIN SCORE and MATCH WITHIN therefore move the counts and the colours and never AP, mAP,
  the errors or NDS — which use every score in the file and all four distances.
- While the matching is not there yet the hook returns `null`: the bar says `scoring…`, the list
  `Comparing the file with the labels…`. Done in one go on the page's thread it was a 0.2 s
  standstill right after an upload; in slices the longest gap between two frames is 17 ms.
- **mAP is the official one**: the mean over all ten classes, a class with no scored label counting
  0. The mean over the labelled classes is shown next to it as the secondary number
  (`meanApLabelled`, `labelledClasses`), and the panel names the classes that count as 0.
- A FALSE ALARM of a class with no label in the scope is still a false alarm (24 such
  `construction_vehicle` boxes at ≥ 0.30 in the four validation scenes): see Edge_F#10 Case 8.

**One selection.** A found label and the model box that found it are ONE row whose id is the
label's id; a false alarm or a model box the rules leave out is a row of its own with its `det3d:`
id. `rowOfSelection` maps the single `selectedObjectId` (a label id or a model box id) to its row,
so clicking either box of a pair in the 3D view selects the same row. `Viewer3D` gets
`selectedId` (the label of the row) and `selectedModelBoxId` (its model box): both are highlighted.

**The screen while `showing3D`.**
- 3D view: labels solid, model boxes dashed, both in OUTCOME colours (`OUTCOME_COLOR` of
  `lib/evaluation`: found green, missed rose, false alarm amber, not scored grey) — `boxColors =
  scoring.labelColors`, `modelBoxes = scoring.viewBoxes`. Still one `LineSegments`: draw calls
  74 → 75 → 76 as in step A. Legend `data-part="scored-legend"`.
- List `ResultList3D`: missed → false alarms → found → not scored; "Show only" chips; J / K.
- Filter bar: MIN SCORE, `MatchChoice` (`MATCH WITHIN 0.5 | 1 | 2 | 4 m`), the ten class chips
  (they narrow the list and the view, never the scores — the panel then says `all classes — not
  filtered` in amber).
- Panel `DetectionResultsPanel`: the selected result and its one sentence (`describeRow`), the
  conditions line (`file · 3D boxes · score ≥ … · centre < … m`), this scene's precision / recall
  / mAP / NDS with the counts behind them, the frame's four counts, AP and errors per class, one
  row per scene, the file's facts.
- Top bar: `3D <file> This scene Precision NN% Recall NN%`; timeline: labels missed per frame;
  scene list: recall per scene.
- Photo: the labels as in Review, plus the SELECTED model box projected (`frameWithModelBox` →
  `photoFrame`), and the camera goes to one that sees it.

**Unchanged.** `lib/evaluation` and `predictions` (the 2D evaluation) are not touched, no store
was added, nothing is written to `localStorage` / `sessionStorage`, no export or stored format
changed. `Frame.timestamp?` is new in `lib/types` (the parser carries the prepped file's value;
`labelVelocity` needs it).

**Checked against** a reference calculation that shares no code with the app
(`assets/F10/checks/reference_eval2.js`, reads the ORIGINAL nuScenes tables): labels and boxes
kept, the counts at 0.30 and 0.10, AP per class, mAP, the five errors and NDS are equal for the
file, for each scene and for the shipped synthetic file (`b.js`, `scoring.test.ts`). Not
compared with the devkit itself: the user decided not to install it (2026-11-30).

**Not there yet (step C):** the confirm dialog (a file is used as soon as it is accepted; a
rejected one is shown in the menu), `val` / `train` marks, `Download sample results`, README.
(Step C added them — next section. Where step A's and step B's text above says a file "becomes
active when it is accepted" or names the menu's alert, step C replaced that.)

### Step C — the way in and its edges (2026-11-30)

A file that was read is no longer used at once. Reading ends in an ANSWER the user gives:

```
<input type=file> (ModelMenu)
   ▼
useDetectionResults      reading … → Worker → outcome
   ├─ accepted → `candidate` (LoadedResults; NOTHING on screen changes)
   │                 ▼
   │           ResultFileDialogs  "Use these 3D results?"   ← describeResultFile(candidate, splitOf, inUse)
   │                 ├─ Use these results → confirm(): candidate → loaded, active, onAccepted (filters)
   │                 └─ Cancel / Escape / click beside → cancel(): candidate forgotten, `loaded` untouched
   └─ rejected → `upload: { status: 'rejected', message }`
                     ▼
               ResultFileDialogs  "This file cannot be used"  ← message + describeAccepted(sceneCount)
```

**`lib/nuscenes/results/` (new in step C).**

| File | What |
|---|---|
| `dialog-text.ts` | Wording as data. `describeResultFile` → `ResultDialogModel` (title, file line, what kind of file, the rows `Frames in the file / Used / Skipped / Not covered / [Unreadable] / Boxes read / [Left out]`, the notices, what it replaces, where it lives). Notices in a fixed order: `synthetic` · `partial` · `box-limit` · `score-range` · `scope` (the split sentence + "the numbers compare this file with this app's labels … not a statement about the model"). `describeSplits`, `describeBoxLimit`, `describeScoreOutliers`, `describePartialRead` are also used by the panel — the SAME sentence in both places. `describeAccepted(sceneCount)`, `REJECTED_TITLE`, `SPLIT_TEXT`, `SceneSplit`, `SplitOf`. |
| `limits.ts` | `NUSCENES_MAX_BOXES_PER_FRAME = 500` (devkit `max_boxes_per_sample`; `rules.ts` takes it from here) and `NUSCENES_SCORE_RANGE = [0, 1]`. A file of their own: the reader runs in the Worker and must not import the rule table (and through it the scorer). |
| `sample.ts` | `SAMPLE_RESULT_FILE` — path, name and size of the shipped practice file; a test compares the size with the file. |

`ResultFileSummary` gained `boxLimit`, `framesOverBoxLimit` and `scoresOutOfRange`.
`createResultScanner(wanted, { boxLimit })` counts the frames over the limit over the WHOLE file
(the devkit checks every frame; the reader only sees the app's) — the scanner is handed the limit
and knows no format's own.

**Two limits where this app does NOT do what the devkit does (the user's decisions).**

| | nuscenes-devkit | here |
|---|---|---|
| A frame with more than 500 boxes | refuses the whole file | accepted; the dialog and the panel say `N frames of the file hold more than 500 boxes (the most: M). The benchmark's own tool … refuses such a file; here it is read and scored as it is.` Nothing is cut at 500. |
| `detection_score` outside 0 … 1 | not checked | accepted; warned with the count and the file's range; **the MIN SCORE slider runs over the file's range** |

The slider's ends are `scoreSliderRange(scoreMin, scoreMax)` (`lib/detection3d/select`): 0 … 1
with the low end raised to the file's lowest score, widened to the file's own range when a score
leaves 0 … 1. The value itself is the store's `confidenceThreshold`; the page passes the range as
`bounds` (see "Store Validation Rules"). A value outside 0 … 1 cannot outlive the screen that
allows it: every change of mode or of model sets the threshold again.

**The dataset split of a scene.** `SceneInfo.split` (`'train' | 'val' | null`, from `scenes.json`
— data, never a list in the code) reaches four places:
- the dialog's `scope` notice (`describeSplits`): `info` for validation scenes only, `warn` as
  soon as a training scene is covered. The sentence is conditional — "a model trained on that
  split has seen those scenes" — because a result file names no model and no training set;
- the panel's scene table: a `val` / `train` mark on every row (`SceneResult.split`);
- **totals per split**: `DetectionScoring.splits` holds, per split, the scenes covered, the counts
  and the scores — computed only when a scene of the training split is covered (otherwise `[]` and
  the panel shows the one total). `scoreMatching(matching, ids)` over the frames of the split's
  covered scenes, once per file; the counts on every slider step, like every other count;
- the scene list: `ScenePicker` takes `mark?: (scene) => SceneMark | null` (it does not know what
  the mark means); the page passes the split only while `showing3D`.

**Components.**
- `ResultFileDialogs` (`components/detection-results`): both dialogs, presentation only. While one
  is open the keyboard is its own: Escape closes it and goes no further, no key reaches the
  window-level shortcuts, **Tab and Shift+Tab move between its buttons only**. After a dialog is
  closed WITH THE POINTER an invisible layer (`data-part="click-shield"`) takes clicks for 0.4 s:
  the second click of a double click would otherwise land on whatever was behind the button (the
  3D view). Rendered by the page in every state (also the loading / error one), outside the menu.
- `ModelMenu`: no rejection inside it any more; `Download sample results` (`<a download>`, tagged
  `SYNTHETIC`); a line with the address of the public result files (text, not a link). The menu's
  left edge is measured when it opens and kept inside the window (`MENU_WIDTH = 330`), and it
  closes on a resize.
- `DetectionResultsPanel`: the split marks, `Totals` (one total, or one set per split — a name
  and its number are one unbreakable piece, with real spaces between the pieces), the split
  sentence, and — under "File" — the sentences for a partly read file, the box limit and the
  score range, for as long as the file is on screen.

**Unchanged.** `lib/evaluation` and `predictions`, the scorer's maths (`lib/detection3d` got only
`scoreSliderRange`), the 3D canvas and its draw calls (41 / 42 without results, +1, +2), the
stored and the exported formats; nothing is written to `localStorage` / `sessionStorage`. The
viewer store's action `setConfidenceThreshold` has one more optional argument (not persisted).

**Not done.** Step D — remembering an uploaded result across a reload (IndexedDB) — was decided
against (2026-11-30): an upload lives in the tab's memory, and the dialog, the menu and the panel
say so.

<!-- KO (move to a localized file)
## 3D 탐지 결과 (F10) — 현재: 단계 0(데이터), A(읽기와 보기), B(채점), C(입구와 경계) (2026-11-30)

결과 파일을 올리면 읽고 그리고, 단계 B부터 라벨과 견주어 **채점한다**(아래 단계 A의 글은 쓴 그대로 둔다: "채점하지 않는다"와 `ModelBoxList`는 단계 B가 바꿨다). 설계: `docs/plan-feature/F10_3d_detection_results.md`
(6장. 맨 위의 "승인 기록"이 본문보다 우선한다). 아래는 먼저 단계 0의 데이터, 이어서 단계 A의 구조다.

**준비된 형식 1.4**(`scripts/prep_nuscenes.py`. 새 필드는 모두 선택이라 1.3 파일도 읽힌다):
- `annotation.numRadarPts` → `Detection3D.annotation.radarPoints`: 벤치마크는 LiDAR 점 + 레이더 점이 0일 때만 라벨을 뺀다.
- `annotation.attribute`(글자 또는 null) → `Detection3D.annotation.attribute`(null이면 없음): 속성 오차(AAE).
- `frame.lidar.egoPose` → `Frame.lidarEgoPose`: 벤치마크는 **LiDAR 순간**의 차에서 박스까지의 거리를 잰다. `Frame.egoPose`는 앞 카메라의
  순간이다(가운데 값 0.18m, 최대 0.54m 차이).
- `scenes.json`의 `scene.split`(`"train"` / `"val"`) → `SceneInfo.split`(없거나 모르는 값이면 `null`): 학습용 묶음의 장면은 올린 모델이 이미
  봤을 수 있다. **데이터**의 성질이고 코드의 상수가 아니다.

- 파서는 새 필드를 F4의 필드처럼 다룬다: 타입이 틀린 값은 그 필드만 빠지고 박스와 프레임은 유효하다. 경고도 없다.
- `public/sample-data/nuscenes/sample-results/synthetic_3d_results.json`: `scripts/make_sample_results.py`가 **라벨에서** 만든 nuScenes 탐지
  형식의 결과 파일(위치·크기·방향을 흔들고, 일부를 빼고, 헛것을 더함. 난수 씨앗 고정). 모델의 출력이 아니다. `meta.synthetic`이 `true`이고
  앱은 이것을 보이는 모든 곳에서 그렇게 말해야 한다.
- 단계 A부터 지킬 것(설계에서): 채점 계산은 nuScenes를 모른다 / 결과 파일의 nuScenes 전용 코드는 `lib/nuscenes/results/` 한 곳 / 새 갈림은
  "nuScenes인가"가 아니라 "3D 결과가 있는가" / 2D 평가(`lib/evaluation`, `predictions`)는 건드리지 않는다 / 모델 박스는 three.js 물체 **하나**
  (그리기 호출 +1), 결과를 쓰지 않으면 장면에 아무것도 더하지 않는다 / 결과 파일은 Web Worker에서 흘려 읽는다.

### 단계 A — 결과 파일을 읽고 그리기 (2026-11-30)

- **흐름.** 맨 위 줄의 모델 칩(`ModelMenu`)에서 파일을 고른다 → `useDetectionResults`가 앱의 프레임 목록(`knownFrames`)을 기다렸다가 Worker를
  띄운다 → `result-file.worker.ts`(따로 묶인 7.8KB 조각, three.js 없음)가 `file.stream()`을 `readResultStream`에 흘려 넣고 진행률을 알린다 →
  `createResultScanner`(바이트 → 앱이 가진 프레임의 목록과 `meta`, 그리고 센 것) → `readResultBox`(박스 하나 → `ModelBox3D` 또는 틀린 곳) →
  `buildResultFile`(받음: 결과 + 요약 / 거절: 이유와 문장) → 페이지의 `showing3D` → `useModelBoxesOnScreen`(점수·클래스로 거르기, 자리에 놓기,
  고른 박스, 타임라인 배지) → `Viewer3D`의 `modelBoxes` → `ModelBoxes`(점선 `LineSegments` 하나), `ModelBoxList`, `DetectionResultsPanel`.
- **데이터셋을 아는 곳과 모르는 곳.** `lib/detection3d/`는 데이터셋을 모른다: `ModelBox3D`(전역 좌표의 중심 / [폭, 길이, 높이] / [w, x, y, z],
  클래스, 점수, 속도, 속성), ID 규칙(`det3d:<프레임>:<파일에서의 순서>`. 라벨의 ID와도 `pred:`와도 겹치지 않는다), 선택자(`selectModelBoxes`,
  `countModelBoxes`, `scoreSliderFloor`(단계 C부터 `scoreSliderRange`), `DEFAULT_MIN_SCORE_3D = 0.3`). nuScenes **형식**에 관한 것은 전부 `lib/nuscenes/results/`다:
  `scanner`(바이트를 한 번 훑으며 괄호 깊이와 "문자열 안인가"만 따라간다. 토막이 어디서 끊겨도 된다. Python의 `NaN` / `Infinity`는 `null`로),
  `read-box`(틀린 곳 여섯 가지: `not-an-object`, `position`, `size`, `rotation`, `class`, `score`. 속도가 없거나 NaN인 것은 문제가 아니라
  "없음"), `read-file`(거절 사유 아홉 가지와 문장, 받을 때의 요약, 스트림으로 읽기), `classes`(탐지 클래스 10개, 칩의 순서, 라벨 클래스 →
  탐지 클래스. 파서의 `CATEGORY_MAP`과 테스트로 묶여 있다), `label-classes`(칩이 남기는 라벨), `place`(라벨을 놓는 바로 그 함수
  `boxInFrame`과 같은 차 위치 `frame.egoPose`로 놓는다), `known-frames`(모든 장면이 도착하거나 실패할 때까지 `null`), `describe`(문장).
- **차 기준이 아니라 전역 좌표로 들고 있다.** 설계는 "차 기준 좌표의 박스"라고 했다. 파일이 적은 좌표(전역) 그대로 들고, 쓰는 곳이 필요한 것을
  만든다: 그릴 때는 `boxInFrame`으로 화면의 프레임에 옮기고, 채점(단계 B)은 devkit처럼 전역 x-y 평면에서 잰다(`center_distance`와 `ego_dist`가
  모두 전역 x, y를 쓴다. 차 기준 좌표는 차가 조금 기울어 있어서 50m에서 그 거리가 몇 mm 달라지고, 클래스별 거리의 경계를 넘나들 수 있다).
- **그리기.** `boxWireSegments`(모서리 12개) → `dashSegments`(모서리마다 토막 2개 이상, 토막으로 시작해 토막으로 끝난다: 꼭짓점 8개가 모두
  정점이다) → `model-boxes`라는 이름의 `LineSegments` **하나**(색은 정점마다). 고른 박스와 마우스를 올린 박스는 같은 토막 위에 두 번째 물체
  (`model-boxes-highlight`)로 다시 그린다(있을 때만). 누르기용은 `InstancedMesh` **하나**(`visible = false`, `instanceId` → 박스). 그리기 호출
  (배포용 빌드, `assets/F10/checks/a.js`로 잼): scene-0916의 19번 프레임 74 → **75**(박스 50개든 145개든), 하나를 고르면 **76**. 1440×900은
  41 → 42 → 43. 끄면 41 / 42, 같은 캔버스, 장면에 모델 박스의 물체가 없다. 모델 박스는 재생 중에 미끄러지지 않는다(프레임 사이를 잇는 것이 없다).
- **페이지.** `evaluating` 옆에 새 물음 하나 `showing3D`. `useDetectionResults`와 `useModelBoxesOnScreen`은 일찍 끝나는 줄 **위**에서 부른다.
  `showing3D`인 동안: 2D 채점을 계산하지 않고(`evaluation`, `scenesEvaluation`은 `null`), `Report` · `Sample check` · IoU 고르기를 그리지 않으며,
  사진은 Review처럼 라벨을 보인다. `applyModelFilters`: 화면의 모델이 바뀌면(메뉴, 올린 파일이 받아들여짐, 지우기) 클래스 필터를 비우고 점수를
  그 모델의 기본값(3D 0.30, 2D 0.25)으로 둔다. `handleSelectMode`: 3D 결과가 화면의 모델인 채로 Evaluate에 들어가거나 나올 때 클래스 필터를
  비운다(한쪽 낱말의 칩이 다른 쪽을 거르면 안 된다). `predictions`(2D)는 건드리지 않았다. store를 더하지 않았고 `localStorage`에 쓰지 않는다
  (새 키가 없는 것을 확인했다).
- **맨 위 줄.** `EvaluationHeadline`이 이름 칩 자리에 `model?: ReactNode`를 받아 모든 상태에서 보인다(2D 예측이 로딩 중이거나 실패해도). 칩의
  **글자**는 그대로 `yolov8n`이다(세모는 SVG): 맨 위 줄은 여전히 `yolov8n This scene Precision 77% Recall 68%`로 읽힌다.
### 단계 B — 채점 (2026-11-30)

올린 박스를 nuScenes 탐지 벤치마크의 규칙으로 라벨과 견주고, 모든 칸이 그 결과를 보인다. 일부러 둘로 나눠 두었다.

- **`lib/detection3d/`는 데이터셋을 모른다.** 규칙표(`ScoringRules`) 하나와 프레임을 건네받는다. `rules.ts`(규칙표와 입력의 모양),
  `quat.ts`(쿼터니언 계산), `prepare.ts`(짝짓기 전에 규칙이 빼는 것: 클래스 → 거리 → 점 → 구역), `match.ts`(짝짓기. `matchFramesInSteps`는
  한 클래스의 한 거리마다 멈추는 제너레이터), `metrics.ts`(AP, mAP, 오차 다섯, 합친 점수), `outcomes.ts`(거리 하나와 최소 점수 하나에서의
  찾음 / 놓침 / 잘못 찾음), `rows.ts`(목록의 줄과 줄마다 한 문장).
- **`lib/nuscenes/results/`가 nuScenes인 것 전부다.** `rules.ts`(규칙표의 값, 오차의 이름 ATE … AAE, 합친 점수의 이름 `NDS`),
  `scoring-input.ts`(`scoringFramesOf`: 앱의 프레임을 채점기의 말로. `labelVelocity`), `photo.ts`(`frameWithModelBox`: 고른 모델 박스를
  그것이 보이는 카메라마다 투영한 3D 박스로).
- **규칙표의 값**은 devkit의 `detection_cvpr_2019.json`과 코드에서 읽었고 `scoring.test.ts`가 잠근다: 클래스 10개, 클래스별 거리, 지면 위의
  중심 거리, 짝짓는 거리 0.5 / 1 / 2 / 4m, 오차를 재는 거리 2m, 최소 재현율·정밀도 0.1, 점 0개인 라벨 빼기, 거치대 안의 자전거·오토바이
  빼기, 클래스별로 재지 않는 오차(콘: 방향·속도·속성, 방호벽: 속도·속성), 방호벽의 방향 주기 π, mAP의 무게 5, 프레임당 박스 500개.
- **언제 무엇을 계산하는가**(`useDetectionScoring`. Megvii 162프레임, Node에서 잰 값): `scoringFramesOf` 파일마다 한 번 25ms / 짝짓기
  파일마다 한 번 140ms를 **8ms 토막으로**(`setTimeout`) / `scoreMatching` 파일·장면마다 21ms / `countsByFrame`은 MIN SCORE나 MATCH
  WITHIN을 움직일 때마다 0.9ms.
- **수는 모든 점수의 짝짓기에서 읽는다(다시 짝짓지 않는다).** 벤치마크가 점수 순으로 짝지으므로, 어떤 점수 이상의 박스는 그 순서의 앞부분이다.
  그 점수 아래의 박스가 라벨을 잡고 있으면 `missed { below }`로 알린다("2m 안에 모델 박스가 있지만 점수가 0.22"). 그래서 MIN SCORE와
  MATCH WITHIN은 수와 색만 움직이고 AP, mAP, 오차, NDS는 움직이지 않는다(이것들은 파일의 모든 점수와 네 거리를 다 쓴다).
- 짝짓기가 끝나기 전에는 훅이 `null`을 돌려준다: 맨 위 줄 `scoring…`, 목록 `Comparing the file with the labels…`. 한 번에 하면 올린 직후
  화면이 0.2초 멈췄고, 토막으로 나누니 화면 사이의 가장 긴 간격이 17ms다.
- **mAP는 공식 방식이다**: 10개 클래스 전체의 평균, 채점되는 라벨이 없는 클래스는 0. 라벨이 있는 클래스만의 평균은 옆에 보조 숫자로 두고,
  0으로 세는 클래스의 이름을 패널이 적는다.
- 라벨이 없는 클래스의 잘못 찾음도 잘못 찾음이다(네 검증 장면에서 0.30 이상의 `construction_vehicle` 박스 24개): Edge_F#10 Case 8.
- **선택은 하나.** 찾은 라벨과 그것을 찾은 모델 박스는 **한 줄**이고 그 줄의 ID는 라벨의 ID다. 잘못 찾음과 규칙이 뺀 모델 박스는 `det3d:` ID를
  가진 자기 줄이다. `rowOfSelection`이 `selectedObjectId` 하나(라벨 ID든 모델 박스 ID든)를 줄로 바꾸므로 3D 화면에서 짝의 어느 박스를 눌러도
  같은 줄이 골라진다. `Viewer3D`는 `selectedId`(줄의 라벨)와 `selectedModelBoxId`(줄의 모델 박스)를 받아 둘 다 강조한다.
- **화면(`showing3D`일 때).** 3D 화면: 라벨은 실선, 모델 박스는 점선, 색은 둘 다 결과 색(찾음 초록, 놓침 장미, 잘못 찾음 호박, 채점 안 함
  회색). 여전히 `LineSegments` 하나라 그리기 호출은 단계 A처럼 74 → 75 → 76. 목록 `ResultList3D`: 놓침 → 잘못 찾음 → 찾음 → 채점 안 함,
  "Show only" 칩, J / K. 필터 줄: MIN SCORE, `MATCH WITHIN 0.5 | 1 | 2 | 4 m`, 클래스 칩 10개(목록과 화면만 좁히고 점수는 좁히지 않는다.
  그때 패널이 호박색으로 `all classes — not filtered`라고 적는다). 패널: 고른 결과와 한 문장, 조건 줄, 이 장면의 정밀도 / 재현율 / mAP /
  NDS와 그 뒤의 수, 프레임의 네 수, 클래스별 AP와 오차, 장면마다 한 줄, 파일의 사실. 맨 위 줄 `3D <파일> This scene Precision NN% Recall NN%`,
  타임라인은 프레임마다 놓친 라벨 수, 장면 목록은 장면별 재현율. 사진: Review처럼 라벨, 그리고 **고른** 모델 박스의 투영(카메라가 그것이
  보이는 쪽으로 간다).
- **그대로인 것.** `lib/evaluation`과 `predictions`(2D 평가)는 건드리지 않았다. 스토어를 더하지 않았고 `localStorage` / `sessionStorage`에
  쓰지 않으며, 내보내기 형식과 저장 형식이 바뀌지 않았다. `lib/types`의 `Frame.timestamp?`가 새로 생겼다(`labelVelocity`가 쓴다).
- **대조한 것.** 앱과 코드를 나누지 않는 참조 계산(`assets/F10/checks/reference_eval2.js`. nuScenes의 **원본 표**를 읽는다)과 남긴 라벨·박스의
  수, 0.30과 0.10에서의 수, 클래스별 AP, mAP, 오차 다섯, NDS가 파일 전체·장면별·실려 있는 연습용 파일에서 같다(`b.js`, `scoring.test.ts`).
  devkit 자체와는 대조하지 않았다: 사용자가 설치하지 않기로 했다(2026-11-30).
- **아직 없는 것(단계 C).** 확인 창(지금은 받아들여지면 바로 쓰고, 거절된 파일은 메뉴에 보인다), `val` / `train` 표시,
  `Download sample results`, README. (단계 C가 더했다: 아래. 위의 단계 A · B 글에서 "받아들여지면 바로 쓴다"와 메뉴의 알림은 단계 C가 바꿨다.)

### 단계 C — 입구와 경계 (2026-11-30)

읽은 파일을 바로 쓰지 않는다. 읽기는 사용자의 **답**으로 끝난다.

- **흐름.** 파일 고르기(`ModelMenu`) → `useDetectionResults`가 Worker로 읽음 → 쓸 수 있으면 `candidate`(화면은 그대로) → `ResultFileDialogs`가
  "Use these 3D results?"(`describeResultFile`)를 물음 → `Use these results`면 `confirm()`(후보가 `loaded`가 되고 화면에 올라가며 필터를 맞춤),
  Cancel / Esc / 창 옆 누르기면 `cancel()`(후보를 잊고 `loaded`는 그대로). 쓸 수 없으면 `upload: rejected` → 같은 컴포넌트의
  "This file cannot be used"(이유 + `describeAccepted`).
- **`lib/nuscenes/results/`에 새로 생긴 것.** `dialog-text.ts`(문장은 데이터로: 창의 줄 `Frames in the file / Used / Skipped / Not covered /
  [Unreadable] / Boxes read / [Left out]`, 정해진 순서의 알림 `synthetic` · `partial` · `box-limit` · `score-range` · `scope`. 패널도 **같은
  문장**을 쓴다), `limits.ts`(`NUSCENES_MAX_BOXES_PER_FRAME = 500`, `NUSCENES_SCORE_RANGE = [0, 1]`. Worker가 규칙표와 채점기를 끌어오지 않도록
  따로 둔 파일), `sample.ts`(실려 있는 연습용 파일의 자리, 이름, 크기. 테스트가 크기를 파일과 견준다).
- `ResultFileSummary`에 `boxLimit`, `framesOverBoxLimit`, `scoresOutOfRange`가 늘었다. 한도를 넘는 프레임은 스캐너가 **파일 전체에서** 센다
  (`createResultScanner(wanted, { boxLimit })`. devkit은 모든 프레임을 검사하고, 읽는 함수는 앱의 프레임만 본다). 스캐너는 한도를 건네받을 뿐이다.
- **devkit과 다르게 하는 경계 둘(사용자의 결정).** 한 프레임에 박스 500개 초과: devkit은 파일을 통째로 거절한다. 여기서는 받고, 창과 패널이
  그렇게 말한다(500에서 자르지 않는다). 점수가 0 ~ 1 밖: devkit은 검사하지 않는다. 여기서는 받고, 수와 파일의 범위를 경고하고, **MIN SCORE
  슬라이더가 파일의 범위로 움직인다**(`scoreSliderRange`). 값은 store의 `confidenceThreshold`이고 페이지가 그 범위를 `bounds`로 건넨다("Store
  Validation Rules"). 0 ~ 1 밖의 값은 그것을 허락한 화면을 벗어나 남지 않는다: 모드나 모델이 바뀔 때마다 기준값을 다시 놓는다.
- **장면의 묶음.** `SceneInfo.split`(`scenes.json`의 데이터. 코드의 목록이 아니다)이 네 곳에 간다: 창의 `scope` 알림(검증용만이면 `info`,
  학습용 장면이 하나라도 있으면 `warn`. 문장은 조건문이다: "그 묶음으로 학습한 모델은 그 장면을 봤다". 결과 파일에는 모델도 학습 데이터도 적혀
  있지 않다) / 패널의 장면 표 줄마다 `val` / `train` / **묶음별 합계** `DetectionScoring.splits`(학습용 장면이 들어 있을 때만 계산한다. 아니면
  `[]`이고 패널은 합계 한 줄을 보인다) / 장면 목록(`ScenePicker`의 `mark`. 페이지가 `showing3D`일 때만 건넨다).
- **컴포넌트.** `ResultFileDialogs`: 두 창. 열려 있는 동안 키보드는 창의 것이다(Esc는 창만 닫고 밖으로 가지 않으며, **Tab과 Shift+Tab은 창의
  버튼 사이만** 오간다). **포인터로** 창을 닫은 뒤 0.4초 동안 보이지 않는 막(`click-shield`)이 클릭을 받는다: 더블 클릭의 두 번째 클릭이 버튼 뒤에
  있던 3D 화면에 떨어지지 않게. `ModelMenu`: 거절 알림이 없어졌고, `Download sample results`와 공개된 결과 파일의 주소(글자)가 생겼으며, 열 때
  왼쪽 끝을 재서 창 안에 둔다. `DetectionResultsPanel`: 묶음 표시, `Totals`(이름과 숫자는 끊기지 않는 한 조각이고 조각 사이는 진짜 띄어쓰기다),
  묶음 문장, File 칸 아래의 경고 문장들.
- **바뀌지 않은 것.** `lib/evaluation`과 `predictions`, 채점기의 계산(`lib/detection3d`에는 `scoreSliderRange`만 더했다), 3D 캔버스와 그리기
  호출(결과가 없으면 41 / 42, +1, +2), 저장 형식과 내보내기 형식. `localStorage` / `sessionStorage`에 쓰지 않는다. viewer store의
  `setConfidenceThreshold`에 선택 인자가 하나 늘었다(저장되지 않는 store다).
- **하지 않은 것.** 단계 D(새로 고친 뒤에도 올린 결과를 기억하기, IndexedDB)는 하지 않기로 했다(2026-11-30). 올린 것은 탭의 메모리에 있고 창,
  메뉴, 패널이 그렇게 말한다.
-->

## The short panel, the car's marker, moments (2026-11-30) — current

The third round of usage-finding fixes (#16, #29, #5, #38, #42; `post-mvp-checklist.md` → "Usage
findings fixed — third round"). No new store, no stored value, no export field. What it added:

### The details panel on a short window

At 1536×700 the right column is 508 px: photo 225, thumbnails 35, two 8 px gaps, **details panel
232**. A panel is a 32 px title row, a PINNED part and a SCROLLING part (`flex-1 min-h-0
overflow-y-auto`). Three things now keep the scrolling part usable:

| What | Where | Effect at 1536×700 |
|---|---|---|
| The photo can be folded away | `WorkspaceShell` (`photoHidden`, `onTogglePhoto`), page state `photoHidden` | panel 232 → 465 px; scrolling part: Review 97 → 330, Evaluate 111 → 344, 3D results 89 → 322 |
| Reject reasons and note scroll | `ReviewReasons` (in `ReviewControls.tsx`) passed as `AnalyticsPanel`'s `bodyFirst` | a rejected box: scrolling part 0 → 97 px |
| The "Selected" facts in short rows; no "Confidence" row or block on measured data | `SelectedObjectInfo`, `AnalyticsPanel` | class, centre, size, 2D box visible without scrolling; content 542 → 374 px |

- **The switch belongs to the workspace, not to a panel.** `WorkspaceShell` puts a `PhotoToggle`
  into `PanelHeaderActionContext` around the details zone only; `PanelHeader` renders whatever the
  context holds at its right end. So the panels that can be in that zone (review, evaluation, 3D results,
  search, box edit — not the sample check, see below) get the same control in the same place
  without a prop, and a panel elsewhere (the lists) gets nothing — its markup is exactly what it was. With an
  action in the row the title keeps its width (`mr-auto shrink-0`) and the panel's own right-hand
  text gives way (those texts carry `truncate`).
- **Folded = not displayed, still mounted** (`lg:hidden` on the camera cell): the photo is not
  loaded again, `Viewer2D` keeps its state, the 3D canvas is only resized by nothing — its cell does
  not change. Wide layout only; when the zones are stacked the switch is not shown and the photo is.
- **`photoHidden` is a view flag of the page** (`useState`, above the early return), like
  `reportOpen`: one value for every mode, not stored (a reload shows the photo).
  **Not in the sample check:** the page passes `photoHidden && !sampleCheckOn` and no `onTogglePhoto`
  there — that screen asks about the photo, so the photo is always shown and the title row keeps
  its full width for "box 1 of 100 · scene … · frame … · F" (cut by 43 px with a switch next to
  it). The flag itself is untouched, so the choice is back on leaving.
- **The switch moves when pressed** (its row jumps by the photo's height), so the second click of a
  double click would land on whatever came under the pointer. For 0.4 s after a mouse press a
  transparent `click-shield` over the window takes it (`PhotoToggle`; Edge_usage-fixes-3 Case 2).
- **`AnalyticsPanel` slots**, top to bottom: `controls` (pinned) → `bodyFirst` → `bodyTop` (the
  practice score) → `SelectedObjectInfo` → histogram (estimated frames only) → class bars.
  `bodyFirstKey` (a string or `null`): when it becomes a new non-null value the scrolling part goes
  to its top — the page passes `<objectId>:<verdict>` for a rejected or unsure box, so the reasons
  are on screen the moment they exist.
- **`SelectedObjectInfo` rows** carry `data-row="<label>"` (Class, Edited, Centre, Size, 2D box,
  Frame, Id; Confidence on estimated frames only). "Centre" is `bbox3D.center` (render axes),
  "Size" is `bbox3D.size` — length, width, height on measured frames. The earlier single row
  "3D bbox c […] · s […]" is gone.

### The car's marker (#5)

`lib/geometry/ego-marker.ts` → `egoMarkerOutline()`: four points of a flat arrow at the origin of
the render frame, tip at −z (forward), 0.02 m above the ground. `components/viewer-3d/EgoMarker`
draws them as ONE `lineLoop` named `ego-marker` (`depthTest` off, `renderOrder` 9 — under the path's
10 / 11), with a geometry built once: the car is the origin of every measured frame, so nothing is
updated per frame. No pointer handler (clicks pass through; a click on it still deselects). Mounted
by `Scene` when `egoMarker` is set, which `Viewer3D` does for `frame.source === 'nuscenes-measured'`
only — an estimated (COCO) scene has no car at its origin. `Viewer3D` writes `EGO_MARKER_LEGEND`
("ego vehicle · a marker, not its size", Rule #6) in its bottom-left corner.

- **The draw-call floor is one higher: 42 at 1440×900, 43 at 1536×700** (the 40-box frame; were 41 /
  42 since F6.5). Every "+N" recorded for the path (+2) and the model boxes (+1, +2) is unchanged.
- A line LOOP, not line segments: code that walks the scene for box wires by `isLineSegments` (the
  check scripts do) does not count it.

### Moments (#42)

`lib/search/moments.ts`, pure:

| Function | Does |
|---|---|
| `foldMoments(sortedHits, gap = 4)` | takes hits in list order; a hit within `gap` frames of the SHOWN frame of an earlier moment of the same scene is folded into it, otherwise it opens a moment. Returns `HitMoment[]` = `{ hit, folded, firstFrame, lastFrame }`. No hit is lost |
| `momentOfFrame(moments, frameId)` | the moment a frame is in, as its shown frame or a folded one |
| `stepMoment(moments, frameId, delta)` | the shown frame of the row `delta` away; a folded frame counts as being on its row; `null` past either end |
| `describeMoments`, `momentsTitle`, `describeFolded` | "36 moments · ±4 frames (~2 s) each", its tooltip, "+8 · #3–11" |

- The page computes `hitMoments` only when the order is by value AND there is a value to order by
  (a first condition that is not day / night); otherwise `null` and the list is one row per hit.
- `ExploreResults` takes `moments`; a row is current when the frame on screen is its shown frame or
  one folded into it. The title ("MATCHES 177"), the top bar and the timeline still count frames.
- The distance is to the moment's shown frame, not to its edge: a moment never reaches further than
  `gap` frames on either side. A hit close to two shown frames goes to the earlier (better) one.
- Locked by tests on the shipped data: "person within 20 m ≥ 5" → 177 frames, 36 moments; "model
  missed ≥ 15" → 135 frames, 30 moments.

### Rules this round adds

- **Pin only what must be reachable at every moment.** Controls needed now and then go first in the
  scrolling part (`bodyFirst`) with a key that scrolls the panel to its top.
- **A control that moves when pressed needs a click shield** (or must not move).
- **A width-dependent layout is measured at the widths BETWEEN the ones it was drawn at**: the
  report's pointer fitted at 1536 and 1024 px and added a line at 1280 px.
- **Measured, not chosen:** `ReviewReasons` paddings (two rows of chips + the note = 93 px, the
  scrolling part of the 1536×700 window = 97 px); the report's pointer is the short form below
  1280 px; the moments line is one line in the 240 px list.

<!-- KO (move to a localized file)
## 좁은 패널, 차 표시, 순간 (2026-11-30) — 현재

찾은 것 고치기의 세 번째(16, 29, 5, 38, 42번). 새 store, 저장되는 값, 내보내기 칸은 없다.

### 세로가 짧은 창의 패널
1536×700에서 오른쪽 칸은 508px다: 사진 225, 썸네일 35, 틈 둘, **패널 232**. 패널은 제목 줄(32px), 고정된 부분, 굴러가는
부분으로 돼 있다. 굴러가는 부분을 살린 것 셋: ① 사진을 접을 수 있다(패널 232 → 465px. Review 97 → 330, Evaluate 111 → 344,
3D 결과 89 → 322px) ② 반려 사유와 메모가 굴러가는 부분의 맨 앞에 있다(반려한 박스 0 → 97px) ③ `SELECTED` 칸을 줄 수가 적게,
실측 데이터에서는 `Confidence` 줄과 칸을 뺐다(내용 542 → 374px).
- **버튼은 패널이 아니라 작업 화면의 것이다.** `WorkspaceShell`이 세부 영역 둘레에만 `PanelHeaderActionContext`로 `PhotoToggle`을
  넣고, `PanelHeader`가 그것을 제목 줄의 오른쪽 끝에 그린다. 그 자리에 올 수 있는 패널 다섯이(표본 검수는 뺀다) prop 없이 같은 버튼을 같은 자리에
  받는다. 다른 곳의 패널(목록)은 전과 똑같다. 표본 검수에는 버튼이 없다(아래).
- **접힘 = 보이지 않을 뿐 그대로 있다**(`lg:hidden`). 사진을 다시 받지 않는다. 넓은 배치에서만: 세로로 쌓이면 버튼이 없고 사진이
  보인다.
- **`photoHidden`은 page의 화면 설정이다**(이른 return 위의 `useState`). 모든 모드에 한 값, 저장하지 않는다. **표본 검수에는 버튼이
  없고 사진이 늘 보인다**(그 화면은 사진에 대해 묻고, 제목 줄에 버튼이 들어갈 자리도 없다: 43px이 잘렸다). 값 자체는 건드리지
  않으므로 나오면 고른 대로 돌아온다.
- **누르면 버튼이 움직인다**(제목 줄이 사진 높이만큼 뛴다). 마우스로 누른 뒤 0.4초 동안 투명한 막(`click-shield`)이 클릭을 받는다.
- **`AnalyticsPanel`의 자리**: `controls`(고정) → `bodyFirst` → `bodyTop`(연습 점수) → `SelectedObjectInfo` → 히스토그램(추정
  프레임만) → 클래스 막대. `bodyFirstKey`가 새 값이 되면 굴러가는 부분이 맨 위로 간다.
- **`SelectedObjectInfo`의 줄**에는 `data-row`가 있다(Class, Edited, Centre, Size, 2D box, Frame, Id). 예전의 한 줄
  `3D bbox c […] · s […]`는 없다.

### 우리 차 표시 (5번)
`lib/geometry/ego-marker.ts`의 `egoMarkerOutline()`: 원점에 놓인 납작한 화살표의 네 점(뾰족한 쪽이 −z = 앞, 바닥에서 0.02m).
`EgoMarker`가 `ego-marker`라는 이름의 `lineLoop` **하나**로 그린다. 차가 모든 실측 프레임의 원점이라 한 번 만들고 프레임마다
아무것도 고치지 않는다. 클릭을 받지 않는다. 실측 프레임에서만 그린다. `Viewer3D`가 왼쪽 아래에 `ego vehicle · a marker, not
its size`를 쓴다(규칙 6).
- **그리기 호출의 바닥이 1 올랐다: 1440×900에서 42, 1536×700에서 43**(전에는 41 / 42). 궤적(+2), 모델 박스(+1, +2)는 그대로다.
- 선분 묶음이 아니라 닫힌 선이라, 장면에서 박스의 선을 `isLineSegments`로 찾는 코드(확인 스크립트)가 세지 않는다.

### 순간 (42번)
`lib/search/moments.ts`(순수 함수): `foldMoments`(목록 순서대로 보면서, 같은 장면의 앞선 순간이 **보이는 프레임**에서 4프레임 안에
있으면 그 순간에 접는다. 빠지는 것은 없다), `momentOfFrame`, `stepMoment`(접힌 프레임은 그 줄 위에 있는 것으로 친다. 끝을 넘으면
`null`), 문장 셋. page는 값으로 줄 세울 때만, 그리고 줄 세울 값이 있을 때만 `hitMoments`를 만든다. 제목(`MATCHES 177`), 맨 위 줄,
타임라인은 여전히 프레임을 센다. 실린 데이터의 테스트: 보행자 조건 177프레임 → 36순간, 모델이 놓친 조건 135 → 30.

### 이번에 더한 규칙
- 늘 닿아야 하는 것만 고정한다. 가끔 필요한 것은 굴러가는 부분의 맨 앞에 두고, 나타나면 패널을 맨 위로.
- 누르면 움직이는 버튼에는 클릭을 받는 막이 필요하다(아니면 움직이지 않게 한다).
- 폭에 따라 달라지는 배치는 **그린 폭들 사이의 폭**에서도 잰다(보고서 안내는 1536과 1024에서 맞았고 1280에서 줄을 늘렸다).
- 잰 값: 사유 칩 두 줄 + 메모 칸 = 93px(굴러가는 부분 97px) / 보고서 안내는 1280px 미만에서 짧은 글 / 순간 안내는 240px
  목록에서 한 줄.
-->

## Box editing, fourth round of usage fixes (#24, #28, #25, #26 — 2026-12-02) — current

The four box-editing findings of the usage session (`post-mvp-checklist.md` → "Usage findings fixed
— fourth round"; edge cases: `Edge_usage-fixes-4.md`; mock-ups and checks: `assets/fix-usage-4/`).
**No new store, no stored value, no export field**: the edit store and the review store are both
still v1, the export is still `review@3`. Edited boxes are still out of evaluation, search and the
sample check. No 3D object was added (the 3D view's draw calls are unchanged).

### "Left" — a rejected box that has no edit yet (#24)
- **Derived, never stored.** A verdict stays `rejected` after an edit (the label WAS wrong). What
  changed is a second count: rejected AND no edit in the same scope.
- `lib/review/rejected.ts`: `RejectedBox.edited` (filled by `rejectedBoxes(scenes, reviews, visibleIdsOf,
  edits)`), `rejectedLeft(boxes)` (the walking order, edited ones removed), `countRejectedLeft(frames,
  reviews, edits)` (one scene, no filters — for the top bar). `describeProgress(counts, edited,
  rejectedLeft)` adds "(N not edited yet)" to the tooltip.
- `useRejectedWalk` takes `edits` and steps over `rejectedLeft(boxes)`: N / P, ‹ › and the top bar's
  "N rejected" button go only to boxes left; it returns `left` (all scenes). The "Rejected i / n"
  position still counts every rejected box.
- On screen: `ReviewProgress` and `EditBar` show `· N left` right after the count (own element,
  `data-part="rejected-left"`; green at 0, then the button is plain text and ‹ › are off). The edit
  panel: "The verdict stays Rejected · edited, so not counted as left". "Revert to label" makes the
  box left again.

### The answer key across the editor (#28)
- **Whether the practice answers are revealed is the page's state** (`answersFrameId`, above the early
  return), not `PracticeScoreCard`'s: the card is not mounted while the editor is open. A new frame
  or leaving practice clears it (render-time adjustment). `PracticeScoreCard` gets `revealed` and
  `onToggleReveal`.
- `lib/review/closeness.ts`: `boxCloseness(realFrame, practiceFrame, objectId, values, planted)` measures
  the box ON SCREEN (the live preview / drag, not only the stored edit) against the real label;
  `closenessParts(row)` gives the line's three measures ("from → to", or just "to" when the practice
  set had it at 0); `distanceTone(before, after, digits)` compares AS PRINTED and is shared with the
  table. The page computes `editorCloseness` only while revealed and editing.
- `BevEditor` draws it under the view's name tag: "To the real label · centre 1.29 → 1.44 m · size ·
  heading", the short form "Real label · …" when the top view is narrower than 420 px.

### Arrow keys follow the view under the pointer (#25)
- `useBoxEditor` keeps `keyView: ElevationKind | null` — the side / front view the pointer is over
  (`pointerInView(kind, here)`, reported by `ElevationView` on pointer enter / leave and on unmount).
  `nudge` uses `nudgeBox` (top view, as before) when it is `null`, otherwise
  `nudgeInElevation(values, kind, delta, label)` (`lib/editing/elevation.ts`): → toward the view's
  right (side: the box's front; front: the box's LEFT — the view faces the box), ↑ = up through
  `dragElevation('lift')`, the ±20 m band kept. Same undo grouping, same 0.4 s guard.
- The marked view has a sky border and a line `elevationKeysLine(kind, width)` (`lib/editing/arrange.ts`:
  "← → back / front · ↑ ↓ up / down", or "← → · ↑ ↓" below 200 px); the box's tooltip names the keys.

### Lit size edges (#26)
- `useBoxEditor` keeps `sizeHover` and `sizeFocus` (`showSize(source, field | null)`); `sizeShown` =
  hover ?? focus (the pointer wins). `EditPanel`'s Length / Width fields report pointer enter / leave
  on the label and focus / blur on the input, and "left" from unmount cleanup.
- `lib/editing/size-edges.ts` (pure): `sizeEdgesOf(footprint, field)` — width: the front (sky) and
  back edges; length: the two side edges — plus four candidate places for the name, best first.
  `placeSizeLabel(places, labelSize, view, keepOut, boxPolygon)` takes the first place inside the view,
  clear of every keep-out rectangle and not touching the box (else the first). `sizeEdgeLabel` →
  "Width 4.74 m".
- `BevEditor` draws the edges amber (`SIZE_EDGE_COLOR` `#fbbf24`, `data-part="size-edges"`) and the name
  (`data-part="size-label"`). Keep-outs are MEASURED: a layout effect reads the rectangles of the
  view's text overlays and the name's own size, and sets state only when they change; the rotate
  knob's circle is added. `ElevationView` lights its top and bottom edges and its size line when its
  across-dimension is the one shown (side = length, front = width).

### Rules this round adds
- **"Done" can be derived instead of stored** when the fact that makes it true is already stored
  (an edit exists) — no store version, no export change.
- **An element that reports "hovered" or "focused" also reports "left" when it unmounts**; the owner
  clears the state when the editor closes.
- **A label placed on a view tries candidate places against measured keep-outs**, never one fixed
  place: the same view is 315 px or 506 px tall depending on the layout.
- **A check that proves "nothing happened" has a partner that proves something can happen** there
  (C-27 / C-27b).

<!-- KO (move to a localized file)
## 박스 수정, 찾은 것 고치기 네 번째 (24, 28, 25, 26 — 2026-12-02) — 현재

새 store, 저장되는 값, 내보내기 칸은 없다(두 store 모두 v1, 내보내기 `review@3`). 고친 박스는 여전히 평가·검색·표본 검수에서 빠진다.
3D 물체를 더하지 않았다(그리기 호출 그대로).

### "left" — 반려했고 아직 고치지 않은 박스 (24번)
- **계산할 뿐 저장하지 않는다.** 판정은 `rejected` 그대로이고, 새 숫자는 "반려 + 같은 범위에 수정 없음"이다.
- `lib/review/rejected.ts`: `RejectedBox.edited`, `rejectedLeft(boxes)`, `countRejectedLeft(frames, reviews, edits)`(한 장면, 필터
  없음 — 맨 위 줄용). `describeProgress`가 툴팁에 "(N not edited yet)".
- `useRejectedWalk`가 `edits`를 받고 `rejectedLeft`만 넘긴다(N / P, ‹ ›, 맨 위 줄 버튼). "Rejected i / n"의 자리는 여전히 반려 전체를 센다.
- 화면: `ReviewProgress`와 `EditBar`의 `· N left`(0이면 초록, 버튼은 글자, ‹ › 꺼짐), 편집 패널의 "The verdict stays Rejected · edited, so not counted as left". `Revert to label`이면 다시 left.

### 편집 화면을 지나도 남는 답 (28번)
- **연습 답을 펼쳤는지는 page의 상태다**(`answersFrameId`). 편집 중에는 연습 점수 칸이 없기 때문. 프레임이 바뀌거나 연습을 끄면 지운다.
- `lib/review/closeness.ts`: `boxCloseness`(화면의 박스 = 끄는 중의 미리보기까지 진짜 라벨과 잰다), `closenessParts`(줄의 세 값), `distanceTone`(찍힌 자릿수로 비교, 표와 함께 쓴다).
- `BevEditor`가 이름표 아래에 "To the real label · centre 1.29 → 1.44 m · …", 위에서 본 화면이 420px보다 좁으면 "Real label · …".

### 화살표 키는 포인터 아래 화면을 따른다 (25번)
- `useBoxEditor`의 `keyView`(포인터가 올라간 옆 / 앞 화면. `ElevationView`가 들어옴 / 나감 / 언마운트에서 알린다). `null`이면 전과 같은 `nudgeBox`, 아니면 `nudgeInElevation`: →는 그 화면의 오른쪽(옆 = 박스의 앞, 앞 = 박스의 왼쪽), ↑는 위. 실행 취소 묶음과 0.4초 지킴은 같다.
- 표시: 하늘색 테두리와 `elevationKeysLine`("← → back / front · ↑ ↓ up / down", 200px 미만 "← → · ↑ ↓"), 박스 툴팁.

### 켜지는 크기 변 (26번)
- `useBoxEditor`의 `sizeHover`, `sizeFocus` → `sizeShown`(포인터가 이긴다). `EditPanel`의 Length / Width 칸이 알린다(언마운트에서도).
- `lib/editing/size-edges.ts`(순수 함수): `sizeEdgesOf`(width = 앞(하늘색)·뒤 변, length = 두 옆 변 + 이름표 후보 자리 넷), `placeSizeLabel`(화면 안, 잰 글자 자리·손잡이와 겹치지 않고 박스에 닿지 않는 첫 자리), `sizeEdgeLabel`.
- `BevEditor`: 호박색 변(`#fbbf24`)과 이름표. 피할 자리는 매번 잰다(layout effect, 바뀔 때만 상태). `ElevationView`는 가로 치수가 같은 화면(옆 = length, 앞 = width)의 위·아래 변과 크기 줄을 밝힌다.

### 이번에 더한 규칙
- 이미 저장된 사실(수정이 있다)에서 나오는 "끝남"은 저장하지 않고 계산한다.
- 포인터·커서를 알리는 요소는 사라질 때도 "떠났다"를 알린다.
- 화면 위에 놓는 이름표는 한 자리로 정하지 않고 후보 자리를 잰 자리와 견준다(같은 화면이 배치에 따라 315px, 506px).
- "아무 일도 없었다"를 보는 확인에는 "여기서 일이 일어날 수 있다"를 보는 짝을 둔다.
-->

## The language of the sentences (F12, 2026-12-03 – 04) — current

Sentences on screen (tooltips, hints, explanations, warnings, dialogs) exist in English and Korean.
**Names stay English in both**: buttons, headings, terms, class names, short counts — so a sentence can
name a button by the text that is on it.
Exceptions, each the user's decision: the guide link (`가이드`, F13), the Stream pane's title
("스트리밍", F14) and, since 2026-12-08, the four mode buttons (탐색 / 검수 / 평가 / 스트리밍) —
Korean sentences name those by their Korean text.

| Part | What it does |
|---|---|
| `lib/i18n/language.ts` | `Lang = 'en' \| 'ko'`, `tr(lang, english, korean)`, `chooseLang(stored, browser)` (stored choice → browser language → English), reading / writing the choice (`localStorage` key `ai-detection-viewer.lang`). Pure |
| `store/language-store.ts` | `lang`, `setLang`, `loadLang`. Its own small store: switching touches neither the selection, nor the filters, nor any record |
| `components/language/` | `useTr()` (`t(english, korean)`), `useLang()`, `useLanguageSetup()` (loads after mount, sets `<html lang>`), `LanguageButton` |

Rules for new text:

- **Both versions are written where the sentence is used**: `t('Select a box to review', '검수할 박스를 고르세요')`.
  No translation library, no key file.
- **A wording function in `lib/` takes `lang` as its LAST argument, default `'en'`.** Existing unit tests pin the
  English and did not change. The price: forgetting to pass `lang` is silent — the text stays English. The checks
  `assets/F12/checks/b.js` / `c.js` list the English left on a Korean screen.
- **A hook that builds text must list `t` or `lang` in its dependencies**, or the old language stays until
  something else changes.
- **Never in two languages:** exported files (JSON, CSV), console messages, `data-part` and most `aria-label`s.
- **Korean keeps every number and every caveat** (Rule #6): `lib/i18n/korean-*.test.ts` pins the important ones.
  Style: the conclusion first, one idea per sentence, common words.
- The Worker that reads an uploaded result file gets the language in its request (`ReadRequest.lang`).

The server renders English; the browser's first render does too, and the language is set after mount (the same
pattern as the review store). The button sits in the timeline's scene row: the top bar has no room (it wraps at
1024 and 1400 px in its widest state) and the timeline is in the same place in every mode. It is not drawn while a
scene is loading (Edge_F#12 Case 1).

<!-- KO (move to a localized file)
## 문장의 언어 (F12, 2026-12-03 ~ 04) — 현재

화면의 문장(툴팁, 안내, 설명, 경고, 창의 글)은 영어와 한글 두 가지다. **이름은 두 언어 모두 영어다**: 버튼, 칸 이름, 용어, 클래스 이름, 짧은 개수.

- `lib/i18n/language.ts`: `tr(lang, 영어, 한글)`, 언어 고르기(저장된 선택 → 브라우저 언어 → 영어), `localStorage` 키 `ai-detection-viewer.lang`. 순수 함수다.
- `store/language-store.ts`: 언어만 든 작은 store. 바꿔도 선택, 필터, 기록을 건드리지 않는다.
- `components/language/`: `useTr()`, `useLang()`, `useLanguageSetup()`, `LanguageButton`.

새 글을 쓸 때: ① 두 언어를 쓰는 자리에 나란히 적는다 ② `lib/`의 문구 함수는 마지막 인자로 `lang`(기본 `'en'`)을 받는다. 넘기는 것을 잊어도 오류가 나지 않고 영어가 나온다 → `b.js`, `c.js`가 남은 영어를 뽑는다 ③ 글을 만드는 hook은 의존성에 `t`나 `lang`을 넣는다 ④ 내보내는 파일, 콘솔, `data-part`, 대부분의 `aria-label`은 언어와 무관하다 ⑤ 한글에서도 숫자와 주의 문구를 빼지 않는다(규칙 #6, `lib/i18n/korean-*.test.ts`). 결론 먼저, 한 문장에 한 가지, 흔한 말 ⑥ 결과 파일을 읽는 Worker에는 언어를 요청에 넣어 보낸다.

서버와 브라우저의 첫 화면은 영어이고, 화면이 붙은 뒤에 언어를 정한다. 버튼은 타임라인의 장면 줄에 있다(맨 위 줄은 가장 긴 상태에서 1024px와 1400px에서 꺾인다). 장면을 불러오는 동안에는 그리지 않는다.
-->

## The usage guide (F13, 2026-12-04) — current

A usage guide in Korean at **`/guide`**, opened **in a new tab** by the link **"Guide" / "가이드"** on the left of
the top bar (after Practice in Review, after the mode switch elsewhere). It was first a round `?` at the right end of
the bar; the user did not find it there and asked for a word next to Practice (2026-12-04, Edge_F#13 Case 7). The app
tab is not reloaded, so its mode, scene, frame, filters and selection stay. README and the portfolio link to the
same address.

| Part | What it does |
|---|---|
| `components/header/GuideLink.tsx` | The word `t('Guide', '가이드')` — the user's exception to F12's rule that control names stay English: a `next/link` to `/guide`, `target="_blank"`, `rel="noopener"`, **`prefetch={false}`** (the app does not fetch the guide ahead). The tooltip goes through `t()`; the English one says the guide is in Korean. A mouse click blurs it (Enter must not open a second tab). It is the last item of the Header's left-hand group (after Practice / the mode switch), shown while loading too |
| `app/guide/page.tsx` | A server component, prerendered static (`○ /guide`): top bar (title, capture date, "앱 열기"), contents, sections. **`lang="ko"` and `break-keep` sit on the page's own root** — the root layout's `<html lang="en">` belongs to the app. "앱 열기" is a same-tab link, prefetch off (the app's code is large; a second app tab would write the same records) |
| `app/guide/_parts/Toc.tsx` | The only client code on the page: marks the section nearest the top. The links work without JavaScript |
| `app/guide/_parts/ui.tsx` | `Shot` (a picture via `next/image` with `unoptimized` — no image service — and its number badges laid over it in %, read from `shots.json`), `Look` ("보이는 것": one line per number), `Card`, `Bullets`, `Steps`, and the inline `N` / `C` / `K` / `B` |
| `app/guide/_parts/shots.json` | Written by the capture script: picture folder, date, each picture's size and marks. Imported at build time — **rebuild after a capture** |
| `app/guide/_sections/` | One file per section (`s00_about.tsx` … `s14_keys.tsx`) and `index.ts` (order, group, title, the `made` date each section shows) |
| `public/guide/<date>/` | The pictures, WebP quality 80: 34 pictures, about 1 MB (2026-12-04). A new capture date replaces the old folder |
| `scripts/guide/` | `capture.js` + `lib.js` + `sections/sNN_*.js`: opens the production build in a fresh browser (`ko-KR`, 1536×700), takes each picture with its marks, and **records every fact the text relies on** (`facts.txt`; 173 confirmed, 0 different on 2026-12-04, after the link became "가이드"). `GUIDE_ONLY=s03_box,…` runs some sections while writing. Its `README.md` says how to add a section |

Rules for the guide:

- **A sentence about what the app does is a fact the capture script checks.** A "다름" means the app changed: fix
  that section's text and its `made` date, rebuild. HANDOFF section 6 ("세션을 끝낼 때") runs it at the end of every
  feature session; a new feature adds one section.
- **Caveats are not dropped** (Rule #6): `docs/plan-feature/assets/F13/checks/a.js` A-11 looks for 12 phrases
  ("모델의 일반적인 성능이 아닙니다", the sample's range, "대략적인 위치", "스크립트가 만든 것", …).
- Pictures are cut to what a section explains and shown 1:1 when they fit the text column (about 1,100 px); full-screen
  pictures only for overviews. The report dialog was taken in a 1536×1000 window (its first column does not fit in
  700 px) and the page says so.
- The numbers are not baked into the pictures: the capture reads each element's rectangle, so a new capture moves
  pictures and numbers together. Each mark is `[n, selector, { pos, pad }]`; `pos` puts the badge top-right or
  outside on the left where it would hide a word.
- **The guide link takes room in the top bar**, whose contents are tuned per width (`ReviewProgress.tsx`). The first
  `?` took 38 px, so the review progress bar was shortened from 80 to 40 px (Edge_F#13 Case 6). The word that
  replaced it takes 57 px in English and 61 px in Korean, and the Review bar wrapped again at 1280 / 1400 / 1440 /
  1536 px in its widest states, so **in Review the app name "AI Detection Viewer" shows only from 1600 px** (about
  140 px; the user chose this over showing fewer counts). Evaluate and Explore keep the name from 1280 px. Anything
  added to the top bar later needs the same care.
- `/guide` loads 123 KB of compressed JavaScript (the framework and a 2 KB page) against 497 KB for `/`: no three.js.
- The older learning page `docs/learning/usage/` (git-ignored, 112 screens) is left as it was.

<!-- KO (move to a localized file)
## 사용법 페이지 (F13, 2026-12-04) — 현재

한국어 사용법이 **`/guide`** 에 있고, 맨 위 줄 왼쪽의 **"가이드" / "Guide"**(Review에서는 Practice 옆, 다른 모드에서는 모드 버튼 옆)가 **새 탭**으로 연다. 처음에는 오른쪽 끝의 `?`였는데 사용자가 찾지 못해 글자로 바꿔 옮겼다(2026-12-04, Edge_F#13 Case 7). 앱 탭은 다시 불러오지 않아 모드, 장면, 프레임, 필터, 선택이 그대로다. README와 포트폴리오도 같은 주소로 링크한다.

- `components/header/GuideLink.tsx`: 글자 `t('Guide', '가이드')`(버튼 이름은 영어로 둔다는 F12 규칙의 예외, 사용자가 정함). `/guide`로 가는 `next/link`, 새 탭, `rel="noopener"`, **미리 받기 끔**. 툴팁은 `t()`로(영어 툴팁은 사용법이 한국어라고 말한다). 마우스로 누르면 초점을 놓는다. Header 왼쪽 묶음의 맨 끝(불러오는 동안에도 보인다).
- `app/guide/page.tsx`: 서버 컴포넌트, 정적 페이지. **`lang="ko"`와 `break-keep`을 페이지의 바깥 상자에** 단다(루트 레이아웃의 `<html lang="en">`은 앱의 것). "앱 열기"는 같은 탭, 미리 받기 끔.
- `_parts/Toc.tsx`: 페이지의 유일한 브라우저 코드(읽는 중인 절 표시). JavaScript 없이도 링크는 동작한다.
- `_parts/ui.tsx`: `Shot`(`next/image` `unoptimized` + `shots.json`의 번호를 %로 얹음), `Look`, `Card`, `Bullets`, `Steps` 등.
- `_parts/shots.json`: 캡처 스크립트가 쓴다. 빌드할 때 읽으므로 **캡처한 뒤 다시 빌드**한다.
- `_sections/`: 절마다 파일 하나 + `index.ts`(순서, 묶음, 제목, 절마다 보이는 기준 날짜 `made`).
- `public/guide/<날짜>/`: WebP 그림 34장, 약 1MB. 새 날짜로 찍으면 옛 폴더를 지운다.
- `scripts/guide/`: 실제 앱(배포용 빌드, `ko-KR`, 1536×700)을 찍고 **글이 기대는 사실을 모두 확인**한다(`facts.txt`: 2026-12-04에 확인 173, 다름 0). `GUIDE_ONLY=`로 일부 절만.

규칙: ① 앱의 동작을 말하는 문장은 캡처 스크립트가 확인한 사실이다. `다름`이 나오면 그 절의 글과 `made`를 고치고 다시 빌드한다. 기능 세션을 끝낼 때 한 번 돌린다(HANDOFF 6장). 새 기능은 절 하나를 더한다 ② 주의 문구는 빼지 않는다: `a.js` A-11이 12개를 글자로 찾는다 ③ 그림은 설명할 부분만 잘라 본문 폭(약 1,100px) 안에서 1:1로. 보고서 창만 1536×1000에서 찍었고 페이지가 그렇게 말한다 ④ 번호는 그림에 굽지 않는다 ⑤ 맨 위 줄은 폭마다 보일 것을 실측으로 맞춰 두었다. 처음의 `?`(38px) 때문에 검수 진행 막대를 80px → 40px로 줄였고(Edge_F#13 Case 6), 그 자리의 글자(영어 57px, 한국어 61px) 때문에 **Review에서는 앱 이름 "AI Detection Viewer"를 1600px부터만 보인다**(약 140px. 개수를 덜 보이는 대신 사용자가 고름. Evaluate · Explore는 1280px부터 그대로). 앞으로 맨 위 줄에 무엇을 더할 때도 같다 ⑥ `/guide`의 JS는 압축 123KB(`/`는 497KB), three.js 없음 ⑦ 옛 학습용 페이지 `docs/learning/usage/`는 그대로 둔다.
-->

## Streaming replay (F14, 2026-12-08) — current

A fourth mode, **Stream**: a recorded nuScenes drive is sent by a thin server at the pace it was
recorded at, and the browser draws it as it arrives — 20 LiDAR sweeps a second with every point
(about 34,700), the front camera, the boxes. **It is a log replay, never live vehicle data**; the
screen says `RECORDED DRIVE`. Design: `docs/plan-feature/F14_streaming_replay.md`; edge cases:
`Edge_F#14.md`; measurements per step: `docs/plan-feature/assets/F14/*/result.md`.

This is the project's ONE backend (`CLAUDE.md`): it replays a recording and stores nothing.

```
[once]  nuScenes download ──scripts/prep_replay.py──▶ recording bundle  (outside the repo, ~93 MB / scene)
                                                       index.json + data.bin
[server] apps/replay_server (Spring Boot, JDK 25) ──WebSocket /replay, binary Protobuf──▶ browser
                                                  ◀── open / play / pause / seek / speed ──
[browser]  Web Worker: socket → decode → point math into pooled buffers ──postMessage (transfer)──▶
           screen thread: latest sweep only → geometry swap in useFrame → boxes, photo, panels
```

### The contract and the bundle

- `proto/replay/v1/replay.proto` is the single contract. Java classes are generated by Gradle
  (`com.google.protobuf` plugin); TypeScript by `npm run proto` (buf + `protoc-gen-es`) into
  `src/lib/replay/gen`, **committed** (Vercel and CI do not run the generator). Add fields with new
  numbers; never renumber.
- A bundle is made by `scripts/prep_replay.py` (stdlib + Pillow, **no coordinate math**, Rule #3):
  `index.json` (every message in sending order: channel, `timestamp`, `logTime`, offset / length in
  `data.bin`, ego pose; the keyframe boxes; calibrations) and `data.bin` (sweeps as little-endian
  int16 x y z in 1 cm steps, sensor frame; photos as 960×540 WebP).
- **`logTime` vs `timestamp`.** A box set's `timestamp` is the keyframe it is true for; its
  `logTime` (when it is sent) is the PREVIOUS keyframe. Only a recording can send the future early;
  it is what lets the browser fill the gap between two labels.
- Times are nuScenes microseconds (absolute). They fit a JS number exactly.

### Server (`apps/replay_server`, not part of Nx; `./gradlew`)

| Class | Does | In NestJS terms |
|---|---|---|
| `socket/ReplaySocketHandler`, `WebSocketConfig` | bytes ↔ commands; origin list; connection limit (HTTP 503 before the upgrade) | `@WebSocketGateway` + a guard |
| `socket/NoCompressionFilter` | hides the browser's `Sec-WebSocket-Extensions` offer, so WebSocket compression is never negotiated | an Express middleware (`perMessageDeflate: false`) |
| `playback/ReplaySession` | one connection's playback: scene, clock, epoch, two virtual threads (pacer, sender) | per-connection gateway state |
| `playback/PlaybackClock` | position = anchor + (now − anchor time) × speed. Messages are sent when the CLOCK reaches their time, so lateness does not add up | pure function |
| `playback/OutboundQueue` | what waits to be written: at most 2 sweeps and 2 photos (the OLDEST is dropped and counted), 1 clock, every box set / end / error | — |
| `recording/RecordingLibrary`, `Recording`, `Timeline` | find and open bundles (a broken one is a named failure, not a crash); build messages; `planAt(T)` = what a jump must send at once | `@Injectable` services |
| `web/SceneController` | `GET /api/scenes` (only bundles that open) | `@Controller` |

- **Playback starts at the first moment every sensor has delivered something** (`Timeline.startUs`):
  in nuScenes the front camera's first photo is ~35 ms before the first sweep.
- **Epoch.** Every Open and Seek carries a number from the browser; the server stamps everything
  after it. State change, queue clear and the new moment's first messages happen under one lock, so
  once a message of the new epoch is queued no older one follows.
- **A seek** sends, at once: the two newest box sets, the newest sweep and the newest photo at or
  before T — so a paused seek shows that moment — then continues after T.
- A sweep or photo whose successor is already due is not even read from disk (the server was held
  up); it is counted as dropped. Reading failure → ONE error and playback pauses.
- **No WebSocket compression** (Edge_F#14 Case 10). A browser always offers `permessage-deflate`
  and the container accepts it by default: every sweep was then deflated in 8 KB pieces, each
  written on its own (about 17 writes instead of one) for a 67 % size (photos: 100 %). On a
  machine that is a little slow the sender no longer finished a sweep in 50 ms and dropped.
- **The pacing thread is woken, never interrupted, and `Recording` reopens its file** (Case 11).
  Java closes a `FileChannel` for every thread when the thread reading it is interrupted, and all
  connections share one recording.
- **Timed waits can end up to one system-timer tick late** (15.6 ms on Windows for a process in
  the background; the process cannot change that). Not cumulative — sending is scheduled against
  the clock — but faster than about 3× two sweeps fall inside one tick and the older is skipped.
  Tests that count sweeps therefore play at the recorded speed (Case 12).
- Config: `REPLAY_PORT` (9090), `REPLAY_DATA_DIR`, `REPLAY_ALLOWED_ORIGINS`, `REPLAY_MAX_CONNECTIONS` (16).

### Receiving side (`src/lib/replay`, pure; `components/replay/replay.worker.ts` wires it)

| Module | Does |
|---|---|
| `codec` | bytes ↔ plain types (`types.ts`); the only file touching `gen/`. Unknown bytes → `null` |
| `point-transform` | a sweep (int16, sensor frame) → float32 positions in the render frame + a colour byte triple per point, written into caller-owned buffers. Same math as `sensorToGlobal` + `egoToThree` (tests compare), folded into one 3×4 matrix; no object per point |
| `inbox` | what arrived and is not handled yet: ONE newest sweep, ONE newest photo (a newer one replaces it; counted), one clock, every box set / end / error in order; messages of another epoch are ignored |
| `buffer-pool` | three (positions, colours) buffer pairs of 40,000 points. Never grows; refuses detached or wrong-size buffers |
| `receiver` | connection → codec → inbox → transform → hand-over, against injected functions (tested without a browser) |
| `connection`, `backoff` | reconnect after 1, 2, 4, 8, 10 s; whenever a socket opens, replay what was asked for (Open, Seek to the last position, speed, Play) — first connect and reconnect are one code path |
| `box-track` | the boxes of a moment: `measured` exactly at a keyframe, `interpolated` between two (in the GLOBAL frame, only objects in both), `held` when no later label is known; `boxInSweepFrame` brings a box into the sweep's render frame |
| `photo-sync` | the photo nearest in time to a sweep, and the offset |
| `render-queue`, `box-lines`, `stats`, `messages` | the one sweep waiting to be drawn; a box's 12 edges into an array; rates; the worker protocol |

**The flow control is the buffer pool.** A sweep can reach the screen only in a pooled pair, and the
screen gives a pair back when it has drawn (or skipped) that sweep. With all pairs away, the next
sweep waits in the inbox, where a newer one replaces it. A slow screen therefore shows fewer
sweeps; no queue and no memory grows. The same rule runs on the server for a slow connection.

### Screen (`components/replay/`)

- `useStream(enabled, scene, selectedId)` — React state for things that change a few times a
  second: connection, scene, clock, worker stats, a 4 Hz snapshot of what is on screen. The worker
  exists only while the mode is on.
- `stream-source.ts` — the 20-per-second path, NOT React state: the worker, the render queue, the
  sweep on screen, the boxes of its moment, four recent photos. It paints the photo canvas itself.
- `StreamLayers` — inside the EXISTING canvas (`Viewer3D` takes `sceneExtra` and `cover`; `Scene`
  renders `children`; in Stream mode the keyframe's points and boxes are not passed at all):
  one points geometry created once, whose attribute arrays are replaced by each sweep's buffers
  (same size, no copy) with `setDrawRange`; one line-segments object for all boxes (one draw call),
  solid for `measured`, dashed otherwise; one undrawn instanced mesh for picking.
- `StreamPanels` — the row under the top bar, the left pane ("스트리밍" in Korean: the user's
  exception to "names stay English"), photo, selected object, time bar, connection chip, the
  no-server cover.
- `page.tsx` — `WorkMode` gains `'stream'`; in that mode the filter bar, list, camera, details and
  timeline slots get the Stream panes and `streamView` replaces the 3D view's props.
- **The four mode buttons are Korean on the Korean screen** (탐색 / 검수 / 평가 / 스트리밍; English
  screen: Explore / Review / Evaluate / Stream) — the user's decision (2026-12-08), a third exception
  to F12's "names stay English" after `가이드` and the "스트리밍" pane title. The app's Korean
  sentences and the guide call the modes by the Korean names; `data-mode="review"` etc. is the name
  that does not change with the language, and the check scripts find the buttons by it. Korean
  button group: 204 px (English 243 px).
- **Top bar.** The fourth mode button is 58 px, and the widest bars had less to spare: `Header`
  hides the dataset's name on the fixed layout below 1280 px, and in Review (the mode with the
  Practice toggle) below 1400 px (Edge_F#14 Case 9).
- **Without a server** the cover over the 3D view gives the three commands, a link to a screen
  recording (`public/demo/stream.webm`, made by `scripts/guide/record_stream_demo.js`) and a link
  to the guide's section (`/guide#stream`, section 15; its capture needs the replay server).

### Rules this feature adds

- **Selection is still `selectedObjectId`** (Rule #2). The stream is told the id; a click on a stream
  box sets the same id. Box ids are instance tokens (Rule #1). The photo carries no 2D boxes.
- **A box that is not a label of the moment on screen says so** (Rule #6): dashed line, the amber
  note on the 3D view naming the two labels, and the details pane. This holds while PAUSED too — a
  deliberate difference from the keyframe view, where an in-between pose is never a static state.
- **Never "live".** Wording: "recorded drive", "replayed at its original pace", "log replay".
- **Nothing at 20 Hz goes through React state or the store.**
- **A new mode that replaces a shared pane must carry what that pane carried** (the language button
  lived in the timeline row; Edge_F#14 Case 7).
- **"No allocation" claims are checked against where the bytes are** (the point payload starts at an
  odd byte of the decoded message; Edge_F#14 Case 5).

### Measured (production build, 2026-12-08, software rendering — no GPU; one machine)

These were taken on an idle machine, before WebSocket compression was turned off (Case 10); they
were not taken again afterwards. The automatic checks draw with a software renderer, which needs
many idle cores: on a busy machine it starves the page and the receiving checks fail for a reason
that is not the app's (Case 12; `CHECK_GL=gpu` / `GUIDE_GL=gpu` draw with the graphics card
instead — one such run, headless with the integrated GPU: 20 received and 20 drawn a second,
nothing dropped, no long task). **In the user's own Chrome** (production build, after the
compression fix, four plays): 20.0 received and 20.0 drawn a second, nothing dropped on either
side — once with hardware acceleration off (`Microsoft Basic Render Driver`, software) and once
with it on (Intel UHD). The panel's "Behind" read at most 270 and 257 ms, which is the readout's
own granularity (two values refreshed every 250 ms are subtracted), not a lag.

| | |
|---|---|
| Server pacing | sweeps 50.0 ms apart (median); 19.92 s for a 19.90 s recording; first sweep after a seek: 10 ms |
| Worker | 0.45–0.58 ms per sweep (decode + coordinates + colours) |
| Screen thread, before → after (alternately, 10 s each) | script 116 / 121 → 44 / 38 ms/s; new JS memory 45.8 / 49.5 → 7.7 / 7.3 MB/s; large collections 42 / 44 → 2 / 3 |
| Screen thread slowed 6× | before: 19 fps, 23 long tasks, 2.7 s behind · after: 58 fps, none, 0.07 s behind |
| Slow screen (holds each sweep 400 ms) | 150 shown, 249 dropped, within 0.2 s of the server's clock |
| Point buffers | 3 pairs, 1.80 MB in total |

"Before" is the keyframe view's way of handling a frame applied to every sweep on the screen's
thread (`assets/F14/checks/before-page.tsx`, not part of the app).

### The moment bridge (F14 follow-up, 2026-12-08)

The frame on screen in the keyframe view (Review, Evaluate, Explore) is the moment Stream opens at,
and the moment Stream shows is the frame the keyframe view opens at. Design:
`docs/plan-feature/F14_followup_moment_bridge.md`; check: `assets/F14/checks/bridge.js`; edge case:
`Edge_F#14.md` Case 13. The server was not changed.

- **One clock, no conversion.** `Frame.timestamp` and the stream's label times are the same
  nuScenes microseconds (frame 9 of scene-0916 is `1538984237446737` on both sides).
  `lib/replay/moment.ts` (pure, imports nothing): `frameTimeUs`, `nearestFrameId` (halfway → the
  earlier frame; before the first → the first; after the last → the last) and `frameAfterStream`
  (null = "leave the frame alone": another scene, or nothing was ever drawn).
- **Over** (`useStream(enabled, preferredScene, selectedId, startUs)`): on entering, `open` and then
  `seek(startUs)` are posted at once. `ReplayConnection` remembers both and sends them in that
  order when a connection opens — the first time or after a failed attempt — so "no server yet"
  needs no special case. An `open` of another scene forgets the position, so the moment is never
  carried into the scene the server falls back to.
- **Back** (`handleSelectMode` in `page.tsx`, the only way out of Stream): reads the sweep on screen
  from the fast path at the click (`StreamSource.current.timeUs`, `.scene.name` — not React state,
  which is up to 250 ms old) and calls the store's `setSelectedFrame`. The selection is not
  touched.
- **Not a new state** (Rule #2): the moment is read from the frame on the way over and from the
  stream on the way back. Nothing stores "the moment".
- **The same rule by every way**: the top bar's mode buttons and the new button both go through
  `handleSelectMode`. The button is only an entrance placed where its effect is seen.
- **The button** (`Viewer3D`'s `momentBridge: { to: 'stream' | 'review'; onGo }`): in the top-right
  corner's row, left of "Reset view" — `스트리밍으로 보기` / `◂ 검수에서 보기` (`View in Stream` /
  `◂ View in Review`), `data-part="moment-bridge"`, `data-to`. Below 1280 px only its picture, like
  "Reset view". Not offered in practice mode (Stream is off there) nor while a box is edited. The
  way back always goes to Review, also when Stream was entered from Evaluate or Explore.
- **A rule changed on the receiving side.** `Inbox` ignores messages of an epoch that is not
  current — except the scene's description, which stays valid across a jump INSIDE that scene
  (`Inbox.setEpoch(epoch, sameScene)`; `ConnectionDeps.onEpoch(epoch, sameScene)`: a Seek keeps the
  scene, an Open does not). Without it the server's answer to the Open arrived under an epoch the
  Seek had already ended, was dropped, and nothing could be drawn (no calibration).
- **Measured** (`bridge.js`, 45 checks, production build, drawn with the graphics card): frame 9 →
  the stream stands at 3.899 s (its label), 72 measured boxes, one sweep of 34,752 points; paused
  at 12.250 s → Review opens frame 26 (label at 12.400 s); stopped at the end → frame 41; button
  127 px / 101 px wide at 1536 and 1280 px, 25 px / 21 px (picture only) at 1024 px.

<!-- KO (move to a localized file)
## 스트리밍 재생 (F14, 2026-12-08) — 현재

네 번째 모드 **Stream**: 녹화한 nuScenes 주행을 얇은 서버가 원래 찍힌 간격대로 보내고, 브라우저가 받는 대로 그린다(초당 20번의
LiDAR sweep, 점 약 34,700개 전부, 앞 카메라, 박스). **로그 재생이지 달리는 차의 실시간 데이터가 아니다.** 이 프로젝트의 하나뿐인
백엔드이고 저장하는 것이 없다.

- **약속과 묶음:** `proto/replay/v1/replay.proto` 하나에서 Java(Gradle)와 TypeScript(`npm run proto`, `src/lib/replay/gen`에 커밋)
  코드를 만든다. 묶음은 `scripts/prep_replay.py`가 만든다(좌표 계산 없음): `index.json`(보낼 순서의 메시지 목록, 차 위치, 박스,
  보정값) + `data.bin`(sweep은 1cm 단위 16비트 정수, 사진은 960×540 WebP). 박스의 `timestamp`는 그 박스가 맞는 키프레임, `logTime`
  (보낼 시각)은 **앞 키프레임**이다 — 녹화본이라 미래를 미리 보낼 수 있고, 그래서 브라우저가 두 라벨 사이를 채울 수 있다.
- **서버(`apps/replay_server`):** `ReplaySession`(연결 하나의 재생, 가상 스레드 둘), `PlaybackClock`(시계가 그 시각에 닿을 때
  보내므로 늦음이 쌓이지 않는다), `OutboundQueue`(sweep 2 · 사진 2까지만 기다리고 가장 오래된 것을 버리며 센다), `Timeline.planAt`
  (이동하면 박스 둘 + 가장 새 sweep + 사진을 먼저), 세대 번호, `GET /api/scenes`. 재생은 모든 센서가 첫 데이터를 낸 순간에서 시작한다.
- **받는 쪽(`src/lib/replay`, 순수):** `codec`, `point-transform`(점마다 객체 없음), `inbox`(가장 새 것 하나만 기다림),
  `buffer-pool`(버퍼 세 쌍), `receiver`, `connection` + `backoff`(열릴 때마다 장면 · 위치 · 속도 · 재생을 다시 보냄), `box-track`
  (`measured` / `interpolated` / `held`), `photo-sync`, `render-queue`, `box-lines`. **밀릴 때 버리기와 메모리 상한은 버퍼 풀
  하나로 된다**: sweep은 풀의 쌍에 담겨야 화면으로 가고, 화면이 돌려주지 않으면 새 sweep이 기다리던 것을 바꾼다.
- **화면(`components/replay/`):** `useStream`(초당 몇 번 바뀌는 것만 React 상태), `stream-source.ts`(초당 20번의 길: React 상태가
  아니다), `StreamLayers`(같은 캔버스 안: 점 기하 하나에 버퍼를 바꿔 끼움, 박스는 선 객체 하나 — 라벨은 실선, 나머지는 점선,
  고르기는 그리지 않는 인스턴스 상자), `StreamPanels`. `Viewer3D`에 `sceneExtra` · `cover`, `Scene`에 `children`.
- **이 기능이 더한 규칙:** 선택은 여전히 `selectedObjectId` 하나 / 화면의 순간의 라벨이 아닌 박스는 그렇게 말한다(멈췄을 때도 —
  키프레임 화면과 일부러 다르다) / "실시간"이라고 쓰지 않는다 / 초당 20번의 것은 React 상태와 store를 거치지 않는다 / 함께 쓰는
  칸을 바꾸는 새 모드는 그 칸에 있던 것을 챙긴다(언어 버튼) / "새로 잡지 않는다"는 말은 바이트가 실제로 어디 있는지로 확인한다.
- **잰 것(배포용 빌드, GPU 없음, 한 컴퓨터):** sweep 간격 50.0ms · 19.92초 / Worker에서 sweep 하나에 0.45 ~ 0.58ms / 화면 스레드
  전 → 후: 스크립트 116 · 121 → 44 · 38 ms/s, 새 메모리 45.8 · 49.5 → 7.7 · 7.3 MB/s, 큰 쓰레기 치우기 42 · 44 → 2 · 3번 /
  6배 늦추면 전은 2.7초 뒤처지고 후는 0.07초 / 점 버퍼 합계 1.80MB. 이 값들은 한가한 컴퓨터에서, WebSocket 압축을 끄기 전에
  잰 것이고 그 뒤에 다시 재지 않았다.
- **단계 E에서 더한 것:** `NoCompressionFilter`(브라우저가 제안하는 WebSocket 압축을 받지 않는다 — sweep 하나가 8KB 조각 약
  17번의 쓰기가 되고 67%로만 줄었다) / 재생 스레드는 인터럽트하지 않고 깨우며, `Recording`은 닫힌 파일 채널을 다시 연다(Java는
  읽던 스레드가 인터럽트되면 채널을 모두에게 닫는다) / Windows는 화면 뒤 프로세스의 타이머를 15.6ms로 둘 때가 있어 기다리기가
  한 칸까지 늦는다(쌓이지 않는다. 약 3배속보다 빠르면 두 sweep이 한 칸에 들어가 오래된 쪽을 건너뛴다) / 맨 위 줄은 1280px 아래에서(Review에서는
  1400px 아래에서) `nuScenes` 글자를 숨긴다(Stream 버튼 58px) / 서버가 없을 때의 안내에 시연 영상과 사용법 링크 / 자동 확인의
  소프트웨어 렌더러는 바쁜 컴퓨터에서 페이지를 굶긴다(앱 문제가 아니다. `CHECK_GL=gpu` · `GUIDE_GL=gpu`로 그래픽 카드를 쓴다).
- **모드 버튼 넷은 한글 화면에서 한글이다**(탐색 / 검수 / 평가 / 스트리밍. 영어 화면은 Explore / Review / Evaluate / Stream).
  사용자가 정했다(2026-12-08). "이름은 영어로 둔다"(F12)의 세 번째 예외다(`가이드`, "스트리밍" 칸 제목 다음). 앱의 한글 문장과
  사용법도 한글 이름으로 부른다. 언어와 무관한 이름은 `data-mode`이고 확인 스크립트는 그것으로 버튼을 찾는다.
- **순간을 이어 가는 다리 (F14 후속, 2026-12-08):** 키프레임 화면(검수 · 평가 · 탐색)의 지금 프레임이 스트리밍이 열리는 순간이고,
  스트리밍이 보이던 순간이 키프레임 화면이 열리는 프레임이다. 서버는 고치지 않았다. ① 두 쪽이 같은 시계라 변환이 없다
  (`Frame.timestamp` = 스트림의 라벨 시각, 마이크로초). 순수 함수는 `lib/replay/moment.ts`(`frameTimeUs`, `nearestFrameId` — 딱
  가운데면 앞 프레임, `frameAfterStream` — 장면이 다르거나 그린 것이 없으면 `null` = 그대로 둔다). ② 가는 길: `useStream`의 넷째
  인자 `startUs`. 들어갈 때 `open` 바로 뒤에 `seek`을 보낸다. `ReplayConnection`이 둘을 기억했다가 연결이 열릴 때 그 순서로 보내므로
  서버가 아직 없어도 따로 다룰 것이 없고, 다른 장면을 `open`하면 위치를 잊는다(서버가 다른 장면으로 열 때 순간을 넘기지 않는다).
  ③ 오는 길: `page.tsx`의 `handleSelectMode`(스트리밍에서 나가는 유일한 길)가 누르는 순간의 화면 sweep 시각을
  `StreamSource`에서 읽어 `setSelectedFrame`을 부른다(React 상태는 250ms까지 낡았다). ④ 새 상태가 없다(규칙 2): 순간을 저장하는
  곳이 없다. ⑤ 맨 위 줄의 모드 버튼과 새 버튼이 같은 함수를 지나므로 규칙이 하나다. ⑥ 버튼은 `Viewer3D`의 `momentBridge`
  (`data-part="moment-bridge"`, `data-to`): 오른쪽 위 줄에서 `Reset view`의 왼쪽, 1280px 아래에서는 그림만, 연습 모드와 박스를
  고치는 화면에는 없다. 돌아가는 곳은 늘 검수다. ⑦ **받는 쪽 규칙이 하나 바뀌었다**: `Inbox`는 지금 세대가 아닌 메시지를 버리지만
  **장면 설명은 같은 장면 안의 점프를 넘어 유효하다**(`setEpoch(epoch, sameScene)`, `onEpoch(epoch, sameScene)`). 그렇지 않으면
  `open`에 대한 서버의 답이 `seek`이 이미 끝낸 세대의 것으로 도착해 버려지고, 보정값이 없어 아무것도 그리지 못한다(Edge_F#14 Case 13).
  ⑧ 잰 것(`bridge.js` 45개): 9번 프레임 → 3.899초, 박스 72개 `measured`, sweep 하나(점 34,752개) / 12.250초에서 멈추고 돌아오면
  26번(라벨 12.400초) / 끝에서 돌아오면 41번 / 버튼 폭 127 · 101px(1536 · 1280px), 그림만 25 · 21px(1024px).
-->

## Separation of Concerns

| Layer            | Responsibility                         | Must NOT do                       |
|------------------|----------------------------------------|-----------------------------------|
| `lib/coco/`      | Parse COCO JSON into `Frame[]`         | Touch React / Zustand             |
| `lib/nuscenes/`  | (F2 ✅) Parse the offline-prepped nuScenes static JSON into `Frame[]` (`parseNuScenes`) | Touch React / Zustand; traverse raw relational tables (the prep script flattens those) |
| `lib/geometry/`  | 2D→3D math, point cloud generation; (F2) coordinate-frame transforms (global→ego, **sensor→global** for LiDAR, axis convention), 3D→2D projection, and 3D camera framing (`frameBoxesForCamera`); (F2-D) follow-target selection (`selectFollowTarget`) + pose interpolation (`lerpVec3`/`slerpQuat`) | Touch React / Zustand             |
| `lib/selectors/` | Pure store derivations: filters (Step 7), chart aggregations (Step 9.5), (F2) distance filter, (F2-B) `selectVisiblePoints` (point-cloud visibility: owned points obey the box filter, environment points always show), (F2-E) `frameHasConfidence` (provenance → whether `confidence` is a real score worth rendering) | Touch React / Zustand / Three.js  |
| `lib/ui/`        | Shared UI-layer constants (colors etc.) | Touch React / Zustand / Three.js |
| `lib/detection3d/` | (F10) 3D model boxes WITHOUT a dataset: the `ModelBox3D` shape, ids (`det3d:…`), selectors (min score, classes) | Know any result-file format or dataset; touch React / Zustand / Three.js |
| `lib/nuscenes/results/` | (F10) Everything about the nuScenes detection RESULT FORMAT: the streaming scanner, the box reader, the accept / reject verdict and its wording, the class table, placing a box in a frame | Touch React / Zustand; filter by score (that is a selector's job — the file's boxes are all kept) |
| `lib/sequence/`  | (F2-C) Pure keyframe-sequence playback logic — `nextFrameIndex` (which frame is next, loop/stop) + the autoplay cadence constant | Touch React / Zustand / Three.js; own the timer (the `setInterval` lives in `page.tsx`) |
| `store/`         | UI state (selection, filters)          | Hold frame data, do parsing       |
| `components/`    | Rendering, event handling              | Do parsing or coordinate math     |
| `scripts/`       | (F2 ✅ `prep_nuscenes.py`) **Offline, build-time only** — flatten chosen nuScenes-mini frames into static JSON + copy assets; (F2-B) decode LIDAR_TOP `.pcd.bin` and voxel-grid **decimate** the points. NOT runtime. Mirrors Step 11's `generate_predictions.py`. | Run at request time / be a backend server; do coordinate math (decimation is subsampling, not a transform — the real transforms live in `lib/`, tested) |

## COCO Raw Schema Types

External COCO JSON is described by a separate type set in `lib/coco/types.ts`.
These are kept distinct from the internal `Frame` / `Detection2D` types so that
adding another input dataset (nuScenes — see "nuScenes Integration" below) does
not leak through the rest of the app. nuScenes is added *alongside*
COCO (a dataset switcher), not as a replacement, so the Step 11 YOLO / confidence
work stays live. (Since 2026-11-29 the switcher is not rendered: COCO is hidden
from the screen and its code is kept — see "COCO mode hidden".)

```ts
type CocoDataset = {
  images: CocoImage[];
  annotations: CocoAnnotation[];
  categories: CocoCategory[];
};

type CocoImage = { id: number; file_name: string; width: number; height: number };
type CocoAnnotation = {
  id: number;
  image_id: number;
  category_id: number;
  bbox: [number, number, number, number];   // [x, y, width, height]
  score?: number;                            // optional; absent for ground truth
};
type CocoCategory = { id: number; name: string; supercategory?: string };
```

## nuScenes Integration (F2-A ✅, F2-B ✅, F2-C ✅ Done)

Structure/contract notes only; per-feature progress + decisions live in
`post-mvp-checklist.md` (F2). nuScenes replaces *estimated* 3D with *measured* 3D.

**Status (F2-A complete):** pure `lib/` core (`lib/geometry/transforms.ts` +
`projection.ts` + `camera-framing.ts`, `lib/nuscenes/parser.ts` + `types.ts`),
offline prep + sample data (`scripts/prep_nuscenes.py` → `public/sample-data/
nuscenes/nuscenes.json` + `cam_front/`, scene-0916), **and the full UI**: a
Header dataset switcher + Estimated/Measured badge (`Frame.source`), `BBox3D`
rotation, projected 2D + selection sync, a `lib/selectors` distance filter
(`detectionDistance` + `selectIdsWithinDistance`) surfaced via a per-dataset
slider swap, and per-dataset 3D camera framing + fog. Two visible-id sets are
derived in `page.tsx` (2D for Viewer2D/ObjectList, 3D for Viewer3D) so measured
3D-only boxes still render (Edge_F#2 Case 2). Render-verified via Playwright.
The app **opens on nuScenes by default** (`page.tsx` initial `datasetId =
'nuscenes'`) so the landing view is the measured-3D headline; the Header switcher
flips to COCO. (Since 2026-11-29 there is no switcher on screen — "COCO mode hidden".)

**Status (F2-B complete):** the empty `pointCloud` is replaced by the frame's real
**LiDAR_TOP** points. The prep script decodes the `.pcd.bin` sweep (stdlib `struct`,
5×`float32`/point) and **voxel-grid decimates** it (~6.5k pts/frame), carrying the
raw sensor-frame points inline in `nuscenes.json` (`lidar.points`, flat array) plus
the LiDAR `ego_pose` + `calibrated_sensor`. `parseNuScenes` aligns each point to the
boxes — `sensorToGlobal` → `globalToEgo` → `egoToThree` — and emits `Point3D`s with
**no** `detectionId`. Those environment points are always shown
(`selectVisiblePoints`), independent of the box filters. Render-verified: the
concentric LiDAR rings centre on the ego/sensor origin and the boxes sit embedded in
the surrounding cloud. **Next:** F2-C (sequence + tracking).

**Transform pipeline (implemented).** Two outputs are derived from one
GLOBAL-frame annotation, both pure math in `lib/geometry`:
- *3D render coords:* `globalToEgo` (`R_ego⁻¹·(p−t_ego)`, physical z-up) → axis
  flip `egoToThree` `(x,y,z)→(-y,z,-x)` (det=+1 pure rotation: up→y, fwd→−z;
  preserves handedness so quaternions/orientation stay correct). Rotation:
  `globalQuatToEgo` then `egoQuatToThree` (= `q_flip · q_ego`). Size `[w,l,h]`
  (nuScenes) → `[l,w,h]` local-axis order (`nuSizeToLocal`).
- *2D box:* the SAME physical-ego box is projected (`egoToCamera` + intrinsic
  `cameraToPixel`) and the AABB of its 8 projected corners becomes the
  `Detection2D.bbox`. Projection stays in the physical convention (NOT the
  render-flipped frame). A box with any corner behind the camera, or that falls
  fully off-screen, yields **no 2D box but still renders in 3D** — Rule #1 is
  "same object ⇒ same id", not "every 3D has a 2D". See Edge_F#2 Case 1.

- *LiDAR points (F2-B):* points are born in the **LiDAR sensor frame**, so they take
  an extra hop before joining the boxes: `sensorToGlobal` (LiDAR `calibrated_sensor`
  → LiDAR `ego_pose`, the inverse direction of `globalToEgo`) → `globalToEgo` (the
  frame's **CAM_FRONT** `egoPose`, the frame the boxes live in) → `egoToThree`.
  Routing through GLOBAL is deliberate: the LiDAR and camera fire at slightly
  different times, so their `ego_pose`s differ; going via the fixed global frame
  absorbs that offset and keeps points on the boxes (applying the LiDAR calibration
  alone would leave the cm-scale mismatch).

Quaternion order: nuScenes is `[w,x,y,z]`; Three.js / `Detection3D.rotation` is
`[x,y,z,w]`. `quatNuToThree` is the single conversion point (absent → identity).

**Why a prep step at all.** nuScenes is a relational token graph
(`sample → sample_data → {ego_pose, calibrated_sensor}`, `sample_annotation →
instance → category`) and ships large LiDAR files. Traversing/decoding that in the
browser at runtime is impractical and we run no backend. So a **one-time offline
script** (`scripts/`, build-time only — like Step 11's `generate_predictions.py`)
selects a few keyframes from **nuScenes-mini**, flattens the tables, copies the few
camera images, and emits a compact static JSON the browser parses like COCO.

**Where the coordinate math lives.** The prep script does *no* coordinate math — it
only flattens and copies **raw** values. All transforms live in `lib/` TypeScript
(Immutable Rule #3) and are Vitest-tested. The prepped JSON therefore carries the
raw inputs the transforms need:
- 3D boxes in the **global** frame (center, size, rotation quaternion),
- `ego_pose` (global→ego) and `calibrated_sensor` (ego→sensor + camera `intrinsic`),
- the `instance` token per annotation (→ stable id; also the F2-C track id),
- (F2-B) `lidar`: decimated sensor-frame points (flat `[x,y,z,…]`) + the LiDAR's own
  `ego_pose` and `calibrated_sensor` (the two extra poses `sensorToGlobal` consumes).

**Two facts that shape the first slice (verified during planning):**
1. nuScenes annotations are in the **global** frame, so even "boxes only" needs a
   real transform (global→ego) + the z-up→y-up axis convention. There is **no**
   zero-transform path like KITTI Level 1.
2. nuScenes core annotations are **3D-only** — no 2D boxes. To keep the 2D↔3D sync
   signature, `lib/` **projects** each 3D box into the camera image (intrinsic +
   extrinsics) to produce the `Detection2D`. 2D and 3D derive from the **same
   `instance` annotation**, so they share one id → Immutable Rule #1 preserved.

**Phasing** (see F2 in `post-mvp-checklist.md`):
- **F2-A** — measured 3D boxes (global→ego + axis) + projected 2D boxes + 2D↔3D
  sync; `bbox3D.rotation` quaternion; distance filter; `source` badge. `pointCloud`
  stays empty (no fake points). No sequence.
- **F2-B** ✅ — real LiDAR point cloud: decode/decimate `pcd.bin` (offline, voxel grid),
  align in `lib/` via `sensorToGlobal` → `globalToEgo` → `egoToThree`. Environment
  points (no `detectionId`) always render via `selectVisiblePoints`.
- **F2-C** ✅ — sequence + tracking + autoplay: the `instance` token gives cross-frame identity, so
  on nuScenes `selectedObjectId` SURVIVES a frame switch (tracking) and a Timeline play/pause control
  steps the keyframes at ~2 Hz showing the same object move; the 3D camera is held stable (no
  per-frame remount + frozen framing). COCO is unchanged (clears selection, remount-resets). Logic
  split: pure `nextFrameIndex` in `lib/sequence` (Rule #3), timer + dataset-aware policy in `page.tsx`.
  Boxes snap between keyframes (no tween); seams for box-tween and camera-follow are left clean. See
  Edge_F#2 Case 5 (selection persistence) + Case 6 (camera stability).
- **F2-D** ✅ — motion/camera polish on top of F2-C, built on those two seams. **D-1 camera follow:**
  an opt-in Fixed/Follow toggle aims OrbitControls at the selected box (`selectFollowTarget`), falling
  back to the fixed framing when nothing is followable. **D-2 box tween:** during autoplay each box
  glides between keyframes (`lerpVec3`/`slerpQuat`), while paused/scrubbing snaps to the exact measured
  pose (Rule #6); the LiDAR cloud stays per-keyframe. See Edge_F#2 Case 7 + Case 8.

**Filter (F2-A ✅):** a pure **distance** selector in `lib/selectors/distance-filter.ts`
(`detectionDistance` = `|bbox3D.center|`; `selectIdsWithinDistance(detections3D, max)`).
Because the ego→three axis flip is a pure rotation (det = +1), `|center|` is the real
distance in metres from the ego vehicle. The UI **swaps** the slider per dataset
(`filterMode`): nuScenes shows the **Distance** slider (metres, store `maxDistance`,
default `DISTANCE_MAX=90` = "All"); COCO shows the **Confidence** slider. A metre
filter is never shown over COCO's *estimated* depth, and no fake confidence is
injected on nuScenes (confidence = 1.0 annotation) — Immutable Rule #6.

## Parser Validation Rules

`parseCoco(raw)` follows these defensive rules. See `docs/edgecases/Edge_#1.md`
for the discovery history.

| Input shape | Behavior |
|---|---|
| `null` / `undefined` / non-object / missing arrays | `console.warn` and return `[]` |
| `{ images: [], annotations: [], categories: [] }` | return `[]` **without** warn (empty is not an error) |
| `bbox` not array, length ≠ 4, or any entry fails `Number.isFinite` | skip that detection, warn |
| `category_id` with no matching category | skip that detection, warn |
| `score` missing or not finite | confidence falls back to `1.0` |
| Duplicate `Detection2D.id` within a frame | keep the first, skip the rest, warn |
| Duplicate `image.id` across the dataset | keep the first, skip the rest, warn |

`Detection2D.id` is generated deterministically as `` `${imageId}-${annotationId}` ``
so that the same input JSON always produces the same ids — critical for the
2D↔3D selection invariant.


## 2D Viewer SVG Contract

`Viewer2D` renders via `<svg viewBox="0 0 {frame.imageWidth} {frame.imageHeight}">`.
COCO bbox coordinates (`x, y, width, height`) map directly to SVG `<rect>` attributes
with no arithmetic — the browser scales the vector to fit the container automatically.

**Cell-filling wrapper (F3, replaces the Step 9.5 fixed-aspect wrapper).** The
`Viewer2D` wrapper is `w-full h-full`: the `WorkspaceShell` camera cell decides
the size (16:9 on nuScenes, 4:3 on COCO via `cameraAspect`). The SVG still uses
`w-full h-full` with `preserveAspectRatio="xMidYMid meet"`, so a photo whose
ratio differs from the cell (COCO portrait / square) is letter- or pillar-boxed
inside it. Timeline stability — the reason for the old fixed wrapper — now comes
from the shell: the timeline row sits at the bottom of a fixed-height grid, so
it cannot move when a frame switch changes the photo's aspect ratio.

Step 9.5 history: `Viewer2D` was wrapped in an `aspect-[4/3]` container
(mirroring `Viewer3D`) so the grid row height was deterministic and the
Timeline stopped jittering on frame switches.

**Corner tag (F3).** Optional `label` prop renders a `ViewerLabel` in the
top-left corner (`pointer-events-none`, so clicks still reach the wrapper's
deselect handler).

The deselect handler (`onClick={() => onSelect?.(null)}`) lives on the
wrapper `<div>` — **not** on the `<svg>`. This is so that clicks on the
letterbox/pillarbox bands (which appear when the image's aspect ratio
differs from 4:3) also clear the selection; the `<svg>` itself only covers
the inner content area and would miss those bands. `<rect>` (bbox) clicks
still call `stopPropagation`, so bbox clicks resolve to select-only and
never inadvertently bubble to deselect. See `docs/edgecases/Edge_#9.5.md`
Case B for the routing-bug discovery.

Before Phase 1 the SVG used `w-full h-auto`, so the row height tracked each
image's aspect ratio and produced visible Timeline jitter on frame switches.

`Viewer2D` props:
```ts
type Viewer2DProps = {
  frame: Frame;
  selectedId?: string | null;              // highlights the matching bbox (Step 5)
  onSelect?: (id: string | null) => void;  // wire to store.setSelectedObject in Step 5
  visibleIds?: Set<string>;                // Step 7 — only render bboxes whose ids are in the set
  label?: string;                          // F3 — corner name tag ("CAM_FRONT" / "Image")
};
```

`onSelect` receives `setSelectedObject` from the Zustand store (wired in `page.tsx`).
`selectedId` comes from `store.selectedObjectId`. Passing `null` to `onSelect` is the
deselect path ("Clicking empty space deselects" — Step 5 Done when).

Selection highlight: selected bbox renders with white stroke (`#ffffff`), strokeWidth 4,
and a native SVG `feGaussianBlur` glow filter (defined once in `<defs>`, applied per-element).

For known edge cases in the 2D viewer (label overflow, click ambiguity in overlapping
bboxes, etc.), see `docs/edgecases/Edge_#2.md`.

## Sample Data

Sample COCO JSON lives at `public/sample-data/sample.json`. It is a 10-image
subset of **MS COCO val2017** containing only the `person`, `bicycle`, and
`car` classes. Bounding boxes are the original COCO annotations, not synthetic.

- 10 images (real JPEG, ~150–280 KB each)
- 49 annotations (4–6 per image)
- 3 categories (`person`, `bicycle`, `car`)
- Each `image.coco_url` records the upstream source for traceability.

The accompanying `frame_001.jpg ~ frame_010.jpg` files are downloaded copies
of those upstream images, kept under `public/sample-data/` so the dev server
can serve them without an internet round-trip.

**nuScenes sample (F7).** `public/sample-data/nuscenes/` holds all of **nuScenes-mini** in the
prepped, split form described in "Scenes, Chunked Loading and Search (F7)": 10 scenes, 404
keyframes, 18,538 boxes, 2,424 photos — 3,253 files, 152.49 MB. Generated by
`scripts/prep_nuscenes.py` and `scripts/predict_nuscenes.py` from the download at
`C:\data\sets\nuscenes` (outside the repo); both scripts are deterministic. nuScenes is licensed
CC BY-NC-SA 4.0 (non-commercial); the attribution is in the README. The photos are reduced copies
(960×540 WebP) — the originals are not in the repo.

## Testing Boundaries

Tests follow the same layer boundaries as "Separation of Concerns". Each layer has a designated test style.

| Layer            | Test style                | What to verify                                                  |
|------------------|---------------------------|-----------------------------------------------------------------|
| `lib/coco/`      | Unit                      | COCO JSON → `Frame[]` conversion correctness and edge cases     |
| `lib/geometry/`  | Unit                      | 2D bbox → 3D bbox / point cloud math correctness                |
| `lib/selectors/` | Unit                      | Filter semantics; locked invariants (e.g. permissive-empty)     |
| `lib/review/`    | Unit                      | (F4) Record transitions, progress, queue / next box, shortcuts key map, export text, stored-data validation, practice set determinism + scoring |
| `lib/search/`, `lib/scenes/`, `lib/data/` | Unit | (F7) Condition value = the boxes it names; normalisation; hits, order, stepping across scenes; which scenes to request next (a hanging scene does not block the others); cache eviction order |
| Shipped data     | Unit (reads `public/`)    | (F5–F7) The numbers the docs quote are computed from the shipped files (`sample-data.test.ts`, `scene-files.test.ts`): if the data or the rules change, the test says which number moved |
| `store/`         | Unit                      | Actions update state correctly; selectors return expected data. (F4) `review-store`: built per test with an in-memory storage backend (`createReviewStore(backend)`) — save / load / validate / storage failure |
| `lib/replay/`    | Unit                      | (F14) Codec round trip; the point transform equals the app's own transform; drop rule and epoch filter (the scene's description survives a jump inside the scene); buffer pool; nearest photo; box sources; reconnect and restore (an open and a seek given before the connection opens); the receiver against fake sockets; box edges; the render queue; (F14 follow-up) the nearest labelled frame to a moment |
| `apps/replay_server` | JUnit (`./gradlew test`) | (F14) Clock, seek plan, outbound queue, bundle reading and broken bundles, the session with real threads, one real WebSocket round trip. Uses a one-second bundle the tests write themselves |
| `components/`    | (MVP) none                | Rendering is verified manually. Only extracted pure functions are tested |
| Integration      | Starting Step 5           | store + 2D + 3D respond to the same `selectedObjectId`          |

### Invariants the tests must lock down

The two invariants below come from the Immutable Rules. Whenever related code is touched, add a test that pins them.

- `Detection2D.id` and `Detection3D.id` are identical for the same object.
  → In `lib/geometry/`, lock the 2D→3D function's id passthrough with a test.
- `selectedObjectId` is the single source of truth for selection.
  → In store tests, confirm that "2D selection" and "3D selection" mutate the same field.

### Test file location

Place test files in the same directory as the module under test. Do not create a separate `__tests__/` folder.

```
src/lib/coco/
├── parser.ts
├── parser.test.ts         ← same directory
├── types.ts
└── index.ts
```

Reasons:
- The test follows the file when refactored.
- It is obvious at a glance which modules are tested.
- Import paths stay short (`./parser`).

**Exception: cross-module integration tests** live in `tests/integration/` (not co-located with any single module). `vitest.config.ts` covers both paths: `src/**/*.test.ts` and `tests/**/*.test.ts`.

<!-- KO (move to a localized file)
## 테스트 경계

테스트도 "관심사 분리" 표와 같은 레이어 경계를 따른다. 어떤 레이어를 어떤 방식으로 테스트할지가 정해져 있다.

| 레이어            | 테스트 종류         | 무엇을 검증하는가                                  |
|------------------|------------------|--------------------------------------------------|
| `lib/coco/`      | 유닛               | COCO JSON → `Frame[]` 변환의 정확성과 엣지 케이스    |
| `lib/geometry/`  | 유닛               | 2D bbox → 3D bbox / point cloud 수학의 정확성       |
| `store/`         | 유닛               | 액션 호출 시 상태가 올바르게 갱신되는가, 셀렉터 결과   |
| `components/`    | (MVP) 안함         | 렌더링 자체는 수동 확인. 추출된 순수 함수만 테스트    |
| 통합              | Step 5부터         | store + 2D + 3D가 같은 `selectedObjectId`에 반응    |

### 테스트가 잠가야 할 불변 조건

다음 두 가지는 Immutable Rules에서 비롯된 핵심 불변 조건이다. 관련 코드를 만질 때마다 해당 조건을 검증하는 테스트를 추가한다.

- `Detection2D.id`와 `Detection3D.id`는 같은 객체에 대해 동일하다.
  → `lib/geometry/`에서 2D→3D 변환 함수가 id를 그대로 전달하는지 테스트로 잠근다.
- `selectedObjectId`는 선택의 단일 진실 공급원이다.
  → store 테스트에서 2D 선택과 3D 선택이 같은 필드를 갱신하는지 확인.

### 테스트 파일 위치

테스트 파일은 테스트 대상 모듈과 같은 디렉토리에 둔다. 별도 `__tests__/` 폴더는 만들지 않는다.

이렇게 두는 이유:
- 리팩토링 시 파일과 테스트가 함께 이동한다.
- 어떤 모듈이 테스트되고 있는지 한눈에 보인다.
- import 경로가 짧다 (`./parser`).
-->

```
