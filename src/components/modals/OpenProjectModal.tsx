import React, { useState } from 'react';
import { Box, Copy, Pencil, Search, Trash2, X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { formatRelativeTime } from '../../utils/themeUtils';

export const OpenProjectModal: React.FC = () => {
  const activeModal = useWorkspaceStore((s) => s.activeModal);
  const openModal = useWorkspaceStore((s) => s.openModal);
  const openRenameModal = useWorkspaceStore((s) => s.openRenameModal);
  const projects = useWorkspaceStore((s) => s.projects);
  const openProject = useWorkspaceStore((s) => s.openProject);
  const duplicateProject = useWorkspaceStore((s) => s.duplicateProject);
  const requestDeleteProject = useWorkspaceStore((s) => s.requestDeleteProject);

  const [query, setQuery] = useState('');

  if (activeModal !== 'open-project') return null;

  const filtered = projects.filter(
    (p) =>
      p.name.toLowerCase().includes(query.toLowerCase()) ||
      p.code.toLowerCase().includes(query.toLowerCase()) ||
      p.material.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="open-proj-title"
        className="flex max-h-[82vh] w-full max-w-2xl flex-col rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] text-[var(--tn-text)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--tn-border)] px-5 py-3.5">
          <h2 id="open-proj-title" className="font-display text-sm font-bold">
            Open Local Project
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

        <div className="border-b border-[var(--tn-border)] px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--tn-text-subtle)]" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search local projects by name, code, or material..."
              className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] py-2 pl-9 pr-3 text-xs text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
            />
          </div>
        </div>

        <div className="tn-scrollbar flex-1 overflow-y-auto divide-y divide-[var(--tn-border)]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--tn-text-subtle)]">
              No projects match &quot;{query}&quot;.
            </div>
          ) : (
            filtered.map((proj) => (
              <div
                key={proj.id}
                onClick={() => openProject(proj.id)}
                className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[var(--tn-surface-hover)] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {proj.thumbnail ? (
                    <img
                      src={proj.thumbnail}
                      alt={proj.name}
                      referrerPolicy="no-referrer"
                      className="h-10 w-14 shrink-0 rounded border border-[var(--tn-border)] object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] text-[var(--tn-highlight)]">
                      <Box className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--tn-text)] truncate">
                      {proj.name}
                    </div>
                    <div className="text-[11px] font-mono-tech text-[var(--tn-text-subtle)]">
                      {proj.code} · {proj.kind} · {proj.material} · {formatRelativeTime(proj.updatedAt)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => openRenameModal(proj.id)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:bg-[var(--tn-surface-active)] hover:text-[var(--tn-text)] cursor-pointer"
                    title="Rename project"
                    aria-label={`Rename ${proj.name}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void duplicateProject(proj.id)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:bg-[var(--tn-surface-active)] hover:text-[var(--tn-text)] cursor-pointer"
                    title="Duplicate project"
                    aria-label={`Duplicate ${proj.name}`}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => requestDeleteProject(proj.id)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                    title="Delete project"
                    aria-label={`Delete ${proj.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
