import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { AssemblyModelType, ProjectKind, UnitSystem } from '../../types/workspace';

export const NewProjectModal: React.FC = () => {
  const activeModal = useWorkspaceStore((s) => s.activeModal);
  const newProjectKind = useWorkspaceStore((s) => s.newProjectKind);
  const openModal = useWorkspaceStore((s) => s.openModal);
  const createProject = useWorkspaceStore((s) => s.createProject);
  const defaultUnits = useWorkspaceStore((s) => s.preferences.units);

  const [name, setName] = useState('');
  const [kind, setKind] = useState<ProjectKind>(newProjectKind);
  const [modelType, setModelType] = useState<AssemblyModelType>('turbine');
  const [material, setMaterial] = useState('Ti-6Al-4V');
  const [units, setUnits] = useState<UnitSystem>(defaultUnits);
  const [description, setDescription] = useState('');

  useEffect(() => {
    setKind(newProjectKind);
    setUnits(defaultUnits);
  }, [newProjectKind, defaultUnits, activeModal]);

  if (activeModal !== 'new-project') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await createProject({
      name: name.trim() || `New ${kind === 'part' ? 'Part' : kind === 'assembly' ? 'Assembly' : 'Sketch'}`,
      kind,
      modelType,
      material,
      units,
      description,
    });
    setName('');
    setDescription('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-proj-title"
        className="w-full max-w-lg rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] text-[var(--tn-text)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--tn-border)] px-5 py-3.5">
          <h2 id="new-proj-title" className="font-display text-sm font-bold">
            Create New Engineering Document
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

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(['part', 'assembly', 'sketch'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`rounded-md border px-3 py-2 text-xs font-semibold capitalize cursor-pointer ${
                  kind === k
                    ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'border-[var(--tn-border)] bg-[var(--tn-panel-alt)] text-[var(--tn-text-muted)]'
                }`}
              >
                {k}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--tn-text-muted)] mb-1">
              Document Name
            </label>
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`e.g. ${kind === 'assembly' ? 'TX-90 Rotor Assembly' : kind === 'sketch' ? 'Flange Bolt Profile' : 'Actuator Housing'}`}
              className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-2 text-xs text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[var(--tn-text-muted)] mb-1">
                Starter Geometry
              </label>
              <select
                value={modelType}
                onChange={(e) => setModelType(e.target.value as AssemblyModelType)}
                className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2.5 py-2 text-xs text-[var(--tn-text)]"
              >
                <option value="turbine">Turbine Rotor</option>
                <option value="gearbox">Planetary Gearbox</option>
                <option value="bracket">Truss Bracket</option>
                <option value="manifold">Valve Manifold</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--tn-text-muted)] mb-1">
                Material
              </label>
              <select
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2.5 py-2 text-xs text-[var(--tn-text)]"
              >
                <option>Ti-6Al-4V</option>
                <option>6061-T6 Aluminum</option>
                <option>7075-T6 Aluminum</option>
                <option>4140 Alloy Steel</option>
                <option>Inconel 718</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--tn-text-muted)] mb-1">
                Units
              </label>
              <select
                value={units}
                onChange={(e) => setUnits(e.target.value as UnitSystem)}
                className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2.5 py-2 text-xs font-mono-tech text-[var(--tn-text)]"
              >
                <option value="mm">mm</option>
                <option value="in">in</option>
                <option value="m">m</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--tn-text-muted)] mb-1">
              Engineering Notes (optional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Design intent, tolerance notes, or target machine..."
              className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-2 text-xs text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--tn-border)] pt-4">
            <button
              type="button"
              onClick={() => openModal(null)}
              className="rounded-md border border-[var(--tn-border)] px-4 py-2 text-xs font-medium text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-[var(--tn-primary)] px-4 py-2 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
            >
              Create &amp; Open
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
