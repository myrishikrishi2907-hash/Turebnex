import type { AiCadAction } from '../types/ai';
import type { BuiltSolidBody, ParametricFeature } from '../types/parametric';
import type { ProjectRecord } from '../types/workspace';

let seq = 1;
const nextId = () => `act-${Date.now().toString(36)}-${seq++}`;

/**
 * Deterministic natural-language CAD command parser.
 * Used as a transparent offline fallback and command normalizer when Gemini AI is unavailable.
 */
export function parseNaturalCadCommand(
  prompt: string,
  context: {
    project: ProjectRecord;
    builtBodies: BuiltSolidBody[];
  },
): { summary: string; actions: AiCadAction[] } {
  const lower = prompt.trim().toLowerCase();
  const actions: AiCadAction[] = [];

  // Destructive commands (always flagged destructive: true)
  if (/\b(delete|remove|clear|wipe)\b/.test(lower)) {
    if (lower.includes('sketch')) {
      actions.push({
        id: nextId(),
        kind: 'clear_sketch',
        title: 'Clear Active Sketch Entities',
        description: 'Remove all drawn geometry from the current sketch.',
        destructive: true,
        params: { target: 'active-sketch' },
      });
    } else {
      const targetName =
        context.project.cadObjects?.[context.project.cadObjects.length - 1]?.name ??
        context.builtBodies[context.builtBodies.length - 1]?.name ??
        'Latest Solid';
      actions.push({
        id: nextId(),
        kind: 'delete_object',
        title: 'Delete CAD Object / Feature',
        description: `Remove "${targetName}" from the active project.`,
        destructive: true,
        params: { targetName },
      });
    }
    return {
      summary: 'Prepared destructive CAD action. Review and confirm before applying.',
      actions,
    };
  }

  // 1. Create primitive (cube / block / cylinder / sphere / cone / torus)
  const createPrimMatch = lower.match(
    /(?:create|make|add|build)\s+(?:a\s+|an\s+)?(?:(\d+(?:\.\d+)?)\s*(?:mm)?\s*(?:x|×)\s*(\d+(?:\.\d+)?)\s*(?:mm)?\s*(?:x|×)\s*(\d+(?:\.\d+)?)\s*(?:mm)?\s*|(\d+(?:\.\d+)?)\s*mm\s+)?(cube|block|box|cylinder|sphere|cone|torus|wedge)/i,
  );
  if (createPrimMatch && !lower.includes('assembly')) {
    const dimNumMatch = lower.match(/(\d+(?:\.\d+)?)\s*mm/);
    const w = createPrimMatch[1]
      ? parseFloat(createPrimMatch[1])
      : createPrimMatch[4]
        ? parseFloat(createPrimMatch[4])
        : dimNumMatch
          ? parseFloat(dimNumMatch[1])
          : 50;
    const h = createPrimMatch[2] ? parseFloat(createPrimMatch[2]) : w;
    const d = createPrimMatch[3] ? parseFloat(createPrimMatch[3]) : w;
    const rawKind = createPrimMatch[5];
    const type =
      rawKind === 'cube' || rawKind === 'box' || rawKind === 'block'
        ? 'block'
        : (rawKind as 'cylinder' | 'sphere' | 'cone' | 'torus' | 'wedge');

    actions.push({
      id: nextId(),
      kind: 'create_primitive',
      title: `Create ${type === 'block' && w === h && h === d ? `${w} mm Cube` : type}`,
      description: `Add a ${w} × ${h} × ${d} mm ${type} solid to the CAD viewport.`,
      destructive: false,
      params: { type, widthMm: w, heightMm: h, depthMm: d },
    });
  }

  // 2. Create sketch on plane
  if (/\b(create|new|start|open)\s+(?:a\s+)?sketch\b/.test(lower)) {
    const plane = lower.includes('xz') ? 'XZ' : lower.includes('yz') ? 'YZ' : 'XY';
    const offsetMatch = lower.match(/offset\s*(?:by\s*)?(-?\d+(?:\.\d+)?)/);
    const offsetMm = offsetMatch ? parseFloat(offsetMatch[1]) : 0;
    actions.push({
      id: nextId(),
      kind: 'create_sketch',
      title: `Create Sketch on ${plane} Plane`,
      description: `Create a new parametric sketch on the ${plane} plane (offset ${offsetMm} mm).`,
      params: { plane, offsetMm },
    });
  }

  // 3. Draw shape on sketch (circle, rectangle, polygon)
  if (/\b(draw|sketch|add)\b.*\b(circle|rect|rectangle|square|polygon)\b/.test(lower)) {
    if (lower.includes('circle')) {
      const diaMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*(?:diameter|dia|ø)?/);
      const dia = diaMatch ? parseFloat(diaMatch[1]) : 20;
      const isRadius = /\bradius\b/.test(lower);
      const actualDia = isRadius ? dia * 2 : dia;
      actions.push({
        id: nextId(),
        kind: 'draw_sketch_shape',
        title: `Draw Ø${actualDia} mm Circle`,
        description: `Add a ${actualDia} mm diameter circle centered at (0, 0) in the active sketch.`,
        params: { shape: 'circle', diameterMm: actualDia, cx: 0, cy: 0 },
      });
    } else {
      const dims = lower.match(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)/);
      const single = lower.match(/(\d+(?:\.\d+)?)\s*mm/);
      const w = dims ? parseFloat(dims[1]) : single ? parseFloat(single[1]) : 60;
      const h = dims ? parseFloat(dims[2]) : w;
      actions.push({
        id: nextId(),
        kind: 'draw_sketch_shape',
        title: `Draw ${w} × ${h} mm Rectangle`,
        description: `Add a centered ${w} × ${h} mm rectangle to the active sketch.`,
        params: { shape: 'rect', widthMm: w, heightMm: h, cx: 0, cy: 0 },
      });
    }
  }

  // 4. Change existing extrusion/feature depth
  if (/\b(change|update|modify|set|edit)\b.*\b(extrude|extrusion|depth|pocket|hole)\b/.test(lower)) {
    const valMatch = lower.match(/(\d+(?:\.\d+)?)\s*mm/);
    const depthMm = valMatch ? parseFloat(valMatch[1]) : 60;
    const featureKind = lower.includes('pocket')
      ? 'pocket'
      : lower.includes('hole')
        ? 'hole'
        : 'extrude';
    actions.push({
      id: nextId(),
      kind: 'update_feature_depth',
      title: `Update ${featureKind} depth to ${depthMm} mm`,
      description: `Modify the latest ${featureKind} feature depth parameter and rebuild model.`,
      complex: true,
      params: { featureKind, depthMm },
    });
  } else if (/\bextrude\b/.test(lower)) {
    // 5. Extrude active sketch
    const depthMatch = lower.match(/(\d+(?:\.\d+)?)\s*mm/);
    const depthMm = depthMatch ? parseFloat(depthMatch[1]) : 40;
    const symmetric = /\bsymmetric\b/.test(lower);
    const reverse = /\breverse\b/.test(lower);
    actions.push({
      id: nextId(),
      kind: 'extrude_sketch',
      title: `Extrude Sketch by ${depthMm} mm`,
      description: `Convert the closed active 2D sketch into a 3D solid (${depthMm} mm depth).`,
      complex: true,
      params: { depthMm, symmetric, reverse },
    });
  }

  // 6. Create hole in centre
  if (/\b(create|drill|make|add)\b.*\bhole\b/.test(lower) && !/\bchange|update|edit\b/.test(lower)) {
    const diaMatch = lower.match(/(\d+(?:\.\d+)?)\s*mm/);
    const diameterMm = diaMatch ? parseFloat(diaMatch[1]) : 10;
    actions.push({
      id: nextId(),
      kind: 'create_hole',
      title: `Create Ø${diameterMm} mm Centre Hole`,
      description: `Cut a ${diameterMm} mm diameter through-hole at the center of the top face.`,
      complex: true,
      params: { diameterMm, throughAll: true, cx: 0, cy: 0 },
    });
  }

  // 7. Generate engineering drawing
  if (/\b(drawing|draft|blueprint|2d view)\b/.test(lower)) {
    const view = lower.includes('top')
      ? 'top'
      : lower.includes('right')
        ? 'right'
        : lower.includes('iso')
          ? 'isometric'
          : lower.includes('section')
            ? 'section'
            : 'front';
    actions.push({
      id: nextId(),
      kind: 'generate_drawing',
      title: `Generate ${view.charAt(0).toUpperCase() + view.slice(1)} Engineering Drawing`,
      description: `Open Drafting workspace and project a ${view} orthographic view with dimensions.`,
      params: { view },
    });
  }

  // 8. Calculate model volume / mass
  if (/\b(volume|mass|weight|area|measure)\b/.test(lower)) {
    actions.push({
      id: nextId(),
      kind: 'calculate_volume',
      title: 'Calculate Model Volume & Mass',
      description: 'Compute exact signed volume, surface area, bounding box, and material mass.',
      params: {},
    });
  }

  // 9. Create assembly
  if (/\bassembly\b/.test(lower)) {
    actions.push({
      id: nextId(),
      kind: 'create_assembly',
      title: 'Create Basic Assembly',
      description: 'Open Assembly Studio and populate components from current parts or starter mates.',
      complex: true,
      params: { includeUserParts: true },
    });
  }

  // 10. Explain CAD model
  if (/\b(explain|describe|inspect|summarize|what is this)\b/.test(lower)) {
    actions.push({
      id: nextId(),
      kind: 'explain_model',
      title: 'Explain Active CAD Model',
      description: 'Summarize feature tree history, sketches, solids, and dimensions.',
      params: {},
    });
  }

  // 11. Find manufacturing / DFM problems
  if (/\b(dfm|manufacturing|manufacturability|problem|issue|thin wall|undercut|draft)\b/.test(lower)) {
    actions.push({
      id: nextId(),
      kind: 'find_dfm_issues',
      title: 'Run DFM Manufacturability Check',
      description: 'Inspect wall thickness, hole aspect ratios, draft angles, and undercuts.',
      params: {},
    });
  }

  if (actions.length === 0) {
    return {
      summary:
        'No structured CAD command matched locally. Try commands like "Create a 50 mm cube", "Create a sketch on the XY plane", "Draw a 20 mm diameter circle", "Extrude the sketch by 40 mm", "Create a 10 mm hole in the centre", "Calculate the model volume", or "Find possible manufacturing problems".',
      actions: [],
    };
  }

  return {
    summary: `Parsed ${actions.length} structured CAD operation${actions.length === 1 ? '' : 's'}. Review parameters below before applying.`,
    actions,
  };
}

export function buildModelSummaryText(
  project: ProjectRecord,
  builtBodies: BuiltSolidBody[],
): string {
  const feats: ParametricFeature[] = project.parametricFeatures ?? [];
  const cadObjs = project.cadObjects ?? [];
  const lines: string[] = [
    `Project: ${project.name} (${project.code}) · Material: ${project.material} · Units: ${project.units}`,
  ];
  if (builtBodies.length > 0) {
    lines.push(`Parametric Solids (${builtBodies.length}):`);
    for (const b of builtBodies) {
      lines.push(
        `  • ${b.name}: ${(b.volumeMm3 / 1000).toFixed(2)} cm³, Area ${(b.surfaceAreaMm2 / 100).toFixed(1)} cm², BBox ${b.bboxMinMm.map((n) => n.toFixed(1)).join(',')} to ${b.bboxMaxMm.map((n) => n.toFixed(1)).join(',')} mm`,
      );
    }
  }
  if (cadObjs.length > 0) {
    lines.push(`Primitive Solids (${cadObjs.length}):`);
    for (const o of cadObjs) {
      lines.push(
        `  • ${o.name} (${o.type}): ${o.dimensionsMm.width} × ${o.dimensionsMm.height} × ${o.dimensionsMm.depth} mm`,
      );
    }
  }
  if (feats.length > 0) {
    lines.push(
      `Feature History (${feats.length}): ${feats.map((f) => `${f.name}[${f.kind}${f.suppressed ? ':suppressed' : ''}]`).join(' → ')}`,
    );
  }
  if (builtBodies.length === 0 && cadObjs.length === 0 && feats.length === 0) {
    lines.push('The workspace currently has an empty canvas ready for sketching or solid creation.');
  }
  return lines.join('\n');
}
