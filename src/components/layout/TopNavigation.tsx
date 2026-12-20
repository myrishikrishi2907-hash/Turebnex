import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Menu,
  Palette,
  PanelLeft,
  PanelRight,
  X,
} from 'lucide-react';
import { NAVIGATION_ITEMS } from '../../config/navigation';
import { THEME_LIST, THEMES_BY_ID } from '../../config/themes';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { TurebNexLogo } from '../brand/TurebNexLogo';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

export const TopNavigation: React.FC = () => {
  const activeModule = useWorkspaceStore((s) => s.activeModule);
  const setActiveModule = useWorkspaceStore((s) => s.setActiveModule);
  const themeId = useWorkspaceStore((s) => s.themeId);
  const setTheme = useWorkspaceStore((s) => s.setTheme);
  const mobileMenuOpen = useWorkspaceStore((s) => s.mobileMenuOpen);
  const setMobileMenuOpen = useWorkspaceStore((s) => s.setMobileMenuOpen);
  const leftPanelOpen = useWorkspaceStore((s) => s.leftPanelOpen);
  const rightPanelOpen = useWorkspaceStore((s) => s.rightPanelOpen);
  const toggleLeftPanel = useWorkspaceStore((s) => s.toggleLeftPanel);
  const toggleRightPanel = useWorkspaceStore((s) => s.toggleRightPanel);
  const activeProject = useWorkspaceStore((s) =>
    s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );

  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const currentTheme = THEMES_BY_ID[themeId];
  const showPanelButtons =
    activeModule === 'cad' ||
    activeModule === 'sketch' ||
    activeModule === 'modeling' ||
    activeModule === 'surface';

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    }
    if (themeMenuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [themeMenuOpen]);

  return (
    <>
      <header className="tn-theme-surface relative z-40 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 lg:px-4">
        {/* Brand lockup */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] lg:hidden cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setActiveModule('home')}
            className="flex items-center gap-2 rounded-md py-1 pr-2 text-left hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="TurebNex Home"
          >
            <TurebNexLogo size={26} />
            <span className="font-display text-[15px] font-bold tracking-tight text-[var(--tn-text)]">
              TurebNex
            </span>
          </button>

          {activeProject && activeModule !== 'home' && (
            <div className="hidden xl:flex items-center gap-2 border-l border-[var(--tn-border)] pl-3 text-xs text-[var(--tn-text-muted)]">
              <span className="max-w-[160px] truncate font-medium text-[var(--tn-text)]">
                {activeProject.name}
              </span>
              <span className="font-mono-tech text-[11px] text-[var(--tn-text-subtle)]">
                {activeProject.revision}
              </span>
            </div>
          )}
        </div>

        {/* Desktop & wide iPad 12-module horizontal navigation */}
        <nav
          aria-label="Primary Engineering Modules"
          className="tn-no-scrollbar hidden lg:flex min-w-0 flex-1 items-center justify-center gap-0.5 overflow-x-auto px-2"
        >
          {NAVIGATION_ITEMS.map((item) => {
            const isActive = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`relative flex h-8 items-center rounded-md px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-text)]'
                    : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)]'
                }`}
              >
                <span>{item.label}</span>
                {isActive && (
                  <span
                    className="absolute bottom-0 left-2 right-2 h-[2px] rounded-full bg-[var(--tn-highlight)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right utility controls: Panel toggles (contextual), PWA Install, 5-Theme Switcher */}
        <div className="flex items-center gap-1.5 shrink-0">
          {showPanelButtons && (
            <div className="flex items-center gap-1 border-r border-[var(--tn-border)] pr-2 mr-0.5">
              <button
                type="button"
                onClick={toggleLeftPanel}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  leftPanelOpen
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)]'
                }`}
                title={leftPanelOpen ? 'Hide Model Browser' : 'Show Model Browser'}
                aria-label={leftPanelOpen ? 'Hide Model Browser' : 'Show Model Browser'}
              >
                <PanelLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={toggleRightPanel}
                className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  rightPanelOpen
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)]'
                }`}
                title={rightPanelOpen ? 'Hide Properties Inspector' : 'Show Properties Inspector'}
                aria-label={rightPanelOpen ? 'Hide Properties Inspector' : 'Show Properties Inspector'}
              >
                <PanelRight className="h-4 w-4" />
              </button>
            </div>
          )}

          <PWAInstallButton compact />

          {/* Theme Switcher Dropdown */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setThemeMenuOpen((prev) => !prev)}
              className="inline-flex h-8 items-center gap-2 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2.5 text-xs font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-expanded={themeMenuOpen}
              aria-haspopup="menu"
            >
              <Palette className="h-3.5 w-3.5 text-[var(--tn-highlight)]" />
              <span
                className="h-2.5 w-2.5 rounded-full border border-white/30"
                style={{ backgroundColor: currentTheme.colors.primary }}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">{currentTheme.name}</span>
              <ChevronDown className="h-3 w-3 text-[var(--tn-text-muted)]" />
            </button>

            {themeMenuOpen && (
              <div
                role="menu"
                aria-label="Select application theme"
                className="absolute right-0 mt-1.5 w-64 rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] p-2 shadow-2xl z-50"
              >
                <div className="px-2 py-1.5 text-[11px] font-medium text-[var(--tn-text-subtle)]">
                  Instant Interface Theme
                </div>
                <div className="space-y-1">
                  {THEME_LIST.map((theme) => {
                    const selected = theme.id === themeId;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        onClick={() => {
                          setTheme(theme.id);
                          setThemeMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[var(--tn-surface-active)] text-[var(--tn-text)]'
                            : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="flex h-6 w-10 shrink-0 overflow-hidden rounded border border-white/15"
                            aria-hidden="true"
                          >
                            <span
                              className="w-1/2 h-full"
                              style={{ backgroundColor: theme.colors.background }}
                            />
                            <span
                              className="w-1/4 h-full"
                              style={{ backgroundColor: theme.colors.panel }}
                            />
                            <span
                              className="w-1/4 h-full"
                              style={{ backgroundColor: theme.colors.primary }}
                            />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--tn-text)] leading-tight">
                              {theme.name}
                            </div>
                            <div className="text-[11px] text-[var(--tn-text-subtle)] truncate">
                              {theme.label}
                            </div>
                          </div>
                        </div>
                        {selected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[var(--tn-highlight)]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Responsive iPad & mobile drawer navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col border-r border-[var(--tn-border)] bg-[var(--tn-panel)] p-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--tn-border)] pb-3 mb-2">
              <div className="flex items-center gap-2">
                <TurebNexLogo size={24} />
                <span className="font-display text-sm font-bold text-[var(--tn-text)]">
                  TurebNex Modules
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md p-1.5 text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="tn-scrollbar flex-1 overflow-y-auto space-y-0.5 py-1">
              {NAVIGATION_ITEMS.map((item) => {
                const isActive = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveModule(item.id)}
                    className={`flex w-full flex-col rounded-md px-3 py-2.5 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[var(--tn-surface-active)] text-[var(--tn-text)]'
                        : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)]'
                    }`}
                  >
                    <span className="text-sm font-medium">{item.label}</span>
                    <span className="text-[11px] text-[var(--tn-text-subtle)] truncate">
                      {item.description}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="border-t border-[var(--tn-border)] pt-3 mt-2">
              <div className="text-[11px] font-medium text-[var(--tn-text-subtle)] mb-2">
                Quick Theme Switch
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {THEME_LIST.map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => setTheme(theme.id)}
                    className={`flex flex-col items-center gap-1 rounded-md border p-1.5 text-[10px] font-medium cursor-pointer ${
                      themeId === theme.id
                        ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)] text-[var(--tn-text)]'
                        : 'border-[var(--tn-border)] text-[var(--tn-text-muted)]'
                    }`}
                    title={theme.name}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-white/25"
                      style={{ backgroundColor: theme.colors.primary }}
                    />
                    <span>{theme.name.slice(0, 1)}</span>
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
