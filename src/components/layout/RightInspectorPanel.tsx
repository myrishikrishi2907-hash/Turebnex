import React from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  PanelRightClose,
  PenTool,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
} from 'lucide-react';
import { useParametricStore } from '../../store/useParametricStore';
import { findNodeById, useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { CadObject, UnitSystem } from '../../types/workspace';
import {
  computeCadMassKg,
  computeCadVolumeCm3,
  MATERIAL_OPTIONS,
  mmToUnits,
  PRIMITIVE_LABELS,
  unitsToMm,
} from '../../utils/cadMath';
import { formatLength } from '../../utils/themeUtils';

function getDimensionFields(obj: CadObject): {
  key: 'width' | 'height' | 'depth';
  label: string;
}[] {
  switch (obj.type) {
    case 'sphere':
      return [{ key: 'width', label: 'Diameter' }];
    case 'cylinder':
    case 'cone':
      return [
        { key: 'width', label: 'Diameter' },
        { key: 'height', label: 'Height' },
      ];
    case 'torus':
      return [
        { key: 'width', label: 'Major Dia' },
        { key: 'depth', label: 'Tube Dia' },
      ];
    case 'block':
    case 'wedge':
    default:
      return [
        { key: 'width', label: 'Width (X)' },
        { key: 'height', label: 'Height (Y)' },
        { key: 'depth', label: 'Depth (Z)' },
      ];
  }
}

interface NumberInputProps {
  label: string;
  value: number;
  step?: number;
  min?: number;
  onChange: (nextVal: number) => void;
  onCommit?: () => void;
  onEditStart?: () => void;
}

const NumericField: React.FC<NumberInputProps> = ({
  label,
  value,
  step = 1,
  min,
  onChange,
  onCommit,
  onEditStart,
}) => (
  <label className="flex flex-col gap-0.5 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 py-1">
    <span className="text-[10px] text-[var(--tn-text-subtle)]">{label}</span>
    <input
      type="number"
      step={step}
      min={min}
      value={Number.isFinite(value) ? value : 0}
      onFocus={() => onEditStart?.()}
      onChange={(e) => {
        const parsed = parseFloat(e.target.value);
        if (Number.isFinite(parsed)) {
          onChange(min !== undefined ? Math.max(min, parsed) : parsed);
        }
      }}
      onBlur={() => onCommit?.()}
      className="w-full bg-transparent font-mono-tech text-[11px] font-medium text-[var(--tn-text)] focus:outline-none"
    />
  </label>
);

export const RightInspectorPanel: React.FC = () => {
  const rightPanelOpen = useWorkspaceStore((s) => s.rightPanelOpen);
  const toggleRightPanel = useWorkspaceStore((s) => s.toggleRightPanel);
  const selectedNodeId = useWorkspaceStore((s) => s.selectedNodeId);
  const selectedNodeIds = useWorkspaceStore((s) => s.selectedNodeIds);
  const updateNodeTransform = useWorkspaceStore((s) => s.updateNodeTransform);
  const updateCadObject = useWorkspaceStore((s) => s.updateCadObject);
  const updateSelectedCadMaterial = useWorkspaceStore((s) => s.updateSelectedCadMaterial);
  const commitHistorySnapshot = useWorkspaceStore((s) => s.commitHistorySnapshot);
  const duplicateSelectedNodes = useWorkspaceStore((s) => s.duplicateSelectedNodes);
  const deleteSelectedNodes = useWorkspaceStore((s) => s.deleteSelectedNodes);
  const setSelectedVisibility = useWorkspaceStore((s) => s.setSelectedVisibility);
  const clearSelection = useWorkspaceStore((s) => s.clearSelection);
  const persistActiveProjectQuietly = useWorkspaceStore((s) => s.persistActiveProjectQuietly);
  const saveActiveProject = useWorkspaceStore((s) => s.saveActiveProject);
  const preferences = useWorkspaceStore((s) => s.preferences);
  const updatePreferences = useWorkspaceStore((s) => s.updatePreferences);
  const setExplodedFactor = useWorkspaceStore((s) => s.setExplodedFactor);
  const showDimensionsOverlay = useWorkspaceStore((s) => s.showDimensionsOverlay);
  const toggleShowDimensions = useWorkspaceStore((s) => s.toggleShowDimensions);
  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const project = useWorkspaceStore(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );
  const pendingSnapshotRef = React.useRef<ReturnType<typeof useWorkspaceStore.getState>['projects'][number] | null>(null);

  if (!rightPanelOpen) return null;

  const beginNumericEdit = () => {
    pendingSnapshotRef.current = structuredClone(useWorkspaceStore.getState().getActiveProject());
  };

  const commitPendingSnapshot = () => {
    if (pendingSnapshotRef.current) {
      commitHistorySnapshot(pendingSnapshotRef.current);
      pendingSnapshotRef.current = null;
    }
  };

  const finishNumericEdit = () => {
    pendingSnapshotRef.current = null;
    persistActiveProjectQuietly();
  };

  const units: UnitSystem = preferences.units;
  const cadObjects = project.cadObjects ?? [];
  const selectedCadObjects = cadObjects.filter((o) => selectedNodeIds.includes(o.id));
  const selectedCad =
    selectedCadObjects.length === 1
      ? selectedCadObjects[0]
      : cadObjects.find((o) => o.id === selectedNodeId) ?? null;

  const selectedFeature =
    selectedCadObjects.length === 0 ? findNodeById(project.features, selectedNodeId) : null;

  const builtBodies = useParametricStore((s) => s.builtBodies);
  const featureErrors = useParametricStore((s) => s.featureErrors);
  const featureWarnings = useParametricStore((s) => s.featureWarnings);
  const selectedParametricBodyId = useParametricStore((s) => s.selectedParametricBodyId);
  const selectedParametricFeatureId = useParametricStore((s) => s.selectedParametricFeatureId);
  const selectedFace = useParametricStore((s) => s.selectedFace);
  const createSketch = useParametricStore((s) => s.createSketch);
  const openSketch = useParametricStore((s) => s.openSketch);
  const openFeatureDialog = useParametricStore((s) => s.openFeatureDialog);
  const updateFeature = useParametricStore((s) => s.updateFeature);
  const toggleSuppressFeature = useParametricStore((s) => s.toggleSuppressFeature);
  const deleteFeature = useParametricStore((s) => s.deleteFeature);

  const selectedParamBody =
    selectedCadObjects.length === 0 && !selectedFeature
      ? builtBodies.find((b) => b.id === selectedParametricBodyId) ?? null
      : null;

  const selectedParamFeature =
    selectedCadObjects.length === 0 && !selectedFeature
      ? (project.parametricFeatures ?? []).find((f) => f.id === selectedParametricFeatureId) ?? null
      : null;

  const materialDensityKgPerM3 = (mat: string): number => {
    const m = mat.toLowerCase();
    if (m.includes('titanium')) return 4430;
    if (m.includes('steel')) return 7850;
    if (m.includes('copper') || m.includes('brass')) return 8700;
    if (m.includes('carbon')) return 1600;
    if (m.includes('nylon') || m.includes('abs') || m.includes('peek')) return 1200;
    return 2700; // Aluminum default
  };

  const renderCadSingleInspector = (obj: CadObject) => {
    const dimFields = getDimensionFields(obj);
    const volCm3 = computeCadVolumeCm3(obj);
    const massKg = computeCadMassKg(obj);

    const handleDimChange = (key: 'width' | 'height' | 'depth', displayVal: number) => {
      commitPendingSnapshot();
      const mmVal = unitsToMm(displayVal, units);
      const nextDims = { ...obj.dimensionsMm, [key]: mmVal };
      if (obj.type === 'sphere' && key === 'width') {
        nextDims.height = mmVal;
        nextDims.depth = mmVal;
      } else if ((obj.type === 'cylinder' || obj.type === 'cone') && key === 'width') {
        nextDims.depth = mmVal;
      } else if (obj.type === 'torus' && key === 'depth') {
        nextDims.height = mmVal;
      }
      updateCadObject(obj.id, { dimensionsMm: nextDims }, false);
    };

    const handleVecChange = (
      field: 'position' | 'rotation' | 'scale',
      axisIndex: 0 | 1 | 2,
      rawVal: number,
    ) => {
      commitPendingSnapshot();
      const next: [number, number, number] = [...obj[field]];
      next[axisIndex] = field === 'scale' ? Math.max(0.05, rawVal) : rawVal;
      updateCadObject(obj.id, { [field]: next }, false);
    };

    const allVisible = obj.visible;

    return (
      <>
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[var(--tn-text-subtle)]">
              Solid Body · {PRIMITIVE_LABELS[obj.type]}
            </span>
            <span className="text-[10px] font-mono-tech text-[var(--tn-highlight)]">
              {allVisible ? 'Visible' : 'Hidden'}
            </span>
          </div>
          <input
            type="text"
            value={obj.name}
            onChange={(e) => updateCadObject(obj.id, { name: e.target.value }, false)}
            onBlur={persistActiveProjectQuietly}
            aria-label="Solid body name"
            className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2.5 py-1.5 text-xs font-semibold text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
          />
          <div className="flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={duplicateSelectedNodes}
              className="flex flex-1 items-center justify-center gap-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] py-1.5 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
            >
              <Copy className="h-3 w-3" />
              <span>Duplicate</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedVisibility(!allVisible)}
              className="inline-flex h-7 w-8 items-center justify-center rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
              title={allVisible ? 'Hide solid' : 'Show solid'}
              aria-label={allVisible ? 'Hide solid' : 'Show solid'}
            >
              {allVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={deleteSelectedNodes}
              className="inline-flex h-7 w-8 items-center justify-center rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] text-red-400 hover:border-red-400 cursor-pointer"
              title="Delete solid"
              aria-label="Delete solid"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>

        {/* Parametric Dimensions */}
        <section className="space-y-2 border-t border-[var(--tn-border)] pt-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[var(--tn-text-subtle)]">
              Dimensions ({units})
            </span>
            <button
              type="button"
              onClick={toggleShowDimensions}
              className="text-[10px] font-medium text-[var(--tn-highlight)] hover:underline cursor-pointer"
            >
              {showDimensionsOverlay ? 'Hide 3D Labels' : 'Show 3D Labels'}
            </button>
          </div>
          <div className={`grid gap-1.5 ${dimFields.length === 1 ? 'grid-cols-1' : dimFields.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
            {dimFields.map((f) => (
              <NumericField
                key={f.key}
                label={f.label}
                value={mmToUnits(obj.dimensionsMm[f.key], units)}
                step={units === 'mm' ? 5 : units === 'in' ? 0.1 : 0.01}
                min={units === 'mm' ? 1 : 0.01}
                onEditStart={beginNumericEdit}
                onChange={(v) => handleDimChange(f.key, v)}
                onCommit={finishNumericEdit}
              />
            ))}
          </div>
        </section>

        {/* Position / Rotation / Scale */}
        <section className="space-y-2.5 border-t border-[var(--tn-border)] pt-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[var(--tn-text-subtle)]">
              Transform
            </span>
            <button
              type="button"
              onClick={() =>
                updateCadObject(
                  obj.id,
                  { rotation: [0, 0, 0], scale: [1, 1, 1] },
                  true,
                )
              }
              className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--tn-text-muted)] hover:text-[var(--tn-highlight)] cursor-pointer"
              title="Reset rotation and scale"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>Reset</span>
            </button>
          </div>

          <div className="space-y-1">
            <div className="text-[10px] text-[var(--tn-text-subtle)]">
              Position ({units})
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                <NumericField
                  key={axis}
                  label={axis}
                  value={mmToUnits(obj.position[idx] * 100, units)}
                  step={units === 'mm' ? 5 : units === 'in' ? 0.2 : 0.01}
                  onEditStart={beginNumericEdit}
                  onChange={(v) =>
                    handleVecChange('position', idx as 0 | 1 | 2, Number((unitsToMmAllowNeg(v, units) / 100).toFixed(3)))
                  }
                  onCommit={finishNumericEdit}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[10px] text-[var(--tn-text-subtle)]">
              Rotation (deg)
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['Rx', 'Ry', 'Rz'] as const).map((axis, idx) => (
                <NumericField
                  key={axis}
                  label={axis}
                  value={Number(obj.rotation[idx].toFixed(1))}
                  step={5}
                  onEditStart={beginNumericEdit}
                  onChange={(v) => handleVecChange('rotation', idx as 0 | 1 | 2, v)}
                  onCommit={finishNumericEdit}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[10px] text-[var(--tn-text-subtle)]">
              Scale Factor
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['Sx', 'Sy', 'Sz'] as const).map((axis, idx) => (
                <NumericField
                  key={axis}
                  label={axis}
                  value={Number(obj.scale[idx].toFixed(2))}
                  step={0.1}
                  min={0.05}
                  onEditStart={beginNumericEdit}
                  onChange={(v) => handleVecChange('scale', idx as 0 | 1 | 2, v)}
                  onCommit={finishNumericEdit}
                />
              ))}
            </div>
          </div>
        </section>

        {/* Material & Color */}
        <section className="space-y-2 border-t border-[var(--tn-border)] pt-3.5">
          <label
            htmlFor="inspector-cad-material"
            className="block text-[11px] font-medium text-[var(--tn-text-subtle)]"
          >
            Material Assignment
          </label>
          <select
            id="inspector-cad-material"
            value={obj.material}
            onChange={(e) => updateCadObject(obj.id, { material: e.target.value }, true)}
            className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2.5 py-1.5 text-xs text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
          >
            {MATERIAL_OPTIONS.map((mat) => (
              <option key={mat} value={mat}>
                {mat}
              </option>
            ))}
          </select>

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-[var(--tn-text-subtle)]">Surface Override</span>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={obj.customColor || '#9DB8D6'}
                onChange={(e) => updateCadObject(obj.id, { customColor: e.target.value }, false)}
                onBlur={persistActiveProjectQuietly}
                aria-label="Custom solid color"
                className="h-6 w-8 cursor-pointer rounded border border-[var(--tn-border)] bg-transparent p-0.5"
              />
              {obj.customColor && (
                <button
                  type="button"
                  onClick={() => updateCadObject(obj.id, { customColor: undefined }, true)}
                  className="text-[10px] font-medium text-[var(--tn-highlight)] hover:underline cursor-pointer"
                >
                  Theme
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Calculated Mass Properties */}
        <section className="space-y-1.5 border-t border-[var(--tn-border)] pt-3.5">
          <div className="text-[11px] font-medium text-[var(--tn-text-subtle)]">
            Mass Properties
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--tn-text-muted)]">Volume</span>
            <span className="font-mono-tech font-medium text-[var(--tn-text)]">
              {volCm3.toFixed(1)} cm³
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--tn-text-muted)]">Estimated Mass</span>
            <span className="font-mono-tech font-medium text-[var(--tn-text)]">
              {massKg.toFixed(3)} kg
            </span>
          </div>
        </section>
      </>
    );
  };

  return (
    <aside
      aria-label="Properties Inspector"
      className="tn-theme-surface flex h-full w-72 shrink-0 flex-col border-l border-[var(--tn-border)] bg-[var(--tn-panel-alt)]"
    >
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-[var(--tn-border)] px-3">
        <span className="font-display text-xs font-semibold text-[var(--tn-text)]">
          Properties
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void saveActiveProject()}
            className="inline-flex h-6 items-center gap-1 rounded px-2 text-[10px] font-medium text-[var(--tn-highlight)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
            title="Save project to IndexedDB (Ctrl+S)"
          >
            <Save className="h-3 w-3" />
            <span>Save</span>
          </button>
          <button
            type="button"
            onClick={toggleRightPanel}
            className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
            title="Collapse panel"
            aria-label="Collapse Properties Inspector"
          >
            <PanelRightClose className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="tn-scrollbar flex-1 overflow-y-auto p-3 space-y-4">
        {selectedCadObjects.length > 1 ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-[var(--tn-text)]">
                {selectedCadObjects.length} Solids Selected
              </div>
              <button
                type="button"
                onClick={clearSelection}
                className="text-[10px] font-medium text-[var(--tn-highlight)] hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
            <div className="space-y-1 max-h-28 overflow-y-auto rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2">
              {selectedCadObjects.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between text-[11px] text-[var(--tn-text-muted)]"
                >
                  <span className="truncate">{o.name}</span>
                  <span className="font-mono-tech text-[10px]">{PRIMITIVE_LABELS[o.type]}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={duplicateSelectedNodes}
                className="flex items-center justify-center gap-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] py-1.5 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
              >
                <Copy className="h-3 w-3" />
                <span>Dup</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedVisibility(selectedCadObjects.some((o) => !o.visible))
                }
                className="flex items-center justify-center gap-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] py-1.5 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
              >
                <Eye className="h-3 w-3" />
                <span>{selectedCadObjects.every((o) => o.visible) ? 'Hide' : 'Show'}</span>
              </button>
              <button
                type="button"
                onClick={deleteSelectedNodes}
                className="flex items-center justify-center gap-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] py-1.5 text-[11px] font-medium text-red-400 hover:border-red-400 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>Del</span>
              </button>
            </div>
            <div className="space-y-1">
              <label
                htmlFor="inspector-bulk-material"
                className="block text-[11px] font-medium text-[var(--tn-text-subtle)]"
              >
                Apply Material to Selection
              </label>
              <select
                id="inspector-bulk-material"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) updateSelectedCadMaterial(e.target.value);
                }}
                className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2.5 py-1.5 text-xs text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
              >
                <option value="" disabled>
                  Choose material...
                </option>
                {MATERIAL_OPTIONS.map((mat) => (
                  <option key={mat} value={mat}>
                    {mat}
                  </option>
                ))}
              </select>
            </div>
          </section>
        ) : selectedCad ? (
          renderCadSingleInspector(selectedCad)
        ) : selectedParamBody || selectedParamFeature ? (
          <div className="space-y-4">
            {selectedParamBody && (
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[var(--tn-text-subtle)]">
                    Parametric Solid
                  </span>
                  <span className="text-[10px] font-mono-tech text-[var(--tn-highlight)]">
                    {selectedParamBody.watertight ? 'Watertight' : 'Check Mesh'}
                  </span>
                </div>
                <div className="text-sm font-semibold text-[var(--tn-text)]">
                  {selectedParamBody.name}
                </div>
                <div className="grid grid-cols-3 gap-1 text-center">
                  <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-1.5">
                    <div className="text-[9px] text-[var(--tn-text-subtle)]">Length (X)</div>
                    <div className="font-mono-tech text-[11px] font-medium text-[var(--tn-text)]">
                      {formatLength(selectedParamBody.bboxMaxMm[0] - selectedParamBody.bboxMinMm[0], units)}
                    </div>
                  </div>
                  <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-1.5">
                    <div className="text-[9px] text-[var(--tn-text-subtle)]">Width (Y)</div>
                    <div className="font-mono-tech text-[11px] font-medium text-[var(--tn-text)]">
                      {formatLength(selectedParamBody.bboxMaxMm[1] - selectedParamBody.bboxMinMm[1], units)}
                    </div>
                  </div>
                  <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-1.5">
                    <div className="text-[9px] text-[var(--tn-text-subtle)]">Height (Z)</div>
                    <div className="font-mono-tech text-[11px] font-medium text-[var(--tn-text)]">
                      {formatLength(selectedParamBody.bboxMaxMm[2] - selectedParamBody.bboxMinMm[2], units)}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2">
                    <div className="text-[10px] text-[var(--tn-text-subtle)]">Volume</div>
                    <div className="font-mono-tech text-[11px] font-medium text-[var(--tn-text)]">
                      {(selectedParamBody.volumeMm3 / 1000).toFixed(2)} cm³
                    </div>
                  </div>
                  <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2">
                    <div className="text-[10px] text-[var(--tn-text-subtle)]">Surface Area</div>
                    <div className="font-mono-tech text-[11px] font-medium text-[var(--tn-text)]">
                      {(selectedParamBody.surfaceAreaMm2 / 100).toFixed(1)} cm²
                    </div>
                  </div>
                </div>
                <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2 space-y-1 text-[10px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--tn-text-subtle)]">BBox Min (mm)</span>
                    <span className="font-mono-tech text-[var(--tn-text)]">
                      [{selectedParamBody.bboxMinMm.map((n) => n.toFixed(1)).join(', ')}]
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--tn-text-subtle)]">BBox Max (mm)</span>
                    <span className="font-mono-tech text-[var(--tn-text)]">
                      [{selectedParamBody.bboxMaxMm.map((n) => n.toFixed(1)).join(', ')}]
                    </span>
                  </div>
                  {selectedParamBody.centerOfMassMm && (
                    <div className="flex items-center justify-between border-t border-[var(--tn-border)] pt-1">
                      <span className="text-[var(--tn-text-subtle)]">Center of Mass</span>
                      <span className="font-mono-tech text-[var(--tn-highlight)]">
                        [{selectedParamBody.centerOfMassMm.map((n) => n.toFixed(1)).join(', ')}] mm
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between border-t border-[var(--tn-border)] pt-1">
                    <span className="text-[var(--tn-text-subtle)]">Mesh / Genus</span>
                    <span className="font-mono-tech text-[var(--tn-text)]">
                      {selectedParamBody.triangleCount ?? 0} tris · g={selectedParamBody.genus ?? 0}
                    </span>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-[var(--tn-text-subtle)]">
                    <span>Material Density</span>
                    <span className="font-mono-tech text-[var(--tn-text)]">
                      {materialDensityKgPerM3(project.material)} kg/m³
                    </span>
                  </div>
                  <select
                    aria-label="Part material density"
                    value={project.material}
                    onChange={(e) => {
                      const mat = e.target.value;
                      useWorkspaceStore.setState((s) => ({
                        projects: s.projects.map((p) =>
                          p.id === project.id ? { ...p, material: mat, updatedAt: Date.now() } : p,
                        ),
                      }));
                      void useParametricStore.getState().rebuildNow();
                    }}
                    className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 py-1 text-[11px] text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
                  >
                    {MATERIAL_OPTIONS.map((mat) => (
                      <option key={mat} value={mat}>
                        {mat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-between text-xs rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2.5 py-1.5">
                  <span className="text-[var(--tn-text-muted)]">Calculated Mass</span>
                  <span className="font-mono-tech font-semibold text-[var(--tn-highlight)]">
                    {(
                      (selectedParamBody.volumeMm3 * 1e-9) *
                      materialDensityKgPerM3(project.material)
                    ).toFixed(3)}{' '}
                    kg
                  </span>
                </div>
                {selectedFace && selectedFace.bodyId === selectedParamBody.id && (
                  <button
                    type="button"
                    onClick={() =>
                      createSketch({
                        kind: 'face',
                        label: `${selectedFace.bodyName} Face`,
                        origin: selectedFace.originMm,
                        normal: selectedFace.normal,
                        xAxis: selectedFace.xAxis,
                        yAxis: selectedFace.yAxis,
                        parentBodyId: selectedFace.bodyId,
                      })
                    }
                    className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[var(--tn-primary)] py-1.5 text-[11px] font-medium text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
                  >
                    <PenTool className="h-3.5 w-3.5" />
                    <span>Sketch on Selected Face</span>
                  </button>
                )}
              </section>
            )}

            {selectedParamFeature && (
              <section className="space-y-2 border-t border-[var(--tn-border)] pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[var(--tn-text-subtle)] capitalize">
                    Feature · {selectedParamFeature.kind}
                  </span>
                  <span className="text-[10px] font-mono-tech text-[var(--tn-text-subtle)]">
                    {selectedParamFeature.suppressed ? 'Suppressed' : 'Active'}
                  </span>
                </div>
                <div className="text-xs font-semibold text-[var(--tn-text)]">
                  {selectedParamFeature.name}
                </div>

                {featureErrors[selectedParamFeature.id] && (
                  <div className="rounded border border-red-500/40 bg-red-500/10 p-2 text-[11px] text-red-300">
                    {featureErrors[selectedParamFeature.id]}
                  </div>
                )}
                {featureWarnings[selectedParamFeature.id] && (
                  <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                    {featureWarnings[selectedParamFeature.id]}
                  </div>
                )}

                {selectedParamFeature.kind === 'sketch' && (
                  <div className="space-y-1.5 text-[11px] text-[var(--tn-text-muted)]">
                    <div>Plane: <span className="text-[var(--tn-text)]">{selectedParamFeature.plane.label}</span></div>
                    <div>Entities: <span className="font-mono-tech text-[var(--tn-text)]">{selectedParamFeature.entities.length}</span></div>
                    {selectedParamFeature.solveSummary && (
                      <div>
                        Status:{' '}
                        <span className="font-mono-tech text-[var(--tn-highlight)]">
                          {selectedParamFeature.solveSummary.status} (DOF {selectedParamFeature.solveSummary.dof})
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => openSketch(selectedParamFeature.id)}
                      className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-md bg-[var(--tn-primary)] py-1.5 text-[11px] font-medium text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
                    >
                      <PenTool className="h-3.5 w-3.5" />
                      <span>Reopen Sketch</span>
                    </button>
                  </div>
                )}

                {selectedParamFeature.kind === 'extrude' && (
                  <div className="space-y-2">
                    <NumericField
                      label="Depth (mm)"
                      value={selectedParamFeature.depthMm}
                      step={5}
                      min={0.5}
                      onChange={(v) => void updateFeature(selectedParamFeature.id, { depthMm: v })}
                    />
                    <div className="flex items-center gap-3 text-[11px] text-[var(--tn-text)]">
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedParamFeature.reverse}
                          onChange={(e) =>
                            void updateFeature(selectedParamFeature.id, { reverse: e.target.checked })
                          }
                        />
                        <span>Reverse</span>
                      </label>
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedParamFeature.symmetric}
                          onChange={(e) =>
                            void updateFeature(selectedParamFeature.id, { symmetric: e.target.checked })
                          }
                        />
                        <span>Symmetric</span>
                      </label>
                    </div>
                  </div>
                )}

                {selectedParamFeature.kind === 'pocket' && (
                  <div className="space-y-2">
                    <NumericField
                      label="Depth (mm)"
                      value={selectedParamFeature.depthMm}
                      step={5}
                      min={0.5}
                      onChange={(v) => void updateFeature(selectedParamFeature.id, { depthMm: v })}
                    />
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedParamFeature.throughAll}
                        onChange={(e) =>
                          void updateFeature(selectedParamFeature.id, { throughAll: e.target.checked })
                        }
                      />
                      <span>Through All</span>
                    </label>
                  </div>
                )}

                {selectedParamFeature.kind === 'hole' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumericField
                      label="Diameter (mm)"
                      value={selectedParamFeature.diameterMm}
                      step={1}
                      min={1}
                      onChange={(v) => void updateFeature(selectedParamFeature.id, { diameterMm: v })}
                    />
                    <NumericField
                      label="Depth (mm)"
                      value={selectedParamFeature.depthMm}
                      step={5}
                      min={1}
                      onChange={(v) => void updateFeature(selectedParamFeature.id, { depthMm: v })}
                    />
                  </div>
                )}

                {selectedParamFeature.kind === 'revolve' && (
                  <NumericField
                    label="Angle (°)"
                    value={selectedParamFeature.angleDeg}
                    step={15}
                    min={1}
                    onChange={(v) =>
                      void updateFeature(selectedParamFeature.id, {
                        angleDeg: Math.min(360, v),
                        fullRevolution: v >= 360,
                      })
                    }
                  />
                )}

                <div className="flex items-center gap-1.5 pt-1">
                  {selectedParamFeature.kind !== 'sketch' && selectedParamFeature.kind !== 'imported-mesh' && (
                    <button
                      type="button"
                      onClick={() =>
                        openFeatureDialog({
                          kind: selectedParamFeature.kind,
                          editingFeatureId: selectedParamFeature.id,
                        })
                      }
                      className="flex flex-1 items-center justify-center gap-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] py-1.5 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
                    >
                      <Sliders className="h-3 w-3" />
                      <span>Edit</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void toggleSuppressFeature(selectedParamFeature.id)}
                    className="inline-flex h-7 w-8 items-center justify-center rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
                    title={selectedParamFeature.suppressed ? 'Unsuppress' : 'Suppress'}
                  >
                    {selectedParamFeature.suppressed ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteFeature(selectedParamFeature.id)}
                    className="inline-flex h-7 w-8 items-center justify-center rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] text-red-400 hover:border-red-400 cursor-pointer"
                    title="Delete feature"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </section>
            )}
          </div>
        ) : selectedFeature ? (
          <>
            <section className="space-y-2">
              <div className="text-[11px] font-medium text-[var(--tn-text-subtle)]">
                Reference Component
              </div>
              <div>
                <div className="text-sm font-semibold text-[var(--tn-text)] leading-snug">
                  {selectedFeature.name}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--tn-text-subtle)] capitalize">
                  {selectedFeature.type} · {selectedFeature.visible ? 'Visible' : 'Hidden'}
                </div>
              </div>
            </section>

            <section className="space-y-2 border-t border-[var(--tn-border)] pt-3.5">
              <label
                htmlFor="inspector-material"
                className="block text-[11px] font-medium text-[var(--tn-text-subtle)]"
              >
                Material Assignment
              </label>
              <select
                id="inspector-material"
                value={selectedFeature.material}
                onChange={(e) =>
                  updateNodeTransform(selectedFeature.id, { material: e.target.value })
                }
                className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2.5 py-1.5 text-xs text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
              >
                {MATERIAL_OPTIONS.map((mat) => (
                  <option key={mat} value={mat}>
                    {mat}
                  </option>
                ))}
              </select>
            </section>

            <section className="space-y-2 border-t border-[var(--tn-border)] pt-3.5">
              <div className="text-[11px] font-medium text-[var(--tn-text-subtle)]">
                Bounding Dimensions
              </div>
              <dl className="grid grid-cols-3 gap-2 text-xs">
                {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                  <div
                    key={axis}
                    className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2"
                  >
                    <dt className="text-[10px] text-[var(--tn-text-subtle)]">{axis}</dt>
                    <dd className="mt-0.5 font-mono-tech text-[11px] font-medium text-[var(--tn-text)]">
                      {formatLength(selectedFeature.dimensionsMm[idx], units)}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="text-[var(--tn-text-subtle)]">Estimated Mass</span>
                <span className="font-mono-tech font-medium text-[var(--tn-text)]">
                  {selectedFeature.massKg.toFixed(2)} kg
                </span>
              </div>
            </section>
          </>
        ) : (
          <div className="py-6 text-center text-xs text-[var(--tn-text-subtle)]">
            Select a parametric body, feature, solid primitive, or component to inspect properties.
          </div>
        )}

        <section className="space-y-3 border-t border-[var(--tn-border)] pt-3.5">
          <div className="text-[11px] font-medium text-[var(--tn-text-subtle)]">
            Viewport Display
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-md bg-[var(--tn-panel)] p-1 border border-[var(--tn-border)]">
            {(['solid', 'edges', 'wireframe', 'stress'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`rounded px-2 py-1 text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                  viewMode === mode
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                }`}
              >
                {mode === 'edges' ? 'Shaded+' : mode}
              </button>
            ))}
          </div>

          {Boolean(project.showReferenceAssembly) && (
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-[var(--tn-text-muted)]">Exploded View</span>
                <span className="font-mono-tech text-[var(--tn-text)]">
                  {Math.round(preferences.explodedFactor * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={preferences.explodedFactor}
                onChange={(e) => setExplodedFactor(parseFloat(e.target.value))}
                className="w-full accent-[var(--tn-primary)] cursor-pointer"
                aria-label="Exploded view separation"
              />
            </div>
          )}

          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--tn-text-muted)]">Working Units</span>
            <div className="flex items-center gap-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] p-0.5">
              {(['mm', 'in', 'm'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => updatePreferences({ units: u })}
                  className={`rounded px-2 py-0.5 text-[11px] font-mono-tech cursor-pointer ${
                    units === u
                      ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                      : 'text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </aside>
  );
};

function unitsToMmAllowNeg(val: number, units: UnitSystem): number {
  if (!Number.isFinite(val)) return 0;
  if (units === 'in') return val * 25.4;
  if (units === 'm') return val * 1000;
  return val;
}
