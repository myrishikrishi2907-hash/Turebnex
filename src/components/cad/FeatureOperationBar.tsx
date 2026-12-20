import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Layers, X } from 'lucide-react';
import { diagnoseSketchProfiles } from '../../cad/sketchGeometry';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type {
  BooleanFeature,
  ExtrudeFeature,
  HoleFeature,
  LoftFeature,
  ModifyFeature,
  ModifyOperationType,
  ParametricFeature,
  PatternFeature,
  PocketFeature,
  RevolveFeature,
  SketchFeature,
  SweepFeature,
  Vec3,
} from '../../types/parametric';

function genName(features: ParametricFeature[], prefix: string): string {
  const n = features.filter((f) => f.name.startsWith(prefix)).length + 1;
  return `${prefix}${String(n).padStart(3, '0')}`;
}

function genId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
}

const FieldLabel: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <label className="flex flex-col gap-0.5 text-[10px] text-[var(--tn-text-subtle)]">
    <span>{label}</span>
    {children}
  </label>
);

const inputCls =
  'w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 py-1 font-mono-tech text-[11px] text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none';

const selectCls =
  'w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 py-1 text-[11px] text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none';

export const FeatureOperationBar: React.FC = () => {
  const featureDialog = useParametricStore((s) => s.featureDialog);
  const openFeatureDialog = useParametricStore((s) => s.openFeatureDialog);
  const addFeature = useParametricStore((s) => s.addFeature);
  const updateFeature = useParametricStore((s) => s.updateFeature);
  const updatePreview = useParametricStore((s) => s.updatePreview);
  const clearPreview = useParametricStore((s) => s.clearPreview);
  const builtBodies = useParametricStore((s) => s.builtBodies);
  const selectedFace = useParametricStore((s) => s.selectedFace);
  const selectedParametricBodyId = useParametricStore((s) => s.selectedParametricBodyId);
  const project = useWorkspaceStore(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );

  const rawFeatures = project.parametricFeatures;
  const features = useMemo(() => rawFeatures ?? [], [rawFeatures]);
  const sketches = useMemo(
    () => features.filter((f): f is SketchFeature => f.kind === 'sketch'),
    [features],
  );

  const editingFeature = useMemo(() => {
    if (!featureDialog?.editingFeatureId) return null;
    return features.find((f) => f.id === featureDialog.editingFeatureId) ?? null;
  }, [featureDialog?.editingFeatureId, features]);

  const featureDialogKey = featureDialog
    ? `${featureDialog.kind}:${featureDialog.editingFeatureId ?? 'new'}`
    : '';

  // Shared draft state
  const [sketchId, setSketchId] = useState('');
  const [pathSketchId, setPathSketchId] = useState('');
  const [loftSketchIds, setLoftSketchIds] = useState<string[]>([]);
  const [targetBodyId, setTargetBodyId] = useState('');
  const [toolBodyId, setToolBodyId] = useState('');
  const [operation, setOperation] = useState<'new-body' | 'union' | 'cut'>('new-body');
  const [boolOp, setBoolOp] = useState<'union' | 'subtract' | 'intersect'>('union');

  // Extrude
  const [depthMm, setDepthMm] = useState(50);
  const [reverse, setReverse] = useState(false);
  const [symmetric, setSymmetric] = useState(false);
  const [draftAngleDeg, setDraftAngleDeg] = useState(0);
  const [twistDeg, setTwistDeg] = useState(0);

  // Revolve
  const [revAxis, setRevAxis] = useState<'X' | 'Y' | 'centerline'>('Y');
  const [revOffsetMm, setRevOffsetMm] = useState(0);
  const [fullRev, setFullRev] = useState(true);
  const [revAngleDeg, setRevAngleDeg] = useState(360);

  // Pocket
  const [throughAll, setThroughAll] = useState(false);

  // Hole
  const [holePos, setHolePos] = useState<Vec3>([0, 0, 50]);
  const [holeNormal, setHoleNormal] = useState<Vec3>([0, 0, 1]);
  const [diameterMm, setDiameterMm] = useState(20);
  const [holeStyle, setHoleStyle] = useState<'simple' | 'counterbore' | 'countersink'>('simple');
  const [cboreDiameterMm, setCboreDiameterMm] = useState(34);
  const [cboreDepthMm, setCboreDepthMm] = useState(10);
  const [csinkDiameterMm, setCsinkDiameterMm] = useState(32);
  const [csinkAngleDeg, setCsinkAngleDeg] = useState(90);

  // Pattern
  const [patternType, setPatternType] = useState<'linear' | 'circular' | 'mirror'>('linear');
  const [patternCount, setPatternCount] = useState(3);
  const [spacingMm, setSpacingMm] = useState(100);
  const [patternDir, setPatternDir] = useState<Vec3>([1, 0, 0]);
  const [patternAxis, setPatternAxis] = useState<'X' | 'Y' | 'Z'>('Z');
  const [totalAngleDeg, setTotalAngleDeg] = useState(360);
  const [mirrorPlane, setMirrorPlane] = useState<'XY' | 'XZ' | 'YZ'>('YZ');

  // Modify
  const [modifyType, setModifyType] = useState<ModifyOperationType>('fillet');
  const [radiusMm, setRadiusMm] = useState(3);
  const [distanceMm, setDistanceMm] = useState(5);
  const [wallThicknessMm, setWallThicknessMm] = useState(4);
  const [planeOffsetMm, setPlaneOffsetMm] = useState(0);
  const [translationMm, setTranslationMm] = useState<Vec3>([25, 0, 0]);
  const [rotationDeg, setRotationDeg] = useState<Vec3>([0, 0, 0]);
  const [scaleVec, setScaleVec] = useState<Vec3>([1, 1, 1]);
  const [autoPreview, setAutoPreview] = useState(true);

  useEffect(() => {
    if (!featureDialogKey) return;
    const pState = useParametricStore.getState();
    const wState = useWorkspaceStore.getState();
    const currentDialog = pState.featureDialog;
    if (!currentDialog) return;

    const currentFeatures = wState.getActiveProject().parametricFeatures ?? [];
    const currentSketches = currentFeatures.filter(
      (f): f is SketchFeature => f.kind === 'sketch',
    );
    const currentEditing = currentDialog.editingFeatureId
      ? currentFeatures.find((f) => f.id === currentDialog.editingFeatureId) ?? null
      : null;

    const latestSketchId = currentSketches[currentSketches.length - 1]?.id ?? '';
    const prevSketchId =
      currentSketches.length >= 2
        ? currentSketches[currentSketches.length - 2].id
        : latestSketchId;
    const defaultBody =
      pState.selectedFace?.bodyId ||
      pState.selectedParametricBodyId ||
      pState.builtBodies[0]?.id ||
      '';
    const secondBody =
      pState.builtBodies.find((b) => b.id !== defaultBody)?.id || defaultBody;

    if (currentEditing) {
      if (currentEditing.kind === 'extrude') {
        setSketchId(currentEditing.sketchId);
        setDepthMm(currentEditing.depthMm);
        setReverse(currentEditing.reverse);
        setSymmetric(currentEditing.symmetric);
        setDraftAngleDeg(currentEditing.draftAngleDeg);
        setTwistDeg(currentEditing.twistDeg);
        setOperation(currentEditing.operation);
        setTargetBodyId(currentEditing.targetBodyId ?? defaultBody);
      } else if (currentEditing.kind === 'revolve') {
        setSketchId(currentEditing.sketchId);
        setRevAxis(currentEditing.axis);
        setRevOffsetMm(currentEditing.axisOffsetMm);
        setFullRev(currentEditing.fullRevolution);
        setRevAngleDeg(currentEditing.angleDeg);
        setOperation(currentEditing.operation);
        setTargetBodyId(currentEditing.targetBodyId ?? defaultBody);
      } else if (currentEditing.kind === 'pocket') {
        setSketchId(currentEditing.sketchId);
        setTargetBodyId(currentEditing.targetBodyId);
        setDepthMm(currentEditing.depthMm);
        setThroughAll(currentEditing.throughAll);
        setReverse(currentEditing.reverse);
      } else if (currentEditing.kind === 'hole') {
        setTargetBodyId(currentEditing.targetBodyId);
        setHolePos([...currentEditing.positionMm]);
        setHoleNormal([...currentEditing.normal]);
        setDiameterMm(currentEditing.diameterMm);
        setDepthMm(currentEditing.depthMm);
        setThroughAll(currentEditing.throughAll);
        setHoleStyle(currentEditing.holeStyle);
        setCboreDiameterMm(currentEditing.cboreDiameterMm);
        setCboreDepthMm(currentEditing.cboreDepthMm);
        setCsinkDiameterMm(currentEditing.csinkDiameterMm);
        setCsinkAngleDeg(currentEditing.csinkAngleDeg);
      } else if (currentEditing.kind === 'loft') {
        setLoftSketchIds([...currentEditing.sketchIds]);
        setOperation(currentEditing.operation);
        setTargetBodyId(currentEditing.targetBodyId ?? defaultBody);
      } else if (currentEditing.kind === 'sweep') {
        setSketchId(currentEditing.profileSketchId);
        setPathSketchId(currentEditing.pathSketchId);
        setOperation(currentEditing.operation);
        setTargetBodyId(currentEditing.targetBodyId ?? defaultBody);
      } else if (currentEditing.kind === 'pattern') {
        setTargetBodyId(currentEditing.targetBodyId);
        setPatternType(currentEditing.patternType);
        setPatternCount(currentEditing.count);
        setSpacingMm(currentEditing.spacingMm);
        setPatternDir([...currentEditing.direction]);
        setPatternAxis(currentEditing.axis);
        setTotalAngleDeg(currentEditing.totalAngleDeg);
        setMirrorPlane(currentEditing.mirrorPlane);
      } else if (currentEditing.kind === 'boolean') {
        setBoolOp(currentEditing.operation);
        setTargetBodyId(currentEditing.baseBodyId);
        setToolBodyId(currentEditing.toolBodyId);
      } else if (currentEditing.kind === 'modify') {
        setModifyType(currentEditing.modifyType);
        setTargetBodyId(currentEditing.targetBodyId);
        setRadiusMm(currentEditing.radiusMm);
        setDistanceMm(currentEditing.distanceMm);
        setWallThicknessMm(currentEditing.wallThicknessMm);
        setDraftAngleDeg(currentEditing.draftAngleDeg);
        setPlaneOffsetMm(currentEditing.planeOffsetMm);
        setTranslationMm([...currentEditing.translationMm]);
        setRotationDeg([...currentEditing.rotationDeg]);
        setScaleVec(currentEditing.scaleVec ? [...currentEditing.scaleVec] : [1, 1, 1]);
        setMirrorPlane(currentEditing.mirrorPlane);
        setHoleNormal([...currentEditing.faceNormal]);
        setHolePos([...currentEditing.faceOriginMm]);
      }
      return;
    }

    // Defaults for new feature
    setSketchId(latestSketchId);
    setPathSketchId(prevSketchId);
    setLoftSketchIds(currentSketches.slice(-2).map((s) => s.id));
    setTargetBodyId(defaultBody);
    setToolBodyId(secondBody);
    setOperation('new-body');
    setDepthMm(currentDialog.kind === 'pocket' ? 20 : currentDialog.kind === 'hole' ? 30 : 50);
    setReverse(false);
    setSymmetric(false);
    setThroughAll(false);
    setDraftAngleDeg(currentDialog.kind === 'modify' ? 4 : 0);
    setTwistDeg(0);
    if (pState.selectedFace) {
      setHolePos([
        Math.round(pState.selectedFace.originMm[0] * 10) / 10,
        Math.round(pState.selectedFace.originMm[1] * 10) / 10,
        Math.round(pState.selectedFace.originMm[2] * 10) / 10,
      ]);
      setHoleNormal([...pState.selectedFace.normal]);
    } else {
      setHolePos([0, 0, 50]);
      setHoleNormal([0, 0, 1]);
    }
  }, [featureDialogKey]);

  const buildCandidateFeature = (idOverride?: string, nameOverride?: string): ParametricFeature | null => {
    if (!featureDialog) return null;
    const base = {
      id: idOverride ?? genId(featureDialog.kind.slice(0, 3)),
      suppressed: false,
      createdAt: editingFeature?.createdAt ?? Date.now(),
    };

    switch (featureDialog.kind) {
      case 'extrude': {
        if (!sketchId) return null;
        return {
          ...base,
          name: nameOverride ?? genName(features, 'Extrude'),
          kind: 'extrude',
          sketchId,
          depthMm: Math.max(0.5, depthMm),
          reverse,
          symmetric,
          draftAngleDeg,
          twistDeg,
          operation,
          targetBodyId: operation === 'new-body' ? undefined : targetBodyId || undefined,
        } satisfies ExtrudeFeature;
      }
      case 'revolve': {
        if (!sketchId) return null;
        return {
          ...base,
          name: nameOverride ?? genName(features, 'Revolve'),
          kind: 'revolve',
          sketchId,
          axis: revAxis,
          axisOffsetMm: revOffsetMm,
          angleDeg: fullRev ? 360 : Math.max(1, Math.min(360, revAngleDeg)),
          fullRevolution: fullRev,
          segments: 48,
          operation,
          targetBodyId: operation === 'new-body' ? undefined : targetBodyId || undefined,
        } satisfies RevolveFeature;
      }
      case 'pocket': {
        if (!sketchId || !targetBodyId) return null;
        return {
          ...base,
          name: nameOverride ?? genName(features, 'Pocket'),
          kind: 'pocket',
          sketchId,
          targetBodyId,
          depthMm: Math.max(0.5, depthMm),
          throughAll,
          reverse,
        } satisfies PocketFeature;
      }
      case 'hole': {
        if (!targetBodyId) return null;
        return {
          ...base,
          name: nameOverride ?? genName(features, 'Hole'),
          kind: 'hole',
          targetBodyId,
          positionMm: holePos,
          normal: holeNormal,
          diameterMm: Math.max(1, diameterMm),
          depthMm: Math.max(1, depthMm),
          throughAll,
          holeStyle,
          cboreDiameterMm: Math.max(diameterMm + 1, cboreDiameterMm),
          cboreDepthMm: Math.max(1, cboreDepthMm),
          csinkDiameterMm: Math.max(diameterMm + 1, csinkDiameterMm),
          csinkAngleDeg: Math.max(30, Math.min(150, csinkAngleDeg)),
        } satisfies HoleFeature;
      }
      case 'loft': {
        if (loftSketchIds.length < 2) return null;
        return {
          ...base,
          name: nameOverride ?? genName(features, 'Loft'),
          kind: 'loft',
          sketchIds: loftSketchIds,
          operation: operation === 'union' ? 'union' : 'new-body',
          targetBodyId: operation === 'union' ? targetBodyId || undefined : undefined,
        } satisfies LoftFeature;
      }
      case 'sweep': {
        if (!sketchId || !pathSketchId || sketchId === pathSketchId) return null;
        return {
          ...base,
          name: nameOverride ?? genName(features, 'Sweep'),
          kind: 'sweep',
          profileSketchId: sketchId,
          pathSketchId,
          operation: operation === 'union' ? 'union' : 'new-body',
          targetBodyId: operation === 'union' ? targetBodyId || undefined : undefined,
        } satisfies SweepFeature;
      }
      case 'pattern': {
        if (!targetBodyId) return null;
        return {
          ...base,
          name: nameOverride ?? genName(features, 'Pattern'),
          kind: 'pattern',
          targetBodyId,
          patternType,
          count: Math.max(2, Math.min(20, Math.round(patternCount))),
          spacingMm: Math.max(1, spacingMm),
          direction: patternDir,
          axis: patternAxis,
          totalAngleDeg: Math.max(10, Math.min(360, totalAngleDeg)),
          mirrorPlane,
        } satisfies PatternFeature;
      }
      case 'boolean': {
        if (!targetBodyId || !toolBodyId || targetBodyId === toolBodyId) return null;
        return {
          ...base,
          name: nameOverride ?? genName(features, 'Boolean'),
          kind: 'boolean',
          operation: boolOp,
          baseBodyId: targetBodyId,
          toolBodyId,
        } satisfies BooleanFeature;
      }
      case 'modify': {
        if (!targetBodyId) return null;
        const prefixMap: Record<ModifyOperationType, string> = {
          fillet: 'Fillet',
          chamfer: 'Chamfer',
          shell: 'Shell',
          draft: 'Draft',
          'face-offset': 'FaceOffset',
          'face-move': 'FaceMove',
          'delete-face': 'DeleteFace',
          'replace-face': 'ReplaceFace',
          'split-body': 'Split',
          'mirror-body': 'Mirror',
          transform: 'Transform',
        };
        return {
          ...base,
          name: nameOverride ?? genName(features, prefixMap[modifyType]),
          kind: 'modify',
          modifyType,
          targetBodyId,
          radiusMm: Math.max(0.5, radiusMm),
          distanceMm,
          wallThicknessMm: Math.max(0.5, wallThicknessMm),
          draftAngleDeg,
          faceNormal: holeNormal,
          faceOriginMm: holePos,
          planeOffsetMm,
          translationMm,
          rotationDeg,
          scaleVec,
          mirrorPlane,
        } satisfies ModifyFeature;
      }
      default:
        return null;
    }
  };

  // Live preview for core solid-creating / cutting features
  useEffect(() => {
    if (!featureDialog || !autoPreview || editingFeature) {
      clearPreview();
      return;
    }
    if (!['extrude', 'revolve', 'pocket', 'hole'].includes(featureDialog.kind)) {
      clearPreview();
      return;
    }
    const timer = window.setTimeout(() => {
      const candidate = buildCandidateFeature('preview-temp', 'Preview');
      if (candidate) {
        void updatePreview(candidate);
      } else {
        clearPreview();
      }
    }, 120);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    featureDialog,
    autoPreview,
    editingFeature,
    sketchId,
    targetBodyId,
    depthMm,
    reverse,
    symmetric,
    draftAngleDeg,
    twistDeg,
    revAxis,
    revOffsetMm,
    fullRev,
    revAngleDeg,
    throughAll,
    holePos,
    holeNormal,
    diameterMm,
    holeStyle,
    cboreDiameterMm,
    cboreDepthMm,
    csinkDiameterMm,
    csinkAngleDeg,
  ]);

  if (!featureDialog) return null;

  const titleMap: Record<string, string> = {
    extrude: 'Extrude Solid',
    revolve: 'Revolve Solid',
    pocket: 'Pocket Cut',
    hole: 'Hole Feature',
    loft: 'Loft Profiles',
    sweep: 'Sweep Profile',
    pattern: 'Pattern Body',
    boolean: 'Boolean Operation',
    modify: 'Advanced Body Edit',
  };

  const handleClose = () => {
    clearPreview();
    openFeatureDialog(null);
  };

  const handleApply = async () => {
    if (editingFeature) {
      const next = buildCandidateFeature(editingFeature.id, editingFeature.name);
      if (!next) return;
      await updateFeature(editingFeature.id, next);
    } else {
      const next = buildCandidateFeature();
      if (!next) return;
      await addFeature(next);
    }
  };

  const toggleLoftSketch = (id: string) => {
    setLoftSketchIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <div
      className="absolute top-14 right-3 z-20 w-72 max-h-[calc(100%-6.5rem)] overflow-y-auto tn-scrollbar rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] p-3 shadow-2xl"
      role="dialog"
      aria-label={titleMap[featureDialog.kind]}
    >
      <div className="mb-2.5 flex items-center justify-between border-b border-[var(--tn-border)] pb-2">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-[var(--tn-highlight)]" />
          <span className="font-display text-xs font-semibold text-[var(--tn-text)]">
            {editingFeature ? `Edit ${editingFeature.name}` : titleMap[featureDialog.kind]}
          </span>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
          aria-label="Close feature dialog"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-2.5">
        {/* EXTRUDE */}
        {featureDialog.kind === 'extrude' && (
          <>
            <FieldLabel label="Closed Sketch Profile">
              <select className={selectCls} value={sketchId} onChange={(e) => setSketchId(e.target.value)}>
                {sketches.length === 0 && <option value="">No sketches yet</option>}
                {sketches.map((sk) => (
                  <option key={sk.id} value={sk.id}>
                    {sk.name} ({sk.plane.label})
                  </option>
                ))}
              </select>
            </FieldLabel>
            {(() => {
              const sk = sketches.find((s) => s.id === sketchId);
              if (!sk) return null;
              const d = diagnoseSketchProfiles(sk.entities, 40);
              return (
                <div
                  className={`rounded border px-2 py-1 text-[10px] leading-snug ${
                    d.valid
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                  }`}
                >
                  {d.reason}
                </div>
              );
            })()}
            <div className="grid grid-cols-2 gap-2">
              <FieldLabel label="Depth (mm)">
                <input
                  type="number"
                  className={inputCls}
                  min={0.5}
                  step={5}
                  value={depthMm}
                  onChange={(e) => setDepthMm(parseFloat(e.target.value) || 0)}
                />
              </FieldLabel>
              <FieldLabel label="Draft (°)">
                <input
                  type="number"
                  className={inputCls}
                  min={-45}
                  max={45}
                  step={1}
                  value={draftAngleDeg}
                  onChange={(e) => setDraftAngleDeg(parseFloat(e.target.value) || 0)}
                />
              </FieldLabel>
            </div>
            <FieldLabel label="Twist (°)">
              <input
                type="number"
                className={inputCls}
                step={5}
                value={twistDeg}
                onChange={(e) => setTwistDeg(parseFloat(e.target.value) || 0)}
              />
            </FieldLabel>
            <div className="flex items-center gap-3 text-[11px] text-[var(--tn-text)]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={reverse} onChange={(e) => setReverse(e.target.checked)} />
                <span>Reverse</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={symmetric} onChange={(e) => setSymmetric(e.target.checked)} />
                <span>Symmetric</span>
              </label>
            </div>
            <FieldLabel label="Boolean Mode">
              <select
                className={selectCls}
                value={operation}
                onChange={(e) => setOperation(e.target.value as 'new-body' | 'union' | 'cut')}
              >
                <option value="new-body">New Solid Body</option>
                <option value="union">Union with Body</option>
                <option value="cut">Cut from Body</option>
              </select>
            </FieldLabel>
            {operation !== 'new-body' && (
              <FieldLabel label="Target Body">
                <select className={selectCls} value={targetBodyId} onChange={(e) => setTargetBodyId(e.target.value)}>
                  {builtBodies.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </FieldLabel>
            )}
          </>
        )}

        {/* REVOLVE */}
        {featureDialog.kind === 'revolve' && (
          <>
            <FieldLabel label="Sketch Profile">
              <select className={selectCls} value={sketchId} onChange={(e) => setSketchId(e.target.value)}>
                {sketches.length === 0 && <option value="">No sketches yet</option>}
                {sketches.map((sk) => (
                  <option key={sk.id} value={sk.id}>{sk.name}</option>
                ))}
              </select>
            </FieldLabel>
            <div className="grid grid-cols-2 gap-2">
              <FieldLabel label="Axis">
                <select className={selectCls} value={revAxis} onChange={(e) => setRevAxis(e.target.value as 'X' | 'Y' | 'centerline')}>
                  <option value="Y">Sketch Y</option>
                  <option value="X">Sketch X</option>
                  <option value="centerline">Centerline</option>
                </select>
              </FieldLabel>
              <FieldLabel label="Axis Offset (mm)">
                <input
                  type="number"
                  className={inputCls}
                  step={5}
                  value={revOffsetMm}
                  onChange={(e) => setRevOffsetMm(parseFloat(e.target.value) || 0)}
                />
              </FieldLabel>
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer">
              <input type="checkbox" checked={fullRev} onChange={(e) => setFullRev(e.target.checked)} />
              <span>Full 360° Revolution</span>
            </label>
            {!fullRev && (
              <FieldLabel label="Angle (°)">
                <input
                  type="number"
                  className={inputCls}
                  min={1}
                  max={360}
                  step={15}
                  value={revAngleDeg}
                  onChange={(e) => setRevAngleDeg(parseFloat(e.target.value) || 90)}
                />
              </FieldLabel>
            )}
            <FieldLabel label="Boolean Mode">
              <select
                className={selectCls}
                value={operation}
                onChange={(e) => setOperation(e.target.value as 'new-body' | 'union' | 'cut')}
              >
                <option value="new-body">New Solid Body</option>
                <option value="union">Union with Body</option>
                <option value="cut">Cut from Body</option>
              </select>
            </FieldLabel>
            {operation !== 'new-body' && (
              <FieldLabel label="Target Body">
                <select className={selectCls} value={targetBodyId} onChange={(e) => setTargetBodyId(e.target.value)}>
                  {builtBodies.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </FieldLabel>
            )}
          </>
        )}

        {/* POCKET */}
        {featureDialog.kind === 'pocket' && (
          <>
            <FieldLabel label="Cut Sketch Profile">
              <select className={selectCls} value={sketchId} onChange={(e) => setSketchId(e.target.value)}>
                {sketches.map((sk) => (
                  <option key={sk.id} value={sk.id}>{sk.name} ({sk.plane.label})</option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Target Solid Body">
              <select className={selectCls} value={targetBodyId} onChange={(e) => setTargetBodyId(e.target.value)}>
                {builtBodies.length === 0 && <option value="">Build a solid first</option>}
                {builtBodies.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Depth (mm)">
              <input
                type="number"
                className={inputCls}
                min={0.5}
                step={5}
                disabled={throughAll}
                value={depthMm}
                onChange={(e) => setDepthMm(parseFloat(e.target.value) || 0)}
              />
            </FieldLabel>
            <div className="flex items-center gap-3 text-[11px] text-[var(--tn-text)]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={throughAll} onChange={(e) => setThroughAll(e.target.checked)} />
                <span>Through All</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={reverse} onChange={(e) => setReverse(e.target.checked)} />
                <span>Reverse</span>
              </label>
            </div>
          </>
        )}

        {/* HOLE */}
        {featureDialog.kind === 'hole' && (
          <>
            <FieldLabel label="Target Body">
              <select className={selectCls} value={targetBodyId} onChange={(e) => setTargetBodyId(e.target.value)}>
                {builtBodies.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </FieldLabel>
            <div className="grid grid-cols-3 gap-1.5">
              {(['X', 'Y', 'Z'] as const).map((ax, i) => (
                <FieldLabel key={ax} label={`${ax} (mm)`}>
                  <input
                    type="number"
                    className={inputCls}
                    step={5}
                    value={holePos[i]}
                    onChange={(e) => {
                      const next: Vec3 = [...holePos];
                      next[i] = parseFloat(e.target.value) || 0;
                      setHolePos(next);
                    }}
                  />
                </FieldLabel>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <FieldLabel label="Diameter (mm)">
                <input
                  type="number"
                  className={inputCls}
                  min={1}
                  step={2}
                  value={diameterMm}
                  onChange={(e) => setDiameterMm(parseFloat(e.target.value) || 10)}
                />
              </FieldLabel>
              <FieldLabel label="Depth (mm)">
                <input
                  type="number"
                  className={inputCls}
                  min={1}
                  step={5}
                  disabled={throughAll}
                  value={depthMm}
                  onChange={(e) => setDepthMm(parseFloat(e.target.value) || 20)}
                />
              </FieldLabel>
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--tn-text)] cursor-pointer">
              <input type="checkbox" checked={throughAll} onChange={(e) => setThroughAll(e.target.checked)} />
              <span>Through Hole</span>
            </label>
            <FieldLabel label="Hole Style">
              <select
                className={selectCls}
                value={holeStyle}
                onChange={(e) => setHoleStyle(e.target.value as 'simple' | 'counterbore' | 'countersink')}
              >
                <option value="simple">Simple Drilled</option>
                <option value="counterbore">Counterbore (CBORE)</option>
                <option value="countersink">Countersink (CSINK)</option>
              </select>
            </FieldLabel>
            {holeStyle === 'counterbore' && (
              <div className="grid grid-cols-2 gap-2">
                <FieldLabel label="CBORE Ø (mm)">
                  <input type="number" className={inputCls} value={cboreDiameterMm} onChange={(e) => setCboreDiameterMm(parseFloat(e.target.value) || 20)} />
                </FieldLabel>
                <FieldLabel label="CBORE Depth">
                  <input type="number" className={inputCls} value={cboreDepthMm} onChange={(e) => setCboreDepthMm(parseFloat(e.target.value) || 6)} />
                </FieldLabel>
              </div>
            )}
            {holeStyle === 'countersink' && (
              <div className="grid grid-cols-2 gap-2">
                <FieldLabel label="CSINK Ø (mm)">
                  <input type="number" className={inputCls} value={csinkDiameterMm} onChange={(e) => setCsinkDiameterMm(parseFloat(e.target.value) || 20)} />
                </FieldLabel>
                <FieldLabel label="Angle (°)">
                  <input type="number" className={inputCls} value={csinkAngleDeg} onChange={(e) => setCsinkAngleDeg(parseFloat(e.target.value) || 90)} />
                </FieldLabel>
              </div>
            )}
          </>
        )}

        {/* LOFT */}
        {featureDialog.kind === 'loft' && (
          <>
            <div className="text-[10px] text-[var(--tn-text-subtle)]">
              Select 2 or more closed sketch profiles in order:
            </div>
            <div className="space-y-1 max-h-36 overflow-y-auto rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-1.5">
              {sketches.length < 2 && (
                <div className="text-[10px] text-amber-400 px-1 py-1">
                  Create at least 2 sketches on offset planes (try the &ldquo;+Loft Z80&rdquo; preset in Sketch).
                </div>
              )}
              {sketches.map((sk) => {
                const checked = loftSketchIds.includes(sk.id);
                return (
                  <label key={sk.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-[11px] text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] cursor-pointer">
                    <input type="checkbox" checked={checked} onChange={() => toggleLoftSketch(sk.id)} />
                    <span className="truncate">{sk.name} · {sk.plane.label}</span>
                  </label>
                );
              })}
            </div>
          </>
        )}

        {/* SWEEP */}
        {featureDialog.kind === 'sweep' && (
          <>
            <FieldLabel label="Profile Sketch (closed)">
              <select className={selectCls} value={sketchId} onChange={(e) => setSketchId(e.target.value)}>
                {sketches.map((sk) => (
                  <option key={sk.id} value={sk.id}>{sk.name} ({sk.plane.label})</option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Path Sketch (open curve/line)">
              <select className={selectCls} value={pathSketchId} onChange={(e) => setPathSketchId(e.target.value)}>
                {sketches.map((sk) => (
                  <option key={sk.id} value={sk.id}>{sk.name} ({sk.plane.label})</option>
                ))}
              </select>
            </FieldLabel>
          </>
        )}

        {/* PATTERN */}
        {featureDialog.kind === 'pattern' && (
          <>
            <FieldLabel label="Source Body">
              <select className={selectCls} value={targetBodyId} onChange={(e) => setTargetBodyId(e.target.value)}>
                {builtBodies.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Pattern Type">
              <select className={selectCls} value={patternType} onChange={(e) => setPatternType(e.target.value as 'linear' | 'circular' | 'mirror')}>
                <option value="linear">Linear Pattern</option>
                <option value="circular">Circular Pattern</option>
                <option value="mirror">Mirror Copy</option>
              </select>
            </FieldLabel>
            {patternType !== 'mirror' && (
              <FieldLabel label="Instance Count">
                <input type="number" className={inputCls} min={2} max={16} value={patternCount} onChange={(e) => setPatternCount(parseInt(e.target.value, 10) || 2)} />
              </FieldLabel>
            )}
            {patternType === 'linear' && (
              <>
                <FieldLabel label="Spacing (mm)">
                  <input type="number" className={inputCls} step={10} value={spacingMm} onChange={(e) => setSpacingMm(parseFloat(e.target.value) || 50)} />
                </FieldLabel>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['X', 'Y', 'Z'] as const).map((ax, i) => (
                    <FieldLabel key={ax} label={`Dir ${ax}`}>
                      <input
                        type="number"
                        className={inputCls}
                        step={0.5}
                        value={patternDir[i]}
                        onChange={(e) => {
                          const next: Vec3 = [...patternDir];
                          next[i] = parseFloat(e.target.value) || 0;
                          setPatternDir(next);
                        }}
                      />
                    </FieldLabel>
                  ))}
                </div>
              </>
            )}
            {patternType === 'circular' && (
              <div className="grid grid-cols-2 gap-2">
                <FieldLabel label="Axis">
                  <select className={selectCls} value={patternAxis} onChange={(e) => setPatternAxis(e.target.value as 'X' | 'Y' | 'Z')}>
                    <option value="Z">Z (Vertical)</option>
                    <option value="Y">Y Axis</option>
                    <option value="X">X Axis</option>
                  </select>
                </FieldLabel>
                <FieldLabel label="Total Angle (°)">
                  <input type="number" className={inputCls} value={totalAngleDeg} onChange={(e) => setTotalAngleDeg(parseFloat(e.target.value) || 360)} />
                </FieldLabel>
              </div>
            )}
            {patternType === 'mirror' && (
              <FieldLabel label="Mirror Plane">
                <select className={selectCls} value={mirrorPlane} onChange={(e) => setMirrorPlane(e.target.value as 'XY' | 'XZ' | 'YZ')}>
                  <option value="YZ">YZ Plane (X=0)</option>
                  <option value="XZ">XZ Plane (Y=0)</option>
                  <option value="XY">XY Plane (Z=0)</option>
                </select>
              </FieldLabel>
            )}
          </>
        )}

        {/* BOOLEAN */}
        {featureDialog.kind === 'boolean' && (
          <>
            <FieldLabel label="Operation">
              <select className={selectCls} value={boolOp} onChange={(e) => setBoolOp(e.target.value as 'union' | 'subtract' | 'intersect')}>
                <option value="union">Union (Combine)</option>
                <option value="subtract">Subtract (Cut)</option>
                <option value="intersect">Intersect (Common)</option>
              </select>
            </FieldLabel>
            <FieldLabel label="Base Body">
              <select className={selectCls} value={targetBodyId} onChange={(e) => setTargetBodyId(e.target.value)}>
                {builtBodies.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Tool Body">
              <select className={selectCls} value={toolBodyId} onChange={(e) => setToolBodyId(e.target.value)}>
                {builtBodies.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </FieldLabel>
          </>
        )}

        {/* MODIFY (Advanced 3D Modelling) */}
        {featureDialog.kind === 'modify' && (
          <>
            <FieldLabel label="Operation">
              <select className={selectCls} value={modifyType} onChange={(e) => setModifyType(e.target.value as ModifyOperationType)}>
                <option value="fillet">Fillet (Minkowski Blend)</option>
                <option value="chamfer">Chamfer (Bevel)</option>
                <option value="shell">Shell (Hollow Cavity)</option>
                <option value="draft">Draft Angle</option>
                <option value="face-offset">Face Offset</option>
                <option value="face-move">Face Move</option>
                <option value="delete-face">Delete Face (Planar Trim)</option>
                <option value="replace-face">Replace Face (Planar Level)</option>
                <option value="split-body">Split Body</option>
                <option value="mirror-body">Mirror Body</option>
                <option value="transform">Move / Rotate / Scale Body</option>
              </select>
            </FieldLabel>
            <FieldLabel label="Target Body">
              <select className={selectCls} value={targetBodyId} onChange={(e) => setTargetBodyId(e.target.value)}>
                {builtBodies.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </FieldLabel>
            {(modifyType === 'fillet' || modifyType === 'chamfer') && (
              <FieldLabel label={modifyType === 'fillet' ? 'Radius (mm)' : 'Bevel Size (mm)'}>
                <input type="number" className={inputCls} min={0.5} max={25} step={0.5} value={radiusMm} onChange={(e) => setRadiusMm(parseFloat(e.target.value) || 2)} />
              </FieldLabel>
            )}
            {modifyType === 'shell' && (
              <FieldLabel label="Wall Thickness (mm)">
                <input type="number" className={inputCls} min={0.5} step={1} value={wallThicknessMm} onChange={(e) => setWallThicknessMm(parseFloat(e.target.value) || 3)} />
              </FieldLabel>
            )}
            {modifyType === 'draft' && (
              <FieldLabel label="Draft Angle (°)">
                <input type="number" className={inputCls} min={-30} max={30} step={1} value={draftAngleDeg} onChange={(e) => setDraftAngleDeg(parseFloat(e.target.value) || 3)} />
              </FieldLabel>
            )}
            {(modifyType === 'face-offset' ||
              modifyType === 'face-move' ||
              modifyType === 'delete-face' ||
              modifyType === 'replace-face') && (
              <>
                <FieldLabel
                  label={
                    modifyType === 'delete-face'
                      ? 'Trim Depth (mm, Planar)'
                      : modifyType === 'replace-face'
                        ? 'Target Plane Offset (mm, Planar)'
                        : 'Distance (mm)'
                  }
                >
                  <input type="number" className={inputCls} step={2} value={distanceMm} onChange={(e) => setDistanceMm(parseFloat(e.target.value) || 0)} />
                </FieldLabel>
                {(modifyType === 'delete-face' || modifyType === 'replace-face') && (
                  <p className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200 leading-snug">
                    Mesh-kernel partial support: operates along selected planar face normal. Select a planar face first.
                  </p>
                )}
              </>
            )}
            {modifyType === 'split-body' && (
              <>
                <FieldLabel label="Split Plane">
                  <select className={selectCls} value={mirrorPlane} onChange={(e) => setMirrorPlane(e.target.value as 'XY' | 'XZ' | 'YZ')}>
                    <option value="YZ">YZ Plane (X offset)</option>
                    <option value="XZ">XZ Plane (Y offset)</option>
                    <option value="XY">XY Plane (Z offset)</option>
                  </select>
                </FieldLabel>
                <FieldLabel label="Plane Offset (mm)">
                  <input type="number" className={inputCls} step={5} value={planeOffsetMm} onChange={(e) => setPlaneOffsetMm(parseFloat(e.target.value) || 0)} />
                </FieldLabel>
              </>
            )}
            {modifyType === 'mirror-body' && (
              <FieldLabel label="Mirror Plane">
                <select className={selectCls} value={mirrorPlane} onChange={(e) => setMirrorPlane(e.target.value as 'XY' | 'XZ' | 'YZ')}>
                  <option value="YZ">YZ Plane</option>
                  <option value="XZ">XZ Plane</option>
                  <option value="XY">XY Plane</option>
                </select>
              </FieldLabel>
            )}
            {modifyType === 'transform' && (
              <>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['Tx', 'Ty', 'Tz'] as const).map((ax, i) => (
                    <FieldLabel key={ax} label={`${ax} mm`}>
                      <input
                        type="number"
                        className={inputCls}
                        step={5}
                        value={translationMm[i]}
                        onChange={(e) => {
                          const next: Vec3 = [...translationMm];
                          next[i] = parseFloat(e.target.value) || 0;
                          setTranslationMm(next);
                        }}
                      />
                    </FieldLabel>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['Rx', 'Ry', 'Rz'] as const).map((ax, i) => (
                    <FieldLabel key={ax} label={`${ax}°`}>
                      <input
                        type="number"
                        className={inputCls}
                        step={15}
                        value={rotationDeg[i]}
                        onChange={(e) => {
                          const next: Vec3 = [...rotationDeg];
                          next[i] = parseFloat(e.target.value) || 0;
                          setRotationDeg(next);
                        }}
                      />
                    </FieldLabel>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['Sx', 'Sy', 'Sz'] as const).map((ax, i) => (
                    <FieldLabel key={ax} label={`${ax} ×`}>
                      <input
                        type="number"
                        className={inputCls}
                        min={0.1}
                        step={0.1}
                        value={scaleVec[i]}
                        onChange={(e) => {
                          const next: Vec3 = [...scaleVec];
                          next[i] = Math.max(0.05, parseFloat(e.target.value) || 1);
                          setScaleVec(next);
                        }}
                      />
                    </FieldLabel>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {/* Preview toggle for supported ops */}
        {!editingFeature && ['extrude', 'revolve', 'pocket', 'hole'].includes(featureDialog.kind) && (
          <label className="flex items-center gap-1.5 pt-1 text-[11px] text-[var(--tn-text-muted)] cursor-pointer">
            <input type="checkbox" checked={autoPreview} onChange={(e) => setAutoPreview(e.target.checked)} />
            <Eye className="h-3 w-3 text-[var(--tn-highlight)]" />
            <span>Live 3D Preview</span>
          </label>
        )}

        <div className="flex items-center gap-1.5 border-t border-[var(--tn-border)] pt-2.5">
          <button
            type="button"
            onClick={handleClose}
            className="flex-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] py-1.5 text-[11px] font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleApply()}
            className="flex-1 rounded-md bg-[var(--tn-primary)] py-1.5 text-[11px] font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
          >
            {editingFeature ? 'Update' : 'Apply'}
          </button>
        </div>
      </div>
    </div>
  );
};
