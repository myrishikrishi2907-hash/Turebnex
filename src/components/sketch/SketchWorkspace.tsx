import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Box,
  Circle,
  Copy,
  CornerUpRight,
  FlipHorizontal2,
  Hexagon,
  Layers,
  Magnet,
  Minus,
  MousePointer2,
  Move,
  PenTool,
  Plus,
  Redo2,
  RotateCw,
  Ruler,
  Scissors,
  Spline,
  Square,
  Trash2,
  Undo2,
  Waypoints,
} from 'lucide-react';
import {
  catmullRomSample,
  chamferTwoLines,
  computeEntityLabel,
  createCustomPlane,
  createStandardPlane,
  diagnoseSketchProfiles,
  distanceToEntity,
  entityToClosedLoop,
  extendLineEntity,
  extractClosedProfiles,
  filletTwoLines,
  findSnapPoint,
  mirrorEntityAcrossAxis,
  offsetSketchEntity,
  rotateEntity,
  sampleArcPoints,
  translateEntity,
  trimLineEntity,
  type SnapResult,
} from '../../cad/sketchGeometry';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type {
  ParametricSketchEntity,
  SketchConstraint,
  SketchConstraintKind,
  SketchFeature,
  SketchToolMode,
  Vec2,
} from '../../types/parametric';

const DRAW_TOOLS: { id: SketchToolMode; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'select', label: 'Select', icon: MousePointer2 },
  { id: 'line', label: 'Line', icon: Minus },
  { id: 'rect', label: 'Rect', icon: Square },
  { id: 'circle', label: 'Circle', icon: Circle },
  { id: 'arc', label: 'Arc', icon: CornerUpRight },
  { id: 'arc3pt', label: '3Pt Arc', icon: Waypoints },
  { id: 'polygon', label: 'Polygon', icon: Hexagon },
  { id: 'polyline', label: 'Polyline', icon: PenTool },
  { id: 'spline', label: 'Spline', icon: Spline },
  { id: 'ellipse', label: 'Ellipse', icon: Circle },
  { id: 'slot', label: 'Slot', icon: Minus },
  { id: 'centerline', label: 'CL', icon: Minus },
];

const EDIT_TOOLS: { id: SketchToolMode; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'trim', label: 'Trim', icon: Scissors },
  { id: 'extend', label: 'Extend', icon: ArrowRight },
  { id: 'offset', label: 'Offset', icon: Layers },
  { id: 'mirror', label: 'Mirror', icon: FlipHorizontal2 },
  { id: 'fillet', label: 'Fillet', icon: CornerUpRight },
  { id: 'chamfer', label: 'Chamfer', icon: Ruler },
  { id: 'move', label: 'Move', icon: Move },
  { id: 'rotate', label: 'Rotate', icon: RotateCw },
  { id: 'copy', label: 'Copy', icon: Copy },
  { id: 'delete', label: 'Delete', icon: Trash2 },
];

const CONSTRAINTS_LIST: {
  id: SketchConstraintKind;
  label: string;
  needsTwo?: boolean;
  needsValue?: boolean;
  defaultValue?: number;
  unit?: string;
}[] = [
  { id: 'horizontal', label: 'H', },
  { id: 'vertical', label: 'V' },
  { id: 'coincident', label: 'Coinc', needsTwo: true },
  { id: 'parallel', label: '∥', needsTwo: true },
  { id: 'perpendicular', label: '⊥', needsTwo: true },
  { id: 'tangent', label: 'Tan', needsTwo: true },
  { id: 'equal', label: '=', needsTwo: true },
  { id: 'concentric', label: '◎', needsTwo: true },
  { id: 'symmetric', label: 'Sym', needsTwo: true },
  { id: 'fixed', label: 'Fix' },
  { id: 'distance', label: 'Dist', needsValue: true, defaultValue: 100, unit: 'mm' },
  { id: 'radius', label: 'Rad', needsValue: true, defaultValue: 30, unit: 'mm' },
  { id: 'diameter', label: 'Dia', needsValue: true, defaultValue: 60, unit: 'mm' },
  { id: 'angle', label: 'Ang', needsValue: true, defaultValue: 45, unit: '°' },
];

export const SketchWorkspace: React.FC = () => {
  const gridSnap = useWorkspaceStore((s) => s.preferences.gridSnap);
  const gridSizeMm = useWorkspaceStore((s) => s.preferences.gridSizeMm);
  const updatePreferences = useWorkspaceStore((s) => s.updatePreferences);
  const setCursorCoords = useWorkspaceStore((s) => s.setCursorCoords);
  const setActiveModule = useWorkspaceStore((s) => s.setActiveModule);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const undo = useWorkspaceStore((s) => s.undo);
  const redo = useWorkspaceStore((s) => s.redo);
  const project = useWorkspaceStore(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );

  const activeSketchId = useParametricStore((s) => s.activeSketchId);
  const createSketch = useParametricStore((s) => s.createSketch);
  const openSketch = useParametricStore((s) => s.openSketch);
  const finishSketch = useParametricStore((s) => s.finishSketch);
  const updateSketchPlane = useParametricStore((s) => s.updateSketchPlane);
  const updateSketchContent = useParametricStore((s) => s.updateSketchContent);
  const addFeature = useParametricStore((s) => s.addFeature);
  const openFeatureDialog = useParametricStore((s) => s.openFeatureDialog);
  const selectedFace = useParametricStore((s) => s.selectedFace);
  const triggerCameraPreset = useWorkspaceStore((s) => s.triggerCameraPreset);

  const sketches = useMemo(
    () => (project.parametricFeatures ?? []).filter((f): f is SketchFeature => f.kind === 'sketch'),
    [project.parametricFeatures],
  );

  const activeSketch: SketchFeature | null = useMemo(() => {
    if (activeSketchId) {
      const hit = sketches.find((s) => s.id === activeSketchId);
      if (hit) return hit;
    }
    return sketches[sketches.length - 1] ?? null;
  }, [sketches, activeSketchId]);

  const [tool, setTool] = useState<SketchToolMode>('rect');
  const [constructionMode, setConstructionMode] = useState(false);
  const [polygonSides, setPolygonSides] = useState(6);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editValue, setEditValue] = useState(10);
  const [constraintValue, setConstraintValue] = useState<string>('100');
  const [pendingConstraint, setPendingConstraint] = useState<SketchConstraintKind | null>(null);
  const [customOffset, setCustomOffset] = useState(40);
  const [customTiltX, setCustomTiltX] = useState(0);
  const [customTiltY, setCustomTiltY] = useState(0);
  const [showCustomPlane, setShowCustomPlane] = useState(false);
  const [coordX, setCoordX] = useState('');
  const [coordY, setCoordY] = useState('');
  const [quickDepthMm, setQuickDepthMm] = useState(50);

  // Multi-click drafting state
  const [draft, setDraft] = useState<ParametricSketchEntity | null>(null);
  const [multiPts, setMultiPts] = useState<Vec2[]>([]);
  const [moveAnchor, setMoveAnchor] = useState<Vec2 | null>(null);
  const [hoverSnap, setHoverSnap] = useState<SnapResult>({ point: [0, 0], kind: 'none' });

  // Pan & zoom state (mm viewport)
  const [viewCenter, setViewCenter] = useState<Vec2>([0, 0]);
  const [zoom, setZoom] = useState(1.0); // 1.0 => 320mm half-width
  const panDragRef = useRef<{ startClient: Vec2; startCenter: Vec2 } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // Auto-create an initial XY sketch only if the user enters Sketch workspace with none
  useEffect(() => {
    if (sketches.length === 0 && activeSketchId === null) {
      createSketch(createStandardPlane('XY', 0), 'Sketch001');
    }
  }, [sketches.length, activeSketchId, createSketch]);

  const entities = activeSketch?.entities ?? [];
  const constraints = activeSketch?.constraints ?? [];
  const solveSummary = activeSketch?.solveSummary;
  const closedProfiles = useMemo(() => extractClosedProfiles(entities, 24), [entities]);

  const commit = (nextEntities: ParametricSketchEntity[], nextConstraints = constraints) => {
    if (!activeSketch) return;
    updateSketchContent(activeSketch.id, nextEntities, nextConstraints, true);
  };

  const clientToSketchMm = (clientX: number, clientY: number): Vec2 => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const rect = svg.getBoundingClientRect();
    const halfW = 300 / zoom;
    const aspect = rect.height / Math.max(1, rect.width);
    const halfH = halfW * aspect;
    const nx = (clientX - rect.left) / Math.max(1, rect.width);
    const ny = (clientY - rect.top) / Math.max(1, rect.height);
    // +Y upward in sketch math (invert SVG Y)
    const x = viewCenter[0] + (nx - 0.5) * 2 * halfW;
    const y = viewCenter[1] - (ny - 0.5) * 2 * halfH;
    return [x, y];
  };

  const findHitEntity = (pt: Vec2): ParametricSketchEntity | null => {
    let best: ParametricSketchEntity | null = null;
    let bestDist = 10 / zoom;
    for (const ent of entities) {
      const d = distanceToEntity(pt, ent);
      if (d < bestDist) {
        bestDist = d;
        best = ent;
      }
    }
    return best;
  };

  const applyConstraint = (kind: SketchConstraintKind, overrideValue?: number) => {
    if (!activeSketch) return;
    const def = CONSTRAINTS_LIST.find((c) => c.id === kind);
    if (!def) return;

    if (selectedIds.length === 0) {
      pushToast(`Select ${def.needsTwo ? 'two entities' : 'an entity'} first to apply ${def.label}.`, 'info');
      return;
    }
    if (def.needsTwo && selectedIds.length < 2) {
      pushToast(`${kind} requires 2 selected entities (Shift-click).`, 'info');
      return;
    }
    if (def.needsValue && overrideValue === undefined) {
      setPendingConstraint(kind);
      const first = entities.find((e) => e.id === selectedIds[0]);
      if (first) {
        const len = Math.hypot(first.x2 - first.x1, first.y2 - first.y1);
        const suggested =
          kind === 'diameter'
            ? Math.round(len * 2)
            : kind === 'radius'
              ? Math.round(len)
              : kind === 'distance' && first.kind === 'rect'
                ? Math.round(Math.abs(first.x2 - first.x1))
                : kind === 'angle'
                  ? 45
                  : Math.round(len);
        setConstraintValue(String(suggested || def.defaultValue || 50));
      }
      return;
    }

    const nextC: SketchConstraint = {
      id: `cst-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      kind,
      entityIds: def.needsTwo ? selectedIds.slice(0, 2) : [selectedIds[0]],
      value: overrideValue,
      axisRef: kind === 'symmetric' ? 'Y' : undefined,
    };

    const nextEntities =
      kind === 'fixed'
        ? entities.map((e) => (e.id === selectedIds[0] ? { ...e, fixed: true } : e))
        : entities;

    commit(nextEntities, [...constraints, nextC]);
    setPendingConstraint(null);
    pushToast(`Applied ${kind} constraint.`, 'success');
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) return;
    const setIds = new Set(selectedIds);
    const nextEnts = entities.filter((e) => !setIds.has(e.id));
    const nextCsts = constraints.filter((c) => c.entityIds.every((id) => !setIds.has(id)));
    commit(nextEnts, nextCsts);
    setSelectedIds([]);
  };

  const handleCoordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const x = parseFloat(coordX);
    const y = parseFloat(coordY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (tool === 'polyline' || tool === 'spline' || tool === 'arc3pt' || tool === 'arc') {
      setMultiPts((prev) => [...prev, [x, y]]);
    } else if (draft) {
      const next = { ...draft, x2: x, y2: y };
      next.label = computeEntityLabel(next);
      commit([...entities, next]);
      setDraft(null);
    } else {
      setDraft({
        id: `sk-${Date.now()}`,
        kind: tool === 'select' || tool === 'dimension' ? 'line' : (tool as ParametricSketchEntity['kind']),
        construction: constructionMode || tool === 'centerline',
        x1: x,
        y1: y,
        x2: x,
        y2: y,
        sides: polygonSides,
      });
    }
    setCoordX('');
    setCoordY('');
  };

  const finalizeMultiPoints = () => {
    if (multiPts.length < 2) {
      setMultiPts([]);
      return;
    }
    const kind = tool === 'spline' ? 'spline' : 'polyline';
    const ent: ParametricSketchEntity = {
      id: `sk-${Date.now()}`,
      kind,
      construction: constructionMode,
      x1: multiPts[0][0],
      y1: multiPts[0][1],
      x2: multiPts[multiPts.length - 1][0],
      y2: multiPts[multiPts.length - 1][1],
      points: multiPts,
    };
    ent.label = computeEntityLabel(ent);
    commit([...entities, ent]);
    setMultiPts([]);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || e.button === 2 || e.altKey) {
      panDragRef.current = {
        startClient: [e.clientX, e.clientY],
        startCenter: viewCenter,
      };
      return;
    }
    const raw = clientToSketchMm(e.clientX, e.clientY);
    const snap = findSnapPoint(raw, entities, gridSnap, gridSizeMm, 9 / zoom);
    const [x, y] = snap.point;

    // Selection & Editing tools
    if (tool === 'select' || tool === 'dimension') {
      const hit = findHitEntity(raw);
      if (hit) {
        setSelectedIds((prev) => {
          if (e.shiftKey || e.ctrlKey || e.metaKey) {
            return prev.includes(hit.id) ? prev.filter((id) => id !== hit.id) : [...prev, hit.id];
          }
          return [hit.id];
        });
      } else {
        setSelectedIds([]);
      }
      return;
    }

    if (tool === 'delete') {
      const hit = findHitEntity(raw);
      if (hit) {
        const nextEnts = entities.filter((ent) => ent.id !== hit.id);
        const nextCsts = constraints.filter((c) => !c.entityIds.includes(hit.id));
        commit(nextEnts, nextCsts);
        pushToast('Removed sketch entity.');
      }
      return;
    }

    if (tool === 'trim') {
      const hit = findHitEntity(raw);
      if (hit) {
        const trimmed = trimLineEntity(hit, entities, raw);
        if (trimmed) {
          commit(entities.map((ent) => (ent.id === hit.id ? trimmed : ent)));
          pushToast('Line trimmed to intersection.', 'success');
        } else {
          pushToast('Trim requires a line intersecting another line.', 'info');
        }
      }
      return;
    }

    if (tool === 'extend') {
      const hit = findHitEntity(raw);
      if (hit) {
        const extended = extendLineEntity(hit, entities, raw);
        if (extended) {
          commit(entities.map((ent) => (ent.id === hit.id ? extended : ent)));
          pushToast('Line extended to boundary.', 'success');
        } else {
          pushToast('No intersecting boundary line found ahead.', 'info');
        }
      }
      return;
    }

    if (tool === 'offset') {
      const hit = findHitEntity(raw);
      if (hit) {
        const off = offsetSketchEntity(hit, editValue || 10);
        commit([...entities, off]);
        pushToast(`Offset created (${editValue || 10} mm).`, 'success');
      }
      return;
    }

    if (tool === 'mirror') {
      const hit = findHitEntity(raw);
      if (hit) {
        const mirrored = mirrorEntityAcrossAxis(hit, 'Y');
        commit([...entities, mirrored]);
        pushToast('Entity mirrored across Y axis.', 'success');
      }
      return;
    }

    if (tool === 'copy') {
      const hit = findHitEntity(raw);
      if (hit) {
        const dup = translateEntity(
          { ...hit, id: `sk-${Date.now()}` },
          editValue || 20,
          editValue || 20,
        );
        commit([...entities, dup]);
        pushToast('Entity copied.', 'success');
      }
      return;
    }

    if (tool === 'rotate') {
      const hit = findHitEntity(raw);
      if (hit) {
        const rotated = rotateEntity(hit, [hit.x1, hit.y1], editValue || 45);
        commit(entities.map((ent) => (ent.id === hit.id ? rotated : ent)));
        pushToast(`Rotated ${editValue || 45}°.`, 'success');
      }
      return;
    }

    if (tool === 'move') {
      if (!moveAnchor) {
        const hit = findHitEntity(raw);
        if (hit) {
          setSelectedIds([hit.id]);
          setMoveAnchor([x, y]);
          pushToast('Click destination point to move.', 'info');
        }
      } else {
        const dx = x - moveAnchor[0];
        const dy = y - moveAnchor[1];
        commit(
          entities.map((ent) =>
            selectedIds.includes(ent.id) ? translateEntity(ent, dx, dy) : ent,
          ),
        );
        setMoveAnchor(null);
      }
      return;
    }

    if (tool === 'fillet' || tool === 'chamfer') {
      const hit = findHitEntity(raw);
      if (!hit || hit.kind !== 'line') {
        pushToast(`Select two intersecting lines for ${tool}.`, 'info');
        return;
      }
      if (selectedIds.length === 0 || selectedIds[0] === hit.id) {
        setSelectedIds([hit.id]);
        pushToast(`Now click the second line to ${tool}.`, 'info');
        return;
      }
      const first = entities.find((ent) => ent.id === selectedIds[0]);
      if (first) {
        const res =
          tool === 'fillet'
            ? filletTwoLines(first, hit, editValue || 10)
            : chamferTwoLines(first, hit, editValue || 10);
        if (res) {
          const third = tool === 'fillet' ? (res as { arc: ParametricSketchEntity }).arc : (res as { chamferLine: ParametricSketchEntity }).chamferLine;
          const next = entities
            .map((ent) => (ent.id === first.id ? res.a : ent.id === hit.id ? res.b : ent))
            .concat(third);
          commit(next);
          setSelectedIds([]);
          pushToast(`Applied ${editValue || 10} mm ${tool}.`, 'success');
        } else {
          pushToast('Lines must intersect to apply corner fillet/chamfer.', 'warning');
        }
      }
      return;
    }

    // Multi-click drawing tools
    if (tool === 'polyline' || tool === 'spline') {
      setMultiPts((prev) => [...prev, [x, y]]);
      return;
    }

    if (tool === 'arc' || tool === 'arc3pt') {
      if (multiPts.length < 2) {
        setMultiPts((prev) => [...prev, [x, y]]);
      } else {
        const ent: ParametricSketchEntity = {
          id: `sk-${Date.now()}`,
          kind: tool,
          construction: constructionMode,
          x1: multiPts[0][0],
          y1: multiPts[0][1],
          x2: multiPts[1][0],
          y2: multiPts[1][1],
          x3: x,
          y3: y,
        };
        ent.label = computeEntityLabel(ent);
        commit([...entities, ent]);
        setMultiPts([]);
      }
      return;
    }

    // Drag-to-draw primitives
    const kind: ParametricSketchEntity['kind'] =
      tool === 'rect'
        ? 'rect'
        : tool === 'circle'
          ? 'circle'
          : tool === 'ellipse'
            ? 'ellipse'
            : tool === 'polygon'
              ? 'polygon'
              : tool === 'slot'
                ? 'slot'
                : tool === 'centerline'
                  ? 'centerline'
                  : 'line';

    setDraft({
      id: `sk-${Date.now()}`,
      kind,
      construction: constructionMode || kind === 'centerline',
      x1: x,
      y1: y,
      x2: x,
      y2: y,
      sides: kind === 'polygon' ? polygonSides : undefined,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (panDragRef.current) {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const halfW = 300 / zoom;
      const scale = (2 * halfW) / Math.max(1, rect.width);
      const dx = (e.clientX - panDragRef.current.startClient[0]) * scale;
      const dy = (e.clientY - panDragRef.current.startClient[1]) * scale;
      setViewCenter([
        panDragRef.current.startCenter[0] - dx,
        panDragRef.current.startCenter[1] + dy,
      ]);
      return;
    }

    const raw = clientToSketchMm(e.clientX, e.clientY);
    const snap = findSnapPoint(raw, entities, gridSnap, gridSizeMm, 9 / zoom);
    setHoverSnap(snap);
    setCursorCoords([snap.point[0], snap.point[1], activeSketch?.plane.origin[2] ?? 0]);

    if (draft) {
      setDraft({ ...draft, x2: snap.point[0], y2: snap.point[1] });
    }
  };

  const handlePointerUp = () => {
    panDragRef.current = null;
    if (!draft) return;
    const dist = Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1);
    if (dist >= 4) {
      const completed: ParametricSketchEntity = {
        ...draft,
        label: computeEntityLabel(draft),
      };
      commit([...entities, completed]);
      setSelectedIds([completed.id]);
    }
    setDraft(null);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.88 : 1.14;
    setZoom((z) => Math.max(0.25, Math.min(8, z * factor)));
  };

  const loadPreset = (preset: 'box' | 'circle' | 'hollow-plate' | 'revolve-ring' | 'loft-top') => {
    if (!activeSketch) return;
    const t = Date.now();
    if (preset === 'box') {
      const rect: ParametricSketchEntity = {
        id: `sk-${t}`,
        kind: 'rect',
        x1: -60,
        y1: -40,
        x2: 60,
        y2: 40,
        label: '120 × 80',
      };
      commit([rect], []);
    } else if (preset === 'circle') {
      const circ: ParametricSketchEntity = {
        id: `sk-${t}`,
        kind: 'circle',
        x1: 0,
        y1: 0,
        x2: 45,
        y2: 0,
        label: 'Ø90',
      };
      commit([circ], []);
    } else if (preset === 'hollow-plate') {
      const rect: ParametricSketchEntity = {
        id: `sk-${t}-r`,
        kind: 'rect',
        x1: -70,
        y1: -50,
        x2: 70,
        y2: 50,
        label: '140 × 100',
      };
      const hole: ParametricSketchEntity = {
        id: `sk-${t}-c`,
        kind: 'circle',
        x1: 0,
        y1: 0,
        x2: 25,
        y2: 0,
        label: 'Ø50',
      };
      commit([rect, hole], []);
    } else if (preset === 'revolve-ring') {
      const circ: ParametricSketchEntity = {
        id: `sk-${t}-rv`,
        kind: 'circle',
        x1: 60,
        y1: 0,
        x2: 80,
        y2: 0,
        label: 'Ø40 @ R60',
      };
      commit([circ], []);
    } else if (preset === 'loft-top') {
      const sk = createSketch(createStandardPlane('XY', 80));
      const smallCircle: ParametricSketchEntity = {
        id: `sk-${t}-lt`,
        kind: 'circle',
        x1: 0,
        y1: 0,
        x2: 30,
        y2: 0,
        label: 'Ø60',
      };
      updateSketchContent(sk.id, [smallCircle], [], true);
      pushToast('Created offset XY +80mm sketch for Loft.', 'success');
    }
  };

  // Dynamic SVG viewBox (with +Y pointing up via transform="scale(1,-1)" on geometry layer)
  const halfW = 300 / zoom;
  const halfH = 190 / zoom;
  const vb = `${viewCenter[0] - halfW} ${-viewCenter[1] - halfH} ${halfW * 2} ${halfH * 2}`;

  const renderEntity = (ent: ParametricSketchEntity, isDraft = false) => {
    const isSel = selectedIds.includes(ent.id);
    const stroke = isDraft
      ? 'var(--tn-secondary)'
      : isSel
        ? '#facc15'
        : ent.construction || ent.kind === 'centerline'
          ? 'var(--tn-text-subtle)'
          : 'var(--tn-highlight)';
    const dash =
      isDraft
        ? '6 4'
        : ent.kind === 'centerline'
          ? '10 4 2 4'
          : ent.construction
            ? '5 4'
            : undefined;
    const sw = (isSel ? 2.4 : 1.7) / zoom;

    const labelEl = ent.label ? (
      <text
        x={(ent.x1 + ent.x2) / 2}
        y={-(ent.kind === 'rect' ? Math.max(ent.y1, ent.y2) + 6 / zoom : (ent.y1 + ent.y2) / 2 + 7 / zoom)}
        textAnchor="middle"
        fontSize={10 / zoom}
        fill="var(--tn-text-muted)"
        fontFamily="JetBrains Mono, monospace"
        style={{ pointerEvents: 'none' }}
      >
        {ent.label}
      </text>
    ) : null;

    if (ent.kind === 'circle') {
      const r = Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1);
      return (
        <g key={ent.id}>
          <circle cx={ent.x1} cy={-ent.y1} r={r} fill="none" stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />
          <circle cx={ent.x1} cy={-ent.y1} r={2.5 / zoom} fill={stroke} />
          {labelEl}
        </g>
      );
    }

    if (ent.kind === 'ellipse') {
      const rx = Math.abs(ent.x2 - ent.x1);
      const ry = Math.abs(ent.y2 - ent.y1);
      return (
        <g key={ent.id}>
          <ellipse cx={ent.x1} cy={-ent.y1} rx={rx} ry={ry} fill="none" stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />
          <circle cx={ent.x1} cy={-ent.y1} r={2.5 / zoom} fill={stroke} />
          {labelEl}
        </g>
      );
    }

    if (ent.kind === 'rect') {
      const x = Math.min(ent.x1, ent.x2);
      const yMax = Math.max(ent.y1, ent.y2);
      const w = Math.abs(ent.x2 - ent.x1);
      const h = Math.abs(ent.y2 - ent.y1);
      return (
        <g key={ent.id}>
          <rect x={x} y={-yMax} width={w} height={h} fill="none" stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />
          {labelEl}
        </g>
      );
    }

    if (ent.kind === 'polygon' || ent.kind === 'slot') {
      const loop = entityToClosedLoop({ ...ent, construction: false }, 24);
      if (!loop) return null;
      const d = loop.map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${px} ${-py}`).join(' ') + ' Z';
      return (
        <g key={ent.id}>
          <path d={d} fill="none" stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />
          {labelEl}
        </g>
      );
    }

    if (ent.kind === 'arc' || ent.kind === 'arc3pt') {
      const pts = sampleArcPoints(ent, 24);
      const d = pts.map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${px} ${-py}`).join(' ');
      return (
        <g key={ent.id}>
          <path d={d} fill="none" stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />
          <circle cx={ent.x1} cy={-ent.y1} r={2.2 / zoom} fill={stroke} />
          <circle cx={ent.x2} cy={-ent.y2} r={2.2 / zoom} fill={stroke} />
          {labelEl}
        </g>
      );
    }

    if (ent.kind === 'polyline' || ent.kind === 'spline') {
      const rawPts = ent.kind === 'spline' ? catmullRomSample(ent.points ?? [], 10) : ent.points ?? [];
      if (rawPts.length < 2) return null;
      const d = rawPts.map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${px} ${-py}`).join(' ');
      return (
        <g key={ent.id}>
          <path d={d} fill="none" stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />
          {ent.points?.map(([px, py], idx) => (
            <circle key={idx} cx={px} cy={-py} r={2.2 / zoom} fill={stroke} />
          ))}
        </g>
      );
    }

    return (
      <g key={ent.id}>
        <line x1={ent.x1} y1={-ent.y1} x2={ent.x2} y2={-ent.y2} stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />
        <circle cx={ent.x1} cy={-ent.y1} r={2.5 / zoom} fill={stroke} />
        <circle cx={ent.x2} cy={-ent.y2} r={2.5 / zoom} fill={stroke} />
        {labelEl}
      </g>
    );
  };

  const statusColor =
    solveSummary?.status === 'fully-constrained'
      ? 'text-emerald-400'
      : solveSummary?.status === 'over-constrained'
        ? 'text-red-400'
        : 'text-amber-300';

  const statusText =
    solveSummary?.status === 'fully-constrained'
      ? 'Fully Constrained'
      : solveSummary?.status === 'over-constrained'
        ? `Over-Constrained (${solveSummary.redundantCount} conflict)`
        : `Under-Constrained (${solveSummary?.dof ?? 0} DOF)`;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--tn-viewport-bg)]">
      {/* Top Sketch Session Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--tn-border)] bg-[var(--tn-panel)] px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeSketch?.id ?? ''}
            onChange={(e) => openSketch(e.target.value)}
            aria-label="Active sketch"
            className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-xs font-semibold text-[var(--tn-text)]"
          >
            {sketches.map((sk) => (
              <option key={sk.id} value={sk.id}>
                {sk.name} ({sk.plane.label})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => createSketch(createStandardPlane('XY', 0))}
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
          >
            <Plus className="h-3 w-3" />
            <span>New Sketch</span>
          </button>

          {/* Plane selector */}
          <div className="flex items-center gap-0.5 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-0.5">
            {(['XY', 'XZ', 'YZ'] as const).map((pl) => (
              <button
                key={pl}
                type="button"
                onClick={() =>
                  activeSketch && updateSketchPlane(activeSketch.id, createStandardPlane(pl, 0))
                }
                className={`rounded px-1.5 py-0.5 text-[10px] font-mono-tech cursor-pointer ${
                  activeSketch?.plane.kind === pl
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                }`}
              >
                {pl}
              </button>
            ))}
            {selectedFace && (
              <button
                type="button"
                onClick={() =>
                  activeSketch &&
                  updateSketchPlane(activeSketch.id, {
                    kind: 'face',
                    label: `Face on ${selectedFace.bodyName}`,
                    origin: selectedFace.originMm,
                    normal: selectedFace.normal,
                    xAxis: selectedFace.xAxis,
                    yAxis: selectedFace.yAxis,
                    parentBodyId: selectedFace.bodyId,
                  })
                }
                className={`rounded px-1.5 py-0.5 text-[10px] cursor-pointer ${
                  activeSketch?.plane.kind === 'face'
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                }`}
                title="Attach sketch to selected 3D planar face"
              >
                Face
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCustomPlane((v) => !v)}
              className={`rounded px-1.5 py-0.5 text-[10px] cursor-pointer ${
                showCustomPlane || activeSketch?.plane.kind === 'custom'
                  ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                  : 'text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
              }`}
            >
              Custom
            </button>
          </div>

          <span className={`font-mono-tech text-[11px] font-semibold ${statusColor}`}>
            {statusText}
          </span>
          <span className="font-mono-tech text-[10px] text-[var(--tn-text-subtle)]">
            {closedProfiles.length} closed profile{closedProfiles.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={undo}
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--tn-border)] text-[var(--tn-text-muted)] hover:text-[var(--tn-text)] cursor-pointer"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--tn-border)] text-[var(--tn-text-muted)] hover:text-[var(--tn-text)] cursor-pointer"
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <label
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tn-border-strong)] bg-[var(--tn-panel-alt)] px-1.5 text-[10px] text-[var(--tn-text-subtle)]"
            title="Extrusion depth (mm) for Turn to 3D"
          >
            <span>Depth</span>
            <input
              type="number"
              min={0.5}
              step={5}
              value={quickDepthMm}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setQuickDepthMm(Number.isFinite(v) && v > 0 ? v : 1);
              }}
              aria-label="Turn to 3D extrusion depth in mm"
              className="w-12 bg-transparent text-right font-mono-tech text-[11px] font-medium text-[var(--tn-text)] outline-none"
            />
            <span>mm</span>
          </label>
          <button
            type="button"
            onClick={async () => {
              if (!activeSketch) {
                pushToast('Create a sketch first before turning it into 3D.', 'warning');
                return;
              }
              const diag = diagnoseSketchProfiles(activeSketch.entities, 48);
              if (!diag.valid) {
                pushToast(diag.reason, 'warning');
                return;
              }
              const depth = Math.max(0.5, Number.isFinite(quickDepthMm) ? quickDepthMm : 50);
              const allFeats = project.parametricFeatures ?? [];
              const extCount = allFeats.filter((f) => f.kind === 'extrude').length + 1;
              const featName = `Extrude${String(extCount).padStart(3, '0')}`;
              await addFeature({
                id: `ext-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                name: featName,
                kind: 'extrude',
                sketchId: activeSketch.id,
                depthMm: depth,
                reverse: false,
                symmetric: false,
                draftAngleDeg: 0,
                twistDeg: 0,
                operation: 'new-body',
                suppressed: false,
                createdAt: Date.now(),
              });
              finishSketch();
              pushToast(
                `${activeSketch.name} turned into 3D solid (${featName}, ${depth} mm).`,
                'success',
              );
            }}
            className="inline-flex h-7 items-center gap-1 rounded bg-[var(--tn-primary)] px-2.5 text-[11px] font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
            title="Immediately extrude this closed 2D sketch into a 3D solid"
          >
            <Box className="h-3.5 w-3.5" />
            <span>Turn to 3D</span>
          </button>
          <button
            type="button"
            onClick={() => {
              finishSketch();
              openFeatureDialog({ kind: 'extrude' });
            }}
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tn-border-strong)] bg-[var(--tn-panel-alt)] px-2 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
            title="Open full Extrude options dialog"
          >
            <span>Extrude</span>
          </button>
          <button
            type="button"
            onClick={() => {
              finishSketch();
              openFeatureDialog({ kind: 'revolve' });
            }}
            className="inline-flex h-7 items-center rounded border border-[var(--tn-border-strong)] bg-[var(--tn-panel-alt)] px-2 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
          >
            Revolve
          </button>
          <button
            type="button"
            onClick={() => {
              finishSketch();
              openFeatureDialog({ kind: 'pocket' });
            }}
            className="inline-flex h-7 items-center rounded border border-[var(--tn-border-strong)] bg-[var(--tn-panel-alt)] px-2 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
          >
            Pocket
          </button>
          <button
            type="button"
            onClick={() => {
              finishSketch();
              setActiveModule('cad');
            }}
            className="inline-flex h-7 items-center rounded border border-emerald-500/50 bg-emerald-600/20 px-2.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-600/30 cursor-pointer"
          >
            Finish Sketch
          </button>
        </div>
      </div>

      {/* Custom Plane popover row */}
      {showCustomPlane && activeSketch && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-[11px]">
          <span className="font-medium text-[var(--tn-text-subtle)]">Custom Plane:</span>
          <label className="flex items-center gap-1">
            <span>Offset (mm)</span>
            <input
              type="number"
              value={customOffset}
              onChange={(e) => setCustomOffset(parseFloat(e.target.value) || 0)}
              className="w-16 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 py-0.5 font-mono-tech text-[var(--tn-text)]"
            />
          </label>
          <label className="flex items-center gap-1">
            <span>Tilt X°</span>
            <input
              type="number"
              value={customTiltX}
              onChange={(e) => setCustomTiltX(parseFloat(e.target.value) || 0)}
              className="w-14 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 py-0.5 font-mono-tech text-[var(--tn-text)]"
            />
          </label>
          <label className="flex items-center gap-1">
            <span>Tilt Y°</span>
            <input
              type="number"
              value={customTiltY}
              onChange={(e) => setCustomTiltY(parseFloat(e.target.value) || 0)}
              className="w-14 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 py-0.5 font-mono-tech text-[var(--tn-text)]"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              updateSketchPlane(
                activeSketch.id,
                createCustomPlane(customOffset, customTiltX, customTiltY),
              );
              setShowCustomPlane(false);
            }}
            className="rounded bg-[var(--tn-primary)] px-2 py-0.5 text-[11px] font-medium text-[var(--tn-on-primary)] cursor-pointer"
          >
            Apply Plane
          </button>
        </div>
      )}

      {/* Draw + Edit + Constraint toolbars */}
      <div className="tn-no-scrollbar flex items-center gap-3 overflow-x-auto border-b border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1">
        {/* Draw */}
        <div className="flex items-center gap-0.5 shrink-0 border-r border-[var(--tn-border)] pr-2">
          {DRAW_TOOLS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTool(t.id);
                  setMultiPts([]);
                  setDraft(null);
                }}
                className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium cursor-pointer ${
                  tool === t.id
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)] border border-[var(--tn-border-strong)]'
                    : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] border border-transparent'
                }`}
                title={t.label}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">{t.label}</span>
              </button>
            );
          })}
          {tool === 'polygon' && (
            <input
              type="number"
              min={3}
              max={24}
              value={polygonSides}
              onChange={(e) => setPolygonSides(Math.max(3, parseInt(e.target.value, 10) || 6))}
              className="ml-1 w-11 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1 py-0.5 text-[11px] font-mono-tech text-[var(--tn-text)]"
              title="Polygon sides"
            />
          )}
          <button
            type="button"
            onClick={() => setConstructionMode((v) => !v)}
            className={`ml-1 rounded px-2 py-1 text-[10px] font-medium cursor-pointer ${
              constructionMode
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-[var(--tn-text-subtle)] border border-[var(--tn-border)]'
            }`}
            title="Toggle construction geometry mode"
          >
            Const
          </button>
        </div>

        {/* Edit */}
        <div className="flex items-center gap-0.5 shrink-0 border-r border-[var(--tn-border)] pr-2">
          {EDIT_TOOLS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTool(t.id);
                  setMoveAnchor(null);
                }}
                className={`inline-flex h-7 items-center gap-1 rounded px-1.5 text-[11px] cursor-pointer ${
                  tool === t.id
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)] border border-[var(--tn-border-strong)]'
                    : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] border border-transparent'
                }`}
                title={t.label}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden 2xl:inline">{t.label}</span>
              </button>
            );
          })}
          {(tool === 'offset' || tool === 'fillet' || tool === 'chamfer' || tool === 'rotate' || tool === 'copy') && (
            <input
              type="number"
              value={editValue}
              onChange={(e) => setEditValue(parseFloat(e.target.value) || 0)}
              className="ml-1 w-14 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 py-0.5 text-[11px] font-mono-tech text-[var(--tn-text)]"
              title="Edit parameter (mm or degrees)"
            />
          )}
        </div>

        {/* 14 Constraints */}
        <div className="flex items-center gap-0.5 shrink-0">
          <span className="mr-1 text-[10px] font-medium text-[var(--tn-text-subtle)]">Solve:</span>
          {CONSTRAINTS_LIST.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => applyConstraint(c.id)}
              className="h-6 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 text-[10px] font-mono-tech text-[var(--tn-text-muted)] hover:border-[var(--tn-highlight)] hover:text-[var(--tn-text)] cursor-pointer whitespace-nowrap"
              title={`Apply ${c.id} constraint`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Dimensional Constraint Inline Prompt */}
      {pendingConstraint && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            applyConstraint(pendingConstraint, parseFloat(constraintValue) || 50);
          }}
          className="flex items-center gap-2 border-b border-[var(--tn-border)] bg-[var(--tn-surface-active)] px-3 py-1.5 text-xs"
        >
          <span className="font-semibold text-[var(--tn-highlight)] capitalize">
            {pendingConstraint} Value:
          </span>
          <input
            type="number"
            autoFocus
            value={constraintValue}
            onChange={(e) => setConstraintValue(e.target.value)}
            className="w-24 rounded border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-2 py-0.5 font-mono-tech text-[var(--tn-text)]"
          />
          <button
            type="submit"
            className="rounded bg-[var(--tn-primary)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--tn-on-primary)] cursor-pointer"
          >
            Apply
          </button>
          <button
            type="button"
            onClick={() => setPendingConstraint(null)}
            className="text-[11px] text-[var(--tn-text-muted)] hover:text-[var(--tn-text)] cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Main Drafting SVG Canvas */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <svg
          ref={svgRef}
          viewBox={vb}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
          onContextMenu={(e) => e.preventDefault()}
          className="h-full w-full cursor-crosshair touch-none"
        >
          <defs>
            <pattern id="sk-minor" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M 10 0 L 0 0 0 10" fill="none" stroke="var(--tn-grid-minor)" strokeWidth="0.6" />
            </pattern>
            <pattern id="sk-major" width="50" height="50" patternUnits="userSpaceOnUse">
              <rect width="50" height="50" fill="url(#sk-minor)" />
              <path d="M 50 0 L 0 0 0 50" fill="none" stroke="var(--tn-grid-major)" strokeWidth="1" />
            </pattern>
          </defs>
          <rect x={viewCenter[0] - halfW - 100} y={-viewCenter[1] - halfH - 100} width={halfW * 2 + 200} height={halfH * 2 + 200} fill="url(#sk-major)" />

          {/* Origin Axes */}
          <line x1={-2000} y1={0} x2={2000} y2={0} stroke="rgba(239,68,68,0.5)" strokeWidth={1.1 / zoom} />
          <line x1={0} y1={-2000} x2={0} y2={2000} stroke="rgba(34,197,94,0.5)" strokeWidth={1.1 / zoom} />
          <circle cx={0} cy={0} r={4 / zoom} fill="none" stroke="var(--tn-highlight)" strokeWidth={1.2 / zoom} />

          {/* Shaded preview for detected closed profiles */}
          {closedProfiles.map((prof) => {
            const pathOuter =
              prof.outer.map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${px} ${-py}`).join(' ') + ' Z';
            const pathHoles = prof.holes
              .map(
                (h) =>
                  h.map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${px} ${-py}`).join(' ') + ' Z',
              )
              .join(' ');
            return (
              <path
                key={prof.id}
                d={`${pathOuter} ${pathHoles}`}
                fill="var(--tn-primary)"
                fillOpacity={0.09}
                fillRule="evenodd"
                stroke="none"
                style={{ pointerEvents: 'none' }}
              />
            );
          })}

          {entities.map((ent) => renderEntity(ent))}
          {draft && renderEntity(draft, true)}

          {/* Active multi-click preview */}
          {multiPts.length > 0 && (
            <g>
              <path
                d={
                  multiPts.map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${px} ${-py}`).join(' ') +
                  ` L ${hoverSnap.point[0]} ${-hoverSnap.point[1]}`
                }
                fill="none"
                stroke="var(--tn-secondary)"
                strokeWidth={1.4 / zoom}
                strokeDasharray="5 4"
              />
              {multiPts.map(([px, py], i) => (
                <circle key={i} cx={px} cy={-py} r={3 / zoom} fill="var(--tn-secondary)" />
              ))}
            </g>
          )}

          {/* Active constraint badges */}
          {constraints.map((c) => {
            const ent = entities.find((e) => e.id === c.entityIds[0]);
            if (!ent) return null;
            const badgeX = (ent.x1 + ent.x2) / 2;
            const badgeY = -(ent.y1 + ent.y2) / 2 - 14 / zoom;
            const tag =
              c.kind === 'horizontal'
                ? 'H'
                : c.kind === 'vertical'
                  ? 'V'
                  : c.kind === 'fixed'
                    ? 'FIX'
                    : c.value !== undefined
                      ? `${c.kind.slice(0, 1).toUpperCase()}${c.value}`
                      : c.kind.slice(0, 3).toUpperCase();
            return (
              <text
                key={c.id}
                x={badgeX}
                y={badgeY}
                textAnchor="middle"
                fontSize={9 / zoom}
                fill={c.satisfied === false ? '#ef4444' : '#34d399'}
                fontFamily="JetBrains Mono, monospace"
                style={{ pointerEvents: 'none' }}
              >
                {tag}
              </text>
            );
          })}

          {/* Snap indicator */}
          {hoverSnap.kind !== 'none' && hoverSnap.kind !== 'grid' && (
            <g transform={`translate(${hoverSnap.point[0]}, ${-hoverSnap.point[1]})`}>
              <rect
                x={-4.5 / zoom}
                y={-4.5 / zoom}
                width={9 / zoom}
                height={9 / zoom}
                fill="none"
                stroke="#facc15"
                strokeWidth={1.5 / zoom}
              />
            </g>
          )}
        </svg>

        {/* Bottom HUD: Coordinates + Quick Input + Presets */}
        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2 rounded border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-2.5 py-1 text-[11px] font-mono-tech text-[var(--tn-text-muted)]">
            <span>
              X {hoverSnap.point[0].toFixed(1)} · Y {hoverSnap.point[1].toFixed(1)} mm
            </span>
            {hoverSnap.kind !== 'none' && (
              <span className="text-[var(--tn-highlight)] capitalize">[{hoverSnap.kind}]</span>
            )}
            <button
              type="button"
              onClick={() => updatePreferences({ gridSnap: !gridSnap })}
              className={`ml-1 inline-flex items-center gap-0.5 rounded px-1 py-0.5 cursor-pointer ${
                gridSnap ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]' : 'opacity-50'
              }`}
              title="Toggle grid snap"
            >
              <Magnet className="h-3 w-3" />
            </button>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            {(tool === 'polyline' || tool === 'spline') && multiPts.length >= 2 && (
              <button
                type="button"
                onClick={finalizeMultiPoints}
                className="rounded bg-[var(--tn-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--tn-on-primary)] cursor-pointer"
              >
                Finish {tool} ({multiPts.length})
              </button>
            )}

            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={handleDeleteSelected}
                className="inline-flex items-center gap-1 rounded border border-red-400/50 bg-[var(--tn-panel)] px-2 py-1 text-[11px] text-red-400 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>Del ({selectedIds.length})</span>
              </button>
            )}

            <form
              onSubmit={handleCoordSubmit}
              className="flex items-center gap-1 rounded border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-2 py-0.5 text-[11px]"
            >
              <input
                type="number"
                placeholder="X"
                value={coordX}
                onChange={(e) => setCoordX(e.target.value)}
                className="w-12 bg-transparent font-mono-tech text-[var(--tn-text)] focus:outline-none"
              />
              <input
                type="number"
                placeholder="Y"
                value={coordY}
                onChange={(e) => setCoordY(e.target.value)}
                className="w-12 bg-transparent font-mono-tech text-[var(--tn-text)] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-[var(--tn-highlight)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
              >
                Pt
              </button>
            </form>

            {/* Quick verified test profile presets */}
            <div className="flex items-center gap-0.5 rounded border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] p-0.5 text-[10px]">
              <span className="px-1 text-[var(--tn-text-subtle)]">Presets:</span>
              <button type="button" onClick={() => loadPreset('box')} className="rounded px-1.5 py-0.5 text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer">Box</button>
              <button type="button" onClick={() => loadPreset('circle')} className="rounded px-1.5 py-0.5 text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer">Circle</button>
              <button type="button" onClick={() => loadPreset('hollow-plate')} className="rounded px-1.5 py-0.5 text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer">Hollow</button>
              <button type="button" onClick={() => loadPreset('revolve-ring')} className="rounded px-1.5 py-0.5 text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer">Ring</button>
              <button type="button" onClick={() => loadPreset('loft-top')} className="rounded px-1.5 py-0.5 text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer">+Loft Z80</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
