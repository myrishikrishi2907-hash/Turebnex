import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { BuiltSolidBody, ParametricSketchEntity, SketchFeature } from '../types/parametric';
import { computeEntityLabel } from './sketchGeometry';

export type CadFormatId = 'stl' | 'obj' | '3mf' | 'dxf' | 'step' | 'iges';

export interface CadFormatMeta {
  id: CadFormatId;
  ext: string;
  label: string;
  support: 'full' | 'partial';
  importable: boolean;
  exportable: boolean;
  note: string;
}

export const CAD_FORMATS: CadFormatMeta[] = [
  {
    id: 'stl',
    ext: '.stl',
    label: 'STL (Binary / ASCII)',
    support: 'full',
    importable: true,
    exportable: true,
    note: 'Watertight triangle mesh in millimeters (Full).',
  },
  {
    id: 'obj',
    ext: '.obj',
    label: 'Wavefront OBJ',
    support: 'full',
    importable: true,
    exportable: true,
    note: 'Indexed polygon mesh in millimeters (Full).',
  },
  {
    id: '3mf',
    ext: '.3mf',
    label: '3MF (3D Manufacturing)',
    support: 'full',
    importable: true,
    exportable: true,
    note: 'Compressed ZIP + XML mesh with explicit millimeter units (Full).',
  },
  {
    id: 'dxf',
    ext: '.dxf',
    label: 'DXF (Sketch / 3DFACE)',
    support: 'full',
    importable: true,
    exportable: true,
    note: '2D sketch entities (LINE, CIRCLE, ARC, LWPOLYLINE) or 3D mesh faces in mm (Full).',
  },
  {
    id: 'step',
    ext: '.step',
    label: 'STEP (AP203 Faceted)',
    support: 'partial',
    importable: true,
    exportable: true,
    note: 'Partial: Faceted triangulated CLOSED_SHELL solids only (no NURBS curves/surfaces).',
  },
  {
    id: 'iges',
    ext: '.iges',
    label: 'IGES (Type 110 Wireframe)',
    support: 'partial',
    importable: true,
    exportable: true,
    note: 'Partial: Sharp-edge Type 110 line wireframe only (no trimmed NURBS surfaces).',
  },
];

export interface CadMeshMm {
  name: string;
  /** Interleaved XYZ positions in CAD Z-up mm */
  positions: number[];
  /** Triangle indices */
  indices: number[];
}

export interface ImportedCadResult {
  format: CadFormatId;
  support: 'full' | 'partial';
  warning?: string;
  meshes: CadMeshMm[];
  sketchEntities: ParametricSketchEntity[];
}

const UNIT_SCALE_TO_MM: Record<'mm' | 'cm' | 'in' | 'm', number> = {
  mm: 1,
  cm: 10,
  in: 25.4,
  m: 1000,
};

/** Convert Three.js Y-up world units (1 unit = 100mm) on BuiltSolidBody back to CAD Z-up mm. */
export function bodyToCadMeshMm(body: BuiltSolidBody): CadMeshMm {
  const n = Math.floor(body.positions.length / 3);
  const positions: number[] = new Array(n * 3);
  for (let i = 0; i < n; i++) {
    const tx = body.positions[i * 3];
    const ty = body.positions[i * 3 + 1];
    const tz = body.positions[i * 3 + 2];
    // inverse of cadToThree([x, y, z]) = [x/100, z/100, -y/100]
    positions[i * 3] = tx * 100;
    positions[i * 3 + 1] = -tz * 100;
    positions[i * 3 + 2] = ty * 100;
  }
  return {
    name: body.name,
    positions,
    indices: Array.from(body.indices),
  };
}

function weldMeshVertices(
  positions: number[],
  indices: number[],
  tolMm = 1e-4,
): { positions: number[]; indices: number[] } {
  const inv = 1 / tolMm;
  const map = new Map<string, number>();
  const outPos: number[] = [];
  const remap: number[] = new Array(Math.floor(positions.length / 3));

  for (let i = 0; i < remap.length; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const key = `${Math.round(x * inv)}_${Math.round(y * inv)}_${Math.round(z * inv)}`;
    let idx = map.get(key);
    if (idx === undefined) {
      idx = Math.floor(outPos.length / 3);
      outPos.push(x, y, z);
      map.set(key, idx);
    }
    remap[i] = idx;
  }

  const outIdx: number[] = [];
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = remap[indices[t]];
    const b = remap[indices[t + 1]];
    const c = remap[indices[t + 2]];
    if (a !== b && b !== c && a !== c) {
      outIdx.push(a, b, c);
    }
  }
  return { positions: outPos, indices: outIdx };
}

function mergeMeshes(meshes: CadMeshMm[]): { positions: number[]; indices: number[] } {
  const positions: number[] = [];
  const indices: number[] = [];
  let offset = 0;
  for (const m of meshes) {
    for (let i = 0; i < m.positions.length; i++) positions.push(m.positions[i]);
    for (let i = 0; i < m.indices.length; i++) indices.push(m.indices[i] + offset);
    offset += Math.floor(m.positions.length / 3);
  }
  return { positions, indices };
}

function triNormal(
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
): [number, number, number] {
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = cx - ax, vy = cy - ay, vz = cz - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function downloadBytes(data: Uint8Array | string, filename: string, mime: string) {
  const blob =
    typeof data === 'string'
      ? new Blob([data], { type: mime })
      : new Blob([data.slice().buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ============================================================
 * STL EXPORT / IMPORT (Binary + ASCII, mm)
 * ============================================================ */

export function buildBinaryStl(meshes: CadMeshMm[]): Uint8Array {
  const merged = mergeMeshes(meshes);
  const p = merged.positions;
  const idx = merged.indices;
  const triCount = Math.floor(idx.length / 3);
  const buf = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buf);
  const header = 'TurebNex CAD Binary STL (Units: mm, Z-up)';
  for (let i = 0; i < Math.min(80, header.length); i++) {
    view.setUint8(i, header.charCodeAt(i));
  }
  view.setUint32(80, triCount, true);
  let off = 84;
  for (let t = 0; t < triCount; t++) {
    const ia = idx[t * 3] * 3;
    const ib = idx[t * 3 + 1] * 3;
    const ic = idx[t * 3 + 2] * 3;
    const ax = p[ia], ay = p[ia + 1], az = p[ia + 2];
    const bx = p[ib], by = p[ib + 1], bz = p[ib + 2];
    const cx = p[ic], cy = p[ic + 1], cz = p[ic + 2];
    const [nx, ny, nz] = triNormal(ax, ay, az, bx, by, bz, cx, cy, cz);
    view.setFloat32(off, nx, true); off += 4;
    view.setFloat32(off, ny, true); off += 4;
    view.setFloat32(off, nz, true); off += 4;
    view.setFloat32(off, ax, true); off += 4;
    view.setFloat32(off, ay, true); off += 4;
    view.setFloat32(off, az, true); off += 4;
    view.setFloat32(off, bx, true); off += 4;
    view.setFloat32(off, by, true); off += 4;
    view.setFloat32(off, bz, true); off += 4;
    view.setFloat32(off, cx, true); off += 4;
    view.setFloat32(off, cy, true); off += 4;
    view.setFloat32(off, cz, true); off += 4;
    view.setUint16(off, 0, true); off += 2;
  }
  return new Uint8Array(buf);
}

export function parseStlBuffer(buffer: ArrayBuffer, name = 'Imported STL', scale = 1): CadMeshMm {
  const bytes = new Uint8Array(buffer);
  const positions: number[] = [];
  const indices: number[] = [];

  if (bytes.byteLength >= 84) {
    const view = new DataView(buffer);
    const triCount = view.getUint32(80, true);
    if (84 + triCount * 50 === bytes.byteLength && triCount > 0) {
      let off = 84;
      for (let t = 0; t < triCount; t++) {
        off += 12; // skip normal
        const base = positions.length / 3;
        for (let v = 0; v < 3; v++) {
          positions.push(
            view.getFloat32(off, true) * scale,
            view.getFloat32(off + 4, true) * scale,
            view.getFloat32(off + 8, true) * scale,
          );
          off += 12;
        }
        indices.push(base, base + 1, base + 2);
        off += 2;
      }
      const welded = weldMeshVertices(positions, indices);
      return { name, ...welded };
    }
  }

  // ASCII STL fallback
  const text = new TextDecoder().decode(bytes);
  const re = /vertex\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    positions.push(parseFloat(m[1]) * scale, parseFloat(m[2]) * scale, parseFloat(m[3]) * scale);
    indices.push(indices.length);
  }
  const welded = weldMeshVertices(positions, indices);
  return { name, ...welded };
}

/* ============================================================
 * WAVEFRONT OBJ EXPORT / IMPORT (mm)
 * ============================================================ */

export function buildObjString(meshes: CadMeshMm[]): string {
  const lines: string[] = [
    '# TurebNex CAD Wavefront OBJ',
    '# Units: millimeters (Z-up)',
  ];
  let vOffset = 1;
  for (const mesh of meshes) {
    lines.push(`o ${mesh.name.replace(/\s+/g, '_') || 'Solid'}`);
    for (let i = 0; i < mesh.positions.length; i += 3) {
      lines.push(
        `v ${mesh.positions[i].toFixed(4)} ${mesh.positions[i + 1].toFixed(4)} ${mesh.positions[i + 2].toFixed(4)}`,
      );
    }
    for (let t = 0; t < mesh.indices.length; t += 3) {
      lines.push(
        `f ${mesh.indices[t] + vOffset} ${mesh.indices[t + 1] + vOffset} ${mesh.indices[t + 2] + vOffset}`,
      );
    }
    vOffset += Math.floor(mesh.positions.length / 3);
  }
  return lines.join('\n') + '\n';
}

export function parseObjText(text: string, name = 'Imported OBJ', scale = 1): CadMeshMm {
  const positions: number[] = [];
  const indices: number[] = [];
  const rows = text.split(/\r?\n/);
  for (const raw of rows) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('v ')) {
      const parts = line.split(/\s+/);
      if (parts.length >= 4) {
        positions.push(
          parseFloat(parts[1]) * scale,
          parseFloat(parts[2]) * scale,
          parseFloat(parts[3]) * scale,
        );
      }
    } else if (line.startsWith('f ')) {
      const parts = line.split(/\s+/).slice(1);
      const faceIdx: number[] = [];
      for (const p of parts) {
        const idxStr = p.split('/')[0];
        let vIdx = parseInt(idxStr, 10);
        if (!Number.isFinite(vIdx)) continue;
        if (vIdx < 0) vIdx = positions.length / 3 + vIdx;
        else vIdx -= 1;
        faceIdx.push(vIdx);
      }
      // Fan-triangulate polygons (quads, ngons)
      for (let i = 1; i + 1 < faceIdx.length; i++) {
        indices.push(faceIdx[0], faceIdx[i], faceIdx[i + 1]);
      }
    }
  }
  return { name, positions, indices };
}

/* ============================================================
 * 3MF EXPORT / IMPORT (ZIP + XML via fflate, mm)
 * ============================================================ */

export function build3mfBytes(meshes: CadMeshMm[]): Uint8Array {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;

  const objectsXml: string[] = [];
  const itemsXml: string[] = [];
  meshes.forEach((mesh, idx) => {
    const id = idx + 1;
    const verts: string[] = [];
    for (let i = 0; i < mesh.positions.length; i += 3) {
      verts.push(
        `        <vertex x="${mesh.positions[i].toFixed(4)}" y="${mesh.positions[i + 1].toFixed(4)}" z="${mesh.positions[i + 2].toFixed(4)}"/>`,
      );
    }
    const tris: string[] = [];
    for (let t = 0; t < mesh.indices.length; t += 3) {
      tris.push(
        `        <triangle v1="${mesh.indices[t]}" v2="${mesh.indices[t + 1]}" v3="${mesh.indices[t + 2]}"/>`,
      );
    }
    const safeName = mesh.name.replace(/[<>&"']/g, '_');
    objectsXml.push(`    <object id="${id}" name="${safeName}" type="model">
      <mesh>
        <vertices>
${verts.join('\n')}
        </vertices>
        <triangles>
${tris.join('\n')}
        </triangles>
      </mesh>
    </object>`);
    itemsXml.push(`    <item objectid="${id}"/>`);
  });

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Application">TurebNex CAD</metadata>
  <resources>
${objectsXml.join('\n')}
  </resources>
  <build>
${itemsXml.join('\n')}
  </build>
</model>`;

  return zipSync({
    '[Content_Types].xml': strToU8(contentTypes),
    '_rels/.rels': strToU8(rels),
    '3D/3dmodel.model': strToU8(modelXml),
  });
}

export function parse3mfBuffer(buffer: ArrayBuffer, name = 'Imported 3MF', scale = 1): CadMeshMm[] {
  const files = unzipSync(new Uint8Array(buffer));
  const modelKey = Object.keys(files).find((k) => k.toLowerCase().endsWith('.model'));
  if (!modelKey) return [];
  const xml = strFromU8(files[modelKey]);

  // Determine declared unit scale from 3MF header
  const unitMatch = xml.match(/unit="([^"]+)"/i);
  let unitFactor = 1;
  if (unitMatch) {
    const u = unitMatch[1].toLowerCase();
    if (u === 'centimeter') unitFactor = 10;
    else if (u === 'meter') unitFactor = 1000;
    else if (u === 'inch') unitFactor = 25.4;
    else if (u === 'foot') unitFactor = 304.8;
    else if (u === 'micron') unitFactor = 0.001;
  }
  const s = unitFactor * scale;

  const out: CadMeshMm[] = [];
  const objRe = /<object\b([^>]*)>([\s\S]*?)<\/object>/gi;
  let om: RegExpExecArray | null;
  while ((om = objRe.exec(xml)) !== null) {
    const attrs = om[1];
    const body = om[2];
    const nameMatch = attrs.match(/name="([^"]*)"/i);
    const positions: number[] = [];
    const indices: number[] = [];
    const vRe = /<vertex\b[^>]*x="([^"]+)"[^>]*y="([^"]+)"[^>]*z="([^"]+)"[^>]*\/?>/gi;
    let vm: RegExpExecArray | null;
    while ((vm = vRe.exec(body)) !== null) {
      positions.push(parseFloat(vm[1]) * s, parseFloat(vm[2]) * s, parseFloat(vm[3]) * s);
    }
    const tRe = /<triangle\b[^>]*v1="(\d+)"[^>]*v2="(\d+)"[^>]*v3="(\d+)"[^>]*\/?>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = tRe.exec(body)) !== null) {
      indices.push(parseInt(tm[1], 10), parseInt(tm[2], 10), parseInt(tm[3], 10));
    }
    if (positions.length >= 9 && indices.length >= 3) {
      out.push({
        name: nameMatch?.[1] || `${name}${out.length > 0 ? ` ${out.length + 1}` : ''}`,
        positions,
        indices,
      });
    }
  }
  return out;
}

/* ============================================================
 * DXF EXPORT / IMPORT (2D Sketch + 3D 3DFACE Mesh, mm)
 * ============================================================ */

export function buildDxfFromSketch(sketch: SketchFeature): string {
  const out: string[] = [];
  const push = (...vals: (string | number)[]) => vals.forEach((v) => out.push(String(v)));
  push('0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC');
  push('0', 'SECTION', '2', 'ENTITIES');
  for (const e of sketch.entities) {
    if (e.kind === 'line' || e.kind === 'centerline') {
      push('0', 'LINE', '8', e.kind === 'centerline' ? 'CENTER' : '0', '10', e.x1, '20', e.y1, '30', 0, '11', e.x2, '21', e.y2, '31', 0);
    } else if (e.kind === 'circle') {
      const r = Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
      push('0', 'CIRCLE', '8', '0', '10', e.x1, '20', e.y1, '30', 0, '40', r);
    } else if (e.kind === 'rect') {
      push('0', 'LWPOLYLINE', '8', '0', '90', 4, '70', 1);
      push('10', e.x1, '20', e.y1, '10', e.x2, '20', e.y1, '10', e.x2, '20', e.y2, '10', e.x1, '20', e.y2);
    } else if (e.kind === 'polyline' && e.points && e.points.length >= 2) {
      push('0', 'LWPOLYLINE', '8', '0', '90', e.points.length, '70', 0);
      for (const p of e.points) push('10', p[0], '20', p[1]);
    }
  }
  push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n') + '\n';
}

export function buildDxf3dString(meshes: CadMeshMm[]): string {
  const out: string[] = [];
  const push = (...vals: (string | number)[]) => vals.forEach((v) => out.push(String(v)));
  push('0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC');
  push('0', 'SECTION', '2', 'ENTITIES');
  for (const mesh of meshes) {
    const p = mesh.positions;
    const idx = mesh.indices;
    for (let t = 0; t < idx.length; t += 3) {
      const ia = idx[t] * 3, ib = idx[t + 1] * 3, ic = idx[t + 2] * 3;
      push(
        '0', '3DFACE', '8', 'MODEL',
        '10', p[ia].toFixed(3), '20', p[ia + 1].toFixed(3), '30', p[ia + 2].toFixed(3),
        '11', p[ib].toFixed(3), '21', p[ib + 1].toFixed(3), '31', p[ib + 2].toFixed(3),
        '12', p[ic].toFixed(3), '22', p[ic + 1].toFixed(3), '32', p[ic + 2].toFixed(3),
        '13', p[ic].toFixed(3), '23', p[ic + 1].toFixed(3), '33', p[ic + 2].toFixed(3),
      );
    }
  }
  push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n') + '\n';
}

export function parseDxfToSketchAndMesh(text: string, name = 'Imported DXF', scale = 1): {
  entities: ParametricSketchEntity[];
  mesh: CadMeshMm | null;
} {
  const rawLines = text.split(/\r?\n/);
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = parseInt(rawLines[i].trim(), 10);
    if (Number.isFinite(code)) {
      pairs.push([code, rawLines[i + 1].trim()]);
    }
  }

  const entities: ParametricSketchEntity[] = [];
  const positions: number[] = [];
  const indices: number[] = [];
  let inEntities = false;
  let i = 0;

  while (i < pairs.length) {
    const [code, val] = pairs[i];
    if (code === 2 && val === 'ENTITIES') {
      inEntities = true;
      i++;
      continue;
    }
    if (inEntities && code === 0 && val === 'ENDSEC') break;
    if (!inEntities || code !== 0) {
      i++;
      continue;
    }

    const entityType = val;
    const data: [number, string][] = [];
    i++;
    while (i < pairs.length && pairs[i][0] !== 0) {
      data.push(pairs[i]);
      i++;
    }
    const getNum = (c: number, d = 0) => {
      const hit = data.find((p) => p[0] === c);
      return hit ? parseFloat(hit[1]) * scale : d;
    };

    if (entityType === 'LINE') {
      const ent: ParametricSketchEntity = {
        id: `dxf-${Date.now()}-${entities.length}`,
        kind: 'line',
        x1: getNum(10), y1: getNum(20),
        x2: getNum(11), y2: getNum(21),
      };
      ent.label = computeEntityLabel(ent);
      entities.push(ent);
    } else if (entityType === 'CIRCLE') {
      const cx = getNum(10), cy = getNum(20), r = getNum(40, 10);
      const ent: ParametricSketchEntity = {
        id: `dxf-${Date.now()}-${entities.length}`,
        kind: 'circle',
        x1: cx, y1: cy, x2: cx + r, y2: cy,
      };
      ent.label = computeEntityLabel(ent);
      entities.push(ent);
    } else if (entityType === 'ARC') {
      const cx = getNum(10), cy = getNum(20), r = getNum(40, 10);
      const a1 = (getNum(50, 0) / scale * Math.PI) / 180;
      const a2 = (getNum(51, 90) / scale * Math.PI) / 180;
      const ent: ParametricSketchEntity = {
        id: `dxf-${Date.now()}-${entities.length}`,
        kind: 'arc',
        x1: cx, y1: cy,
        x2: cx + Math.cos(a1) * r, y2: cy + Math.sin(a1) * r,
        x3: cx + Math.cos(a2) * r, y3: cy + Math.sin(a2) * r,
      };
      ent.label = computeEntityLabel(ent);
      entities.push(ent);
    } else if (entityType === 'LWPOLYLINE') {
      const pts: [number, number][] = [];
      let closed = false;
      for (let k = 0; k < data.length; k++) {
        if (data[k][0] === 70 && (parseInt(data[k][1], 10) & 1) === 1) closed = true;
        if (data[k][0] === 10) {
          const x = parseFloat(data[k][1]) * scale;
          const yPair = data[k + 1];
          const y = yPair && yPair[0] === 20 ? parseFloat(yPair[1]) * scale : 0;
          pts.push([x, y]);
        }
      }
      if (pts.length >= 2) {
        if (closed) pts.push([...pts[0]]);
        const ent: ParametricSketchEntity = {
          id: `dxf-${Date.now()}-${entities.length}`,
          kind: 'polyline',
          x1: pts[0][0], y1: pts[0][1],
          x2: pts[pts.length - 1][0], y2: pts[pts.length - 1][1],
          points: pts,
        };
        ent.label = computeEntityLabel(ent);
        entities.push(ent);
      }
    } else if (entityType === '3DFACE') {
      const p0: [number, number, number] = [getNum(10), getNum(20), getNum(30)];
      const p1: [number, number, number] = [getNum(11), getNum(21), getNum(31)];
      const p2: [number, number, number] = [getNum(12), getNum(22), getNum(32)];
      const base = positions.length / 3;
      positions.push(...p0, ...p1, ...p2);
      indices.push(base, base + 1, base + 2);
    }
  }

  return {
    entities,
    mesh: indices.length >= 3 ? { name, ...weldMeshVertices(positions, indices, 1e-2) } : null,
  };
}

/* ============================================================
 * STEP (ISO 10303-21 AP203 Faceted B-Rep) — PARTIAL SUPPORT
 * ============================================================ */

export function buildStepFacetedString(meshes: CadMeshMm[]): string {
  const merged = mergeMeshes(meshes);
  const p = merged.positions;
  const idx = merged.indices;
  const numVerts = Math.floor(p.length / 3);
  const numTris = Math.floor(idx.length / 3);
  const now = new Date().toISOString().slice(0, 19);

  const ent: string[] = [];
  let nextId = 1;
  const add = (expr: string) => {
    const id = nextId++;
    ent.push(`#${id}=${expr};`);
    return id;
  };

  // Emit Cartesian points
  const ptIds: number[] = [];
  for (let i = 0; i < numVerts; i++) {
    ptIds.push(
      add(`CARTESIAN_POINT('',(${p[i * 3].toFixed(4)},${p[i * 3 + 1].toFixed(4)},${p[i * 3 + 2].toFixed(4)}))`),
    );
  }

  // Emit planar triangulated faces referencing points directly via POLY_LOOP
  const faceIds: number[] = [];
  for (let t = 0; t < numTris; t++) {
    const a = ptIds[idx[t * 3]];
    const b = ptIds[idx[t * 3 + 1]];
    const c = ptIds[idx[t * 3 + 2]];
    const loopId = add(`POLY_LOOP('',(#${a},#${b},#${c}))`);
    const boundId = add(`FACE_OUTER_BOUND('',#${loopId},.T.)`);
    const faceId = add(`FACE_SURFACE('',(#${boundId}),#0,.T.)`);
    faceIds.push(faceId);
  }
  const shellId = add(`CLOSED_SHELL('',(${faceIds.map((f) => `#${f}`).join(',')}))`);
  const brepId = add(`FACETED_BREP('TurebNex_Solid',#${shellId})`);
  const unitLen = add(`(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))`);
  const unitAng = add(`(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))`);
  const unitSol = add(`(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())`);
  const ctxId = add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${unitLen}))GLOBAL_UNIT_ASSIGNED_CONTEXT((#${unitLen},#${unitAng},#${unitSol}))REPRESENTATION_CONTEXT('Context3D','3D Context'))`);
  add(`FACETED_BREP_SHAPE_REPRESENTATION('TurebNex_Model',(#${brepId}),#${ctxId})`);

  return [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('TurebNex AP203 Faceted B-Rep Export (Partial: triangulated shell, units mm)'),'2;1');`,
    `FILE_NAME('turebnex_model.step','${now}',('TurebNex Engineer'),('TurebNex'),'TurebNex CAD','TurebNex','');`,
    `FILE_SCHEMA(('CONFIG_CONTROL_DESIGN'));`,
    'ENDSEC;',
    'DATA;',
    ...ent,
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
}

export function parseStepFacetedText(text: string, name = 'Imported STEP', scale = 1): CadMeshMm {
  const pts = new Map<number, [number, number, number]>();
  const positions: number[] = [];
  const indices: number[] = [];
  const ptToIdx = new Map<number, number>();

  const cpRe = /#(\d+)\s*=\s*CARTESIAN_POINT\s*\([^,]*,\s*\(\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*,\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*,\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s*\)\s*\)/gi;
  let m: RegExpExecArray | null;
  while ((m = cpRe.exec(text)) !== null) {
    pts.set(parseInt(m[1], 10), [
      parseFloat(m[2]) * scale,
      parseFloat(m[3]) * scale,
      parseFloat(m[4]) * scale,
    ]);
  }

  const loopRe = /POLY_LOOP\s*\([^,]*,\s*\(([^)]+)\)\s*\)/gi;
  let lm: RegExpExecArray | null;
  while ((lm = loopRe.exec(text)) !== null) {
    const refs = lm[1].match(/#(\d+)/g) ?? [];
    const loopIndices: number[] = [];
    for (const r of refs) {
      const id = parseInt(r.slice(1), 10);
      const coord = pts.get(id);
      if (!coord) continue;
      let vIdx = ptToIdx.get(id);
      if (vIdx === undefined) {
        vIdx = positions.length / 3;
        positions.push(coord[0], coord[1], coord[2]);
        ptToIdx.set(id, vIdx);
      }
      loopIndices.push(vIdx);
    }
    for (let i = 1; i + 1 < loopIndices.length; i++) {
      indices.push(loopIndices[0], loopIndices[i], loopIndices[i + 1]);
    }
  }

  return { name, positions, indices };
}

/* ============================================================
 * IGES (Type 110 Wireframe Edges) — PARTIAL SUPPORT
 * ============================================================ */

export function buildIgesString(meshes: CadMeshMm[]): string {
  const pad80 = (s: string) => s.padEnd(80, ' ').slice(0, 80);
  const start = [pad80('TurebNex CAD IGES Export (Partial: Type 110 wireframe edges, mm)      S      1')];
  const global = [
    pad80('1H,,1H;,12HTurebNex_CAD,12HTurebNex.igs,12HTurebNex_CAD,12HTurebNex_CAD,G      1'),
    pad80('32,38,6,308,15,12HTurebNex_CAD,1.,2,2HMM,1,0.01,15H20261219.000000,0.001,G      2'),
    pad80('10000.,8HEngineer,8HTurebNex,11,0,15H20261219.000000;                   G      3'),
  ];

  // Extract unique edges from triangle meshes (limit to keep file snappy)
  const edgeSet = new Set<string>();
  const edges: [number, number, number, number, number, number][] = [];
  for (const mesh of meshes) {
    const p = mesh.positions;
    const idx = mesh.indices;
    for (let t = 0; t < idx.length; t += 3) {
      const pairs: [number, number][] = [
        [idx[t], idx[t + 1]],
        [idx[t + 1], idx[t + 2]],
        [idx[t + 2], idx[t]],
      ];
      for (const [a, b] of pairs) {
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        if (edgeSet.has(key)) continue;
        edgeSet.add(key);
        edges.push([
          p[a * 3], p[a * 3 + 1], p[a * 3 + 2],
          p[b * 3], p[b * 3 + 1], p[b * 3 + 2],
        ]);
        if (edges.length >= 2500) break;
      }
      if (edges.length >= 2500) break;
    }
  }

  const dir: string[] = [];
  const param: string[] = [];
  edges.forEach((e, i) => {
    const pSeq = i + 1;
    const dSeq = i * 2 + 1;
    const pLine = `110,${e[0].toFixed(3)},${e[1].toFixed(3)},${e[2].toFixed(3)},${e[3].toFixed(3)},${e[4].toFixed(3)},${e[5].toFixed(3)};`;
    param.push(`${pLine.padEnd(64, ' ')}${String(dSeq).padStart(8, ' ')}P${String(pSeq).padStart(7, ' ')}`);
    const d1 = `     110${String(pSeq).padStart(8, ' ')}       0       0       0       0       0       000000001D${String(dSeq).padStart(7, ' ')}`;
    const d2 = `     110       0       0       1       0                                D${String(dSeq + 1).padStart(7, ' ')}`;
    dir.push(pad80(d1), pad80(d2));
  });

  const term = pad80(
    `S${String(start.length).padStart(7, ' ')}G${String(global.length).padStart(7, ' ')}D${String(dir.length).padStart(7, ' ')}P${String(param.length).padStart(7, ' ')}                                        T      1`,
  );

  return [...start, ...global, ...dir, ...param, term].join('\n') + '\n';
}

export function parseIgesLinesToSketch(text: string, scale = 1): ParametricSketchEntity[] {
  const entities: ParametricSketchEntity[] = [];
  const rows = text.split(/\r?\n/);
  for (const row of rows) {
    if (row.length >= 73 && row[72] === 'P') {
      const content = row.slice(0, 64).trim();
      if (content.startsWith('110,')) {
        const nums = content
          .slice(4)
          .replace(/;.*$/, '')
          .split(',')
          .map((s) => parseFloat(s.trim()));
        if (nums.length >= 6 && nums.slice(0, 6).every((n) => Number.isFinite(n))) {
          const ent: ParametricSketchEntity = {
            id: `igs-${Date.now()}-${entities.length}`,
            kind: 'line',
            x1: nums[0] * scale,
            y1: nums[1] * scale,
            x2: nums[3] * scale,
            y2: nums[4] * scale,
          };
          ent.label = computeEntityLabel(ent);
          entities.push(ent);
        }
      }
    }
  }
  return entities;
}

/* ============================================================
 * UNIFIED IMPORT & EXPORT ENTRYPOINTS
 * ============================================================ */

export function importCadFileContent(
  filename: string,
  buffer: ArrayBuffer,
  sourceUnits: 'mm' | 'cm' | 'in' | 'm' = 'mm',
): ImportedCadResult {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  const baseName = filename.replace(/\.[^/.]+$/, '') || 'ImportedPart';
  const scale = UNIT_SCALE_TO_MM[sourceUnits];

  if (ext === 'stl') {
    const mesh = parseStlBuffer(buffer, baseName, scale);
    return { format: 'stl', support: 'full', meshes: mesh.indices.length >= 3 ? [mesh] : [], sketchEntities: [] };
  }
  if (ext === 'obj') {
    const text = new TextDecoder().decode(new Uint8Array(buffer));
    const mesh = parseObjText(text, baseName, scale);
    return { format: 'obj', support: 'full', meshes: mesh.indices.length >= 3 ? [mesh] : [], sketchEntities: [] };
  }
  if (ext === '3mf') {
    const meshes = parse3mfBuffer(buffer, baseName, scale);
    return { format: '3mf', support: 'full', meshes, sketchEntities: [] };
  }
  if (ext === 'dxf') {
    const text = new TextDecoder().decode(new Uint8Array(buffer));
    const res = parseDxfToSketchAndMesh(text, baseName, scale);
    return {
      format: 'dxf',
      support: 'full',
      meshes: res.mesh ? [res.mesh] : [],
      sketchEntities: res.entities,
    };
  }
  if (ext === 'step' || ext === 'stp') {
    const text = new TextDecoder().decode(new Uint8Array(buffer));
    const mesh = parseStepFacetedText(text, baseName, scale);
    return {
      format: 'step',
      support: 'partial',
      warning:
        mesh.indices.length >= 3
          ? 'STEP imported using partial AP203 faceted POLY_LOOP parser.'
          : 'No faceted POLY_LOOP faces found. Full analytic/NURBS STEP import requires OpenCascade.',
      meshes: mesh.indices.length >= 3 ? [mesh] : [],
      sketchEntities: [],
    };
  }
  if (ext === 'iges' || ext === 'igs') {
    const text = new TextDecoder().decode(new Uint8Array(buffer));
    const lines = parseIgesLinesToSketch(text, scale);
    return {
      format: 'iges',
      support: 'partial',
      warning:
        lines.length > 0
          ? `IGES imported ${lines.length} Type 110 wireframe lines into an editable 2D sketch (partial support).`
          : 'No Type 110 line entities found. NURBS IGES surface import requires OpenCascade.',
      meshes: [],
      sketchEntities: lines,
    };
  }

  return {
    format: 'stl',
    support: 'partial',
    warning: `Unsupported CAD extension ".${ext}". Supported: .stl, .obj, .3mf, .dxf, .step, .iges.`,
    meshes: [],
    sketchEntities: [],
  };
}

export function exportBodiesToFile(
  format: CadFormatId,
  meshes: CadMeshMm[],
  filenameBase: string,
  activeSketch?: SketchFeature | null,
): void {
  const safe = filenameBase.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'TurebNex_Part';
  switch (format) {
    case 'stl':
      downloadBytes(buildBinaryStl(meshes), `${safe}.stl`, 'model/stl');
      return;
    case 'obj':
      downloadBytes(buildObjString(meshes), `${safe}.obj`, 'text/plain;charset=utf-8');
      return;
    case '3mf':
      downloadBytes(build3mfBytes(meshes), `${safe}.3mf`, 'model/3mf');
      return;
    case 'dxf':
      if (activeSketch && activeSketch.entities.length > 0 && meshes.length === 0) {
        downloadBytes(buildDxfFromSketch(activeSketch), `${safe}.dxf`, 'application/dxf');
      } else {
        downloadBytes(buildDxf3dString(meshes), `${safe}.dxf`, 'application/dxf');
      }
      return;
    case 'step':
      downloadBytes(buildStepFacetedString(meshes), `${safe}.step`, 'application/step');
      return;
    case 'iges':
      downloadBytes(buildIgesString(meshes), `${safe}.iges`, 'application/iges');
      return;
  }
}
