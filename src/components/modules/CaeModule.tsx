import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Box,
  CheckCircle2,
  Flame,
  Grid3X3,
  Info,
  Layers,
  Play,
  Plus,
  ShieldCheck,
  Sliders,
  Wrench,
} from 'lucide-react';
import { createDefaultCaeData, runCaeSimulation } from '../../cad/caeEngine';
import { extractCamPartMesh } from '../../cad/camEngine';
import { saveProjectRecord } from '../../db/indexedDb';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type {
  CaeAnalysisKind,
  CaeBoundaryFace,
  CaeFieldView,
  CaeMaterial,
  CaeProjectData,
} from '../../types/cae';
import { CaeViewport } from '../cae/CaeViewport';

const FACES: { id: CaeBoundaryFace; label: string }[] = [
  { id: '-Z', label: '-Z Bottom' },
  { id: '+Z', label: '+Z Top' },
  { id: '-X', label: '-X Left' },
  { id: '+X', label: '+X Right' },
  { id: '-Y', label: '-Y Front' },
  { id: '+Y', label: '+Y Back' },
];

export const CaeModule: React.FC = () => {
  const project = useWorkspaceStore(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const builtBodies = useParametricStore((s) => s.builtBodies);

  const [leftTab, setLeftTab] = useState<'tree' | 'material' | 'mesh'>('tree');
  const [rightTab, setRightTab] = useState<'results' | 'dfm'>('results');
  const [fieldView, setFieldView] = useState<CaeFieldView>('stress');
  const [solveNonce, setSolveNonce] = useState(0);

  const partMesh = useMemo(
    () => extractCamPartMesh(builtBodies, project.cadObjects ?? []),
    [builtBodies, project.cadObjects],
  );

  const commitCaeData = (next: CaeProjectData) => {
    const updated = {
      ...project,
      caeData: { ...next, updatedAt: Date.now() },
      updatedAt: Date.now(),
    };
    useWorkspaceStore.setState((s) => ({
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    void saveProjectRecord(updated);
  };

  useEffect(() => {
    if (!project.caeData) {
      commitCaeData(createDefaultCaeData(project.material));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const caeData: CaeProjectData = useMemo(
    () => project.caeData ?? createDefaultCaeData(project.material),
    [project.caeData, project.material],
  );

  const activeMaterial: CaeMaterial =
    caeData.materials.find((m) => m.id === caeData.activeMaterialId) ?? caeData.materials[0];

  // Auto-select appropriate default contour view when analysis type changes
  const setAnalysisKind = (kind: CaeAnalysisKind) => {
    commitCaeData({ ...caeData, analysisKind: kind });
    if (kind === 'structural') setFieldView('stress');
    else if (kind === 'thermal') setFieldView('temperature');
    else if (kind === 'modal') setFieldView('mode-shape');
    else setFieldView('nominal');
  };

  // Run genuine solver on CAD geometry + material + BCs
  const sim = useMemo(() => {
    void solveNonce;
    return runCaeSimulation(
      caeData,
      builtBodies,
      project.cadObjects ?? [],
      project.parametricFeatures ?? [],
    );
  }, [caeData, builtBodies, project.cadObjects, project.parametricFeatures, solveNonce]);

  const addCustomMaterial = () => {
    const mat: CaeMaterial = {
      ...activeMaterial,
      id: `mat-custom-${Date.now().toString(36)}`,
      name: `Custom Alloy ${caeData.materials.filter((m) => m.isCustom).length + 1}`,
      category: 'custom',
      isCustom: true,
    };
    commitCaeData({
      ...caeData,
      materials: [...caeData.materials, mat],
      activeMaterialId: mat.id,
    });
    pushToast(`Created editable custom material "${mat.name}".`, 'success');
  };

  const updateActiveMaterial = (patch: Partial<CaeMaterial>) => {
    commitCaeData({
      ...caeData,
      materials: caeData.materials.map((m) =>
        m.id === activeMaterial.id ? { ...m, ...patch } : m,
      ),
    });
  };

  const dfmCritical = sim.dfm.issues.filter((i) => i.severity === 'critical').length;
  const dfmWarnings = sim.dfm.issues.filter((i) => i.severity === 'warning').length;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--tn-viewport-bg)]">
      {/* Top CAE Header Strip */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--tn-border)] bg-[var(--tn-panel)] px-3 py-1.5">
        <div className="flex items-center gap-2 text-[11px] min-w-0">
          <span className="font-display font-semibold text-[var(--tn-text)]">
            CAE Simulation &amp; DFM
          </span>
          <span className="text-[var(--tn-text-subtle)]">·</span>
          <span className="truncate font-mono-tech text-[10px] text-[var(--tn-text-muted)]">
            {sim.hasRealGeometry ? partMesh.sourceLabel : 'Fallback Envelope (No CAD solid)'} ·{' '}
            {activeMaterial.name}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['structural', 'thermal', 'modal', 'motion'] as CaeAnalysisKind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setAnalysisKind(k)}
              className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium capitalize cursor-pointer ${
                caeData.analysisKind === k
                  ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                  : 'border-[var(--tn-border)] bg-[var(--tn-panel-alt)] text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
              }`}
            >
              {k === 'structural' && <Layers className="h-3 w-3" />}
              {k === 'thermal' && <Flame className="h-3 w-3" />}
              {k === 'modal' && <Activity className="h-3 w-3" />}
              {k === 'motion' && <Play className="h-3 w-3" />}
              <span>{k}</span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => {
              setSolveNonce((n) => n + 1);
              pushToast(
                `Solved ${caeData.analysisKind} study in ${sim.solveTimeMs.toFixed(0)} ms (${sim.meshStats.voxelCount} elements).`,
                'success',
              );
            }}
            className="inline-flex h-7 items-center gap-1 rounded bg-[var(--tn-primary)] px-2.5 text-[11px] font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
          >
            <Play className="h-3 w-3" />
            <span>Solve</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRightTab('dfm');
              setFieldView('dfm-thickness');
            }}
            className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[10px] font-mono-tech font-semibold cursor-pointer ${
              dfmCritical > 0
                ? 'border-red-500/50 bg-red-950/30 text-red-400'
                : dfmWarnings > 0
                  ? 'border-amber-500/50 bg-amber-950/30 text-amber-400'
                  : 'border-emerald-500/40 bg-emerald-950/20 text-emerald-400'
            }`}
          >
            <Wrench className="h-3 w-3" />
            <span>DFM ({dfmCritical + dfmWarnings})</span>
          </button>
        </div>
      </div>

      {/* Main 3-Pane Body */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-hidden">
        {/* Left Simulation Project Tree & Setup */}
        <aside className="flex h-[32%] lg:h-full w-full lg:w-72 shrink-0 flex-col border-b lg:border-b-0 lg:border-r border-[var(--tn-border)] bg-[var(--tn-panel-alt)] min-h-0">
          <div className="grid grid-cols-3 border-b border-[var(--tn-border)] text-[10px] font-semibold shrink-0">
            {([
              ['tree', 'Study Tree'],
              ['material', 'Materials'],
              ['mesh', 'Mesh & Solver'],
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

          <div className="tn-scrollbar flex-1 overflow-y-auto p-2.5 space-y-3 text-[11px] min-h-0">
            {leftTab === 'tree' && (
              <>
                {/* Compact Simulation Tree */}
                <section className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5 space-y-1.5">
                  <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
                    Simulation Hierarchy
                  </div>
                  <div className="space-y-1 text-[10px] text-[var(--tn-text-muted)]">
                    <div className="flex items-center justify-between">
                      <span>Geometry</span>
                      <span className="font-mono-tech text-[var(--tn-text)]">
                        {partMesh.triangleCount} tris
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Material</span>
                      <span className="font-mono-tech text-[var(--tn-highlight)] truncate max-w-[140px]">
                        {activeMaterial.name}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>3D Voxel Mesh</span>
                      <span className="font-mono-tech text-[var(--tn-text)]">
                        {sim.meshStats.voxelCount} elems ({sim.elementSizeMm.toFixed(1)}mm)
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Solver Status</span>
                      <span className={sim.converged ? 'text-emerald-400' : 'text-amber-400'}>
                        {sim.converged ? 'Converged' : `${sim.iterationsRun} iters`}
                      </span>
                    </div>
                  </div>
                </section>

                {/* Fixed Constraint */}
                {caeData.analysisKind !== 'motion' && (
                  <section className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5 space-y-2">
                    <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
                      Constraints &amp; Boundary Conditions
                    </div>
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Fixed Support Face (u = 0)</span>
                      <select
                        value={caeData.boundary.fixedFace}
                        onChange={(e) =>
                          commitCaeData({
                            ...caeData,
                            boundary: {
                              ...caeData.boundary,
                              fixedFace: e.target.value as CaeBoundaryFace,
                            },
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
                      >
                        {FACES.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </section>
                )}

                {/* Structural Load Controls */}
                {caeData.analysisKind === 'structural' && (
                  <section className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5 space-y-2">
                    <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
                      Structural Force Load
                    </div>
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Loaded Face</span>
                      <select
                        value={caeData.boundary.loadFace}
                        onChange={(e) =>
                          commitCaeData({
                            ...caeData,
                            boundary: {
                              ...caeData.boundary,
                              loadFace: e.target.value as CaeBoundaryFace,
                            },
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
                      >
                        {FACES.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['Fx', 'Fy', 'Fz'] as const).map((ax, i) => (
                        <label key={ax} className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                          <span>{ax} (N)</span>
                          <input
                            type="number"
                            step={500}
                            value={caeData.boundary.forceVectorN[i]}
                            onChange={(e) => {
                              const next: [number, number, number] = [...caeData.boundary.forceVectorN];
                              next[i] = parseFloat(e.target.value) || 0;
                              commitCaeData({
                                ...caeData,
                                boundary: { ...caeData.boundary, forceVectorN: next },
                              });
                            }}
                            className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 font-mono-tech text-[11px] text-[var(--tn-text)]"
                          />
                        </label>
                      ))}
                    </div>
                  </section>
                )}

                {/* Thermal Boundary Controls */}
                {caeData.analysisKind === 'thermal' && (
                  <section className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5 space-y-2">
                    <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
                      Thermal Loads &amp; Convection
                    </div>
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Heat Source Face</span>
                      <select
                        value={caeData.boundary.heatSourceFace}
                        onChange={(e) =>
                          commitCaeData({
                            ...caeData,
                            boundary: {
                              ...caeData.boundary,
                              heatSourceFace: e.target.value as CaeBoundaryFace,
                            },
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
                      >
                        {FACES.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                        <span>Source °C</span>
                        <input
                          type="number"
                          step={5}
                          value={caeData.boundary.heatSourceTempC}
                          onChange={(e) =>
                            commitCaeData({
                              ...caeData,
                              boundary: {
                                ...caeData.boundary,
                                heatSourceTempC: parseFloat(e.target.value) || 25,
                              },
                            })
                          }
                          className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                        <span>Heat Power (W)</span>
                        <input
                          type="number"
                          min={0}
                          step={10}
                          value={caeData.boundary.heatPowerW}
                          onChange={(e) =>
                            commitCaeData({
                              ...caeData,
                              boundary: {
                                ...caeData.boundary,
                                heatPowerW: Math.max(0, parseFloat(e.target.value) || 0),
                              },
                            })
                          }
                          className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                        <span>Ambient °C</span>
                        <input
                          type="number"
                          step={2}
                          value={caeData.boundary.ambientTempC}
                          onChange={(e) =>
                            commitCaeData({
                              ...caeData,
                              boundary: {
                                ...caeData.boundary,
                                ambientTempC: parseFloat(e.target.value) || 22,
                              },
                            })
                          }
                          className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                        <span>Conv h (W/m²K)</span>
                        <input
                          type="number"
                          min={1}
                          step={5}
                          value={caeData.boundary.convectionCoeffWm2K}
                          onChange={(e) =>
                            commitCaeData({
                              ...caeData,
                              boundary: {
                                ...caeData.boundary,
                                convectionCoeffWm2K: Math.max(1, parseFloat(e.target.value) || 5),
                              },
                            })
                          }
                          className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                        />
                      </label>
                    </div>
                  </section>
                )}

                {/* Motion Joint Controls */}
                {caeData.analysisKind === 'motion' && (
                  <section className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5 space-y-2">
                    <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
                      Mechanism Joint Settings
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                        <span>Joint Type</span>
                        <select
                          value={caeData.motion.jointType}
                          onChange={(e) =>
                            commitCaeData({
                              ...caeData,
                              motion: {
                                ...caeData.motion,
                                jointType: e.target.value as 'revolute' | 'prismatic',
                              },
                            })
                          }
                          className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
                        >
                          <option value="revolute">Revolute (°)</option>
                          <option value="prismatic">Prismatic (mm)</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                        <span>Axis</span>
                        <select
                          value={caeData.motion.axis}
                          onChange={(e) =>
                            commitCaeData({
                              ...caeData,
                              motion: {
                                ...caeData.motion,
                                axis: e.target.value as 'X' | 'Y' | 'Z',
                              },
                            })
                          }
                          className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
                        >
                          <option value="X">X Axis</option>
                          <option value="Y">Y Axis</option>
                          <option value="Z">Z Axis</option>
                        </select>
                      </label>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                        <span>Min</span>
                        <input
                          type="number"
                          step={5}
                          value={caeData.motion.rangeMin}
                          onChange={(e) =>
                            commitCaeData({
                              ...caeData,
                              motion: { ...caeData.motion, rangeMin: parseFloat(e.target.value) || 0 },
                            })
                          }
                          className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 font-mono-tech text-[11px] text-[var(--tn-text)]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                        <span>Max</span>
                        <input
                          type="number"
                          step={5}
                          value={caeData.motion.rangeMax}
                          onChange={(e) =>
                            commitCaeData({
                              ...caeData,
                              motion: { ...caeData.motion, rangeMax: parseFloat(e.target.value) || 0 },
                            })
                          }
                          className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 font-mono-tech text-[11px] text-[var(--tn-text)]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                        <span>Freq Hz</span>
                        <input
                          type="number"
                          min={0.1}
                          step={0.1}
                          value={caeData.motion.frequencyHz}
                          onChange={(e) =>
                            commitCaeData({
                              ...caeData,
                              motion: {
                                ...caeData.motion,
                                frequencyHz: Math.max(0.1, parseFloat(e.target.value) || 0.5),
                              },
                            })
                          }
                          className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 font-mono-tech text-[11px] text-[var(--tn-text)]"
                        />
                      </label>
                    </div>
                  </section>
                )}

                {/* Display Deformation Scale */}
                {caeData.analysisKind !== 'motion' && (
                  <section className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[var(--tn-text-muted)]">Deformation Scale</span>
                      <span className="font-mono-tech text-[var(--tn-text)]">
                        {caeData.deformScale}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={60}
                      step={1}
                      value={caeData.deformScale}
                      onChange={(e) =>
                        commitCaeData({ ...caeData, deformScale: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full accent-[var(--tn-primary)] cursor-pointer"
                    />
                  </section>
                )}
              </>
            )}

            {leftTab === 'material' && (
              <>
                <button
                  type="button"
                  onClick={addCustomMaterial}
                  className="flex h-7 w-full items-center justify-center gap-1 rounded bg-[var(--tn-primary)] text-[11px] font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New Custom Material</span>
                </button>

                <div className="divide-y divide-[var(--tn-border)] rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)]">
                  {caeData.materials.map((mat) => {
                    const active = mat.id === activeMaterial.id;
                    return (
                      <div
                        key={mat.id}
                        onClick={() => commitCaeData({ ...caeData, activeMaterialId: mat.id })}
                        className={`px-2.5 py-2 cursor-pointer ${
                          active ? 'bg-[var(--tn-surface-active)]' : 'hover:bg-[var(--tn-surface-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-[var(--tn-text)]">{mat.name}</span>
                          <span className="font-mono-tech text-[9px] uppercase text-[var(--tn-text-subtle)]">
                            {mat.category}
                          </span>
                        </div>
                        <div className="font-mono-tech text-[10px] text-[var(--tn-text-subtle)]">
                          ρ {mat.densityKgM3} · E {mat.youngsModulusGPa} GPa · k {mat.thermalConductivityWmK} W/mK
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Editable Material Properties */}
                <section className="space-y-2 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5">
                  <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
                    Edit Material Properties
                  </div>
                  <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                    <span>Name</span>
                    <input
                      type="text"
                      value={activeMaterial.name}
                      onChange={(e) => updateActiveMaterial({ name: e.target.value })}
                      className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] text-[var(--tn-text)]"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Density (kg/m³)</span>
                      <input
                        type="number"
                        min={50}
                        step={50}
                        value={activeMaterial.densityKgM3}
                        onChange={(e) =>
                          updateActiveMaterial({
                            densityKgM3: Math.max(50, parseFloat(e.target.value) || 1000),
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Young&apos;s E (GPa)</span>
                      <input
                        type="number"
                        min={0.1}
                        step={1}
                        value={activeMaterial.youngsModulusGPa}
                        onChange={(e) =>
                          updateActiveMaterial({
                            youngsModulusGPa: Math.max(0.1, parseFloat(e.target.value) || 1),
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Poisson&apos;s ν</span>
                      <input
                        type="number"
                        min={0.05}
                        max={0.48}
                        step={0.01}
                        value={activeMaterial.poissonsRatio}
                        onChange={(e) =>
                          updateActiveMaterial({
                            poissonsRatio: Math.min(0.48, Math.max(0.05, parseFloat(e.target.value) || 0.3)),
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Yield σy (MPa)</span>
                      <input
                        type="number"
                        min={5}
                        step={10}
                        value={activeMaterial.yieldStrengthMPa}
                        onChange={(e) =>
                          updateActiveMaterial({
                            yieldStrengthMPa: Math.max(5, parseFloat(e.target.value) || 50),
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                      />
                    </label>
                  </div>
                  <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                    <span>Thermal Conductivity k (W/m·K)</span>
                    <input
                      type="number"
                      min={0.05}
                      step={5}
                      value={activeMaterial.thermalConductivityWmK}
                      onChange={(e) =>
                        updateActiveMaterial({
                          thermalConductivityWmK: Math.max(0.05, parseFloat(e.target.value) || 1),
                        })
                      }
                      className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                    />
                  </label>
                </section>
              </>
            )}

            {leftTab === 'mesh' && (
              <>
                <section className="space-y-2 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5">
                  <div className="font-display text-[11px] font-semibold text-[var(--tn-text)] flex items-center gap-1.5">
                    <Grid3X3 className="h-3.5 w-3.5 text-[var(--tn-highlight)]" />
                    <span>Mesh Generation &amp; Refinement</span>
                  </div>
                  <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                    <span>Target Element Size (mm)</span>
                    <input
                      type="number"
                      min={2}
                      max={40}
                      step={1}
                      value={caeData.mesh.elementSizeMm}
                      onChange={(e) =>
                        commitCaeData({
                          ...caeData,
                          mesh: {
                            ...caeData.mesh,
                            elementSizeMm: Math.min(40, Math.max(2, parseFloat(e.target.value) || 10)),
                          },
                        })
                      }
                      className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                    />
                  </label>
                  <div>
                    <div className="mb-1 text-[10px] text-[var(--tn-text-subtle)]">Refinement Level</div>
                    <div className="grid grid-cols-3 gap-1">
                      {([1, 2, 3] as const).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() =>
                            commitCaeData({
                              ...caeData,
                              mesh: { ...caeData.mesh, refinementLevel: lvl },
                            })
                          }
                          className={`h-7 rounded border font-mono-tech text-[10px] cursor-pointer ${
                            caeData.mesh.refinementLevel === lvl
                              ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                              : 'border-[var(--tn-border)] text-[var(--tn-text-muted)]'
                          }`}
                        >
                          {lvl === 1 ? 'Coarse' : lvl === 2 ? 'Medium' : 'Fine'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--tn-text-muted)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={caeData.mesh.showMeshEdges}
                      onChange={(e) =>
                        commitCaeData({
                          ...caeData,
                          mesh: { ...caeData.mesh, showMeshEdges: e.target.checked },
                        })
                      }
                    />
                    <span>Show wireframe voxel grid</span>
                  </label>
                </section>

                <section className="space-y-1.5 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5 text-[10px] font-mono-tech">
                  <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
                    Mesh Quality Report
                  </div>
                  <div className="flex justify-between text-[var(--tn-text-muted)]">
                    <span>Hex Voxels / DOFs</span>
                    <span className="text-[var(--tn-text)]">
                      {sim.meshStats.voxelCount} / {sim.meshStats.nodeCount}
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--tn-text-muted)]">
                    <span>Actual Element h</span>
                    <span className="text-[var(--tn-text)]">
                      {sim.meshStats.elementSizeMm.toFixed(2)} mm
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--tn-text-muted)]">
                    <span>CAD Tri Aspect (avg/max)</span>
                    <span className="text-[var(--tn-text)]">
                      {sim.meshStats.meanAspectRatio.toFixed(1)} / {sim.meshStats.maxAspectRatio.toFixed(1)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--tn-text-muted)]">
                    <span>Volume Match Error</span>
                    <span className="text-[var(--tn-text)]">
                      {sim.meshStats.volumeDiscrepancyPct.toFixed(1)}%
                    </span>
                  </div>
                </section>

                <section className="space-y-2 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5">
                  <div className="font-display text-[11px] font-semibold text-[var(--tn-text)] flex items-center gap-1.5">
                    <Sliders className="h-3.5 w-3.5 text-[var(--tn-highlight)]" />
                    <span>Solver Settings</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Max Iters</span>
                      <input
                        type="number"
                        min={40}
                        max={400}
                        step={20}
                        value={caeData.solver.maxIterations}
                        onChange={(e) =>
                          commitCaeData({
                            ...caeData,
                            solver: {
                              ...caeData.solver,
                              maxIterations: Math.min(400, Math.max(40, parseInt(e.target.value, 10) || 180)),
                            },
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                      <span>Tolerance</span>
                      <select
                        value={caeData.solver.tolerance}
                        onChange={(e) =>
                          commitCaeData({
                            ...caeData,
                            solver: { ...caeData.solver, tolerance: parseFloat(e.target.value) },
                          })
                        }
                        className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 font-mono-tech text-[11px] text-[var(--tn-text)] cursor-pointer"
                      >
                        <option value={1e-3}>1e-3 (Fast)</option>
                        <option value={1e-4}>1e-4 (Standard)</option>
                        <option value={1e-5}>1e-5 (Tight)</option>
                      </select>
                    </label>
                  </div>
                </section>
              </>
            )}
          </div>
        </aside>

        {/* Center 3D CAE Viewport + Solver Honesty Banner */}
        <section className="flex flex-1 flex-col min-w-0 min-h-[260px]">
          <div className="relative flex-1 min-h-0">
            <CaeViewport
              partMesh={partMesh}
              sim={sim}
              caeData={caeData}
              fieldView={fieldView}
            />
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--tn-border)] bg-[var(--tn-panel)] px-3 py-1.5 text-[10px]">
            <div className="flex items-center gap-2 text-[var(--tn-text-muted)]">
              <Info className="h-3.5 w-3.5 shrink-0 text-[var(--tn-highlight)]" />
              <span>{sim.solverMethodLabel}</span>
            </div>
            <span className="font-mono-tech text-[var(--tn-text-subtle)]">
              Res {sim.residual.toExponential(1)} · {sim.iterationsRun} iters
            </span>
          </div>
        </section>

        {/* Right Results Viewer & DFM Report */}
        <aside className="flex h-[32%] lg:h-full w-full lg:w-[350px] shrink-0 flex-col border-t lg:border-t-0 lg:border-l border-[var(--tn-border)] bg-[var(--tn-panel-alt)] min-h-0">
          <div className="grid grid-cols-2 border-b border-[var(--tn-border)] text-[10px] font-semibold shrink-0">
            {([
              ['results', 'Simulation Results'],
              ['dfm', `DFM Check (${dfmCritical + dfmWarnings})`],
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

          <div className="tn-scrollbar flex-1 overflow-y-auto p-3 space-y-3 text-[11px] min-h-0">
            {rightTab === 'results' && (
              <>
                {/* Contour selector */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold text-[var(--tn-text-subtle)]">
                    Result Field Contour
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ['stress', 'Stress'],
                        ['displacement', 'Disp'],
                        ['strain', 'Strain'],
                        ['safety-factor', 'Safety SF'],
                        ['temperature', 'Temp °C'],
                        ['heat-flux', 'Heat Flux'],
                        ['mode-shape', 'Mode Shape'],
                        ['mesh', 'Mesh'],
                        ['nominal', 'Nominal'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setFieldView(id)}
                        className={`rounded border px-1.5 py-1 text-[10px] font-medium cursor-pointer ${
                          fieldView === id
                            ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                            : 'border-[var(--tn-border)] bg-[var(--tn-panel)] text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Colorbar scale */}
                <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5 space-y-1.5">
                  <div className="flex justify-between font-mono-tech text-[10px] text-[var(--tn-text-muted)]">
                    <span>
                      {fieldView === 'temperature'
                        ? `${sim.minTempC.toFixed(1)} °C`
                        : fieldView === 'safety-factor'
                          ? 'Yield (<1.25)'
                          : '0'}
                    </span>
                    <span className="font-semibold text-[var(--tn-text)] uppercase">{fieldView}</span>
                    <span>
                      {fieldView === 'stress'
                        ? `${sim.maxStressMPa.toFixed(1)} MPa`
                        : fieldView === 'displacement'
                          ? `${sim.maxDisplacementMm.toFixed(3)} mm`
                          : fieldView === 'strain'
                            ? sim.maxStrain.toExponential(2)
                            : fieldView === 'temperature'
                              ? `${sim.maxTempC.toFixed(1)} °C`
                              : fieldView === 'heat-flux'
                                ? `${(sim.maxHeatFluxWm2 / 1000).toFixed(1)} kW/m²`
                                : fieldView === 'safety-factor'
                                  ? 'Safe (≥2.2×)'
                                  : ''}
                    </span>
                  </div>
                  <div
                    className="h-2.5 w-full rounded-sm"
                    style={{
                      background:
                        fieldView === 'safety-factor'
                          ? 'linear-gradient(90deg, #ef4444 0%, #f59e0b 50%, #22c55e 100%)'
                          : 'linear-gradient(90deg, #1d4ed8 0%, #22d3ee 35%, #84cc16 60%, #f59e0b 82%, #ef4444 100%)',
                    }}
                  />
                </div>

                {/* Structural Readout */}
                <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] divide-y divide-[var(--tn-border)] text-[11px]">
                  <div className="flex justify-between px-2.5 py-2">
                    <span className="text-[var(--tn-text-muted)]">Peak von Mises Stress</span>
                    <span className="font-mono-tech font-semibold text-[var(--tn-text)]">
                      {sim.maxStressMPa.toFixed(2)} MPa
                    </span>
                  </div>
                  <div className="flex justify-between px-2.5 py-2">
                    <span className="text-[var(--tn-text-muted)]">Max Displacement</span>
                    <span className="font-mono-tech font-semibold text-[var(--tn-text)]">
                      {sim.maxDisplacementMm.toFixed(4)} mm
                    </span>
                  </div>
                  <div className="flex justify-between px-2.5 py-2">
                    <span className="text-[var(--tn-text-muted)]">Peak Strain</span>
                    <span className="font-mono-tech font-semibold text-[var(--tn-text)]">
                      {sim.maxStrain.toExponential(2)}
                    </span>
                  </div>
                  <div className="flex justify-between px-2.5 py-2">
                    <span className="text-[var(--tn-text-muted)]">Min Safety Factor</span>
                    <span
                      className={`font-mono-tech font-semibold ${
                        sim.minSafetyFactor >= 2
                          ? 'text-emerald-400'
                          : sim.minSafetyFactor >= 1.25
                            ? 'text-amber-400'
                            : 'text-red-400'
                      }`}
                    >
                      {sim.minSafetyFactor.toFixed(2)} ×
                    </span>
                  </div>
                </div>

                {/* Thermal Readout */}
                <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] divide-y divide-[var(--tn-border)] text-[11px]">
                  <div className="flex justify-between px-2.5 py-2">
                    <span className="text-[var(--tn-text-muted)]">Thermal Temp Range</span>
                    <span className="font-mono-tech font-semibold text-[var(--tn-text)]">
                      {sim.minTempC.toFixed(1)} – {sim.maxTempC.toFixed(1)} °C
                    </span>
                  </div>
                  <div className="flex justify-between px-2.5 py-2">
                    <span className="text-[var(--tn-text-muted)]">Peak Heat Flux</span>
                    <span className="font-mono-tech font-semibold text-[var(--tn-text)]">
                      {(sim.maxHeatFluxWm2 / 1000).toFixed(2)} kW/m²
                    </span>
                  </div>
                </div>

                {/* Modal Natural Frequencies */}
                <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5 space-y-1.5">
                  <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
                    Modal Natural Frequencies
                  </div>
                  <div className="space-y-1">
                    {sim.modes.map((m, idx) => {
                      const active = caeData.activeModeIndex === idx && fieldView === 'mode-shape';
                      return (
                        <button
                          key={m.modeNumber}
                          type="button"
                          onClick={() => {
                            commitCaeData({ ...caeData, analysisKind: 'modal', activeModeIndex: idx });
                            setFieldView('mode-shape');
                          }}
                          className={`flex w-full items-center justify-between rounded border px-2 py-1 text-[10px] font-mono-tech cursor-pointer ${
                            active
                              ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                              : 'border-[var(--tn-border)] text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                          }`}
                        >
                          <span>Mode {m.modeNumber}</span>
                          <span>{m.frequencyHz.toFixed(1)} Hz</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {rightTab === 'dfm' && (
              <>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFieldView('dfm-thickness')}
                    className={`h-7 rounded border text-[10px] font-semibold cursor-pointer ${
                      fieldView === 'dfm-thickness'
                        ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                        : 'border-[var(--tn-border)] bg-[var(--tn-panel)] text-[var(--tn-text-muted)]'
                    }`}
                  >
                    View Wall Map
                  </button>
                  <button
                    type="button"
                    onClick={() => setFieldView('dfm-draft')}
                    className={`h-7 rounded border text-[10px] font-semibold cursor-pointer ${
                      fieldView === 'dfm-draft'
                        ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                        : 'border-[var(--tn-border)] bg-[var(--tn-panel)] text-[var(--tn-text-muted)]'
                    }`}
                  >
                    View Draft / Undercuts
                  </button>
                </div>

                {/* DFM Threshold Settings */}
                <div className="grid grid-cols-2 gap-1.5 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2">
                  <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                    <span>Min Wall (mm)</span>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={caeData.dfm.minWallTargetMm}
                      onChange={(e) =>
                        commitCaeData({
                          ...caeData,
                          dfm: {
                            ...caeData.dfm,
                            minWallTargetMm: Math.max(0.5, parseFloat(e.target.value) || 1.5),
                          },
                        })
                      }
                      className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)]"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
                    <span>Pull Axis</span>
                    <select
                      value={caeData.dfm.pullDirection}
                      onChange={(e) =>
                        commitCaeData({
                          ...caeData,
                          dfm: { ...caeData.dfm, pullDirection: e.target.value as 'X' | 'Y' | 'Z' },
                        })
                      }
                      className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
                    >
                      <option value="Z">Z Axis</option>
                      <option value="Y">Y Axis</option>
                      <option value="X">X Axis</option>
                    </select>
                  </label>
                </div>

                {/* Real Geometry & Mass Usage */}
                <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] divide-y divide-[var(--tn-border)] text-[10px] font-mono-tech">
                  <div className="flex justify-between px-2.5 py-2">
                    <span className="text-[var(--tn-text-muted)]">Exact Volume</span>
                    <span className="text-[var(--tn-text)]">
                      {(sim.dfm.exactVolumeMm3 / 1000).toFixed(2)} cm³
                    </span>
                  </div>
                  <div className="flex justify-between px-2.5 py-2">
                    <span className="text-[var(--tn-text-muted)]">Mass ({activeMaterial.densityKgM3} kg/m³)</span>
                    <span className="text-[var(--tn-highlight)] font-semibold">
                      {(sim.dfm.massKg * 1000).toFixed(1)} g ({sim.dfm.massKg.toFixed(3)} kg)
                    </span>
                  </div>
                  <div className="flex justify-between px-2.5 py-2">
                    <span className="text-[var(--tn-text-muted)]">Buy-to-Fly / Scrap</span>
                    <span className="text-[var(--tn-text)]">
                      {sim.dfm.buyToFlyRatio.toFixed(2)}:1 ({sim.dfm.scrapFractionPct.toFixed(0)}% chips)
                    </span>
                  </div>
                  <div className="flex justify-between px-2.5 py-2">
                    <span className="text-[var(--tn-text-muted)]">Min / Avg Wall</span>
                    <span className="text-[var(--tn-text)]">
                      {sim.dfm.minWallMm !== null ? `${sim.dfm.minWallMm.toFixed(2)} / ${sim.dfm.avgWallMm?.toFixed(1)} mm` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between px-2.5 py-2">
                    <span className="text-[var(--tn-text-muted)]">Undercut Tris</span>
                    <span className={sim.dfm.undercutFaceCount > 0 ? 'text-amber-400' : 'text-emerald-400'}>
                      {sim.dfm.undercutFaceCount}
                    </span>
                  </div>
                </div>

                {/* Holes Audit */}
                {sim.dfm.holes.length > 0 && (
                  <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5 space-y-1">
                    <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
                      Hole Checks ({sim.dfm.holes.length})
                    </div>
                    {sim.dfm.holes.map((h, i) => (
                      <div key={i} className="flex items-center justify-between text-[10px]">
                        <span className="truncate text-[var(--tn-text-muted)]">
                          {h.source} (Ø{h.diameterMm.toFixed(1)})
                        </span>
                        <span
                          className={`font-mono-tech ${
                            h.status === 'critical'
                              ? 'text-red-400'
                              : h.status === 'warning'
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                          }`}
                        >
                          L/D {h.ldRatio.toFixed(1)}×
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* DFM Findings */}
                <div className="space-y-1.5">
                  {sim.dfm.issues.length === 0 ? (
                    <div className="flex items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-950/20 p-2.5 text-[11px] text-emerald-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>All wall, hole, draft, and undercut checks passed.</span>
                    </div>
                  ) : (
                    sim.dfm.issues.map((iss, i) => (
                      <div
                        key={i}
                        className={`rounded-md border p-2 text-[10px] ${
                          iss.severity === 'critical'
                            ? 'border-red-500/40 bg-red-950/25 text-red-200'
                            : iss.severity === 'warning'
                              ? 'border-amber-500/40 bg-amber-950/20 text-amber-200'
                              : 'border-[var(--tn-border)] bg-[var(--tn-panel)] text-[var(--tn-text-muted)]'
                        }`}
                      >
                        <div className="flex items-start gap-1.5 font-semibold">
                          {iss.severity === 'critical' ? (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-400 mt-0.5" />
                          ) : iss.severity === 'warning' ? (
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-400 mt-0.5" />
                          ) : (
                            <Box className="h-3.5 w-3.5 shrink-0 text-[var(--tn-highlight)] mt-0.5" />
                          )}
                          <span>{iss.message}</span>
                        </div>
                        <div className="mt-1 pl-5 opacity-80">{iss.recommendation}</div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
