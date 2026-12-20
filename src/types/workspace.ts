import type { AiCadAction } from './ai';
import type { AssemblyData } from './assembly';
import type { CaeProjectData } from './cae';
import type { CamProjectData } from './cam';
import type { DrawingSheetData } from './drafting';
import type { ParametricFeature } from './parametric';

export type ThemeId = 'blue' | 'red' | 'gold' | 'black' | 'white';

export type ModuleId =
  | 'home'
  | 'cad'
  | 'sketch'
  | 'modeling'
  | 'surface'
  | 'assembly'
  | 'drafting'
  | 'cam'
  | 'cae'
  | 'machine-hub'
  | 'ai-assistant'
  | 'settings';

export type AssemblyModelType = 'turbine' | 'gearbox' | 'bracket' | 'manifold';

export type PrimitiveType = 'block' | 'cylinder' | 'sphere' | 'cone' | 'torus' | 'wedge';

export type TransformToolMode = 'select' | 'translate' | 'rotate' | 'scale';

export type ProjectKind = 'part' | 'assembly' | 'sketch';

export type UnitSystem = 'mm' | 'in' | 'm';

export type ViewShadeMode = 'solid' | 'wireframe' | 'edges' | 'stress';

export type CameraPreset =
  | 'iso'
  | 'front'
  | 'back'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'fit';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  label: string;
  description: string;
  isDark: boolean;
  colors: {
    background: string;
    panel: string;
    primary: string;
    secondary: string;
    highlight: string;
    text: string;
    onPrimary: string;
    border: string;
    viewportBg: string;
    gridMinor: string;
    gridMajor: string;
    modelBase: string;
    modelSecondary: string;
    selection: string;
    multiSelection: string;
    wireEdge: string;
  };
}

export interface NavigationItem {
  id: ModuleId;
  label: string;
  shortLabel: string;
  description: string;
  group: 'workspace' | 'engineering' | 'system';
  usesViewport: boolean;
}

export interface CadObjectDimensionsMm {
  width: number;
  height: number;
  depth: number;
}

export interface CadObject {
  id: string;
  name: string;
  type: PrimitiveType;
  visible: boolean;
  material: string;
  customColor?: string;
  position: [number, number, number];
  rotation: [number, number, number]; // degrees
  scale: [number, number, number];
  dimensionsMm: CadObjectDimensionsMm;
  createdAt: number;
}

export interface FeatureNode {
  id: string;
  name: string;
  type: 'assembly' | 'component' | 'body' | 'sketch' | 'datum' | 'fastener' | 'operation';
  visible: boolean;
  suppressed?: boolean;
  material: string;
  massKg: number;
  position: [number, number, number];
  rotation: [number, number, number];
  dimensionsMm: [number, number, number];
  children?: FeatureNode[];
}

export interface ProjectRecord {
  id: string;
  name: string;
  code: string;
  kind: ProjectKind;
  module: ModuleId;
  modelType: AssemblyModelType;
  showReferenceAssembly?: boolean;
  thumbnail?: string;
  description: string;
  material: string;
  units: UnitSystem;
  revision: string;
  author: string;
  updatedAt: number;
  createdAt: number;
  isTemplate?: boolean;
  features: FeatureNode[];
  cadObjects?: CadObject[];
  parametricFeatures?: ParametricFeature[];
  assemblyData?: AssemblyData;
  draftingData?: DrawingSheetData;
  sketchEntities?: SketchEntity[];
  camOperations?: CamOperation[];
  camData?: CamProjectData;
  caeStudy?: CaeStudyConfig;
  caeData?: CaeProjectData;
}

export type SketchTool = 'select' | 'line' | 'rect' | 'circle' | 'dimension';

export interface SketchEntity {
  id: string;
  type: 'line' | 'rect' | 'circle';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
}

export interface CamOperation {
  id: string;
  name: string;
  strategy: string;
  tool: string;
  spindleRpm: number;
  feedMmMin: number;
  stepoverMm: number;
  estMinutes: number;
  enabled: boolean;
}

export interface CaeStudyConfig {
  name: string;
  analysisType: 'Linear Static' | 'Modal' | 'Thermal';
  loadNewtons: number;
  constraint: string;
  maxStressMPa: number;
  yieldStrengthMPa: number;
  maxDisplacementMm: number;
  safetyFactor: number;
  meshElements: number;
}

export interface MachineProfile {
  id: string;
  name: string;
  type: '5-Axis Mill' | '3-Axis Mill' | 'CNC Lathe' | 'Metal Additive';
  controller: string;
  envelopeMm: string;
  maxRpm: number;
  postProcessor: string;
  availability: 'Ready' | 'In Setup' | 'Scheduled';
  notes: string;
}

export interface RibbonAction {
  id: string;
  label: string;
  iconName: string;
  shortcut?: string;
  command: string;
  primary?: boolean;
}

export interface RibbonGroup {
  id: string;
  title: string;
  actions: RibbonAction[];
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  contextModule?: ModuleId;
  error?: boolean;
  proposedActions?: AiCadAction[];
  actionsApplied?: boolean;
  source?: 'gemini' | 'local-parser';
}

export interface ToastNotice {
  id: string;
  message: string;
  kind: 'info' | 'success' | 'warning';
}

export interface WorkspacePreferences {
  units: UnitSystem;
  gridSnap: boolean;
  gridSizeMm: number;
  showOrigin: boolean;
  showGrid: boolean;
  autoSave: boolean;
  defaultTheme: ThemeId;
  defaultViewMode: ViewShadeMode;
  explodedFactor: number;
  showSectionPlane: boolean;
}
