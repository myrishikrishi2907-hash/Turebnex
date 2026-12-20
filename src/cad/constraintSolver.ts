import type {
  ParametricSketchEntity,
  SketchConstraint,
  SketchSolveSummary,
} from '../types/parametric';
import { computeEntityLabel, extractClosedProfiles } from './sketchGeometry';

interface ParamMap {
  entityIdx: Record<string, number>; // offset in parameter vector q (4 slots per entity: x1,y1,x2,y2)
  values: number[];
  fixedMask: boolean[];
}

/**
 * Computes numerical rank of an m x n matrix via Gaussian elimination with partial pivoting.
 */
function matrixRank(mat: number[][], tol = 1e-4): number {
  const m = mat.length;
  if (m === 0) return 0;
  const n = mat[0].length;
  if (n === 0) return 0;
  const a = mat.map((row) => [...row]);
  let rank = 0;

  for (let col = 0; col < n && rank < m; col++) {
    let pivot = rank;
    let best = Math.abs(a[pivot][col]);
    for (let r = rank + 1; r < m; r++) {
      const val = Math.abs(a[r][col]);
      if (val > best) {
        best = val;
        pivot = r;
      }
    }
    if (best < tol) continue;

    if (pivot !== rank) {
      const tmp = a[rank];
      a[rank] = a[pivot];
      a[pivot] = tmp;
    }

    const diag = a[rank][col];
    for (let r = rank + 1; r < m; r++) {
      const factor = a[r][col] / diag;
      if (Math.abs(factor) < 1e-12) continue;
      for (let c = col; c < n; c++) {
        a[r][c] -= factor * a[rank][c];
      }
    }
    rank++;
  }
  return rank;
}

/** Solve linear system A * x = b with Gaussian elimination + partial pivoting. */
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    let best = Math.abs(m[i][i]);
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(m[r][i]) > best) {
        best = Math.abs(m[r][i]);
        pivot = r;
      }
    }
    if (best < 1e-10) return null;
    if (pivot !== i) {
      const tmp = m[i];
      m[i] = m[pivot];
      m[pivot] = tmp;
    }
    for (let r = i + 1; r < n; r++) {
      const factor = m[r][i] / m[i][i];
      for (let c = i; c <= n; c++) {
        m[r][c] -= factor * m[i][c];
      }
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = m[i][n];
    for (let c = i + 1; c < n; c++) {
      sum -= m[i][c] * x[c];
    }
    x[i] = sum / m[i][i];
  }
  return x;
}

function buildParamMap(
  entities: ParametricSketchEntity[],
  constraints: SketchConstraint[],
): ParamMap {
  const entityIdx: Record<string, number> = {};
  const values: number[] = [];
  const fixedMask: boolean[] = [];
  const fixedEntityIds = new Set<string>();

  for (const e of entities) {
    if (e.fixed) fixedEntityIds.add(e.id);
  }
  for (const c of constraints) {
    if (c.kind === 'fixed') {
      c.entityIds.forEach((id) => fixedEntityIds.add(id));
    }
  }

  for (const e of entities) {
    entityIdx[e.id] = values.length;
    values.push(e.x1, e.y1, e.x2, e.y2);
    const isFixed = fixedEntityIds.has(e.id);
    fixedMask.push(isFixed, isFixed, isFixed, isFixed);
  }

  return { entityIdx, values, fixedMask };
}

function getPt(q: number[], base: number, pointIndex = 0): [number, number] {
  if (pointIndex === 1) return [q[base + 2], q[base + 3]];
  return [q[base], q[base + 1]];
}

interface ResidualRow {
  constraintId: string;
  value: number;
}

function evalResiduals(
  q: number[],
  map: ParamMap,
  entitiesById: Record<string, ParametricSketchEntity>,
  constraints: SketchConstraint[],
): ResidualRow[] {
  const rows: ResidualRow[] = [];

  for (const c of constraints) {
    const idA = c.entityIds[0];
    const idB = c.entityIds[1];
    const baseA = map.entityIdx[idA];
    const entA = entitiesById[idA];
    if (baseA === undefined || !entA) continue;

    const ax1 = q[baseA];
    const ay1 = q[baseA + 1];
    const ax2 = q[baseA + 2];
    const ay2 = q[baseA + 3];
    const adx = ax2 - ax1;
    const ady = ay2 - ay1;
    const alen = Math.hypot(adx, ady);

    const baseB = idB ? map.entityIdx[idB] : undefined;
    const entB = idB ? entitiesById[idB] : undefined;
    const bx1 = baseB !== undefined ? q[baseB] : 0;
    const by1 = baseB !== undefined ? q[baseB + 1] : 0;
    const bx2 = baseB !== undefined ? q[baseB + 2] : 0;
    const by2 = baseB !== undefined ? q[baseB + 3] : 0;
    const bdx = bx2 - bx1;
    const bdy = by2 - by1;
    const blen = Math.hypot(bdx, bdy);

    switch (c.kind) {
      case 'horizontal':
        rows.push({ constraintId: c.id, value: ay2 - ay1 });
        break;
      case 'vertical':
        rows.push({ constraintId: c.id, value: ax2 - ax1 });
        break;
      case 'coincident': {
        if (baseB !== undefined) {
          const [px, py] = getPt(q, baseA, c.pointIndices?.[0] ?? 1);
          const [qx, qy] = getPt(q, baseB, c.pointIndices?.[1] ?? 0);
          rows.push({ constraintId: c.id, value: qx - px });
          rows.push({ constraintId: c.id, value: qy - py });
        }
        break;
      }
      case 'parallel': {
        if (baseB !== undefined && alen > 1e-4 && blen > 1e-4) {
          // Cross product of unit directions = sin(theta) scaled to mm
          rows.push({
            constraintId: c.id,
            value: ((adx * bdy - ady * bdx) / (alen * blen)) * 50,
          });
        }
        break;
      }
      case 'perpendicular': {
        if (baseB !== undefined && alen > 1e-4 && blen > 1e-4) {
          rows.push({
            constraintId: c.id,
            value: ((adx * bdx + ady * bdy) / (alen * blen)) * 50,
          });
        }
        break;
      }
      case 'equal': {
        if (baseB !== undefined) {
          rows.push({ constraintId: c.id, value: alen - blen });
        }
        break;
      }
      case 'concentric': {
        if (baseB !== undefined) {
          rows.push({ constraintId: c.id, value: bx1 - ax1 });
          rows.push({ constraintId: c.id, value: by1 - ay1 });
        }
        break;
      }
      case 'tangent': {
        if (baseB !== undefined && entA && entB) {
          // Line tangent to Circle or Circle tangent to Circle
          if (entA.kind === 'circle' && entB.kind === 'circle') {
            const distC = Math.hypot(bx1 - ax1, by1 - ay1);
            rows.push({ constraintId: c.id, value: distC - (alen + blen) });
          } else {
            const circle = entA.kind === 'circle' ? { cx: ax1, cy: ay1, r: alen } : { cx: bx1, cy: by1, r: blen };
            const line = entA.kind === 'circle' ? { x1: bx1, y1: by1, x2: bx2, y2: by2 } : { x1: ax1, y1: ay1, x2: ax2, y2: ay2 };
            const ldx = line.x2 - line.x1;
            const ldy = line.y2 - line.y1;
            const ll = Math.max(1e-5, Math.hypot(ldx, ldy));
            const distLine = Math.abs((circle.cx - line.x1) * ldy - (circle.cy - line.y1) * ldx) / ll;
            rows.push({ constraintId: c.id, value: distLine - circle.r });
          }
        }
        break;
      }
      case 'symmetric': {
        if (baseB !== undefined) {
          if (c.axisRef === 'X') {
            rows.push({ constraintId: c.id, value: bx1 - ax1 });
            rows.push({ constraintId: c.id, value: by1 + ay1 });
          } else {
            // Default symmetry across Y axis
            rows.push({ constraintId: c.id, value: bx1 + ax1 });
            rows.push({ constraintId: c.id, value: by1 - ay1 });
          }
        }
        break;
      }
      case 'fixed': {
        // Handled via fixedMask locking parameters to current positions
        break;
      }
      case 'distance': {
        const target = Math.max(0.5, c.value ?? Math.max(1, alen));
        if (baseB !== undefined) {
          const distCenters = Math.hypot(bx1 - ax1, by1 - ay1);
          rows.push({ constraintId: c.id, value: distCenters - target });
        } else if (entA.kind === 'rect') {
          rows.push({ constraintId: c.id, value: Math.abs(adx) - target });
        } else {
          rows.push({ constraintId: c.id, value: alen - target });
        }
        break;
      }
      case 'radius': {
        const targetR = Math.max(0.5, c.value ?? Math.max(1, alen));
        rows.push({ constraintId: c.id, value: alen - targetR });
        break;
      }
      case 'diameter': {
        const targetD = Math.max(1, c.value ?? Math.max(2, alen * 2));
        rows.push({ constraintId: c.id, value: alen * 2 - targetD });
        break;
      }
      case 'angle': {
        if (baseB !== undefined && alen > 1e-4 && blen > 1e-4) {
          const targetDeg = c.value ?? 90;
          const dot = Math.max(-1, Math.min(1, (adx * bdx + ady * bdy) / (alen * blen)));
          const angleDeg = (Math.acos(dot) * 180) / Math.PI;
          rows.push({ constraintId: c.id, value: (angleDeg - targetDeg) * 0.8 });
        } else if (alen > 1e-4) {
          const targetDeg = c.value ?? 0;
          const angleDeg = (Math.atan2(ady, adx) * 180) / Math.PI;
          let diff = angleDeg - targetDeg;
          while (diff > 180) diff -= 360;
          while (diff < -180) diff += 360;
          rows.push({ constraintId: c.id, value: diff * 0.8 });
        }
        break;
      }
    }
  }

  return rows;
}

export interface SolveSketchOutput {
  entities: ParametricSketchEntity[];
  constraints: SketchConstraint[];
  summary: SketchSolveSummary;
}

/**
 * Real iterative damped Levenberg-Marquardt geometric constraint solver.
 * Moves sketch coordinates to satisfy constraints and reports TRUE DOF and constraint status.
 */
export function solveSketchConstraints(
  entitiesIn: ParametricSketchEntity[],
  constraintsIn: SketchConstraint[],
): SolveSketchOutput {
  const entities = entitiesIn.map((e) => ({ ...e }));
  const constraints = constraintsIn.map((c) => ({ ...c }));
  const entitiesById: Record<string, ParametricSketchEntity> = {};
  for (const e of entities) entitiesById[e.id] = e;

  const map = buildParamMap(entities, constraints);
  const q = [...map.values];
  const freeIndices: number[] = [];
  for (let i = 0; i < q.length; i++) {
    if (!map.fixedMask[i]) freeIndices.push(i);
  }

  const MAX_ITERS = 65;
  const EPS = 1e-4;
  let lambda = 1e-3;
  let iterations = 0;
  let lastRows = evalResiduals(q, map, entitiesById, constraints);
  let lastMaxResidual = lastRows.reduce((m, r) => Math.max(m, Math.abs(r.value)), 0);

  if (lastRows.length > 0 && freeIndices.length > 0) {
    const m = lastRows.length;
    const nFree = freeIndices.length;

    for (let iter = 0; iter < MAX_ITERS; iter++) {
      iterations = iter + 1;
      const rows = evalResiduals(q, map, entitiesById, constraints);
      const errSq = rows.reduce((s, r) => s + r.value * r.value, 0);
      const maxR = rows.reduce((mx, r) => Math.max(mx, Math.abs(r.value)), 0);
      lastRows = rows;
      lastMaxResidual = maxR;
      if (maxR < 0.02) break;

      // Numerical Jacobian wrt free parameters
      const J: number[][] = Array.from({ length: m }, () => new Array(nFree).fill(0));
      for (let col = 0; col < nFree; col++) {
        const qIdx = freeIndices[col];
        const orig = q[qIdx];
        q[qIdx] = orig + EPS;
        const rp = evalResiduals(q, map, entitiesById, constraints);
        q[qIdx] = orig;
        for (let r = 0; r < m; r++) {
          J[r][col] = (rp[r].value - rows[r].value) / EPS;
        }
      }

      // Normal equations: (J^T J + lambda * I) * delta = -J^T * r
      const JTJ: number[][] = Array.from({ length: nFree }, () => new Array(nFree).fill(0));
      const negJTr: number[] = new Array(nFree).fill(0);
      for (let i = 0; i < nFree; i++) {
        let g = 0;
        for (let r = 0; r < m; r++) g -= J[r][i] * rows[r].value;
        negJTr[i] = g;
        for (let j = i; j < nFree; j++) {
          let sum = 0;
          for (let r = 0; r < m; r++) sum += J[r][i] * J[r][j];
          JTJ[i][j] = sum;
          JTJ[j][i] = sum;
        }
        JTJ[i][i] += lambda;
      }

      const delta = solveLinearSystem(JTJ, negJTr);
      if (!delta) break;

      const stepNorm = Math.hypot(...delta);
      if (stepNorm < 1e-5) break;

      const qTrial = [...q];
      for (let col = 0; col < nFree; col++) {
        const step = Math.max(-40, Math.min(40, delta[col]));
        qTrial[freeIndices[col]] += step;
      }
      const trialRows = evalResiduals(qTrial, map, entitiesById, constraints);
      const trialErrSq = trialRows.reduce((s, r) => s + r.value * r.value, 0);

      if (trialErrSq < errSq) {
        for (let i = 0; i < q.length; i++) q[i] = qTrial[i];
        lambda = Math.max(1e-6, lambda * 0.45);
        lastRows = trialRows;
        lastMaxResidual = trialRows.reduce((mx, r) => Math.max(mx, Math.abs(r.value)), 0);
      } else {
        lambda = Math.min(1e4, lambda * 3.2);
      }
    }
  }

  // Compute true Jacobian rank on final configuration for accurate DOF
  let rank = 0;
  if (lastRows.length > 0 && freeIndices.length > 0) {
    const m = lastRows.length;
    const nFree = freeIndices.length;
    const J: number[][] = Array.from({ length: m }, () => new Array(nFree).fill(0));
    for (let col = 0; col < nFree; col++) {
      const qIdx = freeIndices[col];
      const orig = q[qIdx];
      q[qIdx] = orig + EPS;
      const rp = evalResiduals(q, map, entitiesById, constraints);
      q[qIdx] = orig;
      for (let r = 0; r < m; r++) {
        J[r][col] = (rp[r].value - lastRows[r].value) / EPS;
      }
    }
    rank = matrixRank(J, 1e-3);
  }

  // Write solved coordinates back to entities
  for (const e of entities) {
    const base = map.entityIdx[e.id];
    if (base !== undefined) {
      e.x1 = Number(q[base].toFixed(3));
      e.y1 = Number(q[base + 1].toFixed(3));
      e.x2 = Number(q[base + 2].toFixed(3));
      e.y2 = Number(q[base + 3].toFixed(3));
      e.label = computeEntityLabel(e);
    }
  }

  // Per-constraint residual summary
  const maxByConstraint: Record<string, number> = {};
  for (const row of lastRows) {
    maxByConstraint[row.constraintId] = Math.max(
      maxByConstraint[row.constraintId] ?? 0,
      Math.abs(row.value),
    );
  }
  const unsatisfiedIds: string[] = [];
  const solvedConstraints = constraints.map((c) => {
    if (c.kind === 'fixed') return { ...c, satisfied: true, residual: 0 };
    const res = maxByConstraint[c.id] ?? 0;
    const ok = res < 0.25;
    if (!ok) unsatisfiedIds.push(c.id);
    return { ...c, satisfied: ok, residual: Number(res.toFixed(3)) };
  });

  const constraintRows = lastRows.length;
  const redundantCount = Math.max(0, constraintRows - rank);
  const dof = Math.max(0, freeIndices.length - rank);
  const hasConflict = unsatisfiedIds.length > 0 && redundantCount > 0;

  let status: SketchSolveSummary['status'] = 'under-constrained';
  if (entities.length === 0) {
    status = 'under-constrained';
  } else if (hasConflict || (unsatisfiedIds.length > 0 && lastMaxResidual > 1.0 && constraintRows > freeIndices.length)) {
    status = 'over-constrained';
  } else if (dof === 0 && unsatisfiedIds.length === 0) {
    status = 'fully-constrained';
  } else {
    status = 'under-constrained';
  }

  const closedProfileCount = extractClosedProfiles(entities, 24).length;

  return {
    entities,
    constraints: solvedConstraints,
    summary: {
      status,
      dof,
      variables: freeIndices.length,
      constraintRows,
      rank,
      redundantCount,
      iterations,
      maxResidual: Number(lastMaxResidual.toFixed(3)),
      unsatisfiedIds,
      closedProfileCount,
    },
  };
}
