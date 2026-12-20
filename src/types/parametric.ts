export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export type SketchPlaneKind = 'XY' | 'XZ' | 'YZ' | 'face' | 'custom';

export interface SketchPlaneDef {
  kind: SketchPlaneKind;
  label: string;
  origin: Vec3; // CAD mm (X, Y, Z where Z is up)
  normal: Vec3; // unit vector in CAD mm space
  xAxis: Vec3; // unit vector
  yAxis: Vec3; // unit vector
  offsetMm?: number;
  tiltXDeg?: number;
  tiltYDeg?: number;
  parentBodyId?: string;
}

export type SketchDrawTool =
  | 'select'
  | 'line'
  | 'rect'
  | 'circle'
  | 'arc'
  | 'arc3pt'
  | 'polygon'
  | 'polyline'
  | 'spline'
  | 'ellipse'
  | 'slot'
  | 'centerline'
  | 'dimension';

export type SketchEditTool =
  | 'trim'
  | 'extend'
  | 'offset'
  | 'mirror'
  | 'fillet'
  | 'chamfer'
  | 'move'
  | 'rotate'
  | 'copy'
  | 'delete';

export type SketchToolMode = SketchDrawTool | SketchEditTool;

export type SketchEntityKind =
  | 'line'
  | 'rect'
  | 'circle'
  | 'arc'
  | 'arc3pt'
  | 'polygon'
  | 'polyline'
  | 'spline'
  | 'ellipse'
  | 'slot'
  | 'centerline';

export interface ParametricSketchEntity {
  id: string;
  kind: SketchEntityKind;
  construction?: boolean;
  fixed?: boolean;
  /** Primary coordinates in sketch plane local mm */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Optional 3rd control point (for arc / arc3pt / slot width handle) */
  x3?: number;
  y3?: number;
  /** Polygon side count */
  sides?: number;
  /** Multi-point entities: polyline / spline */
  points?: Vec2[];
  /** Optional label override or dimension readout */
  label?: string;
}

export type SketchConstraintKind =
  | 'horizontal'
  | 'vertical'
  | 'coincident'
  | 'parallel'
  | 'perpendicular'
  | 'tangent'
  | 'equal'
  | 'concentric'
  | 'symmetric'
  | 'fixed'
  | 'distance'
  | 'radius'
  | 'diameter'
  | 'angle';

export interface SketchConstraint {
  id: string;
  kind: SketchConstraintKind;
  entityIds: string[]; // 1 or 2 entities
  pointIndices?: [number, number]; // optional vertex index per entity
  value?: number; // mm or degrees for dimensional constraints
  axisRef?: 'X' | 'Y' | string; // optional symmetry axis entityId
  satisfied?: boolean;
  residual?: number;
}

export type ConstraintStatus =
  | 'under-constrained'
  | 'fully-constrained'
  | 'over-constrained';

export interface SketchSolveSummary {
  status: ConstraintStatus;
  dof: number;
  variables: number;
  constraintRows: number;
  rank: number;
  redundantCount: number;
  iterations: number;
  maxResidual: number;
  unsatisfiedIds: string[];
  closedProfileCount: number;
}

export interface ClosedProfile2D {
  id: string;
  outer: Vec2[]; // CCW winding in mm
  holes: Vec2[][]; // CW winding in mm
  areaMm2: number;
  sourceEntityIds: string[];
}

export type ParametricFeatureKind =
  | 'sketch'
  | 'extrude'
  | 'revolve'
  | 'pocket'
  | 'hole'
  | 'loft'
  | 'sweep'
  | 'pattern'
  | 'boolean'
  | 'modify'
  | 'imported-mesh';

export interface BaseFeature {
  id: string;
  name: string;
  kind: ParametricFeatureKind;
  suppressed: boolean;
  createdAt: number;
  lastError?: string;
  lastWarning?: string;
}

export interface SketchFeature extends BaseFeature {
  kind: 'sketch';
  plane: SketchPlaneDef;
  entities: ParametricSketchEntity[];
  constraints: SketchConstraint[];
  solveSummary?: SketchSolveSummary;
}

export interface ExtrudeFeature extends BaseFeature {
  kind: 'extrude';
  sketchId: string;
  depthMm: number;
  reverse: boolean;
  symmetric: boolean;
  draftAngleDeg: number;
  twistDeg: number;
  operation: 'new-body' | 'union' | 'cut';
  targetBodyId?: string;
}

export interface RevolveFeature extends BaseFeature {
  kind: 'revolve';
  sketchId: string;
  axis: 'X' | 'Y' | 'centerline';
  axisOffsetMm: number;
  angleDeg: number;
  fullRevolution: boolean;
  segments: number;
  operation: 'new-body' | 'union' | 'cut';
  targetBodyId?: string;
}

export interface PocketFeature extends BaseFeature {
  kind: 'pocket';
  sketchId: string;
  targetBodyId: string;
  depthMm: number;
  throughAll: boolean;
  reverse: boolean;
}

export interface HoleFeature extends BaseFeature {
  kind: 'hole';
  targetBodyId: string;
  positionMm: Vec3;
  normal: Vec3;
  diameterMm: number;
  depthMm: number;
  throughAll: boolean;
  holeStyle: 'simple' | 'counterbore' | 'countersink';
  cboreDiameterMm: number;
  cboreDepthMm: number;
  csinkDiameterMm: number;
  csinkAngleDeg: number;
}

export interface LoftFeature extends BaseFeature {
  kind: 'loft';
  sketchIds: string[];
  operation: 'new-body' | 'union';
  targetBodyId?: string;
}

export interface SweepFeature extends BaseFeature {
  kind: 'sweep';
  profileSketchId: string;
  pathSketchId: string;
  operation: 'new-body' | 'union';
  targetBodyId?: string;
}

export interface PatternFeature extends BaseFeature {
  kind: 'pattern';
  targetBodyId: string;
  patternType: 'linear' | 'circular' | 'mirror';
  count: number;
  spacingMm: number;
  direction: Vec3;
  axis: 'X' | 'Y' | 'Z';
  totalAngleDeg: number;
  mirrorPlane: 'XY' | 'XZ' | 'YZ';
}

export interface BooleanFeature extends BaseFeature {
  kind: 'boolean';
  operation: 'union' | 'subtract' | 'intersect';
  baseBodyId: string;
  toolBodyId: string;
}

export type ModifyOperationType =
  | 'fillet'
  | 'chamfer'
  | 'shell'
  | 'draft'
  | 'face-offset'
  | 'face-move'
  | 'delete-face'
  | 'replace-face'
  | 'split-body'
  | 'mirror-body'
  | 'transform';

export interface ModifyFeature extends BaseFeature {
  kind: 'modify';
  modifyType: ModifyOperationType;
  targetBodyId: string;
  radiusMm: number;
  distanceMm: number;
  wallThicknessMm: number;
  draftAngleDeg: number;
  faceNormal: Vec3;
  faceOriginMm: Vec3;
  planeOffsetMm: number;
  translationMm: Vec3;
  rotationDeg: Vec3;
  scaleVec?: Vec3;
  mirrorPlane: 'XY' | 'XZ' | 'YZ';
}

export interface ImportedMeshFeature extends BaseFeature {
  kind: 'imported-mesh';
  sourceFormat: 'stl' | 'obj' | '3mf' | 'step' | 'iges' | 'dxf';
  sourceFilename: string;
  /** Interleaved XYZ positions in CAD Z-up mm */
  positions: number[];
  /** Triangle indices */
  indices: number[];
  material?: string;
}

export type ParametricFeature =
  | SketchFeature
  | ExtrudeFeature
  | RevolveFeature
  | PocketFeature
  | HoleFeature
  | LoftFeature
  | SweepFeature
  | PatternFeature
  | BooleanFeature
  | ModifyFeature
  | ImportedMeshFeature;

export interface SelectedFaceInfo {
  bodyId: string;
  bodyName: string;
  originMm: Vec3; // CAD mm
  normal: Vec3; // CAD unit normal
  xAxis: Vec3;
  yAxis: Vec3;
}

export interface BuiltSolidBody {
  id: string;
  name: string;
  sourceFeatureId: string;
  material: string;
  visible: boolean;
  /** Interleaved XYZ positions in Three.js world units (Y-up, 1 unit = 100 mm) */
  positions: Float32Array;
  /** Triangle indices */
  indices: Uint32Array;
  /** Exact CAD kernel volume in mm³ */
  volumeMm3: number;
  /** Exact CAD kernel surface area in mm² */
  surfaceAreaMm2: number;
  /** Exact CAD bounding box in mm (Z-up) */
  bboxMinMm: Vec3;
  bboxMaxMm: Vec3;
  /** Exact signed-tetrahedron center of mass in CAD mm (Z-up) */
  centerOfMassMm?: Vec3;
  /** Topological genus (number of through-handles/holes) */
  genus?: number;
  /** Triangle count of solid mesh */
  triangleCount?: number;
  watertight: boolean;
}

export interface ParametricRebuildResult {
  bodies: BuiltSolidBody[];
  featureErrors: Record<string, string>;
  featureWarnings: Record<string, string>;
  kernelReady: boolean;
  kernelError?: string;
}

export type FeatureDialogMode =
  | null
  | {
      kind: Exclude<ParametricFeatureKind, 'sketch' | 'imported-mesh'>;
      editingFeatureId?: string;
    };
