export { estimateDetection3D, estimateDetections3D } from './bbox-estimator';
export { generatePointCloud, makeRng, type Rng } from './pointcloud-generator';
export { enrichFrame } from './frame-enricher';
export { depthToColor, depthRange } from './depth-color';
export {
  quatNuToThree,
  globalToEgo,
  globalQuatToEgo,
  sensorToGlobal,
  egoToThree,
  egoQuatToThree,
  threeToEgo,
  egoToGlobal,
  threeQuatToEgo,
  egoQuatToGlobal,
  nuSizeToLocal,
  type Vec3,
  type QuatXYZW,
  type QuatWXYZ,
  type Pose,
} from './transforms';
export {
  egoToCamera,
  cameraToPixel,
  boxCornersEgo,
  projectCornersToBbox,
  projectBoxCorners,
  BOX_EDGES,
  BOX_FRONT_FACE,
  type Intrinsic,
  type PixelProjection,
} from './projection';
// (Vec3 is already exported from ./transforms — re-export only the function +
// its result type to avoid a duplicate Vec3 export.)
export { frameBoxesForCamera, selectFollowTarget, type CameraFraming } from './camera-framing';
export { lerpVec3, slerpQuat } from './interpolation';
export {
  EGO_MARKER_HEIGHT,
  EGO_MARKER_LEGEND,
  EGO_MARKER_LEGEND_KO,
  egoMarkerOutline,
} from './ego-marker';
export { zoomRegion, type ImageRegion } from './camera-zoom';
export {
  boxWireSegments,
  dashSegments,
  MODEL_BOX_DASH,
  type DashPattern,
  type WireBox,
} from './box-wire';
