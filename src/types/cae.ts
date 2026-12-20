import type { Vec3 } from './parametric';

export type CaeAnalysisKind = 'structural' | 'thermal' | 'modal' | 'motion';

export type CaeBoundaryFace = '-Z' | '+Z' | '-X' | '+X' | '-Y' | '+Y';

export type CaeFieldView =
  | 'stress'
  | 'displacement'
  | 'strain'
  | 'safety-factor'
  | 'temperature'
  | 'heat-flux'
  | 'mode-shape'
  | 'mesh'
  | 'dfm-thickness'
  | 'dfm-draft'
  | 'nominal';

export interface CaeMaterial {
  id: string;
  name: string;
  category: 'metal' | 'polymer' | 'custom';
  isCustom?: boolean;
  densityKgM3: number;
  youngsModulusGPa: number;
  poissonsRatio: number;
  yieldStrengthMPa: number;
  thermalConductivityWmK: number;
  specificHeatJKgK: number;
  thermalExpansion1e6K: number;
}

export interface CaeMeshSettings {
  elementSizeMm: number;
  refinementLevel: 1 | 2 | 3;
  showMeshEdges: boolean;
}

export interface CaeBoundaryConfig {
  fixedFace: CaeBoundaryFace;
  loadFace: CaeBoundaryFace;
  forceVectorN: Vec3; // [Fx, Fy, Fz]
  heatSourceFace: CaeBoundaryFace;
  heatSourceTempC: number;
  heatPowerW: number;
  ambientTempC: number;
  convectionCoeffWm2K: number;
}

export interface CaeMotionConfig {
  jointType: 'revolute' | 'prismatic';
  axis: 'X' | 'Y' | 'Z';
  pivotMm: Vec3;
  rangeMin: number; // deg for revolute, mm for prismatic
  rangeMax: number;
  frequencyHz: number;
}

export interface CaeSolverSettings {
  maxIterations: number;
  tolerance: number;
}

export interface DfmSettings {
  minWallTargetMm: number;
  minHoleTargetMm: number;
  pullDirection: 'Z' | 'Y' | 'X';
  minDraftAngleDeg: number;
}

export interface CaeProjectData {
  analysisKind: CaeAnalysisKind;
  activeMaterialId: string;
  materials: CaeMaterial[];
  mesh: CaeMeshSettings;
  boundary: CaeBoundaryConfig;
  motion: CaeMotionConfig;
  solver: CaeSolverSettings;
  dfm: DfmSettings;
  activeModeIndex: number; // 0..3
  deformScale: number;
  updatedAt: number;
}

export interface CaeVoxelElement {
  ix: number;
  iy: number;
  iz: number;
  centerMm: Vec3;
  isFixed: boolean;
  isLoaded: boolean;
  isHeatSource: boolean;
  isSurface: boolean;
  dispMm: Vec3;
  vonMisesMPa: number;
  strain: number;
  safetyFactor: number;
  tempC: number;
  heatFluxWm2: number;
  modeDispsMm: Vec3[]; // 4 modes
}

export interface CaeMeshStats {
  voxelCount: number;
  nodeCount: number;
  cadTriangleCount: number;
  elementSizeMm: number;
  minAspectRatio: number;
  meanAspectRatio: number;
  maxAspectRatio: number;
  voxelVolumeMm3: number;
  exactVolumeMm3: number;
  volumeDiscrepancyPct: number;
  warnings: string[];
}

export interface CaeModalMode {
  modeNumber: number;
  frequencyHz: number;
  maxModalDispMm: number;
  effectiveMassRatio: number;
}

export interface DfmHoleIssue {
  source: string;
  diameterMm: number;
  depthMm: number;
  ldRatio: number;
  status: 'ok' | 'warning' | 'critical';
  note: string;
}

export interface DfmReport {
  exactVolumeMm3: number;
  surfaceAreaMm2: number;
  bboxSizeMm: Vec3;
  massKg: number;
  billetVolumeMm3: number;
  buyToFlyRatio: number;
  scrapFractionPct: number;
  minWallMm: number | null;
  avgWallMm: number | null;
  thinWallCount: number;
  holes: DfmHoleIssue[];
  zeroDraftFaceCount: number;
  undercutFaceCount: number;
  minDraftMeasuredDeg: number | null;
  triangleThicknessMm: Float32Array;
  triangleDraftDeg: Float32Array;
  triangleUndercut: Uint8Array;
  issues: {
    severity: 'critical' | 'warning' | 'info';
    category: 'wall' | 'hole' | 'draft' | 'undercut' | 'material';
    message: string;
    recommendation: string;
  }[];
}

export interface CaeSimulationResult {
  hasRealGeometry: boolean;
  sourceLabel: string;
  solverMethodLabel: string;
  solveTimeMs: number;
  converged: boolean;
  iterationsRun: number;
  residual: number;
  elements: CaeVoxelElement[];
  elementSizeMm: number;
  gridDims: [number, number, number];
  gridOriginMm: Vec3;
  meshStats: CaeMeshStats;
  // Structural metrics
  maxStressMPa: number;
  maxDisplacementMm: number;
  maxStrain: number;
  minSafetyFactor: number;
  // Thermal metrics
  minTempC: number;
  maxTempC: number;
  avgTempC: number;
  maxHeatFluxWm2: number;
  // Modal metrics
  modes: CaeModalMode[];
  // DFM
  dfm: DfmReport;
}
