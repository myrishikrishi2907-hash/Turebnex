import { useEffect } from 'react';
import { BottomStatusBar } from './components/layout/BottomStatusBar';
import { EngineeringRibbon } from './components/layout/EngineeringRibbon';
import { LeftBrowserPanel } from './components/layout/LeftBrowserPanel';
import { RightInspectorPanel } from './components/layout/RightInspectorPanel';
import { TopNavigation } from './components/layout/TopNavigation';
import { ExportCadModal } from './components/modals/ExportCadModal';
import { ImportCadModal } from './components/modals/ImportCadModal';
import { NewProjectModal } from './components/modals/NewProjectModal';
import { OpenProjectModal } from './components/modals/OpenProjectModal';
import { ProjectActionModals } from './components/modals/ProjectActionModals';
import { AiAssistantModule } from './components/modules/AiAssistantModule';
import { AssemblyModule } from './components/modules/AssemblyModule';
import { CaeModule } from './components/modules/CaeModule';
import { CamModule } from './components/modules/CamModule';
import { DraftingModule } from './components/modules/DraftingModule';
import { HomeDashboard } from './components/modules/HomeDashboard';
import { MachineHubModule } from './components/modules/MachineHubModule';
import { SettingsModule } from './components/modules/SettingsModule';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
import { EngineeringViewport } from './components/viewport/EngineeringViewport';
import { SketchCanvas2D } from './components/viewport/SketchCanvas2D';
import { useParametricStore } from './store/useParametricStore';
import { useWorkspaceStore } from './store/useWorkspaceStore';

export default function App() {
  const hydrate = useWorkspaceStore((s) => s.hydrate);
  const activeModule = useWorkspaceStore((s) => s.activeModule);
  const leftPanelOpen = useWorkspaceStore((s) => s.leftPanelOpen);
  const rightPanelOpen = useWorkspaceStore((s) => s.rightPanelOpen);
  const setLeftPanelOpen = useWorkspaceStore((s) => s.setLeftPanelOpen);
  const setRightPanelOpen = useWorkspaceStore((s) => s.setRightPanelOpen);
  const toasts = useWorkspaceStore((s) => s.toasts);
  const dismissToast = useWorkspaceStore((s) => s.dismissToast);

  const hydrated = useWorkspaceStore((s) => s.hydrated);
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const activeParametricFeatures = useWorkspaceStore(
    (s) =>
      (s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0])
        ?.parametricFeatures,
  );

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (
      activeModule === 'cad' ||
      activeModule === 'modeling' ||
      activeModule === 'sketch' ||
      activeModule === 'surface' ||
      activeModule === 'assembly'
    ) {
      void useParametricStore.getState().ensureKernel();
    }
  }, [activeModule]);

  useEffect(() => {
    if (!hydrated) return;
    void useParametricStore.getState().rebuildNow(activeParametricFeatures ?? []);
  }, [hydrated, activeProjectId, activeParametricFeatures]);

  // Responsive panel collapse for compact iPad / narrow viewports
  useEffect(() => {
    const syncPanels = () => {
      if (window.innerWidth < 1024) {
        setLeftPanelOpen(false);
        setRightPanelOpen(false);
      }
    };
    syncPanels();
    window.addEventListener('resize', syncPanels);
    return () => window.removeEventListener('resize', syncPanels);
  }, [setLeftPanelOpen, setRightPanelOpen]);

  // Standard CAD & workspace keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      const store = useWorkspaceStore.getState();
      const key = e.key.toLowerCase();

      if (e.ctrlKey || e.metaKey) {
        if (key === 's' && e.shiftKey) {
          e.preventDefault();
          store.openModal('save-as');
        } else if (key === 's') {
          e.preventDefault();
          void store.saveActiveProject();
        } else if (key === 'o') {
          e.preventDefault();
          store.openModal('open-project');
        } else if (key === 'z' && !e.shiftKey && !inField) {
          e.preventDefault();
          store.undo();
        } else if (((key === 'z' && e.shiftKey) || key === 'y') && !inField) {
          e.preventDefault();
          store.redo();
        } else if (key === 'd' && !inField) {
          e.preventDefault();
          store.duplicateSelectedNodes();
        }
        return;
      }

      if (inField) return;

      if (e.key === 'F2') {
        e.preventDefault();
        store.openRenameModal(store.activeProjectId);
      } else if (key === 'q') {
        store.setTransformMode('select');
      } else if (key === 'g' || key === 'w') {
        store.setTransformMode('translate');
      } else if (key === 'e' || key === 'r') {
        store.setTransformMode('rotate');
      } else if (key === 's') {
        store.setTransformMode('scale');
      } else if (key === 'f') {
        store.triggerCameraPreset('fit');
      } else if (key === 'delete' || key === 'backspace') {
        if (store.selectedNodeIds.length > 0) {
          e.preventDefault();
          store.deleteSelectedNodes();
        }
      } else if (key === 'escape') {
        store.setTransformMode('select');
        store.clearSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showSidePanels =
    activeModule === 'cad' ||
    activeModule === 'sketch' ||
    activeModule === 'modeling' ||
    activeModule === 'surface';

  const renderWorkspace = () => {
    switch (activeModule) {
      case 'home':
        return <HomeDashboard />;
      case 'sketch':
        return <SketchCanvas2D />;
      case 'assembly':
        return <AssemblyModule />;
      case 'drafting':
        return <DraftingModule />;
      case 'cam':
        return <CamModule />;
      case 'cae':
        return <CaeModule />;
      case 'machine-hub':
        return <MachineHubModule />;
      case 'ai-assistant':
        return <AiAssistantModule />;
      case 'settings':
        return <SettingsModule />;
      case 'cad':
      case 'modeling':
      case 'surface':
      default:
        return <EngineeringViewport />;
    }
  };

  return (
    <div className="tn-theme-surface flex h-dvh w-screen flex-col overflow-hidden bg-[var(--tn-bg)] text-[var(--tn-text)]">
      <TopNavigation />
      <EngineeringRibbon />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {showSidePanels && leftPanelOpen && (
          <>
            <div
              className="fixed inset-0 top-12 z-30 bg-black/45 md:hidden"
              onClick={() => setLeftPanelOpen(false)}
              aria-hidden="true"
            />
            <div className="fixed inset-y-0 left-0 top-12 z-40 flex h-[calc(100dvh-3rem)] shrink-0 shadow-2xl md:static md:z-auto md:h-full md:shadow-none">
              <LeftBrowserPanel />
            </div>
          </>
        )}

        <main className="relative min-w-0 flex-1 overflow-hidden">
          {renderWorkspace()}
        </main>

        {showSidePanels && rightPanelOpen && (
          <>
            <div
              className="fixed inset-0 top-12 z-30 bg-black/45 md:hidden"
              onClick={() => setRightPanelOpen(false)}
              aria-hidden="true"
            />
            <div className="fixed inset-y-0 right-0 top-12 z-40 flex h-[calc(100dvh-3rem)] shrink-0 shadow-2xl md:static md:z-auto md:h-full md:shadow-none">
              <RightInspectorPanel />
            </div>
          </>
        )}
      </div>

      <BottomStatusBar />

      {/* Modals & Notifications */}
      <NewProjectModal />
      <OpenProjectModal />
      <ProjectActionModals />
      <ImportCadModal />
      <ExportCadModal />
      <OfflineIndicator />

      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-10 right-4 z-50 flex flex-col gap-2 max-w-xs"
        >
          {toasts.map((toast) => (
            <button
              key={toast.id}
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-3.5 py-2 text-left text-xs font-medium text-[var(--tn-text)] shadow-xl hover:bg-[var(--tn-surface-hover)] cursor-pointer"
            >
              {toast.message}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
