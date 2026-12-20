import { runDfmAnalysis } from './caeEngine';
import { extractCamPartMesh } from './camEngine';
import { createDefaultCaeData } from './caeEngine';
import { computeModelHash, createDefaultDrawingSheet } from './draftingEngine';
import { createStandardPlane } from './sketchGeometry';
import { createComponentFromCadObject, createStarterAssemblyComponents, computeMeshStats, threeBodyPositionsToCadMesh } from './assemblyEngine';
import { buildModelSummaryText } from './aiCommandParser';
import { saveProjectRecord } from '../db/indexedDb';
import { useParametricStore } from '../store/useParametricStore';
import { useWorkspaceStore } from '../store/useWorkspaceStore';
import type { AiCadAction } from '../types/ai';
import type { CaeMaterial } from '../types/cae';
import type { ExtrudeFeature, HoleFeature, ParametricSketchEntity, SketchFeature } from '../types/parametric';
import type { PrimitiveType, ProjectRecord } from '../types/workspace';

/** Execute an approved batch of structured AI CAD operations deterministically. */
export async function executeAiCadActions(actions: AiCadAction[]): Promise<string[]> {
  const logs: string[] = [];

  for (const act of actions) {
    const ws = useWorkspaceStore.getState();
    const ps = useParametricStore.getState();
    const project = ws.getActiveProject();
    const p = act.params ?? {};

    switch (act.kind) {
      case 'create_primitive': {
        const type = (String(p.type || 'block') as PrimitiveType);
        const w = Math.max(1, Number(p.widthMm ?? p.sizeMm ?? 50));
        const h = Math.max(1, Number(p.heightMm ?? w));
        const d = Math.max(1, Number(p.depthMm ?? w));
        // Hide reference template so user sees only their created solid
        if (project.showReferenceAssembly) {
          ws.toggleReferenceAssembly();
        }
        ws.addCadPrimitive(type, { width: w, height: h, depth: d });
        ws.setActiveModule('cad');
        ws.triggerCameraPreset('fit');
        logs.push(`Created ${type} (${w} × ${h} × ${d} mm).`);
        break;
      }

      case 'create_sketch': {
        const planeName = (String(p.plane || 'XY').toUpperCase() as 'XY' | 'XZ' | 'YZ');
        const safePlane = planeName === 'XZ' || planeName === 'YZ' ? planeName : 'XY';
        const offset = Number(p.offsetMm ?? 0) || 0;
        const sk = ps.createSketch(createStandardPlane(safePlane, offset));
        logs.push(`Created ${sk.name} on ${safePlane} plane (offset ${offset} mm).`);
        break;
      }

      case 'draw_sketch_shape': {
        const feats = ps.getFeatures();
        let sk = feats.find((f): f is SketchFeature => f.kind === 'sketch' && f.id === ps.activeSketchId)
          ?? [...feats].reverse().find((f): f is SketchFeature => f.kind === 'sketch');
        if (!sk) {
          sk = ps.createSketch(createStandardPlane('XY', 0));
        }
        const shape = String(p.shape || 'circle');
        const cx = Number(p.cx ?? 0) || 0;
        const cy = Number(p.cy ?? 0) || 0;
        let ent: ParametricSketchEntity;
        if (shape === 'rect') {
          const w = Math.max(1, Number(p.widthMm ?? 60));
          const h = Math.max(1, Number(p.heightMm ?? w));
          ent = {
            id: `se-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            kind: 'rect',
            x1: cx - w / 2,
            y1: cy - h / 2,
            x2: cx + w / 2,
            y2: cy + h / 2,
            label: `${w} × ${h}`,
          };
        } else {
          const dia = Math.max(1, Number(p.diameterMm ?? 20));
          const r = dia / 2;
          ent = {
            id: `se-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            kind: 'circle',
            x1: cx,
            y1: cy,
            x2: cx + r,
            y2: cy,
            label: `Ø${dia}`,
          };
        }
        ps.updateSketchContent(sk.id, [...sk.entities, ent], sk.constraints, true);
        ps.openSketch(sk.id);
        logs.push(`Added ${ent.kind} (${ent.label}) to ${sk.name}.`);
        break;
      }

      case 'extrude_sketch': {
        const feats = ps.getFeatures();
        const sk =
          feats.find((f): f is SketchFeature => f.kind === 'sketch' && f.id === ps.activeSketchId) ??
          [...feats].reverse().find((f): f is SketchFeature => f.kind === 'sketch');
        if (!sk) {
          logs.push('No sketch found to extrude. Create a sketch with a closed profile first.');
          break;
        }
        const depthMm = Math.max(0.5, Number(p.depthMm ?? 40));
        const extCount = feats.filter((f) => f.kind === 'extrude').length + 1;
        const ext: ExtrudeFeature = {
          id: `ext-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          name: `Extrude${String(extCount).padStart(3, '0')}`,
          kind: 'extrude',
          sketchId: sk.id,
          depthMm,
          reverse: Boolean(p.reverse),
          symmetric: Boolean(p.symmetric),
          draftAngleDeg: 0,
          twistDeg: 0,
          operation: 'new-body',
          suppressed: false,
          createdAt: Date.now(),
        };
        await ps.addFeature(ext);
        ps.finishSketch();
        logs.push(`Extruded ${sk.name} by ${depthMm} mm as ${ext.name}.`);
        break;
      }

      case 'create_hole': {
        const bodies = useParametricStore.getState().builtBodies;
        const target = bodies[0];
        if (!target) {
          logs.push('No parametric solid body available for Hole feature. Extrude a sketch first.');
          break;
        }
        const diameterMm = Math.max(0.5, Number(p.diameterMm ?? 10));
        const depthMm = Math.max(1, Number(p.depthMm ?? Math.max(5, target.bboxMaxMm[2] - target.bboxMinMm[2])));
        const cx = (target.bboxMinMm[0] + target.bboxMaxMm[0]) / 2 + (Number(p.cx ?? 0) || 0);
        const cy = (target.bboxMinMm[1] + target.bboxMaxMm[1]) / 2 + (Number(p.cy ?? 0) || 0);
        const topZ = target.bboxMaxMm[2];
        const holeCount = ps.getFeatures().filter((f) => f.kind === 'hole').length + 1;
        const hole: HoleFeature = {
          id: `hole-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          name: `Hole${String(holeCount).padStart(3, '0')}`,
          kind: 'hole',
          targetBodyId: target.id,
          positionMm: [cx, cy, topZ],
          normal: [0, 0, 1],
          diameterMm,
          depthMm,
          throughAll: p.throughAll !== false,
          holeStyle: 'simple',
          cboreDiameterMm: diameterMm * 1.6,
          cboreDepthMm: 3,
          csinkDiameterMm: diameterMm * 1.6,
          csinkAngleDeg: 90,
          suppressed: false,
          createdAt: Date.now(),
        };
        await ps.addFeature(hole);
        ws.setActiveModule('cad');
        logs.push(`Cut Ø${diameterMm} mm hole at (${cx.toFixed(1)}, ${cy.toFixed(1)}, ${topZ.toFixed(1)}) mm.`);
        break;
      }

      case 'update_feature_depth': {
        const feats = ps.getFeatures();
        const kind = String(p.featureKind || 'extrude');
        const depthMm = Math.max(0.5, Number(p.depthMm ?? 60));
        const target = [...feats].reverse().find((f) => f.kind === kind);
        if (!target) {
          logs.push(`No ${kind} feature found to modify.`);
          break;
        }
        await ps.updateFeature(target.id, { depthMm } as Partial<ExtrudeFeature>);
        ws.setActiveModule('cad');
        logs.push(`Updated ${target.name} depth to ${depthMm} mm and rebuilt model.`);
        break;
      }

      case 'generate_drawing': {
        const viewKind = String(p.view || 'front') as
          | 'front'
          | 'top'
          | 'right'
          | 'isometric'
          | 'section';
        const sheet =
          project.draftingData ??
          createDefaultDrawingSheet({
            title: project.name,
            drawingNumber: project.code,
            revision: project.revision,
            material: project.material,
            author: project.author,
            modelHash: computeModelHash({
              builtBodies: ps.builtBodies,
              cadObjects: project.cadObjects,
            }),
          });
        const hasView = sheet.views.some((v) => v.kind === viewKind);
        const updatedSheet = hasView
          ? sheet
          : {
              ...sheet,
              views: [
                ...sheet.views,
                {
                  id: `dv-${Date.now()}`,
                  kind: viewKind,
                  label: viewKind.toUpperCase(),
                  xMm: 100,
                  yMm: 120,
                  scale: 1,
                  showHiddenLines: true,
                  showCenterlines: true,
                  showCenterMarks: true,
                },
              ],
            };
        const updatedProj: ProjectRecord = { ...project, draftingData: updatedSheet, updatedAt: Date.now() };
        useWorkspaceStore.setState((s) => ({
          projects: s.projects.map((pr) => (pr.id === updatedProj.id ? updatedProj : pr)),
        }));
        void saveProjectRecord(updatedProj);
        ws.setActiveModule('drafting');
        logs.push(`Opened Drafting with ${viewKind} engineering view.`);
        break;
      }

      case 'calculate_volume': {
        const partMesh = extractCamPartMesh(ps.builtBodies, project.cadObjects ?? []);
        const caeCfg = project.caeData ?? createDefaultCaeData(project.material);
        const mat =
          caeCfg.materials.find((m: CaeMaterial) => m.id === caeCfg.activeMaterialId) ??
          caeCfg.materials[0];
        const dfm = runDfmAnalysis(partMesh, ps.getFeatures(), mat, caeCfg.dfm);
        if (!partMesh.hasRealGeometry) {
          logs.push('No active 3D solid in workspace to measure.');
        } else {
          logs.push(
            `Volume: ${dfm.exactVolumeMm3.toFixed(0)} mm³ (${(dfm.exactVolumeMm3 / 1000).toFixed(2)} cm³) · Surface Area: ${(dfm.surfaceAreaMm2 / 100).toFixed(2)} cm² · Mass (${mat.name}): ${(dfm.massKg * 1000).toFixed(1)} g.`,
          );
        }
        break;
      }

      case 'create_assembly': {
        const comps = [];
        for (const b of ps.builtBodies) {
          const mesh = threeBodyPositionsToCadMesh(b.positions, b.indices);
          const stats = computeMeshStats(mesh, b.material);
          comps.push({
            id: `ac-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            name: b.name,
            sourceKind: 'parametric-part' as const,
            sourceProjectId: project.id,
            sourceBodyId: b.id,
            parentId: null,
            visible: true,
            fixed: comps.length === 0,
            material: b.material,
            positionMm: [0, 0, 0] as [number, number, number],
            rotationDeg: [0, 0, 0] as [number, number, number],
            scale: [1, 1, 1] as [number, number, number],
            explodeVectorMm: [0, 0, comps.length * 60] as [number, number, number],
            mesh,
            ...stats,
            createdAt: Date.now(),
          });
        }
        for (const o of project.cadObjects ?? []) {
          comps.push(createComponentFromCadObject(o));
        }
        const finalComps = comps.length > 0 ? comps : createStarterAssemblyComponents();
        const updatedProj = {
          ...project,
          assemblyData: {
            components: finalComps,
            constraints: [],
            explodedFactor: 0,
            updatedAt: Date.now(),
          },
          updatedAt: Date.now(),
        };
        useWorkspaceStore.setState((s) => ({
          projects: s.projects.map((pr) => (pr.id === updatedProj.id ? updatedProj : pr)),
        }));
        void saveProjectRecord(updatedProj);
        ws.setActiveModule('assembly');
        logs.push(
          comps.length > 0
            ? `Created assembly with ${finalComps.length} part(s) from active project.`
            : 'Created sample 3-part mechanical assembly (no parts existed yet).',
        );
        break;
      }

      case 'explain_model': {
        logs.push(buildModelSummaryText(project, ps.builtBodies));
        break;
      }

      case 'find_dfm_issues': {
        const partMesh = extractCamPartMesh(ps.builtBodies, project.cadObjects ?? []);
        const caeCfg = project.caeData ?? createDefaultCaeData(project.material);
        const mat =
          caeCfg.materials.find((m: CaeMaterial) => m.id === caeCfg.activeMaterialId) ??
          caeCfg.materials[0];
        const dfm = runDfmAnalysis(partMesh, ps.getFeatures(), mat, caeCfg.dfm);
        if (dfm.issues.length === 0) {
          logs.push(
            `DFM Passed: Min wall ${dfm.minWallMm?.toFixed(2) ?? '—'} mm, ${dfm.undercutFaceCount} undercuts, buy-to-fly ${dfm.buyToFlyRatio.toFixed(1)}:1.`,
          );
        } else {
          logs.push(
            `DFM Findings (${dfm.issues.length}): ${dfm.issues.map((i) => `[${i.severity.toUpperCase()}] ${i.message}`).join(' | ')}`,
          );
        }
        break;
      }

      case 'delete_object': {
        const cadObjs = project.cadObjects ?? [];
        if (cadObjs.length > 0) {
          const target = cadObjs[cadObjs.length - 1];
          ws.deleteCadObject(target.id);
          logs.push(`Deleted primitive "${target.name}".`);
        } else if (ps.getFeatures().length > 0) {
          const lastFeat = ps.getFeatures()[ps.getFeatures().length - 1];
          await ps.deleteFeature(lastFeat.id);
          logs.push(`Deleted parametric feature "${lastFeat.name}".`);
        } else {
          logs.push('No objects or features to delete.');
        }
        break;
      }

      case 'clear_sketch': {
        const feats = ps.getFeatures();
        const sk =
          feats.find((f): f is SketchFeature => f.kind === 'sketch' && f.id === ps.activeSketchId) ??
          [...feats].reverse().find((f): f is SketchFeature => f.kind === 'sketch');
        if (sk) {
          ps.updateSketchContent(sk.id, [], [], true);
          logs.push(`Cleared all entities from ${sk.name}.`);
        } else {
          ws.clearSketchEntities();
          logs.push('Cleared sketch canvas.');
        }
        break;
      }

      case 'switch_module': {
        const mod = String(p.module || 'cad') as Parameters<typeof ws.setActiveModule>[0];
        ws.setActiveModule(mod);
        logs.push(`Switched workspace to ${mod}.`);
        break;
      }
    }
  }

  return logs;
}
