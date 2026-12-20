import React from 'react';
import { Grid3X3, Magnet } from 'lucide-react';
import { NAVIGATION_BY_ID } from '../../config/navigation';
import { THEMES_BY_ID } from '../../config/themes';
import { findNodeById, useWorkspaceStore } from '../../store/useWorkspaceStore';

export const BottomStatusBar: React.FC = () => {
  const activeModule = useWorkspaceStore((s) => s.activeModule);
  const themeId = useWorkspaceStore((s) => s.themeId);
  const preferences = useWorkspaceStore((s) => s.preferences);
  const updatePreferences = useWorkspaceStore((s) => s.updatePreferences);
  const cursorCoords = useWorkspaceStore((s) => s.cursorCoords);
  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const selectedNodeId = useWorkspaceStore((s) => s.selectedNodeId);
  const lastSavedAt = useWorkspaceStore((s) => s.lastSavedAt);
  const hasUnsavedChanges = useWorkspaceStore((s) => s.hasUnsavedChanges);
  const setActiveModule = useWorkspaceStore((s) => s.setActiveModule);
  const project = useWorkspaceStore((s) =>
    s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );

  const selectedNode = findNodeById(project.features, selectedNodeId);
  const currentTheme = THEMES_BY_ID[themeId];
  const currentNav = NAVIGATION_BY_ID[activeModule];
  const saveLabel = hasUnsavedChanges
    ? 'Unsaved edits'
    : lastSavedAt
      ? `Saved ${new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : preferences.autoSave
        ? 'Autosave on'
        : 'Saved locally';

  return (
    <footer className="tn-theme-surface flex h-7 shrink-0 items-center justify-between gap-4 border-t border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 text-[11px] text-[var(--tn-text-muted)]">
      <div className="flex min-w-0 items-center gap-3 overflow-hidden">
        <span className="font-medium text-[var(--tn-text)] whitespace-nowrap">
          {currentNav.label}
        </span>
        <span aria-hidden="true" className="text-[var(--tn-border-strong)]">
          |
        </span>
        <span className="hidden sm:inline truncate text-[var(--tn-text-subtle)]">
          {selectedNode ? selectedNode.name : project.name}
        </span>
        <span className="hidden lg:inline text-[10px] font-mono-tech text-[var(--tn-text-subtle)]">
          · {saveLabel}
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0 font-mono-tech">
        <div className="hidden md:flex items-center gap-2 text-[var(--tn-text-subtle)]">
          <span>X {cursorCoords[0].toFixed(1)}</span>
          <span>Y {cursorCoords[1].toFixed(1)}</span>
          <span>Z {cursorCoords[2].toFixed(1)}</span>
        </div>

        <button
          type="button"
          onClick={() => updatePreferences({ gridSnap: !preferences.gridSnap })}
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors cursor-pointer ${
            preferences.gridSnap
              ? 'text-[var(--tn-highlight)] bg-[var(--tn-surface-active)]'
              : 'text-[var(--tn-text-subtle)] hover:text-[var(--tn-text)]'
          }`}
          title="Toggle grid snap"
        >
          <Magnet className="h-3 w-3" />
          <span className="hidden sm:inline">Snap</span>
        </button>

        <button
          type="button"
          onClick={() => updatePreferences({ showGrid: !preferences.showGrid })}
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors cursor-pointer ${
            preferences.showGrid
              ? 'text-[var(--tn-highlight)] bg-[var(--tn-surface-active)]'
              : 'text-[var(--tn-text-subtle)] hover:text-[var(--tn-text)]'
          }`}
          title="Toggle viewport grid"
        >
          <Grid3X3 className="h-3 w-3" />
          <span className="hidden sm:inline">Grid</span>
        </button>

        <span className="hidden lg:inline uppercase text-[var(--tn-text-subtle)]">
          {viewMode}
        </span>

        <button
          type="button"
          onClick={() => {
            const next =
              preferences.units === 'mm' ? 'in' : preferences.units === 'in' ? 'm' : 'mm';
            updatePreferences({ units: next });
          }}
          className="rounded px-1.5 py-0.5 text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
          title="Cycle measurement units"
        >
          {preferences.units}
        </button>

        <button
          type="button"
          onClick={() => setActiveModule('settings')}
          className="hidden sm:inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer font-sans"
          title="Open theme settings"
        >
          <span
            className="h-2 w-2 rounded-full border border-white/25"
            style={{ backgroundColor: currentTheme.colors.primary }}
            aria-hidden="true"
          />
          <span>{currentTheme.name}</span>
        </button>
      </div>
    </footer>
  );
};
