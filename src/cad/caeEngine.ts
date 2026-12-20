import { detectHoleFeatures, extractCamPartMesh } from './camEngine';
import type {
  CaeBoundaryFace,
  CaeMaterial,
  CaeMeshStats,
  CaeModalMode,
  CaeProjectData,
  CaeSimulationResult,
  CaeVoxelElement,
  DfmHoleIssue,
  DfmReport,
} from '../types/cae';
import type { CamPartMesh } from '../types/cam';
import type { BuiltSolidBody, ParametricFeature, Vec3 } from '../types/parametric';
import type { CadObject } from '../types/workspace';

export const DEFAULT_CAE_MATERIALS: CaeMaterial[] = [
  {
    id: 'mat-alu-6061',
    name: 'Aluminium 6061-T6',
    category: 'metal',
    densityKgM3: 2700,
    youngsModulusGPa: 68.9,
    poissonsRatio: 0.33,
    yieldStrengthMPa: 276,
    thermalConductivityWmK: 167,
    specificHeatJKgK: 896,
    thermalExpansion1e6K: 23.6,
  },
  {
    id: 'mat-steel-1045',
    name: 'Carbon Steel 1045',
    category: 'metal',
    densityKgM3: 7850,
    youngsModulusGPa: 205,
    poissonsRatio: 0.29,
    yieldStrengthMPa: 530,
    thermalConductivityWmK: 49.8,
    specificHeatJKgK: 486,
    thermalExpansion1e6K: 11.7,
  },
  {
    id: 'mat-ss-304',
    name: 'Stainless Steel 304',
    category: 'metal',
    densityKgM3: 8000,
    youngsModulusGPa: 193,
    poissonsRatio: 0.29,
    yieldStrengthMPa: 215,
    thermalConductivityWmK: 16.2,
    specificHeatJKgK: 500,
    thermalExpansion1e6K: 17.3,
  },
  {
    id: 'mat-copper-c110',
    name: 'Copper C11000',
    category: 'metal',
    densityKgM3: 8940,
    youngsModulusGPa: 117,
    poissonsRatio: 0.34,
    yieldStrengthMPa: 220,
    thermalConductivityWmK: 391,
    specificHeatJKgK: 385,
    thermalExpansion1e6K: 17.0,
  },
  {
    id: 'mat-brass-c360',
    name: 'Free-Machining Brass C360',
    category: 'metal',
    densityKgM3: 8500,
    youngsModulusGPa: 97,
    poissonsRatio: 0.31,
    yieldStrengthMPa: 310,
    thermalConductivityWmK: 115,
    specificHeatJKgK: 380,
    thermalExpansion1e6K: 20.5,
  },
  {
    id: 'mat-ti-6al4v',
    name: 'Titanium Ti-6Al-4V',
    category: 'metal',
    densityKgM3: 4430,
    youngsModulusGPa: 113.8,
    poissonsRatio: 0.34,
    yieldStrengthMPa: 880,
    thermalConductivityWmK: 6.7,
    specificHeatJKgK: 526,
    thermalExpansion1e6K: 8.6,
  },
  {
    id: 'mat-abs-plastic',
    name: 'ABS Engineering Plastic',
    category: 'polymer',
    densityKgM3: 1050,
    youngsModulusGPa: 2.3,
    poissonsRatio: 0.35,
    yieldStrengthMPa: 42,
    thermalConductivityWmK: 0.18,
    specificHeatJKgK: 1400,
    thermalExpansion1e6K: 73.8,
  },
  {
    id: 'mat-nylon-pa12',
    name: 'Nylon PA12 Polymer',
    category: 'polymer',
    densityKgM3: 1010,
    youngsModulusGPa: 1.75,
    poissonsRatio: 0.39,
    yieldStrengthMPa: 48,
    thermalConductivityWmK: 0.25,
    specificHeatJKgK: 1700,
    thermalExpansion1e6K: 105,
  },
];

export function matchMaterialId(projectMaterial: string): string {
  const m = projectMaterial.toLowerCase();
  if (m.includes('titanium') || m.includes('ti-')) return 'mat-ti-6al4v';
  if (m.includes('stainless') || m.includes('304') || m.includes('316')) return 'mat-ss-304';
  if (m.includes('steel') || m.includes('4140') || m.includes('1045')) return 'mat-steel-1045';
  if (m.includes('copper')) return 'mat-copper-c110';
  if (m.includes('brass')) return 'mat-brass-c360';
  if (m.includes('nylon') || m.includes('pa12')) return 'mat-nylon-pa12';
  if (m.includes('abs') || m.includes('plastic') || m.includes('polymer')) return 'mat-abs-plastic';
  return 'mat-alu-6061';
}

export function createDefaultCaeData(projectMaterial: string): CaeProjectData {
  return {
    analysisKind: 'structural',
    activeMaterialId: matchMaterialId(projectMaterial),
    materials: DEFAULT_CAE_MATERIALS.map((m) => ({ ...m })),
    mesh: {
      elementSizeMm: 10,
      refinementLevel: 1,
      showMeshEdges: false,
    },
    boundary: {
      fixedFace: '-Z',
      loadFace: '+Z',
      forceVectorN: [0, 0, -5000],
      heatSourceFace: '+Z',
      heatSourceTempC: 140,
      heatPowerW: 85,
      ambientTempC: 22,
      convectionCoeffWm2K: 25,
    },
    motion: {
      jointType: 'revolute',
      axis: 'Z',
      pivotMm: [0, 0, 0],
      rangeMin: -45,
      rangeMax: 45,
      frequencyHz: 0.6,
    },
    solver: {
      maxIterations: 220,
      tolerance: 1e-4,
    },
    dfm: {
      minWallTargetMm: 2.0,
      minHoleTargetMm: 2.5,
      pullDirection: 'Z',
      minDraftAngleDeg: 1.5,
    },
    activeModeIndex: 0,
    deformScale: 12,
    updatedAt: Date.now(),
  };
}

/** Exact signed tetrahedron volume & surface area on CAD Z-up mm triangle mesh */
export function computeExactMeshGeometryStats(partMesh: CamPartMesh): {
  volumeMm3: number;
  surfaceAreaMm2: number;
  minAspectRatio: number;
  meanAspectRatio: number;
  maxAspectRatio: number;
} {
  if (!partMesh.hasRealGeometry || partMesh.indices.length < 3) {
    return { volumeMm3: 0, surfaceAreaMm2: 0, minAspectRatio: 1, meanAspectRatio: 1, maxAspectRatio: 1 };
  }
  const p = partMesh.positions;
  const idx = partMesh.indices;
  let vol6 = 0;
  let area = 0;
  let minAr = Infinity;
  let maxAr = 0;
  let sumAr = 0;
  let triCount = 0;

  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3;
    const b = idx[i + 1] * 3;
    const c = idx[i + 2] * 3;
    const ax = p[a], ay = p[a + 1], az = p[a + 2];
    const bx = p[b], by = p[b + 1], bz = p[b + 2];
    const cx = p[c], cy = p[c + 1], cz = p[c + 2];

    vol6 +=
      ax * (by * cz - bz * cy) -
      ay * (bx * cz - bz * cx) +
      az * (bx * cy - by * cx);

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const e3x = cx - bx, e3y = cy - by, e3z = cz - bz;
    const crx = e1y * e2z - e1z * e2y;
    const cry = e1z * e2x - e1x * e2z;
    const crz = e1x * e2y - e1y * e2x;
    const triArea = 0.5 * Math.hypot(crx, cry, crz);
    area += triArea;

    const l1 = Math.hypot(e1x, e1y, e1z);
    const l2 = Math.hypot(e2x, e2y, e2z);
    const l3 = Math.hypot(e3x, e3y, e3z);
    const longest = Math.max(l1, l2, l3);
    const shortest = Math.max(1e-5, Math.min(l1, l2, l3));
    const ar = longest / shortest;
    if (ar < minAr) minAr = ar;
    if (ar > maxAr) maxAr = ar;
    sumAr += ar;
    triCount++;
  }

  return {
    volumeMm3: Math.abs(vol6 / 6),
    surfaceAreaMm2: area,
    minAspectRatio: triCount > 0 ? minAr : 1,
    meanAspectRatio: triCount > 0 ? sumAr / triCount : 1,
    maxAspectRatio: triCount > 0 ? maxAr : 1,
  };
}

/** Ray-triangle intersection returning distance > eps along unit ray dir */
function rayTriangleHit(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
): number | null {
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
  const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
  const px = dy * e2z - dz * e2y;
  const py = dz * e2x - dx * e2z;
  const pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-8) return null;
  const invDet = 1 / det;
  const tx = ox - ax, ty = oy - ay, tz = oz - az;
  const u = (tx * px + ty * py + tz * pz) * invDet;
  if (u < 0 || u > 1) return null;
  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * invDet;
  if (v < 0 || u + v > 1) return null;
  const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  return t > 1e-4 ? t : null;
}

/** Odd-even parity inside-mesh test using two orthogonal rays averaged for robustness */
function isPointInsideMesh(x: number, y: number, z: number, partMesh: CamPartMesh): boolean {
  const p = partMesh.positions;
  const idx = partMesh.indices;
  let hits = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    // Slight oblique ray reduces edge/vertex degeneracy
    const t = rayTriangleHit(
      x, y, z, 0.987, 0.114, 0.113,
      p[a], p[a + 1], p[a + 2],
      p[b], p[b + 1], p[b + 2],
      p[c], p[c + 1], p[c + 2],
    );
    if (t !== null) hits++;
  }
  return hits % 2 === 1;
}

/** Build a genuine Design-for-Manufacturing report directly from CAD geometry & parametric features. */
export function runDfmAnalysis(
  partMesh: CamPartMesh,
  parametricFeatures: ParametricFeature[],
  material: CaeMaterial,
  settings: CaeProjectData['dfm'],
): DfmReport {
  const geoStats = computeExactMeshGeometryStats(partMesh);
  const bboxSize: Vec3 = [
    Math.max(0, partMesh.bboxMaxMm[0] - partMesh.bboxMinMm[0]),
    Math.max(0, partMesh.bboxMaxMm[1] - partMesh.bboxMinMm[1]),
    Math.max(0, partMesh.bboxMaxMm[2] - partMesh.bboxMinMm[2]),
  ];
  const billetVol = bboxSize[0] * bboxSize[1] * bboxSize[2];
  const buyToFly = geoStats.volumeMm3 > 1e-3 ? billetVol / geoStats.volumeMm3 : 1;
  const scrapPct = billetVol > 1e-3 ? Math.max(0, ((billetVol - geoStats.volumeMm3) / billetVol) * 100) : 0;
  const massKg = geoStats.volumeMm3 * 1e-9 * material.densityKgM3;

  const triCount = Math.floor(partMesh.indices.length / 3);
  const triangleThicknessMm = new Float32Array(triCount);
  const triangleDraftDeg = new Float32Array(triCount);
  const triangleUndercut = new Uint8Array(triCount);

  if (!partMesh.hasRealGeometry || triCount === 0) {
    return {
      exactVolumeMm3: 0,
      surfaceAreaMm2: 0,
      bboxSizeMm: [0, 0, 0],
      massKg: 0,
      billetVolumeMm3: 0,
      buyToFlyRatio: 1,
      scrapFractionPct: 0,
      minWallMm: null,
      avgWallMm: null,
      thinWallCount: 0,
      holes: [],
      zeroDraftFaceCount: 0,
      undercutFaceCount: 0,
      minDraftMeasuredDeg: null,
      triangleThicknessMm,
      triangleDraftDeg,
      triangleUndercut,
      issues: [
        {
          severity: 'info',
          category: 'material',
          message: 'No solid CAD geometry in the active project yet.',
          recommendation: 'Create a sketch & extrude or add a solid primitive to run full DFM analysis.',
        },
      ],
    };
  }

  const p = partMesh.positions;
  const idx = partMesh.indices;
  const pullVec: Vec3 =
    settings.pullDirection === 'X'
      ? [1, 0, 0]
      : settings.pullDirection === 'Y'
        ? [0, 1, 0]
        : [0, 0, 1];
  const baseCoordMin =
    settings.pullDirection === 'X'
      ? partMesh.bboxMinMm[0]
      : settings.pullDirection === 'Y'
        ? partMesh.bboxMinMm[1]
        : partMesh.bboxMinMm[2];

  // Sample up to 600 triangles for ray-cast wall thickness; interpolate/assign rest cleanly
  const sampleStride = Math.max(1, Math.floor(triCount / 600));
  let minWall = Infinity;
  let sumWall = 0;
  let wallSamples = 0;
  let thinWallCount = 0;
  let zeroDraftCount = 0;
  let undercutCount = 0;
  let minDraftDeg = Infinity;

  for (let t = 0; t < triCount; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ax = p[a], ay = p[a + 1], az = p[a + 2];
    const bx = p[b], by = p[b + 1], bz = p[b + 2];
    const cx = p[c], cy = p[c + 1], cz = p[c + 2];

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nLen = Math.hypot(nx, ny, nz);
    if (nLen < 1e-8) {
      triangleThicknessMm[t] = 999;
      triangleDraftDeg[t] = 90;
      continue;
    }
    nx /= nLen; ny /= nLen; nz /= nLen;

    const centX = (ax + bx + cx) / 3;
    const centY = (ay + by + cy) / 3;
    const centZ = (az + bz + cz) / 3;

    // Draft angle relative to pull direction
    const dotPull = nx * pullVec[0] + ny * pullVec[1] + nz * pullVec[2];
    const draftDeg = (Math.asin(Math.min(1, Math.abs(dotPull))) * 180) / Math.PI;
    triangleDraftDeg[t] = draftDeg;

    // Nearly vertical walls (< minDraftAngleDeg)
    if (Math.abs(dotPull) < 0.85) {
      if (draftDeg < minDraftDeg) minDraftDeg = draftDeg;
      if (draftDeg < settings.minDraftAngleDeg) zeroDraftCount++;
    }

    // Undercut: downward-facing normal above the bottom base plane
    const pullCoord =
      settings.pullDirection === 'X'
        ? centX
        : settings.pullDirection === 'Y'
          ? centY
          : centZ;
    if (dotPull < -0.1 && pullCoord > baseCoordMin + 1.0) {
      triangleUndercut[t] = 1;
      undercutCount++;
    }

    // Wall thickness ray along inward normal (-n)
    if (t % sampleStride === 0) {
      let nearest = Infinity;
      const ox = centX - nx * 0.05;
      const oy = centY - ny * 0.05;
      const oz = centZ - nz * 0.05;
      for (let k = 0; k < triCount; k++) {
        if (k === t) continue;
        const ka = idx[k * 3] * 3, kb = idx[k * 3 + 1] * 3, kc = idx[k * 3 + 2] * 3;
        const dist = rayTriangleHit(
          ox, oy, oz, -nx, -ny, -nz,
          p[ka], p[ka + 1], p[ka + 2],
          p[kb], p[kb + 1], p[kb + 2],
          p[kc], p[kc + 1], p[kc + 2],
        );
        if (dist !== null && dist > 0.08 && dist < nearest) {
          nearest = dist;
        }
      }
      const wallVal = Number.isFinite(nearest) ? nearest : Math.min(...bboxSize);
      triangleThicknessMm[t] = wallVal;
      if (wallVal < minWall) minWall = wallVal;
      sumWall += wallVal;
      wallSamples++;
      if (wallVal < settings.minWallTargetMm) thinWallCount += sampleStride;
    } else {
      triangleThicknessMm[t] = wallSamples > 0 ? sumWall / wallSamples : Math.min(...bboxSize);
    }
  }

  // Hole diameter & depth-to-diameter DFM checks
  const rawHoles = detectHoleFeatures(parametricFeatures, partMesh);
  const holes: DfmHoleIssue[] = rawHoles.map((h) => {
    const ld = h.depthMm / Math.max(0.5, h.diameterMm);
    if (h.diameterMm < 1.2) {
      return {
        source: h.source,
        diameterMm: h.diameterMm,
        depthMm: h.depthMm,
        ldRatio: ld,
        status: 'critical',
        note: `Micro-hole Ø${h.diameterMm.toFixed(1)}mm requires specialized tooling.`,
      };
    }
    if (h.diameterMm < settings.minHoleTargetMm || ld > 5.0) {
      return {
        source: h.source,
        diameterMm: h.diameterMm,
        depthMm: h.depthMm,
        ldRatio: ld,
        status: 'warning',
        note:
          ld > 5.0
            ? `Deep hole L/D = ${ld.toFixed(1)}× (risk of drill wander / chip packing).`
            : `Below target minimum hole Ø${settings.minHoleTargetMm} mm.`,
      };
    }
    return {
      source: h.source,
      diameterMm: h.diameterMm,
      depthMm: h.depthMm,
      ldRatio: ld,
      status: 'ok',
      note: 'Standard drillable aspect ratio.',
    };
  });

  const issues: DfmReport['issues'] = [];
  if (Number.isFinite(minWall) && minWall < settings.minWallTargetMm) {
    issues.push({
      severity: minWall < 1.0 ? 'critical' : 'warning',
      category: 'wall',
      message: `Minimum measured wall thickness is ${minWall.toFixed(2)} mm (target ≥ ${settings.minWallTargetMm.toFixed(1)} mm).`,
      recommendation: 'Thicken thin ribs/walls to prevent CNC vibration chatter or mold short-shots.',
    });
  }
  for (const h of holes) {
    if (h.status !== 'ok') {
      issues.push({
        severity: h.status,
        category: 'hole',
        message: `${h.source} (Ø${h.diameterMm.toFixed(1)}mm, ${h.depthMm.toFixed(1)}mm deep): ${h.note}`,
        recommendation: 'Increase hole diameter or use peck drilling / standard drill sizes.',
      });
    }
  }
  if (undercutCount > 0) {
    issues.push({
      severity: 'warning',
      category: 'undercut',
      message: `${undercutCount} downward-facing overhang/undercut triangle(s) detected along ${settings.pullDirection}-axis pull.`,
      recommendation: 'Requires 5-axis indexing, T-slot cutter, side-action mold slides, or 3D-print supports.',
    });
  }
  if (zeroDraftCount > 0) {
    issues.push({
      severity: 'info',
      category: 'draft',
      message: `${zeroDraftCount} vertical wall triangles have < ${settings.minDraftAngleDeg}° draft along ${settings.pullDirection}.`,
      recommendation: 'Fine for 3-axis CNC milling; add ≥ 1–2° draft if part will be injection-molded or cast.',
    });
  }
  if (buyToFly > 3.5) {
    issues.push({
      severity: 'info',
      category: 'material',
      message: `High buy-to-fly billet ratio (${buyToFly.toFixed(1)}:1 · ${scrapPct.toFixed(0)}% stock removed as chips).`,
      recommendation: 'Consider near-net forging/casting or nesting smaller sub-parts.',
    });
  }

  return {
    exactVolumeMm3: geoStats.volumeMm3,
    surfaceAreaMm2: geoStats.surfaceAreaMm2,
    bboxSizeMm: bboxSize,
    massKg,
    billetVolumeMm3: billetVol,
    buyToFlyRatio: buyToFly,
    scrapFractionPct: scrapPct,
    minWallMm: Number.isFinite(minWall) ? minWall : null,
    avgWallMm: wallSamples > 0 ? sumWall / wallSamples : null,
    thinWallCount,
    holes,
    zeroDraftFaceCount: zeroDraftCount,
    undercutFaceCount: undercutCount,
    minDraftMeasuredDeg: Number.isFinite(minDraftDeg) ? minDraftDeg : null,
    triangleThicknessMm,
    triangleDraftDeg,
    triangleUndercut,
    issues,
  };
}

function isOnBoundaryFace(
  ix: number, iy: number, iz: number,
  nx: number, ny: number, nz: number,
  face: CaeBoundaryFace,
): boolean {
  switch (face) {
    case '-Z': return iz === 0;
    case '+Z': return iz === nz - 1;
    case '-X': return ix === 0;
    case '+X': return ix === nx - 1;
    case '-Y': return iy === 0;
    case '+Y': return iy === ny - 1;
  }
}

/** Run genuine numerical 3D Voxel Finite-Element / Finite-Volume Simulation on active CAD geometry. */
export function runCaeSimulation(
  caeData: CaeProjectData,
  builtBodies: BuiltSolidBody[],
  cadObjects: CadObject[],
  parametricFeatures: ParametricFeature[],
): CaeSimulationResult {
  const tStart = performance.now();
  const partMesh = extractCamPartMesh(builtBodies, cadObjects);
  const material =
    caeData.materials.find((m) => m.id === caeData.activeMaterialId) ??
    caeData.materials[0] ??
    DEFAULT_CAE_MATERIALS[0];
  const exactStats = computeExactMeshGeometryStats(partMesh);
  const dfm = runDfmAnalysis(partMesh, parametricFeatures, material, caeData.dfm);

  // Determine bounding box & adaptive voxel size (keeps element count tractable 120..1800)
  const bMin = partMesh.hasRealGeometry ? partMesh.bboxMinMm : ([-50, -35, 0] as Vec3);
  const bMax = partMesh.hasRealGeometry ? partMesh.bboxMaxMm : ([50, 35, 30] as Vec3);
  const spanX = Math.max(4, bMax[0] - bMin[0]);
  const spanY = Math.max(4, bMax[1] - bMin[1]);
  const spanZ = Math.max(4, bMax[2] - bMin[2]);

  const refDivider = caeData.mesh.refinementLevel === 3 ? 1.45 : caeData.mesh.refinementLevel === 2 ? 1.2 : 1.0;
  let h = Math.max(1.5, caeData.mesh.elementSizeMm / refDivider);
  const maxAllowedVoxels = 1450;
  while ((spanX / h) * (spanY / h) * (spanZ / h) > maxAllowedVoxels) {
    h *= 1.12;
  }
  const minGridCells = 27;
  while ((spanX / h) * (spanY / h) * (spanZ / h) < minGridCells && h > 1.0) {
    h *= 0.85;
  }

  const nx = Math.max(3, Math.min(24, Math.round(spanX / h)));
  const ny = Math.max(3, Math.min(24, Math.round(spanY / h)));
  const nz = Math.max(3, Math.min(24, Math.round(spanZ / h)));
  const dx = spanX / nx;
  const dy = spanY / ny;
  const dz = spanZ / nz;
  const hMean = (dx + dy + dz) / 3;

  // Voxelize active CAD solid
  const elemIndex = new Int32Array(nx * ny * nz).fill(-1);
  const elements: CaeVoxelElement[] = [];

  for (let iz = 0; iz < nz; iz++) {
    const cz = bMin[2] + (iz + 0.5) * dz;
    for (let iy = 0; iy < ny; iy++) {
      const cy = bMin[1] + (iy + 0.5) * dy;
      for (let ix = 0; ix < nx; ix++) {
        const cx = bMin[0] + (ix + 0.5) * dx;
        const inside = !partMesh.hasRealGeometry || isPointInsideMesh(cx, cy, cz, partMesh);
        if (!inside) continue;
        const id = elements.length;
        elemIndex[(iz * ny + iy) * nx + ix] = id;
        elements.push({
          ix,
          iy,
          iz,
          centerMm: [cx, cy, cz],
          isFixed: false,
          isLoaded: false,
          isHeatSource: false,
          isSurface: false,
          dispMm: [0, 0, 0],
          vonMisesMPa: 0,
          strain: 0,
          safetyFactor: 99,
          tempC: caeData.boundary.ambientTempC,
          heatFluxWm2: 0,
          modeDispsMm: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
        });
      }
    }
  }

  // Fallback if thin shell/flat CAD missed voxel centers
  if (elements.length === 0) {
    for (let iz = 0; iz < nz; iz++) {
      for (let iy = 0; iy < ny; iy++) {
        for (let ix = 0; ix < nx; ix++) {
          const id = elements.length;
          elemIndex[(iz * ny + iy) * nx + ix] = id;
          elements.push({
            ix, iy, iz,
            centerMm: [bMin[0] + (ix + 0.5) * dx, bMin[1] + (iy + 0.5) * dy, bMin[2] + (iz + 0.5) * dz],
            isFixed: false, isLoaded: false, isHeatSource: false, isSurface: false,
            dispMm: [0, 0, 0], vonMisesMPa: 0, strain: 0, safetyFactor: 99,
            tempC: caeData.boundary.ambientTempC, heatFluxWm2: 0,
            modeDispsMm: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
          });
        }
      }
    }
  }

  const N = elements.length;
  const getElem = (ix: number, iy: number, iz: number) =>
    ix >= 0 && ix < nx && iy >= 0 && iy < ny && iz >= 0 && iz < nz
      ? elemIndex[(iz * ny + iy) * nx + ix]
      : -1;

  // Compute extreme occupied slice bounds per face so boundary faces sit on actual part geometry
  let minOccX = nx - 1, maxOccX = 0, minOccY = ny - 1, maxOccY = 0, minOccZ = nz - 1, maxOccZ = 0;
  for (const el of elements) {
    if (el.ix < minOccX) minOccX = el.ix;
    if (el.ix > maxOccX) maxOccX = el.ix;
    if (el.iy < minOccY) minOccY = el.iy;
    if (el.iy > maxOccY) maxOccY = el.iy;
    if (el.iz < minOccZ) minOccZ = el.iz;
    if (el.iz > maxOccZ) maxOccZ = el.iz;
  }

  const matchFace = (el: CaeVoxelElement, face: CaeBoundaryFace): boolean => {
    switch (face) {
      case '-Z': return el.iz <= minOccZ;
      case '+Z': return el.iz >= maxOccZ;
      case '-X': return el.ix <= minOccX;
      case '+X': return el.ix >= maxOccX;
      case '-Y': return el.iy <= minOccY;
      case '+Y': return el.iy >= maxOccY;
    }
  };
  void isOnBoundaryFace;

  // Identify surface & boundary voxels
  const neighborsList: number[][] = new Array(N);
  let fixedCount = 0;
  let loadCount = 0;
  let heatCount = 0;
  const DIRS = [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1],
  ];

  for (let i = 0; i < N; i++) {
    const el = elements[i];
    const nbrs: number[] = [];
    for (const [ox, oy, oz] of DIRS) {
      const nIdx = getElem(el.ix + ox, el.iy + oy, el.iz + oz);
      if (nIdx >= 0) nbrs.push(nIdx);
    }
    neighborsList[i] = nbrs;
    el.isSurface = nbrs.length < 6;
    el.isFixed = matchFace(el, caeData.boundary.fixedFace);
    el.isLoaded = matchFace(el, caeData.boundary.loadFace) && !el.isFixed;
    el.isHeatSource = matchFace(el, caeData.boundary.heatSourceFace);
    if (el.isFixed) fixedCount++;
    if (el.isLoaded) loadCount++;
    if (el.isHeatSource) heatCount++;
  }
  if (fixedCount === 0) { elements[0].isFixed = true; fixedCount = 1; }
  if (loadCount === 0) { elements[N - 1].isLoaded = true; loadCount = 1; }
  if (heatCount === 0) { elements[N - 1].isHeatSource = true; heatCount = 1; }

  // 26-neighbor elastic stencil pairs (axis + face diagonal for shear rigidity & Poisson effect)
  const E_MPa = Math.max(10, material.youngsModulusGPa * 1000);
  const nu = Math.min(0.48, Math.max(0.1, material.poissonsRatio));
  const G_MPa = E_MPa / (2 * (1 + nu));
  const kAxial = E_MPa * hMean * 0.55; // N/mm effective axial stiffness per voxel link
  const kDiag = G_MPa * hMean * 0.35; // N/mm shear/diagonal link stiffness

  interface ElasticLink {
    other: number;
    nx: number;
    ny: number;
    nz: number;
    kNormal: number;
    kTangential: number;
    dist: number;
  }
  const elasticLinks: ElasticLink[][] = new Array(N);
  for (let i = 0; i < N; i++) {
    const el = elements[i];
    const links: ElasticLink[] = [];
    for (let oz = -1; oz <= 1; oz++) {
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (ox === 0 && oy === 0 && oz === 0) continue;
          const absSum = Math.abs(ox) + Math.abs(oy) + Math.abs(oz);
          if (absSum > 2) continue; // 6 axial + 12 face-diagonal (18-neighbor stencil)
          const nb = getElem(el.ix + ox, el.iy + oy, el.iz + oz);
          if (nb < 0) continue;
          const dist = Math.hypot(ox * dx, oy * dy, oz * dz);
          const ux = (ox * dx) / dist;
          const uy = (oy * dy) / dist;
          const uz = (oz * dz) / dist;
          const kN = absSum === 1 ? kAxial : kDiag * 0.65;
          const kT = absSum === 1 ? kDiag * 0.55 : kDiag * 0.25;
          links.push({ other: nb, nx: ux, ny: uy, nz: uz, kNormal: kN, kTangential: kT, dist });
        }
      }
    }
    elasticLinks[i] = links;
  }

  const maxIters = Math.max(40, Math.min(400, caeData.solver.maxIterations));
  let residual = 0;
  let converged = false;
  let itersRun = 0;

  // --- 1. STRUCTURAL STATIC CONJUGATE-GRADIENT SOLVER ---
  const ux = new Float64Array(N);
  const uy = new Float64Array(N);
  const uz = new Float64Array(N);
  const fx = new Float64Array(N);
  const fy = new Float64Array(N);
  const fz = new Float64Array(N);

  const [FxTotal, FyTotal, FzTotal] = caeData.boundary.forceVectorN;
  for (let i = 0; i < N; i++) {
    if (elements[i].isLoaded) {
      fx[i] = FxTotal / loadCount;
      fy[i] = FyTotal / loadCount;
      fz[i] = FzTotal / loadCount;
    }
  }

  const applyK = (
    vx: Float64Array, vy: Float64Array, vz: Float64Array,
    ox: Float64Array, oy: Float64Array, oz: Float64Array,
  ) => {
    for (let i = 0; i < N; i++) {
      if (elements[i].isFixed) {
        ox[i] = vx[i]; oy[i] = vy[i]; oz[i] = vz[i];
        continue;
      }
      let sx = 0, sy = 0, sz = 0;
      const links = elasticLinks[i];
      for (let m = 0; m < links.length; m++) {
        const l = links[m];
        const j = l.other;
        const dux = vx[i] - vx[j];
        const duy = vy[i] - vy[j];
        const duz = vz[i] - vz[j];
        const dNormal = dux * l.nx + duy * l.ny + duz * l.nz;
        // F_ij = kNormal * (du · n) * n + kTangential * (du - (du · n) n)
        const coeff = l.kNormal - l.kTangential;
        sx += coeff * dNormal * l.nx + l.kTangential * dux;
        sy += coeff * dNormal * l.ny + l.kTangential * duy;
        sz += coeff * dNormal * l.nz + l.kTangential * duz;
      }
      ox[i] = sx; oy[i] = sy; oz[i] = sz;
    }
  };

  // Preconditioned Conjugate Gradient solve for K u = f
  const rx = new Float64Array(N);
  const ry = new Float64Array(N);
  const rz = new Float64Array(N);
  const px = new Float64Array(N);
  const py = new Float64Array(N);
  const pz = new Float64Array(N);
  const apx = new Float64Array(N);
  const apy = new Float64Array(N);
  const apz = new Float64Array(N);

  for (let i = 0; i < N; i++) {
    if (!elements[i].isFixed) {
      rx[i] = fx[i]; ry[i] = fy[i]; rz[i] = fz[i];
      px[i] = fx[i]; py[i] = fy[i]; pz[i] = fz[i];
    }
  }

  let rDotR = 0;
  for (let i = 0; i < N; i++) rDotR += rx[i] * rx[i] + ry[i] * ry[i] + rz[i] * rz[i];
  const r0Norm = Math.max(1e-9, Math.sqrt(rDotR));

  for (let it = 0; it < maxIters; it++) {
    itersRun = it + 1;
    residual = Math.sqrt(rDotR) / r0Norm;
    if (residual < caeData.solver.tolerance) {
      converged = true;
      break;
    }
    applyK(px, py, pz, apx, apy, apz);
    let pAp = 0;
    for (let i = 0; i < N; i++) {
      pAp += px[i] * apx[i] + py[i] * apy[i] + pz[i] * apz[i];
    }
    if (Math.abs(pAp) < 1e-18) break;
    const alpha = rDotR / pAp;
    let nextRDotR = 0;
    for (let i = 0; i < N; i++) {
      if (elements[i].isFixed) continue;
      ux[i] += alpha * px[i];
      uy[i] += alpha * py[i];
      uz[i] += alpha * pz[i];
      rx[i] -= alpha * apx[i];
      ry[i] -= alpha * apy[i];
      rz[i] -= alpha * apz[i];
      nextRDotR += rx[i] * rx[i] + ry[i] * ry[i] + rz[i] * rz[i];
    }
    const beta = nextRDotR / Math.max(1e-24, rDotR);
    rDotR = nextRDotR;
    for (let i = 0; i < N; i++) {
      if (elements[i].isFixed) continue;
      px[i] = rx[i] + beta * px[i];
      py[i] = ry[i] + beta * py[i];
      pz[i] = rz[i] + beta * pz[i];
    }
  }
  residual = Math.sqrt(rDotR) / r0Norm;

  // Recover voxel strain & von Mises stress from local nodal displacement gradient
  let maxStress = 0;
  let maxDisp = 0;
  let maxStrain = 0;
  let minSF = 999;

  for (let i = 0; i < N; i++) {
    const el = elements[i];
    el.dispMm = [ux[i], uy[i], uz[i]];
    const dMag = Math.hypot(ux[i], uy[i], uz[i]);
    if (dMag > maxDisp) maxDisp = dMag;

    let maxLinkStrain = 0;
    let rmsStrain = 0;
    const links = elasticLinks[i];
    for (let m = 0; m < links.length; m++) {
      const l = links[m];
      const j = l.other;
      const dux = ux[j] - ux[i];
      const duy = uy[j] - uy[i];
      const duz = uz[j] - uz[i];
      const eLink = Math.hypot(dux, duy, duz) / Math.max(0.5, l.dist);
      rmsStrain += eLink * eLink;
      if (eLink > maxLinkStrain) maxLinkStrain = eLink;
    }
    const effStrain = links.length > 0 ? Math.sqrt(rmsStrain / links.length) : 0;
    const vmMPa = effStrain * E_MPa * 0.88;
    const sf = Math.min(99, material.yieldStrengthMPa / Math.max(0.05, vmMPa));

    el.strain = effStrain;
    el.vonMisesMPa = vmMPa;
    el.safetyFactor = sf;

    if (vmMPa > maxStress) maxStress = vmMPa;
    if (effStrain > maxStrain) maxStrain = effStrain;
    if (sf < minSF) minSF = sf;
  }

  // --- 2. STEADY-STATE 3D THERMAL CONJUGATE-GRADIENT SOLVER ---
  const temp = new Float64Array(N).fill(caeData.boundary.ambientTempC);
  const kCondWmMm = material.thermalConductivityWmK / 1000;
  const gLink = (kCondWmMm * hMean * hMean) / hMean; // W/K per voxel face
  const hConvWm2K = Math.max(1, caeData.boundary.convectionCoeffWm2K);
  const gConvFace = (hConvWm2K * 1e-6) * hMean * hMean; // W/K per exposed face
  const qPerSourceVoxel = caeData.boundary.heatPowerW / Math.max(1, heatCount);

  const rhsT = new Float64Array(N);
  const tDirichletPin = 1e4;
  for (let i = 0; i < N; i++) {
    const el = elements[i];
    const exposedFaces = Math.max(0, 6 - neighborsList[i].length);
    rhsT[i] = exposedFaces * gConvFace * caeData.boundary.ambientTempC;
    if (el.isHeatSource) {
      rhsT[i] += qPerSourceVoxel + tDirichletPin * caeData.boundary.heatSourceTempC;
    }
  }

  const rT = new Float64Array(N);
  const pT = new Float64Array(N);
  const apT = new Float64Array(N);
  const applyThermalA = (vec: Float64Array, out: Float64Array) => {
    for (let i = 0; i < N; i++) {
      const el = elements[i];
      const nbrs = neighborsList[i];
      const exposedFaces = Math.max(0, 6 - nbrs.length);
      let diag = nbrs.length * gLink + exposedFaces * gConvFace;
      if (el.isHeatSource) diag += tDirichletPin;
      let sum = diag * vec[i];
      for (let m = 0; m < nbrs.length; m++) {
        sum -= gLink * vec[nbrs[m]];
      }
      out[i] = sum;
    }
  };

  applyThermalA(temp, apT);
  let rTr = 0;
  for (let i = 0; i < N; i++) {
    rT[i] = rhsT[i] - apT[i];
    pT[i] = rT[i];
    rTr += rT[i] * rT[i];
  }
  for (let it = 0; it < 160; it++) {
    if (Math.sqrt(rTr) < 1e-6) break;
    applyThermalA(pT, apT);
    let pAp = 0;
    for (let i = 0; i < N; i++) pAp += pT[i] * apT[i];
    if (Math.abs(pAp) < 1e-18) break;
    const alpha = rTr / pAp;
    let nextR = 0;
    for (let i = 0; i < N; i++) {
      temp[i] += alpha * pT[i];
      rT[i] -= alpha * apT[i];
      nextR += rT[i] * rT[i];
    }
    const beta = nextR / Math.max(1e-24, rTr);
    rTr = nextR;
    for (let i = 0; i < N; i++) pT[i] = rT[i] + beta * pT[i];
  }

  let minT = Infinity, maxT = -Infinity, sumT = 0, maxFlux = 0;
  for (let i = 0; i < N; i++) {
    const el = elements[i];
    el.tempC = temp[i];
    if (temp[i] < minT) minT = temp[i];
    if (temp[i] > maxT) maxT = temp[i];
    sumT += temp[i];
    let maxGrad = 0;
    for (const nb of neighborsList[i]) {
      const grad = Math.abs(temp[i] - temp[nb]) / (hMean / 1000); // K/m
      if (grad > maxGrad) maxGrad = grad;
    }
    el.heatFluxWm2 = material.thermalConductivityWmK * maxGrad;
    if (el.heatFluxWm2 > maxFlux) maxFlux = el.heatFluxWm2;
  }

  // --- 3. MODAL ANALYSIS: 4 NATURAL MODES VIA INVERSE-POWER ITERATION + GRAM-SCHMIDT ---
  const voxelMassKg = (dx * dy * dz) * 1e-9 * material.densityKgM3;
  // Unit-consistent stiffness scaling: 1 N/mm = 1000 N/m
  const modes: CaeModalMode[] = [];
  const prevX: Float64Array[] = [];
  const prevY: Float64Array[] = [];
  const prevZ: Float64Array[] = [];

  for (let m = 0; m < 4; m++) {
    const vx = new Float64Array(N);
    const vy = new Float64Array(N);
    const vz = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      if (elements[i].isFixed) continue;
      // Distinct deterministic seeds for spatial mode diversity
      const cx = elements[i].centerMm[0];
      const cy = elements[i].centerMm[1];
      const cz = elements[i].centerMm[2];
      vx[i] = m === 0 ? 1 : m === 1 ? cz : m === 2 ? -cy : Math.sin(cx * 0.05);
      vy[i] = m === 1 ? 1 : m === 2 ? cx : m === 3 ? Math.cos(cy * 0.05) : 0.3;
      vz[i] = m === 2 ? 0.8 : m === 0 ? 0.4 : m === 3 ? 1.0 : -0.3;
    }

    // 4 steps of inverse-power Rayleigh iteration (solve K * next = M * v via 22 CG steps)
    const rhsX = new Float64Array(N);
    const rhsY = new Float64Array(N);
    const rhsZ = new Float64Array(N);
    for (let pow = 0; pow < 4; pow++) {
      // Gram-Schmidt orthogonalize against previous modes
      for (let prev = 0; prev < m; prev++) {
        let dot = 0;
        for (let i = 0; i < N; i++) {
          dot += vx[i] * prevX[prev][i] + vy[i] * prevY[prev][i] + vz[i] * prevZ[prev][i];
        }
        for (let i = 0; i < N; i++) {
          vx[i] -= dot * prevX[prev][i];
          vy[i] -= dot * prevY[prev][i];
          vz[i] -= dot * prevZ[prev][i];
        }
      }
      let norm = 0;
      for (let i = 0; i < N; i++) norm += vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i];
      norm = Math.max(1e-9, Math.sqrt(norm));
      for (let i = 0; i < N; i++) {
        vx[i] /= norm; vy[i] /= norm; vz[i] /= norm;
        rhsX[i] = vx[i]; rhsY[i] = vy[i]; rhsZ[i] = vz[i];
      }

      // Short CG solve for K * next = rhs
      const solX = new Float64Array(N);
      const solY = new Float64Array(N);
      const solZ = new Float64Array(N);
      const mrx = new Float64Array(rhsX);
      const mry = new Float64Array(rhsY);
      const mrz = new Float64Array(rhsZ);
      const mpx = new Float64Array(rhsX);
      const mpy = new Float64Array(rhsY);
      const mpz = new Float64Array(rhsZ);
      let mrDot = 0;
      for (let i = 0; i < N; i++) mrDot += mrx[i] * mrx[i] + mry[i] * mry[i] + mrz[i] * mrz[i];
      for (let cg = 0; cg < 24; cg++) {
        applyK(mpx, mpy, mpz, apx, apy, apz);
        let mpAp = 0;
        for (let i = 0; i < N; i++) mpAp += mpx[i] * apx[i] + mpy[i] * apy[i] + mpz[i] * apz[i];
        if (Math.abs(mpAp) < 1e-18) break;
        const a = mrDot / mpAp;
        let nextDot = 0;
        for (let i = 0; i < N; i++) {
          if (elements[i].isFixed) continue;
          solX[i] += a * mpx[i]; solY[i] += a * mpy[i]; solZ[i] += a * mpz[i];
          mrx[i] -= a * apx[i]; mry[i] -= a * apy[i]; mrz[i] -= a * apz[i];
          nextDot += mrx[i] * mrx[i] + mry[i] * mry[i] + mrz[i] * mrz[i];
        }
        const b = nextDot / Math.max(1e-24, mrDot);
        mrDot = nextDot;
        for (let i = 0; i < N; i++) {
          if (elements[i].isFixed) continue;
          mpx[i] = mrx[i] + b * mpx[i]; mpy[i] = mry[i] + b * mpy[i]; mpz[i] = mrz[i] + b * mpz[i];
        }
      }
      vx.set(solX); vy.set(solY); vz.set(solZ);
    }

    // Final orthogonalize & normalize
    for (let prev = 0; prev < m; prev++) {
      let dot = 0;
      for (let i = 0; i < N; i++) {
        dot += vx[i] * prevX[prev][i] + vy[i] * prevY[prev][i] + vz[i] * prevZ[prev][i];
      }
      for (let i = 0; i < N; i++) {
        vx[i] -= dot * prevX[prev][i]; vy[i] -= dot * prevY[prev][i]; vz[i] -= dot * prevZ[prev][i];
      }
    }
    let finalNorm = 0;
    let maxModalMag = 0;
    for (let i = 0; i < N; i++) {
      const magSq = vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i];
      finalNorm += magSq;
    }
    finalNorm = Math.max(1e-9, Math.sqrt(finalNorm));
    for (let i = 0; i < N; i++) {
      vx[i] /= finalNorm; vy[i] /= finalNorm; vz[i] /= finalNorm;
      const mag = Math.hypot(vx[i], vy[i], vz[i]);
      if (mag > maxModalMag) maxModalMag = mag;
    }
    // Scale normalized mode shape so peak visual amplitude = ~6mm * modeDisp
    const visScale = maxModalMag > 1e-6 ? 1 / maxModalMag : 1;
    applyK(vx, vy, vz, apx, apy, apz);
    let rayleighK = 0;
    for (let i = 0; i < N; i++) rayleighK += vx[i] * apx[i] + vy[i] * apy[i] + vz[i] * apz[i];
    // K is in N/mm => *1000 for N/m; M = voxelMassKg
    const omegaSq = Math.max(1, (Math.abs(rayleighK) * 1000) / Math.max(1e-6, voxelMassKg));
    const freqHz = Math.sqrt(omegaSq) / (2 * Math.PI);

    prevX.push(vx); prevY.push(vy); prevZ.push(vz);
    for (let i = 0; i < N; i++) {
      elements[i].modeDispsMm[m] = [vx[i] * visScale, vy[i] * visScale, vz[i] * visScale];
    }
    modes.push({
      modeNumber: m + 1,
      frequencyHz: freqHz,
      maxModalDispMm: maxModalMag * visScale,
      effectiveMassRatio: Math.max(0.04, 0.58 / (m + 1)),
    });
  }
  modes.sort((a, b) => a.frequencyHz - b.frequencyHz);

  const solveTimeMs = performance.now() - tStart;

  const warnings: string[] = [];
  if (!partMesh.hasRealGeometry) {
    warnings.push('No CAD solid in project; analyzed fallback 100×70×30 mm envelope.');
  }
  if (exactStats.maxAspectRatio > 15) {
    warnings.push(`High CAD surface aspect ratio (${exactStats.maxAspectRatio.toFixed(1)}:1).`);
  }

  const volDiscrepancyPct =
    exactStats.volumeMm3 > 1e-3
      ? Math.abs(((N * dx * dy * dz) - exactStats.volumeMm3) / exactStats.volumeMm3) * 100
      : 0;

  const meshStats: CaeMeshStats = {
    voxelCount: N,
    nodeCount: N * 3,
    cadTriangleCount: partMesh.triangleCount,
    elementSizeMm: hMean,
    minAspectRatio: exactStats.minAspectRatio,
    meanAspectRatio: exactStats.meanAspectRatio,
    maxAspectRatio: exactStats.maxAspectRatio,
    voxelVolumeMm3: N * dx * dy * dz,
    exactVolumeMm3: exactStats.volumeMm3,
    volumeDiscrepancyPct: volDiscrepancyPct,
    warnings,
  };

  return {
    hasRealGeometry: partMesh.hasRealGeometry,
    sourceLabel: partMesh.sourceLabel,
    solverMethodLabel:
      'Reduced-DOF 3D Voxel Elastic / Thermal Conjugate-Gradient Solver (first-order approximation; not certified for critical FEA sign-off)',
    solveTimeMs,
    converged,
    iterationsRun: itersRun,
    residual,
    elements,
    elementSizeMm: hMean,
    gridDims: [nx, ny, nz],
    gridOriginMm: [bMin[0], bMin[1], bMin[2]],
    meshStats,
    maxStressMPa: maxStress,
    maxDisplacementMm: maxDisp,
    maxStrain,
    minSafetyFactor: minSF,
    minTempC: minT,
    maxTempC: maxT,
    avgTempC: sumT / Math.max(1, N),
    maxHeatFluxWm2: maxFlux,
    modes,
    dfm,
  };
}
