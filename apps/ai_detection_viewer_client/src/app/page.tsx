'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode, type ComponentProps } from 'react';
import { AUTOPLAY_INTERVAL_MS, nextFrameIndex } from '@/lib/sequence';
import {
  detectionDistance,
  selectClassCounts,
  selectConfidenceBuckets,
  selectIdsWithinDistance,
  selectVisibleDetectionIds,
  selectVisibleDetectionIds3D,
} from '@/lib/selectors';
import { Viewer2D } from '@/components/viewer-2d';
import {
  CameraStrip,
  CameraStripPlaceholder,
  useActiveCamera,
  usePhotoPreload,
  type CameraThumb,
} from '@/components/camera';
import { PathLegend, useSelectedPath, Viewer3D } from '@/components/viewer-3d';
import { ObjectList } from '@/components/object-list';
import { Filters } from '@/components/filters';
import { Header, type DatasetId } from '@/components/header';
import { useDataset, useFramePoints, useScenes } from '@/components/dataset';
import { LanguageButton, useLang, useLanguageSetup, useTr } from '@/components/language';
import { ScenePicker, type SceneStat } from '@/components/scenes';
import { ExploreBar, ExploreResults, SearchPanel } from '@/components/explore';
import {
  STREAM_LABEL_3D,
  StreamBar,
  StreamCover,
  StreamDetails,
  StreamLayers,
  StreamPanel,
  StreamPhoto,
  StreamStatus,
  StreamTimeline,
  streamBoxNote,
  useStream,
} from '@/components/replay';
import { frameAfterStream, frameTimeUs } from '@/lib/replay/moment';
import { Timeline, type TimelineBadge } from '@/components/timeline';
import { AnalyticsPanel } from '@/components/analytics';
import { PANEL_CLASS, WorkspaceShell } from '@/components/workspace';
import {
  EditViews,
  EDIT_BLOCK_MESSAGES,
  EditBar,
  EditPanel,
  useBoxDraft,
  useBoxEditor,
  useDraftFrame,
  useEditShortcuts,
  useEditCountIn,
  useEditedFrames,
  useEditedSummary,
  useStoredEdits,
} from '@/components/box-edit';
import {
  BoxColorLegend,
  EvaluationHeadline,
  EvaluationPanel,
  EvaluationReport,
  IouChoice,
  ModeSwitch,
  OverlayLegend,
  ResultList,
  SelectedResult,
  useFrameResults,
  useSettledValue,
  type PredictionsState,
  type NotEvaluatedBox,
  type WorkMode,
} from '@/components/evaluation';
import {
  SampleBar,
  SampleList,
  SamplePanel,
  useSampleCheckController,
} from '@/components/sample-check';
import {
  DetectionResultsPanel,
  MatchChoice,
  ModelBoxLegend,
  ModelMenu,
  ResultFileDialogs,
  ResultList3D,
  useDetectionResults,
  useDetectionScoring,
  useModelBoxesOnScreen,
} from '@/components/detection-results';
import { DEFAULT_MIN_SCORE_3D, scoreSliderRange } from '@/lib/detection3d';
import {
  DETECTION_CLASS_CHIPS,
  NUSCENES_DETECTION_RULES,
  SAMPLE_RESULT_FILE,
  SPLIT_TEXT,
  describeAccepted,
  describeCoverage,
  describeResultFile,
  formatFileSize,
  frameWithModelBox,
  knownFramesOf,
  selectLabelIdsOfClasses,
} from '@/lib/nuscenes/results';
import { toSampleVerdict } from '@/lib/sampling';
import {
  BICYCLE_RACK_CLASS,
  DEFAULT_MIN_SCORE,
  IOU_THRESHOLD,
  cameraOfPredictionId,
  compareByDistance,
  frameOfPredictionId,
  describeOtherViews,
  describeUnappliedEdits,
  evaluateFrames,
  evaluateScenes,
  findResult,
  formatPercent,
  isPredictionId,
  outcomeCountLabel,
  recallOf,
  selectionIdOf,
  summarizeDrives,
  visibilityText,
  type EvalKind,
  type EvaluationRules,
} from '@/lib/evaluation';
import { DISTANCE_MAX } from '@/lib/ui/distance';
import {
  camerasByBestView,
  cameraShortName,
  cameraViews,
  frameAsCamera,
  inDisplayOrder,
  preloadOrder,
  stepCamera,
} from '@/lib/cameras';
import {
  ExportMenu,
  ImportDialog,
  PracticeScoreCard,
  usePracticeCloseness,
  usePracticeMode,
  useRejectedWalk,
  useReviewImport,
  QueueBar,
  ReviewControls,
  ReviewProgress,
  ReviewReasons,
  UTF8_BOM,
  downloadTextFile,
  useReviewShortcuts,
} from '@/components/review';
import {
  SHORTCUT_KEYS,
  buildQueue,
  buildSceneReviewExport,
  getReview,
  getReviewBlock,
  lookedLongEnough,
  nextFrameWithUnreviewed,
  nextUnreviewed,
  nextUnsure,
  orderBoxes,
  resetWording,
  exportReach,
  escapeHint,
  escapeTarget,
  reviewExportFilename,
  reviewExportToCsv,
  reviewExportToJson,
  scorePractice,
  stepInQueue,
  summarizeProgress,
  countRejectedLeft,
  boxCloseness,
  verdictsOfFrame,
  type QueueOrder,
  type RejectReason,
  type ReviewAction,
  type ReviewExportFileType,
  type ReviewScope,
  type Verdict,
} from '@/lib/review';
import { REVIEW_STORAGE_KEY, useReviewStore, useViewerStore } from '@/store';
import { stepScene } from '@/lib/scenes';
import {
  SEARCH_PRESETS,
  conditionValue,
  describeValue,
  highlightedBoxIds,
  matchesCondition,
  needsEvaluation,
  resultsForConditions,
  searchScenes,
  foldMoments,
  sortHits,
  stepHit,
  stepMoment,
  type HitOrder,
  type SearchCondition,
  type SearchFrameContext,
  type SearchHit,
  type SearchScene,
} from '@/lib/search';
import type { Frame, Point3D } from '@/lib/types';

// Static sample sources. Everything is served from /public; there is no
// backend (nuScenes was flattened offline by scripts/prep_nuscenes.py).
//  - COCO: one file with every frame.
//  - nuScenes (F7): a catalog of scenes; each scene's boxes, each frame's
//    points and photos are fetched as they are needed (see `useScenes`).
const COCO_SOURCE = '/sample-data/sample.json';
const NUSCENES_CATALOG = '/sample-data/nuscenes/scenes.json';
// The scene the app opens on. Its first ten frames are the ten frames the app
// shipped before F7, so saved reviews and familiar numbers are where they were.
const DEFAULT_SCENE = 'scene-0916';

// (F6, F7) How many frames ahead of the current one the photos and point
// clouds are fetched in the background. One frame is six photos plus a points
// file (~300 KB); playback moves every half second. Three frames is 1.5 s of
// lead — enough at ordinary speeds without downloading a scene nobody plays.
const PRELOAD_FRAMES_AHEAD = 3;
// (F7) How much fetched data is held in memory; older entries are dropped (and
// are still in the browser's HTTP cache). With ten frames nothing was dropped;
// with 404 that would grow without end.
const POINT_CLOUDS_KEPT = 24; // frames (~0.4 MB of points each)
const PHOTOS_KEPT = 72; // photos = 12 frames × 6 cameras

// (F7) How long the score slider must rest before all scenes are re-scored.
const ALL_SCENES_SETTLE_MS = 250;

const NO_FRAMES: Frame[] = [];
const NO_POINTS: Point3D[] = [];
const NO_CLASS_FILTER = new Set<string>();
const NO_HITS: SearchHit[] = [];
const NO_KIND_FILTER: ReadonlySet<EvalKind> = new Set();
// (F10) The class chips while uploaded 3D results are on screen: the ten names
// a result file uses (`pedestrian`, not the labels' `person`).
const DETECTION_CHIPS: string[] = [...DETECTION_CLASS_CHIPS];
// (F7) Explore: the wire colour of boxes that do NOT count toward the search.
const SEARCH_DIM_COLOR = '#52525b'; // zinc-600
// (F7) Conditions about the model (missed labels, false alarms) are offered
// in Explore. They are evaluated at the default rules, not the slider's.
const MODEL_CONDITIONS = true;
const DEFAULT_EVALUATION_RULES: EvaluationRules = {
  minScore: DEFAULT_MIN_SCORE,
  iouThreshold: IOU_THRESHOLD,
};

// Set intersection (no Set.prototype.intersection in our target runtimes).
const intersectIds = (a: Set<string>, b: Set<string>): Set<string> =>
  new Set([...a].filter((id) => b.has(id)));

export default function Index() {
  // (F12) The language of the sentences on screen. Names and terms stay English.
  useLanguageSetup();
  const t = useTr();
  const lang = useLang();
  // The active dataset. COCO and nuScenes coexist in the code (F2-A): a switcher
  // in the Header flips this, which re-runs the loader below. Default = nuScenes
  // so the app opens on the measured-3D headline feature.
  // (2026-11-29) COCO is HIDDEN: the Header no longer lists it (its `DATASETS`),
  // so there is no switcher on screen and this stays 'nuscenes'. Every COCO
  // branch below is kept, unreachable from the UI, and comes back by listing
  // COCO there again. No screen check exercises those branches any more — check
  // them by hand before relying on them.
  const [datasetId, setDatasetId] = useState<DatasetId>('nuscenes');
  // (F2-C) Autoplay: step through the keyframe sequence on a timer. Only
  // meaningful on nuScenes, where objects keep their `instance` id across frames
  // (track id) so playing shows real motion; COCO frames are independent.
  const [isPlaying, setIsPlaying] = useState(false);
  // (F2-D-1) Camera mode. 'fixed' = the F2-C frozen overview (default + fallback);
  // 'follow' = keep the SELECTED object centered as it moves across keyframes.
  // A pure VIEW flag — separate from `selectedObjectId`, so Immutable Rule #2
  // (single selection field) is untouched. nuScenes only (see the Timeline +
  // Viewer3D wiring below); reset to 'fixed' on a dataset switch.
  const [cameraMode, setCameraMode] = useState<'fixed' | 'follow'>('fixed');
  // (F9) Draw the path of the selected object through the scene (3D view and
  // top view). A VIEW flag like `cameraMode`: page-level, not saved, and WHOSE
  // path is always `selectedObjectId` (Rule #2). Off by default — with it off
  // the 3D scene holds nothing it did not hold before F9.
  const [showPath, setShowPath] = useState(false);
  // (F4) How the object list / review queue is ordered. A VIEW preference, like
  // `cameraMode`: page-level, not saved, reset on a dataset switch.
  const [queueOrder, setQueueOrder] = useState<QueueOrder>('scene');
  // (F4-D) Camera image: zoom on the selected box (default) or the full frame.
  // In the full frame a distant box is ~14×25 px — too small to judge — so
  // review starts zoomed; Z or the corner toggle shows the whole photo. A VIEW
  // flag, like `cameraMode`: no effect on selection (Rule #2).
  const [cameraZoom, setCameraZoom] = useState(true);
  // (F4-F) Practice mode: the same nuScenes scene with a few boxes deliberately
  // made wrong (lib/review/practice), to practise — and score — catching errors.
  //  - `practice` is what the user ASKED for (the toggle);
  //  - `plantedErrors` is set together with `frames`, so it says what the data
  //    on screen actually IS: null = the real annotations, an array = the
  //    practice set and its answer key.
  // Everything that must stay honest (badge, labels, review scope, export flag)
  // keys on `plantedErrors`, never on the toggle — so nothing can claim
  // "practice" or "measured" for one render while the other data is still shown.
  // The toggle is remembered for this tab (`usePracticeMode`): a reload used to
  // turn practice off silently, and the next "A" then went to the REAL records.
  const [practice, setPractice] = usePracticeMode();
  // (F7) Which nuScenes scene the user asked for; null = the default scene. The
  // scene actually ON SCREEN is `scenes.onScreen` — it lags this while the
  // requested scene is still loading, so the workspace (and its 3D canvas) is
  // never replaced by a loading placeholder when switching scenes.
  const [requestedScene, setRequestedScene] = useState<string | null>(null);
  // The data. Two loaders, one in use at a time (the other gets no url):
  //  - COCO: one file (`useDataset`).
  //  - nuScenes: the catalog, the scene on screen, and — in the background —
  //    every other scene's boxes (`useScenes`).
  // `frames` holds FINAL frames ready to render: COCO frames with estimated 3D,
  // nuScenes frames with measured 3D and their points still to be fetched.
  const coco = useDataset('coco', datasetId === 'coco' ? COCO_SOURCE : null, false);
  const scenes = useScenes(
    datasetId === 'nuscenes' ? NUSCENES_CATALOG : null,
    requestedScene,
    DEFAULT_SCENE,
    practice,
  );
  const sceneOnScreen = datasetId === 'nuscenes' ? scenes.onScreen : null;
  // (F8) `sceneFrames` are the frames as the DATA has them. `frames` (below,
  // once the mode is known) are the same frames with the reviewer's box
  // edits laid over — in review mode only.
  const sceneFrames: Frame[] | null =
    datasetId === 'coco'
      ? coco.frames
      : scenes.status === 'ready'
        ? (sceneOnScreen?.frames ?? NO_FRAMES)
        : null;
  const plantedErrors = sceneOnScreen?.plantedErrors ?? null;
  // (usage finding #28) Practice: the frame whose answers were revealed. Kept
  // here, not in the practice card: the card is not mounted while the editor
  // is open, and the answers must stay revealed across the editor. A new frame
  // hides them again (as before); so does leaving practice mode.
  const [answersFrameId, setAnswersFrameId] = useState<string | null>(null);
  const error = datasetId === 'coco' ? coco.error : scenes.error;
  // Every scene whose boxes are in memory (the one on screen first, the others
  // as they arrive in the background).
  const sceneLibrary = scenes.library.scenes;
  // (F5) What the workspace is used for: reviewing the labels, or evaluating a
  // camera detector against them. A VIEW setting like `cameraMode` — the frame
  // and the selected object are shared by both modes (Rule #2: still one
  // `selectedObjectId`). nuScenes only; reset to 'review' on a dataset switch.
  const [mode, setMode] = useState<WorkMode>('review');
  // (F8) The frames everything on screen is drawn from. In review mode the
  // stored box edits are laid over the data's own boxes (the data itself is
  // never changed). In evaluate and explore mode they are NOT: every number
  // those modes report — and the sample check's population — is computed from
  // the dataset's boxes, whatever was edited (those modes also read
  // `sceneLibrary`, which is never overlaid). Practice edits are kept apart
  // from edits of the real annotations, like the practice verdicts.
  const storedEdits = useStoredEdits(plantedErrors ? 'nuscenes-practice' : 'nuscenes');
  const frames = useEditedFrames(
    sceneFrames,
    storedEdits.edits,
    datasetId === 'nuscenes' && mode === 'review',
  );
  // The model's predictions for the scene on screen. They arrive with the scene
  // but are independent of it: if they fail, review still works (F5).
  const scenePredictions = sceneOnScreen?.predictions ?? null;
  const scenePredictionsError = sceneOnScreen?.predictionsError ?? null;
  const predictions = useMemo<PredictionsState>(() => {
    if (datasetId !== 'nuscenes') return { status: 'none', set: null, error: null };
    if (!sceneOnScreen) return { status: 'loading', set: null, error: null };
    if (scenePredictions) return { status: 'ready', set: scenePredictions, error: null };
    return {
      status: 'failed',
      set: null,
      error:
        scenePredictionsError ??
        t('This scene has no predictions file.', '이 장면에는 모델 예측 파일이 없습니다.'),
    };
  }, [datasetId, sceneOnScreen, scenePredictions, scenePredictionsError, t]);
  // (F5) Which outcomes the result list and the camera image show (empty = all
  // four, the same convention as `visibleClasses`). A VIEW filter of evaluate
  // mode; it never changes a number.
  const [shownKinds, setShownKinds] = useState<ReadonlySet<EvalKind>>(() => new Set());
  // (F7) Explore mode: the search conditions (all must hold) and how the result
  // list is ordered. VIEW state of the page, like the mode itself — the store is
  // not involved, and the selected frame / object are still the store's single
  // ones (a result row that is "open" simply IS the selected frame).
  const [conditions, setConditions] = useState<SearchCondition[]>([]);
  const [hitOrder, setHitOrder] = useState<HitOrder>('scene');
  // A frame to open once its scene is on screen (a search result in another
  // scene). (F7.5) `objectId`: what to select in that frame once it is open —
  // a sampled model box in another scene.
  const [pendingFrame, setPendingFrame] = useState<{
    scene: string;
    frameId: string;
    objectId?: string;
  } | null>(null);
  // (F7.5) The overlap a model box needs to count as having found a label: this
  // tool's default (0.3) or the usual benchmark value (0.5). A VIEW setting of
  // evaluate mode, like the mode itself: not stored, reset by Reset and by a
  // dataset switch. Explore and the sample check do not read it (fixed rules).
  const [iouThreshold, setIouThreshold] = useState(IOU_THRESHOLD);
  // (F10) Its 3D counterpart: how close a model box's centre must be to a
  // label's to count as having found it (one of the benchmark's four
  // distances). A VIEW setting too; rests at the distance the benchmark
  // measures its errors at.
  const [matchThreshold, setMatchThreshold] = useState(NUSCENES_DETECTION_RULES.errorThreshold);
  // (F7.5) The sample check: judging a random sample of the false alarms that
  // have no label nearby. A state of evaluate mode (not a fourth mode); a VIEW
  // setting like the mode itself. Which box is being judged is NOT stored — it
  // is `selectedObjectId` (Rule #2).
  const [sampleChecking, setSampleChecking] = useState(false);
  // (F7.5) The evaluation report is open (laid over the list and the 3D view).
  // A VIEW flag of evaluate mode.
  const [reportOpen, setReportOpen] = useState(false);
  // (usage findings #16 / #29) The large photo is folded away so the details
  // panel gets its height (232 → 465 px on a 1536×700 window). A VIEW flag
  // like the two above: not stored, so a reload opens with the photo shown.
  // It is the same in every mode — the switch sits in the details panel's
  // title row whichever panel that is.
  const [photoHidden, setPhotoHidden] = useState(false);

  // (F2-C) Whether the active dataset tracks objects across frames. nuScenes ids
  // are `instance` tokens — stable for the SAME object across frames — so the
  // object selection should SURVIVE a frame switch (and re-highlight if the
  // object leaves then re-enters). COCO ids are `imageId-annId`, unstable across
  // frames, so its selection is cleared on every switch (Edge_#5 Case 6). This
  // one flag drives both the selection-persistence and the camera-stability
  // (no-remount) branches below.
  const tracksAcrossFrames = datasetId === 'nuscenes';

  const selectedFrameId = useViewerStore((s) => s.selectedFrameId);
  const setSelectedFrame = useViewerStore((s) => s.setSelectedFrame);
  const selectedObjectId = useViewerStore((s) => s.selectedObjectId);
  const setSelectedObject = useViewerStore((s) => s.setSelectedObject);
  const confidenceThreshold = useViewerStore((s) => s.confidenceThreshold);
  const setConfidenceThreshold = useViewerStore((s) => s.setConfidenceThreshold);
  const visibleClasses = useViewerStore((s) => s.visibleClasses);
  const toggleClass = useViewerStore((s) => s.toggleClass);
  const maxDistance = useViewerStore((s) => s.maxDistance);
  const setMaxDistance = useViewerStore((s) => s.setMaxDistance);
  const resetFilters = useViewerStore((s) => s.resetFilters);

  // (F4) Review records. They live in their own persisted store; WHICH box an
  // action applies to is always derived here from `selectedFrameId` +
  // `selectedObjectId` — there is no separate "box under review" state
  // (Immutable Rule #2).
  const reviewsByScope = useReviewStore((s) => s.reviews);
  const setVerdict = useReviewStore((s) => s.setVerdict);
  const toggleReason = useReviewStore((s) => s.toggleReason);
  const setNote = useReviewStore((s) => s.setNote);
  const clearReview = useReviewStore((s) => s.clearReview);
  const resetReviewScope = useReviewStore((s) => s.resetScope);
  const reviewStorageFailed = useReviewStore((s) => s.storageFailed);
  // Practice verdicts are about modified boxes; they live in their own scope
  // and never mix with verdicts on the real annotations.
  const reviewScope: ReviewScope = plantedErrors ? 'nuscenes-practice' : 'nuscenes';
  const reviews = reviewsByScope[reviewScope];

  // (F4) Load saved reviews AFTER mount. The store starts empty on both the
  // server render and the browser's first render, so the two match; this effect
  // then fills it from localStorage (see `skipHydration` in review-store).
  //
  // The same storage is shared by every tab of this app. Each tab keeps its own
  // in-memory copy and saves ALL records on every change, so without syncing, a
  // tab that was opened earlier would overwrite what another tab saved since
  // (verified: 3 approvals made in tab A vanished after one verdict in tab B).
  // The browser fires `storage` in the OTHER tabs whenever one tab writes;
  // re-reading then keeps every tab on the latest records.
  useEffect(() => {
    void useReviewStore.persist.rehydrate();
    const onStorage = (event: StorageEvent) => {
      // key === null means the whole storage was cleared.
      if (event.key === REVIEW_STORAGE_KEY || event.key === null) {
        void useReviewStore.persist.rehydrate();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Auto-select frames[0] when no valid frame is selected. Edge_#3 Case 3 (a):
  // the timeline policy is "always exactly one frame selected" — there is no
  // null path. Also self-heals if selectedFrameId points to an id that no
  // longer exists in the current data (dev hot-reload, dataset swap), which
  // would otherwise leave the page stuck on the "Selecting frame…" placeholder.
  useEffect(() => {
    if (!frames || frames.length === 0) return;
    const exists =
      selectedFrameId !== null && frames.some((f) => f.id === selectedFrameId);
    if (!exists) {
      setSelectedFrame(frames[0].id);
    }
  }, [frames, selectedFrameId, setSelectedFrame]);

  // (F7) When the frames change under the selection (another scene arrived) the
  // stored frame id is not in them for one render, until the effect above has
  // run. The first frame stands in for that render — returning "no frame" would
  // show the loading placeholder and tear the 3D canvas down.
  const storedFrame = useMemo(() => {
    if (!frames) return null;
    return frames.find((f) => f.id === selectedFrameId) ?? frames[0] ?? null;
  }, [frames, selectedFrameId]);
  // (F8) While a box is being dragged in the top view it is laid over this ONE
  // frame, so the 3D view and the six photos follow the drag — they are drawn
  // from `currentFrame` like always. `storedFrame` is the same frame without
  // the drag: an element of `frames`, used where the frame's PLACE in the
  // sequence matters (what to fetch ahead).
  const boxDraft = useBoxDraft();
  const currentFrame = useDraftFrame(storedFrame, boxDraft.draft);
  // The frame everything on screen is about. Use this — not the store's
  // `selectedFrameId` — wherever "the current frame" is meant.
  const currentFrameId = currentFrame?.id ?? null;

  // Class chips must stay reachable across frames even if the active frame
  // doesn't contain the class. Edge_#7.md Case 1 Option A. Iterates detections3D
  // (the superset): on nuScenes a class may appear only on a 3D-only box (no 2D
  // projection), and it must still be toggleable. COCO is 1:1 so this is
  // identical to iterating detections2D.
  const allClasses = useMemo(() => {
    if (!frames) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const frame of frames) {
      for (const d of frame.detections3D) {
        if (!seen.has(d.class)) {
          seen.add(d.class);
          out.push(d.class);
        }
      }
    }
    // (F7) The class filter is kept across scenes, and scenes do not share all
    // classes. A class that is switched ON but absent from this scene still
    // gets its chip — otherwise the filter would hide boxes with nothing on
    // screen to show why, or to undo it.
    for (const name of visibleClasses) {
      if (!seen.has(name)) {
        seen.add(name);
        out.push(name);
      }
    }
    return out;
  }, [frames, visibleClasses]);

  const frameIndex = useMemo(() => {
    if (!frames || !currentFrame) return 0;
    return frames.findIndex((f) => f.id === currentFrame.id) + 1;
  }, [frames, currentFrame]);

  // (F2-D-2) The NEXT keyframe in the sequence (the one autoplay would advance
  // to), so each tracked box can tween from its current pose toward its
  // next-keyframe pose. nuScenes only (COCO frames are independent → no tween);
  // null when there is no meaningful "next" (single frame / no selection yet).
  const nextFrame = useMemo(() => {
    if (!tracksAcrossFrames || !frames || frames.length <= 1) return null;
    const idx = frames.findIndex((f) => f.id === currentFrameId);
    const next = nextFrameIndex(idx, frames.length, { loop: true });
    return next === null ? null : frames[next];
  }, [tracksAcrossFrames, frames, currentFrameId]);

  // (F4) Review applies to MEASURED 3D boxes only. COCO's 3D is estimated from
  // 2D — there is no annotated 3D box to approve or reject (Rule #6) — so on
  // COCO none of the review UI is rendered and the page looks as it did in F3.
  const reviewEnabled =
    datasetId === 'nuscenes' && frames?.[0]?.source === 'nuscenes-measured';
  // (F5) Evaluate mode is on screen. Needs the same measured labels as review,
  // and the REAL ones: a practice set has deliberately wrong labels and cannot
  // be the answer key for a model (keyed on `plantedErrors`, i.e. on the data
  // actually shown, like every other honesty check).
  const evaluating = mode === 'evaluate' && reviewEnabled && plantedErrors === null;
  // (F7) Explore mode is on screen. It searches the dataset's REAL boxes in
  // every scene, so — like evaluate — it is not available on a practice set.
  const exploring = mode === 'explore' && reviewEnabled && plantedErrors === null;
  // (F14) Stream mode is on screen: a recorded drive replayed by the replay
  // server. Like explore and evaluate, not available on a practice set.
  const streaming = mode === 'stream' && reviewEnabled && plantedErrors === null;
  // ---- (F10) Uploaded 3D detection results ---------------------------------
  // Every frame of the app, by scene: what an uploaded result file is read
  // against. `null` until every scene has arrived or failed (`knownFramesOf`).
  const knownFrames = useMemo(
    () => knownFramesOf(scenes.catalog?.scenes, scenes.library.states, sceneLibrary),
    [scenes.catalog, scenes.library.states, sceneLibrary],
  );
  // The filter bar belongs to the model on screen: its class chips change
  // vocabulary (label classes ↔ the detection task's ten names) and its score
  // slider changes model. Both start over when the model changes. Outside
  // Evaluate nothing is touched — entering it sets them (`handleSelectMode`).
  const applyModelFilters = useCallback(
    (model: 'shipped' | 'uploaded') => {
      if (mode !== 'evaluate') return;
      resetFilters();
      setMaxDistance(maxDistance); // the distance filter is review mode's (Edge_F#5 Case 1)
      setConfidenceThreshold(model === 'uploaded' ? DEFAULT_MIN_SCORE_3D : DEFAULT_MIN_SCORE);
      setShownKinds(new Set()); // the outcome chips are the other model's list
    },
    [mode, resetFilters, setMaxDistance, maxDistance, setConfidenceThreshold],
  );
  const handleResultsAccepted = useCallback(() => applyModelFilters('uploaded'), [applyModelFilters]);
  // The uploaded results live NEXT TO the shipped 2D predictions (`predictions`
  // above is not touched). A hook above the early return below, like every hook.
  const detection = useDetectionResults(knownFrames, handleResultsAccepted);
  // Evaluate is showing the uploaded 3D results instead of the shipped 2D
  // model. Every branch below asks THIS — "is a 3D result on screen" — and
  // never "is this nuScenes".
  const showing3D = evaluating && detection.active && detection.loaded !== null;
  const loadedResults = showing3D ? detection.loaded : null;
  // (F7.5) The sample check is on screen. (F10) It and the report are about
  // the shipped 2D model: neither is on screen while 3D results are.
  const sampleCheckOn = evaluating && sampleChecking && !showing3D;
  const reportOn = evaluating && reportOpen && !sampleChecking && !showing3D;
  // (F10) What the panes show of the uploaded results: the frame's model boxes
  // at the filter bar's score and classes, the selected one (resolved from the
  // one `selectedObjectId`, and dropped when it leaves the screen), and — the
  // results SCORED against the labels by the benchmark's rules: counts, AP,
  // errors, the rows of the list, the colours of the 3D view. All derived in
  // the two hooks; every scene's frames are the dataset's own (no edits).
  const deselectObject = useCallback(() => setSelectedObject(null), [setSelectedObject]);
  const { frame: modelBoxes, selected: selectedModelBox } = useModelBoxesOnScreen({
    loaded: loadedResults,
    frames,
    frame: currentFrame,
    minScore: confidenceThreshold,
    classes: visibleClasses,
    selectedObjectId,
    deselect: deselectObject,
  });
  const scoringScenes = useMemo(
    () =>
      (scenes.catalog?.scenes ?? []).flatMap((info) => {
        const loaded = sceneLibrary.get(info.name);
        // (step C) The split comes with the scene from the catalog (data, not a list in the code).
        return loaded ? [{ name: info.name, frames: loaded.frames, split: info.split }] : [];
      }),
    [scenes.catalog, sceneLibrary],
  );
  // (F10 step C) The two dialogs of the upload, as data: the question before a
  // file that was read is used, and the reason a file cannot be. The sentences
  // are built in `lib/nuscenes/results/dialog-text`; nothing here is a hook
  // below the early return.
  const splitOfScene = useCallback(
    (name: string) => scenes.catalog?.scenes.find((info) => info.name === name)?.split ?? null,
    [scenes.catalog],
  );
  const resultDialog = useMemo(
    () =>
      detection.candidate
        ? describeResultFile({
            fileName: detection.candidate.fileName,
            fileSize: detection.candidate.fileSize,
            readMs: detection.candidate.readMs,
            summary: detection.candidate.summary,
            splitOf: splitOfScene,
            inUse: detection.loaded?.fileName ?? null,
            lang,
          })
        : null,
    [detection.candidate, detection.loaded, splitOfScene, lang],
  );
  const rejectedFile = useMemo(
    () =>
      detection.upload.status === 'rejected'
        ? {
            fileName: detection.upload.fileName,
            fileSize: formatFileSize(detection.upload.fileSize),
            message: detection.upload.message,
            accepts: describeAccepted(scenes.catalog?.scenes.length ?? 0, lang),
          }
        : null,
    [detection.upload, scenes.catalog, lang],
  );
  const scoring = useDetectionScoring({
    loaded: loadedResults,
    scenes: scoringScenes,
    currentScene: sceneOnScreen?.info.name ?? null,
    frame: currentFrame,
    threshold: matchThreshold,
    minScore: confidenceThreshold,
    kinds: shownKinds,
    classes: visibleClasses,
    selectedObjectId,
    shownBoxes: modelBoxes.shown,
  });
  // The selected RESULT: a found label and the model box that found it are one.
  const selectedRow3D = scoring?.selectedRow ?? null;
  // (F10) The model box of the selected result, projected into the photos under
  // its own id — so the photo goes to the camera that sees it and draws it,
  // exactly as it does for a selected label. Only that one box (Rule #5).
  const photoModelBox = useMemo(() => {
    const id = selectedRow3D?.boxId ?? selectedModelBox?.id ?? null;
    return id === null ? null : (modelBoxes.shown.find((box) => box.id === id)?.box ?? null);
  }, [selectedRow3D, selectedModelBox, modelBoxes]);
  const photoFrame = useMemo(
    () => (currentFrame && photoModelBox ? frameWithModelBox(currentFrame, photoModelBox) : currentFrame),
    [currentFrame, photoModelBox],
  );

  // (F6) Which camera the camera cell shows. A VIEW setting (not a selection,
  // Rule #2): it follows the selected object — the photo that shows the box is
  // put on screen — and a thumbnail click overrides it until the selection or
  // the frame changes. The same in both modes: evaluate mode scores every
  // camera's photo, and shows the one on screen.
  // (F7.5) A selected model box names its own photo (its id carries the camera).
  const { activeCamera, setCamera, resetCamera } = useActiveCamera(
    photoFrame,
    selectedObjectId,
    true,
    cameraOfPredictionId(selectedObjectId),
  );
  // The current frame AS THAT CAMERA SEES IT: its photo and its 2D boxes in
  // the usual fields. Everything that deals with one photo (the 2D viewer,
  // the 2D filter, the details panel's 2D row) takes this frame; everything
  // about the objects themselves (3D view, list, review) takes `currentFrame`.
  const viewFrame = useMemo(
    () => (photoFrame ? frameAsCamera(photoFrame, activeCamera) : null),
    [photoFrame, activeCamera],
  );
  // The frame's cameras in look-around order (thumbnail row, [ / ] keys).
  // One entry for a single-camera frame (COCO, old sample files): no row.
  const cameraRow = useMemo(
    () => (photoFrame ? inDisplayOrder(cameraViews(photoFrame), (view) => view.name) : []),
    [photoFrame],
  );
  // (F6) The most cameras any frame of the dataset has. The thumbnail row is
  // laid out for this many, and is shown whenever it is more than one — also on
  // a frame that happens to have fewer — so the panes do not move from frame to
  // frame when the data is uneven (Edge_F#6 Case 2). COCO: 1 → no row.
  const cameraSlots = useMemo(
    () => (frames ? frames.reduce((max, frame) => Math.max(max, cameraViews(frame).length), 0) : 0),
    [frames],
  );
  // Fetch the coming frames' photos in the background (nuScenes only: the
  // frames that have several cameras).
  const preloadUrls = useMemo(() => {
    if (!frames || !storedFrame?.cameras) return [];
    return preloadOrder(frames, frames.indexOf(storedFrame), PRELOAD_FRAMES_AHEAD);
  }, [frames, storedFrame]);
  usePhotoPreload(preloadUrls, PHOTOS_KEPT);
  // (F7) The current frame's point cloud. nuScenes frames arrive without their
  // points (85 % of the data); they are fetched per frame, the same few frames
  // ahead as the photos. COCO frames carry their points and pass through.
  const framePoints = useFramePoints(frames, storedFrame, PRELOAD_FRAMES_AHEAD, POINT_CLOUDS_KEPT);
  const framePointList = framePoints.points;
  // The frame as the 3D view draws it: the same boxes, with the fetched points.
  // Until they arrive the boxes are drawn without a cloud (and the name tag
  // says so) — never with another frame's points.
  const frame3D = useMemo(
    () =>
      currentFrame && currentFrame.pointCloudSource
        ? { ...currentFrame, pointCloud: framePointList ?? NO_POINTS }
        : currentFrame,
    [currentFrame, framePointList],
  );

  // In evaluate mode the store's `confidenceThreshold` is the MODEL's minimum
  // score (set on entering, see `handleSelectMode`). It must not filter the
  // labels — they carry a placeholder confidence, not a score — and the
  // distance slider is not shown, so the distance filter is off as well.
  // (F7) Explore mode shows no class / distance controls (its bar holds the
  // search), so none of those filters may hide boxes there.
  const labelThreshold = evaluating || exploring ? 0 : confidenceThreshold;
  const labelMaxDistance = evaluating || exploring ? DISTANCE_MAX : maxDistance;
  // (F10) With 3D results on screen the chips are detection classes, which a
  // label does not carry: the labels are filtered through the class table
  // instead (`selectLabelIdsOfClasses`, below).
  const labelClasses = exploring || showing3D ? NO_CLASS_FILTER : visibleClasses;

  // Distance filter (F2-A): ids of 3D boxes within maxDistance of the ego
  // vehicle. On COCO this passes everything (estimated centers are well within
  // the 90 m default) so it is a no-op there; on nuScenes it is the real filter.
  const withinDistance = useMemo(
    () =>
      currentFrame
        ? selectIdsWithinDistance(currentFrame.detections3D, labelMaxDistance)
        : new Set<string>(),
    [currentFrame, labelMaxDistance],
  );

  // Two visible-id sets. The 2D set drives Viewer2D; the 3D set drives Viewer3D
  // and ObjectList (F3: the list shows every 3D box). They diverge only on nuScenes, where a measured 3D box may
  // have no 2D projection (behind camera / off-screen, Edge_F#2 Case 1) — the
  // 3D set must still include it so the box renders. Both are intersected with
  // the distance filter. COCO is 1:1, so both sets coincide there.
  const visibleIds = useMemo(() => {
    if (!viewFrame) return new Set<string>();
    const ids = intersectIds(
      selectVisibleDetectionIds(viewFrame, labelThreshold, labelClasses),
      withinDistance,
    );
    if (!showing3D || !currentFrame) return ids;
    const kept = intersectIds(ids, selectLabelIdsOfClasses(currentFrame.detections3D, visibleClasses));
    // The model box added to the photos is not a label: no label filter applies to it.
    if (photoModelBox) kept.add(photoModelBox.id);
    return kept;
  }, [viewFrame, labelThreshold, labelClasses, withinDistance, showing3D, currentFrame, visibleClasses, photoModelBox]);
  // The 3D rule as a function of the frame, so the SAME rule can be applied to
  // a frame other than the current one (F4: the queue of the frame we are about
  // to jump to).
  const visibleIds3DOf = useCallback(
    (frame: Frame) => {
      const ids = intersectIds(
        selectVisibleDetectionIds3D(frame, labelThreshold, labelClasses),
        selectIdsWithinDistance(frame.detections3D, labelMaxDistance),
      );
      // (F10) A chip such as "pedestrian" keeps the labels that COUNT as that
      // detection class (the labels' own name for them is "person").
      return showing3D
        ? intersectIds(ids, selectLabelIdsOfClasses(frame.detections3D, visibleClasses))
        : ids;
    },
    [labelThreshold, labelClasses, labelMaxDistance, showing3D, visibleClasses],
  );
  const visibleIds3D = useMemo(
    () => (currentFrame ? visibleIds3DOf(currentFrame) : new Set<string>()),
    [currentFrame, visibleIds3DOf],
  );
  // (F9) The selected object's path in the frame on screen. Built from `frames`
  // — the frames as this mode draws them (edits laid over in review, the
  // dataset's boxes in evaluate / explore) — and from `currentFrame`, so a box
  // being dragged in the top view takes its path along. `visibleIds3DOf`: a
  // box the filters hide gets no path either.
  const selectedPath = useSelectedPath({
    enabled: showPath && tracksAcrossFrames,
    frames,
    currentFrame,
    selectedObjectId,
    visibleIdsOf: visibleIds3DOf,
  });

  // (F10) Timeline bars while 3D results are on screen: the labels each frame
  // of this scene MISSED at the match distance and minimum score in use — the
  // same meaning as the 2D model's bars. A frame the file has no entry for
  // says so instead of "0 missed".
  const scoringBadges = useMemo(() => {
    if (!scoring || !frames) return undefined;
    const badges = new Map<string, TimelineBadge>();
    for (const frame of frames) {
      const counts = scoring.byFrame.get(frame.id);
      if (!counts) {
        badges.set(frame.id, {
          text: 'not in file',
          tone: 'muted',
          title: t('The result file has no entry for this frame', '결과 파일에 이 프레임이 없습니다'),
        });
        continue;
      }
      badges.set(frame.id, {
        text: `${counts.missed} missed`,
        value: counts.missed,
        tone: counts.missed > 0 ? 'alert' : 'good',
        title: t(
          `${counts.missed} missed · ${counts.found} found · ${counts.falseAlarm} ${outcomeCountLabel('false-alarm', counts.falseAlarm)} · 3D boxes`,
          `놓침 ${counts.missed}개 · 찾음 ${counts.found}개 · 헛짚음 ${counts.falseAlarm}개 (3D 박스 기준)`,
        ),
      });
    }
    return badges;
  }, [scoring, frames, t]);
  // What J / K walk while 3D results are on screen: the list's rows.
  const resultQueue3D = useMemo(() => scoring?.shownRows.map((row) => row.id) ?? [], [scoring]);

  // (F7) The scene on screen and the one on its way, by name.
  const shownSceneName = sceneOnScreen?.info.name ?? null;
  // (F14) The stream's state. The worker (and the server connection) exist only
  // while the mode is on. The selected object is still the app's one
  // `selectedObjectId` (Rule #2): the stream is only told which id it is.
  // (F14 follow-up) It opens at the moment of the frame on screen, so the same
  // moment is seen in both kinds of view. Not a new state: read from the frame.
  const stream = useStream(streaming, shownSceneName, selectedObjectId, frameTimeUs(currentFrame));
  // (F14) In Stream mode the SAME 3D view (the same canvas) is given nothing of
  // the keyframe to draw; the stream's layers are drawn in it instead.
  const streamFrame = useMemo(
    () => (currentFrame ? { ...currentFrame, detections3D: [], detections2D: [], pointCloud: [] } : null),
    [currentFrame],
  );
  const pendingSceneName = scenes.pending?.name ?? null;
  // (F7) Explore: whether a search condition is about the model, and — only
  // then — every loaded scene's evaluation at the DEFAULT rules.
  const conditionsNeedModel = needsEvaluation(conditions);
  // Model conditions need each scene's evaluation at the DEFAULT rules (not the
  // slider's): computed only while such a condition is in use.
  const searchEvaluations = useMemo(() => {
    if (!exploring || !conditionsNeedModel) return null;
    const byScene = new Map<string, ReturnType<typeof evaluateFrames>['byFrame']>();
    for (const [name, loaded] of sceneLibrary) {
      if (!loaded.predictions) continue;
      byScene.set(
        name,
        evaluateFrames(loaded.frames, loaded.predictions, DEFAULT_EVALUATION_RULES).byFrame,
      );
    }
    return byScene;
  }, [exploring, conditionsNeedModel, sceneLibrary]);
  const catalogScenes = scenes.catalog?.scenes;

  // Phase 3 analytics aggregations. Selectors are intentionally unfiltered:
  // the histogram threshold line and class-bar toggles only carry meaning
  // when painted on top of the frame's raw distribution.
  const confidenceBuckets = useMemo(
    () => (currentFrame ? selectConfidenceBuckets(currentFrame) : []),
    [currentFrame],
  );
  const classCounts = useMemo(
    () => (currentFrame ? selectClassCounts(currentFrame) : new Map<string, number>()),
    [currentFrame],
  );

  // (F5) The evaluation: every frame's labels against the model's predictions
  // at the current minimum score. Computed here, at the selector level, from
  // (frames, predictions, score) — nothing is filtered when the file is parsed,
  // so moving the slider re-scores everything. Only computed in evaluate mode.
  // (F7.5) During the sample check everything on screen is scored at the FIXED
  // default rules — the rules the sample's population is defined with — so the
  // sampled box is always a result on screen, whatever the slider was left at.
  const evaluationRules = useMemo<EvaluationRules>(
    () =>
      sampleCheckOn
        ? DEFAULT_EVALUATION_RULES
        : { minScore: confidenceThreshold, iouThreshold },
    [sampleCheckOn, confidenceThreshold, iouThreshold],
  );
  const evaluation = useMemo(
    () =>
      // (F10) Not while 3D results are on screen: the slider then moves THEIR
      // score, and the shipped model's numbers are not shown.
      evaluating && !showing3D && frames && predictions.set
        ? evaluateFrames(frames, predictions.set, evaluationRules)
        : null,
    [evaluating, showing3D, frames, predictions.set, evaluationRules],
  );
  // Timeline badges in evaluate mode: how many labels the model missed in each
  // frame. A frame the model was not run on says so instead of "0 missed".
  const evaluationBadges = useMemo(() => {
    if (!evaluation || !frames) return undefined;
    const badges = new Map<string, TimelineBadge>();
    for (const frame of frames) {
      const result = evaluation.byFrame.get(frame.id);
      if (!result) {
        badges.set(frame.id, {
          text: 'no preds',
          tone: 'muted',
          title: t('No predictions for this frame — not evaluated', '이 프레임은 모델 예측이 없어 채점하지 않았습니다'),
        });
        continue;
      }
      // (F6) Added over the frame's photos (one per camera).
      const { missed, found, falseAlarm } = result.counts;
      const photos = result.byCamera.size;
      badges.set(frame.id, {
        text: `${missed} missed`,
        value: missed,
        tone: missed > 0 ? 'alert' : 'good',
        title: t(
          `${missed} missed · ${found} found · ${falseAlarm} ${outcomeCountLabel('false-alarm', falseAlarm)}${photos > 1 ? ` · in ${photos} photos` : ''}`,
          `놓침 ${missed}개 · 찾음 ${found}개 · 헛짚음 ${falseAlarm}개${photos > 1 ? ` (사진 ${photos}장 합계)` : ''}`,
        ),
      });
    }
    return badges;
  }, [evaluation, frames, t]);
  // (F6) The current frame's evaluation: every photo of it, and the outcome
  // per object across the cameras (what the 3D boxes are coloured by).
  //
  // (F7) Explore mode with a condition about the MODEL shows the same thing —
  // what the model did in this frame — at the default rules the search uses
  // (`searchEvaluations`), so the photo and the 3D view explain the hit.
  const exploringModel = exploring && conditionsNeedModel;
  const frameEvaluation =
    (currentFrame &&
      (exploringModel
        ? shownSceneName !== null
          ? searchEvaluations?.get(shownSceneName)?.get(currentFrame.id)
          : undefined
        : evaluation?.byFrame.get(currentFrame.id))) ??
    null;
  // The evaluation of the PHOTO on screen — what the list, the camera image
  // and the J / K queue show. `null` → empty list, no overlay.
  const wholePhotoEvaluation =
    (activeCamera !== null && frameEvaluation?.byCamera.get(activeCamera)) || null;
  // In Explore only the results the conditions COUNT are drawn in the photo
  // (the missed labels, or the false alarms with no label nearby), so the boxes
  // on screen are the ones that made the frame match.
  const photoEvaluation = useMemo(
    () =>
      exploringModel && wholePhotoEvaluation
        ? {
            ...wholePhotoEvaluation,
            results: resultsForConditions(conditions, wholePhotoEvaluation.results),
          }
        : wholePhotoEvaluation,
    [exploringModel, wholePhotoEvaluation, conditions],
  );
  const frameResults = useFrameResults({
    frame: viewFrame,
    predictions:
      currentFrame && activeCamera !== null
        ? predictions.set?.byFrame.get(currentFrame.id)?.get(activeCamera)
        : undefined,
    frameEvaluation: photoEvaluation,
    objectOutcomes: frameEvaluation?.objects ?? null,
    boxFrame: currentFrame,
    selectedId: selectedObjectId,
    // (F7.5) The sample check shows no class / outcome controls, so neither
    // filter may hide the box being judged.
    classes: exploring || sampleCheckOn ? NO_CLASS_FILTER : visibleClasses,
    kinds: exploring || sampleCheckOn ? NO_KIND_FILTER : shownKinds,
  });
  // ---- (F7) Evaluate: every scene, once the slider rests ------------------
  // The scene on screen is scored at once (above). Scoring all ten scenes takes
  // ~70–100 ms — too long to do on every step of the score slider — so it
  // follows the rules only after they have stopped changing for a moment
  // (`useSettledValue`; why not `useDeferredValue` is measured there). While
  // the slider moves, the "All scenes" block is shown as catching up.
  const deferredRules = useSettledValue(evaluationRules, ALL_SCENES_SETTLE_MS);
  const scenesEvaluation = useMemo(() => {
    if (!evaluating || showing3D || !catalogScenes) return null;
    return evaluateScenes(
      catalogScenes.flatMap((info) => {
        const loaded = sceneLibrary.get(info.name);
        return loaded
          ? [
              {
                name: info.name,
                night: info.night,
                drive: info.log?.name ?? null,
                driveDate: info.log?.date,
                driveLocation: info.log?.location,
                frames: loaded.frames,
                predictions: loaded.predictions,
              },
            ]
          : [];
      }),
      deferredRules,
    );
  }, [evaluating, showing3D, catalogScenes, sceneLibrary, deferredRules]);
  const scenesEvaluationStale = deferredRules !== evaluationRules;
  // (F7.5) The report's two tables: the same scores regrouped per drive, and
  // day against night band by band. Only computed while the report is open.
  const reportTables = useMemo(
    () =>
      reportOn && scenesEvaluation
        ? {
            drives: summarizeDrives(scenesEvaluation.scenes),
            comparison: compareByDistance(
              scenesEvaluation.day.byDistance,
              scenesEvaluation.night.byDistance,
            ),
          }
        : null,
    [reportOn, scenesEvaluation],
  );
  const handleToggleKind = useCallback((kind: EvalKind) => {
    setShownKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  }, []);
  // (F5) A false alarm is selected by its PREDICTION id, through the same
  // `selectedObjectId` as everything else (Rule #2). Such an id only means
  // something while that prediction is a result on screen: drop it when the
  // frame changes, when evaluate mode is left, when the score slider moves past
  // it, or (F6) when another camera's photo is shown — otherwise an invisible
  // "selection" would linger.
  //
  // (F7.5) One exception, in the sample check: the box under judgment stays
  // selected while ANOTHER CAMERA OF ITS OWN FRAME is on screen. Looking around
  // through the other cameras is how a reviewer gets context, and before this
  // the box was deselected by the first thumbnail click and did not come back
  // (Edge_F#7.5 Case 5). Another frame still drops it.
  useEffect(() => {
    if (!selectedObjectId || !isPredictionId(selectedObjectId)) return;
    if (
      sampleCheckOn &&
      frameOfPredictionId(selectedObjectId) === currentFrameId &&
      cameraOfPredictionId(selectedObjectId) !== activeCamera
    ) {
      return;
    }
    if (!photoEvaluation || !findResult(photoEvaluation, selectedObjectId)) {
      setSelectedObject(null);
    }
  }, [selectedObjectId, photoEvaluation, setSelectedObject, sampleCheckOn, currentFrameId, activeCamera]);

  const reviewProgress = useMemo(
    () => (reviewEnabled && frames ? summarizeProgress(frames, reviews) : null),
    [reviewEnabled, frames, reviews],
  );
  // (usage finding #24) Rejected boxes of the scene that have no edit yet.
  const rejectedLeftInScene = useMemo(
    () => (reviewEnabled && frames ? countRejectedLeft(frames, reviews, storedEdits.edits) : 0),
    [reviewEnabled, frames, reviews, storedEdits.edits],
  );
  const frameVerdicts = useMemo(
    () => (reviewEnabled && currentFrame ? verdictsOfFrame(currentFrame, reviews) : undefined),
    [reviewEnabled, currentFrame, reviews],
  );
  // Why the selected box cannot get a verdict right now (null = it can).
  const reviewBlock = useMemo(
    () =>
      currentFrame
        ? getReviewBlock({
            frame: currentFrame,
            selectedId: selectedObjectId,
            visibleIds: visibleIds3D,
            playing: isPlaying,
          })
        : 'no-selection',
    [currentFrame, selectedObjectId, visibleIds3D, isPlaying],
  );
  // Review actions target the selected box of the current frame. Each one
  // re-checks `reviewBlock`, so a disabled button and a stray call agree.
  // (F4-C) The list order and the review queue. The list shows every box in
  // `orderedBoxes`; the queue is the part of it that passes the filters — the
  // boxes J / K walk and the pool "next unreviewed" is drawn from.
  const orderedBoxes = useMemo(
    () =>
      currentFrame
        ? orderBoxes(
            currentFrame,
            reviewEnabled ? queueOrder : 'scene',
            // Only the "unsure first" order depends on the verdicts; the others
            // must not re-sort on every key press.
            queueOrder === 'unsure' ? reviews : undefined,
          )
        : [],
    [currentFrame, reviewEnabled, queueOrder, reviews],
  );
  const queue = useMemo(() => buildQueue(orderedBoxes, visibleIds3D), [orderedBoxes, visibleIds3D]);
  const queueRemaining = useMemo(
    () =>
      currentFrameId === null
        ? 0
        : queue.filter((id) => !getReview(reviews, currentFrameId, id)).length,
    [queue, reviews, currentFrameId],
  );
  // Unreviewed boxes of this frame that the filters keep out of the queue: the
  // queue's "0 to review" must not read as "this frame is done" (finding #21).
  const hiddenUnreviewedInFrame = useMemo(() => {
    if (!currentFrame || currentFrameId === null || !reviewEnabled) return 0;
    const listed = new Set(queue);
    return currentFrame.detections3D.filter(
      (box) => !listed.has(box.id) && !getReview(reviews, currentFrameId, box.id),
    ).length;
  }, [currentFrame, currentFrameId, reviewEnabled, queue, reviews]);
  // The next frame that still has unreviewed boxes the current filters let
  // through (for the N shortcut) — the same rule as the queue, so N never lands
  // on a frame whose remaining boxes are all hidden.
  const nextReviewFrameId = useMemo(
    () =>
      reviewEnabled && frames
        ? nextFrameWithUnreviewed(frames, reviews, currentFrameId, visibleIds3DOf)
        : null,
    [reviewEnabled, frames, reviews, currentFrameId, visibleIds3DOf],
  );

  // Approve and Unsure move on to the next unreviewed box of the queue, so a
  // run of ordinary boxes is one key press each. Reject stays put: the reviewer
  // still has to say why. At the end of the queue the selection stays where it
  // is — the frame never changes behind the reviewer's back.
  //
  // A verdict is accepted only once the box has been on screen for a moment
  // (`lookedLongEnough`, the sample check's rule): Approve moves on at once, so
  // a second key typed ahead would judge the next box before anyone saw it.
  // `boxShownAt` is when this (frame, box) pair became the selection.
  const boxShownAt = useRef(0);
  useEffect(() => {
    boxShownAt.current = performance.now();
  }, [currentFrameId, selectedObjectId]);
  const handleVerdict = useCallback(
    (verdict: Verdict) => {
      if (reviewBlock || !currentFrameId || !selectedObjectId) return;
      if (!lookedLongEnough(boxShownAt.current, performance.now())) return;
      setVerdict(reviewScope, currentFrameId, selectedObjectId, verdict);
      if (verdict === 'rejected') return;
      // Read the records AFTER the update (the `reviews` in this closure is the
      // pre-update snapshot and would still count this box as unreviewed).
      const latest = useReviewStore.getState().reviews[reviewScope];
      // (F6) Working through the "unsure first" list: go on to the next box
      // that is still unsure; when none is left, to the next unreviewed one.
      const next =
        (queueOrder === 'unsure'
          ? nextUnsure(queue, latest, currentFrameId, selectedObjectId)
          : null) ?? nextUnreviewed(queue, latest, currentFrameId, selectedObjectId);
      if (next) setSelectedObject(next);
    },
    [
      reviewBlock,
      currentFrameId,
      selectedObjectId,
      reviewScope,
      setVerdict,
      queue,
      queueOrder,
      setSelectedObject,
    ],
  );
  const handleToggleReason = useCallback(
    (reason: RejectReason) => {
      if (reviewBlock || !currentFrameId || !selectedObjectId) return;
      toggleReason(reviewScope, currentFrameId, selectedObjectId, reason);
    },
    [reviewBlock, currentFrameId, selectedObjectId, reviewScope, toggleReason],
  );
  const handleNote = useCallback(
    (note: string) => {
      if (reviewBlock || !currentFrameId || !selectedObjectId) return;
      setNote(reviewScope, currentFrameId, selectedObjectId, note);
    },
    [reviewBlock, currentFrameId, selectedObjectId, reviewScope, setNote],
  );
  const handleClearReview = useCallback(() => {
    if (reviewBlock || !currentFrameId || !selectedObjectId) return;
    clearReview(reviewScope, currentFrameId, selectedObjectId);
  }, [reviewBlock, currentFrameId, selectedObjectId, reviewScope, clearReview]);

  // (F4-E) Export. The document is built by the pure functions in
  // `lib/review/export` from the frames + records; this only stamps the time and
  // hands the text to the browser as a download. No backend is involved.
  //
  // (F7) Records are kept per (frame, box) and frames belong to scenes, so the
  // file covers every scene whose boxes are in memory — normally all of them a
  // moment after the page opens — and lists which. A practice export covers the
  // practice scene on screen: that is the only data its records are about.
  // Every scene whose boxes are in memory, in catalog order, as the DATA has
  // them (no edits laid over). The scene on screen is taken from the screen,
  // so on the practice set it is the practice set's frames.
  const loadedScenes = useMemo(
    () =>
      (scenes.catalog?.scenes ?? []).flatMap((info) => {
        const onScreen = sceneOnScreen?.info.name === info.name ? sceneFrames : null;
        const frames = onScreen ?? sceneLibrary.get(info.name)?.frames;
        return frames ? [{ name: info.name, frames }] : [];
      }),
    [scenes.catalog, sceneLibrary, sceneOnScreen, sceneFrames],
  );
  // What an export covers: every loaded scene — or, on the practice set, the
  // practice scene on screen. (F8) The DATA's frames, never the ones with the
  // edits laid over: the file says what each edited box was changed FROM.
  const exportScenes = useMemo(
    () =>
      plantedErrors && sceneOnScreen && sceneFrames
        ? [{ name: sceneOnScreen.info.name, frames: sceneFrames }]
        : loadedScenes,
    [plantedErrors, sceneOnScreen, sceneFrames, loadedScenes],
  );
  const handleExport = useCallback(
    (type: ReviewExportFileType) => {
      if (!sceneFrames || !sceneOnScreen) return;
      const now = new Date();
      const data = buildSceneReviewExport(exportScenes, reviews, {
        scope: reviewScope,
        exportedAt: now.toISOString(),
        edits: storedEdits.edits,
      });
      const filename = reviewExportFilename(reviewScope, now, type);
      if (type === 'json') {
        downloadTextFile(filename, reviewExportToJson(data), 'application/json');
      } else {
        downloadTextFile(filename, UTF8_BOM + reviewExportToCsv(data), 'text/csv');
      }
    },
    [sceneFrames, sceneOnScreen, exportScenes, reviews, reviewScope, storedEdits.edits],
  );
  // (F7) What the export menu acts on: every record of the scope, whatever
  // scene it belongs to. And a caveat when the file cannot hold all of them.
  const reviewRecordCount = useMemo(() => Object.keys(reviews).length, [reviews]);
  // (F8) The edits the file will hold: those of the scenes it covers. A stale
  // record (its box is not in the data any more) is in no file and not counted.
  const editRecordCount = useEditCountIn(exportScenes, storedEdits.edits);
  const catalogSceneCount = scenes.catalog?.scenes.length ?? 0;
  const exportNote = plantedErrors
    ? t(
        'The file covers the practice set of the scene on screen only.',
        '파일에는 지금 보이는 장면의 연습 기록만 들어갑니다.',
      )
    : sceneLibrary.size < catalogSceneCount
      ? t(
          `The file covers the ${sceneLibrary.size} of ${catalogSceneCount} scenes that are loaded; records of the others are left out.`,
          `지금까지 불러온 장면 ${sceneLibrary.size}개(전체 ${catalogSceneCount}개)의 기록만 파일에 들어갑니다.`,
        )
      : undefined;
  const handleResetReviews = useCallback(
    () => resetReviewScope(reviewScope),
    [resetReviewScope, reviewScope],
  );
  // What the delete item of the menu says: which record set goes (real or
  // practice — the same `plantedErrors` test that picks `reviewScope`), in how
  // many scenes, and what is kept.
  const resetText = useMemo(
    () =>
      resetWording(
        {
          practice: plantedErrors !== null,
          count: reviewRecordCount,
          sceneCount: catalogSceneCount,
        },
        lang,
      ),
    [plantedErrors, reviewRecordCount, catalogSceneCount, lang],
  );
  // Reading an exported file back into the record set ON SCREEN (real or
  // practice — a file of the other kind is refused). It is checked against the
  // same scenes an export is built from, and nothing is written until the
  // dialog's "Import" (`useReviewImport`; the rules are in lib/review/import).
  const reviewImport = useReviewImport({
    scope: plantedErrors ? 'nuscenes-practice' : 'nuscenes',
    practice: plantedErrors !== null,
    sceneOnScreen: sceneOnScreen?.info.name ?? null,
    allScenesLoaded: catalogSceneCount > 0 && sceneLibrary.size >= catalogSceneCount,
    scenes: exportScenes,
    sceneTotal: plantedErrors ? exportScenes.length : catalogSceneCount,
    reviews,
    edits: storedEdits.edits,
  });

  // (F4-C) Jump to the next frame that still has unreviewed boxes and land on
  // its first unreviewed box. Playback stops: the reviewer asked for a frame to
  // work on. The target frame's queue is built with the same order and the same
  // filter rule as the current one.
  const handleNextReviewFrame = useCallback(() => {
    const target = frames?.find((f) => f.id === nextReviewFrameId);
    if (!target) return;
    setIsPlaying(false);
    setSelectedFrame(target.id);
    const targetQueue = buildQueue(
      orderBoxes(target, queueOrder, reviews),
      visibleIds3DOf(target),
    );
    setSelectedObject(nextUnreviewed(targetQueue, reviews, target.id, null));
  }, [
    frames,
    nextReviewFrameId,
    queueOrder,
    visibleIds3DOf,
    reviews,
    setSelectedFrame,
    setSelectedObject,
  ]);

  // (F7) Scene switch. The scene is only REQUESTED here; it replaces the one on
  // screen when its data has arrived (`useScenes`). Playback stops at once — it
  // belongs to the scene being left.
  const retryScene = scenes.retry;
  const handleSelectScene = useCallback(
    (name: string) => {
      retryScene(name); // a scene that failed earlier is asked for again
      setRequestedScene(name);
      setIsPlaying(false);
      setPendingFrame(null); // a scene chosen by hand opens on its first frame
    },
    [retryScene],
  );
  const sceneNames = useMemo(
    () => scenes.catalog?.scenes.map((scene) => scene.name) ?? [],
    [scenes.catalog],
  );
  const handleStepScene = useCallback(
    (delta: 1 | -1) => {
      // Step from where the user is HEADING, so two quick presses move two scenes.
      const next = stepScene(sceneNames, pendingSceneName ?? shownSceneName, delta);
      if (next) handleSelectScene(next);
    },
    [sceneNames, pendingSceneName, shownSceneName, handleSelectScene],
  );
  // When another scene comes on screen: the selection is cleared (an object id
  // means nothing in another scene), playback stays stopped, and the camera
  // cell goes back to its default camera. Filters and the mode are kept. The
  // first scene to arrive after the page (or the dataset) opens changes nothing.
  const previousSceneName = useRef<string | null>(null);
  useEffect(() => {
    const previous = previousSceneName.current;
    previousSceneName.current = shownSceneName;
    if (previous === null || shownSceneName === null || previous === shownSceneName) return;
    setSelectedObject(null);
    setIsPlaying(false);
    resetCamera();
  }, [shownSceneName, setSelectedObject, resetCamera]);
  // (F7) A number per scene for the scene list: review progress, or — in
  // evaluate mode — recall. Computed for the scenes whose boxes are in memory,
  // and only when the list asks (it is closed most of the time).
  const sceneStat = useCallback(
    (name: string): SceneStat | null => {
      // (F10) 3D results on screen: how much of each scene the file covers.
      if (loadedResults) {
        const coverage = loadedResults.summary.scenes.find((entry) => entry.scene === name);
        if (!coverage) return null;
        const counts = scoring?.scenes.find((entry) => entry.scene === name)?.counts;
        return coverage.framesUsed > 0 && counts
          ? {
              text: formatPercent(counts.recall),
              title: t(
                `${counts.found.toLocaleString('en-US')} of ${counts.labels.toLocaleString('en-US')} scored labels found in the ${coverage.framesUsed} of this scene's ${coverage.frames} frames the uploaded file covers`,
                `채점 대상 라벨 ${counts.labels.toLocaleString('en-US')}개 중 ${counts.found.toLocaleString('en-US')}개를 찾았습니다. 이 장면의 프레임 ${coverage.frames}개 중 파일에 있는 ${coverage.framesUsed}개만 채점했습니다.`,
              ),
            }
          : {
              text: 'not in file',
              title: t('The uploaded file has no entry for any frame of this scene', '올린 파일에 이 장면의 프레임이 없습니다'),
            };
      }
      const loaded = sceneLibrary.get(name);
      if (!loaded) return null;
      if (evaluating) {
        if (!loaded.predictions) {
          return { text: 'no preds', title: t('No predictions for this scene', '이 장면에는 모델 예측이 없습니다') };
        }
        const score = scenesEvaluation?.scenes.find((entry) => entry.scene === name);
        if (!score) return null;
        return {
          text: formatPercent(recallOf(score.counts)),
          title: t(
            `${score.counts.found} of ${score.counts.found + score.counts.missed} labels found in this scene's photos`,
            `이 장면의 라벨 ${score.counts.found + score.counts.missed}개 중 ${score.counts.found}개를 찾았습니다(모든 사진 합계)`,
          ),
        };
      }
      const { overall } = summarizeProgress(loaded.frames, reviewsByScope.nuscenes);
      return {
        text: `${overall.reviewed} / ${overall.total.toLocaleString('en-US')}`,
        title: t(
          `${overall.reviewed} of ${overall.total} boxes reviewed in this scene`,
          `이 장면의 박스 ${overall.total}개 가운데 ${overall.reviewed}개를 검수했습니다`,
        ),
        tone: overall.total > 0 && overall.reviewed >= overall.total ? 'good' : 'default',
      };
    },
    [sceneLibrary, evaluating, scenesEvaluation, reviewsByScope, loadedResults, scoring, t],
  );

  // ---- (F7) Explore: search every loaded scene ----------------------------
  // The search runs directly on the boxes in memory with the pure functions of
  // `lib/search` (one pass per condition, ~0.5 ms for all 404 frames), so it is
  // simply recomputed whenever the conditions or the loaded scenes change.
  const searchInput = useMemo<SearchScene[]>(() => {
    if (!exploring || !catalogScenes) return [];
    return catalogScenes.flatMap((info) => {
      const loaded = sceneLibrary.get(info.name);
      return loaded
        ? [
            {
              name: info.name,
              night: info.night,
              frames: loaded.frames,
              evaluation: searchEvaluations?.get(info.name) ?? null,
            },
          ]
        : [];
    });
  }, [exploring, catalogScenes, sceneLibrary, searchEvaluations]);
  const search = useMemo(
    () => (exploring ? searchScenes(searchInput, conditions) : null),
    [exploring, searchInput, conditions],
  );
  const orderedHits = useMemo(
    () => (search ? sortHits(search.hits, hitOrder) : NO_HITS),
    [search, hitOrder],
  );
  // (usage finding #42) Sorted by value, neighbouring frames (0.5 s apart) hold
  // nearly the same objects and filled the top of the list with one moment.
  // In that order the list shows one row per moment; `null` in scene order,
  // where every frame is listed — and when there is no value to order by (no
  // condition, or a day / night condition): the order is then the scene order
  // whatever the dropdown says, and folding it would hide frames for nothing.
  const firstCondition = conditions[0];
  const orderedByValue =
    hitOrder === 'value' && firstCondition !== undefined && firstCondition.kind !== 'time';
  const hitMoments = useMemo(
    () => (orderedByValue ? foldMoments(orderedHits) : null),
    [orderedHits, orderedByValue],
  );
  // The frame on screen, measured on the same conditions.
  const sceneIsNight = sceneOnScreen?.info.night ?? false;
  const frameSearch = useMemo(() => {
    if (!exploring || !currentFrame || !shownSceneName) return null;
    const context: SearchFrameContext = {
      frame: currentFrame,
      night: sceneIsNight,
      evaluation: searchEvaluations?.get(shownSceneName)?.get(currentFrame.id) ?? null,
    };
    return {
      values: conditions.map((condition) => conditionValue(condition, context)),
      matches: conditions.every((condition) => matchesCondition(condition, context)),
      boxIds: highlightedBoxIds(conditions, context),
    };
  }, [exploring, currentFrame, shownSceneName, sceneIsNight, searchEvaluations, conditions]);
  // 3D: boxes that count toward the search keep their class colour; the others
  // are drawn grey, so it is visible WHY the frame was found. No condition
  // about boxes → nothing is dimmed.
  const searchBoxIds = frameSearch?.boxIds ?? null;
  const searchBoxColors = useMemo(() => {
    if (!searchBoxIds || !currentFrame) return undefined;
    const colors = new Map<string, string>();
    for (const box of currentFrame.detections3D) {
      if (!searchBoxIds.has(box.id)) colors.set(box.id, SEARCH_DIM_COLOR);
    }
    return colors;
  }, [searchBoxIds, currentFrame]);
  // Timeline: which frames of the scene on screen match, and by how much.
  const searchBadges = useMemo(() => {
    if (!exploring || conditions.length === 0 || !frames || !shownSceneName) return undefined;
    const first = conditions[0];
    const badges = new Map<string, TimelineBadge>();
    for (const frame of frames) {
      const context: SearchFrameContext = {
        frame,
        night: sceneIsNight,
        evaluation: searchEvaluations?.get(shownSceneName)?.get(frame.id) ?? null,
      };
      const matches = conditions.every((condition) => matchesCondition(condition, context));
      const value = conditionValue(first, context);
      badges.set(
        frame.id,
        matches
          ? { text: describeValue(first, value), value: first.kind === 'time' ? 1 : (value ?? 0), tone: 'match' }
          : { text: 'no match', value: 0, tone: 'muted' },
      );
    }
    return badges;
  }, [exploring, conditions, frames, shownSceneName, sceneIsNight, searchEvaluations]);
  // The classes offered in the condition form: every class of the loaded scenes.
  const searchClasses = useMemo(() => {
    if (!exploring) return [];
    const counts = new Map<string, number>();
    for (const loaded of sceneLibrary.values()) {
      for (const frame of loaded.frames) {
        for (const box of frame.detections3D) counts.set(box.class, (counts.get(box.class) ?? 0) + 1);
      }
    }
    // Most frequent first: the common classes are at the top of the list.
    return [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  }, [exploring, sceneLibrary]);
  // Open a search result: the frame, in whatever scene it is. Another scene is
  // requested first and the frame is selected when that scene is on screen.
  // (F7.5) `objectId`: what to select in that frame — a sampled model box.
  const handleOpenHit = useCallback(
    (hit: { scene: string; frameId: string; objectId?: string }) => {
      setIsPlaying(false);
      if (hit.scene === shownSceneName && pendingSceneName === null) {
        setPendingFrame(null);
        setSelectedFrame(hit.frameId);
        if (hit.objectId) setSelectedObject(hit.objectId);
        return;
      }
      handleSelectScene(hit.scene);
      setPendingFrame({ scene: hit.scene, frameId: hit.frameId, objectId: hit.objectId });
    },
    [shownSceneName, pendingSceneName, handleSelectScene, setSelectedFrame, setSelectedObject],
  );
  const handleOpenSceneHits = useCallback(
    (scene: string) => {
      const firstHit = search?.hits.find((hit) => hit.scene === scene);
      if (firstHit) handleOpenHit(firstHit);
    },
    [search, handleOpenHit],
  );
  // Declared AFTER the scene-change effect above on purpose: that one clears
  // the selection when another scene comes on screen, and this one then
  // selects what was asked for in it (effects run in declaration order).
  useEffect(() => {
    if (!pendingFrame || !frames || shownSceneName !== pendingFrame.scene) return;
    if (frames.some((frame) => frame.id === pendingFrame.frameId)) {
      setSelectedFrame(pendingFrame.frameId);
      if (pendingFrame.objectId) setSelectedObject(pendingFrame.objectId);
    }
    setPendingFrame(null);
  }, [pendingFrame, frames, shownSceneName, setSelectedFrame, setSelectedObject]);

  // ---- (F7.5) Sample check ------------------------------------------------
  // The population, the drawn sample, its summary and the actions on it live in
  // `useSampleCheckController` (pure functions of lib/sampling underneath); the
  // page only says where a box is opened and whether the check is on screen.
  const stopPlayback = useCallback(() => setIsPlaying(false), []);
  // Opening a sampled box always ends on ITS photo. When the box is already the
  // selection (the reviewer looked at another camera and clicks its row again)
  // nothing about the selection changes, so the camera is put back explicitly.
  // For a box in another scene the selection change does it (`useActiveCamera`).
  const handleOpenSampleBox = useCallback(
    (target: { scene: string; frameId: string; objectId: string }) => {
      handleOpenHit(target);
      const camera = cameraOfPredictionId(target.objectId);
      if (camera !== null && target.scene === shownSceneName && pendingSceneName === null) {
        setCamera(camera);
      }
    },
    [handleOpenHit, shownSceneName, pendingSceneName, setCamera],
  );
  const sampleCheck = useSampleCheckController({
    on: sampleCheckOn,
    setOn: setSampleChecking,
    // The report shows how many such false alarms there are and what the
    // sample says so far, so it needs the same derived state.
    alsoNeeded: reportOn,
    sceneNames,
    loaded: sceneLibrary,
    failed: scenes.library.errors,
    rules: DEFAULT_EVALUATION_RULES,
    selectedId: selectedObjectId,
    playing: isPlaying,
    stopPlayback,
    openBox: handleOpenSampleBox,
  });
  // The photo the sampled box is in, and whether that photo is the one on screen.
  const sampleBoxCamera = sampleCheck.current?.item.camera ?? null;
  const handleShowSampleBox = useCallback(() => {
    if (sampleBoxCamera !== null) setCamera(sampleBoxCamera);
  }, [sampleBoxCamera, setCamera]);
  const enterSampleCheck = sampleCheck.enter;
  const exitSampleCheck = sampleCheck.exit;
  // (usage finding #10) Where the reviewer was when the sample check was
  // entered. The check walks boxes of every scene, and leaving it used to stay
  // on the scene of the last box looked at — "Exit" now goes back to where it
  // started (scene, frame, and the box that was selected there, if any).
  const sampleOrigin = useRef<{
    scene: string;
    frameId: string;
    objectId?: string;
    camera: string | null;
  } | null>(null);
  // The camera to show once the origin's frame and selection are back on
  // screen. Selecting a box picks the camera that shows it best, so the camera
  // the reviewer WAS looking through has to be put back afterwards (edge case:
  // a car missed in the FR photo came back shown in the BR photo, as "found").
  const sampleReturn = useRef<{
    scene: string;
    frameId: string;
    objectId: string | null;
    camera: string;
    at: number;
  } | null>(null);
  const handleEnterSampleCheck = useCallback(() => {
    sampleOrigin.current =
      shownSceneName !== null && currentFrameId !== null
        ? {
            scene: shownSceneName,
            frameId: currentFrameId,
            // Whatever was selected there — a label or a model box (a false
            // alarm picked in the result list is a model box too).
            objectId: selectedObjectId ?? undefined,
            camera: activeCamera,
          }
        : null;
    sampleReturn.current = null;
    setReportOpen(false); // from the report: the report gives way to the check
    enterSampleCheck();
  }, [enterSampleCheck, shownSceneName, currentFrameId, selectedObjectId, activeCamera]);
  const handleExitSampleCheck = useCallback(() => {
    exitSampleCheck();
    const origin = sampleOrigin.current;
    sampleOrigin.current = null;
    // The sampled box is not a selection of the screen that comes back.
    setSelectedObject(null);
    if (!origin) return;
    sampleReturn.current =
      origin.camera !== null
        ? {
            scene: origin.scene,
            frameId: origin.frameId,
            objectId: origin.objectId ?? null,
            camera: origin.camera,
            at: performance.now(),
          }
        : null;
    handleOpenHit(origin);
  }, [exitSampleCheck, setSelectedObject, handleOpenHit]);
  // Declared after the camera hook and the selection effects on purpose: it
  // runs once the origin's scene, frame and selection are all on screen, and
  // then has the last word on the camera. It gives up after three seconds —
  // by then the reviewer has moved on and must not be pulled back.
  useEffect(() => {
    const back = sampleReturn.current;
    if (!back || sampleCheckOn) return;
    if (performance.now() - back.at > 3000) {
      sampleReturn.current = null;
      return;
    }
    if (pendingSceneName !== null || shownSceneName !== back.scene) return;
    if (currentFrameId !== back.frameId || selectedObjectId !== back.objectId) return;
    sampleReturn.current = null;
    setCamera(back.camera);
  }, [sampleCheckOn, pendingSceneName, shownSceneName, currentFrameId, selectedObjectId, setCamera]);
  const handleOpenReport = useCallback(() => setReportOpen(true), []);
  const handleCloseReport = useCallback(() => setReportOpen(false), []);

  // ---- (F8) Box editing ---------------------------------------------------
  // The editor's state and everything it derives live in `useBoxEditor`; the
  // page only says what is on screen and puts the pieces into the workspace
  // slots. WHICH box is edited is not a state of its own: it is the selected
  // object of the current frame (Rule #2).
  const labelFrame = useMemo(
    () => sceneFrames?.find((f) => f.id === currentFrameId) ?? null,
    [sceneFrames, currentFrameId],
  );
  const editor = useBoxEditor({
    available: reviewEnabled && mode === 'review',
    scope: plantedErrors ? 'nuscenes-practice' : 'nuscenes',
    edits: storedEdits.edits,
    labelFrame,
    shownFrame: currentFrame,
    selectedId: selectedObjectId,
    block: reviewBlock,
    points: framePointList,
    pointsLoading: framePoints.status === 'loading',
    draft: boxDraft.draft,
    setDraft: boxDraft.setDraft,
    activeCamera,
    setCamera,
    stopPlayback,
  });
  // (F8) The second pass: from one rejected box to the next, in whatever frame
  // or scene it is. From the review screen (the "N rejected" count in the top
  // bar) and inside the editor, which stays open and follows the selection.
  const rejectedWalk = useRejectedWalk({
    on: reviewEnabled && mode === 'review',
    scenes: loadedScenes,
    reviews,
    edits: storedEdits.edits,
    visibleIdsOf: visibleIds3DOf,
    frameId: currentFrameId,
    objectId: selectedObjectId,
    blocked: editor.dragging,
    open: handleOpenHit,
  });
  useEditShortcuts(
    {
      onDone: editor.exit,
      onToggleView: editor.toggleView,
      onUndo: editor.undo,
      onRedo: editor.redo,
      onNudge: editor.nudge,
      onStepRejected: (direction) =>
        (direction === 1 ? rejectedWalk.onNext : rejectedWalk.onPrev)?.(),
    },
    editor.editing,
  );
  // What the "edited" marks show (list rows, 3D name tag, top bar). Only where
  // edits are drawn at all: review mode.
  const edited = useEditedSummary(
    sceneFrames,
    labelFrame,
    storedEdits.edits,
    datasetId === 'nuscenes' && mode === 'review',
  );
  // (usage finding #27) Evaluate mode scores — and draws — the dataset's labels
  // as shipped. When this scene has box edits the 3D view says so, or an edited
  // box silently reappears where it was before the edit.
  const editsNotApplied = useEditedSummary(
    sceneFrames,
    null,
    storedEdits.edits,
    datasetId === 'nuscenes' && mode === 'evaluate',
  ).inScene;
  const editing = editor.editing;
  const enterEditor = editor.enter;

  // (F4-C) Keyboard shortcuts. `resolveShortcut` (lib/review) decides what a key
  // means; this decides what the action does — always through the same handlers
  // the buttons use, so mouse and keyboard cannot drift apart.
  const { judge: judgeSample, clear: clearSample, step: stepSample } = sampleCheck;
  const handleReviewAction = useCallback(
    (action: ReviewAction) => {
      // Escape: one press, one thing. The editor, the menus, the dialogs and
      // the report take their own Escape before it gets here (`escapeTarget`).
      if (action.type === 'escape') {
        const target = escapeTarget({
          editing,
          sampleCheck: sampleCheckOn,
          hasSelection: selectedObjectId !== null,
        });
        if (target === 'exit-sample-check') handleExitSampleCheck();
        else if (target === 'deselect') setSelectedObject(null);
        return;
      }
      // (F7.5) Sample check: the same keys as the label review, applied to the
      // sampled model box — A / R / U judge it, C clears, J / K walk the sample.
      // Zoom and camera keys fall through to the shared handling below; every
      // other key (reject reasons, next frame) does nothing here.
      if (sampleCheckOn) {
        if (action.type === 'verdict') return judgeSample(toSampleVerdict(action.verdict));
        if (action.type === 'clear') return clearSample();
        if (action.type === 'step') return stepSample(action.direction);
        if (action.type !== 'toggle-zoom' && action.type !== 'camera') return;
      }
      // (F8) While a box is being edited only looking around works (the other
      // cameras, the photo zoom). The keys that WRITE a review are off: a stray
      // "A" must not approve the box that is being changed.
      if (editing && action.type !== 'toggle-zoom' && action.type !== 'camera') return;
      // (F5) Evaluate mode only looks: moving through the list (J / K) and the
      // camera zoom (Z) work; the keys that WRITE a review do nothing, so a
      // stray "A" cannot approve a box whose verdict is not even on screen.
      if (
        (evaluating || exploring) &&
        action.type !== 'step' &&
        action.type !== 'toggle-zoom' &&
        action.type !== 'camera'
      ) {
        return;
      }
      // (F7) Explore mode: J / K walk the result list (frames, not boxes).
      if (exploring && action.type === 'step') {
        // In value order the list holds moments: the step goes row by row.
        const hit = hitMoments
          ? stepMoment(hitMoments, currentFrameId, action.direction)
          : stepHit(orderedHits, currentFrameId, action.direction);
        if (hit && hit.frameId !== currentFrameId) handleOpenHit(hit);
        return;
      }
      switch (action.type) {
        case 'camera': {
          // (F6) The camera to the left / right in the thumbnail row.
          const next = stepCamera(
            cameraRow.map((view) => view.name),
            activeCamera,
            action.direction,
          );
          if (next !== null && cameraRow.length > 1) setCamera(next);
          break;
        }
        case 'verdict':
          handleVerdict(action.verdict);
          break;
        case 'clear':
          handleClearReview();
          break;
        case 'reason':
          handleToggleReason(action.reason);
          break;
        case 'step': {
          // (F10) 3D results on screen: the list is the frame's model boxes.
          if (showing3D) {
            const id = stepInQueue(resultQueue3D, selectedRow3D?.id ?? null, action.direction);
            if (id) setSelectedObject(id);
            break;
          }
          // Evaluate mode walks the result list; review mode the box queue.
          const current = evaluating
            ? frameResults.selectedResult
              ? selectionIdOf(frameResults.selectedResult)
              : null
            : selectedObjectId;
          const id = stepInQueue(evaluating ? frameResults.queue : queue, current, action.direction);
          if (id) setSelectedObject(id);
          break;
        }
        case 'next-frame':
          handleNextReviewFrame();
          break;
        case 'toggle-zoom':
          setCameraZoom((z) => !z);
          break;
        case 'edit':
          enterEditor();
          break;
      }
    },
    [
      editing,
      enterEditor,
      handleExitSampleCheck,
      selectedObjectId,
      setSelectedObject,
      sampleCheckOn,
      judgeSample,
      clearSample,
      stepSample,
      evaluating,
      exploring,
      orderedHits,
      hitMoments,
      currentFrameId,
      handleOpenHit,
      cameraRow,
      activeCamera,
      setCamera,
      frameResults.queue,
      frameResults.selectedResult,
      showing3D,
      resultQueue3D,
      selectedRow3D,
      handleVerdict,
      handleClearReview,
      handleToggleReason,
      handleNextReviewFrame,
      queue,
      selectedObjectId,
      setSelectedObject,
    ],
  );
  // (F7.5) While the report covers the list and the 3D view, the keys must not
  // act on what is hidden underneath.
  useReviewShortcuts(handleReviewAction, reviewEnabled && currentFrame !== null && !reportOn);

  // Frame switch. The object-selection policy is DATASET-AWARE (F2-C):
  //  - COCO: clear the selection. COCO ids are `imageId-annId`, unstable across
  //    frames, so a kept id could ghost-highlight (a stale object) or
  //    accidentally re-highlight a different object that happens to share the id.
  //    Edge_#5 Case 6 — this is why the clear exists.
  //  - nuScenes: KEEP the selection. The id is an `instance` token, stable for
  //    the SAME physical object across frames, so keeping it tracks that object;
  //    if the object leaves the frame the highlight simply isn't drawn (no id
  //    match), and re-appears correctly when the object returns (Edge_F#2 Case 5).
  // Kept in page.tsx (not the store) so store actions stay single-purpose, and
  // Immutable Rule #2 holds — still one `selectedObjectId`, only *when* we clear
  // it differs.
  const handleSelectFrame = useCallback(
    (id: string) => {
      if (id === selectedFrameId) return;
      setSelectedFrame(id);
      if (!tracksAcrossFrames) setSelectedObject(null);
    },
    [selectedFrameId, setSelectedFrame, setSelectedObject, tracksAcrossFrames],
  );

  // Reset the sequence to the first frame and stop playback (nuScenes only —
  // wired below). Mirrors the Filters reset affordance but for the sequence
  // position: during/after autoplay the user can return to frame 1 without
  // scrolling the timeline back. The tracked object selection is intentionally
  // KEPT (nuScenes policy, Immutable Rule #2) — only the frame position resets.
  const handleResetSequence = useCallback(() => {
    setIsPlaying(false);
    if (frames && frames.length > 0) setSelectedFrame(frames[0].id);
  }, [frames, setSelectedFrame]);

  // (F2-C) Autoplay timer. Steps to the next keyframe every
  // AUTOPLAY_INTERVAL_MS (~2 Hz, the real nuScenes cadence) while `isPlaying`.
  // The next index is the pure `nextFrameIndex` (loops at the end); reaching a
  // hard stop (loop=false) would flip `isPlaying` off. The current frame is read
  // via `getState()` each tick rather than closed over, so the interval never
  // goes stale as frames advance. Autoplay runs on nuScenes only (the play
  // control is hidden on COCO), where advancing keeps the tracked selection.
  useEffect(() => {
    if (!isPlaying || !frames || frames.length <= 1) return;
    const timer = setInterval(() => {
      const currentId = useViewerStore.getState().selectedFrameId;
      const idx = frames.findIndex((f) => f.id === currentId);
      const next = nextFrameIndex(idx, frames.length, { loop: true });
      if (next === null) {
        setIsPlaying(false);
        return;
      }
      // nuScenes-only path → keep the tracked object selection (no clear).
      setSelectedFrame(frames[next].id);
    }, AUTOPLAY_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isPlaying, frames, setSelectedFrame]);

  // Dataset switch: clear the object selection and reset all filters (the class
  // universe and the meaningful metric filter both differ between datasets).
  // The frame auto-select effect re-homes to the new frames[0].
  const handleSelectDataset = useCallback(
    (id: DatasetId) => {
      if (id === datasetId) return;
      setDatasetId(id);
      setSelectedObject(null);
      resetFilters();
      setIsPlaying(false); // (F2-C) stop autoplay when leaving the sequence
      setCameraMode('fixed'); // (F2-D-1) reset to the default overview camera
      setQueueOrder('scene'); // (F4) back to the dataset order
      setPractice(false); // (F4-F) practice is a nuScenes-only mode
      setMode('review'); // (F5) evaluate is a nuScenes-only mode
      setSampleChecking(false); // (F7.5) the sample check is part of evaluate mode
      setReportOpen(false); // (F7.5) so is the report
      setIouThreshold(IOU_THRESHOLD); // (F7.5) back to the default overlap
      setShownKinds(new Set()); // (F5) show every outcome again
      resetCamera(); // (F6) back to the default camera
    },
    [datasetId, setSelectedObject, resetFilters, resetCamera, setPractice],
  );

  // (F5) Switch between reviewing and evaluating. The frame and the selected
  // object are kept. The store's one threshold changes meaning with the mode:
  // in evaluate mode it is the model's minimum score and starts at the
  // detector's default; in review mode on nuScenes there is no score to filter
  // by, so it goes back to 0 (= off).
  const { active: resultsActive, setActive: setResultsActive, remove: removeResults } = detection;
  const evaluateBlocked =
    practice || plantedErrors !== null
      ? t(
          'Not available in practice mode: its labels are deliberately modified, so they cannot be used to score a model. Turn Practice off first.',
          '연습 모드에서는 쓸 수 없습니다. 연습용 라벨은 일부러 틀리게 바꾼 것이라 채점 기준이 될 수 없습니다. 먼저 Practice를 끄세요.',
        )
      : undefined;
  // The stream's fast path. The same object for as long as Stream is on (unlike
  // `stream`, which is a new object a few times a second).
  const streamSource = stream.source;
  const handleSelectMode = useCallback(
    (next: WorkMode) => {
      if (next === mode) return;
      if (next !== 'review' && evaluateBlocked) return;
      // (F14 follow-up) Leaving Stream: the keyframe view opens at the frame
      // nearest to the moment the stream was showing, so the moment is carried
      // back the same way it was carried over (`useStream`'s `startUs`). Read
      // from the stream's fast path at this very click, not from React state
      // (that is up to 250 ms old). The frame stays where it was when the
      // stream showed another scene or never drew anything. The selection is
      // not touched: nuScenes ids follow the object across frames.
      if (mode === 'stream') {
        const back = frameAfterStream({
          frames,
          frameScene: shownSceneName,
          streamScene: streamSource?.scene?.name,
          shownUs: streamSource?.current?.timeUs,
        });
        if (back !== null) setSelectedFrame(back);
      }
      setMode(next);
      setSampleChecking(false); // (F7.5) the sample check does not outlive a mode switch
      setReportOpen(false); // (F7.5) nor does the report
      if (next === 'stream') setIsPlaying(false); // (F14) the keyframe playback does not run under the stream
      // (F10) While the uploaded 3D results are the model Evaluate shows, its
      // class chips are detection classes ("pedestrian") and the other modes'
      // are label classes ("person"). A class filter must not cross that line
      // in either direction — it would hide boxes under a chip that is not
      // there — so it is dropped (the distance filter is put back).
      if (resultsActive && (mode === 'evaluate' || next === 'evaluate')) {
        resetFilters();
        setMaxDistance(maxDistance);
      }
      setConfidenceThreshold(
        next === 'evaluate' ? (resultsActive ? DEFAULT_MIN_SCORE_3D : DEFAULT_MIN_SCORE) : 0,
      );
    },
    [
      mode,
      evaluateBlocked,
      setConfidenceThreshold,
      resultsActive,
      resetFilters,
      setMaxDistance,
      maxDistance,
      frames,
      shownSceneName,
      streamSource,
      setSelectedFrame,
    ],
  );
  // (F14 follow-up) The 3D view's button: this moment in Stream, and back in
  // Review (where a box is judged — also when Stream was entered from Evaluate
  // or Explore).
  const handleBridgeToStream = useCallback(() => handleSelectMode('stream'), [handleSelectMode]);
  const handleBridgeToReview = useCallback(() => handleSelectMode('review'), [handleSelectMode]);
  // Reset in evaluate mode: classes back to "all", score back to its default
  // (not to 0, which would count every low-score guess as a prediction).
  // `resetFilters` also clears the distance filter, which evaluate mode neither
  // shows nor applies — it belongs to review mode, so it is put back: a Reset
  // here must not silently undo a filter of the other mode (Edge_F#5 Case 1).
  const handleResetEvaluationFilters = useCallback(() => {
    resetFilters();
    setMaxDistance(maxDistance);
    setConfidenceThreshold(showing3D ? DEFAULT_MIN_SCORE_3D : DEFAULT_MIN_SCORE);
    setMatchThreshold(NUSCENES_DETECTION_RULES.errorThreshold); // (F10) and the resting match distance
    setIouThreshold(IOU_THRESHOLD); // (F7.5) Reset means the default rules again
  }, [resetFilters, setMaxDistance, maxDistance, setConfidenceThreshold, showing3D]);
  // (F10) Which model Evaluate shows: the shipped camera detector, or the
  // uploaded 3D results. A VIEW setting — the frame stays, and so does a
  // selected label (a selected model box of the other kind is dropped by its
  // own effect: it is not on screen any more).
  const handleSelectModel = useCallback(
    (model: 'shipped' | 'uploaded') => {
      const uploaded = model === 'uploaded';
      if (uploaded === resultsActive) return;
      setResultsActive(uploaded);
      applyModelFilters(model);
    },
    [resultsActive, setResultsActive, applyModelFilters],
  );
  const handleRemoveResults = useCallback(() => {
    removeResults();
    if (resultsActive) applyModelFilters('shipped');
  }, [removeResults, resultsActive, applyModelFilters]);

  // (F4-F) Enter / leave practice mode. The scene's practice set is built and
  // then swapped in (F7: the scene on screen stays until it is ready, so the 3D
  // canvas is kept); the frame position is kept (same frame ids), the object
  // selection and playback are not — the boxes themselves change.
  const handleTogglePractice = useCallback(() => {
    setPractice(!practice);
    setSelectedObject(null);
    setIsPlaying(false);
    setAnswersFrameId(null);
  }, [practice, setPractice, setSelectedObject]);
  const practiceScores = useMemo(
    () =>
      plantedErrors && currentFrameId
        ? {
            frame: scorePractice(plantedErrors, reviews, currentFrameId),
            overall: scorePractice(plantedErrors, reviews),
            plantedInFrame: plantedErrors.filter((p) => p.frameId === currentFrameId),
          }
        : null,
    [plantedErrors, reviews, currentFrameId],
  );
  // (F8) Practice mode: the edited boxes of this frame against the REAL label
  // (the scene's own boxes are still in the library while its practice set is
  // on screen). Shown by the practice card only after "Reveal answers".
  const practiceCloseness = usePracticeCloseness(
    plantedErrors,
    labelFrame,
    sceneOnScreen ? sceneLibrary.get(sceneOnScreen.info.name)?.frames : undefined,
    storedEdits.edits,
  );
  // Leaving the frame forgets the reveal (adjusted while rendering, React's
  // pattern for state that follows a prop): coming back shows them hidden, as
  // the card that used to hold this state did when it was re-created.
  if (answersFrameId !== null && answersFrameId !== currentFrameId) setAnswersFrameId(null);
  const answersShown = plantedErrors !== null && currentFrameId !== null && answersFrameId === currentFrameId;
  const handleToggleAnswers = useCallback(
    () => setAnswersFrameId((shown) => (shown === currentFrameId ? null : currentFrameId)),
    [currentFrameId],
  );
  // (#28) While the answers are revealed, the editor shows how far the box ON
  // SCREEN is from the real label — the dragged box too, before it is stored.
  const editorCloseness = useMemo(() => {
    if (!answersShown || !editing || !plantedErrors || !labelFrame || !editor.target) return null;
    const realFrame = sceneOnScreen
      ? sceneLibrary.get(sceneOnScreen.info.name)?.frames.find((frame) => frame.id === labelFrame.id)
      : undefined;
    return realFrame
      ? boxCloseness(realFrame, labelFrame, editor.target.objectId, editor.target.values, plantedErrors)
      : null;
  }, [answersShown, editing, plantedErrors, labelFrame, editor.target, sceneOnScreen, sceneLibrary]);

  // (F3) Every state — loading, error, empty, loaded — renders inside the same
  // WorkspaceShell, so the panes sit in the same place before and after the
  // data arrives (no layout jump). The shell owns zone sizes; the camera cell's
  // ratio follows the dataset (nuScenes photos are 16:9, COCO photos vary → 4:3).
  const cameraAspect = datasetId === 'nuscenes' ? 16 / 9 : 4 / 3;
  // The header stays live in every state (so a dataset switcher, when more
  // than one dataset is offered, is usable while loading or after a failed load).
  // (F10) The model chip of Evaluate's top bar, as a menu: which model is on
  // screen, and the way in for a 3D result file.
  const modelMenu = evaluating ? (
    <ModelMenu
      shippedName={predictions.set?.model.name}
      shippedDetail={t(
        `camera detector · boxes on the ${cameraSlots === 1 ? 'photo' : `${cameraSlots} photos`}${knownFrames ? ` · ${knownFrames.size} frames` : ''}`,
        `카메라 탐지 모델 · 사진 ${cameraSlots}장의 박스${knownFrames ? ` · 프레임 ${knownFrames.size}개` : ''}`,
      )}
      uploaded={
        detection.loaded
          ? {
              fileName: detection.loaded.fileName,
              coverage: describeCoverage(detection.loaded.summary, lang),
              synthetic: detection.loaded.summary.synthetic,
            }
          : null
      }
      active={showing3D ? 'uploaded' : 'shipped'}
      onSelect={handleSelectModel}
      upload={detection.upload}
      onFile={detection.openFile}
      onRemove={handleRemoveResults}
      sample={{
        href: SAMPLE_RESULT_FILE.path,
        fileName: SAMPLE_RESULT_FILE.name,
        size: formatFileSize(SAMPLE_RESULT_FILE.bytes),
      }}
    />
  ) : null;
  // (F10 step C) The dialogs live outside the menu: the menu has closed by the
  // time the file was read. Rendered in every state of the page (also the
  // loading / error one), since an answer may be pending in any of them.
  const resultDialogs = (
    <ResultFileDialogs
      confirm={resultDialog}
      rejected={rejectedFile}
      onUse={detection.confirm}
      onCancel={detection.cancel}
      onDismiss={detection.dismiss}
    />
  );
  const header = (
    <Header
      frameIndex={frameIndex}
      frameCount={frames?.length ?? 0}
      // (F14) Stream shows moments of a recording, not keyframes.
      hideFrameMeta={streaming}
      // Count by 3D boxes — the main view (Rule #5) renders 3D, and on nuScenes
      // the 3D set is the superset (some boxes have no 2D projection).
      detectionCount={currentFrame?.detections3D.length ?? 0}
      datasetId={datasetId}
      onSelectDataset={handleSelectDataset}
      source={currentFrame?.source}
      practiceActive={plantedErrors !== null}
      practiceRequested={practice}
      // (F5) Practice and evaluate exclude each other: the toggle is hidden
      // while evaluating, and Evaluate is blocked while practising.
      onTogglePractice={
        datasetId === 'nuscenes' && mode === 'review' ? handleTogglePractice : undefined
      }
      modeSwitch={
        datasetId === 'nuscenes' ? (
          <ModeSwitch
            mode={mode}
            onSelect={handleSelectMode}
            evaluateBlocked={evaluateBlocked}
            streamBlocked={
              evaluateBlocked
                ? t(
                    'Not available in practice mode. Turn Practice off first.',
                    '연습 모드에서는 쓸 수 없습니다. 먼저 Practice를 끄세요.',
                  )
                : undefined
            }
            exploreBlocked={
              evaluateBlocked
                ? t(
                    'Not available in practice mode: the search runs on the dataset’s real boxes. Turn Practice off first.',
                    '연습 모드에서는 쓸 수 없습니다. 검색은 원래 라벨로만 합니다. 먼저 Practice를 끄세요.',
                  )
                : undefined
            }
          />
        ) : undefined
      }
    >
      {streaming ? (
        <StreamStatus stream={stream} />
      ) : exploring && search ? (
        <span className="text-xs text-zinc-400 tabular-nums lg:whitespace-nowrap">
          {t(
            <>
              <span className="font-semibold text-zinc-100">{search.hits.length}</span> of {search.frames}{' '}
              frames match · {search.scenesWithMatches} of {search.byScene.length} scenes
            </>,
            <>
              조건에 맞는 프레임{' '}
              <span className="font-semibold text-zinc-100">{search.hits.length}</span>개(전체 {search.frames}개) · 장면{' '}
              {search.scenesWithMatches}개(전체 {search.byScene.length}개)
            </>,
          )}
          {scenes.catalog && search.byScene.length < scenes.catalog.scenes.length && (
            <span className="ml-1.5 text-sky-300">
              {t(
                `(${search.byScene.length} / ${scenes.catalog.scenes.length} scenes loaded)`,
                `(장면 ${scenes.catalog.scenes.length}개 중 ${search.byScene.length}개를 불러옴)`,
              )}
            </span>
          )}
        </span>
      ) : evaluating ? (
        <>
        {!sampleCheckOn && !showing3D && (
          <button
            type="button"
            onClick={reportOn ? handleCloseReport : handleOpenReport}
            aria-pressed={reportOn}
            title={t(
              'All scenes on one screen: conditions, totals, recall by drive, day and night at the same distance, the unchecked false alarms',
              '모든 장면의 채점 결과를 한 화면에서 봅니다. 주행별 Recall, 낮과 밤 비교, 아직 확인하지 않은 헛짚음이 있습니다.',
            )}
            className={[
              'text-xs px-2 py-0.5 rounded border transition-colors whitespace-nowrap',
              reportOn
                ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                : 'border-zinc-700 text-zinc-300 hover:border-sky-400/40 hover:text-zinc-100',
            ].join(' ')}
          >
            Report
          </button>
        )}
        {showing3D ? (
          // (F10) The uploaded file against this scene's labels, at the match
          // distance and minimum score in use. The same two numbers, in the
          // same place, as for the 2D model — and what they cover in the tooltip.
          <div
            className="flex items-center gap-3 text-xs text-zinc-400 tabular-nums"
            data-part="headline-3d"
            title={
              scoring?.scene
                ? t(
                    `${shownSceneName ?? 'This scene'}: the ${scoring.scene.counts.frames} frames the file covers, its 3D boxes against this app's labels by the nuScenes detection rules · score ≥ ${confidenceThreshold.toFixed(2)} · centre < ${matchThreshold} m · one scene — see "Scenes in this file" in the panel`,
                    `${shownSceneName ?? '이 장면'}의 점수입니다. 올린 파일의 3D 박스를 이 앱의 라벨과 비교해 nuScenes 규칙으로 채점했습니다. 기준: 프레임 ${scoring.scene.counts.frames}개, 점수 ${confidenceThreshold.toFixed(2)} 이상, 중심 거리 ${matchThreshold} m 미만. 장면 하나의 값이니 다른 장면은 패널의 "Scenes in this file"에서 보세요.`,
                  )
                : t('The uploaded file has no entry for any frame of this scene', '올린 파일에 이 장면의 프레임이 없습니다')
            }
          >
            {modelMenu}
            <span className="whitespace-nowrap text-zinc-300">This scene</span>
            {scoring?.scene ? (
              <>
                <span>
                  Precision{' '}
                  <span className="font-semibold text-zinc-100">{formatPercent(scoring.scene.counts.precision)}</span>
                </span>
                <span>
                  Recall <span className="font-semibold text-zinc-100">{formatPercent(scoring.scene.counts.recall)}</span>
                </span>
              </>
            ) : (
              <span className="whitespace-nowrap text-zinc-500">{scoring ? t('not in the file', '파일에 없음') : t('scoring…', '채점하는 중…')}</span>
            )}
          </div>
        ) : (
        <EvaluationHeadline
          summary={evaluation?.summary ?? null}
          status={predictions.status === 'none' ? 'failed' : predictions.status}
          modelName={predictions.set?.model.name}
          model={modelMenu}
          scope="This scene"
          basis={
            evaluation
              ? t(
                  `${shownSceneName ?? 'This scene'}: all ${evaluation.evaluatedPhotos} evaluated photos (${evaluation.evaluatedFrames} frames × ${evaluation.byCamera.length} camera${evaluation.byCamera.length === 1 ? '' : 's'}), each scored on its own · score ≥ ${evaluationRules.minScore.toFixed(2)} · IoU ≥ ${evaluationRules.iouThreshold} · one scene of one drive — see "All scenes" in the panel`,
                  `${shownSceneName ?? '이 장면'}의 점수입니다. 사진 ${evaluation.evaluatedPhotos}장(프레임 ${evaluation.evaluatedFrames}개 × 카메라 ${evaluation.byCamera.length}대)을 한 장씩 채점해 더했습니다. 기준: 점수 ${evaluationRules.minScore.toFixed(2)} 이상, IoU ${evaluationRules.iouThreshold} 이상. 주행 한 번에서 나온 장면 하나의 값이니, 전체는 패널의 "All scenes"에서 보세요.`,
                )
              : undefined
          }
        />
        )}
        </>
      ) : (
        reviewProgress && (
        <>
          <ReviewProgress
            counts={reviewProgress.overall}
            notSaved={reviewStorageFailed || storedEdits.storageFailed}
            edited={edited.inScene}
            // The practice badge is wider than "Measured".
            tight={plantedErrors !== null}
            onNextRejected={rejectedWalk.onNext}
            rejectedEverywhere={rejectedWalk.count}
            rejectedLeft={rejectedLeftInScene}
            rejectedLeftEverywhere={rejectedWalk.left}
          />
          <ExportMenu
            // (F7) Export and reset act on EVERY scene's records, so the menu
            // counts those — not the scene on screen (Edge_F#7 Case 2).
            reviewedCount={reviewRecordCount}
            editedCount={editRecordCount}
            scope={t('in all scenes', '모든 장면에서')}
            reach={exportReach(
              {
                practice: plantedErrors !== null,
                scenesCovered: exportScenes.length,
                scenesTotal: catalogSceneCount,
              },
              lang,
            )}
            exportNote={exportNote}
            onExport={handleExport}
            onImportFile={reviewImport.openFile}
            reset={resetText}
            onReset={handleResetReviews}
          />
        </>
        )
      )}
    </Header>
  );

  // (F7) The scene picker. Built once, because it is needed in two places: in
  // the timeline, and — when the scene that should be on screen failed or is
  // empty — in the timeline's place of the error state, so there is always a
  // way to another scene (Edge_F#7 Case 1).
  const scenePicker =
    datasetId === 'nuscenes' && scenes.catalog && scenes.catalog.scenes.length > 0 ? (
      <div className="flex items-center gap-2">
      <ScenePicker
        scenes={scenes.catalog.scenes}
        current={shownSceneName}
        pending={scenes.pending}
        onSelect={handleSelectScene}
        onStep={handleStepScene}
        states={scenes.library.states}
        // Practice verdicts are about modified boxes of one scene; the
        // per-scene numbers describe the real data, so they are hidden.
        statLabel={plantedErrors ? undefined : evaluating ? 'Recall' : 'Reviewed'}
        stat={plantedErrors ? undefined : sceneStat}
        // (F10 step C) While uploaded results are on screen each scene carries
        // its dataset split: a `train` scene may have been seen by the model.
        mark={
          showing3D
            ? (name) => {
                const split = splitOfScene(name);
                return split
                  ? { text: SPLIT_TEXT[split].tag, title: t(SPLIT_TEXT[split].title, SPLIT_TEXT[split].titleKo), tone: split === 'train' ? 'alert' : 'default' }
                  : null;
              }
            : undefined
        }
      />
      {/* While a scene loads the picker's text is 34px longer ("→ scene-1077…"): with
          the button next to it the timeline's controls grew and the frames jumped. */}
      {!(scenes.pending && !scenes.pending.error) && <LanguageButton />}
      </div>
    ) : undefined;

  if (error || !frames || frames.length === 0 || !currentFrame || !viewFrame) {
    // Loading (no frames yet) and the one render between frames arriving and
    // the auto-select effect firing (no currentFrame) both show skeletons.
    const loading = !error && (!frames || frames.length > 0);
    const pane = <PanePlaceholder pulse={loading} />;
    let mainContent: ReactNode = pane;
    if (error) {
      mainContent = (
        <PaneMessage>
          <p className="text-rose-400 text-sm">{t('Failed to load sample data', '데이터를 불러오지 못했습니다')}</p>
          <p className="text-zinc-600 text-xs font-mono">{error}</p>
          {scenePicker && (
            <p className="text-zinc-500 text-xs">
              {t('Another scene can be opened from the scene picker below.', '아래의 장면 목록에서 다른 장면을 열 수 있습니다.')}
            </p>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-3 py-1.5 rounded text-xs bg-zinc-800 text-zinc-300 hover:bg-zinc-700 transition-colors"
          >
            Retry
          </button>
        </PaneMessage>
      );
    } else if (frames && frames.length === 0) {
      mainContent = (
        <PaneMessage>
          <p className="text-zinc-400 text-sm">{t('No frames.', '프레임이 없습니다.')}</p>
        </PaneMessage>
      );
    }
    return (
      <>
      <WorkspaceShell
        cameraAspect={cameraAspect}
        topBar={header}
        filterBar={<div className="h-full min-h-10 bg-zinc-900/60 border-b border-zinc-800" />}
        list={pane}
        main={mainContent}
        camera={pane}
        // (F6) nuScenes has the thumbnail row; keep its place while loading
        // so the details panel does not jump when the photos arrive.
        cameraStrip={
          datasetId === 'nuscenes' ? <CameraStripPlaceholder pulse={loading} /> : undefined
        }
        details={<PanePlaceholder pulse={loading} className="min-h-48 lg:min-h-0" />}
        timeline={
          scenePicker && !loading ? (
            <div className={`flex h-full w-full min-h-[84px] items-center px-3 ${PANEL_CLASS}`}>
              {scenePicker}
            </div>
          ) : (
            <PanePlaceholder pulse={loading} className="min-h-[84px]" />
          )
        }
      />
      {resultDialogs}
      </>
    );
  }

  const totalCount = currentFrame.detections3D.length;
  // The review of the selected box in the frame on screen (a plain lookup, not
  // a hook: it sits below the early return). Used by the verdict buttons and
  // by the reasons / note that scroll under them.
  const selectedReview = selectedObjectId
    ? getReview(reviews, currentFrame.id, selectedObjectId)
    : undefined;
  // (F10 step C) The two ends of MIN SCORE for the file on screen (a plain
  // calculation, not a hook: it sits below the early return).
  const scoreRange3D = scoreSliderRange(
    loadedResults?.summary.scoreMin ?? null,
    loadedResults?.summary.scoreMax ?? null,
  );
  // nuScenes labels have measured metres and no score → the distance slider.
  // (F5) In evaluate mode the model's predictions DO have a score → the
  // confidence slider again, named "Min score".
  const filterMode = datasetId === 'nuscenes' && !evaluating ? 'distance' : 'confidence';
  // (F3) Viewer name tags, keyed on the frame's provenance so the 3D tag never
  // claims measured depth for estimated data (Immutable Rule #6). The camera name
  // is the camera on screen (F6); a frame without camera names says "Image".
  const isMeasured = currentFrame.source === 'nuscenes-measured';
  // Practice set: the points are still measured, the boxes are not the
  // dataset's any more — the tag must not read "measured 3D".
  // (F7) The point cloud is fetched per frame: say when it is not there (yet).
  const pointsNote =
    framePoints.status === 'loading'
      ? ' · loading points…'
      : framePoints.status === 'failed'
        ? ' · points unavailable'
        : '';
  const label3D =
    (plantedErrors
      ? 'LiDAR measured · boxes modified (practice)'
      : isMeasured
        ? 'LiDAR · measured 3D'
        : '3D · estimated from 2D') +
    // (F8) With an edited box on screen the picture is no longer only the
    // dataset's labels — the tag says so (Rule #6), as it does for practice.
    (edited.inFrame.size > 0 ? ` · ${edited.inFrame.size} edited` : '') +
    // (F10) With a model's boxes in the view not everything drawn is measured:
    // the tag says which part is not (Rule #6).
    (showing3D ? ' + model boxes' : '') +
    pointsNote;
  const label2D = isMeasured && activeCamera ? activeCamera : 'Image';
  const frameReviewCounts = reviewProgress?.byFrame.get(currentFrame.id);
  // (F4-D) Dataset facts about the selected box, for the strip above the
  // verdict buttons. Null when nothing (in this frame) is selected.
  const selectedBox = selectedObjectId
    ? currentFrame.detections3D.find((d) => d.id === selectedObjectId) ?? null
    : null;
  const selectedEvidence = selectedBox
    ? {
        lidarPoints: selectedBox.annotation?.lidarPoints,
        visibility: selectedBox.annotation?.visibility,
        // (F6) Every camera whose photo shows the box, best view first.
        seenBy: camerasByBestView(currentFrame, selectedBox.id),
        // (F8) The counts above are the dataset's, about ITS box.
        edited: edited.inFrame.has(selectedBox.id),
      }
    : null;
  // (F6) The thumbnail row: each camera's photo, and where the selected box is
  // in it. Only for frames with several cameras. In evaluate mode each
  // thumbnail also says how many labels the model missed in that photo.
  const showCameraStrip = cameraSlots > 1;
  const cameraThumbs: CameraThumb[] = cameraRow.map((view) => {
    // (F7.5) In the sample check the "selected box" is a model box: it is in
    // exactly one photo, and that thumbnail carries the marker — the way back
    // after looking through another camera.
    const sampled = sampleCheckOn ? sampleCheck.current?.item : undefined;
    const box = sampled
      ? sampled.camera === view.name && sampled.bbox
        ? { bbox: sampled.bbox }
        : undefined
      : selectedObjectId
        ? view.detections2D.find((d) => d.id === selectedObjectId)
        : undefined;
    const photo =
      evaluating || exploringModel ? frameEvaluation?.byCamera.get(view.name) : undefined;
    // (F7) Explore with a model condition: how many of the results the search
    // counts are in each photo, so the photo to look at is one click away.
    const searched = exploringModel && photo ? resultsForConditions(conditions, photo.results).length : 0;
    const badge: CameraThumb['badge'] = exploringModel
      ? photo
        ? {
            text: String(searched),
            tone: searched > 0 ? 'alert' : 'muted',
            title: t(
              `${searched} of the results this search counts are in this photo`,
              `검색 조건에 해당하는 결과가 이 사진에 ${searched}개 있습니다`,
            ),
          }
        : undefined
      : !evaluating || !frameEvaluation
        ? undefined
        : photo
          ? {
              text: String(photo.counts.missed),
              tone: photo.counts.missed > 0 ? 'alert' : 'muted',
              title: t(
                `${photo.counts.missed} missed · ${photo.counts.found} found · ${photo.counts.falseAlarm} ${outcomeCountLabel('false-alarm', photo.counts.falseAlarm)} in this photo`,
                `이 사진: 놓침 ${photo.counts.missed}개 · 찾음 ${photo.counts.found}개 · 헛짚음 ${photo.counts.falseAlarm}개`,
              ),
            }
          : { text: '–', tone: 'muted', title: t('No predictions for this photo — not evaluated', '이 사진은 모델 예측이 없어 채점하지 않았습니다') };
    return {
      name: view.name,
      imageUrl: view.imageUrl,
      ...(badge ? { badge } : {}),
      ...(box
        ? {
            marker: {
              x: box.bbox.x / view.imageWidth,
              y: box.bbox.y / view.imageHeight,
              width: box.bbox.width / view.imageWidth,
              height: box.bbox.height / view.imageHeight,
            },
          }
        : {}),
    };
  });
  // (F6) Evaluate mode: the selected 3D box has no result in the photo on
  // screen. Four different reasons, and the panel must not confuse them.
  const selectedNotEvaluated: NotEvaluatedBox | null = (() => {
    if (frameResults.selectedResult || !selectedBox || !selectedEvidence) return null;
    const base = { class: selectedBox.class, distance: detectionDistance(selectedBox) };
    const inPhoto = viewFrame.detections2D.some((d) => d.id === selectedBox.id);
    if (inPhoto && selectedBox.class === BICYCLE_RACK_CLASS) {
      return {
        ...base,
        reason: 'group-region',
        ignoredCount:
          photoEvaluation?.ignored.filter((i) => i.regionObjectId === selectedBox.id).length ?? 0,
      };
    }
    if (inPhoto) return { ...base, reason: 'class-not-evaluated' };
    if (selectedEvidence.seenBy.length === 0) return { ...base, reason: 'no-camera' };
    // In another camera's photo: say how it did there, or at least where it is.
    const elsewhere = describeOtherViews(frameEvaluation?.objects.get(selectedBox.id), activeCamera, lang);
    return {
      ...base,
      reason: 'outside-camera',
      where:
        elsewhere ??
        t(
          `seen by ${selectedEvidence.seenBy.map(cameraShortName).join(', ')}`,
          `${selectedEvidence.seenBy.map(cameraShortName).join(', ')} 사진에 보입니다`,
        ),
    };
  })();
  // The selected box is not in the photo on screen: say which camera has it.
  const otherCameras = (selectedEvidence?.seenBy ?? []).filter((name) => name !== activeCamera);
  const outsideNote =
    otherCameras.length > 0
      ? t(
          `seen by ${otherCameras.map(cameraShortName).join(', ')}`,
          `${otherCameras.map(cameraShortName).join(', ')} 사진에 보입니다`,
        )
      : undefined;
  // (usage finding #8) The same cameras as buttons: one click shows the photo
  // the box IS in.
  // Plain values, not a hook: this is below the early return for "nothing to
  // show yet", where a hook would run on some renders and not on others.
  const outsideCameras = otherCameras.map((name) => ({ name, label: cameraShortName(name) }));

  // The import dialog of whichever screen a file was chosen on (one at a time:
  // the label review's menu and the sample check's are never on screen together).
  const importDialog = reviewImport.dialog ?? sampleCheck.importDialog;

  // (F14) What the 3D view gets in Stream mode INSTEAD of the keyframe's props:
  // an empty frame (nothing of the keyframe is drawn), the stream's layers, and
  // the cover shown while no server has answered. Empty in every other mode.
  const streamView: Partial<ComponentProps<typeof Viewer3D>> =
    streaming && streamFrame
      ? {
          frame: streamFrame,
          selectedId: null,
          selectedModelBoxId: undefined,
          visibleIds: undefined,
          cameraMode: 'fixed',
          aimFrame: undefined,
          nextFrame: null,
          playing: false,
          label: STREAM_LABEL_3D,
          boxColors: undefined,
          legend: undefined,
          note: streamBoxNote(stream, t) ?? undefined,
          path: null,
          pathLegend: undefined,
          modelBoxes: undefined,
          sceneExtra: stream.source ? (
            <StreamLayers source={stream.source} onSelect={setSelectedObject} />
          ) : undefined,
          cover: <StreamCover stream={stream} />,
        }
      : {};

  return (
    <>
    <WorkspaceShell
      cameraAspect={cameraAspect}
      // (usage findings #16 / #29) "Hide photo" in the details panel's title row.
      // Not in the sample check: that screen asks "is the object really
      // there?" ABOUT the photo, so the photo is always shown there and the
      // switch is not offered (its title row has no room for it either: "box 1
      // of 100 · scene-0757 · frame 31 · F" was cut by 43 px at 1280 px). The
      // choice itself is untouched, so it is back on leaving.
      photoHidden={photoHidden && !sampleCheckOn}
      onTogglePhoto={sampleCheckOn ? undefined : () => setPhotoHidden((hidden) => !hidden)}
      topBar={header}
      filterBar={
        streaming ? (
          <StreamBar stream={stream} />
        ) : editing ? (
          // (F8) One box is being edited: no class chips, no distance slider.
          <EditBar
            box={editor.target}
            frameIndex={frameIndex}
            view={editor.view}
            onToggleView={editor.toggleView}
            onUndo={editor.undo}
            onRedo={editor.redo}
            onRevert={editor.revert}
            onDone={editor.exit}
            notSaved={storedEdits.storageFailed}
            practice={plantedErrors !== null}
            rejected={rejectedWalk}
          />
        ) : sampleCheckOn ? (
          // (F7.5) The sample is fixed: no score slider, no class chips.
          <SampleBar
            population={sampleCheck.population}
            size={sampleCheck.size}
            sizes={sampleCheck.sizes}
            onChangeSize={sampleCheck.setSize}
            minScore={DEFAULT_MIN_SCORE}
            onExport={sampleCheck.exportFile}
            canExport={sampleCheck.population !== null}
            judged={sampleCheck.summary?.judged ?? 0}
            verdictCount={Object.keys(sampleCheck.records).length}
            onImportFile={sampleCheck.importFile}
            onClearAll={sampleCheck.clearAll}
            onExit={handleExitSampleCheck}
          />
        ) : exploring && search ? (
          <ExploreBar
            conditions={conditions}
            onChange={setConditions}
            presets={SEARCH_PRESETS}
            classes={searchClasses}
            allowModel={MODEL_CONDITIONS}
            matched={search.hits.length}
            total={search.frames}
          />
        ) : (
        <Filters
          // (F10) 3D results on screen: the chips are the ten names a result
          // file uses, and the count is the frame's model boxes.
          classes={showing3D ? DETECTION_CHIPS : allClasses}
          confidenceThreshold={confidenceThreshold}
          visibleClasses={visibleClasses}
          // (F5) Evaluate mode counts results (what the list shows), not boxes.
          visibleCount={
            showing3D ? (scoring?.shownRows.length ?? 0) : evaluating ? frameResults.queue.length : visibleIds3D.size
          }
          totalCount={
            showing3D ? (scoring?.rows.length ?? 0) : evaluating ? frameResults.ordered.length : totalCount
          }
          filterMode={filterMode}
          {...(showing3D && loadedResults
            ? {
                countNoun: 'results',
                thresholdLabel: 'Min score',
                thresholdTitle:
                  t(
                    'Model boxes scoring below this are treated as if the model had not reported them: not drawn, not counted as found or as false alarms. Higher → fewer false alarms, more misses. AP and mAP do not move: they use every score in the file.',
                    '점수가 이 값보다 낮은 모델 박스는 없는 것으로 봅니다(그리지도, 세지도 않습니다). 값을 높이면 헛짚음은 줄고 놓침은 늘어납니다. AP와 mAP는 모든 점수를 쓰므로 바뀌지 않습니다.',
                  ),
                defaultThreshold: DEFAULT_MIN_SCORE_3D,
                // The file holds no box below its lowest score. (step C) A file
                // whose scores leave 0 … 1 widens the slider to its own range.
                thresholdMin: scoreRange3D.min,
                thresholdMax: scoreRange3D.max,
              }
            : evaluating
            ? {
                countNoun: 'results',
                thresholdLabel: 'Min score',
                thresholdTitle:
                  t(
                    'Model boxes scoring below this are treated as if the model had not reported them. Higher → fewer false alarms, more misses.',
                    '점수가 이 값보다 낮은 모델 박스는 없는 것으로 봅니다. 값을 높이면 헛짚음은 줄고 놓침은 늘어납니다.',
                  ),
                defaultThreshold: DEFAULT_MIN_SCORE,
                // (usage finding #33) The file holds no prediction below this
                // score, so the slider does not go below it either.
                thresholdMin: predictions.set?.model.minScore,
              }
            : {})}
          maxDistance={maxDistance}
          // (F10 step C) The store keeps the threshold in 0 … 1 unless it is
          // told the range of the file on screen — which may be wider.
          onChangeThreshold={
            showing3D ? (value: number) => setConfidenceThreshold(value, scoreRange3D) : setConfidenceThreshold
          }
          onChangeDistance={setMaxDistance}
          onToggleClass={toggleClass}
          onReset={evaluating ? handleResetEvaluationFilters : resetFilters}
          onDeselect={() => setSelectedObject(null)}
          // (F7.5) Evaluate mode: the overlap threshold, next to the score.
          // (F10) The overlap (IoU) rule is the 2D model's: not shown for 3D results.
          afterMetric={
            showing3D ? (
              // (F10) Its counterpart for 3D boxes: the match distance.
              <MatchChoice
                options={NUSCENES_DETECTION_RULES.matchThresholds}
                value={matchThreshold}
                resting={NUSCENES_DETECTION_RULES.errorThreshold}
                onChange={setMatchThreshold}
              />
            ) : evaluating ? (
              <IouChoice value={iouThreshold} onChange={setIouThreshold} />
            ) : undefined
          }
          afterMetricIsDefault={
            !evaluating ||
            (showing3D
              ? matchThreshold === NUSCENES_DETECTION_RULES.errorThreshold
              : iouThreshold === IOU_THRESHOLD)
          }
          // (F7.5) The way into the sample check, next to the numbers it is about.
          extra={
            evaluating && !showing3D ? (
              <button
                type="button"
                onClick={handleEnterSampleCheck}
                title={t(
                  'Judge a random sample of the false alarms that have no label nearby: is the model wrong, or is the label missing?',
                  '근처에 라벨이 없는 헛짚음을 무작위로 뽑아 직접 확인합니다. 모델이 틀렸는지, 라벨이 빠졌는지 판정합니다.',
                )}
                aria-label="Sample check"
                className="text-xs px-2 py-0.5 rounded border border-amber-400/30 text-amber-200 hover:border-amber-300/60 hover:text-amber-100 transition-colors whitespace-nowrap"
              >
                {/* Below 1280 px the class chips need the room (the bar is one line). */}
                Sample<span className="hidden xl:inline"> check</span>
              </button>
            ) : undefined
          }
        />
        )
      }
      list={
        streaming ? (
          <StreamPanel stream={stream} />
        ) : editing ? (
          // (F8) The top-view editor lies over this cell in both of its views,
          // so the list is not drawn at all while it is open. Drawn but hidden,
          // its rows (one per box, up to 156) were rebuilt on every pointer move
          // of a drag for nobody to see. An empty panel keeps the cell's place.
          <div className={`h-full w-full ${PANEL_CLASS}`} />
        ) : sampleCheckOn ? (
          // (F7.5) The sample check lists the SAMPLED model boxes, across scenes.
          <SampleList
            sample={sampleCheck.sample}
            records={sampleCheck.records}
            summary={sampleCheck.summary}
            selectedId={sampleCheck.current?.item.predictionId ?? null}
            onOpen={sampleCheck.open}
            unavailable={sampleCheck.message}
            stepHint={t(`${SHORTCUT_KEYS.next} / ${SHORTCUT_KEYS.previous} to step`, `${SHORTCUT_KEYS.next} / ${SHORTCUT_KEYS.previous} 키로 넘김`)}
          />
        ) : exploring && search ? (
          // (F7) Explore mode lists the FRAMES that match the search.
          <ExploreResults
            hits={orderedHits}
            moments={hitMoments}
            conditions={conditions}
            order={hitOrder}
            onChangeOrder={setHitOrder}
            currentFrameId={currentFrameId}
            onOpen={handleOpenHit}
            scenesWithMatches={search.scenesWithMatches}
            scenesSearched={search.byScene.length}
            scenesPending={(scenes.catalog?.scenes.length ?? 0) - search.byScene.length}
            // "J / K", next first — the same order as the other two lists.
            stepHint={t(`${SHORTCUT_KEYS.next} / ${SHORTCUT_KEYS.previous} to step`, `${SHORTCUT_KEYS.next} / ${SHORTCUT_KEYS.previous} 키로 넘김`)}
          />
        ) : showing3D ? (
          // (F10) 3D results on screen: the frame's RESULTS — its labels against
          // the model's 3D boxes (misses first). One `selectedObjectId`, as ever.
          <ResultList3D
            rows={scoring?.frame ? scoring.rows : null}
            shownRows={scoring?.shownRows ?? []}
            kinds={shownKinds}
            onToggleKind={handleToggleKind}
            selectedId={selectedRow3D?.id ?? null}
            onSelect={setSelectedObject}
            stepHint={t(`${SHORTCUT_KEYS.next} / ${SHORTCUT_KEYS.previous} to step`, `${SHORTCUT_KEYS.next} / ${SHORTCUT_KEYS.previous} 키로 넘김`)}
            pending={scoring === null}
          />
        ) : evaluating ? (
          // (F5) Evaluate mode lists the frame's RESULTS (misses first), not
          // its boxes. A click still goes through the one `selectedObjectId`.
          <ResultList
            results={frameResults.ordered}
            // (F6) The list is the photo on screen; its title says which camera.
            scope={cameraRow.length > 1 && activeCamera ? cameraShortName(activeCamera) : undefined}
            scopeTitle={activeCamera ?? undefined}
            counts={photoEvaluation?.counts ?? null}
            filter={frameResults.filter}
            onToggleKind={handleToggleKind}
            selectedId={
              frameResults.selectedResult ? selectionIdOf(frameResults.selectedResult) : null
            }
            onSelect={setSelectedObject}
            notEvaluated={photoEvaluation?.notEvaluated ?? 0}
            stepHint={t(`${SHORTCUT_KEYS.next} / ${SHORTCUT_KEYS.previous} to step`, `${SHORTCUT_KEYS.next} / ${SHORTCUT_KEYS.previous} 키로 넘김`)}
            unavailable={
              photoEvaluation
                ? undefined
                : predictions.status === 'loading'
                  ? 'Loading predictions…'
                  : !predictions.set
                    ? t('Predictions unavailable.', '모델 예측을 쓸 수 없습니다.')
                    : frameEvaluation
                      ? t('No predictions for this photo — not evaluated.', '이 사진은 모델 예측이 없어 채점하지 않았습니다.')
                      : t('No predictions for this frame — not evaluated.', '이 프레임은 모델 예측이 없어 채점하지 않았습니다.')
            }
          />
        ) : (
        <ObjectList
          frame={currentFrame}
          selectedId={selectedObjectId}
          onSelect={setSelectedObject}
          visibleIds={visibleIds3D}
          verdicts={frameVerdicts}
          editedIds={edited.inFrame}
          // (F4-C) The review queue order, plus the bar that changes it.
          boxes={orderedBoxes}
          orderKey={queueOrder}
          toolbar={
            reviewEnabled ? (
              <QueueBar
                order={queueOrder}
                onChangeOrder={setQueueOrder}
                remaining={queueRemaining}
                hiddenInFrame={hiddenUnreviewedInFrame}
              />
            ) : undefined
          }
        />
        )
      }
      main={
        // (F2-C) DATASET-AWARE key.
        // - COCO: key=frame.id → full Canvas remount per frame, so
        //   OrbitControls resets cleanly on every switch. Edge_#4 Case 6.
        // - nuScenes: a single STABLE key → the Canvas does NOT remount on
        //   frame switch, so the camera holds its position/orbit across
        //   frames and autoplay. Frame-to-frame the boxes move within a still
        //   camera (the "objects move" effect); without this the camera would
        //   bounce every 0.5 s during playback. Edge_F#2 Case 6.
        <Viewer3D
          key={tracksAcrossFrames ? 'nuscenes-sequence' : currentFrame.id}
          // (F7) The frame with its fetched point cloud (same boxes).
          frame={frame3D ?? currentFrame}
          // (F7) A new scene re-fits the camera inside the SAME canvas.
          framingKey={shownSceneName ?? undefined}
          // (F10) A found label and the model box that found it are one result:
          // whichever was clicked, the label is the selected label and its box
          // the selected model box.
          selectedId={showing3D ? (selectedRow3D?.labelId ?? selectedObjectId) : selectedObjectId}
          selectedModelBoxId={showing3D ? (selectedRow3D?.boxId ?? null) : undefined}
          onSelect={setSelectedObject}
          visibleIds={visibleIds3D}
          // (F2-D) Camera-follow + box-tween are nuScenes-only; COCO gets the
          // defaults (fixed camera, no tween) so its path is unchanged.
          // (F8) While a box is being edited the 3D view looks at THAT box,
          // whatever the Follow button says: zooming then goes to the box, not
          // to the middle of the scene. The aim is the stored box, so the view
          // holds still during a drag.
          cameraMode={tracksAcrossFrames ? (editing ? 'follow' : cameraMode) : undefined}
          aimFrame={editing ? (storedFrame ?? undefined) : undefined}
          nextFrame={tracksAcrossFrames ? nextFrame : null}
          playing={tracksAcrossFrames ? isPlaying : false}
          label={label3D}
          // (F5) Evaluate mode: boxes take the colour of their outcome, so the
          // 3D view shows WHERE the model missed. Only colours change — the
          // same Canvas, the same camera. No evaluation for this frame → class
          // colours and no legend.
          // (F7) Explore mode: boxes that do not count toward the search are grey.
          boxColors={
            showing3D
              ? // (F10) The labels in the colour of what the uploaded file made of them.
                (scoring?.frame ? scoring.labelColors : undefined)
              : exploringModel || evaluating
              ? (frameResults.boxColors ?? undefined)
              : exploring
                ? searchBoxColors
                : undefined
          }
          legend={
            showing3D ? (
              // (F10) Solid = the dataset's label, dashed = the model's box;
              // the colour is the outcome. No scoring for this frame → no legend.
              scoring?.frame ? (
                <ModelBoxLegend />
              ) : undefined
            ) : exploringModel && frameResults.boxColors ? (
              <BoxColorLegend anyCamera={cameraRow.length > 1} />
            ) : exploring && searchBoxColors ? (
              <>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-[1px] border border-zinc-100" />
                  {t('in colour: counts toward the search', '색 있는 박스: 검색 조건에 해당')}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-[1px] border border-zinc-600" />
                  {t('grey: other boxes', '회색 박스: 해당 없음')}
                </span>
              </>
            ) : evaluating && frameResults.boxColors ? (
              <BoxColorLegend anyCamera={cameraRow.length > 1} explain={!sampleCheckOn} />
            ) : undefined
          }
          note={evaluating ? (describeUnappliedEdits(editsNotApplied, lang) ?? undefined) : undefined}
          canResetView={!editing}
          path={selectedPath.path}
          pathLegend={
            showPath && tracksAcrossFrames ? <PathLegend status={selectedPath.status} /> : undefined
          }
          // (F10) The uploaded model's boxes for this frame: one dashed object
          // in the SAME canvas. Not passed → the scene holds nothing of them.
          modelBoxes={showing3D ? (scoring?.viewBoxes ?? modelBoxes.shown) : undefined}
          escHint={escapeHint({ editing, sampleCheck: sampleCheckOn }) ?? undefined}
          // (F14 follow-up) The button that shows this moment in the other kind
          // of view. It only calls the mode switch: the moment is carried there
          // (`handleSelectMode`, `useStream`), so the top bar's mode buttons do
          // exactly the same. Not offered where Stream is not (practice, COCO),
          // nor while a box is edited (like "Reset view": the view is the editor's).
          momentBridge={
            streaming
              ? { to: 'review', onGo: handleBridgeToReview }
              : reviewEnabled && !evaluateBlocked && !editing
                ? { to: 'stream', onGo: handleBridgeToStream }
                : undefined
          }
          // (F14) Stream mode: the same view, nothing of the keyframe in it, the
          // stream's layers instead. Last, so it replaces the props above.
          {...streamView}
        />
      }
      camera={
        streaming ? (
          <StreamPhoto stream={stream} />
        ) : (
        <Viewer2D
          // (F6) The frame as the camera on screen sees it.
          frame={viewFrame}
          selectedId={selectedObjectId}
          onSelect={setSelectedObject}
          visibleIds={visibleIds}
          label={label2D}
          outsideNote={outsideNote}
          outsideCameras={outsideCameras}
          onShowCamera={setCamera}
          // (F4-D) Zoom + projected 3D box, only where 2D boxes ARE projections
          // of reviewed 3D boxes. COCO gets no toggle and stays as before.
          zoom={reviewEnabled && cameraZoom}
          onToggleZoom={reviewEnabled ? () => setCameraZoom((z) => !z) : undefined}
          zoomShortcut={SHORTCUT_KEYS.zoom}
          // (F5) Evaluate mode: labels (dashed) and model boxes (solid) in
          // outcome colours, instead of the frame's own boxes. The viewer just
          // draws the rectangles it is given. Without an evaluation for this
          // frame there is nothing to compare, and the labels show as usual.
          // (F7) Explore with a model condition: the results that condition counts.
          overlay={evaluating || exploringModel ? (frameResults.overlay ?? undefined) : undefined}
          legend={(evaluating && !showing3D) || exploringModel ? <OverlayLegend /> : undefined}
        />
        )
      }
      cameraStrip={
        !streaming && showCameraStrip && activeCamera !== null ? (
          <CameraStrip
            cameras={cameraThumbs}
            activeName={activeCamera}
            onSelect={setCamera}
            slots={cameraSlots}
            shortcutHint={`${SHORTCUT_KEYS.previousCamera} ${SHORTCUT_KEYS.nextCamera}`}
          />
        ) : undefined
      }
      details={
        streaming ? (
          <StreamDetails stream={stream} selectedId={selectedObjectId} />
        ) : editing ? (
          <EditPanel
            target={editor.target}
            projector={editor.projector}
            frameIndex={frameIndex}
            pointsStatus={framePoints.status}
            record={
              selectedObjectId ? getReview(reviews, currentFrame.id, selectedObjectId) : undefined
            }
            emptyMessage={EDIT_BLOCK_MESSAGES[reviewBlock ?? 'not-in-frame'][lang]}
            locked={editor.locked}
            onSetField={editor.setField}
            onPreviewField={editor.previewField}
            notSaved={storedEdits.storageFailed}
            practice={plantedErrors !== null}
            onShowSize={editor.showSize}
          />
        ) : sampleCheckOn ? (
          <SamplePanel
            status={sampleCheck.availability.status}
            message={sampleCheck.message}
            item={sampleCheck.current?.item ?? null}
            position={sampleCheck.current?.position ?? null}
            verdict={sampleCheck.current?.verdict ?? null}
            summary={sampleCheck.summary}
            viewingCamera={activeCamera}
            onShowBox={handleShowSampleBox}
            onVerdict={sampleCheck.judge}
            onClear={sampleCheck.clear}
            blocked={sampleCheck.blocked}
            storageFailed={reviewStorageFailed}
            keys={{
              verdicts: [SHORTCUT_KEYS.approve, SHORTCUT_KEYS.reject, SHORTCUT_KEYS.unsure],
              clear: SHORTCUT_KEYS.clear,
              step: SHORTCUT_KEYS.next,
            }}
          />
        ) : exploring && search && frameSearch ? (
          <SearchPanel
            conditions={conditions}
            frameIndex={frameIndex}
            frameBoxCount={totalCount}
            frameValues={frameSearch.values}
            frameMatches={frameSearch.matches}
            byScene={search.byScene}
            currentScene={shownSceneName}
            onOpenScene={handleOpenSceneHits}
            scenesTotal={scenes.catalog?.scenes.length ?? 0}
            scenesPending={(scenes.catalog?.scenes.length ?? 0) - search.byScene.length}
            framesSearched={search.frames}
            framePhotos={cameraRow.length}
            // A model box or label clicked in the photo: say what it is and why.
            pinned={
              exploringModel && frameResults.selectedResult ? (
                <SelectedResult
                  result={frameResults.selectedResult}
                  visibility={visibilityText(selectedBox?.annotation?.visibility)}
                  notEvaluated={null}
                  rules={DEFAULT_EVALUATION_RULES}
                  camera={activeCamera ?? undefined}
                  otherViews={null}
                />
              ) : undefined
            }
          />
        ) : showing3D && loadedResults ? (
          // (F10) 3D results on screen: what is selected, and what the file holds.
          scoring ? (
            <DetectionResultsPanel
              loaded={loadedResults}
              scoring={scoring}
              frameIndex={frameIndex}
              currentScene={shownSceneName}
              onOpenScene={handleSelectScene}
              // An empty set means "every class" (the store's convention).
              classFilterOn={visibleClasses.size > 0}
            />
          ) : (
            <PanePlaceholder pulse />
          )
        ) : evaluating ? (
          // (F5) In evaluate mode the details panel is the evaluation panel.
          <EvaluationPanel
            status={predictions.status === 'none' ? 'failed' : predictions.status}
            error={predictions.error}
            evaluation={evaluation}
            frameEvaluation={frameEvaluation}
            frameIndex={frameIndex}
            frameBoxCount={totalCount}
            model={predictions.set?.model}
            rules={evaluationRules}
            // (F7) The headline is this scene's; every scene is listed below it.
            scope={shownSceneName ?? undefined}
            // An empty set means "every class" (the store's convention).
            classFilterOn={visibleClasses.size > 0}
            scenes={scenesEvaluation}
            scenesTotal={scenes.catalog?.scenes.length ?? 0}
            scenesStale={scenesEvaluationStale}
            onOpenScene={handleSelectScene}
            onOpenReport={handleOpenReport}
            photoNote={
              scenes.catalog?.photo && scenes.catalog.photo.width < scenes.catalog.photo.sourceWidth
                ? t(
                    `the original ${scenes.catalog.photo.sourceWidth}×${scenes.catalog.photo.sourceHeight} photos (the photos shown here are ${scenes.catalog.photo.width}×${scenes.catalog.photo.height} copies)`,
                    `원본 사진 ${scenes.catalog.photo.sourceWidth}×${scenes.catalog.photo.sourceHeight} (화면에는 ${scenes.catalog.photo.width}×${scenes.catalog.photo.height} 크기로 줄여서 보입니다)`,
                  )
                : undefined
            }
            pinned={
              <SelectedResult
                result={frameResults.selectedResult}
                visibility={visibilityText(selectedBox?.annotation?.visibility)}
                // A selected 3D box with no result in this photo: say why.
                notEvaluated={selectedNotEvaluated}
                rules={evaluationRules}
                camera={activeCamera ?? undefined}
                // (F6) The same object in the other cameras' photos.
                otherViews={
                  frameResults.selectedResult && frameResults.selectedResult.kind !== 'false-alarm'
                    ? describeOtherViews(
                        frameEvaluation?.objects.get(frameResults.selectedResult.objectId),
                        activeCamera,
                        lang,
                      )
                    : null
                }
              />
            }
          />
        ) : (
        <AnalyticsPanel
          // (F6) The 2D bbox row describes the box in the photo on screen.
          frame={viewFrame}
          selectedId={selectedObjectId}
          buckets={confidenceBuckets}
          threshold={confidenceThreshold}
          counts={classCounts}
          visibleClasses={visibleClasses}
          onToggleClass={toggleClass}
          // (F8) What the reviewer changed on the selected box, if anything.
          editNote={
            editor.target?.edited ? editor.target.changeText.join(' · ') || 'edited' : undefined
          }
          // (F4) On reviewed datasets the details panel is the review panel:
          // verdict controls pinned above the scrolling details.
          {...(reviewEnabled && frameReviewCounts
            ? {
                title: 'Review',
                headerRight: (
                  <span className="text-[11px] text-zinc-500 tabular-nums">
                    Frame {frameIndex} · {frameReviewCounts.reviewed}/{frameReviewCounts.total}
                  </span>
                ),
                // (usage finding #16) The reject reasons and the note scroll
                // with the facts instead of being pinned above them; the
                // panel goes back to its top when they appear for a box.
                bodyFirst: (
                  <ReviewReasons
                    record={selectedReview}
                    blocked={reviewBlock}
                    onToggleReason={handleToggleReason}
                    onNote={handleNote}
                  />
                ),
                bodyFirstKey:
                  selectedReview && selectedReview.verdict !== 'approved'
                    ? `${selectedObjectId}:${selectedReview.verdict}`
                    : null,
                bodyTop: practiceScores ? (
                  <PracticeScoreCard
                    // (#28) Whether the answers are revealed is the page's: it
                    // outlives the editor and resets per frame.
                    revealed={answersShown}
                    onToggleReveal={handleToggleAnswers}
                    frameScore={practiceScores.frame}
                    overallScore={practiceScores.overall}
                    plantedInFrame={practiceScores.plantedInFrame}
                    closeness={practiceCloseness}
                    onSelect={setSelectedObject}
                  />
                ) : undefined,
                controls: (
                  <ReviewControls
                    record={selectedReview}
                    blocked={reviewBlock}
                    evidence={selectedEvidence}
                    onVerdict={handleVerdict}
                    onClear={handleClearReview}
                    // (F8) The way into the top-view editor, for any box whose
                    // frame can be edited.
                    edit={
                      editor.target
                        ? { edited: editor.target.edited, onEdit: editor.enter }
                        : undefined
                    }
                    queueDone={queue.length > 0 && queueRemaining === 0}
                    onNextFrame={nextReviewFrameId ? handleNextReviewFrame : undefined}
                    hiddenUnreviewed={
                      reviewProgress
                        ? reviewProgress.overall.total - reviewProgress.overall.reviewed
                        : 0
                    }
                    hiddenInFrame={hiddenUnreviewedInFrame}
                  />
                ),
              }
            : {})}
        />
        )
      }
      // (F7.5) The evaluation report, over the list and the 3D view (both stay
      // mounted underneath — the canvas is not re-created).
      // (F8) The top-view editor uses the same slot. Focus view: over the list
      // and the 3D view. Split view: over the list only, with the list and the
      // 3D column made equally wide — the 3D view is the same grid item in the
      // same place in both, so its canvas is only resized.
      overlayLabel={editing ? 'Top view' : undefined}
      overlaySpan={editing && editor.view === 'split' ? 'list' : 'list+main'}
      evenColumns={editing && editor.view === 'split'}
      listEmpty={editing}
      overlay={
        editing && editor.projector ? (
          // (F11) The top view with the side and the front view of the box next to it.
          <EditViews
            frame={currentFrame}
            points={framePointList}
            pointsStatus={framePoints.status}
            projector={editor.projector}
            target={editor.target}
            emptyMessage={EDIT_BLOCK_MESSAGES[reviewBlock ?? 'not-in-frame'][lang]}
            growFrom={editor.growFrom}
            locked={editor.locked}
            practice={plantedErrors !== null}
            closeness={editorCloseness}
            // (F9) The same path the 3D view draws, seen from above.
            path={selectedPath.path}
            pathNote={selectedPath.note}
            onDragStart={editor.beginDrag}
            onDrag={editor.dragTo}
            onDragEnd={editor.endDrag}
            onDragCancel={editor.cancelDrag}
            onElevationDragStart={editor.beginElevationDrag}
            onElevationDrag={editor.dragElevationTo}
            onElevationDragEnd={editor.endElevationDrag}
            keyView={editor.keyView}
            onPointerInView={editor.pointerInView}
            sizeShown={editor.sizeShown}
          />
        ) : reportOn && scenesEvaluation && reportTables ? (
          <EvaluationReport
            scenes={scenesEvaluation}
            scenesTotal={scenes.catalog?.scenes.length ?? 0}
            stale={scenesEvaluationStale}
            model={predictions.set?.model}
            rules={evaluationRules}
            drives={reportTables.drives}
            comparison={reportTables.comparison}
            unlabelled={{
              status: sampleCheck.availability.status,
              message: sampleCheck.message,
              count: sampleCheck.population,
              falseAlarms: sampleCheck.falseAlarms,
              minScore: DEFAULT_MIN_SCORE,
              iouThreshold: IOU_THRESHOLD,
              summary: sampleCheck.summary,
            }}
            onCheckSample={handleEnterSampleCheck}
            onClose={handleCloseReport}
          />
        ) : undefined
      }
      timeline={
        streaming ? (
          <StreamTimeline stream={stream} />
        ) : (
        // (F2-C) Autoplay controls are passed only when the dataset tracks
        // objects (nuScenes); on COCO the play button is hidden (independent
        // frames → playback would be a meaningless slideshow).
        <Timeline
          frames={frames}
          selectedFrameId={currentFrameId}
          onSelectFrame={handleSelectFrame}
          // (F7) A scene has ~40 frames: one bar per frame instead of one photo.
          // COCO keeps its ten thumbnails.
          variant={tracksAcrossFrames ? 'scrubber' : 'thumbnails'}
          leading={scenePicker}
          isPlaying={tracksAcrossFrames ? isPlaying : undefined}
          onTogglePlay={
            tracksAcrossFrames ? () => setIsPlaying((p) => !p) : undefined
          }
          // (F2-D-1) Fixed/Follow camera toggle, nuScenes only.
          cameraMode={tracksAcrossFrames ? cameraMode : undefined}
          onToggleCameraMode={
            tracksAcrossFrames
              ? () => setCameraMode((m) => (m === 'fixed' ? 'follow' : 'fixed'))
              : undefined
          }
          // Reset-to-frame-1 is sequence-only → nuScenes; COCO frames are
          // independent so it's hidden there (callback omitted).
          // (F9) The path switch, next to Follow. nuScenes only.
          showPath={tracksAcrossFrames ? showPath : undefined}
          onTogglePath={tracksAcrossFrames ? () => setShowPath((on) => !on) : undefined}
          onReset={tracksAcrossFrames ? handleResetSequence : undefined}
          // (F5) Evaluate mode: "N missed" per frame instead of review counts.
          reviewCounts={evaluating || exploring ? undefined : reviewProgress?.byFrame}
          // (F7) Explore mode: which frames match the search, and by how much.
          badges={exploring ? searchBadges : showing3D ? scoringBadges : evaluationBadges}
        />
        )
      }
    />
    {importDialog && <ImportDialog {...importDialog} />}
    {resultDialogs}
    </>
  );
}

// (F3) Stand-in for a pane while loading / on error. Fills its cell so the
// workspace keeps its final geometry before data arrives.
function PanePlaceholder({ pulse, className = '' }: { pulse: boolean; className?: string }) {
  return (
    <div
      className={`h-full w-full ${PANEL_CLASS} ${pulse ? 'animate-pulse' : ''} ${className}`}
    />
  );
}

function PaneMessage({ children }: { children: ReactNode }) {
  return (
    <div className={`h-full w-full ${PANEL_CLASS} flex flex-col items-center justify-center gap-3 p-8 text-center`}>
      {children}
    </div>
  );
}
