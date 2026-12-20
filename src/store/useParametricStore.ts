import { create } from 'zustand';
import { solveSketchConstraints } from '../cad/constraintSolver';
import {
  initManifoldKernel,
  previewSingleFeature,
  rebuildParametricModel,
} from '../cad/manifoldKernel';
import { createStandardPlane } from '../cad/sketchGeometry';
import { saveProjectRecord } from '../db/indexedDb';
import type {
  BuiltSolidBody,
  FeatureDialogMode,
  ParametricFeature,
  ParametricSketchEntity,
  SelectedFaceInfo,
  SketchConstraint,
  SketchFeature,
  SketchPlaneDef,
} from '../types/parametric';
import { useWorkspaceStore } from './useWorkspaceStore';

interface ParametricRuntimeState {
  kernelReady: boolean;
  kernelError: string | null;
  rebuilding: boolean;
  builtBodies: BuiltSolidBody[];
  featureErrors: Record<string, string>;
  featureWarnings: Record<string, string>;
  activeSketchId: string | null;
  selectedParametricFeatureId: string | null;
  selectedParametricBodyId: string | null;
  selectedFace: SelectedFaceInfo | null;
  facePickMode: boolean;
  featureDialog: FeatureDialogMode;
  previewMesh: { positions: Float32Array; indices: Uint32Array } | null;

  // Actions
  ensureKernel: () => Promise<void>;
  rebuildNow: (featuresOverride?: ParametricFeature[]) => Promise<void>;
  getFeatures: () => ParametricFeature[];
  commitFeatures: (next: ParametricFeature[], recordUndo?: boolean) => Promise<void>;

  createSketch: (plane?: SketchPlaneDef, name?: string) => SketchFeature;
  openSketch: (sketchId: string) => void;
  finishSketch: () => void;
  updateSketchPlane: (sketchId: string, plane: SketchPlaneDef) => void;
  updateSketchContent: (
    sketchId: string,
    entities: ParametricSketchEntity[],
    constraints: SketchConstraint[],
    recordUndo?: boolean,
  ) => void;

  addFeature: (feature: ParametricFeature) => Promise<void>;
  updateFeature: (featureId: string, patch: Partial<ParametricFeature>) => Promise<void>;
  renameFeature: (featureId: string, name: string) => void;
  toggleSuppressFeature: (featureId: string) => Promise<void>;
  deleteFeature: (featureId: string) => Promise<void>;

  selectParametricFeature: (id: string | null) => void;
  selectParametricBody: (id: string | null) => void;
  setSelectedFace: (face: SelectedFaceInfo | null) => void;
  setFacePickMode: (on: boolean) => void;
  openFeatureDialog: (mode: FeatureDialogMode) => void;
  updatePreview: (candidate: ParametricFeature | null) => Promise<void>;
  clearPreview: () => void;
}

function nextFeatureName(features: ParametricFeature[], prefix: string): string {
  const count = features.filter((f) => f.name.startsWith(prefix)).length + 1;
  return `${prefix}${String(count).padStart(3, '0')}`;
}

function hideReferenceAssemblyForActiveProject(): void {
  const ws = useWorkspaceStore.getState();
  const current = ws.getActiveProject();
  if (!current.showReferenceAssembly) return;
  const updated = {
    ...current,
    showReferenceAssembly: false,
    updatedAt: Date.now(),
  };
  useWorkspaceStore.setState((s) => ({
    projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
  }));
  if (ws.preferences.autoSave) {
    void saveProjectRecord(updated);
  }
}

export const useParametricStore = create<ParametricRuntimeState>((set, get) => ({
  kernelReady: false,
  kernelError: null,
  rebuilding: false,
  builtBodies: [],
  featureErrors: {},
  featureWarnings: {},
  activeSketchId: null,
  selectedParametricFeatureId: null,
  selectedParametricBodyId: null,
  selectedFace: null,
  facePickMode: false,
  featureDialog: null,
  previewMesh: null,

  ensureKernel: async () => {
    try {
      await initManifoldKernel();
      set({ kernelReady: true, kernelError: null });
    } catch (err) {
      set({
        kernelReady: false,
        kernelError: err instanceof Error ? err.message : 'Unable to start Manifold WASM kernel.',
      });
    }
  },

  getFeatures: () => {
    return useWorkspaceStore.getState().getActiveProject().parametricFeatures ?? [];
  },

  commitFeatures: async (next, recordUndo = true) => {
    const ws = useWorkspaceStore.getState();
    const current = ws.getActiveProject();
    if (recordUndo) {
      ws.commitHistorySnapshot(structuredClone(current));
    }
    const updated = {
      ...current,
      parametricFeatures: next,
      updatedAt: Date.now(),
    };
    useWorkspaceStore.setState((s) => ({
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    if (ws.preferences.autoSave) {
      void saveProjectRecord(updated);
    }
    await get().rebuildNow(next);
  },

  rebuildNow: async (featuresOverride) => {
    const ws = useWorkspaceStore.getState();
    const project = ws.getActiveProject();
    const features = featuresOverride ?? project.parametricFeatures ?? [];
    if (features.length === 0) {
      set({ builtBodies: [], featureErrors: {}, featureWarnings: {}, rebuilding: false });
      return;
    }
    set({ rebuilding: true });
    const res = await rebuildParametricModel(features, project.material);
    set({
      builtBodies: res.bodies,
      featureErrors: res.featureErrors,
      featureWarnings: res.featureWarnings,
      kernelReady: res.kernelReady,
      kernelError: res.kernelError ?? null,
      rebuilding: false,
    });
  },

  createSketch: (plane, name) => {
    const features = get().getFeatures();
    const resolvedPlane = plane ?? createStandardPlane('XY', 0);
    const sketch: SketchFeature = {
      id: `skf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: name ?? nextFeatureName(features, 'Sketch'),
      kind: 'sketch',
      suppressed: false,
      createdAt: Date.now(),
      plane: resolvedPlane,
      entities: [],
      constraints: [],
      solveSummary: {
        status: 'under-constrained',
        dof: 0,
        variables: 0,
        constraintRows: 0,
        rank: 0,
        redundantCount: 0,
        iterations: 0,
        maxResidual: 0,
        unsatisfiedIds: [],
        closedProfileCount: 0,
      },
    };
    hideReferenceAssemblyForActiveProject();
    void get().commitFeatures([...features, sketch], true);
    set({
      activeSketchId: sketch.id,
      selectedParametricFeatureId: sketch.id,
      facePickMode: false,
    });
    useWorkspaceStore.getState().setActiveModule('sketch');
    useWorkspaceStore.getState().pushToast(`Created ${sketch.name} on ${resolvedPlane.label}.`, 'success');
    return sketch;
  },

  openSketch: (sketchId) => {
    set({
      activeSketchId: sketchId,
      selectedParametricFeatureId: sketchId,
      featureDialog: null,
      previewMesh: null,
    });
    useWorkspaceStore.getState().setActiveModule('sketch');
  },

  finishSketch: () => {
    hideReferenceAssemblyForActiveProject();
    const ws = useWorkspaceStore.getState();
    void get().rebuildNow();
    ws.setActiveModule('cad');
    ws.triggerCameraPreset('fit');
    ws.pushToast('Sketch finished. Ready for Extrude, Revolve, Pocket, or Loft.', 'success');
  },

  updateSketchPlane: (sketchId, plane) => {
    const features = get().getFeatures();
    const next = features.map((f) =>
      f.id === sketchId && f.kind === 'sketch' ? { ...f, plane } : f,
    );
    void get().commitFeatures(next, true);
  },

  updateSketchContent: (sketchId, entities, constraints, recordUndo = true) => {
    const solved = solveSketchConstraints(entities, constraints);
    const features = get().getFeatures();
    const next = features.map((f) =>
      f.id === sketchId && f.kind === 'sketch'
        ? {
            ...f,
            entities: solved.entities,
            constraints: solved.constraints,
            solveSummary: solved.summary,
          }
        : f,
    );
    void get().commitFeatures(next, recordUndo);
  },

  addFeature: async (feature) => {
    if (
      feature.kind === 'extrude' ||
      feature.kind === 'revolve' ||
      feature.kind === 'loft' ||
      feature.kind === 'sweep' ||
      feature.kind === 'imported-mesh'
    ) {
      hideReferenceAssemblyForActiveProject();
    }
    const features = get().getFeatures();
    const next = [...features, feature];
    await get().commitFeatures(next, true);
    const err = get().featureErrors[feature.id];
    const warn = get().featureWarnings[feature.id];
    set({
      selectedParametricFeatureId: feature.id,
      featureDialog: null,
      previewMesh: null,
    });
    const ws = useWorkspaceStore.getState();
    if (err) {
      ws.pushToast(`${feature.name}: ${err}`, 'warning');
    } else if (warn) {
      ws.pushToast(`${feature.name}: ${warn}`, 'info');
    } else {
      ws.pushToast(`Applied ${feature.name}.`, 'success');
      ws.triggerCameraPreset('fit');
    }
  },

  updateFeature: async (featureId, patch) => {
    const features = get().getFeatures();
    const next = features.map((f) =>
      f.id === featureId ? ({ ...f, ...patch } as ParametricFeature) : f,
    );
    await get().commitFeatures(next, true);
    const err = get().featureErrors[featureId];
    const warn = get().featureWarnings[featureId];
    const ws = useWorkspaceStore.getState();
    if (err) ws.pushToast(err, 'warning');
    else if (warn) ws.pushToast(warn, 'info');
    set({ featureDialog: null, previewMesh: null });
  },

  renameFeature: (featureId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const features = get().getFeatures();
    const next = features.map((f) => (f.id === featureId ? { ...f, name: trimmed } : f));
    void get().commitFeatures(next, true);
  },

  toggleSuppressFeature: async (featureId) => {
    const features = get().getFeatures();
    const next = features.map((f) =>
      f.id === featureId ? { ...f, suppressed: !f.suppressed } : f,
    );
    await get().commitFeatures(next, true);
  },

  deleteFeature: async (featureId) => {
    const features = get().getFeatures();
    const next = features.filter((f) => f.id !== featureId);
    await get().commitFeatures(next, true);
    set((s) => ({
      selectedParametricFeatureId:
        s.selectedParametricFeatureId === featureId ? null : s.selectedParametricFeatureId,
      activeSketchId: s.activeSketchId === featureId ? null : s.activeSketchId,
    }));
    useWorkspaceStore.getState().pushToast('Feature deleted and model rebuilt.');
  },

  selectParametricFeature: (id) => set({ selectedParametricFeatureId: id }),
  selectParametricBody: (id) => set({ selectedParametricBodyId: id }),
  setSelectedFace: (face) => set({ selectedFace: face }),
  setFacePickMode: (on) => set({ facePickMode: on }),
  openFeatureDialog: (mode) =>
    set({
      featureDialog: mode,
      previewMesh: null,
      facePickMode: false,
    }),

  updatePreview: async (candidate) => {
    if (!candidate) {
      set({ previewMesh: null });
      return;
    }
    const mesh = await previewSingleFeature(get().getFeatures(), candidate);
    set({ previewMesh: mesh });
  },

  clearPreview: () => set({ previewMesh: null }),
}));
