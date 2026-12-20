import type {
  ClosedProfile2D,
  ParametricSketchEntity,
  SketchPlaneDef,
  Vec2,
  Vec3,
} from '../types/parametric';

export function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-9) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function makePlaneBasis(normalIn: Vec3): { normal: Vec3; xAxis: Vec3; yAxis: Vec3 } {
  const normal = normalizeVec3(normalIn);
  const upRef: Vec3 = Math.abs(dotVec3(normal, [0, 0, 1])) > 0.9 ? [0, 1, 0] : [0, 0, 1];
  const xAxis = normalizeVec3(crossVec3(upRef, normal));
  const yAxis = normalizeVec3(crossVec3(normal, xAxis));
  return { normal, xAxis, yAxis };
}

export function createStandardPlane(
  kind: 'XY' | 'XZ' | 'YZ',
  offsetMm = 0,
): SketchPlaneDef {
  switch (kind) {
    case 'XZ':
      return {
        kind: 'XZ',
        label: offsetMm ? `XZ (${offsetMm} mm)` : 'XZ Plane',
        origin: [0, offsetMm, 0],
        normal: [0, -1, 0],
        xAxis: [1, 0, 0],
        yAxis: [0, 0, 1],
        offsetMm,
      };
    case 'YZ':
      return {
        kind: 'YZ',
        label: offsetMm ? `YZ (${offsetMm} mm)` : 'YZ Plane',
        origin: [offsetMm, 0, 0],
        normal: [1, 0, 0],
        xAxis: [0, 1, 0],
        yAxis: [0, 0, 1],
        offsetMm,
      };
    case 'XY':
    default:
      return {
        kind: 'XY',
        label: offsetMm ? `XY (${offsetMm} mm)` : 'XY Plane',
        origin: [0, 0, offsetMm],
        normal: [0, 0, 1],
        xAxis: [1, 0, 0],
        yAxis: [0, 1, 0],
        offsetMm,
      };
  }
}

export function createCustomPlane(
  offsetMm: number,
  tiltXDeg: number,
  tiltYDeg: number,
): SketchPlaneDef {
  const rx = (tiltXDeg * Math.PI) / 180;
  const ry = (tiltYDeg * Math.PI) / 180;
  // Start with +Z normal, rotate around X then Y
  const n1: Vec3 = [0, -Math.sin(rx), Math.cos(rx)];
  const normal = normalizeVec3([
    n1[0] * Math.cos(ry) + n1[2] * Math.sin(ry),
    n1[1],
    -n1[0] * Math.sin(ry) + n1[2] * Math.cos(ry),
  ]);
  const { xAxis, yAxis } = makePlaneBasis(normal);
  return {
    kind: 'custom',
    label: `Custom (${offsetMm}mm, ${tiltXDeg}°/${tiltYDeg}°)`,
    origin: [normal[0] * offsetMm, normal[1] * offsetMm, normal[2] * offsetMm],
    normal,
    xAxis,
    yAxis,
    offsetMm,
    tiltXDeg,
    tiltYDeg,
  };
}

/** CAD (Z-up, mm) → Three.js (Y-up, 1 unit = 100mm) */
export function cadToThree(v: Vec3): Vec3 {
  return [v[0] / 100, v[2] / 100, -v[1] / 100];
}

/** Three.js (Y-up, 1 unit = 100mm) → CAD (Z-up, mm) */
export function threeToCad(v: Vec3): Vec3 {
  return [v[0] * 100, -v[2] * 100, v[1] * 100];
}

/** Three.js normal (Y-up) → CAD unit normal (Z-up) */
export function threeNormalToCad(n: Vec3): Vec3 {
  return normalizeVec3([n[0], -n[2], n[1]]);
}

/** Sketch 2D point → CAD 3D mm point */
export function sketchToCad3D(p: Vec2, plane: SketchPlaneDef, extraDepth = 0): Vec3 {
  return [
    plane.origin[0] + p[0] * plane.xAxis[0] + p[1] * plane.yAxis[0] + extraDepth * plane.normal[0],
    plane.origin[1] + p[0] * plane.xAxis[1] + p[1] * plane.yAxis[1] + extraDepth * plane.normal[1],
    plane.origin[2] + p[0] * plane.xAxis[2] + p[1] * plane.yAxis[2] + extraDepth * plane.normal[2],
  ];
}

export function signedPolygonArea(pts: Vec2[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area * 0.5;
}

export function ensureCCW(pts: Vec2[]): Vec2[] {
  return signedPolygonArea(pts) < 0 ? [...pts].reverse() : [...pts];
}

export function ensureCW(pts: Vec2[]): Vec2[] {
  return signedPolygonArea(pts) > 0 ? [...pts].reverse() : [...pts];
}

export function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function circleFrom3Points(p1: Vec2, p2: Vec2, p3: Vec2): { cx: number; cy: number; r: number } | null {
  const ax = p1[0];
  const ay = p1[1];
  const bx = p2[0];
  const by = p2[1];
  const cx = p3[0];
  const cy = p3[1];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-6) return null;
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  return { cx: ux, cy: uy, r: Math.hypot(ax - ux, ay - uy) };
}

export function catmullRomSample(pts: Vec2[], samplesPerSeg = 10): Vec2[] {
  if (pts.length < 2) return pts;
  if (pts.length === 2) return pts;
  const out: Vec2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function sampleArcPoints(ent: ParametricSketchEntity, segments = 24): Vec2[] {
  if (ent.kind === 'arc') {
    const cx = ent.x1;
    const cy = ent.y1;
    const r = Math.max(0.5, Math.hypot(ent.x2 - cx, ent.y2 - cy));
    const a1 = Math.atan2(ent.y2 - cy, ent.x2 - cx);
    const a2 =
      ent.x3 !== undefined && ent.y3 !== undefined
        ? Math.atan2(ent.y3 - cy, ent.x3 - cx)
        : a1 + Math.PI * 0.5;
    let delta = a2 - a1;
    while (delta < 0) delta += Math.PI * 2;
    if (delta < 0.05) delta = Math.PI * 0.5;
    const out: Vec2[] = [];
    for (let i = 0; i <= segments; i++) {
      const a = a1 + (delta * i) / segments;
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return out;
  }

  if (ent.kind === 'arc3pt' && ent.x3 !== undefined && ent.y3 !== undefined) {
    const circle = circleFrom3Points([ent.x1, ent.y1], [ent.x2, ent.y2], [ent.x3, ent.y3]);
    if (!circle) {
      return [
        [ent.x1, ent.y1],
        [ent.x3, ent.y3],
        [ent.x2, ent.y2],
      ];
    }
    const { cx, cy, r } = circle;
    const aStart = Math.atan2(ent.y1 - cy, ent.x1 - cx);
    const aMid = Math.atan2(ent.y3 - cy, ent.x3 - cx);
    const aEnd = Math.atan2(ent.y2 - cy, ent.x2 - cx);
    const norm = (a: number) => {
      let d = a - aStart;
      while (d < 0) d += Math.PI * 2;
      return d;
    };
    const midRel = norm(aMid);
    const endRel = norm(aEnd);
    const sweep = midRel <= endRel ? endRel : endRel - Math.PI * 2;
    const out: Vec2[] = [];
    for (let i = 0; i <= segments; i++) {
      const a = aStart + (sweep * i) / segments;
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return out;
  }

  return [
    [ent.x1, ent.y1],
    [ent.x2, ent.y2],
  ];
}

/** Convert a closed primitive entity into a CCW polygon loop in mm. */
export function entityToClosedLoop(ent: ParametricSketchEntity, segments = 40): Vec2[] | null {
  if (ent.construction || ent.kind === 'centerline') return null;

  switch (ent.kind) {
    case 'rect': {
      const xMin = Math.min(ent.x1, ent.x2);
      const xMax = Math.max(ent.x1, ent.x2);
      const yMin = Math.min(ent.y1, ent.y2);
      const yMax = Math.max(ent.y1, ent.y2);
      if (xMax - xMin < 0.1 || yMax - yMin < 0.1) return null;
      return [
        [xMin, yMin],
        [xMax, yMin],
        [xMax, yMax],
        [xMin, yMax],
      ];
    }
    case 'circle': {
      const r = Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1);
      if (r < 0.1) return null;
      const pts: Vec2[] = [];
      for (let i = 0; i < segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        pts.push([ent.x1 + Math.cos(a) * r, ent.y1 + Math.sin(a) * r]);
      }
      return pts;
    }
    case 'ellipse': {
      const rx = Math.max(0.1, Math.abs(ent.x2 - ent.x1));
      const ry = Math.max(0.1, Math.abs(ent.y2 - ent.y1));
      const pts: Vec2[] = [];
      for (let i = 0; i < segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        pts.push([ent.x1 + Math.cos(a) * rx, ent.y1 + Math.sin(a) * ry]);
      }
      return pts;
    }
    case 'polygon': {
      const sides = Math.max(3, Math.min(24, Math.round(ent.sides ?? 6)));
      const r = Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1);
      if (r < 0.1) return null;
      const startAngle = Math.atan2(ent.y2 - ent.y1, ent.x2 - ent.x1);
      const pts: Vec2[] = [];
      for (let i = 0; i < sides; i++) {
        const a = startAngle + (i / sides) * Math.PI * 2;
        pts.push([ent.x1 + Math.cos(a) * r, ent.y1 + Math.sin(a) * r]);
      }
      return ensureCCW(pts);
    }
    case 'slot': {
      const dx = ent.x2 - ent.x1;
      const dy = ent.y2 - ent.y1;
      const len = Math.hypot(dx, dy);
      if (len < 0.1) return null;
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;
      const halfW =
        ent.x3 !== undefined && ent.y3 !== undefined
          ? Math.max(1, Math.abs((ent.x3 - ent.x1) * nx + (ent.y3 - ent.y1) * ny))
          : Math.max(4, Math.min(25, len * 0.25));
      const baseAngle = Math.atan2(ny, nx);
      const semiSeg = Math.max(8, Math.round(segments / 2));
      const pts: Vec2[] = [];
      for (let i = 0; i <= semiSeg; i++) {
        const a = baseAngle - Math.PI + (i / semiSeg) * Math.PI;
        pts.push([ent.x1 + Math.cos(a) * halfW, ent.y1 + Math.sin(a) * halfW]);
      }
      for (let i = 0; i <= semiSeg; i++) {
        const a = baseAngle + (i / semiSeg) * Math.PI;
        pts.push([ent.x2 + Math.cos(a) * halfW, ent.y2 + Math.sin(a) * halfW]);
      }
      return ensureCCW(pts);
    }
    case 'polyline': {
      const pts = ent.points ?? [];
      if (pts.length >= 3) {
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 2.5) {
          return ensureCCW(pts.slice(0, -1));
        }
      }
      return null;
    }
    case 'spline': {
      const pts = ent.points ?? [];
      if (pts.length >= 3) {
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 2.5) {
          return ensureCCW(catmullRomSample(pts, 8).slice(0, -1));
        }
      }
      return null;
    }
    default:
      return null;
  }
}

/** Extract closed loops from chained line / arc / arc3pt / open polyline segments. */
function chainOpenSegmentsToLoops(entities: ParametricSketchEntity[]): { loops: Vec2[][]; ids: string[][] } {
  const segs: { id: string; pts: Vec2[]; used: boolean }[] = [];
  for (const ent of entities) {
    if (ent.construction || ent.kind === 'centerline') continue;
    if (ent.kind === 'line') {
      segs.push({ id: ent.id, pts: [[ent.x1, ent.y1], [ent.x2, ent.y2]], used: false });
    } else if (ent.kind === 'arc' || ent.kind === 'arc3pt') {
      segs.push({ id: ent.id, pts: sampleArcPoints(ent, 18), used: false });
    } else if (ent.kind === 'polyline' && ent.points && ent.points.length >= 2) {
      const f = ent.points[0];
      const l = ent.points[ent.points.length - 1];
      if (Math.hypot(f[0] - l[0], f[1] - l[1]) >= 2.5) {
        segs.push({ id: ent.id, pts: ent.points, used: false });
      }
    }
  }

  const TOL = 2.0;
  const loops: Vec2[][] = [];
  const ids: string[][] = [];

  for (let i = 0; i < segs.length; i++) {
    if (segs[i].used) continue;
    segs[i].used = true;
    const chain: Vec2[] = [...segs[i].pts];
    const usedIds: string[] = [segs[i].id];
    let closed = false;

    for (let guard = 0; guard < segs.length; guard++) {
      const head = chain[0];
      const tail = chain[chain.length - 1];
      if (chain.length >= 3 && Math.hypot(tail[0] - head[0], tail[1] - head[1]) <= TOL) {
        closed = true;
        break;
      }

      let found = false;
      for (const s of segs) {
        if (s.used) continue;
        const sf = s.pts[0];
        const sl = s.pts[s.pts.length - 1];
        if (Math.hypot(sf[0] - tail[0], sf[1] - tail[1]) <= TOL) {
          s.used = true;
          chain.push(...s.pts.slice(1));
          usedIds.push(s.id);
          found = true;
          break;
        }
        if (Math.hypot(sl[0] - tail[0], sl[1] - tail[1]) <= TOL) {
          s.used = true;
          chain.push(...[...s.pts].reverse().slice(1));
          usedIds.push(s.id);
          found = true;
          break;
        }
      }
      if (!found) break;
    }

    if (closed && chain.length >= 3) {
      const clean = chain.slice(0, -1);
      if (Math.abs(signedPolygonArea(clean)) > 1.0) {
        loops.push(ensureCCW(clean));
        ids.push(usedIds);
      }
    }
  }

  return { loops, ids };
}

/**
 * Extracts closed 2D profiles and automatically nests inner contours as holes.
 * For example: Rectangle + inner Circle → 1 ClosedProfile2D with outer rect + hole circle.
 */
export function extractClosedProfiles(entities: ParametricSketchEntity[], segments = 40): ClosedProfile2D[] {
  const raw: { loop: Vec2[]; absArea: number; sourceIds: string[] }[] = [];

  for (const ent of entities) {
    const loop = entityToClosedLoop(ent, segments);
    if (loop && loop.length >= 3) {
      const absArea = Math.abs(signedPolygonArea(loop));
      if (absArea > 1.0) {
        raw.push({ loop: ensureCCW(loop), absArea, sourceIds: [ent.id] });
      }
    }
  }

  const chained = chainOpenSegmentsToLoops(entities);
  chained.loops.forEach((loop, idx) => {
    raw.push({
      loop,
      absArea: Math.abs(signedPolygonArea(loop)),
      sourceIds: chained.ids[idx],
    });
  });

  // Sort largest first so parents precede inner holes
  raw.sort((a, b) => b.absArea - a.absArea);

  const depth: number[] = new Array(raw.length).fill(0);
  const parent: number[] = new Array(raw.length).fill(-1);

  for (let i = 0; i < raw.length; i++) {
    const probe = raw[i].loop[0];
    for (let j = i - 1; j >= 0; j--) {
      if (pointInPolygon(probe, raw[j].loop)) {
        parent[i] = j;
        depth[i] = depth[j] + 1;
        break;
      }
    }
  }

  const profiles: ClosedProfile2D[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (depth[i] % 2 === 0) {
      const holes: Vec2[][] = [];
      let netArea = raw[i].absArea;
      const srcIds = [...raw[i].sourceIds];
      for (let k = 0; k < raw.length; k++) {
        if (parent[k] === i && depth[k] % 2 === 1) {
          holes.push(ensureCW(raw[k].loop));
          netArea -= raw[k].absArea;
          srcIds.push(...raw[k].sourceIds);
        }
      }
      profiles.push({
        id: `prof-${i}`,
        outer: raw[i].loop,
        holes,
        areaMm2: Math.max(0, netArea),
        sourceEntityIds: srcIds,
      });
    }
  }

  return profiles;
}

export interface SketchProfileDiagnostic {
  valid: boolean;
  closedProfileCount: number;
  holeCount: number;
  totalEntities: number;
  drawableEntities: number;
  openSegmentCount: number;
  minGapMm: number | null;
  reason: string;
}

/**
 * Inspects a sketch's entities and explains cleanly whether it can be turned into a 3D solid.
 * Never fabricates fallback profiles when the user's sketch is empty or open.
 */
export function diagnoseSketchProfiles(
  entities: ParametricSketchEntity[],
  segments = 40,
): SketchProfileDiagnostic {
  const drawable = entities.filter((e) => !e.construction && e.kind !== 'centerline');
  if (drawable.length === 0) {
    return {
      valid: false,
      closedProfileCount: 0,
      holeCount: 0,
      totalEntities: entities.length,
      drawableEntities: 0,
      openSegmentCount: 0,
      minGapMm: null,
      reason: 'Sketch has no solid profile geometry. Draw a Rectangle, Circle, Polygon, Slot, or closed loop of Lines/Arcs.',
    };
  }

  const profiles = extractClosedProfiles(entities, segments);
  const holeCount = profiles.reduce((sum, p) => sum + p.holes.length, 0);
  if (profiles.length > 0) {
    return {
      valid: true,
      closedProfileCount: profiles.length,
      holeCount,
      totalEntities: entities.length,
      drawableEntities: drawable.length,
      openSegmentCount: 0,
      minGapMm: 0,
      reason: `Ready: ${profiles.length} closed profile${profiles.length === 1 ? '' : 's'}${holeCount > 0 ? ` (${holeCount} inner hole${holeCount === 1 ? '' : 's'})` : ''}.`,
    };
  }

  // Count open linear/arc/polyline segments and estimate closest unclosed endpoint gap
  const openSegs = drawable.filter(
    (e) => e.kind === 'line' || e.kind === 'arc' || e.kind === 'arc3pt' || e.kind === 'polyline' || e.kind === 'spline',
  );
  const endpoints: Vec2[] = [];
  for (const e of openSegs) {
    if ((e.kind === 'polyline' || e.kind === 'spline') && e.points && e.points.length >= 2) {
      endpoints.push(e.points[0], e.points[e.points.length - 1]);
    } else {
      endpoints.push([e.x1, e.y1], [e.x2, e.y2]);
    }
  }

  // Find endpoints that have no partner within 2.0 mm (true open ends)
  const dangling: Vec2[] = [];
  for (let i = 0; i < endpoints.length; i++) {
    let matched = false;
    for (let j = 0; j < endpoints.length; j++) {
      if (i === j) continue;
      if (Math.hypot(endpoints[i][0] - endpoints[j][0], endpoints[i][1] - endpoints[j][1]) <= 2.0) {
        matched = true;
        break;
      }
    }
    if (!matched) dangling.push(endpoints[i]);
  }

  let minGapMm: number | null = null;
  if (dangling.length >= 2) {
    minGapMm = Infinity;
    for (let i = 0; i < dangling.length; i++) {
      for (let j = i + 1; j < dangling.length; j++) {
        const d = Math.hypot(dangling[i][0] - dangling[j][0], dangling[i][1] - dangling[j][1]);
        if (d < minGapMm) minGapMm = d;
      }
    }
    if (!Number.isFinite(minGapMm)) minGapMm = null;
  }

  const gapText =
    minGapMm !== null && minGapMm > 2.0
      ? ` Closest open gap is ${minGapMm.toFixed(1)} mm (tolerance 2.0 mm).`
      : '';
  const reason =
    openSegs.length > 0
      ? `Open profile detected: ${openSegs.length} segment${openSegs.length === 1 ? '' : 's'} do not form a closed loop.${gapText} Connect endpoints with snapping or draw a closed shape.`
      : 'Sketch entities have zero or degenerate area. Resize geometry above 1 mm² before extruding.';

  return {
    valid: false,
    closedProfileCount: 0,
    holeCount: 0,
    totalEntities: entities.length,
    drawableEntities: drawable.length,
    openSegmentCount: openSegs.length,
    minGapMm,
    reason,
  };
}

/** Extract an open path polyline (used by Sweep) from a sketch. */
export function extractOpenPath(entities: ParametricSketchEntity[]): Vec2[] {
  const usable = entities.filter((e) => !e.construction && e.kind !== 'centerline');
  for (const e of usable) {
    if (e.kind === 'spline' && e.points && e.points.length >= 2) {
      return catmullRomSample(e.points, 12);
    }
    if (e.kind === 'polyline' && e.points && e.points.length >= 2) {
      return e.points;
    }
    if (e.kind === 'arc' || e.kind === 'arc3pt') {
      return sampleArcPoints(e, 24);
    }
    if (e.kind === 'line') {
      return [[e.x1, e.y1], [e.x2, e.y2]];
    }
  }
  return [];
}

/** Snap point engine: endpoint, midpoint, center, grid. */
export type SnapKind = 'none' | 'endpoint' | 'midpoint' | 'center' | 'grid';

export interface SnapResult {
  point: Vec2;
  kind: SnapKind;
}

export function findSnapPoint(
  raw: Vec2,
  entities: ParametricSketchEntity[],
  gridSnap: boolean,
  gridSizeMm: number,
  tolerance = 7,
): SnapResult {
  let best: SnapResult = { point: raw, kind: 'none' };
  let bestDist = tolerance;

  const check = (p: Vec2, kind: SnapKind) => {
    const d = Math.hypot(p[0] - raw[0], p[1] - raw[1]);
    if (d < bestDist) {
      bestDist = d;
      best = { point: p, kind };
    }
  };

  for (const e of entities) {
    if (e.kind === 'circle' || e.kind === 'ellipse' || e.kind === 'polygon' || e.kind === 'arc') {
      check([e.x1, e.y1], 'center');
    }
    if (e.kind === 'line' || e.kind === 'centerline' || e.kind === 'slot' || e.kind === 'arc3pt') {
      check([e.x1, e.y1], 'endpoint');
      check([e.x2, e.y2], 'endpoint');
      check([(e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2], 'midpoint');
      if (e.x3 !== undefined && e.y3 !== undefined && e.kind === 'arc3pt') {
        check([e.x3, e.y3], 'endpoint');
      }
    }
    if (e.kind === 'rect') {
      const x1 = Math.min(e.x1, e.x2);
      const x2 = Math.max(e.x1, e.x2);
      const y1 = Math.min(e.y1, e.y2);
      const y2 = Math.max(e.y1, e.y2);
      check([x1, y1], 'endpoint');
      check([x2, y1], 'endpoint');
      check([x2, y2], 'endpoint');
      check([x1, y2], 'endpoint');
      check([(x1 + x2) / 2, (y1 + y2) / 2], 'center');
      check([(x1 + x2) / 2, y1], 'midpoint');
      check([(x1 + x2) / 2, y2], 'midpoint');
      check([x1, (y1 + y2) / 2], 'midpoint');
      check([x2, (y1 + y2) / 2], 'midpoint');
    }
    if ((e.kind === 'polyline' || e.kind === 'spline') && e.points) {
      e.points.forEach((p) => check(p, 'endpoint'));
    }
  }

  if (best.kind !== 'none') return best;

  if (gridSnap && gridSizeMm > 0) {
    return {
      point: [
        Math.round(raw[0] / gridSizeMm) * gridSizeMm,
        Math.round(raw[1] / gridSizeMm) * gridSizeMm,
      ],
      kind: 'grid',
    };
  }
  return best;
}

/** Auto label for newly drawn or updated entity. */
export function computeEntityLabel(ent: ParametricSketchEntity): string {
  const dist = Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1);
  switch (ent.kind) {
    case 'circle':
      return `Ø${Math.round(dist * 2)}`;
    case 'rect':
      return `${Math.abs(Math.round(ent.x2 - ent.x1))} × ${Math.abs(Math.round(ent.y2 - ent.y1))}`;
    case 'ellipse':
      return `${Math.abs(Math.round(ent.x2 - ent.x1) * 2)} × ${Math.abs(Math.round(ent.y2 - ent.y1) * 2)}`;
    case 'polygon':
      return `${ent.sides ?? 6}-gon R${Math.round(dist)}`;
    case 'slot':
      return `Slot L${Math.round(dist)}`;
    case 'arc':
    case 'arc3pt':
      return `Arc`;
    case 'centerline':
      return `CL`;
    case 'spline':
      return `Spline (${ent.points?.length ?? 0} pt)`;
    case 'polyline':
      return `Poly (${ent.points?.length ?? 0} pt)`;
    case 'line':
    default:
      return `${Math.round(dist)} mm`;
  }
}

/* ============================================================
 * REAL 2D SKETCH EDITING OPERATIONS
 * ============================================================ */

export function translateEntity(ent: ParametricSketchEntity, dx: number, dy: number): ParametricSketchEntity {
  return {
    ...ent,
    x1: ent.x1 + dx,
    y1: ent.y1 + dy,
    x2: ent.x2 + dx,
    y2: ent.y2 + dy,
    x3: ent.x3 !== undefined ? ent.x3 + dx : undefined,
    y3: ent.y3 !== undefined ? ent.y3 + dy : undefined,
    points: ent.points?.map(([x, y]) => [x + dx, y + dy]),
  };
}

export function rotateEntity(
  ent: ParametricSketchEntity,
  center: Vec2,
  angleDeg: number,
): ParametricSketchEntity {
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const rot = (x: number, y: number): Vec2 => {
    const dx = x - center[0];
    const dy = y - center[1];
    return [center[0] + dx * c - dy * s, center[1] + dx * s + dy * c];
  };
  const [x1, y1] = rot(ent.x1, ent.y1);
  const [x2, y2] = rot(ent.x2, ent.y2);
  const p3 = ent.x3 !== undefined && ent.y3 !== undefined ? rot(ent.x3, ent.y3) : undefined;
  return {
    ...ent,
    x1,
    y1,
    x2,
    y2,
    x3: p3 ? p3[0] : undefined,
    y3: p3 ? p3[1] : undefined,
    points: ent.points?.map(([x, y]) => rot(x, y)),
  };
}

export function mirrorEntityAcrossAxis(
  ent: ParametricSketchEntity,
  axis: 'X' | 'Y',
): ParametricSketchEntity {
  const m = (x: number, y: number): Vec2 => (axis === 'X' ? [x, -y] : [-x, y]);
  const [x1, y1] = m(ent.x1, ent.y1);
  const [x2, y2] = m(ent.x2, ent.y2);
  const p3 = ent.x3 !== undefined && ent.y3 !== undefined ? m(ent.x3, ent.y3) : undefined;
  return {
    ...ent,
    id: `sk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    x1,
    y1,
    x2,
    y2,
    x3: p3 ? p3[0] : undefined,
    y3: p3 ? p3[1] : undefined,
    points: ent.points?.map(([x, y]) => m(x, y)),
  };
}

export function offsetSketchEntity(
  ent: ParametricSketchEntity,
  distanceMm: number,
): ParametricSketchEntity {
  const newId = `sk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
  if (ent.kind === 'circle' || ent.kind === 'polygon') {
    const dx = ent.x2 - ent.x1;
    const dy = ent.y2 - ent.y1;
    const r = Math.max(1, Math.hypot(dx, dy));
    const nextR = Math.max(1, r + distanceMm);
    const scale = nextR / r;
    const res = { ...ent, id: newId, x2: ent.x1 + dx * scale, y2: ent.y1 + dy * scale };
    return { ...res, label: computeEntityLabel(res) };
  }
  if (ent.kind === 'rect') {
    const xMin = Math.min(ent.x1, ent.x2) - distanceMm;
    const xMax = Math.max(ent.x1, ent.x2) + distanceMm;
    const yMin = Math.min(ent.y1, ent.y2) - distanceMm;
    const yMax = Math.max(ent.y1, ent.y2) + distanceMm;
    if (xMax - xMin < 2 || yMax - yMin < 2) return { ...ent, id: newId };
    const res = { ...ent, id: newId, x1: xMin, y1: yMin, x2: xMax, y2: yMax };
    return { ...res, label: computeEntityLabel(res) };
  }
  if (ent.kind === 'line' || ent.kind === 'centerline') {
    const dx = ent.x2 - ent.x1;
    const dy = ent.y2 - ent.y1;
    const len = Math.max(1e-5, Math.hypot(dx, dy));
    const nx = (-dy / len) * distanceMm;
    const ny = (dx / len) * distanceMm;
    const res = { ...ent, id: newId, x1: ent.x1 + nx, y1: ent.y1 + ny, x2: ent.x2 + nx, y2: ent.y2 + ny };
    return { ...res, label: computeEntityLabel(res) };
  }
  return translateEntity({ ...ent, id: newId }, distanceMm, distanceMm);
}

function lineLineIntersection(
  a: ParametricSketchEntity,
  b: ParametricSketchEntity,
): { x: number; y: number; t: number; u: number } | null {
  const x1 = a.x1;
  const y1 = a.y1;
  const x2 = a.x2;
  const y2 = a.y2;
  const x3 = b.x1;
  const y3 = b.y1;
  const x4 = b.x2;
  const y4 = b.y2;
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < 1e-6) return null;
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;
  return { x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1), t, u };
}

/** Trim a line at the nearest intersection with other lines/entities. */
export function trimLineEntity(
  target: ParametricSketchEntity,
  others: ParametricSketchEntity[],
  clickPt: Vec2,
): ParametricSketchEntity | null {
  if (target.kind !== 'line') return null;
  const hits: { x: number; y: number; t: number }[] = [];
  for (const o of others) {
    if (o.id === target.id) continue;
    if (o.kind === 'line' || o.kind === 'centerline') {
      const inter = lineLineIntersection(target, o);
      if (inter && inter.t > 0.01 && inter.t < 0.99 && inter.u >= -0.02 && inter.u <= 1.02) {
        hits.push({ x: inter.x, y: inter.y, t: inter.t });
      }
    }
  }
  if (hits.length === 0) return null;
  hits.sort((a, b) => a.t - b.t);
  const dx = target.x2 - target.x1;
  const dy = target.y2 - target.y1;
  const clickT = ((clickPt[0] - target.x1) * dx + (clickPt[1] - target.y1) * dy) / (dx * dx + dy * dy + 1e-9);
  if (clickT < hits[0].t) {
    const res = { ...target, x1: hits[0].x, y1: hits[0].y };
    return { ...res, label: computeEntityLabel(res) };
  }
  const last = hits[hits.length - 1];
  const res = { ...target, x2: last.x, y2: last.y };
  return { ...res, label: computeEntityLabel(res) };
}

/** Extend a line forward toward the nearest intersecting line. */
export function extendLineEntity(
  target: ParametricSketchEntity,
  others: ParametricSketchEntity[],
  clickPt: Vec2,
): ParametricSketchEntity | null {
  if (target.kind !== 'line') return null;
  const d1 = Math.hypot(clickPt[0] - target.x1, clickPt[1] - target.y1);
  const d2 = Math.hypot(clickPt[0] - target.x2, clickPt[1] - target.y2);
  const extendEnd = d2 <= d1;

  let bestHit: { x: number; y: number; dist: number } | null = null;
  for (const o of others) {
    if (o.id === target.id || (o.kind !== 'line' && o.kind !== 'centerline')) continue;
    const inter = lineLineIntersection(target, o);
    if (!inter || inter.u < -0.05 || inter.u > 1.05) continue;
    if (extendEnd && inter.t > 1.01) {
      const dist = Math.hypot(inter.x - target.x2, inter.y - target.y2);
      if (!bestHit || dist < bestHit.dist) bestHit = { x: inter.x, y: inter.y, dist };
    } else if (!extendEnd && inter.t < -0.01) {
      const dist = Math.hypot(inter.x - target.x1, inter.y - target.y1);
      if (!bestHit || dist < bestHit.dist) bestHit = { x: inter.x, y: inter.y, dist };
    }
  }
  if (!bestHit) return null;
  const res = extendEnd
    ? { ...target, x2: bestHit.x, y2: bestHit.y }
    : { ...target, x1: bestHit.x, y1: bestHit.y };
  return { ...res, label: computeEntityLabel(res) };
}

/** Real corner chamfer between two lines. */
export function chamferTwoLines(
  a: ParametricSketchEntity,
  b: ParametricSketchEntity,
  distMm = 10,
): { a: ParametricSketchEntity; b: ParametricSketchEntity; chamferLine: ParametricSketchEntity } | null {
  if (a.kind !== 'line' || b.kind !== 'line') return null;
  const inter = lineLineIntersection(a, b);
  if (!inter) return null;
  const corner: Vec2 = [inter.x, inter.y];
  const aFarEnd =
    Math.hypot(a.x1 - corner[0], a.y1 - corner[1]) > Math.hypot(a.x2 - corner[0], a.y2 - corner[1])
      ? ([a.x1, a.y1] as Vec2)
      : ([a.x2, a.y2] as Vec2);
  const bFarEnd =
    Math.hypot(b.x1 - corner[0], b.y1 - corner[1]) > Math.hypot(b.x2 - corner[0], b.y2 - corner[1])
      ? ([b.x1, b.y1] as Vec2)
      : ([b.x2, b.y2] as Vec2);
  const aLen = Math.max(1e-5, Math.hypot(aFarEnd[0] - corner[0], aFarEnd[1] - corner[1]));
  const bLen = Math.max(1e-5, Math.hypot(bFarEnd[0] - corner[0], bFarEnd[1] - corner[1]));
  const d = Math.min(distMm, aLen * 0.48, bLen * 0.48);
  const pa: Vec2 = [
    corner[0] + ((aFarEnd[0] - corner[0]) / aLen) * d,
    corner[1] + ((aFarEnd[1] - corner[1]) / aLen) * d,
  ];
  const pb: Vec2 = [
    corner[0] + ((bFarEnd[0] - corner[0]) / bLen) * d,
    corner[1] + ((bFarEnd[1] - corner[1]) / bLen) * d,
  ];
  const nextA: ParametricSketchEntity = { ...a, x1: aFarEnd[0], y1: aFarEnd[1], x2: pa[0], y2: pa[1] };
  const nextB: ParametricSketchEntity = { ...b, x1: pb[0], y1: pb[1], x2: bFarEnd[0], y2: bFarEnd[1] };
  const chamferLine: ParametricSketchEntity = {
    id: `sk-ch-${Date.now()}`,
    kind: 'line',
    x1: pa[0],
    y1: pa[1],
    x2: pb[0],
    y2: pb[1],
    label: `CH${Math.round(d)}`,
  };
  return {
    a: { ...nextA, label: computeEntityLabel(nextA) },
    b: { ...nextB, label: computeEntityLabel(nextB) },
    chamferLine,
  };
}

/** Real corner fillet (3-point tangent arc) between two lines. */
export function filletTwoLines(
  a: ParametricSketchEntity,
  b: ParametricSketchEntity,
  radiusMm = 10,
): { a: ParametricSketchEntity; b: ParametricSketchEntity; arc: ParametricSketchEntity } | null {
  if (a.kind !== 'line' || b.kind !== 'line') return null;
  const inter = lineLineIntersection(a, b);
  if (!inter) return null;
  const corner: Vec2 = [inter.x, inter.y];
  const aFarEnd =
    Math.hypot(a.x1 - corner[0], a.y1 - corner[1]) > Math.hypot(a.x2 - corner[0], a.y2 - corner[1])
      ? ([a.x1, a.y1] as Vec2)
      : ([a.x2, a.y2] as Vec2);
  const bFarEnd =
    Math.hypot(b.x1 - corner[0], b.y1 - corner[1]) > Math.hypot(b.x2 - corner[0], b.y2 - corner[1])
      ? ([b.x1, b.y1] as Vec2)
      : ([b.x2, b.y2] as Vec2);
  const aLen = Math.max(1e-5, Math.hypot(aFarEnd[0] - corner[0], aFarEnd[1] - corner[1]));
  const bLen = Math.max(1e-5, Math.hypot(bFarEnd[0] - corner[0], bFarEnd[1] - corner[1]));
  const ua: Vec2 = [(aFarEnd[0] - corner[0]) / aLen, (aFarEnd[1] - corner[1]) / aLen];
  const ub: Vec2 = [(bFarEnd[0] - corner[0]) / bLen, (bFarEnd[1] - corner[1]) / bLen];
  const cosTheta = Math.max(-0.99, Math.min(0.99, ua[0] * ub[0] + ua[1] * ub[1]));
  const theta = Math.acos(cosTheta);
  const tanHalf = Math.tan(theta / 2);
  if (tanHalf < 0.05) return null;
  const d = Math.min(radiusMm / tanHalf, aLen * 0.45, bLen * 0.45);
  const actualR = d * tanHalf;
  const pa: Vec2 = [corner[0] + ua[0] * d, corner[1] + ua[1] * d];
  const pb: Vec2 = [corner[0] + ub[0] * d, corner[1] + ub[1] * d];
  const bisLen = Math.max(1e-5, Math.hypot(ua[0] + ub[0], ua[1] + ub[1]));
  const bis: Vec2 = [(ua[0] + ub[0]) / bisLen, (ua[1] + ub[1]) / bisLen];
  const centerDist = actualR / Math.sin(theta / 2);
  const center: Vec2 = [corner[0] + bis[0] * centerDist, corner[1] + bis[1] * centerDist];
  const midPt: Vec2 = [
    center[0] - bis[0] * actualR,
    center[1] - bis[1] * actualR,
  ];

  const nextA: ParametricSketchEntity = { ...a, x1: aFarEnd[0], y1: aFarEnd[1], x2: pa[0], y2: pa[1] };
  const nextB: ParametricSketchEntity = { ...b, x1: pb[0], y1: pb[1], x2: bFarEnd[0], y2: bFarEnd[1] };
  const arc: ParametricSketchEntity = {
    id: `sk-fl-${Date.now()}`,
    kind: 'arc3pt',
    x1: pa[0],
    y1: pa[1],
    x2: pb[0],
    y2: pb[1],
    x3: midPt[0],
    y3: midPt[1],
    label: `R${Math.round(actualR)}`,
  };
  return {
    a: { ...nextA, label: computeEntityLabel(nextA) },
    b: { ...nextB, label: computeEntityLabel(nextB) },
    arc,
  };
}

/** Distance from point to entity for hit testing. */
export function distanceToEntity(pt: Vec2, ent: ParametricSketchEntity): number {
  const distSeg = (ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) return Math.hypot(pt[0] - ax, pt[1] - ay);
    const t = Math.max(0, Math.min(1, ((pt[0] - ax) * dx + (pt[1] - ay) * dy) / l2));
    return Math.hypot(pt[0] - (ax + t * dx), pt[1] - (ay + t * dy));
  };

  switch (ent.kind) {
    case 'line':
    case 'centerline':
      return distSeg(ent.x1, ent.y1, ent.x2, ent.y2);
    case 'circle':
    case 'polygon': {
      const r = Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1);
      return Math.abs(Math.hypot(pt[0] - ent.x1, pt[1] - ent.y1) - r);
    }
    case 'ellipse': {
      const rx = Math.max(1, Math.abs(ent.x2 - ent.x1));
      const ry = Math.max(1, Math.abs(ent.y2 - ent.y1));
      const norm = Math.hypot((pt[0] - ent.x1) / rx, (pt[1] - ent.y1) / ry);
      return Math.abs(norm - 1) * Math.min(rx, ry);
    }
    case 'rect': {
      const x1 = Math.min(ent.x1, ent.x2);
      const x2 = Math.max(ent.x1, ent.x2);
      const y1 = Math.min(ent.y1, ent.y2);
      const y2 = Math.max(ent.y1, ent.y2);
      return Math.min(
        distSeg(x1, y1, x2, y1),
        distSeg(x2, y1, x2, y2),
        distSeg(x2, y2, x1, y2),
        distSeg(x1, y2, x1, y1),
      );
    }
    case 'slot': {
      const loop = entityToClosedLoop(ent, 16);
      if (!loop) return Infinity;
      let best = Infinity;
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        best = Math.min(best, distSeg(a[0], a[1], b[0], b[1]));
      }
      return best;
    }
    case 'arc':
    case 'arc3pt': {
      const pts = sampleArcPoints(ent, 16);
      let best = Infinity;
      for (let i = 0; i < pts.length - 1; i++) {
        best = Math.min(best, distSeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
      }
      return best;
    }
    case 'polyline':
    case 'spline': {
      const pts = ent.kind === 'spline' ? catmullRomSample(ent.points ?? [], 8) : ent.points ?? [];
      let best = Infinity;
      for (let i = 0; i < pts.length - 1; i++) {
        best = Math.min(best, distSeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
      }
      return best;
    }
    default:
      return Infinity;
  }
}
