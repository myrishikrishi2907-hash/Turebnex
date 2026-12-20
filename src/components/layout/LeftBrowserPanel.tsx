import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Box,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Compass,
  Cone,
  Copy,
  Cylinder,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Globe,
  Layers,
  PanelLeftClose,
  Pencil,
  PenTool,
  Plus,
  RefreshCw,
  Scissors,
  Sliders,
  Torus,
  Trash2,
  Triangle,
  Wrench,
} from 'lucide-react';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { ParametricFeature } from '../../types/parametric';
import type { FeatureNode, PrimitiveType } from '../../types/workspace';
import { PRIMITIVE_LABELS } from '../../utils/cadMath';

const PARAM_ICON: Record<ParametricFeature['kind'], React.FC<{ className?: string }>> = {
  sketch: PenTool,
  extrude: Box,
  revolve: RefreshCw,
  pocket: Scissors,
  hole: CircleDot,
  loft: Layers,
  sweep: Layers,
  pattern: Copy,
  boolean: CombineIconFallback,
  modify: Sliders,
  'imported-mesh': Box,
};

function CombineIconFallback({ className }: { className?: string }) {
  return <FlipHorizontal2 className={className} />;
}

const NODE_ICON: Record<FeatureNode['type'], React.FC<{ className?: string }>> = {
  assembly: Layers,
  component: Box,
  body: Box,
  sketch: Compass,
  datum: Compass,
  fastener: Wrench,
  operation: Wrench,
};

const PRIMITIVE_ICON: Record<PrimitiveType, React.FC<{ className?: string }>> = {
  block: Box,
  cylinder: Cylinder,
  sphere: Globe,
  cone: Cone,
  torus: Torus,
  wedge: Triangle,
};

const PRIMITIVE_ORDER: PrimitiveType[] = ['block', 'cylinder', 'sphere', 'cone', 'torus', 'wedge'];

interface TreeRowProps {
  node: FeatureNode;
  depth: number;
  selectedIds: string[];
  onSelect: (id: string, additive?: boolean) => void;
  onToggleVisibility: (id: string) => void;
}

const TreeRow: React.FC<TreeRowProps> = ({
  node,
  depth,
  selectedIds,
  onSelect,
  onToggleVisibility,
}) => {
  const [expanded, setExpanded] = useState(true);
  const hasChildren = Boolean(node.children && node.children.length > 0);
  const Icon = NODE_ICON[node.type] ?? Box;
  const isSelected = selectedIds.includes(node.id);

  return (
    <div>
      <div
        className={`group flex items-center gap-1 rounded-md px-1.5 py-1.5 text-xs transition-colors cursor-pointer ${
          isSelected
            ? 'bg-[var(--tn-surface-active)] text-[var(--tn-text)]'
            : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)]'
        }`}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
        onClick={(e) => onSelect(node.id, e.shiftKey || e.ctrlKey || e.metaKey)}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((v) => !v);
            }}
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded hover:bg-black/15 cursor-pointer"
            aria-label={expanded ? 'Collapse branch' : 'Expand branch'}
          >
            {expanded ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
          </button>
        ) : (
          <span className="w-4 shrink-0" />
        )}

        <Icon
          className={`h-3.5 w-3.5 shrink-0 ${
            isSelected ? 'text-[var(--tn-highlight)]' : 'text-[var(--tn-text-subtle)]'
          }`}
        />

        <span
          className={`min-w-0 flex-1 truncate font-medium ${
            !node.visible ? 'opacity-45 line-through' : ''
          }`}
        >
          {node.name}
        </span>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleVisibility(node.id);
          }}
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded transition-opacity hover:bg-black/15 cursor-pointer ${
            !node.visible ? 'opacity-100 text-[var(--tn-text-subtle)]' : 'opacity-60 group-hover:opacity-100'
          }`}
          title={node.visible ? 'Hide component' : 'Show component'}
          aria-label={node.visible ? `Hide ${node.name}` : `Show ${node.name}`}
        >
          {node.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
        </button>
      </div>

      {hasChildren && expanded && (
        <div className="mt-0.5 space-y-0.5">
          {node.children!.map((child) => (
            <TreeRow
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedIds={selectedIds}
              onSelect={onSelect}
              onToggleVisibility={onToggleVisibility}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const LeftBrowserPanel: React.FC = () => {
  const leftPanelOpen = useWorkspaceStore((s) => s.leftPanelOpen);
  const toggleLeftPanel = useWorkspaceStore((s) => s.toggleLeftPanel);
  const selectedNodeIds = useWorkspaceStore((s) => s.selectedNodeIds);
  const selectNode = useWorkspaceStore((s) => s.selectNode);
  const selectAllCadObjects = useWorkspaceStore((s) => s.selectAllCadObjects);
  const toggleNodeVisibility = useWorkspaceStore((s) => s.toggleNodeVisibility);
  const toggleReferenceAssembly = useWorkspaceStore((s) => s.toggleReferenceAssembly);
  const addCadPrimitive = useWorkspaceStore((s) => s.addCadPrimitive);
  const duplicateSelectedNodes = useWorkspaceStore((s) => s.duplicateSelectedNodes);
  const deleteSelectedNodes = useWorkspaceStore((s) => s.deleteSelectedNodes);
  const setSelectedVisibility = useWorkspaceStore((s) => s.setSelectedVisibility);
  const preferences = useWorkspaceStore((s) => s.preferences);
  const updatePreferences = useWorkspaceStore((s) => s.updatePreferences);
  const project = useWorkspaceStore(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );
  const clearSelection = useWorkspaceStore((s) => s.clearSelection);

  const builtBodies = useParametricStore((s) => s.builtBodies);
  const rebuilding = useParametricStore((s) => s.rebuilding);
  const featureErrors = useParametricStore((s) => s.featureErrors);
  const featureWarnings = useParametricStore((s) => s.featureWarnings);
  const selectedParametricFeatureId = useParametricStore((s) => s.selectedParametricFeatureId);
  const selectedParametricBodyId = useParametricStore((s) => s.selectedParametricBodyId);
  const selectParametricFeature = useParametricStore((s) => s.selectParametricFeature);
  const selectParametricBody = useParametricStore((s) => s.selectParametricBody);
  const createSketch = useParametricStore((s) => s.createSketch);
  const openSketch = useParametricStore((s) => s.openSketch);
  const openFeatureDialog = useParametricStore((s) => s.openFeatureDialog);
  const renameFeature = useParametricStore((s) => s.renameFeature);
  const toggleSuppressFeature = useParametricStore((s) => s.toggleSuppressFeature);
  const deleteFeature = useParametricStore((s) => s.deleteFeature);
  const rebuildNow = useParametricStore((s) => s.rebuildNow);

  const [editingFeatureId, setEditingFeatureId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  if (!leftPanelOpen) return null;

  const cadObjects = project.cadObjects ?? [];
  const selectedCadObjects = cadObjects.filter((o) => selectedNodeIds.includes(o.id));
  const showRef = Boolean(project.showReferenceAssembly);
  const paramFeatures = project.parametricFeatures ?? [];

  const commitRename = (id: string) => {
    if (editingName.trim()) {
      renameFeature(id, editingName.trim());
    }
    setEditingFeatureId(null);
  };

  return (
    <aside
      aria-label="Model Browser"
      className="tn-theme-surface flex h-full w-64 shrink-0 flex-col border-r border-[var(--tn-border)] bg-[var(--tn-panel-alt)]"
    >
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-[var(--tn-border)] px-3">
        <span className="font-display text-xs font-semibold text-[var(--tn-text)]">
          Feature Tree
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => addCadPrimitive('block')}
            className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
            title="Add solid block"
            aria-label="Add solid block"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={toggleLeftPanel}
            className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
            title="Collapse panel"
            aria-label="Collapse Feature Tree"
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="border-b border-[var(--tn-border)] px-3 py-2.5">
        <div className="text-xs font-semibold text-[var(--tn-text)] truncate">{project.name}</div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--tn-text-subtle)] font-mono-tech">
          <span>{project.code}</span>
          <span aria-hidden="true">·</span>
          <span>{project.revision}</span>
          <span aria-hidden="true">·</span>
          <span>{preferences.units}</span>
        </div>
      </div>

      <div className="tn-scrollbar flex-1 overflow-y-auto p-2 space-y-4">
        {/* Parametric Feature Tree (Part → Sketch001 → Extrude001 → ...) */}
        <section>
          <div className="flex items-center justify-between px-2 pb-1.5">
            <span className="text-[11px] font-medium text-[var(--tn-text-subtle)]">
              Part History ({paramFeatures.length})
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => createSketch()}
                className="inline-flex h-5 items-center gap-0.5 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 text-[10px] font-medium text-[var(--tn-highlight)] hover:border-[var(--tn-highlight)] cursor-pointer"
                title="Create new 2D sketch on XY plane"
              >
                <PenTool className="h-2.5 w-2.5" />
                <span>Sketch</span>
              </button>
              <button
                type="button"
                onClick={() => void rebuildNow()}
                className="inline-flex h-5 w-5 items-center justify-center rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] text-[var(--tn-text-muted)] hover:border-[var(--tn-highlight)] hover:text-[var(--tn-text)] cursor-pointer"
                title="Rebuild parametric model"
                aria-label="Rebuild parametric model"
              >
                <RefreshCw className={`h-2.5 w-2.5 ${rebuilding ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {paramFeatures.length === 0 ? (
            <div className="mx-1 rounded-md border border-dashed border-[var(--tn-border)] px-2.5 py-2.5 text-center text-[11px] text-[var(--tn-text-subtle)]">
              Click <span className="text-[var(--tn-highlight)] font-medium">Sketch</span> to draw a profile and extrude real CAD solids.
            </div>
          ) : (
            <div className="space-y-0.5">
              {paramFeatures.map((feat) => {
                const Icon = PARAM_ICON[feat.kind];
                const isSelected = selectedParametricFeatureId === feat.id;
                const err = featureErrors[feat.id];
                const warn = featureWarnings[feat.id];
                const isRenaming = editingFeatureId === feat.id;
                return (
                  <div
                    key={feat.id}
                    onClick={() => {
                      clearSelection();
                      selectParametricBody(null);
                      selectParametricFeature(feat.id);
                    }}
                    onDoubleClick={() => {
                      if (feat.kind === 'sketch') openSketch(feat.id);
                      else if (feat.kind === 'imported-mesh') {
                        setEditingFeatureId(feat.id);
                        setEditingName(feat.name);
                      } else openFeatureDialog({ kind: feat.kind, editingFeatureId: feat.id });
                    }}
                    className={`group flex items-center gap-1 rounded-md px-1.5 py-1 text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--tn-surface-active)] text-[var(--tn-text)] border border-[var(--tn-border-strong)]'
                        : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] border border-transparent'
                    }`}
                    title={err || warn || 'Double-click to edit'}
                  >
                    <Icon
                      className={`h-3 w-3 shrink-0 ${
                        isSelected ? 'text-[var(--tn-highlight)]' : 'text-[var(--tn-text-subtle)]'
                      }`}
                    />
                    {isRenaming ? (
                      <input
                        autoFocus
                        type="text"
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        onBlur={() => commitRename(feat.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename(feat.id);
                          if (e.key === 'Escape') setEditingFeatureId(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="min-w-0 flex-1 rounded border border-[var(--tn-highlight)] bg-[var(--tn-panel)] px-1 py-0 text-[11px] text-[var(--tn-text)] focus:outline-none"
                      />
                    ) : (
                      <span
                        className={`min-w-0 flex-1 truncate text-[11px] font-medium ${
                          feat.suppressed ? 'opacity-45 line-through' : ''
                        }`}
                      >
                        {feat.name}
                      </span>
                    )}

                    {err && (
                      <span title={err} className="text-red-400 shrink-0">
                        <AlertCircle className="h-3 w-3" />
                      </span>
                    )}
                    {!err && warn && (
                      <span title={warn} className="text-amber-400 shrink-0">
                        <AlertTriangle className="h-3 w-3" />
                      </span>
                    )}

                    <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingFeatureId(feat.id);
                          setEditingName(feat.name);
                        }}
                        className="inline-flex h-4 w-4 items-center justify-center rounded hover:bg-black/20 cursor-pointer"
                        title="Rename"
                        aria-label={`Rename ${feat.name}`}
                      >
                        <Pencil className="h-2.5 w-2.5" />
                      </button>
                      {feat.kind !== 'imported-mesh' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (feat.kind === 'sketch') openSketch(feat.id);
                            else openFeatureDialog({ kind: feat.kind, editingFeatureId: feat.id });
                          }}
                          className="inline-flex h-4 w-4 items-center justify-center rounded hover:bg-black/20 cursor-pointer"
                          title={feat.kind === 'sketch' ? 'Reopen Sketch' : 'Edit Parameters'}
                          aria-label={`Edit ${feat.name}`}
                        >
                          <Sliders className="h-2.5 w-2.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleSuppressFeature(feat.id);
                        }}
                        className="inline-flex h-4 w-4 items-center justify-center rounded hover:bg-black/20 cursor-pointer"
                        title={feat.suppressed ? 'Unsuppress' : 'Suppress'}
                        aria-label={feat.suppressed ? `Unsuppress ${feat.name}` : `Suppress ${feat.name}`}
                      >
                        {feat.suppressed ? <EyeOff className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteFeature(feat.id);
                        }}
                        className="inline-flex h-4 w-4 items-center justify-center rounded text-red-400 hover:bg-black/20 cursor-pointer"
                        title="Delete feature"
                        aria-label={`Delete ${feat.name}`}
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {builtBodies.length > 0 && (
            <div className="mt-2.5 space-y-0.5 border-t border-[var(--tn-border)] pt-2">
              <div className="px-2 pb-0.5 text-[10px] font-medium text-[var(--tn-text-subtle)]">
                Parametric Bodies ({builtBodies.length})
              </div>
              {builtBodies.map((body) => {
                const isSelected = selectedParametricBodyId === body.id;
                return (
                  <button
                    key={body.id}
                    type="button"
                    onClick={() => {
                      clearSelection();
                      selectParametricBody(body.id);
                      selectParametricFeature(body.sourceFeatureId);
                    }}
                    className={`flex w-full items-center justify-between gap-1.5 rounded-md px-2 py-1 text-[11px] transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--tn-surface-active)] text-[var(--tn-text)]'
                        : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <Box className="h-3 w-3 shrink-0 text-[var(--tn-highlight)]" />
                      <span className="truncate font-medium">{body.name}</span>
                    </span>
                    <span className="font-mono-tech text-[10px] text-[var(--tn-text-subtle)] shrink-0">
                      {(body.volumeMm3 / 1000).toFixed(1)} cm³
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Create Solid Primitives Quick Bar */}
        <section>
          <div className="px-2 pb-1.5 text-[11px] font-medium text-[var(--tn-text-subtle)]">
            Create Solid Geometry
          </div>
          <div className="grid grid-cols-3 gap-1 px-1">
            {PRIMITIVE_ORDER.map((type) => {
              const Icon = PRIMITIVE_ICON[type];
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => addCadPrimitive(type)}
                  className="flex flex-col items-center justify-center gap-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] py-1.5 text-[10px] font-medium text-[var(--tn-text-muted)] hover:border-[var(--tn-highlight)] hover:text-[var(--tn-text)] cursor-pointer transition-colors"
                  title={`Add ${PRIMITIVE_LABELS[type]}`}
                >
                  <Icon className="h-3.5 w-3.5 text-[var(--tn-highlight)]" />
                  <span>{PRIMITIVE_LABELS[type]}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* CAD Solid Bodies */}
        <section>
          <div className="flex items-center justify-between px-2 pb-1.5">
            <span className="text-[11px] font-medium text-[var(--tn-text-subtle)]">
              Solid Bodies ({cadObjects.length})
            </span>
            {cadObjects.length > 1 && (
              <button
                type="button"
                onClick={selectAllCadObjects}
                className="text-[10px] font-medium text-[var(--tn-highlight)] hover:underline cursor-pointer"
              >
                Select All
              </button>
            )}
          </div>

          {cadObjects.length === 0 ? (
            <div className="mx-1 rounded-md border border-dashed border-[var(--tn-border)] px-2.5 py-3 text-center text-[11px] text-[var(--tn-text-subtle)]">
              Add a Block, Cylinder, Sphere, Cone, Torus, or Wedge above.
            </div>
          ) : (
            <div className="space-y-0.5">
              {cadObjects.map((obj) => {
                const Icon = PRIMITIVE_ICON[obj.type];
                const isSelected = selectedNodeIds.includes(obj.id);
                return (
                  <div
                    key={obj.id}
                    onClick={(e) => selectNode(obj.id, e.shiftKey || e.ctrlKey || e.metaKey)}
                    className={`group flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--tn-surface-active)] text-[var(--tn-text)] border border-[var(--tn-border-strong)]'
                        : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] border border-transparent'
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isSelected ? 'text-[var(--tn-highlight)]' : 'text-[var(--tn-text-subtle)]'
                      }`}
                    />
                    <span
                      className={`min-w-0 flex-1 truncate font-medium ${
                        !obj.visible ? 'opacity-45 line-through' : ''
                      }`}
                    >
                      {obj.name}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleNodeVisibility(obj.id);
                      }}
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-black/15 cursor-pointer ${
                        !obj.visible ? 'opacity-100 text-[var(--tn-text-subtle)]' : 'opacity-60 group-hover:opacity-100'
                      }`}
                      title={obj.visible ? 'Hide solid' : 'Show solid'}
                      aria-label={obj.visible ? `Hide ${obj.name}` : `Show ${obj.name}`}
                    >
                      {obj.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    </button>
                  </div>
                );
              })}

              {selectedCadObjects.length > 0 && (
                <div className="mt-1.5 flex items-center gap-1 px-1">
                  <button
                    type="button"
                    onClick={duplicateSelectedNodes}
                    className="flex flex-1 items-center justify-center gap-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] py-1 text-[10px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
                    title="Duplicate selected (Ctrl+D)"
                  >
                    <Copy className="h-3 w-3" />
                    <span>Duplicate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedVisibility(selectedCadObjects.some((o) => !o.visible))
                    }
                    className="inline-flex h-6 w-7 items-center justify-center rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
                    title="Toggle visibility"
                    aria-label="Toggle visibility of selected solids"
                  >
                    {selectedCadObjects.every((o) => o.visible) ? (
                      <EyeOff className="h-3 w-3" />
                    ) : (
                      <Eye className="h-3 w-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={deleteSelectedNodes}
                    className="inline-flex h-6 w-7 items-center justify-center rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] text-red-400 hover:border-red-400 cursor-pointer"
                    title="Delete selected (Del)"
                    aria-label="Delete selected solids"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              )}
              <div className="px-2 pt-1 text-[10px] text-[var(--tn-text-subtle)]">
                Shift-click or Ctrl-click to multi-select
              </div>
            </div>
          )}
        </section>

        {/* Origin & Reference */}
        <section>
          <div className="px-2 pb-1.5 text-[11px] font-medium text-[var(--tn-text-subtle)]">
            Origin &amp; Reference
          </div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => updatePreferences({ showOrigin: !preferences.showOrigin })}
              className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
            >
              <span>Coordinate Axes (XYZ)</span>
              <span className="text-[11px] font-mono-tech text-[var(--tn-highlight)]">
                {preferences.showOrigin ? 'On' : 'Off'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => updatePreferences({ showGrid: !preferences.showGrid })}
              className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
            >
              <span>Ground Grid Plane</span>
              <span className="text-[11px] font-mono-tech text-[var(--tn-highlight)]">
                {preferences.showGrid ? 'On' : 'Off'}
              </span>
            </button>
            <button
              type="button"
              onClick={toggleReferenceAssembly}
              className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
            >
              <span>Reference Assembly</span>
              <span className="text-[11px] font-mono-tech text-[var(--tn-highlight)]">
                {showRef ? 'On' : 'Off'}
              </span>
            </button>
          </div>
        </section>

        {/* Reference Assembly Tree */}
        {showRef && (
          <section>
            <div className="px-2 pb-1.5 text-[11px] font-medium text-[var(--tn-text-subtle)]">
              Assembly Feature Tree
            </div>
            <div className="space-y-0.5">
              {project.features.map((node) => (
                <TreeRow
                  key={node.id}
                  node={node}
                  depth={0}
                  selectedIds={selectedNodeIds}
                  onSelect={selectNode}
                  onToggleVisibility={toggleNodeVisibility}
                />
              ))}
            </div>
          </section>
        )}

        {project.sketchEntities && project.sketchEntities.length > 0 && (
          <section>
            <div className="px-2 pb-1.5 text-[11px] font-medium text-[var(--tn-text-subtle)]">
              Sketch Entities ({project.sketchEntities.length})
            </div>
            <div className="space-y-0.5 px-2">
              {project.sketchEntities.slice(0, 6).map((ent) => (
                <div
                  key={ent.id}
                  className="flex items-center justify-between py-1 text-[11px] text-[var(--tn-text-muted)]"
                >
                  <span className="capitalize">{ent.type}</span>
                  <span className="font-mono-tech text-[var(--tn-text-subtle)]">
                    {ent.label || `${Math.round(ent.x1)}, ${Math.round(ent.y1)}`}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
};
