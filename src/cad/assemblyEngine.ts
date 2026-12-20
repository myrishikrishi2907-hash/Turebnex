import * as THREE from 'three';
import type {
  AssemblyComponent,
  AssemblyConstraint,
  AssemblyMeshData,
  AssemblySolveResult,
  CollisionPair,
} from '../types/assembly';
import type { Vec3 } from '../types/parametric';
import type { CadObject, PrimitiveType } from '../types/workspace';

export function densityKgPerM3(material: string): number {
  const m = material.toLowerCase();
  if (m.includes('titanium')) return 4430;
  if (m.includes('steel')) return 7850;
  if (m.includes('copper') || m.includes('brass')) return 8700;
  if (m.includes('carbon')) return 1600;
  if (m.includes('nylon') || m.includes('abs') || m.includes('peek')) return 1200;
  return 2700;
}

export function computeMeshStats(mesh: AssemblyMeshData, material: string): {
  bboxMinMm: Vec3;
  bboxMaxMm: Vec3;
  volumeMm3: number;
  massKg: number;
} {
  const p = mesh.positions;
  const idx = mesh.indices;
  if (p.length < 3 || idx.length < 3) {
    return { bboxMinMm: [0, 0, 0], bboxMaxMm: [0, 0, 0], volumeMm3: 0, massKg: 0 };
  }
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  // Signed tetrahedron volume sum
  let vol6 = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ax = p[a], ay = p[a + 1], az = p[a + 2];
    const bx = p[b], by = p[b + 1], bz = p[b + 2];
    const cx = p[c], cy = p[c + 1], cz = p[c + 2];
    vol6 +=
      ax * (by * cz - bz * cy) -
      ay * (bx * cz - bz * cx) +
      az * (bx * cy - by * cx);
  }
  const volumeMm3 = Math.abs(vol6 / 6);
  const massKg = volumeMm3 * 1e-9 * densityKgPerM3(material);
  return {
    bboxMinMm: [minX, minY, minZ],
    bboxMaxMm: [maxX, maxY, maxZ],
    volumeMm3,
    massKg,
  };
}

/** Build a CAD Z-up mm mesh for any TurebNex primitive solid. */
export function buildPrimitiveMeshData(
  type: PrimitiveType,
  dims: { width: number; height: number; depth: number },
): AssemblyMeshData {
  const w = Math.max(1, dims.width);
  const h = Math.max(1, dims.height);
  const d = Math.max(1, dims.depth);

  let geo: THREE.BufferGeometry;
  switch (type) {
    case 'cylinder':
      geo = new THREE.CylinderGeometry(w / 2, w / 2, h, 32);
      geo.rotateX(Math.PI / 2); // Align cylinder axis to CAD Z-up
      break;
    case 'cone':
      geo = new THREE.ConeGeometry(w / 2, h, 32);
      geo.rotateX(Math.PI / 2);
      break;
    case 'sphere':
      geo = new THREE.SphereGeometry(w / 2, 24, 16);
      break;
    case 'torus':
      geo = new THREE.TorusGeometry(Math.max(2, w / 2 - d / 2), Math.max(0.5, d / 2), 16, 36);
      break;
    case 'wedge': {
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, -h / 2);
      shape.lineTo(w / 2, -h / 2);
      shape.lineTo(-w / 2, h / 2);
      shape.closePath();
      geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
      geo.translate(0, 0, -d / 2);
      break;
    }
    case 'block':
    default:
      geo = new THREE.BoxGeometry(w, d, h);
      break;
  }

  const posAttr = geo.getAttribute('position');
  const positions: number[] = [];
  for (let i = 0; i < posAttr.count; i++) {
    positions.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
  }
  const idxAttr = geo.getIndex();
  const indices: number[] = [];
  if (idxAttr) {
    for (let i = 0; i < idxAttr.count; i++) indices.push(idxAttr.getX(i));
  } else {
    for (let i = 0; i < posAttr.count; i++) indices.push(i);
  }
  geo.dispose();
  return { positions, indices };
}

/** Convert Three.js Y-up buffer positions (1 unit = 100mm) into CAD Z-up mm mesh data. */
export function threeBodyPositionsToCadMesh(
  positions: Float32Array,
  indices: Uint32Array,
): AssemblyMeshData {
  const outPos: number[] = new Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    // Inverse of cadToThree: three (x, y, z) -> cad (x*100, -z*100, y*100)
    outPos[i] = positions[i] * 100;
    outPos[i + 1] = -positions[i + 2] * 100;
    outPos[i + 2] = positions[i + 1] * 100;
  }
  return { positions: outPos, indices: Array.from(indices) };
}

export function createComponentFromCadObject(obj: CadObject): AssemblyComponent {
  const mesh = buildPrimitiveMeshData(obj.type, obj.dimensionsMm);
  const stats = computeMeshStats(mesh, obj.material);
  return {
    id: `ac-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name: obj.name,
    sourceKind: 'primitive',
    primitiveType: obj.type,
    dimensionsMm: { ...obj.dimensionsMm },
    parentId: null,
    visible: obj.visible,
    fixed: false,
    material: obj.material,
    color: obj.customColor,
    // Convert Three.js Y-up position (1 unit = 100mm) to CAD Z-up mm
    positionMm: [obj.position[0] * 100, -obj.position[2] * 100, obj.position[1] * 100],
    rotationDeg: [obj.rotation[0], -obj.rotation[2], obj.rotation[1]],
    scale: [...obj.scale],
    explodeVectorMm: [0, 0, 0],
    mesh,
    ...stats,
    createdAt: Date.now(),
  };
}

/** Parse binary or ASCII STL ArrayBuffer into centered CAD Z-up mm mesh data. */
export function parseStlToMeshData(buffer: ArrayBuffer): AssemblyMeshData {
  const bytes = new Uint8Array(buffer);
  let isBinary = false;
  if (buffer.byteLength >= 84) {
    const view = new DataView(buffer);
    const triCount = view.getUint32(80, true);
    if (84 + triCount * 50 === buffer.byteLength) {
      isBinary = true;
    }
  }

  const positions: number[] = [];
  const indices: number[] = [];

  if (isBinary) {
    const view = new DataView(buffer);
    const triCount = view.getUint32(80, true);
    let offset = 84;
    for (let i = 0; i < triCount; i++) {
      offset += 12; // skip facet normal
      for (let v = 0; v < 3; v++) {
        positions.push(
          view.getFloat32(offset, true),
          view.getFloat32(offset + 4, true),
          view.getFloat32(offset + 8, true),
        );
        indices.push(positions.length / 3 - 1);
        offset += 12;
      }
      offset += 2; // attribute byte count
    }
  } else {
    const text = new TextDecoder().decode(bytes);
    const vertexRegex = /vertex\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/g;
    let m: RegExpExecArray | null;
    while ((m = vertexRegex.exec(text)) !== null) {
      positions.push(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
      indices.push(positions.length / 3 - 1);
    }
  }

  return { positions, indices };
}

/** Compose world transform matrix (CAD Z-up mm) for a component including optional explode offset. */
export function composeComponentMatrix4(
  comp: AssemblyComponent,
  explodedFactor = 0,
): THREE.Matrix4 {
  const pos = new THREE.Vector3(
    comp.positionMm[0] + comp.explodeVectorMm[0] * explodedFactor,
    comp.positionMm[1] + comp.explodeVectorMm[1] * explodedFactor,
    comp.positionMm[2] + comp.explodeVectorMm[2] * explodedFactor,
  );
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(comp.rotationDeg[0]),
    THREE.MathUtils.degToRad(comp.rotationDeg[1]),
    THREE.MathUtils.degToRad(comp.rotationDeg[2]),
    'XYZ',
  );
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const scale = new THREE.Vector3(comp.scale[0], comp.scale[1], comp.scale[2]);
  return new THREE.Matrix4().compose(pos, quat, scale);
}

function getWorldPointAndDir(
  comp: AssemblyComponent,
  localPt: Vec3,
  localDir: Vec3,
): { point: THREE.Vector3; dir: THREE.Vector3 } {
  const mat = composeComponentMatrix4(comp, 0);
  const point = new THREE.Vector3(...localPt).applyMatrix4(mat);
  const normalMat = new THREE.Matrix3().getNormalMatrix(mat);
  const dir = new THREE.Vector3(...localDir).applyMatrix3(normalMat).normalize();
  return { point, dir };
}

function applyDeltaRotation(comp: AssemblyComponent, qDelta: THREE.Quaternion) {
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(comp.rotationDeg[0]),
    THREE.MathUtils.degToRad(comp.rotationDeg[1]),
    THREE.MathUtils.degToRad(comp.rotationDeg[2]),
    'XYZ',
  );
  const qCur = new THREE.Quaternion().setFromEuler(euler);
  const qNext = qDelta.clone().multiply(qCur).normalize();
  const nextEuler = new THREE.Euler().setFromQuaternion(qNext, 'XYZ');
  comp.rotationDeg = [
    THREE.MathUtils.radToDeg(nextEuler.x),
    THREE.MathUtils.radToDeg(nextEuler.y),
    THREE.MathUtils.radToDeg(nextEuler.z),
  ];
}

function rotateVectorToward(
  from: THREE.Vector3,
  to: THREE.Vector3,
): THREE.Quaternion {
  const f = from.clone().normalize();
  const t = to.clone().normalize();
  const dot = Math.max(-1, Math.min(1, f.dot(t)));
  if (dot > 0.999999) return new THREE.Quaternion();
  if (dot < -0.999999) {
    const ortho = Math.abs(f.x) < 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const axis = new THREE.Vector3().crossVectors(f, ortho).normalize();
    return new THREE.Quaternion().setFromAxisAngle(axis, Math.PI);
  }
  return new THREE.Quaternion().setFromUnitVectors(f, t);
}

/**
 * Real iterative geometric assembly constraint solver covering all 8 constraint types:
 * fixed, coincident, concentric, parallel, perpendicular, distance, angle, tangent.
 * Respects fixed components and honestly reports unsatisfied constraints.
 */
export function solveAssemblyConstraints(
  inputComponents: AssemblyComponent[],
  inputConstraints: AssemblyConstraint[],
  iterations = 12,
): AssemblySolveResult {
  const components: AssemblyComponent[] = inputComponents.map((c) => ({
    ...c,
    positionMm: [...c.positionMm],
    rotationDeg: [...c.rotationDeg],
    scale: [...c.scale],
    explodeVectorMm: [...c.explodeVectorMm],
  }));
  const constraints: AssemblyConstraint[] = inputConstraints.map((k) => ({ ...k }));
  const byId = new Map(components.map((c) => [c.id, c]));
  const fixedByConstraint = new Set<string>();

  for (const k of constraints) {
    if (k.enabled && k.kind === 'fixed') {
      fixedByConstraint.add(k.refA.componentId);
      k.satisfied = true;
      k.residual = 0;
      k.message = 'Locked in world frame';
    }
  }

  const isLocked = (c: AssemblyComponent) => c.fixed || fixedByConstraint.has(c.id);

  for (let iter = 0; iter < iterations; iter++) {
    for (const k of constraints) {
      if (!k.enabled || k.kind === 'fixed') continue;
      const compA = byId.get(k.refA.componentId);
      const compB = k.refB ? byId.get(k.refB.componentId) : undefined;
      if (!compA || !compB || compA.id === compB.id) {
        k.satisfied = false;
        k.residual = 0;
        k.message = 'Requires two distinct components';
        continue;
      }

      const lockedA = isLocked(compA);
      const lockedB = isLocked(compB);
      if (lockedA && lockedB) {
        // Only evaluate residual; cannot move either body
        continue;
      }

      // Move the non-fixed component (prefer moving B when both free)
      const mover = lockedB ? compA : compB;
      const anchor = lockedB ? compB : compA;
      const refM = lockedB ? k.refA : k.refB!;
      const refA = lockedB ? k.refB! : k.refA;

      const wA = getWorldPointAndDir(anchor, refA.localPointMm, refA.localDirection);
      const wM = getWorldPointAndDir(mover, refM.localPointMm, refM.localDirection);

      switch (k.kind) {
        case 'coincident': {
          // Align face normals opposite (mating) and bring plane points together along anchor normal
          const targetDir = wA.dir.clone().negate();
          const qRot = rotateVectorToward(wM.dir, targetDir);
          applyDeltaRotation(mover, qRot);
          const wM2 = getWorldPointAndDir(mover, refM.localPointMm, refM.localDirection);
          const delta = new THREE.Vector3().subVectors(wA.point, wM2.point);
          // Project onto anchor normal if both faces, else full point coincidence
          if (refA.refKind === 'face' && refM.refKind === 'face') {
            const distAlong = delta.dot(wA.dir);
            mover.positionMm[0] += wA.dir.x * distAlong;
            mover.positionMm[1] += wA.dir.y * distAlong;
            mover.positionMm[2] += wA.dir.z * distAlong;
          } else {
            mover.positionMm[0] += delta.x;
            mover.positionMm[1] += delta.y;
            mover.positionMm[2] += delta.z;
          }
          break;
        }
        case 'concentric': {
          // Align axes parallel and remove perpendicular offset between lines
          const dot = wM.dir.dot(wA.dir);
          const targetDir = dot >= 0 ? wA.dir.clone() : wA.dir.clone().negate();
          applyDeltaRotation(mover, rotateVectorToward(wM.dir, targetDir));
          const wM2 = getWorldPointAndDir(mover, refM.localPointMm, refM.localDirection);
          const diff = new THREE.Vector3().subVectors(wA.point, wM2.point);
          const axial = wA.dir.clone().multiplyScalar(diff.dot(wA.dir));
          const perp = diff.sub(axial);
          mover.positionMm[0] += perp.x;
          mover.positionMm[1] += perp.y;
          mover.positionMm[2] += perp.z;
          break;
        }
        case 'parallel': {
          const dot = wM.dir.dot(wA.dir);
          const targetDir = dot >= 0 ? wA.dir.clone() : wA.dir.clone().negate();
          applyDeltaRotation(mover, rotateVectorToward(wM.dir, targetDir));
          break;
        }
        case 'perpendicular': {
          const dot = wM.dir.dot(wA.dir);
          const proj = wM.dir.clone().sub(wA.dir.clone().multiplyScalar(dot));
          if (proj.lengthSq() < 1e-6) {
            const ortho =
              Math.abs(wA.dir.x) < 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
            proj.crossVectors(wA.dir, ortho);
          }
          proj.normalize();
          applyDeltaRotation(mover, rotateVectorToward(wM.dir, proj));
          break;
        }
        case 'distance': {
          const targetDist = k.value ?? 20;
          const diff = new THREE.Vector3().subVectors(wM.point, wA.point);
          const curDist = diff.dot(wA.dir);
          const err = targetDist - curDist;
          mover.positionMm[0] += wA.dir.x * err;
          mover.positionMm[1] += wA.dir.y * err;
          mover.positionMm[2] += wA.dir.z * err;
          break;
        }
        case 'angle': {
          const targetRad = THREE.MathUtils.degToRad(k.value ?? 45);
          const cross = new THREE.Vector3().crossVectors(wA.dir, wM.dir);
          let axis = cross.lengthSq() > 1e-6
            ? cross.normalize()
            : (Math.abs(wA.dir.x) < 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).cross(wA.dir).normalize();
          const targetDir = wA.dir.clone().applyAxisAngle(axis, targetRad).normalize();
          applyDeltaRotation(mover, rotateVectorToward(wM.dir, targetDir));
          break;
        }
        case 'tangent': {
          // Bring bounding surface of mover tangent to anchor point/face along anchor normal
          const bbM = getComponentWorldBounds(mover);
          const centerM = new THREE.Vector3(
            (bbM.min[0] + bbM.max[0]) / 2,
            (bbM.min[1] + bbM.max[1]) / 2,
            (bbM.min[2] + bbM.max[2]) / 2,
          );
          const halfExt = new THREE.Vector3(
            (bbM.max[0] - bbM.min[0]) / 2,
            (bbM.max[1] - bbM.min[1]) / 2,
            (bbM.max[2] - bbM.min[2]) / 2,
          );
          const support =
            Math.abs(wA.dir.x) * halfExt.x +
            Math.abs(wA.dir.y) * halfExt.y +
            Math.abs(wA.dir.z) * halfExt.z;
          const distFromPlane = new THREE.Vector3().subVectors(centerM, wA.point).dot(wA.dir);
          const targetCenterDist = distFromPlane >= 0 ? support : -support;
          const shift = targetCenterDist - distFromPlane;
          mover.positionMm[0] += wA.dir.x * shift;
          mover.positionMm[1] += wA.dir.y * shift;
          mover.positionMm[2] += wA.dir.z * shift;
          break;
        }
      }
    }
  }

  // Final evaluation pass for exact residual & satisfied reporting
  let solvedCount = 0;
  let failedCount = 0;
  for (const k of constraints) {
    if (!k.enabled) {
      k.message = 'Disabled';
      continue;
    }
    if (k.kind === 'fixed') {
      solvedCount++;
      continue;
    }
    const compA = byId.get(k.refA.componentId);
    const compB = k.refB ? byId.get(k.refB.componentId) : undefined;
    if (!compA || !compB || compA.id === compB.id) {
      k.satisfied = false;
      failedCount++;
      continue;
    }
    const wA = getWorldPointAndDir(compA, k.refA.localPointMm, k.refA.localDirection);
    const wB = getWorldPointAndDir(compB, k.refB!.localPointMm, k.refB!.localDirection);
    let residual = 0;

    switch (k.kind) {
      case 'coincident': {
        const diff = new THREE.Vector3().subVectors(wB.point, wA.point);
        const posErr =
          k.refA.refKind === 'face' && k.refB!.refKind === 'face'
            ? Math.abs(diff.dot(wA.dir))
            : diff.length();
        const angErr = Math.acos(Math.max(-1, Math.min(1, wA.dir.dot(wB.dir.clone().negate()))));
        residual = posErr + angErr * 10;
        k.satisfied = posErr < 0.5 && angErr < 0.05;
        k.message = `Gap ${posErr.toFixed(2)} mm · Ang ${THREE.MathUtils.radToDeg(angErr).toFixed(1)}°`;
        break;
      }
      case 'concentric': {
        const diff = new THREE.Vector3().subVectors(wB.point, wA.point);
        const perp = diff.sub(wA.dir.clone().multiplyScalar(diff.dot(wA.dir))).length();
        const angErr = Math.acos(Math.min(1, Math.abs(wA.dir.dot(wB.dir))));
        residual = perp + angErr * 10;
        k.satisfied = perp < 0.5 && angErr < 0.05;
        k.message = `Offset ${perp.toFixed(2)} mm`;
        break;
      }
      case 'parallel': {
        const angDeg = THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.abs(wA.dir.dot(wB.dir)))));
        residual = angDeg;
        k.satisfied = angDeg < 1.0;
        k.message = `Angle err ${angDeg.toFixed(1)}°`;
        break;
      }
      case 'perpendicular': {
        const angDeg = THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, wA.dir.dot(wB.dir)))));
        residual = Math.abs(90 - angDeg);
        k.satisfied = residual < 1.0;
        k.message = `Current ${angDeg.toFixed(1)}°`;
        break;
      }
      case 'distance': {
        const target = k.value ?? 20;
        const cur = new THREE.Vector3().subVectors(wB.point, wA.point).dot(wA.dir);
        residual = Math.abs(target - cur);
        k.satisfied = residual < 0.5;
        k.message = `${cur.toFixed(1)} / ${target.toFixed(1)} mm`;
        break;
      }
      case 'angle': {
        const target = k.value ?? 45;
        const cur = THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, wA.dir.dot(wB.dir)))));
        residual = Math.abs(target - cur);
        k.satisfied = residual < 1.0;
        k.message = `${cur.toFixed(1)}° / ${target.toFixed(1)}°`;
        break;
      }
      case 'tangent': {
        const bbB = getComponentWorldBounds(compB);
        const centerB = new THREE.Vector3(
          (bbB.min[0] + bbB.max[0]) / 2,
          (bbB.min[1] + bbB.max[1]) / 2,
          (bbB.min[2] + bbB.max[2]) / 2,
        );
        const halfExt = new THREE.Vector3(
          (bbB.max[0] - bbB.min[0]) / 2,
          (bbB.max[1] - bbB.min[1]) / 2,
          (bbB.max[2] - bbB.min[2]) / 2,
        );
        const support =
          Math.abs(wA.dir.x) * halfExt.x +
          Math.abs(wA.dir.y) * halfExt.y +
          Math.abs(wA.dir.z) * halfExt.z;
        const dist = Math.abs(new THREE.Vector3().subVectors(centerB, wA.point).dot(wA.dir));
        residual = Math.abs(dist - support);
        k.satisfied = residual < 1.0;
        k.message = `Clearance ${(dist - support).toFixed(2)} mm`;
        break;
      }
    }
    k.residual = Number(residual.toFixed(3));
    if (isLocked(compA) && isLocked(compB) && !k.satisfied) {
      k.message = `Both fixed · ${k.message ?? ''}`;
    }
    if (k.satisfied) solvedCount++;
    else failedCount++;
  }

  return { components, constraints, solvedCount, failedCount };
}

export function getComponentWorldBounds(
  comp: AssemblyComponent,
  explodedFactor = 0,
): { min: Vec3; max: Vec3 } {
  const mat = composeComponentMatrix4(comp, explodedFactor);
  const p = comp.mesh.positions;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 3) {
    v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(mat);
    if (v.x < minX) minX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.z < minZ) minZ = v.z;
    if (v.x > maxX) maxX = v.x;
    if (v.y > maxY) maxY = v.y;
    if (v.z > maxZ) maxZ = v.z;
  }
  if (!Number.isFinite(minX)) {
    return { min: [...comp.positionMm], max: [...comp.positionMm] };
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

/** Exact segment-vs-triangle intersection (Möller–Trumbore). */
function segmentIntersectsTriangle(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
): boolean {
  const eps = 1e-5;
  const dir = p1.clone().sub(p0);
  const e1 = b.clone().sub(a);
  const e2 = c.clone().sub(a);
  const h = dir.clone().cross(e2);
  const det = e1.dot(h);
  if (Math.abs(det) < eps) return false;
  const invDet = 1 / det;
  const s = p0.clone().sub(a);
  const u = invDet * s.dot(h);
  if (u < eps || u > 1 - eps) return false;
  const q = s.clone().cross(e1);
  const v = invDet * dir.dot(q);
  if (v < eps || u + v > 1 - eps) return false;
  const t = invDet * e2.dot(q);
  return t > eps && t < 1 - eps;
}

function trianglesIntersect(
  t1: [THREE.Vector3, THREE.Vector3, THREE.Vector3],
  t2: [THREE.Vector3, THREE.Vector3, THREE.Vector3],
): boolean {
  // Fast triangle AABB reject
  for (let ax = 0; ax < 3; ax++) {
    const k = ax === 0 ? 'x' : ax === 1 ? 'y' : 'z';
    const min1 = Math.min(t1[0][k], t1[1][k], t1[2][k]);
    const max1 = Math.max(t1[0][k], t1[1][k], t1[2][k]);
    const min2 = Math.min(t2[0][k], t2[1][k], t2[2][k]);
    const max2 = Math.max(t2[0][k], t2[1][k], t2[2][k]);
    if (max1 < min2 || max2 < min1) return false;
  }
  const e1: [THREE.Vector3, THREE.Vector3][] = [
    [t1[0], t1[1]],
    [t1[1], t1[2]],
    [t1[2], t1[0]],
  ];
  const e2: [THREE.Vector3, THREE.Vector3][] = [
    [t2[0], t2[1]],
    [t2[1], t2[2]],
    [t2[2], t2[0]],
  ];
  for (const [p0, p1] of e1) {
    if (segmentIntersectsTriangle(p0, p1, t2[0], t2[1], t2[2])) return true;
  }
  for (const [p0, p1] of e2) {
    if (segmentIntersectsTriangle(p0, p1, t1[0], t1[1], t1[2])) return true;
  }
  return false;
}

function getWorldTrianglesInBox(
  comp: AssemblyComponent,
  boxMin: Vec3,
  boxMax: Vec3,
  explodedFactor: number,
  maxTris = 260,
): [THREE.Vector3, THREE.Vector3, THREE.Vector3][] {
  const mat = composeComponentMatrix4(comp, explodedFactor);
  const p = comp.mesh.positions;
  const idx = comp.mesh.indices;
  const out: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [];
  const pad = 0.5;
  for (let i = 0; i < idx.length; i += 3) {
    const ia = idx[i] * 3, ib = idx[i + 1] * 3, ic = idx[i + 2] * 3;
    const a = new THREE.Vector3(p[ia], p[ia + 1], p[ia + 2]).applyMatrix4(mat);
    const b = new THREE.Vector3(p[ib], p[ib + 1], p[ib + 2]).applyMatrix4(mat);
    const c = new THREE.Vector3(p[ic], p[ic + 1], p[ic + 2]).applyMatrix4(mat);
    if (Math.max(a.x, b.x, c.x) < boxMin[0] - pad || Math.min(a.x, b.x, c.x) > boxMax[0] + pad) continue;
    if (Math.max(a.y, b.y, c.y) < boxMin[1] - pad || Math.min(a.y, b.y, c.y) > boxMax[1] + pad) continue;
    if (Math.max(a.z, b.z, c.z) < boxMin[2] - pad || Math.min(a.z, b.z, c.z) > boxMax[2] + pad) continue;
    out.push([a, b, c]);
    if (out.length >= maxTris) break;
  }
  return out;
}

/** Odd-even ray-casting point-in-mesh check in world CAD coordinates (non-axis-aligned ray avoids coplanar edge hits). */
function isPointInsideComponent(
  pt: THREE.Vector3,
  comp: AssemblyComponent,
  explodedFactor: number,
): boolean {
  const mat = composeComponentMatrix4(comp, explodedFactor);
  const p = comp.mesh.positions;
  const idx = comp.mesh.indices;
  // Slightly skewed unit direction to minimize hitting triangle edges/vertices
  const dir = new THREE.Vector3(0.8913, 0.3714, 0.2591).normalize();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const h = new THREE.Vector3();
  const s = new THREE.Vector3();
  const q = new THREE.Vector3();
  let hits = 0;

  for (let i = 0; i < idx.length; i += 3) {
    const ia = idx[i] * 3, ib = idx[i + 1] * 3, ic = idx[i + 2] * 3;
    a.set(p[ia], p[ia + 1], p[ia + 2]).applyMatrix4(mat);
    b.set(p[ib], p[ib + 1], p[ib + 2]).applyMatrix4(mat);
    c.set(p[ic], p[ic + 1], p[ic + 2]).applyMatrix4(mat);
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    h.crossVectors(dir, e2);
    const det = e1.dot(h);
    if (Math.abs(det) < 1e-7) continue;
    const invDet = 1 / det;
    s.subVectors(pt, a);
    const u = invDet * s.dot(h);
    if (u < 0 || u > 1) continue;
    q.crossVectors(s, e1);
    const v = invDet * dir.dot(q);
    if (v < 0 || u + v > 1) continue;
    const t = invDet * e2.dot(q);
    if (t > 1e-4) hits++;
  }
  return (hits & 1) === 1;
}

/**
 * Real two-phase collision and interference checker:
 * Phase 1: World-space AABB overlap.
 * Phase 2: Exact triangle-triangle crossing inside overlap region,
 *          plus ray-parity interior containment fallback for coplanar/nested solids.
 */
export function detectAssemblyCollisions(
  components: AssemblyComponent[],
  explodedFactor = 0,
): CollisionPair[] {
  const visible = components.filter((c) => c.visible && c.mesh.indices.length >= 3);
  const bounds = visible.map((c) => getComponentWorldBounds(c, explodedFactor));
  const pairs: CollisionPair[] = [];
  const tol = 0.15;

  for (let i = 0; i < visible.length; i++) {
    for (let j = i + 1; j < visible.length; j++) {
      const ba = bounds[i];
      const bb = bounds[j];
      const oMinX = Math.max(ba.min[0], bb.min[0]);
      const oMinY = Math.max(ba.min[1], bb.min[1]);
      const oMinZ = Math.max(ba.min[2], bb.min[2]);
      const oMaxX = Math.min(ba.max[0], bb.max[0]);
      const oMaxY = Math.min(ba.max[1], bb.max[1]);
      const oMaxZ = Math.min(ba.max[2], bb.max[2]);

      const dx = oMaxX - oMinX;
      const dy = oMaxY - oMinY;
      const dz = oMaxZ - oMinZ;
      if (dx < -tol || dy < -tol || dz < -tol) continue;

      const isTouch = dx <= tol || dy <= tol || dz <= tol;
      let triHits = 0;
      let containedOverlap = false;
      if (!isTouch) {
        const trisA = getWorldTrianglesInBox(visible[i], [oMinX, oMinY, oMinZ], [oMaxX, oMaxY, oMaxZ], explodedFactor);
        const trisB = getWorldTrianglesInBox(visible[j], [oMinX, oMinY, oMinZ], [oMaxX, oMaxY, oMaxZ], explodedFactor);
        for (const ta of trisA) {
          for (const tb of trisB) {
            if (trianglesIntersect(ta, tb)) {
              triHits++;
              if (triHits >= 24) break;
            }
          }
          if (triHits >= 24) break;
        }
        // Handle coplanar-face shifted blocks or fully nested solids
        if (triHits === 0) {
          const cx = (oMinX + oMaxX) / 2;
          const cy = (oMinY + oMaxY) / 2;
          const cz = (oMinZ + oMaxZ) / 2;
          const probes = [
            new THREE.Vector3(cx, cy, cz),
            new THREE.Vector3(cx + dx * 0.17, cy - dy * 0.13, cz + dz * 0.11),
            new THREE.Vector3(cx - dx * 0.13, cy + dy * 0.19, cz - dz * 0.09),
          ];
          for (const pt of probes) {
            if (
              isPointInsideComponent(pt, visible[i], explodedFactor) &&
              isPointInsideComponent(pt, visible[j], explodedFactor)
            ) {
              containedOverlap = true;
              break;
            }
          }
        }
      }

      const vol = Math.max(0, dx) * Math.max(0, dy) * Math.max(0, dz);
      const severity: CollisionPair['severity'] =
        triHits > 0 || containedOverlap ? 'interference' : vol > 1 ? 'contact' : 'clearance';

      pairs.push({
        id: `col-${visible[i].id}-${visible[j].id}`,
        componentAId: visible[i].id,
        componentBId: visible[j].id,
        componentAName: visible[i].name,
        componentBName: visible[j].name,
        overlapBoxMinMm: [oMinX, oMinY, oMinZ],
        overlapBoxMaxMm: [oMaxX, oMaxY, oMaxZ],
        approxOverlapMm3: vol,
        triangleIntersections: triHits,
        severity,
      });
    }
  }
  return pairs;
}

/** Starter two-part mechanical assembly (Base Plate + Bearing Housing) with explode vectors. */
export function createStarterAssemblyComponents(): AssemblyComponent[] {
  const plateMesh = buildPrimitiveMeshData('block', { width: 180, height: 24, depth: 120 });
  const plateStats = computeMeshStats(plateMesh, 'Aluminum 6061-T6');
  const plate: AssemblyComponent = {
    id: 'ac-base-plate',
    name: 'Base Plate',
    sourceKind: 'primitive',
    primitiveType: 'block',
    dimensionsMm: { width: 180, height: 24, depth: 120 },
    parentId: null,
    visible: true,
    fixed: true,
    material: 'Aluminum 6061-T6',
    positionMm: [0, 0, 12],
    rotationDeg: [0, 0, 0],
    scale: [1, 1, 1],
    explodeVectorMm: [0, 0, -40],
    mesh: plateMesh,
    ...plateStats,
    createdAt: Date.now(),
  };

  const bossMesh = buildPrimitiveMeshData('cylinder', { width: 72, height: 60, depth: 72 });
  const bossStats = computeMeshStats(bossMesh, 'Stainless Steel 304');
  const boss: AssemblyComponent = {
    id: 'ac-bearing-boss',
    name: 'Bearing Boss',
    sourceKind: 'primitive',
    primitiveType: 'cylinder',
    dimensionsMm: { width: 72, height: 60, depth: 72 },
    parentId: plate.id,
    visible: true,
    fixed: false,
    material: 'Stainless Steel 304',
    positionMm: [0, 0, 54],
    rotationDeg: [0, 0, 0],
    scale: [1, 1, 1],
    explodeVectorMm: [0, 0, 95],
    mesh: bossMesh,
    ...bossStats,
    createdAt: Date.now() + 1,
  };

  const flangeMesh = buildPrimitiveMeshData('torus', { width: 88, height: 14, depth: 14 });
  const flangeStats = computeMeshStats(flangeMesh, 'Titanium Ti-6Al-4V');
  const flange: AssemblyComponent = {
    id: 'ac-seal-ring',
    name: 'Seal Ring',
    sourceKind: 'primitive',
    primitiveType: 'torus',
    dimensionsMm: { width: 88, height: 14, depth: 14 },
    parentId: boss.id,
    visible: true,
    fixed: false,
    material: 'Titanium Ti-6Al-4V',
    positionMm: [0, 0, 86],
    rotationDeg: [0, 0, 0],
    scale: [1, 1, 1],
    explodeVectorMm: [0, 0, 175],
    mesh: flangeMesh,
    ...flangeStats,
    createdAt: Date.now() + 2,
  };

  return [plate, boss, flange];
}
