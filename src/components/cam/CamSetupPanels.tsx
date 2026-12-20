import React, { useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { POST_PROCESSORS } from '../../cad/camPostProcessors';
import type {
  CamMachineSetup,
  CamMachineType,
  CamPostProcessorId,
  CamTool,
  CamToolType,
  CamWcsCode,
} from '../../types/cam';
import type { Vec3 } from '../../types/parametric';

const TOOL_TYPE_LABELS: Record<CamToolType, string> = {
  'flat-endmill': 'Flat End Mill',
  'ball-nose': 'Ball Nose',
  'face-mill': 'Face Mill',
  drill: 'Drill',
  chamfer: 'Chamfer Cutter',
  custom: 'Custom Cutter',
};

const NumField: React.FC<{
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  onChange: (val: number) => void;
}> = ({ label, value, step = 1, min, max, onChange }) => (
  <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
    <span>{label}</span>
    <input
      type="number"
      step={step}
      min={min}
      max={max}
      value={Number.isFinite(value) ? Number(value.toFixed(3)) : 0}
      onChange={(e) => {
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v)) onChange(v);
      }}
      className="h-7 w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 font-mono-tech text-[11px] text-[var(--tn-text)] outline-none focus:border-[var(--tn-highlight)]"
    />
  </label>
);

export const MachineAndStockPanel: React.FC<{
  setup: CamMachineSetup;
  onChangeSetup: (next: CamMachineSetup) => void;
  onFitStockToCad: () => void;
  hasRealGeometry: boolean;
}> = ({ setup, onChangeSetup, onFitStockToCad, hasRealGeometry }) => {
  const updateVec = (vec: Vec3, i: number, val: number): Vec3 => {
    const next: Vec3 = [...vec];
    next[i] = val;
    return next;
  };

  return (
    <div className="space-y-3 p-2.5 text-[11px]">
      {/* Machine Configuration */}
      <section className="space-y-2 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5">
        <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
          Machine Configuration
        </div>
        <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
          <span>Setup Name</span>
          <input
            type="text"
            value={setup.name}
            onChange={(e) => onChangeSetup({ ...setup, name: e.target.value })}
            className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] text-[var(--tn-text)] outline-none"
          />
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
            <span>Machine Type</span>
            <select
              value={setup.machineType}
              onChange={(e) =>
                onChangeSetup({ ...setup, machineType: e.target.value as CamMachineType })
              }
              className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
            >
              <option value="3-axis-mill">3-Axis Mill</option>
              <option value="4-axis-mill">4-Axis Mill</option>
              <option value="5-axis-mill">5-Axis Mill</option>
              <option value="cnc-router">CNC Router</option>
              <option value="cnc-lathe">CNC Lathe</option>
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
            <span>WCS Offset</span>
            <select
              value={setup.wcs}
              onChange={(e) => onChangeSetup({ ...setup, wcs: e.target.value as CamWcsCode })}
              className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 font-mono-tech text-[11px] text-[var(--tn-text)] cursor-pointer"
            >
              {(['G54', 'G55', 'G56', 'G57', 'G58', 'G59'] as CamWcsCode[]).map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div>
          <div className="mb-1 text-[10px] text-[var(--tn-text-subtle)]">Machine Axes</div>
          <div className="grid grid-cols-6 gap-1">
            {(['x', 'y', 'z', 'a', 'b', 'c'] as const).map((ax) => {
              const on = setup.axesEnabled[ax];
              return (
                <button
                  key={ax}
                  type="button"
                  onClick={() =>
                    onChangeSetup({
                      ...setup,
                      axesEnabled: { ...setup.axesEnabled, [ax]: !on },
                    })
                  }
                  className={`h-6 rounded border font-mono-tech text-[10px] font-semibold uppercase cursor-pointer ${
                    on
                      ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                      : 'border-[var(--tn-border)] text-[var(--tn-text-subtle)]'
                  }`}
                >
                  {ax}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(['X', 'Y', 'Z'] as const).map((ax, i) => (
            <NumField
              key={ax}
              label={`Offset ${ax}`}
              value={setup.workOffsetMm[i]}
              step={5}
              onChange={(v) =>
                onChangeSetup({ ...setup, workOffsetMm: updateVec(setup.workOffsetMm, i, v) })
              }
            />
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <NumField
            label="Max RPM"
            value={setup.maxRpm}
            step={500}
            min={100}
            onChange={(v) => onChangeSetup({ ...setup, maxRpm: Math.max(100, v) })}
          />
          <NumField
            label="Max Feed (mm/m)"
            value={setup.maxFeedMmMin}
            step={250}
            min={50}
            onChange={(v) => onChangeSetup({ ...setup, maxFeedMmMin: Math.max(50, v) })}
          />
        </div>
      </section>

      {/* Travel Limits */}
      <section className="space-y-2 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5">
        <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
          Travel Limits (Machine mm)
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(['X', 'Y', 'Z'] as const).map((ax, i) => (
            <NumField
              key={`min-${ax}`}
              label={`${ax} Min`}
              value={setup.travelMinMm[i]}
              step={25}
              onChange={(v) =>
                onChangeSetup({ ...setup, travelMinMm: updateVec(setup.travelMinMm, i, v) })
              }
            />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(['X', 'Y', 'Z'] as const).map((ax, i) => (
            <NumField
              key={`max-${ax}`}
              label={`${ax} Max`}
              value={setup.travelMaxMm[i]}
              step={25}
              onChange={(v) =>
                onChangeSetup({ ...setup, travelMaxMm: updateVec(setup.travelMaxMm, i, v) })
              }
            />
          ))}
        </div>
      </section>

      {/* Safe Heights */}
      <section className="space-y-2 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5">
        <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
          Safe Heights (mm)
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <NumField
            label="Clearance"
            value={setup.safeHeights.clearanceMm}
            step={5}
            onChange={(v) =>
              onChangeSetup({
                ...setup,
                safeHeights: { ...setup.safeHeights, clearanceMm: v },
              })
            }
          />
          <NumField
            label="Retract"
            value={setup.safeHeights.retractMm}
            step={2}
            onChange={(v) =>
              onChangeSetup({
                ...setup,
                safeHeights: { ...setup.safeHeights, retractMm: v },
              })
            }
          />
          <NumField
            label="Feed Plane"
            value={setup.safeHeights.feedPlaneMm}
            step={1}
            onChange={(v) =>
              onChangeSetup({
                ...setup,
                safeHeights: { ...setup.safeHeights, feedPlaneMm: v },
              })
            }
          />
        </div>
      </section>

      {/* Stock Setup */}
      <section className="space-y-2 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
            Stock Setup
          </span>
          <button
            type="button"
            onClick={onFitStockToCad}
            className="inline-flex h-6 items-center gap-1 rounded border border-[var(--tn-border)] px-1.5 text-[10px] text-[var(--tn-highlight)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
            title={hasRealGeometry ? 'Re-fit stock to CAD solid bounds' : 'No CAD solid loaded'}
          >
            <RefreshCw className="h-2.5 w-2.5" />
            <span>Fit CAD</span>
          </button>
        </div>

        <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
          <span>Stock Material</span>
          <input
            type="text"
            value={setup.stock.material}
            onChange={(e) =>
              onChangeSetup({ ...setup, stock: { ...setup.stock, material: e.target.value } })
            }
            className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] text-[var(--tn-text)] outline-none"
          />
        </label>

        <div className="grid grid-cols-3 gap-1.5">
          {(['W (X)', 'D (Y)', 'H (Z)'] as const).map((lbl, i) => (
            <NumField
              key={lbl}
              label={lbl}
              value={setup.stock.sizeMm[i]}
              step={5}
              min={5}
              onChange={(v) =>
                onChangeSetup({
                  ...setup,
                  stock: {
                    ...setup.stock,
                    mode: 'fixed-box',
                    sizeMm: updateVec(setup.stock.sizeMm, i, Math.max(5, v)),
                  },
                })
              }
            />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(['Pos X', 'Pos Y', 'Bot Z'] as const).map((lbl, i) => (
            <NumField
              key={lbl}
              label={lbl}
              value={setup.stock.positionMm[i]}
              step={5}
              onChange={(v) =>
                onChangeSetup({
                  ...setup,
                  stock: {
                    ...setup.stock,
                    mode: 'fixed-box',
                    positionMm: updateVec(setup.stock.positionMm, i, v),
                  },
                })
              }
            />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(['Side X', 'Side Y', 'Top Z'] as const).map((lbl, i) => (
            <NumField
              key={lbl}
              label={lbl}
              value={setup.stock.marginMm[i]}
              step={1}
              min={0}
              onChange={(v) =>
                onChangeSetup({
                  ...setup,
                  stock: {
                    ...setup.stock,
                    marginMm: updateVec(setup.stock.marginMm, i, Math.max(0, v)),
                  },
                })
              }
            />
          ))}
        </div>
      </section>

      {/* Postprocessor Config */}
      <section className="space-y-2 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5">
        <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
          Postprocessor Options
        </div>
        <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
          <span>Controller</span>
          <select
            value={setup.postProcessor}
            onChange={(e) =>
              onChangeSetup({ ...setup, postProcessor: e.target.value as CamPostProcessorId })
            }
            className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
          >
            {POST_PROCESSORS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} — {p.controllerFamily}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          <NumField
            label="Program #"
            value={setup.postConfig.programNumber}
            step={1}
            min={1}
            onChange={(v) =>
              onChangeSetup({
                ...setup,
                postConfig: { ...setup.postConfig, programNumber: Math.max(1, Math.round(v)) },
              })
            }
          />
          <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
            <span>Coolant</span>
            <select
              value={setup.postConfig.coolant}
              onChange={(e) =>
                onChangeSetup({
                  ...setup,
                  postConfig: {
                    ...setup.postConfig,
                    coolant: e.target.value as 'off' | 'flood' | 'mist',
                  },
                })
              }
              className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
            >
              <option value="flood">Flood (M8)</option>
              <option value="mist">Mist (M7)</option>
              <option value="off">Off</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-3 text-[10px] text-[var(--tn-text-muted)]">
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={setup.postConfig.lineNumbers}
              onChange={(e) =>
                onChangeSetup({
                  ...setup,
                  postConfig: { ...setup.postConfig, lineNumbers: e.target.checked },
                })
              }
            />
            <span>N-Lines</span>
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={setup.postConfig.includeComments}
              onChange={(e) =>
                onChangeSetup({
                  ...setup,
                  postConfig: { ...setup.postConfig, includeComments: e.target.checked },
                })
              }
            />
            <span>Comments</span>
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={setup.postConfig.unitMode === 'in'}
              onChange={(e) =>
                onChangeSetup({
                  ...setup,
                  postConfig: { ...setup.postConfig, unitMode: e.target.checked ? 'in' : 'mm' },
                })
              }
            />
            <span>Inches (G20)</span>
          </label>
        </div>
      </section>
    </div>
  );
};

export const ToolLibraryPanel: React.FC<{
  tools: CamTool[];
  onChangeTools: (next: CamTool[]) => void;
}> = ({ tools, onChangeTools }) => {
  const [selectedId, setSelectedId] = useState<string>(tools[0]?.id ?? '');
  const selected = tools.find((t) => t.id === selectedId) ?? tools[0] ?? null;

  const addTool = (type: CamToolType) => {
    const nextNum = tools.reduce((m, t) => Math.max(m, t.number), 0) + 1;
    const dia = type === 'face-mill' ? 40 : type === 'drill' ? 6 : 8;
    const tool: CamTool = {
      id: `tool-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      number: nextNum,
      name: `Ø${dia}mm ${TOOL_TYPE_LABELS[type]}`,
      type,
      diameterMm: dia,
      fluteLengthMm: type === 'face-mill' ? 12 : 28,
      overallLengthMm: 65,
      shankDiameterMm: Math.min(dia, 12),
      holderDiameterMm: Math.max(28, dia + 14),
      holderLengthMm: 40,
      flutes: type === 'drill' ? 2 : 4,
      feedMmMin: type === 'drill' ? 380 : 1400,
      plungeMmMin: type === 'drill' ? 380 : 350,
      spindleRpm: type === 'face-mill' ? 4500 : 10000,
      direction: 'cw',
      chamferAngleDeg: type === 'drill' ? 118 : type === 'chamfer' ? 90 : undefined,
      cornerRadiusMm: type === 'ball-nose' ? dia / 2 : undefined,
    };
    onChangeTools([...tools, tool]);
    setSelectedId(tool.id);
  };

  const updateSelected = (patch: Partial<CamTool>) => {
    if (!selected) return;
    onChangeTools(tools.map((t) => (t.id === selected.id ? { ...t, ...patch } : t)));
  };

  const removeSelected = (id: string) => {
    if (tools.length <= 1) return;
    const next = tools.filter((t) => t.id !== id);
    onChangeTools(next);
    if (selectedId === id) setSelectedId(next[0]?.id ?? '');
  };

  return (
    <div className="space-y-2.5 p-2.5 text-[11px]">
      <div className="flex flex-wrap gap-1">
        {(Object.keys(TOOL_TYPE_LABELS) as CamToolType[]).map((tt) => (
          <button
            key={tt}
            type="button"
            onClick={() => addTool(tt)}
            className="inline-flex h-6 items-center gap-0.5 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 text-[10px] text-[var(--tn-text-muted)] hover:border-[var(--tn-highlight)] hover:text-[var(--tn-text)] cursor-pointer"
          >
            <Plus className="h-2.5 w-2.5" />
            <span>{TOOL_TYPE_LABELS[tt]}</span>
          </button>
        ))}
      </div>

      <div className="divide-y divide-[var(--tn-border)] rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)]">
        {tools.map((t) => {
          const isSel = selected?.id === t.id;
          return (
            <div
              key={t.id}
              onClick={() => setSelectedId(t.id)}
              className={`flex items-center justify-between gap-2 px-2.5 py-2 cursor-pointer ${
                isSel ? 'bg-[var(--tn-surface-active)]' : 'hover:bg-[var(--tn-surface-hover)]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono-tech text-[10px] font-semibold text-[var(--tn-highlight)]">
                    T{t.number}
                  </span>
                  <span className="truncate text-[11px] font-medium text-[var(--tn-text)]">
                    {t.name}
                  </span>
                </div>
                <div className="font-mono-tech text-[10px] text-[var(--tn-text-subtle)]">
                  {TOOL_TYPE_LABELS[t.type]} · Ø{t.diameterMm} · {t.spindleRpm} RPM · F{t.feedMmMin}
                </div>
              </div>
              {tools.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSelected(t.id);
                  }}
                  title="Delete tool"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {selected && (
        <div className="space-y-2 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5">
          <div className="font-display text-[11px] font-semibold text-[var(--tn-text)]">
            Edit T{selected.number}
          </div>
          <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
            <span>Tool Name</span>
            <input
              type="text"
              value={selected.name}
              onChange={(e) => updateSelected({ name: e.target.value })}
              className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] text-[var(--tn-text)] outline-none"
            />
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
              <span>Cutter Type</span>
              <select
                value={selected.type}
                onChange={(e) => updateSelected({ type: e.target.value as CamToolType })}
                className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
              >
                {(Object.keys(TOOL_TYPE_LABELS) as CamToolType[]).map((tt) => (
                  <option key={tt} value={tt}>
                    {TOOL_TYPE_LABELS[tt]}
                  </option>
                ))}
              </select>
            </label>
            <NumField
              label="Tool #"
              value={selected.number}
              min={1}
              step={1}
              onChange={(v) => updateSelected({ number: Math.max(1, Math.round(v)) })}
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <NumField
              label="Dia (mm)"
              value={selected.diameterMm}
              min={0.5}
              step={0.5}
              onChange={(v) => updateSelected({ diameterMm: Math.max(0.5, v) })}
            />
            <NumField
              label="Cut Len"
              value={selected.fluteLengthMm}
              min={1}
              step={1}
              onChange={(v) => updateSelected({ fluteLengthMm: Math.max(1, v) })}
            />
            <NumField
              label="OAL (mm)"
              value={selected.overallLengthMm}
              min={10}
              step={5}
              onChange={(v) => updateSelected({ overallLengthMm: Math.max(10, v) })}
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <NumField
              label="Feed"
              value={selected.feedMmMin}
              min={10}
              step={100}
              onChange={(v) => updateSelected({ feedMmMin: Math.max(10, v) })}
            />
            <NumField
              label="Plunge"
              value={selected.plungeMmMin}
              min={10}
              step={50}
              onChange={(v) => updateSelected({ plungeMmMin: Math.max(10, v) })}
            />
            <NumField
              label="RPM"
              value={selected.spindleRpm}
              min={100}
              step={500}
              onChange={(v) => updateSelected({ spindleRpm: Math.max(100, v) })}
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
              <span>Rotation</span>
              <select
                value={selected.direction}
                onChange={(e) => updateSelected({ direction: e.target.value as 'cw' | 'ccw' })}
                className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer"
              >
                <option value="cw">CW (M3)</option>
                <option value="ccw">CCW (M4)</option>
              </select>
            </label>
            {(selected.type === 'drill' || selected.type === 'chamfer') && (
              <NumField
                label="Tip Angle °"
                value={selected.chamferAngleDeg ?? (selected.type === 'drill' ? 118 : 90)}
                min={30}
                max={170}
                step={2}
                onChange={(v) => updateSelected({ chamferAngleDeg: v })}
              />
            )}
          </div>
          {selected.type === 'custom' && (
            <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
              <span>Custom Profile Note</span>
              <input
                type="text"
                value={selected.customProfileNote ?? ''}
                placeholder="Simulated as flat profile envelope"
                onChange={(e) => updateSelected({ customProfileNote: e.target.value })}
                className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] text-[var(--tn-text)] outline-none"
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
};
