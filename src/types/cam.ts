import type { Vec3 } from './parametric';

export type CamMachineType =
  | '3-axis-mill'
  | '4-axis-mill'
  | '5-axis-mill'
  | 'cnc-router'
  | 'cnc-lathe';

export type CamWcsCode = 'G54' | 'G55' | 'G56' | 'G57' | 'G58' | 'G59';

export type CamPostProcessorId =
  | 'fanuc'
  | 'haas'
  | 'siemens'
  | 'grbl'
  | 'linuxcnc'
  | 'marlin';

export type CamToolType =
  | 'flat-endmill'
  | 'ball-nose'
  | 'face-mill'
  | 'drill'
  | 'chamfer'
  | 'custom';

export type CamOperationType =
  | 'facing'
  | 'contour-2d'
  | 'pocket'
  | 'slot'
  | 'drilling'
  | 'peck-drilling'
  | 'chamfer'
  | 'roughing-3d'
  | 'finishing-3d';

export type CamMoveKind =
  | 'rapid'
  | 'cut'
  | 'plunge'
  | 'entry'
  | 'exit'
  | 'tool-change'
  | 'spindle';

export interface CamTool {
  id: string;
  number: number;
  name: string;
  type: CamToolType;
  diameterMm: number;
  fluteLengthMm: number;
  overallLengthMm: number;
  shankDiameterMm: number;
  holderDiameterMm: number;
  holderLengthMm: number;
  flutes: number;
  feedMmMin: number;
  plungeMmMin: number;
  spindleRpm: number;
  direction: 'cw' | 'ccw';
  cornerRadiusMm?: number;
  chamferAngleDeg?: number;
  customProfileNote?: string;
}

export interface CamStockSetup {
  mode: 'auto-from-cad' | 'fixed-box';
  sizeMm: Vec3; // X width, Y depth, Z height
  positionMm: Vec3; // center X, center Y, bottom Z in WCS
  marginMm: Vec3; // side X, side Y, top Z margin when auto-from-cad
  material: string;
}

export interface CamSafeHeights {
  clearanceMm: number;
  retractMm: number;
  feedPlaneMm: number;
}

export interface CamPostConfig {
  programNumber: number;
  coolant: 'off' | 'flood' | 'mist';
  lineNumbers: boolean;
  useCannedCycles: boolean;
  unitMode: 'mm' | 'in';
  includeComments: boolean;
}

export interface CamMachineSetup {
  machineType: CamMachineType;
  name: string;
  wcs: CamWcsCode;
  workOffsetMm: Vec3;
  axesEnabled: {
    x: boolean;
    y: boolean;
    z: boolean;
    a: boolean;
    b: boolean;
    c: boolean;
  };
  travelMinMm: Vec3;
  travelMaxMm: Vec3;
  maxRpm: number;
  maxFeedMmMin: number;
  safeHeights: CamSafeHeights;
  postProcessor: CamPostProcessorId;
  postConfig: CamPostConfig;
  stock: CamStockSetup;
}

export interface CamOpConfig {
  id: string;
  name: string;
  type: CamOperationType;
  enabled: boolean;
  toolId: string;
  stepoverMm: number;
  stepdownMm: number;
  stockToLeaveMm: number;
  targetDepthMm: number; // positive depth measured below stock top
  peckDepthMm: number;
  dwellSec: number;
  chamferWidthMm: number;
  cutDirection: 'climb' | 'conventional';
  leadInRadiusMm: number;
  useRampEntry: boolean;
  sourceSketchId?: string;
  notes?: string;
}

export interface CamMoveSegment {
  index: number;
  opId: string;
  opName: string;
  toolId: string;
  toolNumber: number;
  kind: CamMoveKind;
  from: Vec3;
  to: Vec3;
  feedMmMin: number;
  spindleRpm: number;
  comment?: string;
  collision?: boolean;
  overTravel?: boolean;
  gouge?: boolean;
}

export interface CamOpToolpathStats {
  opId: string;
  opName: string;
  segmentCount: number;
  totalCutMm: number;
  totalRapidMm: number;
  estMinutes: number;
  minZMm: number;
  maxZMm: number;
  collisionCount: number;
  overTravelCount: number;
  gougeCount: number;
  warnings: string[];
}

export interface CamHeightfieldGrid {
  nx: number;
  ny: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  bottomZ: number;
  topZ: number;
  dx: number;
  dy: number;
  partHeights: Float32Array; // CAD target top Z per cell (bottomZ if empty)
  initialStock: Float32Array; // Initial stock top Z per cell
  stockHeights: Float32Array; // Current simulated stock top Z per cell
}

export interface CamRemovalMetrics {
  initialVolumeMm3: number;
  remainingVolumeMm3: number;
  removedVolumeMm3: number;
  partVolumeMm3: number;
  excessRemainingMm3: number;
  gougeVolumeMm3: number;
  gougeCellCount: number;
  collisionCount: number;
  overTravelCount: number;
}

export type CamSafetySeverity = 'error' | 'warning' | 'info';

export interface CamSafetyIssue {
  id: string;
  severity: CamSafetySeverity;
  category:
    | 'travel-limit'
    | 'collision'
    | 'safe-height'
    | 'spindle-feed'
    | 'work-offset'
    | 'postprocessor'
    | 'tooling'
    | 'capability';
  opId?: string;
  moveIndex?: number;
  message: string;
  recommendation: string;
}

export interface CamProjectData {
  setup: CamMachineSetup;
  tools: CamTool[];
  operations: CamOpConfig[];
  customGcodeOverride?: string | null;
  updatedAt: number;
}

export interface CamPartMesh {
  positions: number[]; // CAD Z-up mm
  indices: number[];
  bboxMinMm: Vec3;
  bboxMaxMm: Vec3;
  triangleCount: number;
  sourceLabel: string;
  hasRealGeometry: boolean;
}

export interface CamHoleFeature {
  centerMm: [number, number];
  topZMm: number;
  depthMm: number;
  diameterMm: number;
  source: string;
}

export interface CamProgramResult {
  segments: CamMoveSegment[];
  opStats: CamOpToolpathStats[];
  totalCutMm: number;
  totalRapidMm: number;
  totalEstMinutes: number;
  toolChangeCount: number;
  grid: CamHeightfieldGrid;
  safetyIssues: CamSafetyIssue[];
  partMesh: CamPartMesh;
  detectedHoles: CamHoleFeature[];
}

export interface CamPostOutput {
  postProcessor: CamPostProcessorId;
  fileExtension: string;
  code: string;
  lines: string[];
  segmentToLine: Record<number, number>; // segment index -> 0-based line index
  lineToSegment: Record<number, number>; // 0-based line index -> segment index
  warnings: string[];
}

export interface CamGcodeValidationIssue {
  lineNumber: number; // 1-based
  severity: CamSafetySeverity;
  message: string;
}
