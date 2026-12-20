import React, { useEffect, useState } from 'react';
import { AlertTriangle, Save, Trash2, X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

export const ProjectActionModals: React.FC = () => {
  const activeModal = useWorkspaceStore((s) => s.activeModal);
  const modalTargetProjectId = useWorkspaceStore((s) => s.modalTargetProjectId);
  const openModal = useWorkspaceStore((s) => s.openModal);
  const projects = useWorkspaceStore((s) => s.projects);
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const saveProjectAs = useWorkspaceStore((s) => s.saveProjectAs);
  const renameProject = useWorkspaceStore((s) => s.renameProject);
  const deleteProject = useWorkspaceStore((s) => s.deleteProject);

  const targetProject =
    projects.find((p) => p.id === (modalTargetProjectId ?? activeProjectId)) ?? projects[0];

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [revision, setRevision] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!targetProject) return;
    if (activeModal === 'save-as') {
      setName(`${targetProject.name} (Copy)`);
      setCode('');
      setRevision(targetProject.revision || 'Rev A');
      setDescription(targetProject.description || '');
    } else if (activeModal === 'rename-project') {
      setName(targetProject.name);
      setCode(targetProject.code);
      setRevision(targetProject.revision);
      setDescription(targetProject.description);
    }
  }, [activeModal, targetProject]);

  if (
    activeModal !== 'save-as' &&
    activeModal !== 'rename-project' &&
    activeModal !== 'delete-project'
  ) {
    return null;
  }

  if (!targetProject) return null;

  if (activeModal === 'delete-project') {
    const isLastProject = projects.length <= 1;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-proj-title"
          className="w-full max-w-md rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] text-[var(--tn-text)] shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-[var(--tn-border)] px-5 py-3.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-400" />
              <h2 id="delete-proj-title" className="font-display text-sm font-bold">
                Confirm Project Deletion
              </h2>
            </div>
            <button
              type="button"
              onClick={() => openModal(null)}
              className="rounded p-1 text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
              aria-label="Cancel deletion"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-5 space-y-3 text-xs text-[var(--tn-text-muted)] leading-relaxed">
            <p>
              Delete <strong className="text-[var(--tn-text)]">{targetProject.name}</strong> (
              <span className="font-mono-tech">{targetProject.code}</span>) from your local workspace?
            </p>
            {isLastProject ? (
              <p className="rounded-md border border-amber-500/35 bg-amber-500/10 p-2.5 text-amber-300">
                At least one active project must remain in the workspace. Create or duplicate another project before deleting this one.
              </p>
            ) : (
              <p className="text-[11px] text-[var(--tn-text-subtle)]">
                A recovery snapshot will be automatically saved in IndexedDB so you can still restore this project later from Settings.
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--tn-border)] px-5 py-3.5">
            <button
              type="button"
              onClick={() => openModal(null)}
              className="rounded-md border border-[var(--tn-border)] px-4 py-2 text-xs font-medium text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || isLastProject}
              onClick={async () => {
                setBusy(true);
                await deleteProject(targetProject.id);
                setBusy(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-45 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{busy ? 'Deleting...' : 'Delete Project'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isSaveAs = activeModal === 'save-as';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      if (isSaveAs) {
        await saveProjectAs({ name, code, revision, description });
      } else {
        await renameProject(targetProject.id, { name, code, revision, description });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="proj-action-title"
        className="w-full max-w-md rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] text-[var(--tn-text)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--tn-border)] px-5 py-3.5">
          <h2 id="proj-action-title" className="font-display text-sm font-bold">
            {isSaveAs ? 'Save Project As' : 'Rename & Edit Project Info'}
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
          <div>
            <label className="block text-xs font-medium text-[var(--tn-text-muted)] mb-1">
              Project Name
            </label>
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-2 text-xs text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--tn-text-muted)] mb-1">
                Part / Drawing Code
              </label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={isSaveAs ? 'Auto-generate TN-XXXX' : ''}
                className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-2 text-xs font-mono-tech text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--tn-text-muted)] mb-1">
                Revision
              </label>
              <input
                value={revision}
                onChange={(e) => setRevision(e.target.value)}
                className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-2 text-xs font-mono-tech text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--tn-text-muted)] mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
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
              disabled={!name.trim() || busy}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--tn-primary)] px-4 py-2 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 disabled:opacity-45 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{isSaveAs ? 'Save Copy' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
