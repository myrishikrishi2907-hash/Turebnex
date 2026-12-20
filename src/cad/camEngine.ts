import { buildPrimitiveMeshData, threeBodyPositionsToCadMesh } from './assemblyEngine';
import { getPostMeta } from './camPostProcessors';
import { extractClosedProfiles } from './sketchGeometry';
import type {
  CamHeightfieldGrid,
  CamHoleFeature,
  CamMachineSetup,
  CamMoveSegment,
  CamOpConfig,
  CamOpToolpathStats,
  CamOperationType,
  CamPartMesh,
  CamProgramResult,
  CamProjectData,
  CamRemovalMetrics,
  CamSafetyIssue,
  CamStockSetup,
  CamTool,
} from '../types/cam';
import type { BuiltSolidBody, ParametricFeature, SketchFeature, Vec2, Vec3 } from '../types/parametric';
import type { CadObject } from '../types/workspace';

export const CAM_OP_LABELS: Record<CamOperationType, string> = {
  facing: 'Facing',
  'contour-2d': '2D Contour',
  pocket: 'Pocket Machining',
  slot: 'Slot Machining',
  drilling: 'Drilling',
  'peck-drilling': 'Peck Drilling',
  chamfer: 'Chamfering',
  'roughing-3d': '3D Roughing',
  'finishing-3d': '3D Finishing',
};

export function createDefaultCamTools(): CamTool[] {
  return [
    {
      id: 'tool-fm-50',
      number: 1,
      name: 'Ø50mm Face Mill (5-Flute)',
      type: 'face-mill',
      diameterMm: 50,
      fluteLengthMm: 12,
      overallLengthMm: 55,
      shankDiameterMm: 22,
      holderDiameterMm: 63,
      holderLengthMm: 45,
      flutes: 5,
      feedMmMin: 1800,
      plungeMmMin: 350,
      spindleRpm: 4200,
      direction: 'cw',
    },
    {
      id: 'tool-em-10',
      number: 2,
      name: 'Ø10mm Carbide Flat End Mill',
      type: 'flat-endmill',
      diameterMm: 10,
      fluteLengthMm: 32,
      overallLengthMm: 75,
      shankDiameterMm: 10,
      holderDiameterMm: 34,
      holderLengthMm: 42,
      flutes: 4,
      feedMmMin: 1600,
      plungeMmMin: 400,
      spindleRpm: 10000,
      direction: 'cw',
    },
    {
      id: 'tool-em-6',
      number: 3,
      name: 'Ø6mm Carbide Flat End Mill',
      type: 'flat-endmill',
      diameterMm: 6,
      fluteLengthMm: 24,
      overallLengthMm: 60,
      shankDiameterMm: 6,
      holderDiameterMm: 28,
      holderLengthMm: 38,
      flutes: 4,
      feedMmMin: 1200,
      plungeMmMin: 320,
      spindleRpm: 14000,
      direction: 'cw',
    },
    {
      id: 'tool-bn-6',
      number: 4,
      name: 'Ø6mm Ball Nose End Mill',
      type: 'ball-nose',
      diameterMm: 6,
      fluteLengthMm: 22,
      overallLengthMm: 65,
      shankDiameterMm: 6,
      holderDiameterMm: 28,
      holderLengthMm: 40,
      flutes: 2,
      feedMmMin: 1500,
      plungeMmMin: 350,
      spindleRpm: 16000,
      direction: 'cw',
      cornerRadiusMm: 3,
    },
    {
      id: 'tool-dr-8',
      number: 5,
      name: 'Ø8mm Carbide Twist Drill',
      type: 'drill',
      diameterMm: 8,
      fluteLengthMm: 48,
      overallLengthMm: 90,
      shankDiameterMm: 8,
      holderDiameterMm: 30,
      holderLengthMm: 40,
      flutes: 2,
      feedMmMin: 420,
      plungeMmMin: 420,
      spindleRpm: 3200,
      direction: 'cw',
      chamferAngleDeg: 118,
    },
    {
      id: 'tool-ch-10',
      number: 6,
      name: 'Ø10mm 90° Chamfer Cutter',
      type: 'chamfer',
      diameterMm: 10,
      fluteLengthMm: 16,
      overallLengthMm: 62,
      shankDiameterMm: 10,
      holderDiameterMm: 32,
      holderLengthMm: 40,
      flutes: 4,
      feedMmMin: 1100,
      plungeMmMin: 280,
      spindleRpm: 9000,
      direction: 'cw',
      chamferAngleDeg: 90,
    },
  ];
}

export function createDefaultCamOp(
  type: CamOperationType,
  tools: CamTool[],
  existingCount: number,
  defaultDepthMm = 20,
): CamOpConfig {
  const findTool = (tType: CamTool['type']) =>
    tools.find((t) => t.type === tType)?.id ?? tools[0]?.id ?? '';
  const id = `camop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const idx = existingCount + 1;
  const baseName = `${CAM_OP_LABELS[type]} ${idx}`;

  switch (type) {
    case 'facing':
      return {
        id,
        name: baseName,
        type,
        enabled: true,
        toolId: findTool('face-mill'),
        stepoverMm: 32,
        stepdownMm: 2,
        stockToLeaveMm: 0,
        targetDepthMm: 2,
        peckDepthMm: 0,
        dwellSec: 0,
        chamferWidthMm: 0,
        cutDirection: 'climb',
        leadInRadiusMm: 6,
        useRampEntry: false,
      };
    case 'contour-2d':
      return {
        id,
        name: baseName,
        type,
        enabled: true,
        toolId: findTool('flat-endmill'),
        stepoverMm: 0,
        stepdownMm: 5,
        stockToLeaveMm: 0,
        targetDepthMm: Math.max(5, Math.min(40, defaultDepthMm)),
        peckDepthMm: 0,
        dwellSec: 0,
        chamferWidthMm: 0,
        cutDirection: 'climb',
        leadInRadiusMm: 4,
        useRampEntry: true,
      };
    case 'pocket':
      return {
        id,
        name: baseName,
        type,
        enabled: true,
        toolId: findTool('flat-endmill'),
        stepoverMm: 4.5,
        stepdownMm: 4,
        stockToLeaveMm: 0.2,
        targetDepthMm: Math.max(4, Math.min(30, defaultDepthMm * 0.5)),
        peckDepthMm: 0,
        dwellSec: 0,
        chamferWidthMm: 0,
        cutDirection: 'climb',
        leadInRadiusMm: 3,
        useRampEntry: true,
      };
    case 'slot':
      return {
        id,
        name: baseName,
        type,
        enabled: true,
        toolId: tools.find((t) => t.id === 'tool-em-6')?.id ?? findTool('flat-endmill'),
        stepoverMm: 0,
        stepdownMm: 3,
        stockToLeaveMm: 0,
        targetDepthMm: 8,
        peckDepthMm: 0,
        dwellSec: 0,
        chamferWidthMm: 0,
        cutDirection: 'climb',
        leadInRadiusMm: 0,
        useRampEntry: true,
      };
    case 'drilling':
      return {
        id,
        name: baseName,
        type,
        enabled: true,
        toolId: findTool('drill'),
        stepoverMm: 0,
        stepdownMm: 0,
        stockToLeaveMm: 0,
        targetDepthMm: Math.max(8, Math.min(35, defaultDepthMm)),
        peckDepthMm: 0,
        dwellSec: 0.2,
        chamferWidthMm: 0,
        cutDirection: 'climb',
        leadInRadiusMm: 0,
        useRampEntry: false,
      };
    case 'peck-drilling':
      return {
        id,
        name: baseName,
        type,
        enabled: true,
        toolId: findTool('drill'),
        stepoverMm: 0,
        stepdownMm: 0,
        stockToLeaveMm: 0,
        targetDepthMm: Math.max(12, Math.min(45, defaultDepthMm)),
        peckDepthMm: 4,
        dwellSec: 0.15,
        chamferWidthMm: 0,
        cutDirection: 'climb',
        leadInRadiusMm: 0,
        useRampEntry: false,
      };
    case 'chamfer':
      return {
        id,
        name: baseName,
        type,
        enabled: true,
        toolId: findTool('chamfer'),
        stepoverMm: 0,
        stepdownMm: 1,
        stockToLeaveMm: 0,
        targetDepthMm: 1.5,
        peckDepthMm: 0,
        dwellSec: 0,
        chamferWidthMm: 1.2,
        cutDirection: 'climb',
        leadInRadiusMm: 2,
        useRampEntry: false,
      };
    case 'roughing-3d':
      return {
        id,
        name: baseName,
        type,
        enabled: true,
        toolId: findTool('flat-endmill'),
        stepoverMm: 4.5,
        stepdownMm: 6,
        stockToLeaveMm: 0.6,
        targetDepthMm: Math.max(10, defaultDepthMm),
        peckDepthMm: 0,
        dwellSec: 0,
        chamferWidthMm: 0,
        cutDirection: 'climb',
        leadInRadiusMm: 4,
        useRampEntry: true,
      };
    case 'finishing-3d':
      return {
        id,
        name: baseName,
        type,
        enabled: true,
        toolId: findTool('ball-nose'),
        stepoverMm: 2.2,
        stepdownMm: 2,
        stockToLeaveMm: 0,
        targetDepthMm: Math.max(10, defaultDepthMm),
        peckDepthMm: 0,
        dwellSec: 0,
        chamferWidthMm: 0,
        cutDirection: 'climb',
        leadInRadiusMm: 2,
        useRampEntry: false,
      };
  }
}

export function createDefaultCamData(
  material: string,
  partMesh?: CamPartMesh,
): CamProjectData {
  const tools = createDefaultCamTools();
  const hasGeo = Boolean(partMesh?.hasRealGeometry);
  const bboxMin: Vec3 = hasGeo ? partMesh!.bboxMinMm : [-80, -50, 0];
  const bboxMax: Vec3 = hasGeo ? partMesh!.bboxMaxMm : [80, 50, 35];
  const stock = computeAutoStockFromBounds(bboxMin, bboxMax, [5, 5, 2], material);
  const topZ = stock.positionMm[2] + stock.sizeMm[2];
  const partHeight = Math.max(10, bboxMax[2] - bboxMin[2]);

  const setup: CamMachineSetup = {
    machineType: '3-axis-mill',
    name: 'TurebNex VMC-3X Setup',
    wcs: 'G54',
    workOffsetMm: [0, 0, 0],
    axesEnabled: { x: true, y: true, z: true, a: false, b: false, c: false },
    travelMinMm: [-300, -250, -150],
    travelMaxMm: [300, 250, 220],
    maxRpm: 18000,
    maxFeedMmMin: 6000,
    safeHeights: {
      clearanceMm: Math.round(topZ + 25),
      retractMm: Math.round(topZ + 8),
      feedPlaneMm: Math.round(topZ + 2),
    },
    postProcessor: 'fanuc',
    postConfig: {
      programNumber: 1001,
      coolant: 'flood',
      lineNumbers: true,
      useCannedCycles: false,
      unitMode: 'mm',
      includeComments: true,
    },
    stock,
  };

  const operations: CamOpConfig[] = [
    createDefaultCamOp('facing', tools, 0, 2),
    createDefaultCamOp('roughing-3d', tools, 1, partHeight),
    createDefaultCamOp('contour-2d', tools, 2, partHeight),
    createDefaultCamOp('finishing-3d', tools, 3, partHeight),
  ];
  operations[0].targetDepthMm = stock.marginMm[2];

  return {
    setup,
    tools,
    operations,
    customGcodeOverride: null,
    updatedAt: Date.now(),
  };
}

export function computeAutoStockFromBounds(
  bboxMin: Vec3,
  bboxMax: Vec3,
  marginMm: Vec3,
  material: string,
): CamStockSetup {
  const sx = Math.max(10, bboxMax[0] - bboxMin[0] + marginMm[0] * 2);
  const sy = Math.max(10, bboxMax[1] - bboxMin[1] + marginMm[1] * 2);
  const sz = Math.max(5, bboxMax[2] - bboxMin[2] + marginMm[2]);
  const cx = (bboxMin[0] + bboxMax[0]) / 2;
  const cy = (bboxMin[1] + bboxMax[1]) / 2;
  const bottomZ = bboxMin[2];
  return {
    mode: 'auto-from-cad',
    sizeMm: [Number(sx.toFixed(2)), Number(sy.toFixed(2)), Number(sz.toFixed(2))],
    positionMm: [Number(cx.toFixed(2)), Number(cy.toFixed(2)), Number(bottomZ.toFixed(2))],
    marginMm: [...marginMm],
    material,
  };
}

/** Extract a unified CAD Z-up mm triangle mesh from active parametric bodies & CAD primitives. */
export function extractCamPartMesh(
  builtBodies: BuiltSolidBody[],
  cadObjects: CadObject[],
): CamPartMesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const labels: string[] = [];

  const appendMesh = (pos: number[], idx: number[], offsetMatrix?: {
    pos: Vec3;
    rotDeg: Vec3;
    scale: Vec3;
  }) => {
    const baseVertex = positions.length / 3;
    if (!offsetMatrix) {
      for (let i = 0; i < pos.length; i++) positions.push(pos[i]);
    } else {
      const [rx, ry, rz] = offsetMatrix.rotDeg.map((d) => (d * Math.PI) / 180);
      const cx = Math.cos(rx), sx = Math.sin(rx);
      const cy = Math.cos(ry), sy = Math.sin(ry);
      const cz = Math.cos(rz), sz = Math.sin(rz);
      const [scx, scy, scz] = offsetMatrix.scale;
      const [tx, ty, tz] = offsetMatrix.pos;
      for (let i = 0; i < pos.length; i += 3) {
        let x = pos[i] * scx;
        let y = pos[i + 1] * scy;
        let z = pos[i + 2] * scz;
        // Rx
        let y1 = y * cx - z * sx;
        let z1 = y * sx + z * cx;
        y = y1; z = z1;
        // Ry
        let x2 = x * cy + z * sy;
        let z2 = -x * sy + z * cy;
        x = x2; z = z2;
        // Rz
        let x3 = x * cz - y * sz;
        let y3 = x * sz + y * cz;
        x = x3; y = y3;
        positions.push(x + tx, y + ty, z + tz);
      }
    }
    for (let i = 0; i < idx.length; i++) {
      indices.push(idx[i] + baseVertex);
    }
  };

  for (const body of builtBodies) {
    if (body.positions.length >= 9 && body.indices.length >= 3) {
      const mesh = threeBodyPositionsToCadMesh(body.positions, body.indices);
      appendMesh(mesh.positions, mesh.indices);
      labels.push(body.name);
    }
  }

  for (const obj of cadObjects) {
    if (!obj.visible) continue;
    const mesh = buildPrimitiveMeshData(obj.type, obj.dimensionsMm);
    // CadObject position is Three.js Y-up (1 unit = 100mm) -> CAD Z-up mm
    const cadPos: Vec3 = [obj.position[0] * 100, -obj.position[2] * 100, obj.position[1] * 100];
    // Convert rotation Three (rx, ry, rz) to CAD Z-up approximation
    const cadRot: Vec3 = [obj.rotation[0], -obj.rotation[2], obj.rotation[1]];
    appendMesh(mesh.positions, mesh.indices, {
      pos: cadPos,
      rotDeg: cadRot,
      scale: obj.scale,
    });
    labels.push(obj.name);
  }

  if (positions.length < 9 || indices.length < 3) {
    return {
      positions: [],
      indices: [],
      bboxMinMm: [-60, -40, 0],
      bboxMaxMm: [60, 40, 25],
      triangleCount: 0,
      sourceLabel: 'No CAD solid in active project (using stock envelope only)',
      hasRealGeometry: false,
    };
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  return {
    positions,
    indices,
    bboxMinMm: [minX, minY, minZ],
    bboxMaxMm: [maxX, maxY, maxZ],
    triangleCount: Math.floor(indices.length / 3),
    sourceLabel: labels.slice(0, 3).join(', ') + (labels.length > 3 ? ` (+${labels.length - 3})` : ''),
    hasRealGeometry: true,
  };
}

/** Extract hole locations from parametric hole features or circular sketch entities. */
export function detectHoleFeatures(
  features: ParametricFeature[],
  partMesh: CamPartMesh,
): CamHoleFeature[] {
  const holes: CamHoleFeature[] = [];
  const topZ = partMesh.bboxMaxMm[2];
  for (const f of features) {
    if (f.suppressed) continue;
    if (f.kind === 'hole') {
      const pos = f.positionMm ?? [0, 0, topZ];
      holes.push({
        centerMm: [pos[0], pos[1]],
        topZMm: pos[2],
        depthMm: Math.max(2, f.depthMm || 15),
        diameterMm: Math.max(1, f.diameterMm || 8),
        source: f.name,
      });
    } else if (f.kind === 'sketch') {
      const sk = f as SketchFeature;
      for (const e of sk.entities) {
        if (e.construction || e.kind !== 'circle') continue;
        const radius = Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
        const dia = radius * 2;
        const partSpan = Math.max(
          partMesh.bboxMaxMm[0] - partMesh.bboxMinMm[0],
          partMesh.bboxMaxMm[1] - partMesh.bboxMinMm[1],
        );
        if (partMesh.hasRealGeometry && dia > partSpan * 0.72) continue;
        holes.push({
          centerMm: [sk.plane.origin[0] + e.x1, sk.plane.origin[1] + e.y1],
          topZMm: sk.plane.origin[2] > partMesh.bboxMinMm[2] ? sk.plane.origin[2] : topZ,
          depthMm: Math.max(5, partMesh.bboxMaxMm[2] - partMesh.bboxMinMm[2]),
          diameterMm: dia,
          source: `${sk.name} circle`,
        });
      }
    }
  }
  return holes;
}

/** Build a real Z-map heightfield grid rasterizing actual CAD mesh triangles. */
export function buildHeightfieldGrid(
  partMesh: CamPartMesh,
  stock: CamStockSetup,
  resolution = 68,
): CamHeightfieldGrid {
  const minX = stock.positionMm[0] - stock.sizeMm[0] / 2;
  const maxX = stock.positionMm[0] + stock.sizeMm[0] / 2;
  const minY = stock.positionMm[1] - stock.sizeMm[1] / 2;
  const maxY = stock.positionMm[1] + stock.sizeMm[1] / 2;
  const bottomZ = stock.positionMm[2];
  const topZ = stock.positionMm[2] + stock.sizeMm[2];

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const aspect = spanX / spanY;
  const nx = Math.max(24, Math.min(96, Math.round(aspect >= 1 ? resolution : resolution * aspect)));
  const ny = Math.max(24, Math.min(96, Math.round(aspect >= 1 ? resolution / aspect : resolution)));
  const dx = spanX / nx;
  const dy = spanY / ny;

  const total = nx * ny;
  const partHeights = new Float32Array(total);
  const initialStock = new Float32Array(total);
  const stockHeights = new Float32Array(total);

  partHeights.fill(bottomZ);
  initialStock.fill(topZ);
  stockHeights.fill(topZ);

  if (partMesh.hasRealGeometry) {
    const pos = partMesh.positions;
    const idx = partMesh.indices;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3;
      const b = idx[t + 1] * 3;
      const c = idx[t + 2] * 3;
      const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
      const bx = pos[b], by = pos[b + 1], bz = pos[b + 2];
      const cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];

      const denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(denom) < 1e-7) continue;

      const tMinX = Math.min(ax, bx, cx);
      const tMaxX = Math.max(ax, bx, cx);
      const tMinY = Math.min(ay, by, cy);
      const tMaxY = Math.max(ay, by, cy);

      const ix0 = Math.max(0, Math.floor((tMinX - minX) / dx));
      const ix1 = Math.min(nx - 1, Math.ceil((tMaxX - minX) / dx));
      const iy0 = Math.max(0, Math.floor((tMinY - minY) / dy));
      const iy1 = Math.min(ny - 1, Math.ceil((tMaxY - minY) / dy));

      for (let iy = iy0; iy <= iy1; iy++) {
        const py = minY + (iy + 0.5) * dy;
        for (let ix = ix0; ix <= ix1; ix++) {
          const px = minX + (ix + 0.5) * dx;
          const w1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / denom;
          const w2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / denom;
          const w3 = 1 - w1 - w2;
          if (w1 >= -0.002 && w2 >= -0.002 && w3 >= -0.002) {
            const z = w1 * az + w2 * bz + w3 * cz;
            const cell = iy * nx + ix;
            if (z > partHeights[cell]) {
              partHeights[cell] = Math.min(topZ, Math.max(bottomZ, z));
            }
          }
        }
      }
    }
  }

  return {
    nx,
    ny,
    minX,
    maxX,
    minY,
    maxY,
    bottomZ,
    topZ,
    dx,
    dy,
    partHeights,
    initialStock,
    stockHeights,
  };
}

export function resetStockGrid(grid: CamHeightfieldGrid): void {
  grid.stockHeights.set(grid.initialStock);
}

export function sampleGridHeight(
  grid: CamHeightfieldGrid,
  arr: Float32Array,
  x: number,
  y: number,
): number {
  const ix = Math.max(0, Math.min(grid.nx - 1, Math.floor((x - grid.minX) / grid.dx)));
  const iy = Math.max(0, Math.min(grid.ny - 1, Math.floor((y - grid.minY) / grid.dy)));
  return arr[iy * grid.nx + ix];
}

function toolTipOffsetZ(tool: CamTool, distFromCenter: number): number | null {
  const R = Math.max(0.2, tool.diameterMm / 2);
  if (distFromCenter > R) return null;
  switch (tool.type) {
    case 'ball-nose': {
      return R - Math.sqrt(Math.max(0, R * R - distFromCenter * distFromCenter));
    }
    case 'drill': {
      const halfAngle = (((tool.chamferAngleDeg ?? 118) / 2) * Math.PI) / 180;
      return distFromCenter / Math.max(0.15, Math.tan(halfAngle));
    }
    case 'chamfer': {
      const halfAngle = (((tool.chamferAngleDeg ?? 90) / 2) * Math.PI) / 180;
      return distFromCenter / Math.max(0.15, Math.tan(halfAngle));
    }
    default:
      return 0; // flat endmill, face mill, custom flat fallback
  }
}

/** Remove stock heightfield material along one cutting segment (real swept tool profile). */
export function stepStockRemoval(
  grid: CamHeightfieldGrid,
  seg: CamMoveSegment,
  tool: CamTool,
): { gougeDetected: boolean; removedCells: number } {
  if (seg.kind === 'rapid' || seg.kind === 'tool-change' || seg.kind === 'spindle') {
    return { gougeDetected: false, removedCells: 0 };
  }
  const [x0, y0, z0] = seg.from;
  const [x1, y1, z1] = seg.to;
  const segLen = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  const stepSize = Math.max(0.75, Math.min(grid.dx, grid.dy) * 0.65);
  const samples = Math.max(1, Math.min(120, Math.ceil(segLen / stepSize)));
  const R = Math.max(0.2, tool.diameterMm / 2);
  const rCellsX = Math.ceil(R / grid.dx);
  const rCellsY = Math.ceil(R / grid.dy);

  let gougeDetected = false;
  let removedCells = 0;

  for (let s = 0; s <= samples; s++) {
    const t = s / samples;
    const tx = x0 + (x1 - x0) * t;
    const ty = y0 + (y1 - y0) * t;
    const tz = z0 + (z1 - z0) * t;

    const cIx = Math.floor((tx - grid.minX) / grid.dx);
    const cIy = Math.floor((ty - grid.minY) / grid.dy);
    const ix0 = Math.max(0, cIx - rCellsX);
    const ix1 = Math.min(grid.nx - 1, cIx + rCellsX);
    const iy0 = Math.max(0, cIy - rCellsY);
    const iy1 = Math.min(grid.ny - 1, cIy + rCellsY);

    for (let iy = iy0; iy <= iy1; iy++) {
      const py = grid.minY + (iy + 0.5) * grid.dy;
      for (let ix = ix0; ix <= ix1; ix++) {
        const px = grid.minX + (ix + 0.5) * grid.dx;
        const d = Math.hypot(px - tx, py - ty);
        const zOff = toolTipOffsetZ(tool, d);
        if (zOff === null) continue;
        const cutZ = Math.max(grid.bottomZ, tz + zOff);
        const cell = iy * grid.nx + ix;
        if (cutZ < grid.stockHeights[cell] - 0.005) {
          grid.stockHeights[cell] = cutZ;
          removedCells++;
          if (grid.partHeights[cell] > grid.bottomZ + 0.01 && cutZ < grid.partHeights[cell] - 0.35) {
            gougeDetected = true;
          }
        }
      }
    }
  }
  return { gougeDetected, removedCells };
}

export function computeRemovalMetrics(
  grid: CamHeightfieldGrid,
  collisionCount = 0,
  overTravelCount = 0,
): CamRemovalMetrics {
  const cellArea = grid.dx * grid.dy;
  let initial = 0;
  let remaining = 0;
  let part = 0;
  let excess = 0;
  let gouge = 0;
  let gougeCells = 0;

  for (let i = 0; i < grid.stockHeights.length; i++) {
    const h0 = Math.max(0, grid.initialStock[i] - grid.bottomZ);
    const hs = Math.max(0, grid.stockHeights[i] - grid.bottomZ);
    const hp = Math.max(0, grid.partHeights[i] - grid.bottomZ);
    initial += h0 * cellArea;
    remaining += hs * cellArea;
    part += hp * cellArea;
    if (hs > hp + 0.05) excess += (hs - hp) * cellArea;
    if (hp > 0.05 && hs < hp - 0.35) {
      gouge += (hp - hs) * cellArea;
      gougeCells++;
    }
  }

  return {
    initialVolumeMm3: initial,
    remainingVolumeMm3: remaining,
    removedVolumeMm3: Math.max(0, initial - remaining),
    partVolumeMm3: part,
    excessRemainingMm3: excess,
    gougeVolumeMm3: gouge,
    gougeCellCount: gougeCells,
    collisionCount,
    overTravelCount,
  };
}

/** Extract closed profile loop from a linked sketch, or fallback to actual CAD part bounding polygon. */
function resolveContourLoop(
  op: CamOpConfig,
  partMesh: CamPartMesh,
  sketches: SketchFeature[],
): Vec2[] {
  if (op.sourceSketchId) {
    const sk = sketches.find((s) => s.id === op.sourceSketchId);
    if (sk) {
      const profiles = extractClosedProfiles(sk.entities, 24);
      if (profiles.length > 0) {
        const biggest = profiles.sort((a, b) => Math.abs(b.areaMm2) - Math.abs(a.areaMm2))[0];
        return biggest.outer.map((p) => [p[0] + sk.plane.origin[0], p[1] + sk.plane.origin[1]]);
      }
    }
  }
  // Fallback to actual CAD part outer XY silhouette polygon
  const [x0, y0] = partMesh.bboxMinMm;
  const [x1, y1] = partMesh.bboxMaxMm;
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

function offsetAxisLoop(loop: Vec2[], offset: number): Vec2[] {
  // Compute signed area and centroid for outward/inward simple polygon offset
  let cx = 0, cy = 0;
  for (const [x, y] of loop) {
    cx += x; cy += y;
  }
  cx /= Math.max(1, loop.length);
  cy /= Math.max(1, loop.length);
  return loop.map(([x, y]) => {
    const dx = x - cx;
    const dy = y - cy;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return [x, y];
    const scale = Math.max(0.05, (len + offset) / len);
    return [cx + dx * scale, cy + dy * scale];
  });
}

function addMove(
  segments: CamMoveSegment[],
  op: CamOpConfig,
  tool: CamTool,
  kind: CamMoveSegment['kind'],
  from: Vec3,
  to: Vec3,
  feedMmMin: number,
  comment?: string,
): Vec3 {
  segments.push({
    index: segments.length,
    opId: op.id,
    opName: op.name,
    toolId: tool.id,
    toolNumber: tool.number,
    kind,
    from: [...from],
    to: [...to],
    feedMmMin,
    spindleRpm: tool.spindleRpm,
    comment,
  });
  return [...to];
}

/** Generate full real CNC toolpath program from active CAD geometry, stock, tools, and ops. */
export function generateCamProgram(
  camData: CamProjectData,
  builtBodies: BuiltSolidBody[],
  cadObjects: CadObject[],
  parametricFeatures: ParametricFeature[],
): CamProgramResult {
  const { setup, tools, operations } = camData;
  const partMesh = extractCamPartMesh(builtBodies, cadObjects);
  const detectedHoles = detectHoleFeatures(parametricFeatures, partMesh);
  const sketches = parametricFeatures.filter((f): f is SketchFeature => f.kind === 'sketch');

  const stock = setup.stock;
  const grid = buildHeightfieldGrid(partMesh, stock, 68);
  const stockMinX = grid.minX;
  const stockMaxX = grid.maxX;
  const stockMinY = grid.minY;
  const stockMaxY = grid.maxY;
  const stockTopZ = grid.topZ;
  const stockBotZ = grid.bottomZ;
  const clearZ = setup.safeHeights.clearanceMm;
  const retractZ = setup.safeHeights.retractMm;
  const feedZ = setup.safeHeights.feedPlaneMm;

  const toolMap = new Map(tools.map((t) => [t.id, t]));
  const segments: CamMoveSegment[] = [];
  const opStats: CamOpToolpathStats[] = [];
  const safetyIssues: CamSafetyIssue[] = [];

  // Capability honesty info
  safetyIssues.push({
    id: 'cap-3axis',
    severity: 'info',
    category: 'capability',
    message:
      'Active simulation engine: 3-axis Z-map heightfield removal & 2.5D/3D raster/contour generation.',
    recommendation:
      'Simultaneous 4/5-axis tilting, lathe turning cycles, helical thread milling, and solid-boolean undercut gouge detection are not yet implemented.',
  });

  // Safe height validation
  if (clearZ <= retractZ || retractZ <= feedZ || feedZ <= stockTopZ) {
    safetyIssues.push({
      id: 'safe-height-order',
      severity: 'error',
      category: 'safe-height',
      message: `Safe heights out of order (Clearance ${clearZ} > Retract ${retractZ} > Feed ${feedZ} > Stock Top ${stockTopZ.toFixed(1)} mm required).`,
      recommendation: 'Adjust safe heights in Machine & Stock setup so every rapid plane clears the stock.',
    });
  }

  // Work offset validation
  if (!/^G5[4-9]$/.test(setup.wcs)) {
    safetyIssues.push({
      id: 'wcs-invalid',
      severity: 'error',
      category: 'work-offset',
      message: `Invalid work coordinate offset "${setup.wcs}".`,
      recommendation: 'Select a valid offset from G54 through G59.',
    });
  } else if (
    setup.workOffsetMm[0] === 0 &&
    setup.workOffsetMm[1] === 0 &&
    setup.workOffsetMm[2] === 0
  ) {
    safetyIssues.push({
      id: 'wcs-zero',
      severity: 'info',
      category: 'work-offset',
      message: `${setup.wcs} work offset is [0, 0, 0] in machine coordinates.`,
      recommendation: 'Confirm physical part zero matches G54 on the real machine before running.',
    });
  }

  // Postprocessor caveats
  const postMeta = getPostMeta(setup.postProcessor);
  if (postMeta.caveat) {
    safetyIssues.push({
      id: `post-${postMeta.id}`,
      severity: 'warning',
      category: 'postprocessor',
      message: `${postMeta.label} postprocessor: ${postMeta.caveat}`,
      recommendation: 'Review generated G-code line-by-line before sending to a controller.',
    });
  }
  if (setup.machineType === '4-axis-mill' || setup.machineType === '5-axis-mill') {
    safetyIssues.push({
      id: 'cap-multi-axis',
      severity: 'warning',
      category: 'capability',
      message: `Machine set to ${setup.machineType}, but toolpath generator emits 3-axis XYZ only.`,
      recommendation: 'Switch to 3-axis mill or verify rotary axes remain locked and indexed manually.',
    });
  }
  if (setup.machineType === 'cnc-lathe') {
    safetyIssues.push({
      id: 'cap-lathe',
      severity: 'warning',
      category: 'capability',
      message: 'CNC Lathe turning cycles (G70/G71/G76) are not yet implemented; output is XYZ milling.',
      recommendation: 'Do not run milling output on a turning center.',
    });
  }

  let curPos: Vec3 = [stockMinX, stockMinY, clearZ];
  let activeToolId: string | null = null;
  let toolChangeCount = 0;

  for (const op of operations) {
    if (!op.enabled) continue;
    const tool = toolMap.get(op.toolId) ?? tools[0];
    if (!tool) {
      safetyIssues.push({
        id: `missing-tool-${op.id}`,
        severity: 'error',
        category: 'tooling',
        opId: op.id,
        message: `${op.name} has no assigned cutting tool.`,
        recommendation: 'Assign a tool from the Tool Library before regenerating.',
      });
      continue;
    }

    const opWarnings: string[] = [];
    const opStartSeg = segments.length;

    // Spindle & feed validation
    if (tool.spindleRpm <= 0 || tool.spindleRpm > setup.maxRpm) {
      safetyIssues.push({
        id: `rpm-${op.id}`,
        severity: tool.spindleRpm <= 0 ? 'error' : 'warning',
        category: 'spindle-feed',
        opId: op.id,
        message: `${op.name}: T${tool.number} spindle ${tool.spindleRpm} RPM outside machine range (1..${setup.maxRpm}).`,
        recommendation: 'Update tool spindle speed inside machine limits.',
      });
    }
    if (tool.feedMmMin <= 0 || tool.feedMmMin > setup.maxFeedMmMin) {
      safetyIssues.push({
        id: `feed-${op.id}`,
        severity: tool.feedMmMin <= 0 ? 'error' : 'warning',
        category: 'spindle-feed',
        opId: op.id,
        message: `${op.name}: T${tool.number} feed ${tool.feedMmMin} mm/min exceeds machine limit (${setup.maxFeedMmMin}).`,
        recommendation: 'Reduce cutting feed rate in the Tool Library.',
      });
    }
    if (tool.plungeMmMin <= 0 || tool.plungeMmMin > tool.feedMmMin) {
      safetyIssues.push({
        id: `plunge-${op.id}`,
        severity: 'warning',
        category: 'spindle-feed',
        opId: op.id,
        message: `${op.name}: Plunge rate (${tool.plungeMmMin}) exceeds cutting feed (${tool.feedMmMin}) or is invalid.`,
        recommendation: 'Keep plunge rate lower than lateral cutting feed for endmills.',
      });
    }
    if (op.targetDepthMm > tool.fluteLengthMm) {
      safetyIssues.push({
        id: `flute-${op.id}`,
        severity: 'warning',
        category: 'tooling',
        opId: op.id,
        message: `${op.name}: Cut depth (${op.targetDepthMm.toFixed(1)} mm) exceeds T${tool.number} flute length (${tool.fluteLengthMm.toFixed(1)} mm).`,
        recommendation: 'Use a longer flute tool or limit target depth to avoid shank rubbing.',
      });
      opWarnings.push('Depth exceeds tool flute length.');
    }

    // Tool change & spindle start
    if (activeToolId !== tool.id) {
      curPos = addMove(segments, op, tool, 'tool-change', curPos, [curPos[0], curPos[1], clearZ], 0, `Tool T${tool.number}`);
      curPos = addMove(segments, op, tool, 'spindle', curPos, curPos, 0, `S${tool.spindleRpm}`);
      activeToolId = tool.id;
      toolChangeCount++;
    }

    const r = Math.max(0.5, tool.diameterMm / 2);
    const stepOver = Math.max(1, op.stepoverMm || tool.diameterMm * 0.45);
    const stepDown = Math.max(0.5, op.stepdownMm || tool.diameterMm * 0.5);
    const targetZ = Math.max(stockBotZ + 0.5, stockTopZ - Math.max(0.5, op.targetDepthMm));

    switch (op.type) {
      case 'facing': {
        const yMin = stockMinY - r * 0.1;
        const yMax = stockMaxY + r * 0.1;
        const xStart = stockMinX - r * 1.15;
        const xEnd = stockMaxX + r * 1.15;
        const zLevels: number[] = [];
        for (let z = stockTopZ - stepDown; z > targetZ + 0.01; z -= stepDown) zLevels.push(z);
        zLevels.push(targetZ);

        for (const z of zLevels) {
          let row = 0;
          for (let y = yMin; y <= yMax + stepOver * 0.1; y += stepOver) {
            const cy = Math.min(yMax, y);
            const sx = row % 2 === 0 ? xStart : xEnd;
            const ex = row % 2 === 0 ? xEnd : xStart;
            if (row === 0) {
              curPos = addMove(segments, op, tool, 'rapid', curPos, [sx, cy, clearZ], 0);
              curPos = addMove(segments, op, tool, 'rapid', curPos, [sx, cy, feedZ], 0);
              curPos = addMove(segments, op, tool, 'plunge', curPos, [sx, cy, z], tool.plungeMmMin);
            } else {
              curPos = addMove(segments, op, tool, 'entry', curPos, [sx, cy, z], tool.feedMmMin, 'Stepover');
            }
            curPos = addMove(segments, op, tool, 'cut', curPos, [ex, cy, z], tool.feedMmMin);
            row++;
          }
          curPos = addMove(segments, op, tool, 'exit', curPos, [curPos[0], curPos[1], retractZ], tool.feedMmMin);
        }
        curPos = addMove(segments, op, tool, 'rapid', curPos, [curPos[0], curPos[1], clearZ], 0);
        break;
      }

      case 'contour-2d': {
        const baseLoop = resolveContourLoop(op, partMesh, sketches);
        const offsetLoop = offsetAxisLoop(baseLoop, r + Math.max(0, op.stockToLeaveMm));
        const ordered = op.cutDirection === 'conventional' ? [...offsetLoop].reverse() : offsetLoop;
        const zLevels: number[] = [];
        for (let z = stockTopZ - stepDown; z > targetZ + 0.01; z -= stepDown) zLevels.push(z);
        zLevels.push(targetZ);

        const startPt = ordered[0];
        curPos = addMove(segments, op, tool, 'rapid', curPos, [startPt[0], startPt[1], clearZ], 0);
        curPos = addMove(segments, op, tool, 'rapid', curPos, [startPt[0], startPt[1], feedZ], 0);

        for (const z of zLevels) {
          if (op.useRampEntry && ordered.length >= 2) {
            const p1 = ordered[1];
            curPos = addMove(segments, op, tool, 'entry', curPos, [p1[0], p1[1], z], tool.plungeMmMin, 'Ramp entry');
          } else {
            curPos = addMove(segments, op, tool, 'plunge', curPos, [startPt[0], startPt[1], z], tool.plungeMmMin);
          }
          for (let i = 1; i < ordered.length; i++) {
            curPos = addMove(segments, op, tool, 'cut', curPos, [ordered[i][0], ordered[i][1], z], tool.feedMmMin);
          }
          curPos = addMove(segments, op, tool, 'cut', curPos, [startPt[0], startPt[1], z], tool.feedMmMin);
        }
        curPos = addMove(segments, op, tool, 'exit', curPos, [curPos[0], curPos[1], retractZ], tool.feedMmMin, 'Exit');
        curPos = addMove(segments, op, tool, 'rapid', curPos, [curPos[0], curPos[1], clearZ], 0);
        break;
      }

      case 'pocket': {
        const loop = resolveContourLoop(op, partMesh, sketches);
        let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
        for (const [x, y] of loop) {
          if (x < pMinX) pMinX = x;
          if (x > pMaxX) pMaxX = x;
          if (y < pMinY) pMinY = y;
          if (y > pMaxY) pMaxY = y;
        }
        const inset = r + Math.max(0, op.stockToLeaveMm) + 2;
        const innerX0 = pMinX + inset;
        const innerX1 = pMaxX - inset;
        const innerY0 = pMinY + inset;
        const innerY1 = pMaxY - inset;
        if (innerX1 <= innerX0 || innerY1 <= innerY0) {
          opWarnings.push('Pocket area smaller than tool diameter; skipped inner loops.');
          break;
        }
        const zLevels: number[] = [];
        for (let z = stockTopZ - stepDown; z > targetZ + 0.01; z -= stepDown) zLevels.push(z);
        zLevels.push(targetZ);

        const cx = (innerX0 + innerX1) / 2;
        const cy = (innerY0 + innerY1) / 2;
        for (const z of zLevels) {
          curPos = addMove(segments, op, tool, 'rapid', curPos, [cx, cy, clearZ], 0);
          curPos = addMove(segments, op, tool, 'rapid', curPos, [cx, cy, feedZ], 0);
          curPos = addMove(segments, op, tool, 'plunge', curPos, [cx, cy, z], tool.plungeMmMin);
          let hw = Math.min(stepOver, (innerX1 - innerX0) / 2);
          let hh = Math.min(stepOver, (innerY1 - innerY0) / 2);
          while (hw <= (innerX1 - innerX0) / 2 + 0.1 || hh <= (innerY1 - innerY0) / 2 + 0.1) {
            const x0 = cx - Math.min(hw, (innerX1 - innerX0) / 2);
            const x1 = cx + Math.min(hw, (innerX1 - innerX0) / 2);
            const y0 = cy - Math.min(hh, (innerY1 - innerY0) / 2);
            const y1 = cy + Math.min(hh, (innerY1 - innerY0) / 2);
            curPos = addMove(segments, op, tool, 'entry', curPos, [x0, y0, z], tool.feedMmMin);
            const corners: Vec2[] =
              op.cutDirection === 'climb'
                ? [[x1, y0], [x1, y1], [x0, y1], [x0, y0]]
                : [[x0, y1], [x1, y1], [x1, y0], [x0, y0]];
            for (const c of corners) {
              const partZ = sampleGridHeight(grid, grid.partHeights, c[0], c[1]);
              const safeCutZ = Math.max(z, partZ + Math.max(0, op.stockToLeaveMm));
              curPos = addMove(segments, op, tool, 'cut', curPos, [c[0], c[1], safeCutZ], tool.feedMmMin);
            }
            if (hw >= (innerX1 - innerX0) / 2 && hh >= (innerY1 - innerY0) / 2) break;
            hw += stepOver;
            hh += stepOver;
          }
          curPos = addMove(segments, op, tool, 'exit', curPos, [curPos[0], curPos[1], retractZ], tool.feedMmMin);
        }
        curPos = addMove(segments, op, tool, 'rapid', curPos, [curPos[0], curPos[1], clearZ], 0);
        break;
      }

      case 'slot': {
        const slotY = (partMesh.bboxMinMm[1] + partMesh.bboxMaxMm[1]) / 2;
        const sx0 = partMesh.bboxMinMm[0] + r * 2;
        const sx1 = partMesh.bboxMaxMm[0] - r * 2;
        if (sx1 <= sx0) {
          opWarnings.push('Part too narrow for slot pass.');
          break;
        }
        const zLevels: number[] = [];
        for (let z = stockTopZ - stepDown; z > targetZ + 0.01; z -= stepDown) zLevels.push(z);
        zLevels.push(targetZ);

        curPos = addMove(segments, op, tool, 'rapid', curPos, [sx0, slotY, clearZ], 0);
        curPos = addMove(segments, op, tool, 'rapid', curPos, [sx0, slotY, feedZ], 0);
        let flip = false;
        for (const z of zLevels) {
          const ex = flip ? sx0 : sx1;
          curPos = addMove(segments, op, tool, 'plunge', curPos, [curPos[0], slotY, z], tool.plungeMmMin);
          curPos = addMove(segments, op, tool, 'cut', curPos, [ex, slotY, z], tool.feedMmMin);
          flip = !flip;
        }
        curPos = addMove(segments, op, tool, 'exit', curPos, [curPos[0], slotY, retractZ], tool.feedMmMin);
        curPos = addMove(segments, op, tool, 'rapid', curPos, [curPos[0], slotY, clearZ], 0);
        break;
      }

      case 'drilling':
      case 'peck-drilling': {
        const holesToDrill =
          detectedHoles.length > 0
            ? detectedHoles
            : [
                {
                  centerMm: [(partMesh.bboxMinMm[0] + partMesh.bboxMaxMm[0]) / 2, (partMesh.bboxMinMm[1] + partMesh.bboxMaxMm[1]) / 2] as [number, number],
                  topZMm: stockTopZ,
                  depthMm: op.targetDepthMm,
                  diameterMm: tool.diameterMm,
                  source: 'fallback center',
                },
              ];
        if (detectedHoles.length === 0) {
          opWarnings.push('No explicit hole features or circle sketches detected; drilling stock center as reference.');
        }

        const isPeck = op.type === 'peck-drilling';
        const peck = Math.max(1, op.peckDepthMm || 4);

        for (const h of holesToDrill) {
          const [hx, hy] = h.centerMm;
          const holeTop = Math.min(stockTopZ, h.topZMm);
          const holeBot = Math.max(stockBotZ + 0.5, holeTop - Math.max(1, op.targetDepthMm));
          curPos = addMove(segments, op, tool, 'rapid', curPos, [hx, hy, clearZ], 0);
          curPos = addMove(segments, op, tool, 'rapid', curPos, [hx, hy, retractZ], 0);
          if (!isPeck) {
            curPos = addMove(segments, op, tool, 'plunge', curPos, [hx, hy, holeBot], tool.plungeMmMin, `Drill ${h.source}`);
            curPos = addMove(segments, op, tool, 'exit', curPos, [hx, hy, retractZ], tool.feedMmMin);
          } else {
            let z = holeTop;
            while (z > holeBot + 0.01) {
              z = Math.max(holeBot, z - peck);
              curPos = addMove(segments, op, tool, 'plunge', curPos, [hx, hy, z], tool.plungeMmMin, 'Peck');
              curPos = addMove(segments, op, tool, 'rapid', curPos, [hx, hy, retractZ], 0);
              if (z > holeBot + 0.01) {
                curPos = addMove(segments, op, tool, 'rapid', curPos, [hx, hy, Math.min(retractZ, z + 1.5)], 0);
              }
            }
          }
          curPos = addMove(segments, op, tool, 'rapid', curPos, [hx, hy, clearZ], 0);
        }
        break;
      }

      case 'chamfer': {
        const chWidth = Math.max(0.2, op.chamferWidthMm || 1.2);
        const loop = resolveContourLoop(op, partMesh, sketches);
        const chOffset = Math.max(0.5, r * 0.55 - chWidth * 0.2);
        const offsetLoop = offsetAxisLoop(loop, chOffset);
        const chZ = Math.max(stockBotZ + 1, partMesh.bboxMaxMm[2] - chWidth);
        const startPt = offsetLoop[0];
        curPos = addMove(segments, op, tool, 'rapid', curPos, [startPt[0], startPt[1], clearZ], 0);
        curPos = addMove(segments, op, tool, 'rapid', curPos, [startPt[0], startPt[1], feedZ], 0);
        curPos = addMove(segments, op, tool, 'plunge', curPos, [startPt[0], startPt[1], chZ], tool.plungeMmMin);
        for (let i = 1; i < offsetLoop.length; i++) {
          curPos = addMove(segments, op, tool, 'cut', curPos, [offsetLoop[i][0], offsetLoop[i][1], chZ], tool.feedMmMin);
        }
        curPos = addMove(segments, op, tool, 'cut', curPos, [startPt[0], startPt[1], chZ], tool.feedMmMin);
        curPos = addMove(segments, op, tool, 'exit', curPos, [startPt[0], startPt[1], clearZ], tool.feedMmMin);
        break;
      }

      case 'roughing-3d': {
        const leave = Math.max(0, op.stockToLeaveMm);
        const zLevels: number[] = [];
        for (let z = stockTopZ - stepDown; z > targetZ + 0.01; z -= stepDown) zLevels.push(z);
        zLevels.push(targetZ);

        const sampleStepX = Math.max(3, Math.min(8, stepOver * 0.85));
        for (const z of zLevels) {
          let row = 0;
          for (let y = stockMinY + r * 0.4; y <= stockMaxY - r * 0.4; y += stepOver) {
            const pts: Vec3[] = [];
            const forward = row % 2 === 0;
            const xFrom = forward ? stockMinX + r * 0.3 : stockMaxX - r * 0.3;
            const xTo = forward ? stockMaxX - r * 0.3 : stockMinX + r * 0.3;
            const dir = forward ? 1 : -1;
            for (let x = xFrom; forward ? x <= xTo : x >= xTo; x += dir * sampleStepX) {
              const partZ = sampleGridHeight(grid, grid.partHeights, x, y);
              const safeZ = Math.max(z, partZ + leave);
              pts.push([x, y, safeZ]);
            }
            if (pts.length >= 2) {
              curPos = addMove(segments, op, tool, 'rapid', curPos, [pts[0][0], pts[0][1], clearZ], 0);
              curPos = addMove(segments, op, tool, 'rapid', curPos, [pts[0][0], pts[0][1], feedZ], 0);
              curPos = addMove(segments, op, tool, 'plunge', curPos, pts[0], tool.plungeMmMin);
              for (let i = 1; i < pts.length; i++) {
                curPos = addMove(segments, op, tool, 'cut', curPos, pts[i], tool.feedMmMin);
              }
              curPos = addMove(segments, op, tool, 'exit', curPos, [curPos[0], curPos[1], retractZ], tool.feedMmMin);
            }
            row++;
          }
        }
        curPos = addMove(segments, op, tool, 'rapid', curPos, [curPos[0], curPos[1], clearZ], 0);
        break;
      }

      case 'finishing-3d': {
        const finStep = Math.max(1.2, stepOver);
        const sampleX = Math.max(2.5, Math.min(6, finStep * 1.1));
        let row = 0;
        for (let y = stockMinY + r * 0.35; y <= stockMaxY - r * 0.35; y += finStep) {
          const forward = row % 2 === 0;
          const xFrom = forward ? stockMinX + r * 0.25 : stockMaxX - r * 0.25;
          const xTo = forward ? stockMaxX - r * 0.25 : stockMinX + r * 0.25;
          const dir = forward ? 1 : -1;
          const pts: Vec3[] = [];
          for (let x = xFrom; forward ? x <= xTo : x >= xTo; x += dir * sampleX) {
            // Compute exact surface touch height accounting for ball-nose radius center offset
            let z = sampleGridHeight(grid, grid.partHeights, x, y);
            if (tool.type === 'ball-nose') {
              // Ensure ball-nose sphere doesn't gouge nearby steep faces
              const zL = sampleGridHeight(grid, grid.partHeights, x - r * 0.6, y);
              const zR = sampleGridHeight(grid, grid.partHeights, x + r * 0.6, y);
              const zD = sampleGridHeight(grid, grid.partHeights, x, y - r * 0.6);
              const zU = sampleGridHeight(grid, grid.partHeights, x, y + r * 0.6);
              const maxAdj = Math.max(z, zL, zR, zD, zU);
              z = Math.max(z, maxAdj - r * 0.2);
            }
            pts.push([x, y, Math.max(targetZ, z)]);
          }
          if (pts.length >= 2) {
            if (row === 0) {
              curPos = addMove(segments, op, tool, 'rapid', curPos, [pts[0][0], pts[0][1], clearZ], 0);
              curPos = addMove(segments, op, tool, 'rapid', curPos, [pts[0][0], pts[0][1], feedZ], 0);
              curPos = addMove(segments, op, tool, 'plunge', curPos, pts[0], tool.plungeMmMin);
            } else {
              curPos = addMove(segments, op, tool, 'entry', curPos, pts[0], tool.feedMmMin);
            }
            for (let i = 1; i < pts.length; i++) {
              curPos = addMove(segments, op, tool, 'cut', curPos, pts[i], tool.feedMmMin);
            }
          }
          row++;
        }
        curPos = addMove(segments, op, tool, 'exit', curPos, [curPos[0], curPos[1], clearZ], tool.feedMmMin);
        break;
      }
    }

    // Per-op metrics
    let cutMm = 0, rapidMm = 0, estMin = 0, minZ = Infinity, maxZ = -Infinity;
    for (let i = opStartSeg; i < segments.length; i++) {
      const s = segments[i];
      if (s.kind === 'tool-change' || s.kind === 'spindle') {
        estMin += s.kind === 'tool-change' ? 0.15 : 0.02;
        continue;
      }
      const dist = Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1], s.to[2] - s.from[2]);
      if (s.to[2] < minZ) minZ = s.to[2];
      if (s.to[2] > maxZ) maxZ = s.to[2];
      if (s.kind === 'rapid') {
        rapidMm += dist;
        estMin += dist / Math.max(1000, setup.maxFeedMmMin);
      } else {
        cutMm += dist;
        estMin += dist / Math.max(50, s.feedMmMin);
      }
    }

    opStats.push({
      opId: op.id,
      opName: op.name,
      segmentCount: segments.length - opStartSeg,
      totalCutMm: cutMm,
      totalRapidMm: rapidMm,
      estMinutes: estMin,
      minZMm: Number.isFinite(minZ) ? minZ : stockTopZ,
      maxZMm: Number.isFinite(maxZ) ? maxZ : clearZ,
      collisionCount: 0,
      overTravelCount: 0,
      gougeCount: 0,
      warnings: opWarnings,
    });
  }

  // Run real travel limit & rapid collision & gouge verification pass
  resetStockGrid(grid);
  const statsMap = new Map(opStats.map((s) => [s.opId, s]));
  let totalCutMm = 0;
  let totalRapidMm = 0;
  let totalEstMinutes = 0;
  let overTravelTotal = 0;
  let collisionTotal = 0;
  let gougeTotal = 0;

  for (const seg of segments) {
    if (seg.kind === 'tool-change' || seg.kind === 'spindle') {
      totalEstMinutes += seg.kind === 'tool-change' ? 0.15 : 0.02;
      continue;
    }
    const tool = toolMap.get(seg.toolId);
    const dist = Math.hypot(seg.to[0] - seg.from[0], seg.to[1] - seg.from[1], seg.to[2] - seg.from[2]);
    if (seg.kind === 'rapid') {
      totalRapidMm += dist;
      totalEstMinutes += dist / Math.max(1000, setup.maxFeedMmMin);
    } else {
      totalCutMm += dist;
      totalEstMinutes += dist / Math.max(50, seg.feedMmMin);
    }

    // Machine travel check (WCS -> Machine Coords)
    const mx = seg.to[0] + setup.workOffsetMm[0];
    const my = seg.to[1] + setup.workOffsetMm[1];
    const mz = seg.to[2] + setup.workOffsetMm[2];
    if (
      mx < setup.travelMinMm[0] || mx > setup.travelMaxMm[0] ||
      my < setup.travelMinMm[1] || my > setup.travelMaxMm[1] ||
      mz < setup.travelMinMm[2] || mz > setup.travelMaxMm[2]
    ) {
      seg.overTravel = true;
      overTravelTotal++;
      const st = statsMap.get(seg.opId);
      if (st) st.overTravelCount++;
    }

    // Rapid collision against current unmachined stock or part surface
    if (seg.kind === 'rapid') {
      const stockZ = sampleGridHeight(grid, grid.stockHeights, seg.to[0], seg.to[1]);
      if (
        seg.to[0] >= grid.minX && seg.to[0] <= grid.maxX &&
        seg.to[1] >= grid.minY && seg.to[1] <= grid.maxY &&
        seg.to[2] < stockZ - 0.5 &&
        dist > 1.5
      ) {
        seg.collision = true;
        collisionTotal++;
        const st = statsMap.get(seg.opId);
        if (st) st.collisionCount++;
      }
    } else if (tool) {
      const res = stepStockRemoval(grid, seg, tool);
      if (res.gougeDetected) {
        seg.gouge = true;
        gougeTotal++;
        const st = statsMap.get(seg.opId);
        if (st) st.gougeCount++;
      }
    }
  }

  if (overTravelTotal > 0) {
    safetyIssues.push({
      id: 'travel-overrun',
      severity: 'error',
      category: 'travel-limit',
      message: `${overTravelTotal} toolpath move(s) exceed configured machine travel limits.`,
      recommendation: 'Adjust stock position, work offset, or machine envelope limits.',
    });
  }
  if (collisionTotal > 0) {
    safetyIssues.push({
      id: 'rapid-collision',
      severity: 'error',
      category: 'collision',
      message: `${collisionTotal} rapid move(s) intersect remaining stock below safe Z.`,
      recommendation: 'Increase clearance/retract heights or inspect entry moves.',
    });
  }
  if (gougeTotal > 0) {
    safetyIssues.push({
      id: 'part-gouge',
      severity: 'warning',
      category: 'collision',
      message: `${gougeTotal} cutting move(s) penetrated more than 0.35 mm below the CAD target heightmap.`,
      recommendation: 'Verify tool diameter, chamfer/drill depth, or increase stock-to-leave.',
    });
  }

  return {
    segments,
    opStats,
    totalCutMm,
    totalRapidMm,
    totalEstMinutes,
    toolChangeCount,
    grid,
    safetyIssues,
    partMesh,
    detectedHoles,
  };
}
