import type { Vec3 } from './parametric';
import type { PrimitiveType } from './workspace';

export type AssemblyConstraintKind =
  | 'fixed'
  | 'coincident'
  | 'concentric'
  | 'parallel'
  | 'perpendicular'
  | 'distance'
  | 'angle'
  | 'tangent';

export type AssemblyRefKind = 'face' | 'edge' | 'axis';

export interface AssemblyGeometryRef {
  componentId: string;
  refKind: AssemblyRefKind;
  /** Point in component-local CAD mm (Z-up) */
  localPointMm: Vec3;
  /** Unit normal / axis direction in component-local CAD coordinates */
  localDirection: Vec3;
  label: string;
}

export interface AssemblyMeshData {
  /** Interleaved XYZ vertex positions in CAD mm (Z-up) */
  positions: number[];
  /** Triangle indices */
  indices: number[];
}

export interface AssemblyComponent {
  id: string;
  name: string;
  sourceKind: 'parametric-part' | 'primitive' | 'imported-stl' | 'imported-json';
  sourceProjectId?: string;
  sourceBodyId?: string;
  primitiveType?: PrimitiveType;
  dimensionsMm?: { width: number; height: number; depth: number };
  parentId?: string | null;
  visible: boolean;
  fixed: boolean;
  material: string;
  color?: string;
  /** World transform in CAD mm (Z-up) */
  positionMm: Vec3;
  /** Euler XYZ rotation in degrees */
  rotationDeg: Vec3;
  scale: Vec3;
  /** Offset direction & distance applied at explodedFactor = 1.0 (CAD mm) */
  explodeVectorMm: Vec3;
  /** Local mesh data in CAD mm (Z-up) */
  mesh: AssemblyMeshData;
  bboxMinMm: Vec3;
  bboxMaxMm: Vec3;
  volumeMm3: number;
  massKg: number;
  createdAt: number;
}

export interface AssemblyConstraint {
  id: string;
  name: string;
  kind: AssemblyConstraintKind;
  refA: AssemblyGeometryRef;
  refB?: AssemblyGeometryRef;
  /** Distance in mm or angle in degrees */
  value?: number;
  enabled: boolean;
  satisfied?: boolean;
  residual?: number;
  message?: string;
}

export interface CollisionPair {
  id: string;
  componentAId: string;
  componentBId: string;
  componentAName: string;
  componentBName: string;
  overlapBoxMinMm: Vec3;
  overlapBoxMaxMm: Vec3;
  approxOverlapMm3: number;
  triangleIntersections: number;
  severity: 'clearance' | 'contact' | 'interference';
}

export interface AssemblyData {
  components: AssemblyComponent[];
  constraints: AssemblyConstraint[];
  explodedFactor: number;
  updatedAt: number;
}

export interface AssemblySolveResult {
  components: AssemblyComponent[];
  constraints: AssemblyConstraint[];
  solvedCount: number;
  failedCount: number;
}
