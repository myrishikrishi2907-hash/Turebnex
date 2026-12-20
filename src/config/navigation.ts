import type { NavigationItem, ModuleId } from '../types/workspace';

export const NAVIGATION_ITEMS: NavigationItem[] = [
  {
    id: 'home',
    label: 'Home',
    shortLabel: 'Home',
    description: 'Project dashboard, templates, recent files, and learning guides.',
    group: 'workspace',
    usesViewport: false,
  },
  {
    id: 'cad',
    label: 'CAD',
    shortLabel: 'CAD',
    description: 'Integrated 3D design environment and model inspection.',
    group: 'engineering',
    usesViewport: true,
  },
  {
    id: 'sketch',
    label: 'Sketch',
    shortLabel: 'Sketch',
    description: '2D parametric geometry drafting with grid snapping.',
    group: 'engineering',
    usesViewport: false,
  },
  {
    id: 'modeling',
    label: 'Modeling',
    shortLabel: 'Model',
    description: 'Solid feature authoring, extrusions, fillets, and patterns.',
    group: 'engineering',
    usesViewport: true,
  },
  {
    id: 'surface',
    label: 'Surface',
    shortLabel: 'Surface',
    description: 'Class-A curvature inspection, lofting, and surface patching.',
    group: 'engineering',
    usesViewport: true,
  },
  {
    id: 'assembly',
    label: 'Assembly',
    shortLabel: 'Asm',
    description: 'Multi-body constraints, exploded views, and interference review.',
    group: 'engineering',
    usesViewport: true,
  },
  {
    id: 'drafting',
    label: 'Drafting',
    shortLabel: 'Draft',
    description: 'Orthographic drawing sheets, tolerances, and title blocks.',
    group: 'engineering',
    usesViewport: false,
  },
  {
    id: 'cam',
    label: 'CAM',
    shortLabel: 'CAM',
    description: 'Toolpath setups, machining strategies, feeds, and speeds.',
    group: 'engineering',
    usesViewport: true,
  },
  {
    id: 'cae',
    label: 'CAE',
    shortLabel: 'CAE',
    description: 'Structural load cases, mesh setup, and von Mises stress preview.',
    group: 'engineering',
    usesViewport: true,
  },
  {
    id: 'machine-hub',
    label: 'Machine Hub',
    shortLabel: 'Machines',
    description: 'Shop floor machine profiles, controllers, and post-processors.',
    group: 'engineering',
    usesViewport: false,
  },
  {
    id: 'ai-assistant',
    label: 'AI Assistant',
    shortLabel: 'AI',
    description: 'Engineering guidance for tolerances, materials, CAM, and FEA.',
    group: 'system',
    usesViewport: false,
  },
  {
    id: 'settings',
    label: 'Settings',
    shortLabel: 'Settings',
    description: 'Themes, units, grid snap, offline storage, and PWA setup.',
    group: 'system',
    usesViewport: false,
  },
];

export const NAVIGATION_BY_ID: Record<ModuleId, NavigationItem> = NAVIGATION_ITEMS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ModuleId, NavigationItem>,
);
