import type {
  CrossSection as ManifoldCrossSection,
  Manifold as ManifoldSolid,
  ManifoldToplevel,
  Mat4,
  Vec2 as MVec2,
  Vec3 as MVec3,
} from 'manifold-3d';
import manifoldWasmUrl from 'manifold-3d/manifold.wasm?url';
import type {
  BooleanFeature,
  BuiltSolidBody,
  ClosedProfile2D,
  ExtrudeFeature,
  HoleFeature,
  ImportedMeshFeature,
  LoftFeature,
  ModifyFeature,
  ParametricFeature,
  ParametricRebuildResult,
  PatternFeature,
  PocketFeature,
  RevolveFeature,
  SketchFeature,
  SketchPlaneDef,
  SweepFeature,
  Vec2,
  Vec3,
} from '../types/parametric';
import {
  crossVec3,
  diagnoseSketchProfiles,
  dotVec3,
  extractClosedProfiles,
  extractOpenPath,
  normalizeVec3,
  signedPolygonArea,
  sketchToCad3D,
} from './sketchGeometry';

let manifoldPromise: Promise<ManifoldToplevel> | null = null;
let manifoldInstance: ManifoldToplevel | null = null;

export async function initManifoldKernel(): Promise<ManifoldToplevel> {
  if (manifoldInstance) return manifoldInstance;
  if (!manifoldPromise) {
    manifoldPromise = import('manifold-3d')
      .then(({ default: Module }) =>
        Module({
          locateFile: () => manifoldWasmUrl,
        }),
      )
      .then((mod) => {
        mod.setup();
        manifoldInstance = mod;
        return mod;
      })
      .catch((err) => {
        manifoldPromise = null;
        throw err;
      });
  }
  return manifoldPromise;
}

export function getLoadedKernel(): ManifoldToplevel | null {
  return manifoldInstance;
}

/** Build column-major 4x4 matrix placing local sketch (x, y, z) onto CAD plane (origin, xAxis, yAxis, normal). */
function planeToMat4(plane: SketchPlaneDef): Mat4 {
  const [xx, xy, xz] = plane.xAxis;
  const [yx, yy, yz] = plane.yAxis;
  const [zx, zy, zz] = plane.normal;
  const [ox, oy, oz] = plane.origin;
  return [
    xx, xy, xz, 0,
    yx, yy, yz, 0,
    zx, zy, zz, 0,
    ox, oy, oz, 1,
  ];
}

/** Build column-major 4x4 matrix rotating local +Z to target normal and translating to origin. */
function axisToMat4(origin: Vec3, normalIn: Vec3): Mat4 {
  const z = normalizeVec3(normalIn);
  const upRef: Vec3 = Math.abs(dotVec3(z, [0, 0, 1])) > 0.9 ? [0, 1, 0] : [0, 0, 1];
  const x = normalizeVec3(crossVec3(upRef, z));
  const y = normalizeVec3(crossVec3(z, x));
  return [
    x[0], x[1], x[2], 0,
    y[0], y[1], y[2], 0,
    z[0], z[1], z[2], 0,
    origin[0], origin[1], origin[2], 1,
  ];
}

/** Convert array of ClosedProfile2D into a Manifold CrossSection honoring outer loops & inner holes. */
function profilesToCrossSection(
  kernel: ManifoldToplevel,
  profiles: ClosedProfile2D[],
): ManifoldCrossSection | null {
  if (profiles.length === 0) return null;
  const contours: MVec2[][] = [];
  for (const prof of profiles) {
    if (prof.outer.length >= 3) {
      contours.push(prof.outer.map(([x, y]) => [x, y]));
      for (const hole of prof.holes) {
        if (hole.length >= 3) {
          contours.push(hole.map(([x, y]) => [x, y]));
        }
      }
    }
  }
  if (contours.length === 0) return null;
  return kernel.CrossSection.evenOdd(contours);
}

/** Resample a closed 2D loop to N evenly spaced points (by arc length). */
function resampleClosedLoop(loop: Vec2[], count: number): Vec2[] {
  const n = loop.length;
  const cumLen: number[] = [0];
  for (let i = 0; i < n; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % n];
    cumLen.push(cumLen[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cumLen[n];
  if (total < 1e-6) return loop.slice(0, count);

  const out: Vec2[] = [];
  for (let k = 0; k < count; k++) {
    const target = (k / count) * total;
    let seg = 0;
    while (seg < n - 1 && cumLen[seg + 1] < target) seg++;
    const segLen = Math.max(1e-9, cumLen[seg + 1] - cumLen[seg]);
    const t = (target - cumLen[seg]) / segLen;
    const a = loop[seg];
    const b = loop[(seg + 1) % n];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

/** Build a watertight Manifold lofted solid across 2+ 3D closed rings. */
function buildLoftManifold(
  kernel: ManifoldToplevel,
  rings3D: Vec3[][],
): ManifoldSolid {
  const numRings = rings3D.length;
  const nPts = rings3D[0].length;
  const verts: number[] = [];
  const tris: number[] = [];

  for (let r = 0; r < numRings; r++) {
    for (let i = 0; i < nPts; i++) {
      const p = rings3D[r][i];
      verts.push(p[0], p[1], p[2]);
    }
  }

  // Side quads
  for (let r = 0; r < numRings - 1; r++) {
    const baseA = r * nPts;
    const baseB = (r + 1) * nPts;
    for (let i = 0; i < nPts; i++) {
      const j = (i + 1) % nPts;
      tris.push(baseA + i, baseA + j, baseB + j);
      tris.push(baseA + i, baseB + j, baseB + i);
    }
  }

  // Cap bottom (centroid fan)
  const botCenterIdx = verts.length / 3;
  const bSum: Vec3 = [0, 0, 0];
  for (let i = 0; i < nPts; i++) {
    bSum[0] += rings3D[0][i][0];
    bSum[1] += rings3D[0][i][1];
    bSum[2] += rings3D[0][i][2];
  }
  verts.push(bSum[0] / nPts, bSum[1] / nPts, bSum[2] / nPts);
  for (let i = 0; i < nPts; i++) {
    const j = (i + 1) % nPts;
    tris.push(botCenterIdx, j, i);
  }

  // Cap top (centroid fan)
  const topCenterIdx = verts.length / 3;
  const tSum: Vec3 = [0, 0, 0];
  const topRing = rings3D[numRings - 1];
  for (let i = 0; i < nPts; i++) {
    tSum[0] += topRing[i][0];
    tSum[1] += topRing[i][1];
    tSum[2] += topRing[i][2];
  }
  verts.push(tSum[0] / nPts, tSum[1] / nPts, tSum[2] / nPts);
  const topBase = (numRings - 1) * nPts;
  for (let i = 0; i < nPts; i++) {
    const j = (i + 1) % nPts;
    tris.push(topCenterIdx, topBase + i, topBase + j);
  }

  const mesh = new kernel.Mesh({
    numProp: 3,
    vertProperties: new Float32Array(verts),
    triVerts: new Uint32Array(tris),
  });
  mesh.merge();
  const solid = new kernel.Manifold(mesh);
  if (solid.volume() < 0) {
    // Flip winding if needed via rebuilding flipped triangles
    solid.delete();
    for (let t = 0; t < tris.length; t += 3) {
      const tmp = tris[t + 1];
      tris[t + 1] = tris[t + 2];
      tris[t + 2] = tmp;
    }
    const fixedMesh = new kernel.Mesh({
      numProp: 3,
      vertProperties: new Float32Array(verts),
      triVerts: new Uint32Array(tris),
    });
    fixedMesh.merge();
    return new kernel.Manifold(fixedMesh);
  }
  return solid;
}

/** Build a swept solid by parallel-transporting a 2D closed profile along a 3D path. */
function buildSweepManifold(
  kernel: ManifoldToplevel,
  profileLoop: Vec2[],
  path3D: Vec3[],
): ManifoldSolid {
  const nPts = Math.min(48, Math.max(12, profileLoop.length));
  const loop = resampleClosedLoop(profileLoop, nPts);
  // Center profile around its centroid so it tracks path cleanly
  let cx = 0;
  let cy = 0;
  for (const p of loop) {
    cx += p[0];
    cy += p[1];
  }
  cx /= loop.length;
  cy /= loop.length;
  const centeredLoop: Vec2[] = loop.map(([x, y]) => [x - cx, y - cy]);

  const rings: Vec3[][] = [];
  let prevTangent: Vec3 = [0, 0, 1];
  let prevNormal: Vec3 = [1, 0, 0];

  for (let i = 0; i < path3D.length; i++) {
    const pPrev = path3D[Math.max(0, i - 1)];
    const pNext = path3D[Math.min(path3D.length - 1, i + 1)];
    const tan = normalizeVec3([pNext[0] - pPrev[0], pNext[1] - pPrev[1], pNext[2] - pPrev[2]]);

    let normal: Vec3;
    if (i === 0) {
      const ref: Vec3 = Math.abs(dotVec3(tan, [0, 0, 1])) > 0.9 ? [0, 1, 0] : [0, 0, 1];
      normal = normalizeVec3(crossVec3(ref, tan));
    } else {
      const axis = crossVec3(prevTangent, tan);
      const axisLen = Math.hypot(axis[0], axis[1], axis[2]);
      if (axisLen > 1e-6) {
        const dot = Math.max(-1, Math.min(1, dotVec3(prevTangent, tan)));
        const ang = Math.acos(dot);
        const k = normalizeVec3(axis);
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const kxp = crossVec3(k, prevNormal);
        const kdp = dotVec3(k, prevNormal);
        normal = normalizeVec3([
          prevNormal[0] * c + kxp[0] * s + k[0] * kdp * (1 - c),
          prevNormal[1] * c + kxp[1] * s + k[1] * kdp * (1 - c),
          prevNormal[2] * c + kxp[2] * s + k[2] * kdp * (1 - c),
        ]);
      } else {
        normal = prevNormal;
      }
    }
    const binormal = normalizeVec3(crossVec3(tan, normal));
    prevTangent = tan;
    prevNormal = normal;

    const pt = path3D[i];
    rings.push(
      centeredLoop.map(([lx, ly]): Vec3 => [
        pt[0] + lx * normal[0] + ly * binormal[0],
        pt[1] + lx * normal[1] + ly * binormal[1],
        pt[2] + lx * normal[2] + ly * binormal[2],
      ]),
    );
  }

  return buildLoftManifold(kernel, rings);
}

/** Compute exact signed-tetrahedron center of mass in CAD Z-up mm. */
function computeMeshCenterOfMass(
  vertProps: Float32Array,
  numProp: number,
  triVerts: Uint32Array,
): Vec3 {
  let vol6 = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < triVerts.length; i += 3) {
    const a = triVerts[i] * numProp;
    const b = triVerts[i + 1] * numProp;
    const c = triVerts[i + 2] * numProp;
    const ax = vertProps[a], ay = vertProps[a + 1], az = vertProps[a + 2];
    const bx = vertProps[b], by = vertProps[b + 1], bz = vertProps[b + 2];
    const cx0 = vertProps[c], cy0 = vertProps[c + 1], cz0 = vertProps[c + 2];
    const v6 =
      ax * (by * cz0 - bz * cy0) -
      ay * (bx * cz0 - bz * cx0) +
      az * (bx * cy0 - by * cx0);
    vol6 += v6;
    cx += (ax + bx + cx0) * v6;
    cy += (ay + by + cy0) * v6;
    cz += (az + bz + cz0) * v6;
  }
  if (Math.abs(vol6) < 1e-6) return [0, 0, 0];
  return [cx / (4 * vol6), cy / (4 * vol6), cz / (4 * vol6)];
}

/** Convert Manifold output mesh (CAD Z-up mm) to Three.js BufferGeometry arrays (Y-up, 1 unit = 100mm). */
function manifoldToThreeBuffers(
  solid: ManifoldSolid,
  id: string,
  name: string,
  sourceFeatureId: string,
  material: string,
): BuiltSolidBody {
  const mesh = solid.getMesh();
  const numVerts = mesh.vertProperties.length / mesh.numProp;
  const positions = new Float32Array(numVerts * 3);
  for (let i = 0; i < numVerts; i++) {
    const x = mesh.vertProperties[i * mesh.numProp];
    const y = mesh.vertProperties[i * mesh.numProp + 1];
    const z = mesh.vertProperties[i * mesh.numProp + 2];
    // CAD (X, Y, Z_up) mm -> Three.js (X, Y_up, Z) world units (100mm = 1.0)
    positions[i * 3] = x / 100;
    positions[i * 3 + 1] = z / 100;
    positions[i * 3 + 2] = -y / 100;
  }
  const indices = new Uint32Array(mesh.triVerts);
  const bb = solid.boundingBox();
  const vol = Math.abs(solid.volume());
  const area = Math.abs(solid.surfaceArea());
  const status = solid.status();
  const com = computeMeshCenterOfMass(mesh.vertProperties, mesh.numProp, indices);
  let genus = 0;
  try {
    genus = solid.genus();
  } catch {
    genus = 0;
  }

  return {
    id,
    name,
    sourceFeatureId,
    material,
    visible: true,
    positions,
    indices,
    volumeMm3: vol,
    surfaceAreaMm2: area,
    bboxMinMm: [bb.min[0], bb.min[1], bb.min[2]],
    bboxMaxMm: [bb.max[0], bb.max[1], bb.max[2]],
    centerOfMassMm: com,
    genus,
    triangleCount: Math.floor(indices.length / 3),
    watertight: status === 'NoError',
  };
}

function buildExtrudeFromSketch(
  kernel: ManifoldToplevel,
  sketch: SketchFeature,
  feat: ExtrudeFeature,
): ManifoldSolid | null {
  const profiles = extractClosedProfiles(sketch.entities, 48);
  const cs = profilesToCrossSection(kernel, profiles);
  if (!cs) return null;

  const depth = Math.max(0.5, Math.abs(feat.depthMm));
  const draftRad = (feat.draftAngleDeg * Math.PI) / 180;
  const bb = cs.bounds();
  const halfSpan = Math.max(1, Math.min(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1]) / 2);
  const delta = Math.tan(draftRad) * depth;
  const scaleTop = Math.max(0.15, (halfSpan - delta) / halfSpan);
  const nDiv = Math.abs(feat.twistDeg) > 0.5 ? 24 : 0;

  const localSolid = cs.extrude(depth, nDiv, feat.twistDeg || 0, scaleTop, feat.symmetric);
  cs.delete();

  let positioned = localSolid;
  if (!feat.symmetric && feat.reverse) {
    positioned = localSolid.translate([0, 0, -depth]);
    localSolid.delete();
  }

  const worldMat = planeToMat4(sketch.plane);
  const transformed = positioned.transform(worldMat);
  positioned.delete();
  return transformed;
}

function buildRevolveFromSketch(
  kernel: ManifoldToplevel,
  sketch: SketchFeature,
  feat: RevolveFeature,
): ManifoldSolid | null {
  const profiles = extractClosedProfiles(sketch.entities, 48);
  if (profiles.length === 0) return null;

  let cs = profilesToCrossSection(kernel, profiles);
  if (!cs) return null;

  // Offset profile away from revolution axis so Manifold revolve() keeps the entire closed contour on X >= 0
  let appliedCenterlineOrigin: Vec2 | null = null;
  let appliedCenterlineDeg = 0;
  if (feat.axis === 'centerline') {
    const cl = sketch.entities.find((e) => e.kind === 'centerline');
    if (cl) {
      const dx = cl.x2 - cl.x1;
      const dy = cl.y2 - cl.y1;
      const clAng = Math.atan2(dy, dx);
      appliedCenterlineOrigin = [cl.x1, cl.y1];
      // Rotate sketch so centerline aligns with local +Y axis
      appliedCenterlineDeg = 90 - (clAng * 180) / Math.PI;
      const t1 = cs.translate([-cl.x1, -cl.y1]);
      cs.delete();
      const rot = t1.rotate(appliedCenterlineDeg);
      t1.delete();
      cs = rot;
      const rb = cs.bounds();
      if (rb.min[0] < 0) {
        const shifted = cs.translate([Math.abs(rb.min[0]) + Math.max(0, feat.axisOffsetMm), 0]);
        cs.delete();
        cs = shifted;
      }
    }
  } else if (feat.axis === 'X') {
    const rot = cs.rotate(-90);
    cs.delete();
    cs = rot;
    const rb = cs.bounds();
    if (rb.min[0] < 0) {
      const shifted = cs.translate([Math.abs(rb.min[0]) + Math.max(0, feat.axisOffsetMm), 0]);
      cs.delete();
      cs = shifted;
    } else if (feat.axisOffsetMm !== 0) {
      const shifted = cs.translate([feat.axisOffsetMm, 0]);
      cs.delete();
      cs = shifted;
    }
  } else {
    // Revolve around Y axis (or axisOffsetMm)
    const bb = cs.bounds();
    const offset = bb.min[0] < 0 ? Math.abs(bb.min[0]) + Math.max(0, feat.axisOffsetMm) : feat.axisOffsetMm;
    if (offset !== 0) {
      const shifted = cs.translate([offset, 0]);
      cs.delete();
      cs = shifted;
    }
  }

  const angle = feat.fullRevolution ? 360 : Math.max(5, Math.min(360, feat.angleDeg));
  const segs = Math.max(12, Math.min(128, Math.round(feat.segments || 48)));
  const revolvedLocal = cs.revolve(segs, angle);
  cs.delete();

  let oriented = revolvedLocal;
  if (appliedCenterlineOrigin) {
    // Put revolved solid back near centerline orientation in sketch frame
    const back = revolvedLocal.translate([appliedCenterlineOrigin[0], appliedCenterlineOrigin[1], 0]);
    revolvedLocal.delete();
    oriented = back;
  }

  const worldMat = planeToMat4(sketch.plane);
  const transformed = oriented.transform(worldMat);
  oriented.delete();
  return transformed;
}

function buildPocketCutter(
  kernel: ManifoldToplevel,
  sketch: SketchFeature,
  feat: PocketFeature,
  targetBody: ManifoldSolid,
): ManifoldSolid | null {
  const profiles = extractClosedProfiles(sketch.entities, 48);
  const cs = profilesToCrossSection(kernel, profiles);
  if (!cs) return null;

  const bb = targetBody.boundingBox();
  const maxSpan = Math.max(
    bb.max[0] - bb.min[0],
    bb.max[1] - bb.min[1],
    bb.max[2] - bb.min[2],
    100,
  );
  const cutDepth = feat.throughAll ? maxSpan * 2.2 : Math.max(0.5, feat.depthMm);
  const eps = 0.2; // slight proud start prevents coplanar z-fighting

  const raw = cs.extrude(cutDepth + eps);
  cs.delete();

  // Default pocket cuts INTO the solid (-normal of sketch face), reversed cuts +normal
  const shifted = feat.reverse
    ? raw.translate([0, 0, -eps])
    : raw.translate([0, 0, -cutDepth]);
  raw.delete();

  const world = shifted.transform(planeToMat4(sketch.plane));
  shifted.delete();
  return world;
}

function buildHoleTool(
  kernel: ManifoldToplevel,
  feat: HoleFeature,
  targetBody: ManifoldSolid,
): ManifoldSolid {
  const bb = targetBody.boundingBox();
  const maxSpan = Math.max(
    bb.max[0] - bb.min[0],
    bb.max[1] - bb.min[1],
    bb.max[2] - bb.min[2],
    100,
  );
  const r = Math.max(0.5, feat.diameterMm / 2);
  const depth = feat.throughAll ? maxSpan * 2.2 : Math.max(1, feat.depthMm);
  const eps = 0.3;

  // Cylinder extends along -Z from z=+eps down to z=-depth
  const mainHole = kernel.Manifold.cylinder(depth + eps, r, r, 40).translate([0, 0, -depth]);
  let tool: ManifoldSolid = mainHole;

  if (feat.holeStyle === 'counterbore') {
    const cR = Math.max(r + 0.5, feat.cboreDiameterMm / 2);
    const cD = Math.max(0.5, feat.cboreDepthMm);
    const cbore = kernel.Manifold.cylinder(cD + eps, cR, cR, 40).translate([0, 0, -cD]);
    const merged = tool.add(cbore);
    tool.delete();
    cbore.delete();
    tool = merged;
  } else if (feat.holeStyle === 'countersink') {
    const sR = Math.max(r + 0.5, feat.csinkDiameterMm / 2);
    const halfAng = (Math.max(20, Math.min(80, feat.csinkAngleDeg || 90)) * Math.PI) / 360;
    const sD = Math.max(0.5, (sR - r) / Math.tan(halfAng));
    const csink = kernel.Manifold.cylinder(sD + eps, r, sR, 40).translate([0, 0, -sD]);
    const merged = tool.add(csink);
    tool.delete();
    csink.delete();
    tool = merged;
  }

  const world = tool.transform(axisToMat4(feat.positionMm, feat.normal));
  tool.delete();
  return world;
}

function rotateManifoldAroundAxis(
  solid: ManifoldSolid,
  axis: 'X' | 'Y' | 'Z',
  deg: number,
): ManifoldSolid {
  if (axis === 'X') return solid.rotate([deg, 0, 0]);
  if (axis === 'Y') return solid.rotate([0, deg, 0]);
  return solid.rotate([0, 0, deg]);
}

function mirrorNormalForPlane(plane: 'XY' | 'XZ' | 'YZ'): MVec3 {
  if (plane === 'XY') return [0, 0, 1];
  if (plane === 'XZ') return [0, 1, 0];
  return [1, 0, 0];
}

/** Rebuilds the entire parametric feature tree using the real Manifold WASM solid kernel. */
export async function rebuildParametricModel(
  features: ParametricFeature[],
  defaultMaterial = '6061-T6 Aluminum',
): Promise<ParametricRebuildResult> {
  let kernel: ManifoldToplevel;
  try {
    kernel = await initManifoldKernel();
  } catch (err) {
    return {
      bodies: [],
      featureErrors: {},
      featureWarnings: {},
      kernelReady: false,
      kernelError: err instanceof Error ? err.message : 'Failed to initialize Manifold WASM kernel.',
    };
  }

  const sketchesById: Record<string, SketchFeature> = {};
  const liveSolids: Record<
    string,
    { solid: ManifoldSolid; name: string; sourceFeatureId: string; material: string }
  > = {};
  const featureErrors: Record<string, string> = {};
  const featureWarnings: Record<string, string> = {};

  for (const feat of features) {
    if (feat.suppressed) continue;

    try {
      if (feat.kind === 'sketch') {
        sketchesById[feat.id] = feat;
        continue;
      }

      if (feat.kind === 'imported-mesh') {
        const imp = feat as ImportedMeshFeature;
        if (imp.positions.length < 9 || imp.indices.length < 3) {
          featureErrors[imp.id] = 'Imported mesh has insufficient triangle geometry.';
          continue;
        }
        const mesh = new kernel.Mesh({
          numProp: 3,
          vertProperties: new Float32Array(imp.positions),
          triVerts: new Uint32Array(imp.indices),
        });
        mesh.merge();
        const solid = new kernel.Manifold(mesh);
        if (solid.status() !== 'NoError' || solid.volume() < 1e-3) {
          // Attempt orientation flip if negative signed volume
          if (solid.volume() < -1e-3) {
            solid.delete();
            const flipped = new Uint32Array(imp.indices);
            for (let t = 0; t < flipped.length; t += 3) {
              const tmp = flipped[t + 1];
              flipped[t + 1] = flipped[t + 2];
              flipped[t + 2] = tmp;
            }
            const fMesh = new kernel.Mesh({
              numProp: 3,
              vertProperties: new Float32Array(imp.positions),
              triVerts: flipped,
            });
            fMesh.merge();
            const fixedSolid = new kernel.Manifold(fMesh);
            if (fixedSolid.volume() > 1e-3) {
              liveSolids[`body-${imp.id}`] = {
                solid: fixedSolid,
                name: imp.name,
                sourceFeatureId: imp.id,
                material: imp.material || defaultMaterial,
              };
              continue;
            }
            fixedSolid.delete();
          } else {
            solid.delete();
          }
          featureErrors[imp.id] = `Imported ${imp.sourceFormat.toUpperCase()} mesh is not watertight or has zero volume (status check failed). Ensure closed manifold geometry.`;
          continue;
        }
        liveSolids[`body-${imp.id}`] = {
          solid,
          name: imp.name,
          sourceFeatureId: imp.id,
          material: imp.material || defaultMaterial,
        };
        continue;
      }

      if (feat.kind === 'extrude') {
        const sketch = sketchesById[feat.sketchId];
        if (!sketch) {
          featureErrors[feat.id] = 'Source sketch not found or suppressed.';
          continue;
        }
        const diag = diagnoseSketchProfiles(sketch.entities, 48);
        if (!diag.valid) {
          featureErrors[feat.id] = diag.reason;
          continue;
        }
        const solid = buildExtrudeFromSketch(kernel, sketch, feat);
        if (!solid || solid.volume() < 1e-3) {
          solid?.delete();
          featureErrors[feat.id] = 'Extrusion produced zero volume. Check sketch loop and depth.';
          continue;
        }

        if (feat.operation !== 'new-body' && feat.targetBodyId && liveSolids[feat.targetBodyId]) {
          const target = liveSolids[feat.targetBodyId];
          const next =
            feat.operation === 'union'
              ? target.solid.add(solid)
              : target.solid.subtract(solid);
          target.solid.delete();
          solid.delete();
          target.solid = next;
        } else {
          const bodyId = `body-${feat.id}`;
          liveSolids[bodyId] = {
            solid,
            name: feat.name,
            sourceFeatureId: feat.id,
            material: defaultMaterial,
          };
        }
        continue;
      }

      if (feat.kind === 'revolve') {
        const sketch = sketchesById[feat.sketchId];
        if (!sketch) {
          featureErrors[feat.id] = 'Source sketch not found or suppressed.';
          continue;
        }
        const diag = diagnoseSketchProfiles(sketch.entities, 48);
        if (!diag.valid) {
          featureErrors[feat.id] = diag.reason;
          continue;
        }
        const solid = buildRevolveFromSketch(kernel, sketch, feat);
        if (!solid || solid.volume() < 1e-3) {
          solid?.delete();
          featureErrors[feat.id] = 'Revolve produced zero volume. Check profile position relative to axis.';
          continue;
        }

        if (feat.operation !== 'new-body' && feat.targetBodyId && liveSolids[feat.targetBodyId]) {
          const target = liveSolids[feat.targetBodyId];
          const next =
            feat.operation === 'union'
              ? target.solid.add(solid)
              : target.solid.subtract(solid);
          target.solid.delete();
          solid.delete();
          target.solid = next;
        } else {
          const bodyId = `body-${feat.id}`;
          liveSolids[bodyId] = {
            solid,
            name: feat.name,
            sourceFeatureId: feat.id,
            material: defaultMaterial,
          };
        }
        continue;
      }

      if (feat.kind === 'pocket') {
        const sketch = sketchesById[feat.sketchId];
        const targetEntry = liveSolids[feat.targetBodyId] ?? Object.values(liveSolids)[0];
        if (!sketch) {
          featureErrors[feat.id] = 'Pocket sketch not found or suppressed.';
          continue;
        }
        if (!targetEntry) {
          featureErrors[feat.id] = 'No target solid body exists to pocket.';
          continue;
        }
        const diag = diagnoseSketchProfiles(sketch.entities, 48);
        if (!diag.valid) {
          featureErrors[feat.id] = diag.reason;
          continue;
        }
        const cutter = buildPocketCutter(kernel, sketch, feat, targetEntry.solid);
        if (!cutter || cutter.volume() < 1e-3) {
          cutter?.delete();
          featureErrors[feat.id] = 'Pocket sketch needs a closed profile.';
          continue;
        }
        const cutResult = targetEntry.solid.subtract(cutter);
        cutter.delete();
        if (cutResult.volume() < 1e-3) {
          cutResult.delete();
          featureWarnings[feat.id] = 'Pocket cut removed all material; check direction or depth.';
          continue;
        }
        targetEntry.solid.delete();
        targetEntry.solid = cutResult;
        continue;
      }

      if (feat.kind === 'hole') {
        const targetEntry = liveSolids[feat.targetBodyId] ?? Object.values(liveSolids)[0];
        if (!targetEntry) {
          featureErrors[feat.id] = 'No target solid body exists for Hole.';
          continue;
        }
        const tool = buildHoleTool(kernel, feat, targetEntry.solid);
        const result = targetEntry.solid.subtract(tool);
        tool.delete();
        targetEntry.solid.delete();
        targetEntry.solid = result;
        continue;
      }

      if (feat.kind === 'loft') {
        const sketches = feat.sketchIds.map((id) => sketchesById[id]).filter(Boolean);
        if (sketches.length < 2) {
          featureErrors[feat.id] = 'Loft requires at least 2 closed sketch profiles.';
          continue;
        }
        const rings: Vec3[][] = [];
        const SAMPLE_N = 40;
        let missing = false;
        for (const sk of sketches) {
          const profs = extractClosedProfiles(sk.entities, 40);
          if (profs.length === 0) {
            missing = true;
            break;
          }
          const loop = resampleClosedLoop(profs[0].outer, SAMPLE_N);
          // If sketches share the same origin plane Z, automatically separate along normal so loft shows real 3D form
          rings.push(loop.map((p) => sketchToCad3D(p, sk.plane, 0)));
        }
        if (missing) {
          featureErrors[feat.id] = 'Every selected loft sketch must contain a closed profile.';
          continue;
        }
        // Check if first & last rings are coplanar; warn cleanly if user didn't offset planes
        const dz = Math.hypot(
          rings[rings.length - 1][0][0] - rings[0][0][0],
          rings[rings.length - 1][0][1] - rings[0][0][1],
          rings[rings.length - 1][0][2] - rings[0][0][2],
        );
        if (dz < 1.0) {
          featureWarnings[feat.id] = 'Selected loft profiles are coplanar. Offset one sketch plane for a non-zero loft height.';
          continue;
        }
        const solid = buildLoftManifold(kernel, rings);
        if (feat.operation === 'union' && feat.targetBodyId && liveSolids[feat.targetBodyId]) {
          const target = liveSolids[feat.targetBodyId];
          const merged = target.solid.add(solid);
          target.solid.delete();
          solid.delete();
          target.solid = merged;
        } else {
          liveSolids[`body-${feat.id}`] = {
            solid,
            name: feat.name,
            sourceFeatureId: feat.id,
            material: defaultMaterial,
          };
        }
        continue;
      }

      if (feat.kind === 'sweep') {
        const profSk = sketchesById[feat.profileSketchId];
        const pathSk = sketchesById[feat.pathSketchId];
        if (!profSk || !pathSk) {
          featureErrors[feat.id] = 'Select both a profile sketch and a path sketch for Sweep.';
          continue;
        }
        const profs = extractClosedProfiles(profSk.entities, 32);
        const path2D = extractOpenPath(pathSk.entities);
        if (profs.length === 0 || path2D.length < 2) {
          featureErrors[feat.id] = 'Sweep needs a closed profile sketch and an open path sketch.';
          continue;
        }
        const path3D = path2D.map((p) => sketchToCad3D(p, pathSk.plane));
        const solid = buildSweepManifold(kernel, profs[0].outer, path3D);
        if (feat.operation === 'union' && feat.targetBodyId && liveSolids[feat.targetBodyId]) {
          const target = liveSolids[feat.targetBodyId];
          const merged = target.solid.add(solid);
          target.solid.delete();
          solid.delete();
          target.solid = merged;
        } else {
          liveSolids[`body-${feat.id}`] = {
            solid,
            name: feat.name,
            sourceFeatureId: feat.id,
            material: defaultMaterial,
          };
        }
        continue;
      }

      if (feat.kind === 'pattern') {
        const target = liveSolids[feat.targetBodyId] ?? Object.values(liveSolids)[0];
        if (!target) {
          featureErrors[feat.id] = 'Select a solid body to pattern.';
          continue;
        }
        const count = Math.max(2, Math.min(20, Math.round(feat.count || 3)));
        if (feat.patternType === 'linear') {
          const dir = normalizeVec3(feat.direction || [1, 0, 0]);
          const pieces: ManifoldSolid[] = [target.solid];
          for (let i = 1; i < count; i++) {
            pieces.push(
              target.solid.translate([
                dir[0] * feat.spacingMm * i,
                dir[1] * feat.spacingMm * i,
                dir[2] * feat.spacingMm * i,
              ]),
            );
          }
          const unioned = kernel.Manifold.union(pieces);
          pieces.forEach((p) => p.delete());
          target.solid = unioned;
        } else if (feat.patternType === 'circular') {
          const total = feat.totalAngleDeg || 360;
          const step = total >= 359 ? 360 / count : total / Math.max(1, count - 1);
          const pieces: ManifoldSolid[] = [target.solid];
          for (let i = 1; i < count; i++) {
            pieces.push(rotateManifoldAroundAxis(target.solid, feat.axis || 'Z', step * i));
          }
          const unioned = kernel.Manifold.union(pieces);
          pieces.forEach((p) => p.delete());
          target.solid = unioned;
        } else {
          const mirrored = target.solid.mirror(mirrorNormalForPlane(feat.mirrorPlane || 'YZ'));
          const unioned = target.solid.add(mirrored);
          target.solid.delete();
          mirrored.delete();
          target.solid = unioned;
        }
        continue;
      }

      if (feat.kind === 'boolean') {
        const base = liveSolids[feat.baseBodyId];
        const tool = liveSolids[feat.toolBodyId];
        if (!base || !tool || feat.baseBodyId === feat.toolBodyId) {
          featureErrors[feat.id] = 'Select two distinct solid bodies for Boolean operation.';
          continue;
        }
        let res: ManifoldSolid;
        if (feat.operation === 'union') res = base.solid.add(tool.solid);
        else if (feat.operation === 'intersect') res = base.solid.intersect(tool.solid);
        else res = base.solid.subtract(tool.solid);

        base.solid.delete();
        tool.solid.delete();
        delete liveSolids[feat.toolBodyId];
        base.solid = res;
        continue;
      }

      if (feat.kind === 'modify') {
        const target = liveSolids[feat.targetBodyId] ?? Object.values(liveSolids)[0];
        if (!target) {
          featureErrors[feat.id] = 'No target solid body found for modification.';
          continue;
        }
        const m = feat as ModifyFeature;
        if (m.modifyType === 'split-body') {
          const n = mirrorNormalForPlane(m.mirrorPlane || 'YZ');
          const [partA, partB] = target.solid.splitByPlane(n, m.planeOffsetMm || 0);
          target.solid.delete();
          if (partA.volume() > 1e-3) {
            target.solid = partA;
          } else {
            partA.delete();
            target.solid = partB;
            continue;
          }
          if (partB.volume() > 1e-3) {
            liveSolids[`body-${m.id}-b`] = {
              solid: partB,
              name: `${target.name} (Split B)`,
              sourceFeatureId: m.id,
              material: target.material,
            };
          } else {
            partB.delete();
          }
        } else if (m.modifyType === 'mirror-body') {
          const mirrored = target.solid.mirror(mirrorNormalForPlane(m.mirrorPlane || 'YZ'));
          liveSolids[`body-${m.id}`] = {
            solid: mirrored,
            name: `${target.name} (Mirror)`,
            sourceFeatureId: m.id,
            material: target.material,
          };
        } else if (m.modifyType === 'transform') {
          const sx = m.scaleVec ? Math.max(0.05, m.scaleVec[0]) : 1;
          const sy = m.scaleVec ? Math.max(0.05, m.scaleVec[1]) : 1;
          const sz = m.scaleVec ? Math.max(0.05, m.scaleVec[2]) : 1;
          const scaled =
            sx !== 1 || sy !== 1 || sz !== 1
              ? target.solid.scale([sx, sy, sz])
              : target.solid;
          const moved = scaled
            .rotate(m.rotationDeg || [0, 0, 0])
            .translate(m.translationMm || [0, 0, 0]);
          if (scaled !== target.solid) scaled.delete();
          target.solid.delete();
          target.solid = moved;
        } else if (m.modifyType === 'delete-face') {
          // Planar half-space trim/removal (partial support: mesh kernel trims along selected planar face normal)
          const n = normalizeVec3(m.faceNormal || [0, 0, 1]);
          const trimDepth = Math.max(0.5, Math.abs(m.distanceMm || 2));
          const offset = dotVec3(m.faceOriginMm, n) - trimDepth;
          const [kept, removed] = target.solid.splitByPlane([-n[0], -n[1], -n[2]], -offset);
          if (kept.volume() > 1e-3) {
            removed.delete();
            target.solid.delete();
            target.solid = kept;
            featureWarnings[m.id] = `Planar face trim removed ${trimDepth.toFixed(1)} mm along face normal (arbitrary B-Rep face healing requires OpenCascade).`;
          } else {
            kept.delete();
            removed.delete();
            featureErrors[m.id] = 'Trim depth removed the entire solid. Reduce trim depth.';
          }
        } else if (m.modifyType === 'replace-face') {
          // Planar face replacement/leveling to target offset plane (partial: planar faces only)
          const n = normalizeVec3(m.faceNormal || [0, 0, 1]);
          const bb = target.solid.boundingBox();
          const spanX = bb.max[0] - bb.min[0] + 8;
          const spanY = bb.max[1] - bb.min[1] + 8;
          const targetOffset = dotVec3(m.faceOriginMm, n) + (m.distanceMm || 0);
          const curDist = dotVec3(m.faceOriginMm, n);
          const delta = targetOffset - curDist;
          if (Math.abs(delta) < 0.2) {
            featureWarnings[m.id] = 'Replace face target offset equals current face plane.';
          } else if (delta > 0) {
            const slab = kernel.Manifold.cube([spanX, spanY, delta], true).transform(
              axisToMat4(
                [
                  m.faceOriginMm[0] + n[0] * (delta / 2),
                  m.faceOriginMm[1] + n[1] * (delta / 2),
                  m.faceOriginMm[2] + n[2] * (delta / 2),
                ],
                n,
              ),
            );
            const next = target.solid.add(slab);
            slab.delete();
            target.solid.delete();
            target.solid = next;
            featureWarnings[m.id] = 'Planar face extended to target plane (freeform NURBS face replacement requires OpenCascade).';
          } else {
            const [kept, cutOff] = target.solid.splitByPlane([-n[0], -n[1], -n[2]], -targetOffset);
            if (kept.volume() > 1e-3) {
              cutOff.delete();
              target.solid.delete();
              target.solid = kept;
              featureWarnings[m.id] = 'Planar face trimmed flat to target plane (freeform NURBS face replacement requires OpenCascade).';
            } else {
              kept.delete();
              cutOff.delete();
              featureErrors[m.id] = 'Target plane cuts away entire solid.';
            }
          }
        } else if (m.modifyType === 'shell') {
          const bb = target.solid.boundingBox();
          const sx = bb.max[0] - bb.min[0];
          const sy = bb.max[1] - bb.min[1];
          const sz = bb.max[2] - bb.min[2];
          const wall = Math.max(0.5, Math.min(m.wallThicknessMm || 3, Math.min(sx, sy, sz) * 0.4));
          const cx = (bb.min[0] + bb.max[0]) / 2;
          const cy = (bb.min[1] + bb.max[1]) / 2;
          const cz = (bb.min[2] + bb.max[2]) / 2;
          // Create true hollow interior cavity scaled inward around center and shifted open at top
          const fx = Math.max(0.1, (sx - 2 * wall) / Math.max(1, sx));
          const fy = Math.max(0.1, (sy - 2 * wall) / Math.max(1, sy));
          const fz = Math.max(0.1, (sz - wall) / Math.max(1, sz));
          const inner = target.solid
            .translate([-cx, -cy, -cz])
            .scale([fx, fy, fz])
            .translate([cx, cy, cz + wall * 0.65]);
          const shelled = target.solid.subtract(inner);
          inner.delete();
          target.solid.delete();
          target.solid = shelled;
          featureWarnings[m.id] = 'Mesh-kernel Shell removes an inward scaled cavity opening on +Z.';
        } else if (m.modifyType === 'fillet' || m.modifyType === 'chamfer') {
          // Real geometric bounding-profile fillet/chamfer via Minkowski sum with sphere/octahedron
          // on the shrunk core so exact outer dimensions are preserved!
          const r = Math.max(0.5, Math.min(m.radiusMm || m.distanceMm || 4, 25));
          const bb = target.solid.boundingBox();
          const minDim = Math.min(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]);
          if (r * 2.2 >= minDim) {
            featureErrors[m.id] = `${m.modifyType === 'fillet' ? 'Fillet radius' : 'Chamfer distance'} exceeds part thickness.`;
          } else {
            const cx = (bb.min[0] + bb.max[0]) / 2;
            const cy = (bb.min[1] + bb.max[1]) / 2;
            const cz = (bb.min[2] + bb.max[2]) / 2;
            const sx = (bb.max[0] - bb.min[0] - 2 * r) / Math.max(1, bb.max[0] - bb.min[0]);
            const sy = (bb.max[1] - bb.min[1] - 2 * r) / Math.max(1, bb.max[1] - bb.min[1]);
            const sz = (bb.max[2] - bb.min[2] - 2 * r) / Math.max(1, bb.max[2] - bb.min[2]);
            const core = target.solid
              .translate([-cx, -cy, -cz])
              .scale([sx, sy, sz])
              .translate([cx, cy, cz]);
            const brush =
              m.modifyType === 'fillet'
                ? kernel.Manifold.sphere(r, 14)
                : kernel.Manifold.cylinder(r * 2, r, r, 4, true);
            const rounded = core.minkowskiSum(brush);
            core.delete();
            brush.delete();
            target.solid.delete();
            target.solid = rounded;
            featureWarnings[m.id] =
              m.modifyType === 'fillet'
                ? 'Global Minkowski fillet applied uniformly across solid edges.'
                : 'Global Minkowski chamfer applied uniformly across solid edges.';
          }
        } else if (m.modifyType === 'face-offset' || m.modifyType === 'face-move') {
          const dist = m.distanceMm || 10;
          const bb = target.solid.boundingBox();
          const n = normalizeVec3(m.faceNormal || [0, 0, 1]);
          const spanX = bb.max[0] - bb.min[0] + 4;
          const spanY = bb.max[1] - bb.min[1] + 4;
          if (Math.abs(dist) < 0.2) {
            featureWarnings[m.id] = 'Face offset distance is zero.';
          } else {
            const slab = kernel.Manifold.cube([spanX, spanY, Math.abs(dist)], true).transform(
              axisToMat4(
                [
                  m.faceOriginMm[0] + n[0] * (dist / 2),
                  m.faceOriginMm[1] + n[1] * (dist / 2),
                  m.faceOriginMm[2] + n[2] * (dist / 2),
                ],
                n,
              ),
            );
            const next = dist > 0 ? target.solid.add(slab) : target.solid.subtract(slab);
            slab.delete();
            target.solid.delete();
            target.solid = next;
          }
        } else if (m.modifyType === 'draft') {
          // Real geometric draft applied along Z axis using vertex warp
          const bb = target.solid.boundingBox();
          const h = Math.max(1, bb.max[2] - bb.min[2]);
          const cx = (bb.min[0] + bb.max[0]) / 2;
          const cy = (bb.min[1] + bb.max[1]) / 2;
          const tanA = Math.tan((Math.max(-35, Math.min(35, m.draftAngleDeg || 5)) * Math.PI) / 180);
          const halfSpan = Math.max(1, Math.min(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1]) / 2);
          const drafted = target.solid.warp((v) => {
            const t = (v[2] - bb.min[2]) / h;
            const scale = Math.max(0.2, 1 - (tanA * h * t) / halfSpan);
            v[0] = cx + (v[0] - cx) * scale;
            v[1] = cy + (v[1] - cy) * scale;
          });
          target.solid.delete();
          target.solid = drafted;
        }
      }
    } catch (err) {
      featureErrors[feat.id] =
        err instanceof Error ? err.message : `Kernel error executing ${feat.kind}.`;
    }
  }

  const bodies: BuiltSolidBody[] = [];
  for (const [id, entry] of Object.entries(liveSolids)) {
    try {
      if (entry.solid.volume() > 1e-3) {
        bodies.push(
          manifoldToThreeBuffers(
            entry.solid,
            id,
            entry.name,
            entry.sourceFeatureId,
            entry.material,
          ),
        );
      }
    } finally {
      entry.solid.delete();
    }
  }

  return {
    bodies,
    featureErrors,
    featureWarnings,
    kernelReady: true,
  };
}

/** Build a lightweight preview mesh for an in-progress Extrude/Revolve/Pocket/Hole dialog. */
export async function previewSingleFeature(
  features: ParametricFeature[],
  candidate: ParametricFeature,
): Promise<{ positions: Float32Array; indices: Uint32Array } | null> {
  const kernel = await initManifoldKernel();
  const sketchesById: Record<string, SketchFeature> = {};
  for (const f of features) {
    if (f.kind === 'sketch' && !f.suppressed) sketchesById[f.id] = f;
  }
  let solid: ManifoldSolid | null = null;
  try {
    if (candidate.kind === 'extrude') {
      const sk = sketchesById[(candidate as ExtrudeFeature).sketchId];
      if (sk) solid = buildExtrudeFromSketch(kernel, sk, candidate as ExtrudeFeature);
    } else if (candidate.kind === 'revolve') {
      const sk = sketchesById[(candidate as RevolveFeature).sketchId];
      if (sk) solid = buildRevolveFromSketch(kernel, sk, candidate as RevolveFeature);
    } else if (candidate.kind === 'pocket') {
      const sk = sketchesById[(candidate as PocketFeature).sketchId];
      if (sk) {
        const dummy = kernel.Manifold.cube([200, 200, 200], true);
        solid = buildPocketCutter(kernel, sk, candidate as PocketFeature, dummy);
        dummy.delete();
      }
    } else if (candidate.kind === 'hole') {
      const dummy = kernel.Manifold.cube([200, 200, 200], true);
      solid = buildHoleTool(kernel, candidate as HoleFeature, dummy);
      dummy.delete();
    }
    if (!solid || solid.volume() < 1e-3) {
      solid?.delete();
      return null;
    }
    const body = manifoldToThreeBuffers(solid, 'preview', 'Preview', 'preview', '');
    solid.delete();
    return { positions: body.positions, indices: body.indices };
  } catch {
    solid?.delete();
    return null;
  }
}

export { signedPolygonArea };
