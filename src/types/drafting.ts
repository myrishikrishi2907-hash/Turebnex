export type SheetSizeId = 'A0' | 'A1' | 'A2' | 'A3' | 'A4' | 'custom';

export const SHEET_SIZES_MM: Record<Exclude<SheetSizeId, 'custom'>, { width: number; height: number; label: string }> = {
  A0: { width: 1189, height: 841, label: 'A0 (1189×841)' },
  A1: { width: 841, height: 594, label: 'A1 (841×594)' },
  A2: { width: 594, height: 420, label: 'A2 (594×420)' },
  A3: { width: 420, height: 297, label: 'A3 (420×297)' },
  A4: { width: 297, height: 210, label: 'A4 (297×210)' },
};

export type DraftingViewKind =
  | 'front'
  | 'back'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'isometric'
  | 'section'
  | 'detail'
  | 'auxiliary';

export interface DraftingViewInstance {
  id: string;
  kind: DraftingViewKind;
  label: string;
  /** Center X, Y on sheet in mm */
  xMm: number;
  yMm: number;
  /** Model-to-paper scale (e.g. 0.5 means 1:2, 1 means 1:1) */
  scale: number;
  showHiddenLines: boolean;
  showCenterlines: boolean;
  showCenterMarks: boolean;
  /** For section views: plane normal axis and offset in model CAD mm */
  sectionAxis?: 'X' | 'Y' | 'Z';
  sectionOffsetMm?: number;
  /** For detail views: center relative to model origin (projected mm) and radius */
  detailCenterMm?: [number, number];
  detailRadiusMm?: number;
  detailZoom?: number;
  /** For auxiliary views: elevation tilt angle in degrees */
  auxAngleDeg?: number;
}

export type DrawingAnnotationKind =
  | 'linear'
  | 'angular'
  | 'radius'
  | 'diameter'
  | 'baseline'
  | 'ordinate'
  | 'gdt'
  | 'surface-finish'
  | 'weld'
  | 'text'
  | 'note'
  | 'leader'
  | 'balloon';

export type GdtSymbol = '⌖' | '∥' | '⊥' | '○' | '⏥' | '⌒' | '∠' | '◎';
export type WeldType = 'fillet' | 'square' | 'v-groove' | 'bevel';

export interface DrawingAnnotation {
  id: string;
  kind: DrawingAnnotationKind;
  viewId?: string;
  p1: [number, number]; // sheet mm
  p2?: [number, number];
  p3?: [number, number];
  text: string;
  tolerance?: string;
  datumRef?: string;
  gdtSymbol?: GdtSymbol;
  roughnessRa?: string;
  weldType?: WeldType;
  weldSizeMm?: number;
  balloonNumber?: string;
}

export interface RevisionRow {
  id: string;
  rev: string;
  date: string;
  description: string;
  author: string;
}

export type SheetTemplateId = 'iso' | 'ansi' | 'minimal';

export interface DrawingSheetData {
  id: string;
  sheetSize: SheetSizeId;
  customWidthMm: number;
  customHeightMm: number;
  template: SheetTemplateId;
  drawingNumber: string;
  title: string;
  revision: string;
  scaleLabel: string;
  author: string;
  material: string;
  projection: 'third-angle' | 'first-angle';
  generalTolerance: string;
  revisions: RevisionRow[];
  views: DraftingViewInstance[];
  annotations: DrawingAnnotation[];
  /** Hash of linked 3D model geometry when views were last generated */
  linkedModelHash: string;
  updatedAt: number;
}

export interface ProjectedLine2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layer: 'visible' | 'hidden' | 'section' | 'hatch' | 'center';
}

export interface ProjectedCircleMark2D {
  cx: number;
  cy: number;
  r: number;
}

export interface ProjectedViewResult {
  viewId: string;
  kind: DraftingViewKind;
  label: string;
  lines: ProjectedLine2D[];
  centerMarks: ProjectedCircleMark2D[];
  boundsMm: { minX: number; minY: number; maxX: number; maxY: number };
  triangleCount: number;
}
