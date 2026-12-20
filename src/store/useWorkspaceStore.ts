import { create } from 'zustand';
import {
  clearAssistantMessages,
  deleteMachine,
  deleteProjectRecord,
  exportDatabaseSnapshot,
  importDatabaseSnapshot,
  loadAllProjects,
  loadAssistantMessages,
  loadMachines,
  loadPreferences,
  loadRecoverySnapshots,
  resetWorkspaceDatabase,
  saveAssistantMessage,
  saveMachine,
  savePreferences,
  saveProjectRecord,
  saveRecoverySnapshot,
  type RecoverySnapshot,
} from '../db/indexedDb';
import { THEMES_BY_ID } from '../config/themes';
import { captureActiveWorkspaceThumbnail } from '../utils/thumbnailCapture';
import {
  createDefaultCamOps,
  createFeaturesForModel,
  SEED_MACHINES,
  SEED_PROJECTS,
} from '../config/seedData';
import {
  DEFAULT_PRIMITIVE_DIMENSIONS_MM,
  PRIMITIVE_LABELS,
} from '../utils/cadMath';
import type {
  AssemblyModelType,
  AssistantMessage,
  CadObject,
  CadObjectDimensionsMm,
  CameraPreset,
  CamOperation,
  FeatureNode,
  MachineProfile,
  ModuleId,
  PrimitiveType,
  ProjectKind,
  ProjectRecord,
  SketchEntity,
  SketchTool,
  ThemeId,
  ToastNotice,
  TransformToolMode,
  UnitSystem,
  ViewShadeMode,
  WorkspacePreferences,
} from '../types/workspace';
import type { AiModelId, AiStatusInfo, AiThinkingLevel } from '../types/ai';
import { applyThemeToDocument, getInitialThemeId } from '../utils/themeUtils';

export type ActiveModal =
  | 'new-project'
  | 'open-project'
  | 'import-cad'
  | 'export-cad'
  | 'save-as'
  | 'rename-project'
  | 'delete-project'
  | null;

interface WorkspaceState {
  hydrated: boolean;
  themeId: ThemeId;
  activeModule: ModuleId;
  ribbonCollapsed: boolean;
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  mobileMenuOpen: boolean;
  activeModal: ActiveModal;
  modalTargetProjectId: string | null;
  newProjectKind: ProjectKind;
  projects: ProjectRecord[];
  activeProjectId: string;
  recoverySnapshots: RecoverySnapshot[];
  lastSavedAt: number | null;
  hasUnsavedChanges: boolean;
  selectedNodeId: string | null;
  selectedNodeIds: string[];
  transformMode: TransformToolMode;
  showDimensionsOverlay: boolean;
  machines: MachineProfile[];
  assistantMessages: AssistantMessage[];
  assistantLoading: boolean;
  aiConfig: {
    model: AiModelId;
    thinkingLevel: AiThinkingLevel;
    requireConfirmation: 'complex-and-destructive' | 'always';
  };
  aiStatus: AiStatusInfo | null;
  viewMode: ViewShadeMode;
  cameraPreset: CameraPreset;
  cameraRequestNonce: number;
  cursorCoords: [number, number, number];
  sketchTool: SketchTool;
  preferences: WorkspacePreferences;
  toasts: ToastNotice[];
  undoStack: ProjectRecord[];
  redoStack: ProjectRecord[];

  // Actions
  hydrate: () => Promise<void>;
  setTheme: (themeId: ThemeId) => void;
  setActiveModule: (moduleId: ModuleId) => void;
  toggleRibbon: () => void;
  toggleLeftPanel: () => void;
  toggleRightPanel: () => void;
  setLeftPanelOpen: (open: boolean) => void;
  setRightPanelOpen: (open: boolean) => void;
  setMobileMenuOpen: (open: boolean) => void;
  openModal: (modal: ActiveModal, kind?: ProjectKind, targetProjectId?: string | null) => void;
  openRenameModal: (projectId: string) => void;
  requestDeleteProject: (projectId: string) => void;
  selectNode: (nodeId: string | null, additive?: boolean) => void;
  selectAllCadObjects: () => void;
  clearSelection: () => void;
  setTransformMode: (mode: TransformToolMode) => void;
  toggleShowDimensions: () => void;
  toggleReferenceAssembly: () => void;
  setCursorCoords: (coords: [number, number, number]) => void;
  setViewMode: (mode: ViewShadeMode) => void;
  triggerCameraPreset: (preset: CameraPreset) => void;
  setExplodedFactor: (factor: number) => void;
  toggleSectionPlane: () => void;
  setSketchTool: (tool: SketchTool) => void;
  updatePreferences: (patch: Partial<WorkspacePreferences>) => void;
  pushToast: (message: string, kind?: ToastNotice['kind']) => void;
  dismissToast: (id: string) => void;

  // CAD Solid Modeling actions
  addCadPrimitive: (type: PrimitiveType, customDimsMm?: CadObjectDimensionsMm) => CadObject;
  updateCadObject: (
    id: string,
    patch: Partial<Omit<CadObject, 'id'>>,
    recordUndo?: boolean,
  ) => void;
  persistActiveProjectQuietly: () => void;
  commitHistorySnapshot: (snapshot: ProjectRecord) => void;
  duplicateSelectedNodes: () => void;
  deleteSelectedNodes: () => void;
  deleteCadObject: (id: string) => void;
  setSelectedVisibility: (visible: boolean) => void;
  updateSelectedCadMaterial: (material: string) => void;

  // Project actions
  getActiveProject: () => ProjectRecord;
  openProject: (projectId: string, targetModule?: ModuleId) => void;
  createProject: (input: {
    name: string;
    kind: ProjectKind;
    modelType: AssemblyModelType;
    material: string;
    units: UnitSystem;
    description?: string;
    targetModule?: ModuleId;
  }) => Promise<ProjectRecord>;
  cloneTemplate: (template: ProjectRecord) => Promise<void>;
  duplicateProject: (projectId: string) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  saveActiveProject: () => Promise<void>;
  saveProjectAs: (input: {
    name: string;
    code?: string;
    revision?: string;
    description?: string;
  }) => Promise<ProjectRecord>;
  renameProject: (
    projectId: string,
    patch: { name: string; code?: string; revision?: string; description?: string },
  ) => Promise<void>;
  restoreRecoverySnapshot: (snapshotId: string) => Promise<void>;
  setActiveModelType: (modelType: AssemblyModelType) => void;
  toggleNodeVisibility: (nodeId: string) => void;
  updateNodeTransform: (
    nodeId: string,
    patch: Partial<Pick<FeatureNode, 'position' | 'rotation' | 'material'>>,
  ) => void;
  addFeatureToActiveProject: (kind: 'extrude' | 'revolve' | 'hole' | 'fillet' | 'component') => void;
  addSketchEntity: (entity: SketchEntity) => void;
  clearSketchEntities: () => void;
  addCamOperation: (kind: 'rough' | 'finish' | 'drill') => void;
  toggleCamOperation: (opId: string) => void;
  updateCaeLoad: (loadNewtons: number) => void;
  undo: () => void;
  redo: () => void;

  // Machine Hub
  addMachine: (machine: Omit<MachineProfile, 'id'>) => Promise<void>;
  removeMachine: (machineId: string) => Promise<void>;

  // AI Assistant
  setAiConfig: (
    patch: Partial<{
      model: AiModelId;
      thinkingLevel: AiThinkingLevel;
      requireConfirmation: 'complex-and-destructive' | 'always';
    }>,
  ) => void;
  checkAiStatus: () => Promise<void>;
  sendAssistantMessage: (content: string, modelSummary?: string) => Promise<void>;
  appendAssistantMessage: (msg: AssistantMessage) => void;
  markAssistantActionsApplied: (messageId: string, executionSummary?: string) => void;
  clearAssistantHistory: () => Promise<void>;

  // Storage
  exportBackup: () => Promise<void>;
  importBackup: (jsonText: string) => Promise<{ projectsImported: number; machinesImported: number }>;
  resetDemoData: () => Promise<void>;
}

let lastAutoRecoveryMs = 0;

const initialTheme = getInitialThemeId();

const defaultPreferences: WorkspacePreferences = {
  units: 'mm',
  gridSnap: true,
  gridSizeMm: 10,
  showOrigin: true,
  showGrid: true,
  autoSave: true,
  defaultTheme: initialTheme,
  defaultViewMode: 'edges',
  explodedFactor: 0,
  showSectionPlane: false,
};

function mapTree(
  nodes: FeatureNode[],
  fn: (node: FeatureNode) => FeatureNode,
): FeatureNode[] {
  return nodes.map((node) => {
    const updated = fn(node);
    if (updated.children) {
      return { ...updated, children: mapTree(updated.children, fn) };
    }
    return updated;
  });
}

export function findNodeById(
  nodes: FeatureNode[],
  id: string | null,
): FeatureNode | null {
  if (!id) return null;
  for (const node of nodes) {
    if (node.id === id) return node;
    if (node.children) {
      const found = findNodeById(node.children, id);
      if (found) return found;
    }
  }
  return null;
}

function makeProjectCode(): string {
  const num = Math.floor(1100 + Math.random() * 8800);
  return `TN-${num}`;
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  hydrated: false,
  themeId: initialTheme,
  activeModule: 'home',
  ribbonCollapsed: false,
  leftPanelOpen: true,
  rightPanelOpen: true,
  mobileMenuOpen: false,
  activeModal: null,
  modalTargetProjectId: null,
  newProjectKind: 'part',
  projects: SEED_PROJECTS,
  activeProjectId: SEED_PROJECTS[0].id,
  recoverySnapshots: [],
  lastSavedAt: null,
  hasUnsavedChanges: false,
  selectedNodeId: SEED_PROJECTS[0].features[0]?.id ?? null,
  selectedNodeIds: SEED_PROJECTS[0].features[0]?.id ? [SEED_PROJECTS[0].features[0].id] : [],
  transformMode: 'select',
  showDimensionsOverlay: true,
  machines: SEED_MACHINES,
  assistantMessages: [],
  assistantLoading: false,
  aiConfig: {
    model: 'gemini-helium',
    thinkingLevel: 'medium',
    requireConfirmation: 'complex-and-destructive',
  },
  aiStatus: null,
  viewMode: 'edges',
  cameraPreset: 'iso',
  cameraRequestNonce: 0,
  cursorCoords: [0, 0, 0],
  sketchTool: 'line',
  preferences: defaultPreferences,
  toasts: [],
  undoStack: [],
  redoStack: [],

  hydrate: async () => {
    const [projects, prefs, machines, assistantMessages, recoverySnapshots] = await Promise.all([
      loadAllProjects(),
      loadPreferences(),
      loadMachines(),
      loadAssistantMessages(),
      loadRecoverySnapshots(),
    ]);

    const normalizedProjects = projects.map((p) => ({
      ...p,
      cadObjects: p.cadObjects ?? [],
      showReferenceAssembly: p.showReferenceAssembly ?? false,
    }));

    const mergedPrefs: WorkspacePreferences = {
      ...defaultPreferences,
      ...(prefs ?? {}),
    };

    const resolvedTheme = getInitialThemeId() || mergedPrefs.defaultTheme;
    applyThemeToDocument(resolvedTheme);

    const activeProject = normalizedProjects[0] ?? SEED_PROJECTS[0];
    const initialSelected = activeProject.features[0]?.id ?? null;
    set({
      hydrated: true,
      projects: normalizedProjects,
      activeProjectId: activeProject.id,
      recoverySnapshots,
      lastSavedAt: activeProject.updatedAt ?? Date.now(),
      hasUnsavedChanges: false,
      selectedNodeId: initialSelected,
      selectedNodeIds: initialSelected ? [initialSelected] : [],
      machines,
      assistantMessages,
      preferences: { ...mergedPrefs, defaultTheme: resolvedTheme },
      viewMode: mergedPrefs.defaultViewMode,
      themeId: resolvedTheme,
    });
  },

  setTheme: (themeId) => {
    applyThemeToDocument(themeId);
    const nextPrefs = { ...get().preferences, defaultTheme: themeId };
    set({ themeId, preferences: nextPrefs });
    void savePreferences(nextPrefs);
  },

  setActiveModule: (moduleId) => {
    set({ activeModule: moduleId, mobileMenuOpen: false });
    if (moduleId === 'cae') {
      set({ viewMode: 'stress' });
    } else if (moduleId === 'cad' || moduleId === 'modeling' || moduleId === 'assembly' || moduleId === 'cam') {
      if (get().viewMode === 'stress') {
        set({ viewMode: 'edges' });
      }
    }
  },

  toggleRibbon: () => set((s) => ({ ribbonCollapsed: !s.ribbonCollapsed })),
  toggleLeftPanel: () => set((s) => ({ leftPanelOpen: !s.leftPanelOpen })),
  toggleRightPanel: () => set((s) => ({ rightPanelOpen: !s.rightPanelOpen })),
  setLeftPanelOpen: (open) => set({ leftPanelOpen: open }),
  setRightPanelOpen: (open) => set({ rightPanelOpen: open }),
  setMobileMenuOpen: (open) => set({ mobileMenuOpen: open }),
  openModal: (modal, kind, targetProjectId) =>
    set({
      activeModal: modal,
      newProjectKind: kind ?? get().newProjectKind,
      modalTargetProjectId: targetProjectId === undefined ? null : targetProjectId,
      mobileMenuOpen: false,
    }),

  openRenameModal: (projectId) =>
    set({
      activeModal: 'rename-project',
      modalTargetProjectId: projectId,
      mobileMenuOpen: false,
    }),

  requestDeleteProject: (projectId) =>
    set({
      activeModal: 'delete-project',
      modalTargetProjectId: projectId,
      mobileMenuOpen: false,
    }),

  selectNode: (nodeId, additive = false) => {
    if (!nodeId) {
      set({ selectedNodeId: null, selectedNodeIds: [] });
      return;
    }
    const currentIds = get().selectedNodeIds;
    if (additive) {
      const exists = currentIds.includes(nodeId);
      const nextIds = exists
        ? currentIds.filter((id) => id !== nodeId)
        : [...currentIds, nodeId];
      set({
        selectedNodeIds: nextIds,
        selectedNodeId: nextIds.length > 0 ? nextIds[nextIds.length - 1] : null,
      });
    } else {
      set({ selectedNodeIds: [nodeId], selectedNodeId: nodeId });
    }
  },
  selectAllCadObjects: () => {
    const cadIds = (get().getActiveProject().cadObjects ?? []).map((o) => o.id);
    set({
      selectedNodeIds: cadIds,
      selectedNodeId: cadIds.length > 0 ? cadIds[cadIds.length - 1] : null,
    });
  },
  clearSelection: () => set({ selectedNodeId: null, selectedNodeIds: [] }),
  setTransformMode: (mode) => set({ transformMode: mode }),
  toggleShowDimensions: () =>
    set((s) => ({ showDimensionsOverlay: !s.showDimensionsOverlay })),
  toggleReferenceAssembly: () => {
    const current = get().getActiveProject();
    const nextVisible = !(current.showReferenceAssembly ?? false);
    const updated: ProjectRecord = {
      ...current,
      showReferenceAssembly: nextVisible,
      updatedAt: Date.now(),
    };
    set((s) => ({
      undoStack: [...s.undoStack.slice(-20), current],
      redoStack: [],
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
    get().pushToast(nextVisible ? 'Reference assembly shown.' : 'Reference assembly hidden.');
  },
  setCursorCoords: (coords) => set({ cursorCoords: coords }),
  setViewMode: (mode) => set({ viewMode: mode }),
  triggerCameraPreset: (preset) =>
    set((s) => ({
      cameraPreset: preset,
      cameraRequestNonce: s.cameraRequestNonce + 1,
    })),

  setExplodedFactor: (factor) => {
    const clamped = Math.max(0, Math.min(1, factor));
    const nextPrefs = { ...get().preferences, explodedFactor: clamped };
    set({ preferences: nextPrefs });
  },

  toggleSectionPlane: () => {
    const next = !get().preferences.showSectionPlane;
    get().updatePreferences({ showSectionPlane: next });
    get().pushToast(next ? 'Section cut plane enabled.' : 'Section cut plane hidden.');
  },

  setSketchTool: (tool) => set({ sketchTool: tool }),

  updatePreferences: (patch) => {
    const nextPrefs = { ...get().preferences, ...patch };
    set({ preferences: nextPrefs });
    void savePreferences(nextPrefs);
  },

  pushToast: (message, kind = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, kind }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 3200);
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  getActiveProject: () => {
    const { projects, activeProjectId } = get();
    return projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? SEED_PROJECTS[0];
  },

  addCadPrimitive: (type, customDimsMm) => {
    const current = get().getActiveProject();
    const existing = current.cadObjects ?? [];
    const dims = customDimsMm ?? { ...DEFAULT_PRIMITIVE_DIMENSIONS_MM[type] };
    const countOfType = existing.filter((o) => o.type === type).length + 1;
    const slotIndex = existing.length;
    const refVisible = current.showReferenceAssembly ?? false;

    // Ground the solid flush with Y=0 build plate
    const yHalf =
      type === 'torus'
        ? Math.max(0.03, Math.min(dims.depth / 2, (dims.width / 2) * 0.65)) / 100
        : dims.height / 200;

    let posX = 0;
    let posZ = 0;
    if (refVisible) {
      // Arrange cleanly outside the central reference assembly so solids never hide inside it
      const ringRadius = 2.65 + Math.floor(slotIndex / 6) * 1.45;
      const angle = ((slotIndex % 6) / 6) * Math.PI * 2 - Math.PI / 6;
      posX = Number((Math.cos(angle) * ringRadius).toFixed(2));
      posZ = Number((Math.sin(angle) * ringRadius).toFixed(2));
    } else if (slotIndex > 0) {
      const col = slotIndex % 4;
      const row = Math.floor(slotIndex / 4);
      posX = Number(((col - 1.5) * 1.5).toFixed(2));
      posZ = Number((row * 1.5).toFixed(2));
    }

    const newObj: CadObject = {
      id: `cad-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${PRIMITIVE_LABELS[type]} ${countOfType}`,
      type,
      visible: true,
      material: current.material,
      position: [posX, Number(yHalf.toFixed(3)), posZ],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      dimensionsMm: dims,
      createdAt: Date.now(),
    };

    const updated: ProjectRecord = {
      ...current,
      cadObjects: [...existing, newObj],
      updatedAt: Date.now(),
    };

    set((s) => ({
      undoStack: [...s.undoStack.slice(-20), current],
      redoStack: [],
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
      selectedNodeIds: [newObj.id],
      selectedNodeId: newObj.id,
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
    get().pushToast(`Added ${newObj.name}.`, 'success');
    return newObj;
  },

  updateCadObject: (id, patch, recordUndo = false) => {
    const current = get().getActiveProject();
    const cadObjects = current.cadObjects ?? [];
    if (!cadObjects.some((o) => o.id === id)) return;
    const updated: ProjectRecord = {
      ...current,
      cadObjects: cadObjects.map((obj) => (obj.id === id ? { ...obj, ...patch } : obj)),
      updatedAt: Date.now(),
    };
    set((s) => ({
      ...(recordUndo ? { undoStack: [...s.undoStack.slice(-20), current], redoStack: [] } : {}),
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    if (recordUndo && get().preferences.autoSave) void saveProjectRecord(updated);
  },

  persistActiveProjectQuietly: () => {
    if (!get().preferences.autoSave) {
      set({ hasUnsavedChanges: true });
      return;
    }
    const current = get().getActiveProject();
    const bgHex = THEMES_BY_ID[get().themeId]?.colors.viewportBg ?? '#071426';
    const thumb = captureActiveWorkspaceThumbnail(bgHex);
    const updated: ProjectRecord = thumb ? { ...current, thumbnail: thumb } : current;
    if (thumb) {
      set((s) => ({
        projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
      }));
    }
    void saveProjectRecord(updated);
    const now = Date.now();
    set({ lastSavedAt: now, hasUnsavedChanges: false });
    if (now - lastAutoRecoveryMs > 60000) {
      lastAutoRecoveryMs = now;
      void saveRecoverySnapshot(updated, 'autosave').then((snap) => {
        if (snap) {
          set((s) => ({ recoverySnapshots: [snap, ...s.recoverySnapshots].slice(0, 18) }));
        }
      });
    }
  },

  commitHistorySnapshot: (snapshot) => {
    set((s) => ({
      undoStack: [...s.undoStack.slice(-20), snapshot],
      redoStack: [],
    }));
  },

  duplicateSelectedNodes: () => {
    const current = get().getActiveProject();
    const selectedIds = new Set(get().selectedNodeIds);
    const cadObjects = current.cadObjects ?? [];
    const targets = cadObjects.filter((o) => selectedIds.has(o.id));
    if (targets.length === 0) {
      get().pushToast('Select one or more solid bodies to duplicate.', 'info');
      return;
    }
    const now = Date.now();
    const clones: CadObject[] = targets.map((src, idx) => ({
      ...structuredClone(src),
      id: `cad-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${src.name} (Copy)`,
      position: [
        Number((src.position[0] + 0.55).toFixed(3)),
        src.position[1],
        Number((src.position[2] + 0.45).toFixed(3)),
      ],
      createdAt: now + idx,
    }));
    const updated: ProjectRecord = {
      ...current,
      cadObjects: [...cadObjects, ...clones],
      updatedAt: now,
    };
    const newIds = clones.map((c) => c.id);
    set((s) => ({
      undoStack: [...s.undoStack.slice(-20), current],
      redoStack: [],
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
      selectedNodeIds: newIds,
      selectedNodeId: newIds[newIds.length - 1] ?? null,
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
    get().pushToast(`Duplicated ${clones.length} solid${clones.length > 1 ? 's' : ''}.`, 'success');
  },

  deleteSelectedNodes: () => {
    const current = get().getActiveProject();
    const selectedIds = new Set(get().selectedNodeIds);
    const cadObjects = current.cadObjects ?? [];
    const remaining = cadObjects.filter((o) => !selectedIds.has(o.id));
    const removedCount = cadObjects.length - remaining.length;
    if (removedCount === 0) {
      get().pushToast('Select one or more solid bodies to delete.', 'info');
      return;
    }
    const updated: ProjectRecord = {
      ...current,
      cadObjects: remaining,
      updatedAt: Date.now(),
    };
    set((s) => ({
      undoStack: [...s.undoStack.slice(-20), current],
      redoStack: [],
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
      selectedNodeIds: [],
      selectedNodeId: null,
      transformMode: 'select',
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
    get().pushToast(`Deleted ${removedCount} solid${removedCount > 1 ? 's' : ''}.`);
  },

  deleteCadObject: (id) => {
    const current = get().getActiveProject();
    const cadObjects = current.cadObjects ?? [];
    const target = cadObjects.find((o) => o.id === id);
    if (!target) return;
    const remaining = cadObjects.filter((o) => o.id !== id);
    const updated: ProjectRecord = {
      ...current,
      cadObjects: remaining,
      updatedAt: Date.now(),
    };
    set((s) => ({
      undoStack: [...s.undoStack.slice(-20), current],
      redoStack: [],
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
      selectedNodeIds: s.selectedNodeIds.filter((sid) => sid !== id),
      selectedNodeId: s.selectedNodeId === id ? null : s.selectedNodeId,
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
    get().pushToast(`Deleted "${target.name}".`);
  },

  setSelectedVisibility: (visible) => {
    const current = get().getActiveProject();
    const selectedIds = new Set(get().selectedNodeIds);
    if (selectedIds.size === 0) return;
    const updated: ProjectRecord = {
      ...current,
      cadObjects: (current.cadObjects ?? []).map((obj) =>
        selectedIds.has(obj.id) ? { ...obj, visible } : obj,
      ),
      features: mapTree(current.features, (node) =>
        selectedIds.has(node.id) ? { ...node, visible } : node,
      ),
      updatedAt: Date.now(),
    };
    set((s) => ({
      undoStack: [...s.undoStack.slice(-20), current],
      redoStack: [],
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
  },

  updateSelectedCadMaterial: (material) => {
    const current = get().getActiveProject();
    const selectedIds = new Set(get().selectedNodeIds);
    const updated: ProjectRecord = {
      ...current,
      cadObjects: (current.cadObjects ?? []).map((obj) =>
        selectedIds.has(obj.id) ? { ...obj, material } : obj,
      ),
      updatedAt: Date.now(),
    };
    set((s) => ({
      undoStack: [...s.undoStack.slice(-20), current],
      redoStack: [],
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
  },

  openProject: (projectId, targetModule) => {
    const proj = get().projects.find((p) => p.id === projectId);
    if (!proj) return;
    const initialId = proj.features[0]?.id ?? proj.cadObjects?.[0]?.id ?? null;
    set({
      activeProjectId: proj.id,
      selectedNodeId: initialId,
      selectedNodeIds: initialId ? [initialId] : [],
      transformMode: 'select',
      activeModule: targetModule ?? (proj.kind === 'sketch' ? 'sketch' : proj.module || 'cad'),
      activeModal: null,
      undoStack: [],
      redoStack: [],
    });
    get().pushToast(`Opened ${proj.name}.`, 'success');
  },

  createProject: async ({ name, kind, modelType, material, units, description, targetModule }) => {
    const now = Date.now();
    const project: ProjectRecord = {
      id: `proj-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || `Untitled ${kind}`,
      code: makeProjectCode(),
      kind,
      module: targetModule ?? (kind === 'sketch' ? 'sketch' : kind === 'assembly' ? 'assembly' : 'cad'),
      modelType,
      showReferenceAssembly: false,
      description:
        description?.trim() || `New parametric ${kind} authored in TurebNex workspace.`,
      material,
      units,
      revision: 'Rev A',
      author: 'Local Engineer',
      createdAt: now,
      updatedAt: now,
      features: createFeaturesForModel(modelType),
      cadObjects: [],
      camOperations: createDefaultCamOps(),
      sketchEntities: [],
      caeStudy: {
        name: 'Default Static Study',
        analysisType: 'Linear Static',
        loadNewtons: 10000,
        constraint: 'Primary datum flange fixed',
        maxStressMPa: 184.0,
        yieldStrengthMPa: 620.0,
        maxDisplacementMm: 0.09,
        safetyFactor: 3.37,
        meshElements: 68500,
      },
    };

    await saveProjectRecord(project);
    const initialId = project.features[0]?.id ?? null;
    set((s) => ({
      projects: [project, ...s.projects],
      activeProjectId: project.id,
      selectedNodeId: initialId,
      selectedNodeIds: initialId ? [initialId] : [],
      transformMode: 'select',
      activeModule: project.module,
      activeModal: null,
      undoStack: [],
      redoStack: [],
    }));
    get().pushToast(`Created ${project.name}.`, 'success');
    return project;
  },

  cloneTemplate: async (template) => {
    await get().createProject({
      name: `${template.name} Copy`,
      kind: template.kind,
      modelType: template.modelType,
      material: template.material,
      units: template.units,
      description: template.description,
      targetModule: template.module === 'home' ? 'cad' : template.module,
    });
  },

  duplicateProject: async (projectId) => {
    const source = get().projects.find((p) => p.id === projectId);
    if (!source) return;
    const now = Date.now();
    const copy: ProjectRecord = {
      ...structuredClone(source),
      id: `proj-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${source.name} (Copy)`,
      code: makeProjectCode(),
      createdAt: now,
      updatedAt: now,
    };
    await saveProjectRecord(copy);
    set((s) => ({ projects: [copy, ...s.projects] }));
    get().pushToast(`Duplicated ${source.name}.`, 'success');
  },

  deleteProject: async (projectId) => {
    const target = get().projects.find((p) => p.id === projectId);
    const remaining = get().projects.filter((p) => p.id !== projectId);
    if (remaining.length === 0) {
      get().pushToast('Keep at least one active project in the workspace.', 'warning');
      return;
    }
    if (target) {
      const snap = await saveRecoverySnapshot(target, 'before-delete');
      if (snap) {
        set((s) => ({ recoverySnapshots: [snap, ...s.recoverySnapshots].slice(0, 18) }));
      }
    }
    await deleteProjectRecord(projectId);
    const nextActive =
      get().activeProjectId === projectId ? remaining[0].id : get().activeProjectId;
    set({
      projects: remaining,
      activeProjectId: nextActive,
      activeModal: null,
      modalTargetProjectId: null,
    });
    get().pushToast('Project deleted. Recovery snapshot retained in Settings.', 'info');
  },

  saveActiveProject: async () => {
    const current = get().getActiveProject();
    const bgHex = THEMES_BY_ID[get().themeId]?.colors.viewportBg ?? '#071426';
    const thumb = captureActiveWorkspaceThumbnail(bgHex);
    const now = Date.now();
    const updated: ProjectRecord = {
      ...current,
      thumbnail: thumb ?? current.thumbnail,
      updatedAt: now,
    };
    await saveProjectRecord(updated);
    const snap = await saveRecoverySnapshot(updated, 'manual');
    set((s) => ({
      projects: s.projects
        .map((p) => (p.id === updated.id ? updated : p))
        .sort((a, b) => b.updatedAt - a.updatedAt),
      recoverySnapshots: snap
        ? [snap, ...s.recoverySnapshots].slice(0, 18)
        : s.recoverySnapshots,
      lastSavedAt: now,
      hasUnsavedChanges: false,
    }));
    get().pushToast(`Saved ${updated.name} locally.`, 'success');
  },

  saveProjectAs: async ({ name, code, revision, description }) => {
    const current = get().getActiveProject();
    const bgHex = THEMES_BY_ID[get().themeId]?.colors.viewportBg ?? '#071426';
    const thumb = captureActiveWorkspaceThumbnail(bgHex);
    const now = Date.now();
    const copy: ProjectRecord = {
      ...structuredClone(current),
      id: `proj-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || `${current.name} (Save As)`,
      code: code?.trim() || makeProjectCode(),
      revision: revision?.trim() || current.revision,
      description: description?.trim() ?? current.description,
      thumbnail: thumb ?? current.thumbnail,
      createdAt: now,
      updatedAt: now,
    };
    await saveProjectRecord(copy);
    const snap = await saveRecoverySnapshot(copy, 'manual');
    set((s) => ({
      projects: [copy, ...s.projects],
      activeProjectId: copy.id,
      activeModal: null,
      modalTargetProjectId: null,
      recoverySnapshots: snap ? [snap, ...s.recoverySnapshots].slice(0, 18) : s.recoverySnapshots,
      lastSavedAt: now,
      hasUnsavedChanges: false,
    }));
    get().pushToast(`Saved as "${copy.name}".`, 'success');
    return copy;
  },

  renameProject: async (projectId, patch) => {
    const target = get().projects.find((p) => p.id === projectId);
    if (!target) return;
    const now = Date.now();
    const updated: ProjectRecord = {
      ...target,
      name: patch.name.trim() || target.name,
      code: patch.code?.trim() || target.code,
      revision: patch.revision?.trim() || target.revision,
      description: patch.description !== undefined ? patch.description.trim() : target.description,
      updatedAt: now,
    };
    await saveProjectRecord(updated);
    set((s) => ({
      projects: s.projects
        .map((p) => (p.id === updated.id ? updated : p))
        .sort((a, b) => b.updatedAt - a.updatedAt),
      activeModal: null,
      modalTargetProjectId: null,
      lastSavedAt: now,
    }));
    get().pushToast(`Updated "${updated.name}".`, 'success');
  },

  restoreRecoverySnapshot: async (snapshotId) => {
    const snap = get().recoverySnapshots.find((r) => r.id === snapshotId);
    if (!snap) return;
    const restored: ProjectRecord = {
      ...structuredClone(snap.project),
      updatedAt: Date.now(),
    };
    await saveProjectRecord(restored);
    set((s) => {
      const exists = s.projects.some((p) => p.id === restored.id);
      const nextProjects = exists
        ? s.projects.map((p) => (p.id === restored.id ? restored : p))
        : [restored, ...s.projects];
      return {
        projects: nextProjects.sort((a, b) => b.updatedAt - a.updatedAt),
        activeProjectId: restored.id,
        activeModule: restored.module === 'home' ? 'cad' : restored.module,
        lastSavedAt: restored.updatedAt,
        hasUnsavedChanges: false,
      };
    });
    get().pushToast(`Recovered "${restored.name}" from snapshot.`, 'success');
  },

  setActiveModelType: (modelType) => {
    const current = get().getActiveProject();
    const updated: ProjectRecord = {
      ...current,
      modelType,
      features: createFeaturesForModel(modelType),
      updatedAt: Date.now(),
    };
    const initialId = updated.features[0]?.id ?? null;
    set((s) => ({
      undoStack: [...s.undoStack.slice(-20), current],
      redoStack: [],
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
      selectedNodeId: initialId,
      selectedNodeIds: initialId ? [initialId] : [],
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
  },

  toggleNodeVisibility: (nodeId) => {
    const current = get().getActiveProject();
    const isCadObj = (current.cadObjects ?? []).some((o) => o.id === nodeId);
    const updated: ProjectRecord = {
      ...current,
      cadObjects: isCadObj
        ? (current.cadObjects ?? []).map((o) =>
            o.id === nodeId ? { ...o, visible: !o.visible } : o,
          )
        : current.cadObjects,
      features: !isCadObj
        ? mapTree(current.features, (node) =>
            node.id === nodeId ? { ...node, visible: !node.visible } : node,
          )
        : current.features,
      updatedAt: Date.now(),
    };
    set((s) => ({
      undoStack: [...s.undoStack.slice(-20), current],
      redoStack: [],
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
  },

  updateNodeTransform: (nodeId, patch) => {
    const current = get().getActiveProject();
    const updated: ProjectRecord = {
      ...current,
      features: mapTree(current.features, (node) =>
        node.id === nodeId ? { ...node, ...patch } : node,
      ),
      updatedAt: Date.now(),
    };
    set((s) => ({
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
  },

  addFeatureToActiveProject: (kind) => {
    const current = get().getActiveProject();
    const labels: Record<typeof kind, string> = {
      extrude: 'Extrude Boss',
      revolve: 'Revolve Profile',
      hole: 'M8 Bolt Pattern',
      fillet: 'Edge Fillet R3',
      component: 'Sub-Component',
    };
    const count = (current.features[0]?.children?.length ?? 0) + 1;
    const newNode: FeatureNode = {
      id: `node-${Date.now()}`,
      name: `${labels[kind]} ${count}`,
      type: kind === 'component' ? 'component' : 'body',
      visible: true,
      material: current.material,
      massKg: Number((0.45 + count * 0.12).toFixed(2)),
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      dimensionsMm: [60, 40, 24],
    };
    const updated: ProjectRecord = {
      ...current,
      features: current.features.map((root, idx) =>
        idx === 0
          ? { ...root, children: [...(root.children ?? []), newNode] }
          : root,
      ),
      updatedAt: Date.now(),
    };
    set((s) => ({
      undoStack: [...s.undoStack.slice(-15), current],
      redoStack: [],
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
      selectedNodeId: newNode.id,
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
    get().pushToast(`Added ${newNode.name} to model tree.`, 'success');
  },

  addSketchEntity: (entity) => {
    const current = get().getActiveProject();
    const updated: ProjectRecord = {
      ...current,
      sketchEntities: [...(current.sketchEntities ?? []), entity],
      updatedAt: Date.now(),
    };
    set((s) => ({
      undoStack: [...s.undoStack.slice(-15), current],
      redoStack: [],
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
  },

  clearSketchEntities: () => {
    const current = get().getActiveProject();
    const updated: ProjectRecord = {
      ...current,
      sketchEntities: [],
      updatedAt: Date.now(),
    };
    set((s) => ({
      undoStack: [...s.undoStack.slice(-15), current],
      redoStack: [],
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
    get().pushToast('Sketch canvas cleared.');
  },

  addCamOperation: (kind) => {
    const current = get().getActiveProject();
    const presets: Record<typeof kind, Omit<CamOperation, 'id'>> = {
      rough: {
        name: 'Adaptive Pocket Pass',
        strategy: '3D Adaptive Clearing',
        tool: 'Ø10mm Carbide Endmill',
        spindleRpm: 12000,
        feedMmMin: 2600,
        stepoverMm: 2.0,
        estMinutes: 11.4,
        enabled: true,
      },
      finish: {
        name: 'Scallop Surface Finish',
        strategy: '3D Scallop Contour',
        tool: 'Ø6mm Ball-Nose',
        spindleRpm: 16000,
        feedMmMin: 1850,
        stepoverMm: 0.35,
        estMinutes: 16.2,
        enabled: true,
      },
      drill: {
        name: 'Spot & Tap Cycle',
        strategy: 'Rigid Tapping',
        tool: 'M8 × 1.25 Spiral Tap',
        spindleRpm: 950,
        feedMmMin: 1187,
        stepoverMm: 0,
        estMinutes: 3.6,
        enabled: true,
      },
    };
    const op: CamOperation = { id: `op-${Date.now()}`, ...presets[kind] };
    const updated: ProjectRecord = {
      ...current,
      camOperations: [...(current.camOperations ?? []), op],
      updatedAt: Date.now(),
    };
    set((s) => ({ projects: s.projects.map((p) => (p.id === updated.id ? updated : p)) }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
    get().pushToast(`Added CAM operation: ${op.name}.`, 'success');
  },

  toggleCamOperation: (opId) => {
    const current = get().getActiveProject();
    const updated: ProjectRecord = {
      ...current,
      camOperations: (current.camOperations ?? []).map((op) =>
        op.id === opId ? { ...op, enabled: !op.enabled } : op,
      ),
      updatedAt: Date.now(),
    };
    set((s) => ({ projects: s.projects.map((p) => (p.id === updated.id ? updated : p)) }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
  },

  updateCaeLoad: (loadNewtons) => {
    const current = get().getActiveProject();
    const base = current.caeStudy ?? {
      name: 'Linear Static Study',
      analysisType: 'Linear Static' as const,
      loadNewtons: 10000,
      constraint: 'Fixed bearing journals',
      maxStressMPa: 184,
      yieldStrengthMPa: 880,
      maxDisplacementMm: 0.1,
      safetyFactor: 4.78,
      meshElements: 96000,
    };
    const ratio = loadNewtons / Math.max(1, base.loadNewtons);
    const maxStressMPa = Number((base.maxStressMPa * ratio).toFixed(1));
    const maxDisplacementMm = Number((base.maxDisplacementMm * ratio).toFixed(2));
    const safetyFactor = Number((base.yieldStrengthMPa / Math.max(1, maxStressMPa)).toFixed(2));
    const updated: ProjectRecord = {
      ...current,
      caeStudy: {
        ...base,
        loadNewtons,
        maxStressMPa,
        maxDisplacementMm,
        safetyFactor,
      },
      updatedAt: Date.now(),
    };
    set((s) => ({ projects: s.projects.map((p) => (p.id === updated.id ? updated : p)) }));
    if (get().preferences.autoSave) void saveProjectRecord(updated);
  },

  undo: () => {
    const { undoStack, redoStack, projects, selectedNodeIds } = get();
    if (undoStack.length === 0) {
      get().pushToast('Nothing to undo.');
      return;
    }
    const previous = undoStack[undoStack.length - 1];
    const current = get().getActiveProject();
    const validIds = selectedNodeIds.filter(
      (id) =>
        (previous.cadObjects ?? []).some((o) => o.id === id) ||
        Boolean(findNodeById(previous.features, id)),
    );
    set({
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, current],
      projects: projects.map((p) => (p.id === previous.id ? previous : p)),
      selectedNodeIds: validIds,
      selectedNodeId: validIds.length > 0 ? validIds[validIds.length - 1] : null,
    });
    if (get().preferences.autoSave) void saveProjectRecord(previous);
    get().pushToast('Undid last change.');
  },

  redo: () => {
    const { undoStack, redoStack, projects, selectedNodeIds } = get();
    if (redoStack.length === 0) {
      get().pushToast('Nothing to redo.');
      return;
    }
    const next = redoStack[redoStack.length - 1];
    const current = get().getActiveProject();
    const validIds = selectedNodeIds.filter(
      (id) =>
        (next.cadObjects ?? []).some((o) => o.id === id) ||
        Boolean(findNodeById(next.features, id)),
    );
    set({
      redoStack: redoStack.slice(0, -1),
      undoStack: [...undoStack, current],
      projects: projects.map((p) => (p.id === next.id ? next : p)),
      selectedNodeIds: validIds,
      selectedNodeId: validIds.length > 0 ? validIds[validIds.length - 1] : null,
    });
    if (get().preferences.autoSave) void saveProjectRecord(next);
    get().pushToast('Redid change.');
  },

  addMachine: async (machine) => {
    const record: MachineProfile = {
      ...machine,
      id: `mach-${Date.now()}`,
    };
    await saveMachine(record);
    set((s) => ({ machines: [...s.machines, record] }));
    get().pushToast(`Registered ${record.name} in Machine Hub.`, 'success');
  },

  removeMachine: async (machineId) => {
    await deleteMachine(machineId);
    set((s) => ({ machines: s.machines.filter((m) => m.id !== machineId) }));
    get().pushToast('Machine profile removed.');
  },

  setAiConfig: (patch) => {
    set((s) => ({ aiConfig: { ...s.aiConfig, ...patch } }));
  },

  checkAiStatus: async () => {
    try {
      const res = await fetch('/api/assistant/status');
      if (!res.ok) throw new Error('Status check failed');
      const data = (await res.json()) as AiStatusInfo;
      set({ aiStatus: data });
    } catch {
      set({
        aiStatus: {
          configured: false,
          defaultModel: 'gemini-helium',
          supportedModels: [
            { id: 'gemini-helium', label: 'Gemini Helium (Fast Engineering)' },
            { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Balanced Reasoning)' },
          ],
          checkedAt: Date.now(),
        },
      });
    }
  },

  sendAssistantMessage: async (content, modelSummary) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    const project = get().getActiveProject();
    const { model, thinkingLevel } = get().aiConfig;
    const userMsg: AssistantMessage = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
      contextModule: get().activeModule,
    };
    const priorHistory = get().assistantMessages.filter((m) => !m.error);
    set((s) => ({
      assistantMessages: [...s.assistantMessages, userMsg],
      assistantLoading: true,
    }));
    void saveAssistantMessage(userMsg);

    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          model,
          thinkingLevel,
          history: priorHistory.slice(-8).map((m) => ({ role: m.role, content: m.content })),
          context: {
            module: get().activeModule,
            projectName: project.name,
            material: project.material,
            units: get().preferences.units,
            modelSummary,
          },
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Assistant request failed.');
      }
      const replyMsg: AssistantMessage = {
        id: `msg-${Date.now()}-a`,
        role: 'assistant',
        content: data.reply,
        timestamp: Date.now(),
        contextModule: get().activeModule,
        proposedActions: Array.isArray(data.proposedActions) ? data.proposedActions : [],
        actionsApplied: false,
        source: 'gemini',
      };
      set((s) => ({
        assistantMessages: [...s.assistantMessages, replyMsg],
        assistantLoading: false,
      }));
      void saveAssistantMessage(replyMsg);
    } catch (err: unknown) {
      const errorMsg: AssistantMessage = {
        id: `msg-${Date.now()}-e`,
        role: 'assistant',
        content:
          err instanceof Error
            ? err.message
            : 'Unable to reach the assistant endpoint. Check your connection and try again.',
        timestamp: Date.now(),
        error: true,
      };
      set((s) => ({
        assistantMessages: [...s.assistantMessages, errorMsg],
        assistantLoading: false,
      }));
    }
  },

  appendAssistantMessage: (msg) => {
    set((s) => ({ assistantMessages: [...s.assistantMessages, msg] }));
    void saveAssistantMessage(msg);
  },

  markAssistantActionsApplied: (messageId, executionSummary) => {
    set((s) => ({
      assistantMessages: s.assistantMessages.map((m) => {
        if (m.id !== messageId) return m;
        const updated: AssistantMessage = {
          ...m,
          actionsApplied: true,
          content: executionSummary ? `${m.content}\n\nApplied:\n${executionSummary}` : m.content,
        };
        void saveAssistantMessage(updated);
        return updated;
      }),
    }));
  },

  clearAssistantHistory: async () => {
    await clearAssistantMessages();
    set({ assistantMessages: [] });
    get().pushToast('Cleared assistant conversation.');
  },

  exportBackup: async () => {
    const json = await exportDatabaseSnapshot();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `turebnex-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    get().pushToast('Workspace backup exported.', 'success');
  },

  importBackup: async (jsonText) => {
    const result = await importDatabaseSnapshot(jsonText);
    const normalized = result.projects.map((p) => ({
      ...p,
      cadObjects: p.cadObjects ?? [],
      showReferenceAssembly: p.showReferenceAssembly ?? false,
    }));
    set({
      projects: normalized,
      machines: result.machines,
      activeProjectId: normalized[0]?.id ?? get().activeProjectId,
      lastSavedAt: Date.now(),
      hasUnsavedChanges: false,
    });
    get().pushToast(
      `Restored ${result.projectsImported} project(s) and ${result.machinesImported} machine(s) from backup.`,
      'success',
    );
    return {
      projectsImported: result.projectsImported,
      machinesImported: result.machinesImported,
    };
  },

  resetDemoData: async () => {
    const { projects, machines } = await resetWorkspaceDatabase();
    const initialId = projects[0].features[0]?.id ?? null;
    set({
      projects,
      machines,
      activeProjectId: projects[0].id,
      selectedNodeId: initialId,
      selectedNodeIds: initialId ? [initialId] : [],
      transformMode: 'select',
      undoStack: [],
      redoStack: [],
    });
    get().pushToast('Workspace projects reset to defaults.', 'success');
  },
}));
