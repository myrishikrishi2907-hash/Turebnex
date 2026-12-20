import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Circle,
  Download,
  Info,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  CAM_OP_LABELS,
  computeAutoStockFromBounds,
  computeRemovalMetrics,
  createDefaultCamData,
  createDefaultCamOp,
  extractCamPartMesh,
  generateCamProgram,
  resetStockGrid,
  stepStockRemoval,
} from '../../cad/camEngine';
import { generateGcode, POST_PROCESSORS } from '../../cad/camPostProcessors';
import { saveProjectRecord } from '../../db/indexedDb';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type {
  CamMachineSetup,
  CamOpConfig,
  CamOperationType,
  CamPostProcessorId,
  CamProjectData,
  CamTool,
} from '../../types/cam';
import type { SketchFeature } from '../../types/parametric';
import { MachineAndStockPanel, ToolLibraryPanel } from '../cam/CamSetupPanels';
import { CamViewport } from '../cam/CamViewport';
import { GCodeEditor } from '../cam/GCodeEditor';

export const CamModule: React.FC = () => {
  const project = useWorkspaceStore(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const builtBodies = useParametricStore((s) => s.builtBodies);

  const [leftTab, setLeftTab] = useState<'ops' | 'setup' | 'tools'>('ops');
  const [rightTab, setRightTab] = useState<'props' | 'gcode' | 'safety'>('props');
  const [addOpOpen, setAddOpOpen] = useState(false);

  const partMesh = useMemo(
    () => extractCamPartMesh(builtBodies, project.cadObjects ?? []),
    [builtBodies, project.cadObjects],
  );

  // Persist helper (saves project.camData to IndexedDB)
  const commitCamData = (next: CamProjectData) => {
    const updated = {
      ...project,
      camData: { ...next, updatedAt: Date.now() },
      updatedAt: Date.now(),
    };
    useWorkspaceStore.setState((s) => ({
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    void saveProjectRecord(updated);
  };

  // Ensure active project has full CamProjectData derived from actual CAD bounds
  useEffect(() => {
    if (!project.camData) {
      const initial = createDefaultCamData(project.material, partMesh);
      commitCamData(initial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const camData: CamProjectData = useMemo(
    () => project.camData ?? createDefaultCamData(project.material, partMesh),
    [project.camData, project.material, partMesh],
  );

  const [selectedOpId, setSelectedOpId] = useState<string | null>(
    camData.operations[0]?.id ?? null,
  );
  const selectedOp =
    camData.operations.find((o) => o.id === selectedOpId) ?? camData.operations[0] ?? null;

  const sketches = useMemo(
    () =>
      (project.parametricFeatures ?? []).filter((f): f is SketchFeature => f.kind === 'sketch'),
    [project.parametricFeatures],
  );

  // Real toolpath generation & heightfield computation
  const program = useMemo(
    () =>
      generateCamProgram(
        camData,
        builtBodies,
        project.cadObjects ?? [],
        project.parametricFeatures ?? [],
      ),
    [camData, builtBodies, project.cadObjects, project.parametricFeatures],
  );

  // Real postprocessor output
  const postOutput = useMemo(
    () => generateGcode(program.segments, camData.setup, camData.tools),
    [program.segments, camData.setup, camData.tools],
  );

  // Simulation playback state (real incremental stock removal against heightfield grid)
  const [currentSegIndex, setCurrentSegIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [stockVersion, setStockVersion] = useState(0);
  const lastSimIdxRef = useRef(-1);

  const toolMap = useMemo(
    () => new Map(camData.tools.map((t) => [t.id, t])),
    [camData.tools],
  );

  // Reset stock to initial raw block when toolpath program regenerates
  useEffect(() => {
    resetStockGrid(program.grid);
    lastSimIdxRef.current = -1;
    setCurrentSegIndex(0);
    setIsPlaying(false);
    setStockVersion((v) => v + 1);
  }, [program]);

  // Apply real swept-tool material removal up to currentSegIndex
  const applyUpTo = (targetIdx: number) => {
    const segs = program.segments;
    if (segs.length === 0) return;
    const clamped = Math.max(0, Math.min(segs.length - 1, targetIdx));
    if (clamped < lastSimIdxRef.current) {
      resetStockGrid(program.grid);
      lastSimIdxRef.current = -1;
    }
    for (let i = lastSimIdxRef.current + 1; i <= clamped; i++) {
      const seg = segs[i];
      const tool = toolMap.get(seg.toolId);
      if (tool) stepStockRemoval(program.grid, seg, tool);
    }
    lastSimIdxRef.current = clamped;
    setCurrentSegIndex(clamped);
    setStockVersion((v) => v + 1);
  };

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      const step = Math.max(1, Math.round(speed));
      const next = lastSimIdxRef.current + step;
      if (next >= program.segments.length - 1) {
        applyUpTo(program.segments.length - 1);
        setIsPlaying(false);
      } else {
        applyUpTo(next);
      }
    }, 45);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, speed, program]);

  const removalMetrics = useMemo(() => {
    void stockVersion;
    const coll = program.segments.filter((s) => s.collision).length;
    const over = program.segments.filter((s) => s.overTravel).length;
    return computeRemovalMetrics(program.grid, coll, over);
  }, [program.grid, program.segments, stockVersion]);

  const errorCount = program.safetyIssues.filter((i) => i.severity === 'error').length;
  const warnCount = program.safetyIssues.filter((i) => i.severity === 'warning').length;

  const updateSetup = (setup: CamMachineSetup) => {
    commitCamData({ ...camData, setup, customGcodeOverride: null });
  };

  const updateTools = (tools: CamTool[]) => {
    commitCamData({ ...camData, tools, customGcodeOverride: null });
  };

  const updateOp = (opId: string, patch: Partial<CamOpConfig>) => {
    commitCamData({
      ...camData,
      operations: camData.operations.map((o) => (o.id === opId ? { ...o, ...patch } : o)),
      customGcodeOverride: null,
    });
  };

  const addOp = (type: CamOperationType) => {
    const partHeight = Math.max(10, partMesh.bboxMaxMm[2] - partMesh.bboxMinMm[2]);
    const op = createDefaultCamOp(type, camData.tools, camData.operations.length, partHeight);
    commitCamData({
      ...camData,
      operations: [...camData.operations, op],
      customGcodeOverride: null,
    });
    setSelectedOpId(op.id);
    setAddOpOpen(false);
    setRightTab('props');
    pushToast(`Added ${op.name}.`, 'success');
  };

  const removeOp = (opId: string) => {
    const next = camData.operations.filter((o) => o.id !== opId);
    commitCamData({ ...camData, operations: next, customGcodeOverride: null });
    if (selectedOpId === opId) setSelectedOpId(next[0]?.id ?? null);
  };

  const moveOp = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= camData.operations.length) return;
    const next = [...camData.operations];
    [next[idx], next[target]] = [next[target], next[idx]];
    commitCamData({ ...camData, operations: next, customGcodeOverride: null });
  };

  const handleFitStock = () => {
    const stock = computeAutoStockFromBounds(
      partMesh.bboxMinMm,
      partMesh.bboxMaxMm,
      camData.setup.stock.marginMm,
      camData.setup.stock.material,
    );
    const topZ = stock.positionMm[2] + stock.sizeMm[2];
    updateSetup({
      ...camData.setup,
      stock,
      safeHeights: {
        clearanceMm: Math.round(topZ + 25),
        retractMm: Math.round(topZ + 8),
        feedPlaneMm: Math.round(topZ + 2),
      },
    });
    pushToast(
      partMesh.hasRealGeometry
        ? 'Stock fitted to actual CAD solid bounds.'
        : 'No CAD solid found; fitted default stock envelope.',
      'success',
    );
  };

  const handleDownloadGcode = (code: string, ext: string) => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'program';
    a.download = `${slug}-${camData.setup.postProcessor}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast(`Exported ${a.download}.`, 'success');
  };

  const selectedOpStats = selectedOp
    ? program.opStats.find((s) => s.opId === selectedOp.id) ?? null
    : null;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--tn-viewport-bg)]">
      {/* Compact CAM Header Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--tn-border)] bg-[var(--tn-panel)] px-3 py-1.5">
        <div className="flex items-center gap-2 text-[11px] min-w-0">
          <span className="font-display font-semibold text-[var(--tn-text)]">CAM Studio</span>
          <span className="text-[var(--tn-text-subtle)]">·</span>
          <span className="truncate font-mono-tech text-[10px] text-[var(--tn-text-muted)]">
            {partMesh.hasRealGeometry
              ? `${partMesh.triangleCount.toLocaleString()} tris (${partMesh.sourceLabel})`
              : 'No CAD solid (using stock box)'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={camData.setup.postProcessor}
            onChange={(e) =>
              updateSetup({
                ...camData.setup,
                postProcessor: e.target.value as CamPostProcessorId,
              })
            }
            aria-label="CNC postprocessor"
            className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] text-[var(--tn-text)] cursor-pointer"
          >
            {POST_PROCESSORS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} (.{p.fileExtension})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleFitStock}
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Fit Stock</span>
          </button>

          <button
            type="button"
            onClick={() => {
              applyUpTo(program.segments.length - 1);
              pushToast('Completed full stock removal simulation.', 'success');
            }}
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] text-[var(--tn-highlight)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
          >
            <span>Simulate All</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadGcode(camData.customGcodeOverride ?? postOutput.code, postOutput.fileExtension)}
            className="inline-flex h-7 items-center gap-1 rounded bg-[var(--tn-primary)] px-2.5 text-[11px] font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
          >
            <Download className="h-3 w-3" />
            <span>Export G-Code</span>
          </button>

          <button
            type="button"
            onClick={() => setRightTab('safety')}
            className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[10px] font-mono-tech font-semibold cursor-pointer ${
              errorCount > 0
                ? 'border-red-500/50 bg-red-950/30 text-red-400'
                : warnCount > 0
                  ? 'border-amber-500/50 bg-amber-950/30 text-amber-400'
                  : 'border-emerald-500/40 bg-emerald-950/20 text-emerald-400'
            }`}
          >
            <ShieldAlert className="h-3 w-3" />
            <span>
              {errorCount}E · {warnCount}W
            </span>
          </button>
        </div>
      </div>

      {/* Main 3-Pane CAM Body */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-hidden">
        {/* Left Rail: Operations / Setup / Tools */}
        <aside className="flex h-[32%] lg:h-full w-full lg:w-72 shrink-0 flex-col border-b lg:border-b-0 lg:border-r border-[var(--tn-border)] bg-[var(--tn-panel-alt)] min-h-0">
          <div className="grid grid-cols-3 border-b border-[var(--tn-border)] text-[10px] font-semibold shrink-0">
            {([
              ['ops', `Ops (${camData.operations.length})`],
              ['setup', 'Machine'],
              ['tools', `Tools (${camData.tools.length})`],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setLeftTab(id)}
                className={`border-b-2 py-2 cursor-pointer ${
                  leftTab === id
                    ? 'border-[var(--tn-highlight)] bg-[var(--tn-panel)] text-[var(--tn-highlight)]'
                    : 'border-transparent text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="tn-scrollbar flex-1 overflow-y-auto min-h-0">
            {leftTab === 'ops' && (
              <div className="p-2 space-y-2">
                <button
                  type="button"
                  onClick={() => setAddOpOpen((v) => !v)}
                  className="flex h-8 w-full items-center justify-center gap-1 rounded bg-[var(--tn-primary)] text-[11px] font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Operation</span>
                </button>

                {addOpOpen && (
                  <div className="grid grid-cols-2 gap-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-1.5">
                    {(Object.keys(CAM_OP_LABELS) as CamOperationType[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => addOp(t)}
                        className="rounded border border-[var(--tn-border)] px-1.5 py-1 text-left text-[10px] text-[var(--tn-text-muted)] hover:border-[var(--tn-highlight)] hover:text-[var(--tn-text)] cursor-pointer"
                      >
                        {CAM_OP_LABELS[t]}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-1">
                  {camData.operations.map((op, idx) => {
                    const tool = toolMap.get(op.toolId);
                    const stat = program.opStats.find((s) => s.opId === op.id);
                    const isSel = selectedOp?.id === op.id;
                    const hasIssue = Boolean(
                      stat && (stat.collisionCount > 0 || stat.overTravelCount > 0),
                    );
                    return (
                      <div
                        key={op.id}
                        onClick={() => {
                          setSelectedOpId(op.id);
                          setRightTab('props');
                        }}
                        className={`rounded-md border px-2 py-2 cursor-pointer transition-colors ${
                          isSel
                            ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)]'
                            : 'border-[var(--tn-border)] bg-[var(--tn-panel)] hover:border-[var(--tn-border-strong)]'
                        } ${op.enabled ? '' : 'opacity-50'}`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateOp(op.id, { enabled: !op.enabled });
                              }}
                              className="shrink-0 cursor-pointer"
                              aria-label={op.enabled ? 'Disable operation' : 'Enable operation'}
                            >
                              {op.enabled ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--tn-highlight)]" />
                              ) : (
                                <Circle className="h-3.5 w-3.5 text-[var(--tn-text-subtle)]" />
                              )}
                            </button>
                            <div className="min-w-0">
                              <div className="truncate text-[11px] font-semibold text-[var(--tn-text)]">
                                {op.name}
                              </div>
                              <div className="truncate font-mono-tech text-[10px] text-[var(--tn-text-subtle)]">
                                {CAM_OP_LABELS[op.type]} · T{tool?.number ?? '?'} Ø{tool?.diameterMm ?? '?'}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                moveOp(idx, -1);
                              }}
                              disabled={idx === 0}
                              className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:text-[var(--tn-text)] disabled:opacity-30 cursor-pointer"
                              aria-label="Move up"
                            >
                              <ArrowUp className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                moveOp(idx, 1);
                              }}
                              disabled={idx === camData.operations.length - 1}
                              className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:text-[var(--tn-text)] disabled:opacity-30 cursor-pointer"
                              aria-label="Move down"
                            >
                              <ArrowDown className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeOp(op.id);
                              }}
                              className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:text-red-400 cursor-pointer"
                              aria-label="Delete operation"
                            >
                              <Trash2 className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        </div>
                        {stat && (
                          <div className="mt-1 flex items-center justify-between pl-5 font-mono-tech text-[9px] text-[var(--tn-text-subtle)]">
                            <span>{stat.estMinutes.toFixed(1)} min · {Math.round(stat.totalCutMm)} mm</span>
                            {hasIssue && (
                              <span className="text-red-400 font-semibold">
                                {stat.collisionCount + stat.overTravelCount} ALERT
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {leftTab === 'setup' && (
              <MachineAndStockPanel
                setup={camData.setup}
                onChangeSetup={updateSetup}
                onFitStockToCad={handleFitStock}
                hasRealGeometry={partMesh.hasRealGeometry}
              />
            )}

            {leftTab === 'tools' && (
              <ToolLibraryPanel tools={camData.tools} onChangeTools={updateTools} />
            )}
          </div>
        </aside>

        {/* Center: Real 3D Toolpath & Stock Simulation Viewport + Machining Status Bar */}
        <section className="flex flex-1 flex-col min-w-0 min-h-[260px]">
          <div className="relative flex-1 min-h-0">
            <CamViewport
              setup={camData.setup}
              partMesh={partMesh}
              grid={program.grid}
              stockVersion={stockVersion}
              segments={program.segments}
              tools={camData.tools}
              selectedOpId={selectedOp?.id ?? null}
              currentSegIndex={currentSegIndex}
              isPlaying={isPlaying}
              speed={speed}
              onPlayToggle={() => {
                if (program.segments.length === 0) return;
                if (currentSegIndex >= program.segments.length - 1) {
                  resetStockGrid(program.grid);
                  lastSimIdxRef.current = -1;
                  applyUpTo(0);
                }
                setIsPlaying((v) => !v);
              }}
              onReset={() => {
                setIsPlaying(false);
                resetStockGrid(program.grid);
                lastSimIdxRef.current = -1;
                setCurrentSegIndex(0);
                setStockVersion((v) => v + 1);
              }}
              onScrub={(idx) => {
                setIsPlaying(false);
                applyUpTo(idx);
              }}
              onSpeedChange={setSpeed}
              collisionCount={removalMetrics.collisionCount}
              overTravelCount={removalMetrics.overTravelCount}
            />
          </div>

          {/* Bottom Machining Status Panel */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[var(--tn-border)] bg-[var(--tn-panel)] px-3 py-1.5 font-mono-tech text-[10px]">
            <div className="flex flex-wrap items-center gap-3 text-[var(--tn-text-muted)]">
              <span>
                Cycle <strong className="text-[var(--tn-text)]">{program.totalEstMinutes.toFixed(1)} min</strong>
              </span>
              <span>
                Cut <strong className="text-[var(--tn-text)]">{(program.totalCutMm / 1000).toFixed(2)} m</strong>
              </span>
              <span>
                Rapid <strong className="text-[var(--tn-text)]">{(program.totalRapidMm / 1000).toFixed(2)} m</strong>
              </span>
              <span>
                Removed <strong className="text-[var(--tn-highlight)]">{(removalMetrics.removedVolumeMm3 / 1000).toFixed(1)} cm³</strong>
              </span>
              <span>
                Remaining <strong className="text-[var(--tn-text)]">{(removalMetrics.remainingVolumeMm3 / 1000).toFixed(1)} cm³</strong>
              </span>
              {removalMetrics.gougeCellCount > 0 && (
                <span className="text-red-400 font-semibold">
                  Gouge {(removalMetrics.gougeVolumeMm3 / 1000).toFixed(2)} cm³
                </span>
              )}
            </div>
            <div className="text-[10px] text-amber-400/90">
              G-code is NOT verified safe for a real CNC machine. Validate setup, tooling & post first.
            </div>
          </div>
        </section>

        {/* Right Rail: Operation Properties / G-Code Editor / Safety */}
        <aside className="flex h-[32%] lg:h-full w-full lg:w-[360px] shrink-0 flex-col border-t lg:border-t-0 lg:border-l border-[var(--tn-border)] bg-[var(--tn-panel-alt)] min-h-0">
          <div className="grid grid-cols-3 border-b border-[var(--tn-border)] text-[10px] font-semibold shrink-0">
            {([
              ['props', 'Properties'],
              ['gcode', 'G-Code'],
              ['safety', `Safety (${errorCount + warnCount})`],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRightTab(id)}
                className={`border-b-2 py-2 cursor-pointer ${
                  rightTab === id
                    ? 'border-[var(--tn-highlight)] bg-[var(--tn-panel)] text-[var(--tn-highlight)]'
                    : 'border-transparent text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="tn-scrollbar flex-1 overflow-y-auto min-h-0">
            {rightTab === 'props' && (
              selectedOp ? (
                <div className="space-y-2.5 p-3 text-[11px]">
                  <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                    <span>Operation Name</span>
                    <input
                      type="text"
                      value={selectedOp.name}
                      onChange={(e) => updateOp(selectedOp.id, { name: e.target.value })}
                      className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 text-[11px] text-[var(--tn-text)] outline-none"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Strategy</span>
                      <select
                        value={selectedOp.type}
                        onChange={(e) =>
                          updateOp(selectedOp.id, { type: e.target.value as CamOperationType })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
                      >
                        {(Object.keys(CAM_OP_LABELS) as CamOperationType[]).map((t) => (
                          <option key={t} value={t}>
                            {CAM_OP_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Cutting Tool</span>
                      <select
                        value={selectedOp.toolId}
                        onChange={(e) => updateOp(selectedOp.id, { toolId: e.target.value })}
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
                      >
                        {camData.tools.map((t) => (
                          <option key={t.id} value={t.id}>
                            T{t.number} · {t.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Target Depth (mm)</span>
                      <input
                        type="number"
                        min={0.5}
                        step={1}
                        value={selectedOp.targetDepthMm}
                        onChange={(e) =>
                          updateOp(selectedOp.id, {
                            targetDepthMm: Math.max(0.5, parseFloat(e.target.value) || 0.5),
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Stock to Leave (mm)</span>
                      <input
                        type="number"
                        min={0}
                        step={0.1}
                        value={selectedOp.stockToLeaveMm}
                        onChange={(e) =>
                          updateOp(selectedOp.id, {
                            stockToLeaveMm: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Stepover (mm)</span>
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={selectedOp.stepoverMm}
                        onChange={(e) =>
                          updateOp(selectedOp.id, {
                            stepoverMm: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Stepdown (mm)</span>
                      <input
                        type="number"
                        min={0.2}
                        step={0.5}
                        value={selectedOp.stepdownMm}
                        onChange={(e) =>
                          updateOp(selectedOp.id, {
                            stepdownMm: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                      />
                    </label>
                  </div>

                  {selectedOp.type === 'peck-drilling' && (
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Peck Increment (mm)</span>
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={selectedOp.peckDepthMm}
                        onChange={(e) =>
                          updateOp(selectedOp.id, {
                            peckDepthMm: Math.max(0.5, parseFloat(e.target.value) || 2),
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                      />
                    </label>
                  )}

                  {selectedOp.type === 'chamfer' && (
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Chamfer Width (mm)</span>
                      <input
                        type="number"
                        min={0.2}
                        step={0.2}
                        value={selectedOp.chamferWidthMm}
                        onChange={(e) =>
                          updateOp(selectedOp.id, {
                            chamferWidthMm: Math.max(0.2, parseFloat(e.target.value) || 1),
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                      />
                    </label>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Cut Direction</span>
                      <select
                        value={selectedOp.cutDirection}
                        onChange={(e) =>
                          updateOp(selectedOp.id, {
                            cutDirection: e.target.value as 'climb' | 'conventional',
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
                      >
                        <option value="climb">Climb</option>
                        <option value="conventional">Conventional</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Source Sketch</span>
                      <select
                        value={selectedOp.sourceSketchId ?? ''}
                        onChange={(e) =>
                          updateOp(selectedOp.id, {
                            sourceSketchId: e.target.value || undefined,
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
                      >
                        <option value="">Auto CAD Part Bounds</option>
                        {sketches.map((sk) => (
                          <option key={sk.id} value={sk.id}>
                            {sk.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--tn-text-muted)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedOp.useRampEntry}
                      onChange={(e) =>
                        updateOp(selectedOp.id, { useRampEntry: e.target.checked })
                      }
                    />
                    <span>Use ramp entry instead of straight plunge</span>
                  </label>

                  {selectedOpStats && (
                    <div className="space-y-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5 font-mono-tech text-[10px] text-[var(--tn-text-muted)]">
                      <div className="flex justify-between">
                        <span>Segments</span>
                        <span className="text-[var(--tn-text)]">{selectedOpStats.segmentCount}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Cut Length</span>
                        <span className="text-[var(--tn-text)]">{selectedOpStats.totalCutMm.toFixed(1)} mm</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Z Range</span>
                        <span className="text-[var(--tn-text)]">
                          {selectedOpStats.minZMm.toFixed(1)} to {selectedOpStats.maxZMm.toFixed(1)} mm
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Est. Time</span>
                        <span className="text-[var(--tn-highlight)]">{selectedOpStats.estMinutes.toFixed(2)} min</span>
                      </div>
                      {selectedOpStats.warnings.map((w, i) => (
                        <div key={i} className="pt-1 text-amber-400">
                          {w}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 text-xs text-[var(--tn-text-subtle)]">
                  Select or add a machining operation to edit parameters.
                </div>
              )
            )}

            {rightTab === 'gcode' && (
              <div className="h-full min-h-[260px]">
                <GCodeEditor
                  postOutput={postOutput}
                  setup={camData.setup}
                  customCode={camData.customGcodeOverride ?? null}
                  onChangeCustomCode={(next) =>
                    commitCamData({ ...camData, customGcodeOverride: next })
                  }
                  activeSegmentIndex={currentSegIndex}
                  onJumpToSegment={(segIdx) => {
                    setIsPlaying(false);
                    applyUpTo(segIdx);
                  }}
                  onDownload={handleDownloadGcode}
                />
              </div>
            )}

            {rightTab === 'safety' && (
              <div className="space-y-2.5 p-3 text-[11px]">
                <div className="rounded-md border border-amber-500/40 bg-amber-950/25 p-2.5 text-[11px] text-amber-200">
                  <div className="font-semibold flex items-center gap-1.5 mb-1">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                    <span>Real-Machine Disclaimer</span>
                  </div>
                  <p className="text-[10px] leading-relaxed opacity-90">
                    Generated G-code is NOT certified safe for a physical CNC machine. Always validate
                    work offsets, tool lengths, fixturing, travel limits, coolant/spindle commands,
                    and run an air-cut dry run before machining material.
                  </p>
                </div>

                <div className="space-y-1.5">
                  {program.safetyIssues.map((iss) => (
                    <div
                      key={iss.id}
                      className={`rounded-md border p-2 text-[10px] ${
                        iss.severity === 'error'
                          ? 'border-red-500/40 bg-red-950/25 text-red-200'
                          : iss.severity === 'warning'
                            ? 'border-amber-500/40 bg-amber-950/20 text-amber-200'
                            : 'border-[var(--tn-border)] bg-[var(--tn-panel)] text-[var(--tn-text-muted)]'
                      }`}
                    >
                      <div className="flex items-start gap-1.5 font-semibold">
                        {iss.severity === 'error' ? (
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-400 mt-0.5" />
                        ) : iss.severity === 'warning' ? (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400 mt-0.5" />
                        ) : (
                          <Info className="h-3.5 w-3.5 shrink-0 text-[var(--tn-highlight)] mt-0.5" />
                        )}
                        <span>{iss.message}</span>
                      </div>
                      <div className="mt-1 pl-5 opacity-80">{iss.recommendation}</div>
                    </div>
                  ))}
                </div>

                <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5 text-[10px] text-[var(--tn-text-muted)] space-y-1">
                  <div className="font-semibold text-[var(--tn-text)]">Not Implemented Yet</div>
                  <div>• Simultaneous 4/5-axis multi-axis toolpath tilting</div>
                  <div>• CNC lathe turning/threading cycles (G70/G71/G76)</div>
                  <div>• Solid-boolean undercut & tool-holder 3D collision checking</div>
                  <div>• Helical bore/thread milling & cutter radius comp (G41/G42)</div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
