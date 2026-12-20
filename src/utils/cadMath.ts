import type { CadObject, CadObjectDimensionsMm, PrimitiveType } from '../types/workspace';

export const MATERIAL_DENSITY_G_CM3: Record<string, number> = {
  'Ti-6Al-4V': 4.43,
  '6061-T6 Aluminum': 2.7,
  '7075-T6 Aluminum': 2.81,
  'Inconel 718': 8.19,
  '4140 Alloy Steel': 7.85,
  '17-4PH Stainless': 7.75,
  '316L Stainless': 8.0,
  'C93200 Bearing Bronze': 8.8,
  'ABS Polymer': 1.05,
};

export const MATERIAL_OPTIONS = Object.keys(MATERIAL_DENSITY_G_CM3);

export const DEFAULT_PRIMITIVE_DIMENSIONS_MM: Record<PrimitiveType, CadObjectDimensionsMm> = {
  block: { width: 120, height: 80, depth: 100 },
  cylinder: { width: 80, height: 120, depth: 80 },
  sphere: { width: 100, height: 100, depth: 100 },
  cone: { width: 90, height: 130, depth: 90 },
  torus: { width: 120, height: 34, depth: 34 },
  wedge: { width: 120, height: 90, depth: 100 },
};

export const PRIMITIVE_LABELS: Record<PrimitiveType, string> = {
  block: 'Block',
  cylinder: 'Cylinder',
  sphere: 'Sphere',
  cone: 'Cone',
  torus: 'Torus',
  wedge: 'Wedge',
};

/** Computes solid volume in cm³ from nominal mm dimensions and scale. */
export function computeCadVolumeCm3(obj: CadObject): number {
  const sx = Math.abs(obj.scale[0]);
  const sy = Math.abs(obj.scale[1]);
  const sz = Math.abs(obj.scale[2]);
  // Convert mm to cm (/10)
  const w = (obj.dimensionsMm.width * sx) / 10;
  const h = (obj.dimensionsMm.height * sy) / 10;
  const d = (obj.dimensionsMm.depth * sz) / 10;

  switch (obj.type) {
    case 'block':
      return w * h * d;
    case 'cylinder': {
      const r = w / 2;
      return Math.PI * r * r * h;
    }
    case 'sphere': {
      const r = w / 2;
      return (4 / 3) * Math.PI * r * r * r;
    }
    case 'cone': {
      const r = w / 2;
      return (1 / 3) * Math.PI * r * r * h;
    }
    case 'torus': {
      const R = w / 2;
      const r = Math.max(0.1, d / 2);
      return 2 * Math.PI * Math.PI * R * r * r;
    }
    case 'wedge':
      return 0.5 * w * h * d;
    default:
      return 0;
  }
}

export function computeCadMassKg(obj: CadObject): number {
  const volCm3 = computeCadVolumeCm3(obj);
  const density = MATERIAL_DENSITY_G_CM3[obj.material] ?? 7.85;
  return (volCm3 * density) / 1000;
}

export function mmToUnits(mm: number, units: 'mm' | 'in' | 'm'): number {
  if (units === 'in') return Number((mm / 25.4).toFixed(3));
  if (units === 'm') return Number((mm / 1000).toFixed(4));
  return Number(mm.toFixed(1));
}

export function unitsToMm(val: number, units: 'mm' | 'in' | 'm'): number {
  if (!Number.isFinite(val)) return 10;
  if (units === 'in') return Math.max(1, val * 25.4);
  if (units === 'm') return Math.max(1, val * 1000);
  return Math.max(1, val);
}
