import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Upload, X } from 'lucide-react';
import { CAD_FORMATS, importCadFileContent } from '../../cad/cadExchange';
import { createStandardPlane } from '../../cad/sketchGeometry';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { ImportedMeshFeature, SketchFeature } from '../../types/parametric';

export const ImportCadModal: React.FC = () => {
  const activeModal = useWorkspaceStore((s) => s.activeModal);
  const openModal = useWorkspaceStore((s) => s.openModal);
  const setActiveModule = useWorkspaceStore((s) => s.setActiveModule);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const triggerCameraPreset = useWorkspaceStore((s) => s.triggerCameraPreset);
  const addFeature = useParametricStore((s) => s.addFeature);
  const openSketch = useParametricStore((s) => s.openSketch);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sourceUnits, setSourceUnits] = useState<'mm' | 'cm' | 'in' | 'm'>('mm');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (activeModal !== 'import-cad') return null;

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const buffer = await selectedFile.arrayBuffer();
      const result = importCadFileContent(selectedFile.name, buffer, sourceUnits);

      if (result.meshes.length === 0 && result.sketchEntities.length === 0) {
        setErrorMsg(
          result.warning ||
            'No importable solid mesh or 2D sketch geometry found in this file.',
        );
        setBusy(false);
        return;
      }

      const now = Date.now();
      let importedCount = 0;

      for (const mesh of result.meshes) {
        const feat: ImportedMeshFeature = {
          id: `imp-${now}-${Math.random().toString(36).slice(2, 5)}`,
          name: mesh.name || selectedFile.name.replace(/\.[^/.]+$/, ''),
          kind: 'imported-mesh',
          sourceFormat: result.format,
          sourceFilename: selectedFile.name,
          positions: mesh.positions,
          indices: mesh.indices,
          suppressed: false,
          createdAt: now,
        };
        await addFeature(feat);
        importedCount++;
      }

      if (result.sketchEntities.length > 0) {
        const baseName = selectedFile.name.replace(/\.[^/.]+$/, '') || 'ImportedSketch';
        const sketchFeat: SketchFeature = {
          id: `skf-imp-${now}-${Math.random().toString(36).slice(2, 5)}`,
          name: `${baseName} (${result.format.toUpperCase()})`,
          kind: 'sketch',
          plane: createStandardPlane('XY', 0),
          entities: result.sketchEntities,
          constraints: [],
          suppressed: false,
          createdAt: now,
        };
        await addFeature(sketchFeat);
        importedCount++;
        openSketch(sketchFeat.id);
      } else {
        setActiveModule('cad');
        triggerCameraPreset('fit');
      }

      if (result.warning) {
        pushToast(result.warning, 'info');
      } else {
        pushToast(
          `Imported ${importedCount} real ${result.format.toUpperCase()} item${importedCount === 1 ? '' : 's'} from ${selectedFile.name} (${sourceUnits} → mm).`,
          'success',
        );
      }

      setSelectedFile(null);
      openModal(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to parse CAD file.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-cad-title"
        className="w-full max-w-lg rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] text-[var(--tn-text)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--tn-border)] px-5 py-3.5">
          <h2 id="import-cad-title" className="font-display text-sm font-bold">
            Import CAD Geometry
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

        <form onSubmit={(e) => void handleImport(e)} className="p-5 space-y-4">
          <label className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--tn-border-strong)] bg-[var(--tn-panel-alt)] px-4 py-6 text-center cursor-pointer hover:border-[var(--tn-highlight)] transition-colors">
            <Upload className="h-6 w-6 text-[var(--tn-highlight)]" />
            <div className="text-xs font-medium text-[var(--tn-text)]">
              {selectedFile ? selectedFile.name : 'Choose a CAD file to import'}
            </div>
            <div className="text-[11px] text-[var(--tn-text-subtle)]">
              .stl · .obj · .3mf · .dxf · .step/.stp · .iges/.igs
            </div>
            <input
              type="file"
              accept=".stl,.obj,.3mf,.dxf,.step,.stp,.iges,.igs"
              className="sr-only"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0] ?? null);
                setErrorMsg(null);
              }}
            />
          </label>

          <div className="flex items-center justify-between gap-3">
            <label className="text-xs font-medium text-[var(--tn-text-muted)]" htmlFor="imp-units">
              Source File Units (converted to mm)
            </label>
            <select
              id="imp-units"
              value={sourceUnits}
              onChange={(e) => setSourceUnits(e.target.value as 'mm' | 'cm' | 'in' | 'm')}
              className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs text-[var(--tn-text)]"
            >
              <option value="mm">Millimeters (mm)</option>
              <option value="cm">Centimeters (cm)</option>
              <option value="in">Inches (in)</option>
              <option value="m">Meters (m)</option>
            </select>
          </div>

          <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-3 space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--tn-text-subtle)]">
              Format Support Status
            </div>
            {CAD_FORMATS.map((fmt) => (
              <div key={fmt.id} className="flex items-start gap-2 text-[11px]">
                {fmt.support === 'full' ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                )}
                <div className="leading-snug">
                  <span className="font-medium text-[var(--tn-text)]">{fmt.label}</span>{' '}
                  <span className="text-[var(--tn-text-subtle)]">— {fmt.note}</span>
                </div>
              </div>
            ))}
          </div>

          {errorMsg && (
            <div className="rounded-md border border-red-500/40 bg-red-500/10 p-2.5 text-[11px] text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[var(--tn-border)] pt-4">
            <button
              type="button"
              onClick={() => openModal(null)}
              className="rounded-md border border-[var(--tn-border)] px-4 py-2 text-xs font-medium text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedFile || busy}
              className="rounded-md bg-[var(--tn-primary)] px-4 py-2 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 disabled:opacity-45 cursor-pointer"
            >
              {busy ? 'Importing...' : 'Import Geometry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
