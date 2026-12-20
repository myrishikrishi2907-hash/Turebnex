import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Box,
  Check,
  Copy,
  FolderOpen,
  Layers,
  Pencil,
  PenTool,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { ASSET_IMAGES, ENGINEERING_TEMPLATES, LEARNING_GUIDES } from '../../config/seedData';
import { THEME_LIST } from '../../config/themes';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { formatRelativeTime } from '../../utils/themeUtils';

export const HomeDashboard: React.FC = () => {
  const projects = useWorkspaceStore((s) => s.projects);
  const themeId = useWorkspaceStore((s) => s.themeId);
  const setTheme = useWorkspaceStore((s) => s.setTheme);
  const openModal = useWorkspaceStore((s) => s.openModal);
  const openRenameModal = useWorkspaceStore((s) => s.openRenameModal);
  const openProject = useWorkspaceStore((s) => s.openProject);
  const cloneTemplate = useWorkspaceStore((s) => s.cloneTemplate);
  const duplicateProject = useWorkspaceStore((s) => s.duplicateProject);
  const requestDeleteProject = useWorkspaceStore((s) => s.requestDeleteProject);
  const setActiveModule = useWorkspaceStore((s) => s.setActiveModule);

  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'part' | 'assembly' | 'sketch'>('all');

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (kindFilter !== 'all' && p.kind !== kindFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.material.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [projects, query, kindFilter]);

  const featuredProject = projects[0];

  const primaryActions = [
    {
      label: 'New Part',
      desc: 'Solid parametric body',
      icon: Box,
      onClick: () => openModal('new-project', 'part'),
      primary: true,
    },
    {
      label: 'New Assembly',
      desc: 'Multi-part constraints',
      icon: Layers,
      onClick: () => openModal('new-project', 'assembly'),
    },
    {
      label: 'New Sketch',
      desc: '2D drafting profile',
      icon: PenTool,
      onClick: () => openModal('new-project', 'sketch'),
    },
    {
      label: 'Open Project',
      desc: 'Browse local workspace',
      icon: FolderOpen,
      onClick: () => openModal('open-project'),
    },
    {
      label: 'Import CAD',
      desc: 'STEP, STL, OBJ, GLTF',
      icon: Upload,
      onClick: () => openModal('import-cad'),
    },
  ];

  return (
    <div className="tn-scrollbar h-full w-full overflow-y-auto bg-[var(--tn-bg)]">
      <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 lg:px-8 space-y-8">
        {/* Hero Split */}
        <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
          <div className="flex flex-col justify-between gap-6 rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)] p-6 lg:col-span-7">
            <div className="space-y-3">
              <div className="text-xs font-medium text-[var(--tn-highlight)]">
                TurebNex Engineering Workspace
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--tn-text)] leading-tight">
                Unified CAD, CAM, and structural simulation in one browser workspace.
              </h1>
              <p className="max-w-xl text-sm text-[var(--tn-text-muted)] leading-relaxed">
                Start a new parametric part, draft a 2D sketch, inspect multi-stage assemblies in 3D, or pick up where you left off. All projects and preferences persist locally on your device.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              {primaryActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.label}
                    type="button"
                    onClick={act.onClick}
                    className={`flex flex-col items-start gap-2 rounded-md border p-3 text-left transition-colors cursor-pointer ${
                      act.primary
                        ? 'border-[var(--tn-primary)] bg-[var(--tn-primary)] text-[var(--tn-on-primary)] hover:opacity-90'
                        : 'border-[var(--tn-border)] bg-[var(--tn-panel-alt)] text-[var(--tn-text)] hover:border-[var(--tn-border-strong)] hover:bg-[var(--tn-surface-hover)]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        act.primary ? 'text-[var(--tn-on-primary)]' : 'text-[var(--tn-highlight)]'
                      }`}
                    />
                    <div>
                      <div className="text-xs font-semibold whitespace-nowrap">{act.label}</div>
                      <div
                        className={`mt-0.5 text-[11px] leading-snug ${
                          act.primary ? 'opacity-85' : 'text-[var(--tn-text-subtle)]'
                        }`}
                      >
                        {act.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            onClick={() => featuredProject && openProject(featuredProject.id, 'cad')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (featuredProject) openProject(featuredProject.id, 'cad');
              }
            }}
            className="group relative flex min-h-[240px] flex-col justify-end overflow-hidden rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] lg:col-span-5 cursor-pointer"
          >
            <img
              src={ASSET_IMAGES.turbine}
              alt="AX-400 multi-stage axial titanium turbine assembly CAD render"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent"
              aria-hidden="true"
            />
            <div className="relative z-10 p-5 flex items-end justify-between gap-4">
              <div>
                <div className="text-[11px] font-medium text-white/75">
                  Active Workspace Project
                </div>
                <div className="mt-1 font-display text-lg font-bold text-white">
                  {featuredProject?.name ?? 'AX-400 Axial Turbine Rotor'}
                </div>
                <div className="mt-1 text-xs text-white/75 font-mono-tech">
                  {featuredProject?.code ?? 'TN-1042'} · {featuredProject?.material ?? 'Ti-6Al-4V'} ·{' '}
                  {featuredProject?.revision ?? 'Rev C'}
                </div>
              </div>
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/25 bg-black/45 text-white group-hover:bg-white group-hover:text-black transition-colors">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </div>
          </div>
        </section>

        {/* Five Selectable Live Theme Previews */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--tn-text)]">
                Interface Themes
              </h2>
              <p className="text-xs text-[var(--tn-text-subtle)]">
                Switch the entire engineering platform instantly without reloading. Selection is saved locally.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveModule('settings')}
              className="text-xs font-medium text-[var(--tn-highlight)] hover:underline cursor-pointer"
            >
              Open theme settings
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {THEME_LIST.map((theme) => {
              const active = theme.id === themeId;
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
                  {/* Mini live UI preview */}
                  <div
                    className="flex h-16 w-full flex-col border-b border-black/15"
                    style={{ backgroundColor: theme.colors.background }}
                  >
                    <div
                      className="flex h-4 items-center justify-between px-2"
                      style={{ backgroundColor: theme.colors.panel }}
                    >
                      <span
                        className="h-1.5 w-8 rounded-sm"
                        style={{ backgroundColor: theme.colors.primary }}
                      />
                      <span
                        className="h-1.5 w-3 rounded-sm"
                        style={{ backgroundColor: theme.colors.highlight }}
                      />
                    </div>
                    <div className="flex flex-1 gap-1.5 p-2">
                      <span
                        className="h-full w-5 rounded-sm"
                        style={{ backgroundColor: theme.colors.panel }}
                      />
                      <div className="flex-1 flex flex-col justify-end gap-1">
                        <span
                          className="h-1.5 w-3/4 rounded-sm"
                          style={{ backgroundColor: theme.colors.secondary }}
                        />
                        <span
                          className="h-1.5 w-1/2 rounded-sm opacity-60"
                          style={{ backgroundColor: theme.colors.text }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--tn-text)]">
                        {theme.name}
                      </div>
                      <div className="text-[11px] text-[var(--tn-text-subtle)] truncate">
                        {theme.label}
                      </div>
                    </div>
                    {active && <Check className="h-4 w-4 shrink-0 text-[var(--tn-highlight)]" />}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Recent Projects */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--tn-text)]">
                Recent Projects
              </h2>
              <p className="text-xs text-[var(--tn-text-subtle)]">
                Stored locally in IndexedDB · {projects.length} total files
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--tn-text-subtle)]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search projects..."
                  className="h-8 w-44 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] pl-8 pr-2.5 text-xs text-[var(--tn-text)] placeholder:text-[var(--tn-text-subtle)] focus:border-[var(--tn-highlight)] focus:outline-none sm:w-56"
                />
              </div>

              <div className="flex items-center gap-0.5 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-0.5">
                {(['all', 'part', 'assembly', 'sketch'] as const).map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setKindFilter(filter)}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                      kindFilter === filter
                        ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                        : 'text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                    }`}
                  >
                    {filter}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)] p-8 text-center">
              <p className="text-sm font-medium text-[var(--tn-text)]">No matching projects found</p>
              <p className="mt-1 text-xs text-[var(--tn-text-subtle)]">
                Try clearing your filter or create a new part, assembly, or sketch.
              </p>
              <button
                type="button"
                onClick={() => openModal('new-project', 'part')}
                className="mt-4 rounded-md bg-[var(--tn-primary)] px-4 py-2 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
              >
                Create New Part
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)]">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--tn-border)] text-[11px] font-medium text-[var(--tn-text-subtle)]">
                    <th className="py-2.5 pl-4 pr-3 font-medium">Project</th>
                    <th className="px-3 py-2.5 font-medium">Code</th>
                    <th className="px-3 py-2.5 font-medium">Type</th>
                    <th className="px-3 py-2.5 font-medium">Material</th>
                    <th className="px-3 py-2.5 font-medium">Updated</th>
                    <th className="py-2.5 pl-3 pr-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--tn-border)]">
                  {filteredProjects.map((proj) => (
                    <tr
                      key={proj.id}
                      onClick={() => openProject(proj.id)}
                      className="group hover:bg-[var(--tn-surface-hover)] transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 pl-4 pr-3">
                        <div className="flex items-center gap-3">
                          {proj.thumbnail ? (
                            <img
                              src={proj.thumbnail}
                              alt={proj.name}
                              referrerPolicy="no-referrer"
                              className="h-9 w-12 shrink-0 rounded border border-[var(--tn-border)] object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-12 shrink-0 items-center justify-center rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] text-[var(--tn-highlight)]">
                              <Box className="h-4 w-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--tn-text)] truncate">
                              {proj.name}
                            </div>
                            <div className="text-[11px] text-[var(--tn-text-subtle)] truncate max-w-[300px]">
                              {proj.description}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono-tech text-[var(--tn-text-muted)]">
                        {proj.code}
                      </td>
                      <td className="px-3 py-2.5 capitalize text-[var(--tn-text-muted)]">
                        {proj.kind} · {proj.revision}
                      </td>
                      <td className="px-3 py-2.5 text-[var(--tn-text-muted)]">{proj.material}</td>
                      <td className="px-3 py-2.5 font-mono-tech text-[var(--tn-text-subtle)]">
                        {formatRelativeTime(proj.updatedAt)}
                      </td>
                      <td
                        className="py-2.5 pl-3 pr-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openProject(proj.id)}
                            className="rounded px-2 py-1 text-[11px] font-medium text-[var(--tn-highlight)] hover:bg-[var(--tn-surface-active)] cursor-pointer"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => openRenameModal(proj.id)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:bg-[var(--tn-surface-active)] hover:text-[var(--tn-text)] cursor-pointer"
                            title="Rename project"
                            aria-label={`Rename ${proj.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void duplicateProject(proj.id)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:bg-[var(--tn-surface-active)] hover:text-[var(--tn-text)] cursor-pointer"
                            title="Duplicate project"
                            aria-label={`Duplicate ${proj.name}`}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDeleteProject(proj.id)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                            title="Delete project"
                            aria-label={`Delete ${proj.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Templates */}
        <section className="space-y-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--tn-text)]">
              Engineering Templates
            </h2>
            <p className="text-xs text-[var(--tn-text-subtle)]">
              Clone a pre-configured mechanical assembly directly into your local workspace.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {ENGINEERING_TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                className="flex flex-col overflow-hidden rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)] transition-colors hover:border-[var(--tn-border-strong)]"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--tn-panel-alt)]">
                  {tpl.thumbnail && (
                    <img
                      src={tpl.thumbnail}
                      alt={tpl.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="flex flex-1 flex-col justify-between p-4 gap-3">
                  <div>
                    <div className="text-[11px] font-mono-tech text-[var(--tn-text-subtle)]">
                      {tpl.code} · {tpl.material}
                    </div>
                    <h3 className="mt-1 font-display text-sm font-semibold text-[var(--tn-text)]">
                      {tpl.name}
                    </h3>
                    <p className="mt-1 text-xs text-[var(--tn-text-muted)] leading-relaxed">
                      {tpl.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void cloneTemplate(tpl)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs font-medium text-[var(--tn-text)] hover:bg-[var(--tn-primary)] hover:border-[var(--tn-primary)] hover:text-[var(--tn-on-primary)] transition-colors cursor-pointer"
                  >
                    <span>Use Template</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Learning Center */}
        <section className="space-y-3 pb-4">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[var(--tn-highlight)]" />
            <h2 className="font-display text-base font-semibold text-[var(--tn-text)]">
              Learning Center
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div
              onClick={() => setActiveModule(LEARNING_GUIDES[0].targetModule)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActiveModule(LEARNING_GUIDES[0].targetModule);
                }
              }}
              className="group relative flex min-h-[200px] flex-col justify-end overflow-hidden rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)] lg:col-span-5 cursor-pointer"
            >
              <img
                src={ASSET_IMAGES.roboticArm}
                alt="6-axis harmonic-drive robotic actuator CAD render"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent"
                aria-hidden="true"
              />
              <div className="relative z-10 p-5">
                <div className="text-[11px] font-medium text-white/75">
                  {LEARNING_GUIDES[0].category} · {LEARNING_GUIDES[0].duration}
                </div>
                <div className="mt-1 font-display text-base font-bold text-white">
                  {LEARNING_GUIDES[0].title}
                </div>
                <p className="mt-1 text-xs text-white/80 leading-relaxed">
                  {LEARNING_GUIDES[0].summary}
                </p>
              </div>
            </div>

            <div className="divide-y divide-[var(--tn-border)] rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)] lg:col-span-7">
              {LEARNING_GUIDES.slice(1).map((guide) => (
                <button
                  key={guide.id}
                  type="button"
                  onClick={() => setActiveModule(guide.targetModule)}
                  className="flex w-full items-start justify-between gap-4 p-4 text-left hover:bg-[var(--tn-surface-hover)] transition-colors cursor-pointer"
                >
                  <div>
                    <div className="text-[11px] text-[var(--tn-text-subtle)]">
                      {guide.category} · {guide.duration}
                    </div>
                    <div className="mt-0.5 font-display text-sm font-semibold text-[var(--tn-text)]">
                      {guide.title}
                    </div>
                    <p className="mt-1 text-xs text-[var(--tn-text-muted)] leading-relaxed">
                      {guide.summary}
                    </p>
                  </div>
                  <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-[var(--tn-highlight)]" />
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
