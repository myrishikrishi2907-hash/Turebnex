import type { ModuleId, RibbonGroup } from '../types/workspace';

export const RIBBON_BY_MODULE: Record<ModuleId, RibbonGroup[]> = {
  home: [
    {
      id: 'home-create',
      title: 'Create',
      actions: [
        { id: 'new-part', label: 'New Part', iconName: 'Box', command: 'open:new-part', primary: true },
        { id: 'new-asm', label: 'New Assembly', iconName: 'Layers', command: 'open:new-assembly' },
        { id: 'new-sketch', label: 'New Sketch', iconName: 'PenTool', command: 'open:new-sketch' },
      ],
    },
    {
      id: 'home-files',
      title: 'Project Files',
      actions: [
        { id: 'open-proj', label: 'Open', iconName: 'FolderOpen', shortcut: 'Ctrl+O', command: 'open:project-modal' },
        { id: 'save-as-proj', label: 'Save As', iconName: 'FilePlus2', shortcut: 'Ctrl+Shift+S', command: 'open:save-as' },
        { id: 'rename-proj', label: 'Rename', iconName: 'Pencil', shortcut: 'F2', command: 'open:rename-project' },
        { id: 'import-cad', label: 'Import CAD', iconName: 'Upload', command: 'open:import-cad' },
        { id: 'export-db', label: 'Export Backup', iconName: 'Download', command: 'storage:export' },
      ],
    },
    {
      id: 'home-appearance',
      title: 'Workspace',
      actions: [
        { id: 'go-cad', label: 'Open Viewport', iconName: 'Compass', command: 'nav:cad' },
        { id: 'go-settings', label: 'Theme Settings', iconName: 'Palette', command: 'nav:settings' },
      ],
    },
  ],
  cad: [
    {
      id: 'cad-file',
      title: 'Document',
      actions: [
        { id: 'save', label: 'Save', iconName: 'Save', shortcut: 'Ctrl+S', command: 'project:save', primary: true },
        { id: 'save-as', label: 'Save As', iconName: 'FilePlus2', shortcut: 'Ctrl+Shift+S', command: 'open:save-as' },
        { id: 'undo', label: 'Undo', iconName: 'Undo2', shortcut: 'Ctrl+Z', command: 'history:undo' },
        { id: 'redo', label: 'Redo', iconName: 'Redo2', shortcut: 'Ctrl+Y', command: 'history:redo' },
        { id: 'rebuild', label: 'Rebuild', iconName: 'RotateCw', command: 'param:rebuild' },
        { id: 'cad-import', label: 'Import', iconName: 'Upload', command: 'open:import-cad' },
        { id: 'cad-export', label: 'Export', iconName: 'Download', command: 'open:export-cad' },
      ],
    },
    {
      id: 'cad-parametric',
      title: 'Parametric',
      actions: [
        { id: 'p-sketch', label: 'New Sketch', iconName: 'PenTool', command: 'param:new-sketch', primary: true },
        { id: 'p-extrude', label: 'Extrude', iconName: 'Box', command: 'param:extrude' },
        { id: 'p-revolve', label: 'Revolve', iconName: 'RotateCw', command: 'param:revolve' },
        { id: 'p-pocket', label: 'Pocket', iconName: 'Scissors', command: 'param:pocket' },
        { id: 'p-hole', label: 'Hole', iconName: 'CircleDot', command: 'param:hole' },
        { id: 'p-loft', label: 'Loft', iconName: 'Waves', command: 'param:loft' },
        { id: 'p-sweep', label: 'Sweep', iconName: 'Spline', command: 'param:sweep' },
        { id: 'p-pattern', label: 'Pattern', iconName: 'LayoutGrid', command: 'param:pattern' },
        { id: 'p-boolean', label: 'Boolean', iconName: 'Layers', command: 'param:boolean' },
        { id: 'p-modify', label: 'Fillet / Edit', iconName: 'Sliders', command: 'param:modify' },
      ],
    },
    {
      id: 'cad-primitives',
      title: 'Create Geometry',
      actions: [
        { id: 'prim-block', label: 'Block', iconName: 'Box', command: 'cad:add-block' },
        { id: 'prim-cylinder', label: 'Cylinder', iconName: 'Cylinder', command: 'cad:add-cylinder' },
        { id: 'prim-sphere', label: 'Sphere', iconName: 'Globe', command: 'cad:add-sphere' },
        { id: 'prim-cone', label: 'Cone', iconName: 'Cone', command: 'cad:add-cone' },
        { id: 'prim-torus', label: 'Torus', iconName: 'Torus', command: 'cad:add-torus' },
        { id: 'prim-wedge', label: 'Wedge', iconName: 'Triangle', command: 'cad:add-wedge' },
      ],
    },
    {
      id: 'cad-transform',
      title: 'Transform',
      actions: [
        { id: 'tr-select', label: 'Select', iconName: 'MousePointer2', shortcut: 'Q', command: 'transform:select' },
        { id: 'tr-move', label: 'Move', iconName: 'Move', shortcut: 'G', command: 'transform:translate' },
        { id: 'tr-rotate', label: 'Rotate', iconName: 'Rotate3D', shortcut: 'E', command: 'transform:rotate' },
        { id: 'tr-scale', label: 'Scale', iconName: 'Maximize2', shortcut: 'S', command: 'transform:scale' },
      ],
    },
    {
      id: 'cad-edit',
      title: 'Modify',
      actions: [
        { id: 'ed-dup', label: 'Duplicate', iconName: 'Copy', shortcut: 'Ctrl+D', command: 'edit:duplicate' },
        { id: 'ed-hide', label: 'Hide', iconName: 'EyeOff', command: 'edit:hide' },
        { id: 'ed-show', label: 'Show', iconName: 'Eye', command: 'edit:show' },
        { id: 'ed-del', label: 'Delete', iconName: 'Trash2', shortcut: 'Del', command: 'edit:delete' },
      ],
    },
    {
      id: 'cad-camera',
      title: 'Orientation',
      actions: [
        { id: 'cam-fit', label: 'Fit All', iconName: 'Scan', shortcut: 'F', command: 'cam:fit' },
        { id: 'cam-iso', label: 'Iso', iconName: 'Compass', command: 'cam:iso' },
        { id: 'cam-front', label: 'Front', iconName: 'Square', command: 'cam:front' },
        { id: 'cam-back', label: 'Back', iconName: 'Square', command: 'cam:back' },
        { id: 'cam-top', label: 'Top', iconName: 'AlignStartHorizontal', command: 'cam:top' },
        { id: 'cam-bottom', label: 'Bottom', iconName: 'AlignStartHorizontal', command: 'cam:bottom' },
        { id: 'cam-left', label: 'Left', iconName: 'AlignStartVertical', command: 'cam:left' },
        { id: 'cam-right', label: 'Right', iconName: 'AlignStartVertical', command: 'cam:right' },
      ],
    },
    {
      id: 'cad-display',
      title: 'Display',
      actions: [
        { id: 'solid', label: 'Shaded', iconName: 'Box', command: 'view:solid' },
        { id: 'edges', label: 'Edges', iconName: 'Hexagon', command: 'view:edges' },
        { id: 'wire', label: 'Wireframe', iconName: 'Grid3X3', command: 'view:wireframe' },
        { id: 'dims', label: 'Dims', iconName: 'Ruler', command: 'toggle:dims' },
        { id: 'section', label: 'Section', iconName: 'Scissors', command: 'view:toggle-section' },
      ],
    },
    {
      id: 'cad-model',
      title: 'Reference',
      actions: [
        { id: 'mdl-turbine', label: 'Turbine', iconName: 'Fan', command: 'model:turbine' },
        { id: 'mdl-gearbox', label: 'Gearbox', iconName: 'Cog', command: 'model:gearbox' },
        { id: 'mdl-bracket', label: 'Bracket', iconName: 'Triangle', command: 'model:bracket' },
        { id: 'mdl-manifold', label: 'Manifold', iconName: 'Cpu', command: 'model:manifold' },
      ],
    },
  ],
  sketch: [
    {
      id: 'sk-draw',
      title: 'Draw',
      actions: [
        { id: 'sk-select', label: 'Select', iconName: 'MousePointer2', command: 'sketch:select' },
        { id: 'sk-line', label: 'Line', iconName: 'Minus', command: 'sketch:line', primary: true },
        { id: 'sk-rect', label: 'Rectangle', iconName: 'Square', command: 'sketch:rect' },
        { id: 'sk-circle', label: 'Circle', iconName: 'Circle', command: 'sketch:circle' },
      ],
    },
    {
      id: 'sk-constrain',
      title: 'Constraints',
      actions: [
        { id: 'sk-dim', label: 'Dimension', iconName: 'Ruler', command: 'sketch:dimension' },
        { id: 'sk-snap', label: 'Grid Snap', iconName: 'Magnet', command: 'toggle:grid-snap' },
        { id: 'sk-clear', label: 'Clear Sketch', iconName: 'Trash2', command: 'sketch:clear' },
      ],
    },
    {
      id: 'sk-doc',
      title: 'Finish',
      actions: [
        { id: 'sk-save', label: 'Save Sketch', iconName: 'Save', command: 'project:save' },
        { id: 'sk-to-cad', label: 'To 3D CAD', iconName: 'ArrowRight', command: 'nav:cad' },
      ],
    },
  ],
  modeling: [
    {
      id: 'mod-parametric',
      title: 'Features',
      actions: [
        { id: 'mp-sketch', label: 'New Sketch', iconName: 'PenTool', command: 'param:new-sketch', primary: true },
        { id: 'mp-extrude', label: 'Extrude', iconName: 'Box', command: 'param:extrude' },
        { id: 'mp-revolve', label: 'Revolve', iconName: 'RotateCw', command: 'param:revolve' },
        { id: 'mp-pocket', label: 'Pocket', iconName: 'Scissors', command: 'param:pocket' },
        { id: 'mp-hole', label: 'Hole', iconName: 'CircleDot', command: 'param:hole' },
        { id: 'mp-loft', label: 'Loft', iconName: 'Waves', command: 'param:loft' },
        { id: 'mp-sweep', label: 'Sweep', iconName: 'Spline', command: 'param:sweep' },
        { id: 'mp-pattern', label: 'Pattern', iconName: 'LayoutGrid', command: 'param:pattern' },
        { id: 'mp-bool', label: 'Boolean', iconName: 'Layers', command: 'param:boolean' },
        { id: 'mp-mod', label: 'Fillet / Shell', iconName: 'Sliders', command: 'param:modify' },
      ],
    },
    {
      id: 'mod-primitives',
      title: 'Create Solid',
      actions: [
        { id: 'm-block', label: 'Block', iconName: 'Box', command: 'cad:add-block' },
        { id: 'm-cylinder', label: 'Cylinder', iconName: 'Cylinder', command: 'cad:add-cylinder' },
        { id: 'm-sphere', label: 'Sphere', iconName: 'Globe', command: 'cad:add-sphere' },
        { id: 'm-cone', label: 'Cone', iconName: 'Cone', command: 'cad:add-cone' },
        { id: 'm-torus', label: 'Torus', iconName: 'Torus', command: 'cad:add-torus' },
        { id: 'm-wedge', label: 'Wedge', iconName: 'Triangle', command: 'cad:add-wedge' },
      ],
    },
    {
      id: 'mod-transform',
      title: 'Transform',
      actions: [
        { id: 'm-sel', label: 'Select', iconName: 'MousePointer2', command: 'transform:select' },
        { id: 'm-move', label: 'Move', iconName: 'Move', command: 'transform:translate' },
        { id: 'm-rot', label: 'Rotate', iconName: 'Rotate3D', command: 'transform:rotate' },
        { id: 'm-scale', label: 'Scale', iconName: 'Maximize2', command: 'transform:scale' },
      ],
    },
    {
      id: 'mod-edit',
      title: 'Edit',
      actions: [
        { id: 'm-dup', label: 'Duplicate', iconName: 'Copy', command: 'edit:duplicate' },
        { id: 'm-del', label: 'Delete', iconName: 'Trash2', command: 'edit:delete' },
        { id: 'm-undo', label: 'Undo', iconName: 'Undo2', command: 'history:undo' },
        { id: 'm-redo', label: 'Redo', iconName: 'Redo2', command: 'history:redo' },
        { id: 'm-save', label: 'Save', iconName: 'Save', command: 'project:save' },
      ],
    },
    {
      id: 'mod-view',
      title: 'View',
      actions: [
        { id: 'm-fit', label: 'Fit All', iconName: 'Scan', command: 'cam:fit' },
        { id: 'mod-edges', label: 'Edges', iconName: 'Hexagon', command: 'view:edges' },
        { id: 'mod-grid', label: 'Grid', iconName: 'Grid3X3', command: 'toggle:grid' },
        { id: 'mod-origin', label: 'Axes', iconName: 'Move3D', command: 'toggle:origin' },
      ],
    },
  ],
  surface: [
    {
      id: 'surf-tools',
      title: 'Surface Tools',
      actions: [
        { id: 'surf-loft', label: 'Loft Profiles', iconName: 'Waves', command: 'param:loft', primary: true },
        { id: 'surf-sweep', label: 'Sweep', iconName: 'Spline', command: 'param:sweep' },
        { id: 'surf-trim', label: 'Section Cut', iconName: 'Scissors', command: 'view:toggle-section' },
      ],
    },
    {
      id: 'surf-analysis',
      title: 'Analysis',
      actions: [
        { id: 'surf-edges', label: 'Continuity Edges', iconName: 'Hexagon', command: 'view:edges' },
        { id: 'surf-solid', label: 'Reflective Shade', iconName: 'Sun', command: 'view:solid' },
        { id: 'surf-wire', label: 'Iso-Curves', iconName: 'Grid3X3', command: 'view:wireframe' },
      ],
    },
  ],
  assembly: [
    {
      id: 'asm-structure',
      title: 'Structure',
      actions: [
        { id: 'asm-insert', label: 'Insert Part', iconName: 'Plus', command: 'feature:add-component', primary: true },
        { id: 'asm-explode', label: 'Explode View', iconName: 'Expand', command: 'view:toggle-explode' },
        { id: 'asm-collapse', label: 'Reset Pose', iconName: 'Minimize2', command: 'view:reset-explode' },
      ],
    },
    {
      id: 'asm-camera',
      title: 'Inspect',
      actions: [
        { id: 'asm-iso', label: 'Isometric', iconName: 'Compass', command: 'cam:iso' },
        { id: 'asm-section', label: 'Cross Section', iconName: 'Scissors', command: 'view:toggle-section' },
        { id: 'asm-save', label: 'Save', iconName: 'Save', command: 'project:save' },
      ],
    },
  ],
  drafting: [
    {
      id: 'dr-views',
      title: 'Sheet Document',
      actions: [
        { id: 'dr-save', label: 'Save Sheet', iconName: 'Save', shortcut: 'Ctrl+S', command: 'project:save', primary: true },
        { id: 'dr-save-as', label: 'Save As', iconName: 'FilePlus2', shortcut: 'Ctrl+Shift+S', command: 'open:save-as' },
        { id: 'dr-open-cad', label: 'Open 3D', iconName: 'Box', command: 'nav:cad' },
      ],
    },
    {
      id: 'dr-related',
      title: 'Related Workspaces',
      actions: [
        { id: 'dr-open-asm', label: 'Assembly', iconName: 'Layers', command: 'nav:assembly' },
        { id: 'dr-export', label: 'Export Backup', iconName: 'Download', command: 'storage:export' },
      ],
    },
  ],
  cam: [
    {
      id: 'cam-ops',
      title: 'Operations',
      actions: [
        { id: 'cam-rough', label: 'Adaptive Clear', iconName: 'Layers', command: 'cam:add-rough', primary: true },
        { id: 'cam-finish', label: 'Contour Finish', iconName: 'Spline', command: 'cam:add-finish' },
        { id: 'cam-drill', label: 'Drill Cycle', iconName: 'CircleDot', command: 'cam:add-drill' },
      ],
    },
    {
      id: 'cam-post',
      title: 'Output',
      actions: [
        { id: 'cam-machines', label: 'Machine Hub', iconName: 'Server', command: 'nav:machine-hub' },
        { id: 'cam-save', label: 'Save Setup', iconName: 'Save', command: 'project:save' },
      ],
    },
  ],
  cae: [
    {
      id: 'cae-study',
      title: 'Simulation',
      actions: [
        { id: 'cae-stress', label: 'Stress Field', iconName: 'Activity', command: 'view:stress', primary: true },
        { id: 'cae-mesh', label: 'Mesh Overlay', iconName: 'Grid3X3', command: 'view:wireframe' },
        { id: 'cae-solid', label: 'Nominal Model', iconName: 'Box', command: 'view:solid' },
      ],
    },
    {
      id: 'cae-view',
      title: 'Results',
      actions: [
        { id: 'cae-section', label: 'Slice Plane', iconName: 'Scissors', command: 'view:toggle-section' },
        { id: 'cae-iso', label: 'Reset View', iconName: 'Compass', command: 'cam:iso' },
        { id: 'cae-save', label: 'Save Study', iconName: 'Save', command: 'project:save' },
      ],
    },
  ],
  'machine-hub': [
    {
      id: 'mh-manage',
      title: 'Fleet',
      actions: [
        { id: 'mh-cam', label: 'Open CAM', iconName: 'Layers', command: 'nav:cam', primary: true },
        { id: 'mh-settings', label: 'Preferences', iconName: 'Sliders', command: 'nav:settings' },
      ],
    },
  ],
  'ai-assistant': [
    {
      id: 'ai-actions',
      title: 'Engineering Context',
      actions: [
        { id: 'ai-clear', label: 'Clear Thread', iconName: 'Trash2', command: 'ai:clear', primary: true },
        { id: 'ai-cad', label: 'Return to CAD', iconName: 'Box', command: 'nav:cad' },
      ],
    },
  ],
  settings: [
    {
      id: 'set-actions',
      title: 'Configuration',
      actions: [
        { id: 'set-export', label: 'Export JSON', iconName: 'Download', command: 'storage:export', primary: true },
        { id: 'set-reset', label: 'Reset Defaults', iconName: 'RotateCcw', command: 'storage:reset-demo' },
      ],
    },
  ],
};
