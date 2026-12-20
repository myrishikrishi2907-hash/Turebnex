import React from 'react';
import {
  Activity,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowRight,
  Box,
  ChevronDown,
  ChevronUp,
  Circle,
  CircleDot,
  Cog,
  Compass,
  Cone,
  Copy,
  Cpu,
  Crosshair,
  Cylinder,
  Download,
  Expand,
  Eye,
  EyeOff,
  Fan,
  FilePlus2,
  FolderOpen,
  Globe,
  Grid3X3,
  Hexagon,
  Layers,
  LayoutGrid,
  Magnet,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  Move,
  Move3D,
  Palette,
  PenTool,
  Pencil,
  Plus,
  Redo2,
  Rotate3D,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Scan,
  Scissors,
  Server,
  Sliders,
  Spline,
  Square,
  Sun,
  Torus,
  Trash2,
  Triangle,
  Undo2,
  Upload,
  Waves,
  type LucideIcon,
} from 'lucide-react';
import { RIBBON_BY_MODULE } from '../../config/ribbon';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type {
  CameraPreset,
  ModuleId,
  PrimitiveType,
  TransformToolMode,
  ViewShadeMode,
} from '../../types/workspace';

const ICON_MAP: Record<string, LucideIcon> = {
  Activity,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowRight,
  Box,
  Circle,
  CircleDot,
  Cog,
  Compass,
  Cone,
  Copy,
  Cpu,
  Crosshair,
  Cylinder,
  Download,
  Expand,
  Eye,
  EyeOff,
  Fan,
  FilePlus2,
  FolderOpen,
  Globe,
  Grid3X3,
  Hexagon,
  Layers,
  LayoutGrid,
  Magnet,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  Move,
  Move3D,
  Palette,
  PenTool,
  Pencil,
  Plus,
  Redo2,
  Rotate3D,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Scan,
  Scissors,
  Server,
  Sliders,
  Spline,
  Square,
  Sun,
  Torus,
  Trash2,
  Triangle,
  Undo2,
  Upload,
  Waves,
};

export const EngineeringRibbon: React.FC = () => {
  const activeModule = useWorkspaceStore((s) => s.activeModule);
  const ribbonCollapsed = useWorkspaceStore((s) => s.ribbonCollapsed);
  const toggleRibbon = useWorkspaceStore((s) => s.toggleRibbon);
  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const sketchTool = useWorkspaceStore((s) => s.sketchTool);
  const transformMode = useWorkspaceStore((s) => s.transformMode);
  const showDimensionsOverlay = useWorkspaceStore((s) => s.showDimensionsOverlay);
  const preferences = useWorkspaceStore((s) => s.preferences);

  const store = useWorkspaceStore.getState();
  const groups = RIBBON_BY_MODULE[activeModule] ?? [];

  const executeCommand = (command: string) => {
    const s = useWorkspaceStore.getState();
    if (command.startsWith('nav:')) {
      s.setActiveModule(command.slice(4) as ModuleId);
      return;
    }
    if (command.startsWith('toast:')) {
      s.pushToast(command.slice(6), 'info');
      return;
    }
    if (command.startsWith('param:')) {
      const ps = useParametricStore.getState();
      const op = command.slice(6);
      if (op === 'new-sketch') {
        ps.createSketch();
      } else if (op === 'rebuild') {
        void ps.rebuildNow();
        s.pushToast('Parametric model rebuilt.', 'success');
      } else if (
        op === 'extrude' ||
        op === 'revolve' ||
        op === 'pocket' ||
        op === 'hole' ||
        op === 'loft' ||
        op === 'sweep' ||
        op === 'pattern' ||
        op === 'boolean' ||
        op === 'modify'
      ) {
        if (s.activeModule !== 'cad' && s.activeModule !== 'modeling' && s.activeModule !== 'surface') {
          s.setActiveModule('cad');
        }
        ps.openFeatureDialog({ kind: op });
      }
      return;
    }
    switch (command) {
      case 'open:new-part':
        s.openModal('new-project', 'part');
        break;
      case 'open:new-assembly':
        s.openModal('new-project', 'assembly');
        break;
      case 'open:new-sketch':
        s.openModal('new-project', 'sketch');
        break;
      case 'open:project-modal':
        s.openModal('open-project');
        break;
      case 'open:save-as':
        s.openModal('save-as');
        break;
      case 'open:rename-project':
        s.openRenameModal(s.activeProjectId);
        break;
      case 'open:import-cad':
        s.openModal('import-cad');
        break;
      case 'open:export-cad':
        s.openModal('export-cad');
        break;
      case 'project:save':
        void s.saveActiveProject();
        break;
      case 'history:undo':
        s.undo();
        break;
      case 'history:redo':
        s.redo();
        break;
      case 'view:solid':
      case 'view:edges':
      case 'view:wireframe':
      case 'view:stress':
        s.setViewMode(command.slice(5) as ViewShadeMode);
        break;
      case 'view:toggle-section':
        s.toggleSectionPlane();
        break;
      case 'view:toggle-explode':
        s.setExplodedFactor(s.preferences.explodedFactor > 0.1 ? 0 : 0.72);
        s.pushToast(s.preferences.explodedFactor > 0.1 ? 'Exploded view active.' : 'Assembly collapsed.');
        break;
      case 'view:reset-explode':
        s.setExplodedFactor(0);
        s.pushToast('Assembly pose reset.');
        break;
      case 'cad:add-block':
      case 'cad:add-cylinder':
      case 'cad:add-sphere':
      case 'cad:add-cone':
      case 'cad:add-torus':
      case 'cad:add-wedge':
        s.addCadPrimitive(command.slice(8) as PrimitiveType);
        break;
      case 'transform:select':
      case 'transform:translate':
      case 'transform:rotate':
      case 'transform:scale':
        s.setTransformMode(command.slice(10) as TransformToolMode);
        break;
      case 'edit:duplicate':
        s.duplicateSelectedNodes();
        break;
      case 'edit:delete':
        s.deleteSelectedNodes();
        break;
      case 'edit:hide':
        s.setSelectedVisibility(false);
        break;
      case 'edit:show':
        s.setSelectedVisibility(true);
        break;
      case 'toggle:dims':
        s.toggleShowDimensions();
        break;
      case 'cam:iso':
      case 'cam:front':
      case 'cam:back':
      case 'cam:top':
      case 'cam:bottom':
      case 'cam:left':
      case 'cam:right':
      case 'cam:fit':
        s.triggerCameraPreset(command.slice(4) as CameraPreset);
        break;
      case 'model:turbine':
      case 'model:gearbox':
      case 'model:bracket':
      case 'model:manifold':
        s.setActiveModelType(command.slice(6) as 'turbine' | 'gearbox' | 'bracket' | 'manifold');
        s.pushToast(`Loaded ${command.slice(6)} reference assembly.`);
        break;
      case 'sketch:select':
      case 'sketch:line':
      case 'sketch:rect':
      case 'sketch:circle':
      case 'sketch:dimension':
        s.setSketchTool(command.slice(7) as 'select' | 'line' | 'rect' | 'circle' | 'dimension');
        break;
      case 'sketch:clear':
        s.clearSketchEntities();
        break;
      case 'toggle:grid-snap':
        s.updatePreferences({ gridSnap: !s.preferences.gridSnap });
        s.pushToast(`Grid snap ${!s.preferences.gridSnap ? 'enabled' : 'disabled'}.`);
        break;
      case 'toggle:grid':
        s.updatePreferences({ showGrid: !s.preferences.showGrid });
        break;
      case 'toggle:origin':
        s.updatePreferences({ showOrigin: !s.preferences.showOrigin });
        break;
      case 'feature:add-extrude':
        s.addFeatureToActiveProject('extrude');
        break;
      case 'feature:add-revolve':
        s.addFeatureToActiveProject('revolve');
        break;
      case 'feature:add-hole':
        s.addFeatureToActiveProject('hole');
        break;
      case 'feature:add-fillet':
        s.addFeatureToActiveProject('fillet');
        break;
      case 'feature:add-component':
        s.addFeatureToActiveProject('component');
        break;
      case 'cam:add-rough':
        s.addCamOperation('rough');
        break;
      case 'cam:add-finish':
        s.addCamOperation('finish');
        break;
      case 'cam:add-drill':
        s.addCamOperation('drill');
        break;
      case 'ai:clear':
        void s.clearAssistantHistory();
        break;
      case 'storage:export':
        void s.exportBackup();
        break;
      case 'storage:reset-demo':
        void s.resetDemoData();
        break;
      default:
        void store;
    }
  };

  const isActionHighlighted = (command: string): boolean => {
    if (command === `view:${viewMode}`) return true;
    if (command === `sketch:${sketchTool}`) return true;
    if (command === `transform:${transformMode}`) return true;
    if (command === 'toggle:dims' && showDimensionsOverlay) return true;
    if (command === 'view:toggle-section' && preferences.showSectionPlane) return true;
    if (command === 'toggle:grid-snap' && preferences.gridSnap) return true;
    if (command === 'toggle:grid' && preferences.showGrid) return true;
    if (command === 'toggle:origin' && preferences.showOrigin) return true;
    if (command === 'view:toggle-explode' && preferences.explodedFactor > 0.1) return true;
    return false;
  };

  if (ribbonCollapsed) {
    return (
      <div className="tn-theme-surface flex h-7 shrink-0 items-center justify-between border-b border-[var(--tn-border)] bg-[var(--tn-panel)] px-3">
        <span className="text-[11px] font-medium text-[var(--tn-text-subtle)] capitalize">
          {activeModule.replace('-', ' ')} Ribbon
        </span>
        <button
          type="button"
          onClick={toggleRibbon}
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
        >
          <span>Expand</span>
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="tn-theme-surface relative flex shrink-0 items-stretch border-b border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 sm:px-3">
      <div className="tn-no-scrollbar flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto py-1.5">
        {groups.map((group, idx) => (
          <div
            key={group.id}
            className={`flex shrink-0 flex-col justify-between px-2 ${
              idx > 0 ? 'border-l border-[var(--tn-border)]' : ''
            }`}
          >
            <div className="flex items-center gap-1">
              {group.actions.map((action) => {
                const Icon = ICON_MAP[action.iconName] ?? Box;
                const active = isActionHighlighted(action.command);
                return (
                  <button
                    key={action.id}
                    type="button"
                    onClick={() => executeCommand(action.command)}
                    title={action.shortcut ? `${action.label} (${action.shortcut})` : action.label}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      action.primary && !active
                        ? 'bg-[var(--tn-primary)] text-[var(--tn-on-primary)] hover:opacity-90'
                        : active
                          ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)] border border-[var(--tn-border-strong)]'
                          : 'text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] border border-transparent'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{action.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-1 text-center text-[10px] font-medium tracking-wide text-[var(--tn-text-subtle)]">
              {group.title}
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={toggleRibbon}
        className="ml-1 my-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
        title="Collapse engineering ribbon"
        aria-label="Collapse engineering ribbon"
      >
        <ChevronUp className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
