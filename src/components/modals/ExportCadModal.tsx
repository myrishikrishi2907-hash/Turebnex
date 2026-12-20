import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, X } from 'lucide-react';
import { buildPrimitiveMeshData } from '../../cad/assemblyEngine';
import {
  bodyToCadMeshMm,
  CAD_FORMATS,
  exportBodiesToFile,
  type CadFormatId,
  type CadMeshMm,
} from '../../cad/cadExchange';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { SketchFeature } from '../../types/parametric';

export const ExportCadModal: React.FC = () => {
  const activeModal = useWorkspaceStore((s) => s.activeModal);
  const openModal = useWorkspaceStore((s) => s.openModal);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const project = useWorkspaceStore(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );
  const builtBodies = useParametricStore((s) => s.builtBodies);
  const selectedParametricBodyId = useParametricStore((s) => s.selectedParametricBodyId);

  const [format, setFormat] = useState<CadFormatId>('stl');
  const [scope, setScope] = useState<'all' | 'selected'>('all');

  const exportableMeshes: CadMeshMm[] = useMemo(() => {
    const out: CadMeshMm[] = [];
    const targetBodies =
      scope === 'selected' && selectedParametricBodyId
        ? builtBodies.filter((b) => b.id === selectedParametricBodyId)
        : builtBodies.filter((b) => b.visible);

    for (const b of targetBodies) {
      out.push(bodyToCadMeshMm(b));
    }
    if (scope === 'all') {
      for (const obj of project.cadObjects ?? []) {
        if (!obj.visible) continue;
        const m = buildPrimitiveMeshData(obj.type, obj.dimensionsMm);
        // Apply world position in mm (Three.js -> CAD Z-up mm)
        const tx = obj.position[0] * 100;
        const ty = -obj.position[2] * 100;
        const tz = obj.position[1] * 100;
        const shifted = [...m.positions];
        for (let i = 0; i < shifted.length; i += 3) {
          shifted[i] += tx;
          shifted[i + 1] += ty;
          shifted[i + 2] += tz;
        }
        out.push({ name: obj.name, positions: shifted, indices: m.indices });
      }
    }
    return out;
  }, [builtBodies, project.cadObjects, scope, selectedParametricBodyId]);

  const activeSketch = useMemo(
    () =>
      (project.parametricFeatures ?? []).find(
        (f): f is SketchFeature => f.kind === 'sketch' && f.entities.length > 0,
      ) ?? null,
    [project.parametricFeatures],
  );

  if (activeModal !== 'export-cad') return null;

  const selectedMeta = CAD_FORMATS.find((f) => f.id === format)!;
  const canExport = exportableMeshes.length > 0 || (format === 'dxf' && Boolean(activeSketch));

  const handleExport = () => {
    if (!canExport) {
      pushToast('No solid bodies or sketches available to export.', 'warning');
      return;
    }
    exportBodiesToFile(format, exportableMeshes, project.name, activeSketch);
    pushToast(
      `Exported ${project.name}${selectedMeta.ext} (${selectedMeta.support === 'partial' ? 'partial format' : 'mm units'}).`,
      selectedMeta.support === 'partial' ? 'info' : 'success',
    );
    openModal(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-cad-title"
        className="w-full max-w-lg rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] text-[var(--tn-text)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--tn-border)] px-5 py-3.5">
          <h2 id="export-cad-title" className="font-display text-sm font-bold">
            Export CAD Model
          </h2>
          <button
            type="button"
            onClick={() => openModal(null)}
            className="rounded p-1 text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {CAD_FORMATS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFormat(f.id)}
                className={`flex flex-col items-start gap-1 rounded-md border p-2.5 text-left transition-colors cursor-pointer ${
                  format === f.id
                    ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)]'
                    : 'border-[var(--tn-border)] bg-[var(--tn-panel-alt)] hover:border-[var(--tn-border-strong)]'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-mono-tech text-xs font-bold text-[var(--tn-text)]">
                    {f.ext.toUpperCase()}
                  </span>
                  {f.support === 'full' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                  )}
                </div>
                <span className="text-[11px] font-medium text-[var(--tn-text)]">{f.label}</span>
                <span className="text-[10px] text-[var(--tn-text-subtle)] leading-tight">
                  {f.support === 'full' ? 'Full support' : 'Partial support'}
                </span>
              </button>
            ))}
          </div>

          <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-2 text-[11px] text-[var(--tn-text-muted)]">
            {selectedMeta.note}
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--tn-text-muted)]">Export Scope</span>
            <div className="flex items-center gap-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-0.5">
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`rounded px-2.5 py-1 text-[11px] cursor-pointer ${
                  scope === 'all'
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'text-[var(--tn-text-muted)]'
                }`}
              >
                All Solids ({builtBodies.length + (project.cadObjects?.length ?? 0)})
              </button>
              <button
                type="button"
                onClick={() => setScope('selected')}
                disabled={!selectedParametricBodyId}
                className={`rounded px-2.5 py-1 text-[11px] cursor-pointer disabled:opacity-40 ${
                  scope === 'selected'
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'text-[var(--tn-text-muted)]'
                }`}
              >
                Selected Body
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[var(--tn-text-subtle)]">
            <span>Output Units</span>
            <span className="font-mono-tech text-[var(--tn-text)]">Millimeters (mm, Z-up)</span>
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--tn-border)] pt-4">
            <button
              type="button"
              onClick={() => openModal(null)}
              className="rounded-md border border-[var(--tn-border)] px-4 py-2 text-xs font-medium text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={!canExport}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--tn-primary)] px-4 py-2 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 disabled:opacity-45 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export {selectedMeta.ext.toUpperCase()}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
