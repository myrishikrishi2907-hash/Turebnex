import * as THREE from 'three';
import type { AssemblyComponent } from '../types/assembly';
import { composeComponentMatrix4 } from './assemblyEngine';
import type {
  DraftingViewInstance,
  DraftingViewKind,
  DrawingSheetData,
  ProjectedCircleMark2D,
  ProjectedLine2D,
  ProjectedViewResult,
} from '../types/drafting';
import { SHEET_SIZES_MM } from '../types/drafting';
import type { BuiltSolidBody, Vec3 } from '../types/parametric';
import type { CadObject } from '../types/workspace';
import { buildPrimitiveMeshData } from './assemblyEngine';

export interface SceneTriangleMesh {
  positions: number[]; // CAD Z-up mm
  indices: number[];
}

/** Collect real 3D CAD meshes in Z-up mm from parametric solids, assembly components, or primitives. */
export function gatherProjectModelMeshes(params: {
  builtBodies: BuiltSolidBody[];
  assemblyComponents?: AssemblyComponent[];
  cadObjects?: CadObject[];
  explodedFactor?: number;
}): SceneTriangleMesh[] {
  const out: SceneTriangleMesh[] = [];

  if (params.assemblyComponents && params.assemblyComponents.length > 0) {
    for (const comp of params.assemblyComponents) {
      if (!comp.visible || comp.mesh.indices.length < 3) continue;
      const mat = composeComponentMatrix4(comp, params.explodedFactor ?? 0);
      const v = new THREE.Vector3();
      const worldPos: number[] = new Array(comp.mesh.positions.length);
      for (let i = 0; i < comp.mesh.positions.length; i += 3) {
        v.set(comp.mesh.positions[i], comp.mesh.positions[i + 1], comp.mesh.positions[i + 2]).applyMatrix4(mat);
        worldPos[i] = v.x;
        worldPos[i + 1] = v.y;
        worldPos[i + 2] = v.z;
      }
      out.push({ positions: worldPos, indices: [...comp.mesh.indices] });
    }
    return out;
  }

  for (const body of params.builtBodies) {
    if (!body.visible || body.indices.length < 3) continue;
    const p = body.positions;
    const cadPos: number[] = new Array(p.length);
    for (let i = 0; i < p.length; i += 3) {
      // Three.js Y-up (1u = 100mm) -> CAD Z-up mm
      cadPos[i] = p[i] * 100;
      cadPos[i + 1] = -p[i + 2] * 100;
      cadPos[i + 2] = p[i + 1] * 100;
    }
    out.push({ positions: cadPos, indices: Array.from(body.indices) });
  }

  if (params.cadObjects && params.cadObjects.length > 0) {
    for (const obj of params.cadObjects) {
      if (!obj.visible) continue;
      const local = buildPrimitiveMeshData(obj.type, obj.dimensionsMm);
      const pos = new THREE.Vector3(obj.position[0] * 100, -obj.position[2] * 100, obj.position[1] * 100);
      const euler = new THREE.Euler(
        THREE.MathUtils.degToRad(obj.rotation[0]),
        THREE.MathUtils.degToRad(-obj.rotation[2]),
        THREE.MathUtils.degToRad(obj.rotation[1]),
        'XYZ',
      );
      const mat = new THREE.Matrix4().compose(
        pos,
        new THREE.Quaternion().setFromEuler(euler),
        new THREE.Vector3(obj.scale[0], obj.scale[1], obj.scale[2]),
      );
      const v = new THREE.Vector3();
      const wp: number[] = new Array(local.positions.length);
      for (let i = 0; i < local.positions.length; i += 3) {
        v.set(local.positions[i], local.positions[i + 1], local.positions[i + 2]).applyMatrix4(mat);
        wp[i] = v.x;
        wp[i + 1] = v.y;
        wp[i + 2] = v.z;
      }
      out.push({ positions: wp, indices: local.indices });
    }
  }

  return out;
}

/** Deterministic model state hash so Drafting knows when the 3D model has changed. */
export function computeModelHash(params: {
  builtBodies: BuiltSolidBody[];
  assemblyComponents?: AssemblyComponent[];
  cadObjects?: CadObject[];
}): string {
  const parts: string[] = [];
  for (const b of params.builtBodies) {
    parts.push(`B:${b.id}:${Math.round(b.volumeMm3)}:${b.indices.length}`);
  }
  for (const c of params.assemblyComponents ?? []) {
    if (!c.visible) continue;
    parts.push(
      `A:${c.id}:${c.positionMm.map((n) => n.toFixed(1)).join(',')}:${c.rotationDeg.map((n) => n.toFixed(1)).join(',')}:${Math.round(c.volumeMm3)}`,
    );
  }
  for (const o of params.cadObjects ?? []) {
    if (!o.visible) continue;
    parts.push(
      `O:${o.id}:${o.dimensionsMm.width}:${o.dimensionsMm.height}:${o.dimensionsMm.depth}:${o.position.map((n) => n.toFixed(2)).join(',')}`,
    );
  }
  const str = parts.join('|') || 'empty';
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

interface ViewBasis {
  right: THREE.Vector3;
  up: THREE.Vector3;
  towardCam: THREE.Vector3; // unit vector pointing toward viewer
}

function getViewBasis(kind: DraftingViewKind, auxAngleDeg = 35): ViewBasis {
  let towardCam: THREE.Vector3;
  let upHint = new THREE.Vector3(0, 0, 1);

  switch (kind) {
    case 'front':
      towardCam = new THREE.Vector3(0, -1, 0);
      break;
    case 'back':
      towardCam = new THREE.Vector3(0, 1, 0);
      break;
    case 'top':
      towardCam = new THREE.Vector3(0, 0, 1);
      upHint = new THREE.Vector3(0, 1, 0);
      break;
    case 'bottom':
      towardCam = new THREE.Vector3(0, 0, -1);
      upHint = new THREE.Vector3(0, -1, 0);
      break;
    case 'left':
      towardCam = new THREE.Vector3(-1, 0, 0);
      break;
    case 'right':
      towardCam = new THREE.Vector3(1, 0, 0);
      break;
    case 'isometric':
      towardCam = new THREE.Vector3(1, -1, 0.82).normalize();
      break;
    case 'auxiliary': {
      const a = THREE.MathUtils.degToRad(auxAngleDeg);
      towardCam = new THREE.Vector3(Math.sin(a), -Math.cos(a), 0.35).normalize();
      break;
    }
    case 'section':
    case 'detail':
    default:
      towardCam = new THREE.Vector3(0, -1, 0);
      break;
  }

  const right = new THREE.Vector3().crossVectors(upHint, towardCam);
  if (right.lengthSq() < 1e-6) {
    right.set(1, 0, 0);
  } else {
    right.normalize();
  }
  const up = new THREE.Vector3().crossVectors(towardCam, right).normalize();
  return { right, up, towardCam };
}

function quantKey(v: THREE.Vector3): string {
  return `${Math.round(v.x * 20)},${Math.round(v.y * 20)},${Math.round(v.z * 20)}`;
}

interface ProjTri {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  cx: number; cy: number; cz: number;
  minX: number; maxX: number; minY: number; maxY: number;
  maxZ: number;
  denom: number;
}

function pointHiddenByTriangle(px: number, py: number, pz: number, tri: ProjTri, eps: number): boolean {
  if (px < tri.minX || px > tri.maxX || py < tri.minY || py > tri.maxY) return false;
  if (pz >= tri.maxZ - eps) return false;
  if (Math.abs(tri.denom) < 1e-6) return false;
  const u = ((tri.by - tri.cy) * (px - tri.cx) + (tri.cx - tri.bx) * (py - tri.cy)) / tri.denom;
  const v = ((tri.cy - tri.ay) * (px - tri.cx) + (tri.ax - tri.cx) * (py - tri.cy)) / tri.denom;
  const w = 1 - u - v;
  if (u < 0.005 || v < 0.005 || w < 0.005) return false;
  const zTri = u * tri.az + v * tri.bz + w * tri.cz;
  return zTri > pz + eps;
}

/** Generate exact 45° section hatch segments clipped against closed/paired cut contours. */
function buildSectionHatch(cutSegs: { x1: number; y1: number; x2: number; y2: number }[], spacingMm = 6): ProjectedLine2D[] {
  if (cutSegs.length < 3) return [];
  let minU = Infinity, maxU = -Infinity;
  for (const s of cutSegs) {
    const u1 = s.x1 - s.y1, u2 = s.x2 - s.y2;
    if (u1 < minU) minU = u1;
    if (u2 < minU) minU = u2;
    if (u1 > maxU) maxU = u1;
    if (u2 > maxU) maxU = u2;
  }
  const hatch: ProjectedLine2D[] = [];
  const step = Math.max(2, spacingMm * Math.SQRT2);
  let count = 0;
  for (let c = minU + step * 0.5; c < maxU && count < 180; c += step, count++) {
    // Line y = x - c intersects segment p1..p2 where (x1 - y1 - c) and (x2 - y2 - c) differ in sign
    const hits: { x: number; y: number }[] = [];
    for (const s of cutSegs) {
      const f1 = s.x1 - s.y1 - c;
      const f2 = s.x2 - s.y2 - c;
      if ((f1 <= 0 && f2 > 0) || (f2 <= 0 && f1 > 0)) {
        const t = f1 / (f1 - f2);
        hits.push({
          x: s.x1 + (s.x2 - s.x1) * t,
          y: s.y1 + (s.y2 - s.y1) * t,
        });
      }
    }
    hits.sort((a, b) => a.x - b.x);
    for (let i = 0; i + 1 < hits.length; i += 2) {
      const a = hits[i], b = hits[i + 1];
      if (Math.hypot(b.x - a.x, b.y - a.y) > 0.4) {
        hatch.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, layer: 'hatch' });
      }
    }
  }
  return hatch;
}

/** Clip segment (x1,y1)-(x2,y2) to circle (cx,cy,r) for detail views. */
function clipLineToCircle(
  x1: number, y1: number, x2: number, y2: number,
  cx: number, cy: number, r: number,
): [number, number, number, number] | null {
  const dx = x2 - x1, dy = y2 - y1;
  const fx = x1 - cx, fy = y1 - cy;
  const a = dx * dx + dy * dy;
  if (a < 1e-8) return null;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  let disc = b * b - 4 * a * c;
  if (disc <= 0) return null;
  disc = Math.sqrt(disc);
  const t1 = Math.max(0, (-b - disc) / (2 * a));
  const t2 = Math.min(1, (-b + disc) / (2 * a));
  if (t2 <= t1) return null;
  return [x1 + dx * t1, y1 + dy * t1, x1 + dx * t2, y1 + dy * t2];
}

/**
 * Project actual 3D CAD meshes into crisp 2D engineering drawing lines with:
 * - Sharp crease & silhouette edges
 * - Real depth-tested Hidden-Line Removal (HLR)
 * - Exact triangle-plane section slicing + 45° hatching
 * - Circular zoom detail cropping
 * - Auto centerlines & circular center marks
 */
export function projectMeshesToView(
  meshes: SceneTriangleMesh[],
  view: DraftingViewInstance,
): ProjectedViewResult {
  const axis = view.sectionAxis ?? 'Y';
  const secOffset = view.sectionOffsetMm ?? 0;

  let basis: ViewBasis;
  if (view.kind === 'section') {
    if (axis === 'X') basis = getViewBasis('right');
    else if (axis === 'Z') basis = getViewBasis('top');
    else basis = getViewBasis('front');
  } else {
    basis = getViewBasis(view.kind, view.auxAngleDeg ?? 35);
  }

  const frontTris: ProjTri[] = [];
  const edgeMap = new Map<
    string,
    { a: THREE.Vector3; b: THREE.Vector3; normals: THREE.Vector3[]; frontFlags: boolean[] }
  >();
  const sectionCutSegs: { x1: number; y1: number; x2: number; y2: number }[] = [];
  let triCount = 0;

  const projectPt = (p: THREE.Vector3): Vec3 => [
    p.dot(basis.right),
    p.dot(basis.up),
    p.dot(basis.towardCam),
  ];

  // Limit HLR triangle pool on huge imported STLs to keep UI silky fast
  const totalRawTris = meshes.reduce((acc, m) => acc + Math.floor(m.indices.length / 3), 0);
  const hlrStride = totalRawTris > 2400 ? Math.ceil(totalRawTris / 2400) : 1;

  for (const mesh of meshes) {
    const p = mesh.positions;
    const idx = mesh.indices;
    for (let i = 0; i < idx.length; i += 3) {
      triCount++;
      const ia = idx[i] * 3, ib = idx[i + 1] * 3, ic = idx[i + 2] * 3;
      const a = new THREE.Vector3(p[ia], p[ia + 1], p[ia + 2]);
      const b = new THREE.Vector3(p[ib], p[ib + 1], p[ib + 2]);
      const c = new THREE.Vector3(p[ic], p[ic + 1], p[ic + 2]);

      const e1 = b.clone().sub(a);
      const e2 = c.clone().sub(a);
      const normal = e1.cross(e2);
      if (normal.lengthSq() < 1e-8) continue;
      normal.normalize();

      // Section slicing: intersect triangle with exact cutting plane
      if (view.kind === 'section') {
        const compVal = (v: THREE.Vector3) => (axis === 'X' ? v.x : axis === 'Z' ? v.z : v.y);
        const da = compVal(a) - secOffset;
        const db = compVal(b) - secOffset;
        const dc = compVal(c) - secOffset;
        const pts: THREE.Vector3[] = [];
        const testEdge = (u: THREE.Vector3, v: THREE.Vector3, du: number, dv: number) => {
          if ((du <= 0 && dv > 0) || (dv <= 0 && du > 0)) {
            const t = du / (du - dv);
            pts.push(u.clone().lerp(v, t));
          }
        };
        testEdge(a, b, da, db);
        testEdge(b, c, db, dc);
        testEdge(c, a, dc, da);
        if (pts.length >= 2) {
          const p0 = projectPt(pts[0]);
          const p1 = projectPt(pts[1]);
          if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 0.2) {
            sectionCutSegs.push({ x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1] });
          }
        }
      }

      const isFront = normal.dot(basis.towardCam) > 1e-4;
      if (isFront && triCount % hlrStride === 0) {
        const pa = projectPt(a);
        const pb = projectPt(b);
        const pc = projectPt(c);
        const denom = (pb[1] - pc[1]) * (pa[0] - pc[0]) + (pc[0] - pb[0]) * (pa[1] - pc[1]);
        if (Math.abs(denom) > 1e-4) {
          frontTris.push({
            ax: pa[0], ay: pa[1], az: pa[2],
            bx: pb[0], by: pb[1], bz: pb[2],
            cx: pc[0], cy: pc[1], cz: pc[2],
            minX: Math.min(pa[0], pb[0], pc[0]),
            maxX: Math.max(pa[0], pb[0], pc[0]),
            minY: Math.min(pa[1], pb[1], pc[1]),
            maxY: Math.max(pa[1], pb[1], pc[1]),
            maxZ: Math.max(pa[2], pb[2], pc[2]),
            denom,
          });
        }
      }

      const addEdge = (u: THREE.Vector3, v: THREE.Vector3) => {
        const ku = quantKey(u);
        const kv = quantKey(v);
        if (ku === kv) return;
        const key = ku < kv ? `${ku}|${kv}` : `${kv}|${ku}`;
        const existing = edgeMap.get(key);
        if (existing) {
          existing.normals.push(normal);
          existing.frontFlags.push(isFront);
        } else {
          edgeMap.set(key, { a: u, b: v, normals: [normal], frontFlags: [isFront] });
        }
      };
      addEdge(a, b);
      addEdge(b, c);
      addEdge(c, a);
    }
  }

  const lines: ProjectedLine2D[] = [];
  const sharpCos = Math.cos(THREE.MathUtils.degToRad(24));
  const checkHlr = frontTris.length <= 2600;
  const zEps = 0.6;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  for (const edge of edgeMap.values()) {
    const isBoundary = edge.normals.length === 1;
    const isSilhouette =
      edge.frontFlags.length >= 2 &&
      edge.frontFlags.some(Boolean) &&
      edge.frontFlags.some((f) => !f);
    let isSharp = false;
    if (edge.normals.length >= 2) {
      for (let i = 1; i < edge.normals.length; i++) {
        if (edge.normals[0].dot(edge.normals[i]) < sharpCos) {
          isSharp = true;
          break;
        }
      }
    }
    if (!isBoundary && !isSilhouette && !isSharp) continue;

    const p1 = projectPt(edge.a);
    const p2 = projectPt(edge.b);
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    if (segLen < 0.25) continue;

    // Determine visible vs hidden using real depth testing against front-facing triangles
    let hidden = false;
    if (checkHlr && frontTris.length > 0 && !isSilhouette) {
      const mx = (p1[0] + p2[0]) * 0.5;
      const my = (p1[1] + p2[1]) * 0.5;
      const mz = (p1[2] + p2[2]) * 0.5;
      let occ = 0;
      for (const tri of frontTris) {
        if (pointHiddenByTriangle(mx, my, mz, tri, zEps)) {
          occ = 1;
          break;
        }
      }
      hidden = occ === 1;
    }

    if (hidden && !view.showHiddenLines) continue;
    lines.push({
      x1: p1[0], y1: p1[1],
      x2: p2[0], y2: p2[1],
      layer: hidden ? 'hidden' : 'visible',
    });
    grow(p1[0], p1[1]);
    grow(p2[0], p2[1]);
  }

  // Add exact section cut outlines & 45° hatch fill
  if (view.kind === 'section' && sectionCutSegs.length > 0) {
    for (const s of sectionCutSegs) {
      lines.push({ ...s, layer: 'section' });
      grow(s.x1, s.y1);
      grow(s.x2, s.y2);
    }
    const hatchLines = buildSectionHatch(sectionCutSegs, 7);
    for (const h of hatchLines) lines.push(h);
  }

  // Detail view circular crop & zoom
  if (view.kind === 'detail') {
    const cx = view.detailCenterMm?.[0] ?? 0;
    const cy = view.detailCenterMm?.[1] ?? 0;
    const r = Math.max(8, view.detailRadiusMm ?? 45);
    const zoom = Math.max(1.2, view.detailZoom ?? 2.2);
    const cropped: ProjectedLine2D[] = [];
    for (const ln of lines) {
      const hit = clipLineToCircle(ln.x1, ln.y1, ln.x2, ln.y2, cx, cy, r);
      if (hit) {
        cropped.push({
          x1: (hit[0] - cx) * zoom,
          y1: (hit[1] - cy) * zoom,
          x2: (hit[2] - cx) * zoom,
          y2: (hit[3] - cy) * zoom,
          layer: ln.layer,
        });
      }
    }
    const rr = r * zoom;
    return {
      viewId: view.id,
      kind: view.kind,
      label: view.label,
      lines: cropped,
      centerMarks: [{ cx: 0, cy: 0, r: rr }],
      boundsMm: { minX: -rr, minY: -rr, maxX: rr, maxY: rr },
      triangleCount: triCount,
    };
  }

  if (!Number.isFinite(minX)) {
    return {
      viewId: view.id,
      kind: view.kind,
      label: view.label,
      lines: [],
      centerMarks: [],
      boundsMm: { minX: -30, minY: -20, maxX: 30, maxY: 20 },
      triangleCount: triCount,
    };
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const pad = Math.max(8, Math.max(maxX - minX, maxY - minY) * 0.08);

  if (view.showCenterlines) {
    lines.push({ x1: minX - pad, y1: cy, x2: maxX + pad, y2: cy, layer: 'center' });
    lines.push({ x1: cx, y1: minY - pad, x2: cx, y2: maxY + pad, layer: 'center' });
  }

  const centerMarks: ProjectedCircleMark2D[] = [];
  if (view.showCenterMarks) {
    centerMarks.push({ cx, cy, r: Math.max(4, Math.min(maxX - minX, maxY - minY) * 0.06) });
  }

  return {
    viewId: view.id,
    kind: view.kind,
    label: view.label,
    lines,
    centerMarks,
    boundsMm: { minX, minY, maxX, maxY },
    triangleCount: triCount,
  };
}

export function getSheetDimensionsMm(sheet: DrawingSheetData): { width: number; height: number } {
  if (sheet.sheetSize === 'custom') {
    return {
      width: Math.max(100, sheet.customWidthMm || 420),
      height: Math.max(100, sheet.customHeightMm || 297),
    };
  }
  return SHEET_SIZES_MM[sheet.sheetSize];
}

export function createDefaultDrawingSheet(params: {
  title: string;
  drawingNumber: string;
  revision: string;
  material: string;
  author: string;
  modelHash: string;
}): DrawingSheetData {
  return {
    id: `dwg-${Date.now()}`,
    sheetSize: 'A3',
    customWidthMm: 420,
    customHeightMm: 297,
    template: 'iso',
    drawingNumber: params.drawingNumber,
    title: params.title,
    revision: params.revision || 'A',
    scaleLabel: '1 : 2',
    author: params.author || 'TurebNex Engineer',
    material: params.material || 'Aluminum 6061-T6',
    projection: 'third-angle',
    generalTolerance: 'ISO 2768-mK',
    revisions: [
      {
        id: 'rev-1',
        rev: params.revision || 'A',
        date: new Date().toISOString().slice(0, 10),
        description: 'Initial release linked to 3D model',
        author: params.author || 'Engineer',
      },
    ],
    views: [
      {
        id: 'view-front',
        kind: 'front',
        label: 'FRONT VIEW',
        xMm: 115,
        yMm: 105,
        scale: 0.55,
        showHiddenLines: true,
        showCenterlines: true,
        showCenterMarks: true,
      },
      {
        id: 'view-right',
        kind: 'right',
        label: 'RIGHT VIEW',
        xMm: 255,
        yMm: 105,
        scale: 0.55,
        showHiddenLines: true,
        showCenterlines: true,
        showCenterMarks: false,
      },
      {
        id: 'view-top',
        kind: 'top',
        label: 'TOP VIEW',
        xMm: 115,
        yMm: 215,
        scale: 0.55,
        showHiddenLines: true,
        showCenterlines: true,
        showCenterMarks: true,
      },
      {
        id: 'view-iso',
        kind: 'isometric',
        label: 'ISOMETRIC',
        xMm: 348,
        yMm: 95,
        scale: 0.45,
        showHiddenLines: false,
        showCenterlines: false,
        showCenterMarks: false,
      },
    ],
    annotations: [],
    linkedModelHash: params.modelHash,
    updatedAt: Date.now(),
  };
}
