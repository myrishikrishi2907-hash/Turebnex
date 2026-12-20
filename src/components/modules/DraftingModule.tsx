import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileImage,
  FileText,
  Layers,
  MousePointer2,
  Plus,
  RefreshCw,
  Ruler,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  computeModelHash,
  createDefaultDrawingSheet,
  gatherProjectModelMeshes,
  getSheetDimensionsMm,
  projectMeshesToView,
} from '../../cad/draftingEngine';
import {
  exportDrawingDxf,
  exportDrawingPdf,
  exportDrawingPng,
  exportDrawingSvg,
} from '../../cad/draftingExport';
import { saveProjectRecord } from '../../db/indexedDb';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import {
  SHEET_SIZES_MM,
  type DraftingViewInstance,
  type DraftingViewKind,
  type DrawingAnnotation,
  type DrawingAnnotationKind,
  type DrawingSheetData,
  type GdtSymbol,
  type SheetSizeId,
  type SheetTemplateId,
  type WeldType,
} from '../../types/drafting';

const VIEW_KINDS: { id: DraftingViewKind; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'back', label: 'Back' },
  { id: 'top', label: 'Top' },
  { id: 'bottom', label: 'Bottom' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'isometric', label: 'Isometric' },
  { id: 'section', label: 'Section' },
  { id: 'detail', label: 'Detail' },
  { id: 'auxiliary', label: 'Auxiliary' },
];

const ANN_TOOLS: { id: 'select' | DrawingAnnotationKind; label: string; twoClick?: boolean }[] = [
  { id: 'select', label: 'Move View' },
  { id: 'linear', label: 'Linear', twoClick: true },
  { id: 'angular', label: 'Angular', twoClick: true },
  { id: 'radius', label: 'Radius', twoClick: true },
  { id: 'diameter', label: 'Dia Ø', twoClick: true },
  { id: 'baseline', label: 'Baseline', twoClick: true },
  { id: 'ordinate', label: 'Ordinate' },
  { id: 'gdt', label: 'GD&T' },
  { id: 'surface-finish', label: 'Surface Ra' },
  { id: 'weld', label: 'Weld' },
  { id: 'text', label: 'Text' },
  { id: 'note', label: 'Note' },
  { id: 'leader', label: 'Leader', twoClick: true },
  { id: 'balloon', label: 'Balloon', twoClick: true },
];

export const DraftingModule: React.FC = () => {
  const projects = useWorkspaceStore((s) => s.projects);
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const builtBodies = useParametricStore((s) => s.builtBodies);
  const project = projects.find((p) => p.id === activeProjectId) ?? projects[0];

  const [modelVersion, setModelVersion] = useState(1);
  const [activeTool, setActiveTool] = useState<'select' | DrawingAnnotationKind>('select');
  const [selectedViewId, setSelectedViewId] = useState<string | null>(null);
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [draftPt, setDraftPt] = useState<[number, number] | null>(null);
  const [zoom, setZoom] = useState(1);
  const [customText, setCustomText] = useState('NOTE');
  const [gdtSymbol, setGdtSymbol] = useState<GdtSymbol>('⌖');
  const [gdtTol, setGdtTol] = useState('0.05');
  const [gdtDatum, setGdtDatum] = useState('A');
  const [roughnessRa, setRoughnessRa] = useState('Ra 1.6');
  const [weldType, setWeldType] = useState<WeldType>('fillet');
  const [weldSizeMm, setWeldSizeMm] = useState(4);
  const [balloonNum, setBalloonNum] = useState('1');
  const [addViewKind, setAddViewKind] = useState<DraftingViewKind>('section');
  const [rightTab, setRightTab] = useState<'sheet' | 'views' | 'revs'>('sheet');

  const dragRef = useRef<{ viewId: string; offsetX: number; offsetY: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const currentModelHash = useMemo(
    () =>
      computeModelHash({
        builtBodies,
        assemblyComponents: project.assemblyData?.components,
        cadObjects: project.cadObjects,
      }),
    [builtBodies, project.assemblyData?.components, project.cadObjects],
  );

  const sheet: DrawingSheetData = useMemo(() => {
    if (project.draftingData) return project.draftingData;
    return createDefaultDrawingSheet({
      title: project.name,
      drawingNumber: project.code,
      revision: project.revision,
      material: project.material,
      author: project.author,
      modelHash: currentModelHash,
    });
  }, [project, currentModelHash]);

  const commitSheet = (next: DrawingSheetData) => {
    const updated = {
      ...project,
      draftingData: { ...next, updatedAt: Date.now() },
      updatedAt: Date.now(),
    };
    useWorkspaceStore.setState((s) => ({
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    void saveProjectRecord(updated);
  };

  // Real 3D meshes gathered from active parametric solids, assembly components, or primitives
  const meshes = useMemo(
    () =>
      gatherProjectModelMeshes({
        builtBodies,
        assemblyComponents: project.assemblyData?.components,
        cadObjects: project.cadObjects,
        explodedFactor: 0,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [builtBodies, project.assemblyData?.components, project.cadObjects, modelVersion],
  );

  const projectedViews = useMemo(
    () => sheet.views.map((v) => projectMeshesToView(meshes, v)),
    [meshes, sheet.views],
  );

  const { width: sheetW, height: sheetH } = getSheetDimensionsMm(sheet);
  const isModelOutOfDate = Boolean(project.draftingData && project.draftingData.linkedModelHash !== currentModelHash);
  const selectedView = sheet.views.find((v) => v.id === selectedViewId) ?? null;

  const clientToSheetMm = (clientX: number, clientY: number): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * sheetW;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * sheetH;
    return [x, y];
  };

  const handleRefreshFromModel = () => {
    setModelVersion((v) => v + 1);
    commitSheet({ ...sheet, linkedModelHash: currentModelHash });
    pushToast('Drawing views updated from current 3D model.', 'success');
  };

  const handleAddView = () => {
    const label = `${addViewKind.toUpperCase()} VIEW`;
    const newView: DraftingViewInstance = {
      id: `vw-${Date.now()}`,
      kind: addViewKind,
      label,
      xMm: Math.min(sheetW - 70, 90 + (sheet.views.length % 3) * 110),
      yMm: Math.min(sheetH - 70, 95 + Math.floor(sheet.views.length / 3) * 95),
      scale: 0.5,
      showHiddenLines: addViewKind !== 'isometric',
      showCenterlines: addViewKind !== 'isometric',
      showCenterMarks: addViewKind !== 'isometric',
      sectionAxis: 'Y',
      sectionOffsetMm: 0,
      detailCenterMm: [0, 0],
      detailRadiusMm: 45,
      detailZoom: 2.2,
      auxAngleDeg: 35,
    };
    commitSheet({ ...sheet, views: [...sheet.views, newView], linkedModelHash: currentModelHash });
    setSelectedViewId(newView.id);
    setRightTab('views');
    pushToast(`Added ${label}.`);
  };

  const updateView = (id: string, patch: Partial<DraftingViewInstance>) => {
    commitSheet({
      ...sheet,
      views: sheet.views.map((v) => (v.id === id ? { ...v, ...patch } : v)),
    });
  };

  const removeView = (id: string) => {
    commitSheet({ ...sheet, views: sheet.views.filter((v) => v.id !== id) });
    if (selectedViewId === id) setSelectedViewId(null);
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToSheetMm(e.clientX, e.clientY);
    if (activeTool === 'select') return;

    const toolMeta = ANN_TOOLS.find((t) => t.id === activeTool);
    if (toolMeta?.twoClick) {
      if (!draftPt) {
        setDraftPt(pt);
        return;
      }
      const distMm = Math.hypot(pt[0] - draftPt[0], pt[1] - draftPt[1]);
      // Convert paper mm to model mm based on average view scale
      const refScale = selectedView?.scale ?? sheet.views[0]?.scale ?? 0.5;
      const modelDist = distMm / Math.max(0.05, refScale);
      const angleDeg = (Math.atan2(-(pt[1] - draftPt[1]), pt[0] - draftPt[0]) * 180) / Math.PI;
      const text =
        activeTool === 'linear' || activeTool === 'baseline'
          ? `${modelDist.toFixed(1)} mm`
          : activeTool === 'diameter'
            ? `Ø${modelDist.toFixed(1)}`
            : activeTool === 'radius'
              ? `R${(modelDist * 0.5).toFixed(1)}`
              : activeTool === 'angular'
                ? `${Math.abs(angleDeg).toFixed(1)}°`
                : activeTool === 'balloon'
                  ? balloonNum
                  : customText;
      const ann: DrawingAnnotation = {
        id: `ann-${Date.now()}`,
        kind: activeTool,
        viewId: selectedViewId ?? undefined,
        p1: draftPt,
        p2: pt,
        text,
        balloonNumber: activeTool === 'balloon' ? balloonNum : undefined,
      };
      commitSheet({ ...sheet, annotations: [...sheet.annotations, ann] });
      setDraftPt(null);
      if (activeTool === 'balloon') {
        const nextNum = (parseInt(balloonNum, 10) || 1) + 1;
        setBalloonNum(String(nextNum));
      }
      return;
    }

    // Single-click annotations
    const ann: DrawingAnnotation = {
      id: `ann-${Date.now()}`,
      kind: activeTool,
      viewId: selectedViewId ?? undefined,
      p1: pt,
      text:
        activeTool === 'ordinate'
          ? `${(pt[0] / (selectedView?.scale ?? 0.5)).toFixed(1)}`
          : activeTool === 'gdt'
            ? `${gdtSymbol} | ${gdtTol} | ${gdtDatum}`
            : activeTool === 'surface-finish'
              ? roughnessRa
              : activeTool === 'weld'
                ? `${weldType.toUpperCase()} ${weldSizeMm}mm`
                : customText,
      gdtSymbol: activeTool === 'gdt' ? gdtSymbol : undefined,
      tolerance: activeTool === 'gdt' ? gdtTol : undefined,
      datumRef: activeTool === 'gdt' ? gdtDatum : undefined,
      roughnessRa: activeTool === 'surface-finish' ? roughnessRa : undefined,
      weldType: activeTool === 'weld' ? weldType : undefined,
      weldSizeMm: activeTool === 'weld' ? weldSizeMm : undefined,
    };
    commitSheet({ ...sheet, annotations: [...sheet.annotations, ann] });
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return;
    const pt = clientToSheetMm(e.clientX, e.clientY);
    const { viewId, offsetX, offsetY } = dragRef.current;
    updateView(viewId, {
      xMm: Math.max(25, Math.min(sheetW - 25, pt[0] - offsetX)),
      yMm: Math.max(25, Math.min(sheetH - 25, pt[1] - offsetY)),
    });
  };

  const handleSvgPointerUp = () => {
    dragRef.current = null;
  };

  const m = 8;
  const tbW = Math.min(165, sheetW * 0.42);
  const tbH = 42;
  const tbX = sheetW - m - tbW;
  const tbY = sheetH - m - tbH;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--tn-viewport-bg)]">
      {/* Top Toolbar: Sheet Size, Template, Model Link & Exports */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--tn-border)] bg-[var(--tn-panel)] px-3 py-1.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display text-xs font-semibold text-[var(--tn-text)]">
            Drafting · {sheet.drawingNumber}
          </span>
          <select
            value={sheet.sheetSize}
            onChange={(e) => commitSheet({ ...sheet, sheetSize: e.target.value as SheetSizeId })}
            className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)]"
          >
            {(Object.keys(SHEET_SIZES_MM) as Exclude<SheetSizeId, 'custom'>[]).map((sz) => (
              <option key={sz} value={sz}>{SHEET_SIZES_MM[sz].label}</option>
            ))}
            <option value="custom">Custom ({sheet.customWidthMm}×{sheet.customHeightMm})</option>
          </select>
          <select
            value={sheet.template}
            onChange={(e) => commitSheet({ ...sheet, template: e.target.value as SheetTemplateId })}
            className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)]"
          >
            <option value="iso">ISO Template</option>
            <option value="ansi">ANSI Template</option>
            <option value="minimal">Minimal</option>
          </select>
          <button
            type="button"
            onClick={handleRefreshFromModel}
            className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium cursor-pointer ${
              isModelOutOfDate
                ? 'bg-amber-500 text-slate-950'
                : 'border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] text-[var(--tn-highlight)]'
            }`}
            title="Regenerate all drawing views from live 3D CAD geometry"
          >
            <RefreshCw className="h-3 w-3" />
            <span>{isModelOutOfDate ? 'Model Changed — Update' : 'Update Views'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.4, z - 0.15))}
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--tn-border)] text-[var(--tn-text-muted)] cursor-pointer"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-10 text-center font-mono-tech text-[10px] text-[var(--tn-text)]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.6, z + 0.15))}
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--tn-border)] text-[var(--tn-text-muted)] cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <div className="mx-1 h-4 border-l border-[var(--tn-border)]" />
          <button
            type="button"
            onClick={() => { exportDrawingDxf(sheet, projectedViews); pushToast('Exported DXF drawing.', 'success'); }}
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
          >
            <FileCode2 className="h-3 w-3 text-[var(--tn-highlight)]" />
            <span>DXF</span>
          </button>
          <button
            type="button"
            onClick={() => { exportDrawingSvg(sheet, projectedViews); pushToast('Exported SVG drawing.', 'success'); }}
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
          >
            <Layers className="h-3 w-3 text-[var(--tn-highlight)]" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            onClick={() => { void exportDrawingPdf(sheet, projectedViews); pushToast('Exported PDF drawing.', 'success'); }}
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
          >
            <FileText className="h-3 w-3 text-[var(--tn-highlight)]" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => { void exportDrawingPng(sheet, projectedViews); pushToast('Exported PNG drawing.', 'success'); }}
            className="inline-flex h-7 items-center gap-1 rounded bg-[var(--tn-primary)] px-2 text-[11px] font-medium text-[var(--tn-on-primary)] cursor-pointer"
          >
            <FileImage className="h-3 w-3" />
            <span>PNG</span>
          </button>
        </div>
      </div>

      {/* Secondary Drawing Annotation Tools Strip */}
      <div className="tn-no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1 shrink-0">
        {ANN_TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => { setActiveTool(t.id); setDraftPt(null); }}
            className={`inline-flex h-6 shrink-0 items-center gap-1 rounded px-2 text-[10px] font-medium cursor-pointer ${
              activeTool === t.id
                ? 'bg-[var(--tn-primary)] text-[var(--tn-on-primary)]'
                : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)]'
            }`}
          >
            {t.id === 'select' ? <MousePointer2 className="h-3 w-3" /> : <Ruler className="h-3 w-3" />}
            <span>{t.label}</span>
          </button>
        ))}

        {(activeTool === 'text' || activeTool === 'note' || activeTool === 'leader') && (
          <input
            type="text"
            value={customText}
            onChange={(e) => setCustomText(e.target.value)}
            placeholder="Annotation text"
            className="ml-2 h-6 w-36 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 text-[11px] text-[var(--tn-text)]"
          />
        )}
        {activeTool === 'gdt' && (
          <div className="ml-2 flex items-center gap-1">
            <select value={gdtSymbol} onChange={(e) => setGdtSymbol(e.target.value as GdtSymbol)} className="h-6 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1 text-[11px] text-[var(--tn-text)]">
              {(['⌖', '∥', '⊥', '○', '⏥', '⌒', '∠', '◎'] as GdtSymbol[]).map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <input value={gdtTol} onChange={(e) => setGdtTol(e.target.value)} className="h-6 w-12 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1 font-mono-tech text-[10px] text-[var(--tn-text)]" />
            <input value={gdtDatum} onChange={(e) => setGdtDatum(e.target.value)} className="h-6 w-8 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1 font-mono-tech text-[10px] text-[var(--tn-text)]" />
          </div>
        )}
        {activeTool === 'surface-finish' && (
          <input value={roughnessRa} onChange={(e) => setRoughnessRa(e.target.value)} className="ml-2 h-6 w-20 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 font-mono-tech text-[10px] text-[var(--tn-text)]" />
        )}
        {activeTool === 'weld' && (
          <div className="ml-2 flex items-center gap-1">
            <select value={weldType} onChange={(e) => setWeldType(e.target.value as WeldType)} className="h-6 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1 text-[10px] text-[var(--tn-text)]">
              <option value="fillet">Fillet</option>
              <option value="square">Square</option>
              <option value="v-groove">V-Groove</option>
              <option value="bevel">Bevel</option>
            </select>
            <input type="number" value={weldSizeMm} onChange={(e) => setWeldSizeMm(parseFloat(e.target.value) || 3)} className="h-6 w-12 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1 font-mono-tech text-[10px] text-[var(--tn-text)]" />
          </div>
        )}
        {activeTool === 'balloon' && (
          <input value={balloonNum} onChange={(e) => setBalloonNum(e.target.value)} className="ml-2 h-6 w-10 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1 font-mono-tech text-[10px] text-[var(--tn-text)]" />
        )}
      </div>

      {/* Center Drawing Canvas + Right Sheet/Views/Revs Inspector */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="tn-scrollbar flex-1 overflow-auto p-6 flex items-start justify-center">
          <div
            className="rounded shadow-2xl border border-slate-400/50 bg-white transition-all"
            style={{ width: `${Math.round(sheetW * 2.15 * zoom)}px` }}
          >
            <svg
              ref={svgRef}
              viewBox={`0 0 ${sheetW} ${sheetH}`}
              className="w-full h-auto block select-none"
              style={{ cursor: activeTool === 'select' ? 'default' : 'crosshair' }}
              onPointerDown={handleSvgPointerDown}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerLeave={handleSvgPointerUp}
            >
              {/* ISO Sheet Border */}
              <rect
                x={m}
                y={m}
                width={sheetW - m * 2}
                height={sheetH - m * 2}
                fill="none"
                stroke="#0f172a"
                strokeWidth={sheet.template === 'minimal' ? 0.45 : 0.7}
              />

              {/* Real Projected 3D CAD Views */}
              {sheet.views.map((viewInst) => {
                const res = projectedViews.find((p) => p.viewId === viewInst.id);
                if (!res) return null;
                const sc = viewInst.scale;
                const bCx = (res.boundsMm.minX + res.boundsMm.maxX) * 0.5;
                const bCy = (res.boundsMm.minY + res.boundsMm.maxY) * 0.5;
                const isSel = selectedViewId === viewInst.id;
                const boxW = Math.max(24, (res.boundsMm.maxX - res.boundsMm.minX) * sc + 12);
                const boxH = Math.max(20, (res.boundsMm.maxY - res.boundsMm.minY) * sc + 12);

                return (
                  <g
                    key={viewInst.id}
                    transform={`translate(${viewInst.xMm}, ${viewInst.yMm})`}
                    onPointerDown={(e) => {
                      if (activeTool !== 'select') return;
                      e.stopPropagation();
                      setSelectedViewId(viewInst.id);
                      const pt = clientToSheetMm(e.clientX, e.clientY);
                      dragRef.current = {
                        viewId: viewInst.id,
                        offsetX: pt[0] - viewInst.xMm,
                        offsetY: pt[1] - viewInst.yMm,
                      };
                    }}
                    style={{ cursor: activeTool === 'select' ? 'grab' : 'crosshair' }}
                  >
                    <rect
                      x={-boxW / 2}
                      y={-boxH / 2}
                      width={boxW}
                      height={boxH}
                      fill="transparent"
                      stroke={isSel ? '#0878D1' : 'transparent'}
                      strokeWidth={0.45}
                      strokeDasharray="2 1.5"
                    />
                    {res.lines.map((ln, idx) => {
                      const x1 = (ln.x1 - bCx) * sc;
                      const y1 = -(ln.y1 - bCy) * sc;
                      const x2 = (ln.x2 - bCx) * sc;
                      const y2 = -(ln.y2 - bCy) * sc;
                      if (ln.layer === 'hidden') {
                        return (
                          <line key={idx} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#64748b" strokeWidth={0.28} strokeDasharray="2.2 1.4" />
                        );
                      }
                      if (ln.layer === 'center') {
                        return (
                          <line key={idx} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0284c7" strokeWidth={0.24} strokeDasharray="5 1.4 0.8 1.4" />
                        );
                      }
                      if (ln.layer === 'hatch') {
                        return (
                          <line key={idx} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#475569" strokeWidth={0.2} />
                        );
                      }
                      if (ln.layer === 'section') {
                        return (
                          <line key={idx} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0f172a" strokeWidth={0.62} />
                        );
                      }
                      return (
                        <line key={idx} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0f172a" strokeWidth={0.45} />
                      );
                    })}
                    {res.centerMarks.map((cm, idx) => {
                      const cx = (cm.cx - bCx) * sc;
                      const cy = -(cm.cy - bCy) * sc;
                      const rr = Math.max(2, cm.r * sc);
                      return viewInst.kind === 'detail' ? (
                        <circle key={idx} cx={cx} cy={cy} r={rr} fill="none" stroke="#0f172a" strokeWidth={0.35} strokeDasharray="2.5 1.4" />
                      ) : (
                        <g key={idx} stroke="#0284c7" strokeWidth={0.25}>
                          <line x1={cx - rr} y1={cy} x2={cx + rr} y2={cy} />
                          <line x1={cx} y1={cy - rr} x2={cx} y2={cy + rr} />
                        </g>
                      );
                    })}
                    <text
                      x={0}
                      y={-boxH / 2 - 2.2}
                      textAnchor="middle"
                      fontSize={3.3}
                      fontWeight={700}
                      fill={isSel ? '#0878D1' : '#1e293b'}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {viewInst.label} ({(sc * 100 / 100).toFixed(2)}:1)
                    </text>
                  </g>
                );
              })}

              {/* Empty state hint if no 3D geometry exists */}
              {meshes.length === 0 && (
                <text
                  x={sheetW / 2}
                  y={sheetH / 2}
                  textAnchor="middle"
                  fontSize={6}
                  fill="#64748b"
                  fontFamily="Manrope, sans-serif"
                >
                  Create a 3D part, extrude a sketch, or add assembly components to generate live drawing views.
                </text>
              )}

              {/* Annotations */}
              {sheet.annotations.map((ann) => {
                const isSel = selectedAnnId === ann.id;
                const col = isSel ? '#d97706' : '#0878D1';
                const [x1, y1] = ann.p1;
                return (
                  <g
                    key={ann.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedAnnId(ann.id);
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    {ann.kind === 'balloon' ? (
                      <>
                        {ann.p2 && <line x1={x1} y1={y1} x2={ann.p2[0]} y2={ann.p2[1]} stroke={col} strokeWidth={0.32} />}
                        <circle cx={x1} cy={y1} r={5.2} fill="#fff" stroke={col} strokeWidth={0.4} />
                        <text x={x1} y={y1 + 1.2} textAnchor="middle" fontSize={3.4} fontWeight={700} fill={col} fontFamily="JetBrains Mono, monospace">
                          {ann.balloonNumber || ann.text}
                        </text>
                      </>
                    ) : ann.kind === 'gdt' ? (
                      <>
                        <rect x={x1} y={y1 - 4.2} width={36} height={6.6} fill="#fff" stroke="#0f172a" strokeWidth={0.35} />
                        <text x={x1 + 2} y={y1 + 0.5} fontSize={3.1} fill="#0f172a" fontFamily="JetBrains Mono, monospace">
                          {ann.text}
                        </text>
                      </>
                    ) : ann.kind === 'surface-finish' ? (
                      <>
                        <polyline points={`${x1},${y1 - 4} ${x1 + 2},${y1} ${x1 + 5.5},${y1 - 6.5} ${x1 + 15},${y1 - 6.5}`} fill="none" stroke="#0f172a" strokeWidth={0.35} />
                        <text x={x1 + 6} y={y1 - 7.5} fontSize={2.8} fill="#0f172a" fontFamily="JetBrains Mono, monospace">
                          {ann.text}
                        </text>
                      </>
                    ) : ann.kind === 'weld' ? (
                      <>
                        <line x1={x1} y1={y1} x2={x1 + 22} y2={y1} stroke="#0f172a" strokeWidth={0.35} />
                        <polygon points={`${x1 + 8},${y1} ${x1 + 8},${y1 - 4} ${x1 + 12},${y1}`} fill="none" stroke="#0f172a" strokeWidth={0.32} />
                        <text x={x1 + 13} y={y1 - 1.2} fontSize={2.8} fill="#0f172a" fontFamily="JetBrains Mono, monospace">
                          {ann.text}
                        </text>
                      </>
                    ) : ann.p2 ? (
                      <>
                        <line x1={x1} y1={y1} x2={ann.p2[0]} y2={ann.p2[1]} stroke={col} strokeWidth={0.35} />
                        <circle cx={x1} cy={y1} r={0.8} fill={col} />
                        <circle cx={ann.p2[0]} cy={ann.p2[1]} r={0.8} fill={col} />
                        <text
                          x={(x1 + ann.p2[0]) * 0.5}
                          y={(y1 + ann.p2[1]) * 0.5 - 1.4}
                          textAnchor="middle"
                          fontSize={3.2}
                          fontWeight={600}
                          fill={col}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {ann.text}
                        </text>
                      </>
                    ) : (
                      <text x={x1} y={y1} fontSize={3.4} fontWeight={600} fill={col} fontFamily="JetBrains Mono, monospace">
                        {ann.text}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Pending 2-click anchor */}
              {draftPt && (
                <circle cx={draftPt[0]} cy={draftPt[1]} r={1.8} fill="#f59e0b" />
              )}

              {/* Title Block */}
              <g>
                <rect x={tbX} y={tbY} width={tbW} height={tbH} fill="#f8fafc" stroke="#0f172a" strokeWidth={0.55} />
                <line x1={tbX} y1={tbY + 14} x2={sheetW - m} y2={tbY + 14} stroke="#0f172a" strokeWidth={0.35} />
                <line x1={tbX} y1={tbY + 28} x2={sheetW - m} y2={tbY + 28} stroke="#0f172a" strokeWidth={0.35} />
                <line x1={tbX + tbW * 0.55} y1={tbY + 14} x2={tbX + tbW * 0.55} y2={sheetH - m} stroke="#0f172a" strokeWidth={0.35} />
                <text x={tbX + 4} y={tbY + 5} fontSize={2.3} fill="#64748b" fontFamily="JetBrains Mono, monospace">
                  TUREBNEX ENGINEERING DRAWING · {sheet.template.toUpperCase()}
                </text>
                <text x={tbX + 4} y={tbY + 11} fontSize={4.2} fontWeight={700} fill="#0f172a" fontFamily="Manrope, sans-serif">
                  {sheet.title}
                </text>
                <text x={tbX + 4} y={tbY + 18.5} fontSize={2.1} fill="#64748b" fontFamily="JetBrains Mono, monospace">
                  DRAWING NO. / REV
                </text>
                <text x={tbX + 4} y={tbY + 24.5} fontSize={3.3} fill="#0f172a" fontFamily="JetBrains Mono, monospace">
                  {sheet.drawingNumber} · {sheet.revision}
                </text>
                <text x={tbX + tbW * 0.55 + 3} y={tbY + 18.5} fontSize={2.1} fill="#64748b" fontFamily="JetBrains Mono, monospace">
                  MATERIAL
                </text>
                <text x={tbX + tbW * 0.55 + 3} y={tbY + 24.5} fontSize={3.0} fill="#0f172a" fontFamily="JetBrains Mono, monospace">
                  {sheet.material}
                </text>
                <text x={tbX + 4} y={tbY + 32.5} fontSize={2.1} fill="#64748b" fontFamily="JetBrains Mono, monospace">
                  SCALE / SHEET
                </text>
                <text x={tbX + 4} y={tbY + 38.5} fontSize={3.1} fill="#0f172a" fontFamily="JetBrains Mono, monospace">
                  {sheet.scaleLabel} · {sheet.sheetSize}
                </text>
                <text x={tbX + tbW * 0.55 + 3} y={tbY + 32.5} fontSize={2.1} fill="#64748b" fontFamily="JetBrains Mono, monospace">
                  TOLERANCE / PROJ
                </text>
                <text x={tbX + tbW * 0.55 + 3} y={tbY + 38.5} fontSize={2.8} fill="#0f172a" fontFamily="JetBrains Mono, monospace">
                  {sheet.generalTolerance} ({sheet.projection === 'third-angle' ? '3rd' : '1st'})
                </text>
              </g>

              {/* Revision Table */}
              {sheet.revisions.length > 0 && (
                <g>
                  {(() => {
                    const rw = Math.min(130, sheetW * 0.34);
                    const rx = sheetW - m - rw;
                    const ry = m;
                    const rh = 6;
                    return (
                      <>
                        <rect x={rx} y={ry} width={rw} height={rh * (sheet.revisions.length + 1)} fill="#fff" stroke="#0f172a" strokeWidth={0.35} />
                        <text x={rx + 2} y={ry + 4.1} fontSize={2.2} fontWeight={700} fill="#0f172a" fontFamily="JetBrains Mono, monospace">
                          REV   DATE        DESCRIPTION
                        </text>
                        {sheet.revisions.map((r, idx) => (
                          <g key={r.id}>
                            <line x1={rx} y1={ry + rh * (idx + 1)} x2={rx + rw} y2={ry + rh * (idx + 1)} stroke="#94a3b8" strokeWidth={0.25} />
                            <text x={rx + 2} y={ry + rh * (idx + 1) + 4.1} fontSize={2.1} fill="#1e293b" fontFamily="JetBrains Mono, monospace">
                              {`${r.rev}     ${r.date}  ${r.description.slice(0, 30)}`}
                            </text>
                          </g>
                        ))}
                      </>
                    );
                  })()}
                </g>
              )}
            </svg>
          </div>
        </div>

        {/* Right Drafting Inspector */}
        <aside className="flex w-64 shrink-0 flex-col border-l border-[var(--tn-border)] bg-[var(--tn-panel-alt)]">
          <div className="grid grid-cols-3 border-b border-[var(--tn-border)] text-[10px] font-semibold">
            {([['sheet', 'Sheet'], ['views', `Views (${sheet.views.length})`], ['revs', 'Revs']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRightTab(id)}
                className={`py-2 border-b-2 cursor-pointer ${
                  rightTab === id
                    ? 'border-[var(--tn-highlight)] text-[var(--tn-highlight)] bg-[var(--tn-panel)]'
                    : 'border-transparent text-[var(--tn-text-muted)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="tn-scrollbar flex-1 overflow-y-auto p-3 space-y-2.5 text-[11px]">
            {rightTab === 'sheet' && (
              <>
                <label className="block text-[10px] text-[var(--tn-text-subtle)]">
                  Title
                  <input value={sheet.title} onChange={(e) => commitSheet({ ...sheet, title: e.target.value })} className="mt-0.5 w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 py-1 text-[11px] text-[var(--tn-text)]" />
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="block text-[10px] text-[var(--tn-text-subtle)]">
                    Drawing No.
                    <input value={sheet.drawingNumber} onChange={(e) => commitSheet({ ...sheet, drawingNumber: e.target.value })} className="mt-0.5 w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 py-1 font-mono-tech text-[10px] text-[var(--tn-text)]" />
                  </label>
                  <label className="block text-[10px] text-[var(--tn-text-subtle)]">
                    Rev
                    <input value={sheet.revision} onChange={(e) => commitSheet({ ...sheet, revision: e.target.value })} className="mt-0.5 w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 py-1 font-mono-tech text-[10px] text-[var(--tn-text)]" />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="block text-[10px] text-[var(--tn-text-subtle)]">
                    Scale Label
                    <input value={sheet.scaleLabel} onChange={(e) => commitSheet({ ...sheet, scaleLabel: e.target.value })} className="mt-0.5 w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 py-1 font-mono-tech text-[10px] text-[var(--tn-text)]" />
                  </label>
                  <label className="block text-[10px] text-[var(--tn-text-subtle)]">
                    Projection
                    <select value={sheet.projection} onChange={(e) => commitSheet({ ...sheet, projection: e.target.value as 'third-angle' | 'first-angle' })} className="mt-0.5 w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1 py-1 text-[10px] text-[var(--tn-text)]">
                      <option value="third-angle">3rd Angle</option>
                      <option value="first-angle">1st Angle</option>
                    </select>
                  </label>
                </div>
                {sheet.sheetSize === 'custom' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="block text-[10px] text-[var(--tn-text-subtle)]">
                      Width (mm)
                      <input type="number" value={sheet.customWidthMm} onChange={(e) => commitSheet({ ...sheet, customWidthMm: parseInt(e.target.value, 10) || 420 })} className="mt-0.5 w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 py-1 font-mono-tech text-[10px] text-[var(--tn-text)]" />
                    </label>
                    <label className="block text-[10px] text-[var(--tn-text-subtle)]">
                      Height (mm)
                      <input type="number" value={sheet.customHeightMm} onChange={(e) => commitSheet({ ...sheet, customHeightMm: parseInt(e.target.value, 10) || 297 })} className="mt-0.5 w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 py-1 font-mono-tech text-[10px] text-[var(--tn-text)]" />
                    </label>
                  </div>
                )}
                <label className="block text-[10px] text-[var(--tn-text-subtle)]">
                  Tolerance
                  <input value={sheet.generalTolerance} onChange={(e) => commitSheet({ ...sheet, generalTolerance: e.target.value })} className="mt-0.5 w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 py-1 font-mono-tech text-[10px] text-[var(--tn-text)]" />
                </label>

                {selectedAnnId && (
                  <button
                    type="button"
                    onClick={() => {
                      commitSheet({ ...sheet, annotations: sheet.annotations.filter((a) => a.id !== selectedAnnId) });
                      setSelectedAnnId(null);
                    }}
                    className="flex w-full items-center justify-center gap-1 rounded border border-red-400/50 py-1 text-[11px] text-red-400 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Delete Selected Annotation</span>
                  </button>
                )}

                <div className="pt-2 border-t border-[var(--tn-border)] text-[10px] text-[var(--tn-text-subtle)] flex items-center gap-1">
                  <Download className="h-3 w-3" />
                  <span>{meshes.length} live 3D body source(s) linked</span>
                </div>
              </>
            )}

            {rightTab === 'views' && (
              <>
                <div className="flex gap-1">
                  <select
                    value={addViewKind}
                    onChange={(e) => setAddViewKind(e.target.value as DraftingViewKind)}
                    className="flex-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 py-1 text-[11px] text-[var(--tn-text)]"
                  >
                    {VIEW_KINDS.map((vk) => (
                      <option key={vk.id} value={vk.id}>{vk.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddView}
                    className="inline-flex h-7 items-center gap-1 rounded bg-[var(--tn-primary)] px-2 text-[11px] font-medium text-[var(--tn-on-primary)] cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add</span>
                  </button>
                </div>

                {sheet.views.map((v) => (
                  <div
                    key={v.id}
                    onClick={() => setSelectedViewId(v.id)}
                    className={`rounded border p-2 space-y-1.5 cursor-pointer ${
                      selectedViewId === v.id
                        ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)]'
                        : 'border-[var(--tn-border)] bg-[var(--tn-panel)]'
                    }`}
                  >
                    <div className="flex items-center justify-between font-semibold text-[var(--tn-text)]">
                      <span>{v.label}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeView(v.id);
                        }}
                        className="text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[10px]">
                      <label>
                        Scale
                        <input
                          type="number"
                          step={0.1}
                          min={0.1}
                          max={4}
                          value={v.scale}
                          onChange={(e) => updateView(v.id, { scale: Math.max(0.1, parseFloat(e.target.value) || 0.5) })}
                          className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1 py-0.5 font-mono-tech text-[10px] text-[var(--tn-text)]"
                        />
                      </label>
                      {v.kind === 'section' && (
                        <label>
                          Offset mm
                          <input
                            type="number"
                            step={5}
                            value={v.sectionOffsetMm ?? 0}
                            onChange={(e) => updateView(v.id, { sectionOffsetMm: parseFloat(e.target.value) || 0 })}
                            className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1 py-0.5 font-mono-tech text-[10px] text-[var(--tn-text)]"
                          />
                        </label>
                      )}
                      {v.kind === 'auxiliary' && (
                        <label>
                          Angle °
                          <input
                            type="number"
                            step={5}
                            value={v.auxAngleDeg ?? 35}
                            onChange={(e) => updateView(v.id, { auxAngleDeg: parseFloat(e.target.value) || 35 })}
                            className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1 py-0.5 font-mono-tech text-[10px] text-[var(--tn-text)]"
                          />
                        </label>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-[var(--tn-text-muted)]">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); updateView(v.id, { showHiddenLines: !v.showHiddenLines }); }}
                        className="inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        {v.showHiddenLines ? <Eye className="h-2.5 w-2.5 text-[var(--tn-highlight)]" /> : <EyeOff className="h-2.5 w-2.5" />}
                        <span>Hidden</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); updateView(v.id, { showCenterlines: !v.showCenterlines }); }}
                        className="inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <span>{v.showCenterlines ? '●' : '○'} CL</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); updateView(v.id, { showCenterMarks: !v.showCenterMarks }); }}
                        className="inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <span>{v.showCenterMarks ? '●' : '○'} CM</span>
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )}

            {rightTab === 'revs' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    commitSheet({
                      ...sheet,
                      revisions: [
                        ...sheet.revisions,
                        {
                          id: `rev-${Date.now()}`,
                          rev: String.fromCharCode(65 + sheet.revisions.length),
                          date: new Date().toISOString().slice(0, 10),
                          description: 'Updated model geometry',
                          author: sheet.author,
                        },
                      ],
                    })
                  }
                  className="flex w-full items-center justify-center gap-1 rounded bg-[var(--tn-primary)] py-1 text-[11px] font-medium text-[var(--tn-on-primary)] cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add Revision Row</span>
                </button>
                {sheet.revisions.map((r) => (
                  <div key={r.id} className="rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2 space-y-1">
                    <div className="flex items-center gap-1">
                      <input
                        value={r.rev}
                        onChange={(e) =>
                          commitSheet({
                            ...sheet,
                            revisions: sheet.revisions.map((x) => (x.id === r.id ? { ...x, rev: e.target.value } : x)),
                          })
                        }
                        className="w-10 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1 py-0.5 font-mono-tech text-[10px] text-[var(--tn-text)]"
                      />
                      <input
                        value={r.date}
                        onChange={(e) =>
                          commitSheet({
                            ...sheet,
                            revisions: sheet.revisions.map((x) => (x.id === r.id ? { ...x, date: e.target.value } : x)),
                          })
                        }
                        className="flex-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1 py-0.5 font-mono-tech text-[10px] text-[var(--tn-text)]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          commitSheet({
                            ...sheet,
                            revisions: sheet.revisions.filter((x) => x.id !== r.id),
                          })
                        }
                        className="text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <input
                      value={r.description}
                      onChange={(e) =>
                        commitSheet({
                          ...sheet,
                          revisions: sheet.revisions.map((x) => (x.id === r.id ? { ...x, description: e.target.value } : x)),
                        })
                      }
                      className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 py-0.5 text-[10px] text-[var(--tn-text)]"
                    />
                  </div>
                ))}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
