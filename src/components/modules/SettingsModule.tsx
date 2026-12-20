import React, { useRef, useState } from 'react';
import { Check, Download, History, RotateCcw, Upload } from 'lucide-react';
import { THEME_LIST } from '../../config/themes';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { formatRelativeTime } from '../../utils/themeUtils';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

export const SettingsModule: React.FC = () => {
  const themeId = useWorkspaceStore((s) => s.themeId);
  const setTheme = useWorkspaceStore((s) => s.setTheme);
  const preferences = useWorkspaceStore((s) => s.preferences);
  const updatePreferences = useWorkspaceStore((s) => s.updatePreferences);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const exportBackup = useWorkspaceStore((s) => s.exportBackup);
  const importBackup = useWorkspaceStore((s) => s.importBackup);
  const resetDemoData = useWorkspaceStore((s) => s.resetDemoData);
  const projects = useWorkspaceStore((s) => s.projects);
  const machines = useWorkspaceStore((s) => s.machines);
  const recoverySnapshots = useWorkspaceStore((s) => s.recoverySnapshots);
  const restoreRecoverySnapshot = useWorkspaceStore((s) => s.restoreRecoverySnapshot);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      await importBackup(text);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to import JSON backup.', 'warning');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  return (
    <div className="tn-scrollbar h-full w-full overflow-y-auto bg-[var(--tn-bg)] p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <div>
          <h1 className="font-display text-xl font-bold text-[var(--tn-text)]">
            Settings &amp; Theme Configuration
          </h1>
          <p className="mt-1 text-xs text-[var(--tn-text-subtle)]">
            All theme choices and workspace preferences apply immediately without reloading and persist across sessions.
          </p>
        </div>

        {/* Complete 5-Theme Selector */}
        <section className="space-y-4">
          <h2 className="font-display text-base font-semibold text-[var(--tn-text)]">
            Application Themes
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {THEME_LIST.map((theme) => {
              const active = theme.id === themeId;
              const swatches = [
                { label: 'Background', hex: theme.colors.background },
                { label: 'Panel', hex: theme.colors.panel },
                { label: 'Primary', hex: theme.colors.primary },
                { label: 'Secondary', hex: theme.colors.secondary },
                { label: 'Highlight', hex: theme.colors.highlight },
                { label: 'Text', hex: theme.colors.text },
              ];
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => setTheme(theme.id)}
                  className={`flex flex-col overflow-hidden rounded-lg border text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)]'
                      : 'border-[var(--tn-border)] bg-[var(--tn-panel)] hover:border-[var(--tn-border-strong)]'
                  }`}
                >
                  {/* Simulated UI preview */}
                  <div
                    className="flex h-24 flex-col border-b border-black/15"
                    style={{ backgroundColor: theme.colors.background }}
                  >
                    <div
                      className="flex h-6 items-center justify-between px-3 border-b border-black/10"
                      style={{ backgroundColor: theme.colors.panel }}
                    >
                      <span
                        className="h-2 w-12 rounded-sm"
                        style={{ backgroundColor: theme.colors.primary }}
                      />
                      <div className="flex gap-1.5">
                        <span
                          className="h-2 w-4 rounded-sm"
                          style={{ backgroundColor: theme.colors.secondary }}
                        />
                        <span
                          className="h-2 w-4 rounded-sm"
                          style={{ backgroundColor: theme.colors.highlight }}
                        />
                      </div>
                    </div>
                    <div className="flex flex-1 gap-2 p-2.5">
                      <div
                        className="w-12 rounded-sm border border-white/10"
                        style={{ backgroundColor: theme.colors.panel }}
                      />
                      <div
                        className="flex-1 rounded-sm p-2 flex flex-col justify-between border border-white/10"
                        style={{ backgroundColor: theme.colors.panel }}
                      >
                        <span
                          className="h-2 w-3/4 rounded-sm opacity-90"
                          style={{ backgroundColor: theme.colors.text }}
                        />
                        <span
                          className="h-2 w-1/3 rounded-sm"
                          style={{ backgroundColor: theme.colors.highlight }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display text-sm font-bold text-[var(--tn-text)]">
                          {theme.name} — {theme.label}
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--tn-text-subtle)] leading-relaxed">
                          {theme.description}
                        </p>
                      </div>
                      {active && (
                        <Check className="h-4 w-4 shrink-0 text-[var(--tn-highlight)] mt-0.5" />
                      )}
                    </div>

                    <div className="grid grid-cols-6 gap-1.5">
                      {swatches.map((sw) => (
                        <div key={sw.label} className="space-y-1">
                          <div
                            className="h-5 w-full rounded border border-white/15"
                            style={{ backgroundColor: sw.hex }}
                            title={`${sw.label}: ${sw.hex}`}
                          />
                          <div className="font-mono-tech text-[9px] text-[var(--tn-text-subtle)] truncate">
                            {sw.hex}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Workspace Preferences */}
        <section className="space-y-4 border-t border-[var(--tn-border)] pt-6">
          <h2 className="font-display text-base font-semibold text-[var(--tn-text)]">
            Workspace Defaults
          </h2>

          <div className="divide-y divide-[var(--tn-border)] rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)]">
            <div className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div>
                <div className="text-sm font-medium text-[var(--tn-text)]">Measurement Units</div>
                <div className="text-xs text-[var(--tn-text-subtle)]">
                  Default linear units across CAD, Drafting, and Inspector readouts.
                </div>
              </div>
              <div className="flex items-center gap-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-0.5">
                {(['mm', 'in', 'm'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => updatePreferences({ units: unit })}
                    className={`rounded px-3 py-1.5 text-xs font-mono-tech cursor-pointer ${
                      preferences.units === unit
                        ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                        : 'text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div>
                <div className="text-sm font-medium text-[var(--tn-text)]">Default Viewport Display</div>
                <div className="text-xs text-[var(--tn-text-subtle)]">
                  Initial shading mode when launching 3D engineering modules.
                </div>
              </div>
              <select
                value={preferences.defaultViewMode}
                onChange={(e) => {
                  const val = e.target.value as 'solid' | 'edges' | 'wireframe';
                  updatePreferences({ defaultViewMode: val });
                  setViewMode(val);
                }}
                className="h-9 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 text-xs text-[var(--tn-text)]"
              >
                <option value="edges">Shaded with Edges</option>
                <option value="solid">Smooth Shaded</option>
                <option value="wireframe">Wireframe Mesh</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div>
                <div className="text-sm font-medium text-[var(--tn-text)]">Grid Snap</div>
                <div className="text-xs text-[var(--tn-text-subtle)]">
                  Snap 2D sketch geometry to 10 mm grid increments while drafting.
                </div>
              </div>
              <button
                type="button"
                onClick={() => updatePreferences({ gridSnap: !preferences.gridSnap })}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  preferences.gridSnap
                    ? 'border-[var(--tn-primary)] bg-[var(--tn-primary)] text-[var(--tn-on-primary)]'
                    : 'border-[var(--tn-border)] bg-[var(--tn-panel-alt)] text-[var(--tn-text-muted)]'
                }`}
              >
                {preferences.gridSnap ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div>
                <div className="text-sm font-medium text-[var(--tn-text)]">Auto-Save to IndexedDB</div>
                <div className="text-xs text-[var(--tn-text-subtle)]">
                  Save model visibility, sketch geometry, and CAM edits automatically.
                </div>
              </div>
              <button
                type="button"
                onClick={() => updatePreferences({ autoSave: !preferences.autoSave })}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  preferences.autoSave
                    ? 'border-[var(--tn-primary)] bg-[var(--tn-primary)] text-[var(--tn-on-primary)]'
                    : 'border-[var(--tn-border)] bg-[var(--tn-panel-alt)] text-[var(--tn-text-muted)]'
                }`}
              >
                {preferences.autoSave ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          </div>
        </section>

        {/* Local Storage, Backup & Project Recovery */}
        <section className="space-y-4 border-t border-[var(--tn-border)] pt-6 pb-4">
          <h2 className="font-display text-base font-semibold text-[var(--tn-text)]">
            Local Storage, Backup &amp; Progressive Web App
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)] p-4">
            <div className="space-y-1">
              <div className="text-sm font-medium text-[var(--tn-text)]">
                IndexedDB Workspace Snapshot
              </div>
              <div className="text-xs text-[var(--tn-text-subtle)] font-mono-tech">
                {projects.length} projects · {machines.length} machine profiles ·{' '}
                {recoverySnapshots.length} recovery points
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <PWAInstallButton showGuideFallback />
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={(e) => void handleImportJson(e)}
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => fileRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel-alt)] px-3 text-xs font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] disabled:opacity-50 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{importing ? 'Importing...' : 'Restore JSON'}</span>
              </button>
              <button
                type="button"
                onClick={() => void exportBackup()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel-alt)] px-3 text-xs font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={() => void resetDemoData()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--tn-border)] px-3 text-xs font-medium text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Defaults</span>
              </button>
            </div>
          </div>

          {/* Project Recovery History */}
          <div className="rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--tn-border)] px-4 py-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[var(--tn-highlight)]" />
                <span className="text-xs font-semibold text-[var(--tn-text)]">
                  Project Recovery Snapshots
                </span>
              </div>
              <span className="text-[11px] text-[var(--tn-text-subtle)]">
                Auto-captured on save, autosave, and delete
              </span>
            </div>
            {recoverySnapshots.length === 0 ? (
              <div className="p-4 text-xs text-[var(--tn-text-subtle)]">
                No recovery snapshots captured yet. Save a project (`Ctrl+S`) or edit geometry to create automatic checkpoints.
              </div>
            ) : (
              <div className="divide-y divide-[var(--tn-border)] max-h-60 overflow-y-auto tn-scrollbar">
                {recoverySnapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--tn-text)] truncate">
                        {snap.projectName}{' '}
                        <span className="font-mono-tech text-[11px] text-[var(--tn-text-subtle)]">
                          ({snap.projectCode})
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--tn-text-subtle)]">
                        {snap.reason === 'before-delete'
                          ? 'Pre-delete backup'
                          : snap.reason === 'manual'
                            ? 'Manual save'
                            : 'Autosave checkpoint'}{' '}
                        · {formatRelativeTime(snap.savedAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void restoreRecoverySnapshot(snap.id)}
                      className="rounded border border-[var(--tn-border-strong)] bg-[var(--tn-panel-alt)] px-2.5 py-1 text-[11px] font-medium text-[var(--tn-highlight)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
                    >
                      Recover
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
