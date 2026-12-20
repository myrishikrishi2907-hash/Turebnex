import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { GizmoHelper, GizmoViewcube, Grid, Line, OrbitControls } from '@react-three/drei';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { Pause, Play, RotateCcw, Scan } from 'lucide-react';
import { THEMES_BY_ID } from '../../config/themes';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type {
  CaeFieldView,
  CaeProjectData,
  CaeSimulationResult,
} from '../../types/cae';
import type { CamPartMesh } from '../../types/cam';

const StudioEnv: React.FC = () => {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const rt = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = rt.texture;
    return () => {
      scene.environment = null;
      rt.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
};

/** Turbo/FEA color ramp from normalized scalar t in [0..1]. */
function jetColor(t: number, out: THREE.Color): THREE.Color {
  const c = Math.max(0, Math.min(1, t));
  if (c < 0.25) {
    out.setRGB(0.11, 0.3 + c * 2.2, 0.85);
  } else if (c < 0.55) {
    const u = (c - 0.25) / 0.3;
    out.setRGB(0.12 + u * 0.45, 0.85, 0.85 - u * 0.65);
  } else if (c < 0.8) {
    const u = (c - 0.55) / 0.25;
    out.setRGB(0.57 + u * 0.4, 0.85 - u * 0.35, 0.2 - u * 0.15);
  } else {
    const u = (c - 0.8) / 0.2;
    out.setRGB(0.97, 0.5 - u * 0.38, 0.08);
  }
  return out;
}

const VoxelResultsMesh: React.FC<{
  sim: CaeSimulationResult;
  caeData: CaeProjectData;
  fieldView: CaeFieldView;
  animateMode: boolean;
  showBcs: boolean;
}> = ({ sim, caeData, fieldView, animateMode, showBcs }) => {
  const instRef = useRef<THREE.InstancedMesh | null>(null);
  const bcFixedRef = useRef<THREE.InstancedMesh | null>(null);
  const bcLoadRef = useRef<THREE.InstancedMesh | null>(null);
  const phaseRef = useRef(0);

  const count = sim.elements.length;
  const boxSize = Math.max(0.015, (sim.elementSizeMm * 0.94) / 100);
  const geom = useMemo(() => new THREE.BoxGeometry(boxSize, boxSize, boxSize), [boxSize]);
  const bcGeom = useMemo(() => new THREE.SphereGeometry(boxSize * 0.24, 10, 8), [boxSize]);

  useEffect(() => {
    return () => {
      geom.dispose();
      bcGeom.dispose();
    };
  }, [geom, bcGeom]);

  const fixedElems = useMemo(() => sim.elements.filter((e) => e.isFixed), [sim.elements]);
  const loadElems = useMemo(
    () =>
      sim.elements.filter((e) =>
        caeData.analysisKind === 'thermal' ? e.isHeatSource : e.isLoaded,
      ),
    [sim.elements, caeData.analysisKind],
  );

  // Assign static colors whenever fieldView or sim changes
  useEffect(() => {
    const mesh = instRef.current;
    if (!mesh || count === 0) return;
    const color = new THREE.Color();
    const dummy = new THREE.Object3D();

    const modeIdx = Math.min(3, Math.max(0, caeData.activeModeIndex));
    const maxS = Math.max(0.1, sim.maxStressMPa);
    const maxD = Math.max(1e-4, sim.maxDisplacementMm);
    const maxE = Math.max(1e-6, sim.maxStrain);
    const minT = sim.minTempC;
    const spanT = Math.max(1, sim.maxTempC - sim.minTempC);
    const maxFlux = Math.max(1, sim.maxHeatFluxWm2);

    for (let i = 0; i < count; i++) {
      const el = sim.elements[i];
      if (fieldView === 'mesh') {
        color.set(el.isSurface ? '#38bdf8' : '#1e3a5f');
      } else if (fieldView === 'nominal') {
        color.set('#64748b');
      } else if (fieldView === 'stress') {
        jetColor(el.vonMisesMPa / maxS, color);
      } else if (fieldView === 'displacement') {
        const d = Math.hypot(el.dispMm[0], el.dispMm[1], el.dispMm[2]);
        jetColor(d / maxD, color);
      } else if (fieldView === 'strain') {
        jetColor(el.strain / maxE, color);
      } else if (fieldView === 'safety-factor') {
        if (el.safetyFactor < 1.25) color.set('#ef4444');
        else if (el.safetyFactor < 2.2) color.set('#f59e0b');
        else color.set('#22c55e');
      } else if (fieldView === 'temperature') {
        jetColor((el.tempC - minT) / spanT, color);
      } else if (fieldView === 'heat-flux') {
        jetColor(el.heatFluxWm2 / maxFlux, color);
      } else if (fieldView === 'mode-shape') {
        const mv = el.modeDispsMm[modeIdx];
        const mag = Math.hypot(mv[0], mv[1], mv[2]);
        jetColor(mag, color);
      }
      mesh.setColorAt(i, color);

      // Initial matrix
      const dxMm = fieldView === 'mode-shape' ? 0 : el.dispMm[0] * caeData.deformScale;
      const dyMm = fieldView === 'mode-shape' ? 0 : el.dispMm[1] * caeData.deformScale;
      const dzMm = fieldView === 'mode-shape' ? 0 : el.dispMm[2] * caeData.deformScale;
      dummy.position.set(
        (el.centerMm[0] + dxMm) / 100,
        (el.centerMm[2] + dzMm) / 100,
        -(el.centerMm[1] + dyMm) / 100,
      );
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    // Position boundary condition markers
    if (bcFixedRef.current) {
      for (let i = 0; i < fixedElems.length; i++) {
        const el = fixedElems[i];
        dummy.position.set(el.centerMm[0] / 100, el.centerMm[2] / 100, -el.centerMm[1] / 100);
        dummy.updateMatrix();
        bcFixedRef.current.setMatrixAt(i, dummy.matrix);
      }
      bcFixedRef.current.instanceMatrix.needsUpdate = true;
    }
    if (bcLoadRef.current) {
      for (let i = 0; i < loadElems.length; i++) {
        const el = loadElems[i];
        dummy.position.set(el.centerMm[0] / 100, el.centerMm[2] / 100, -el.centerMm[1] / 100);
        dummy.updateMatrix();
        bcLoadRef.current.setMatrixAt(i, dummy.matrix);
      }
      bcLoadRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [sim, caeData, fieldView, count, fixedElems, loadElems]);

  // Animate modal shapes smoothly when playing
  useFrame((_, rawDelta) => {
    const mesh = instRef.current;
    if (!mesh || fieldView !== 'mode-shape' || !animateMode) return;
    phaseRef.current += Math.min(rawDelta, 0.05) * 4.5;
    const amp = Math.sin(phaseRef.current) * Math.max(2, caeData.deformScale * 0.7);
    const modeIdx = Math.min(3, Math.max(0, caeData.activeModeIndex));
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const el = sim.elements[i];
      const mv = el.modeDispsMm[modeIdx];
      dummy.position.set(
        (el.centerMm[0] + mv[0] * amp) / 100,
        (el.centerMm[2] + mv[2] * amp) / 100,
        -(el.centerMm[1] + mv[1] * amp) / 100,
      );
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (count === 0) return null;

  return (
    <group>
      <instancedMesh ref={instRef} args={[geom, undefined, count]} castShadow receiveShadow>
        <meshStandardMaterial
          metalness={0.22}
          roughness={0.48}
          wireframe={fieldView === 'mesh' || caeData.mesh.showMeshEdges}
        />
      </instancedMesh>
      {showBcs && fixedElems.length > 0 && (
        <instancedMesh ref={bcFixedRef} args={[bcGeom, undefined, fixedElems.length]}>
          <meshBasicMaterial color="#10b981" />
        </instancedMesh>
      )}
      {showBcs && loadElems.length > 0 && (
        <instancedMesh ref={bcLoadRef} args={[bcGeom, undefined, loadElems.length]}>
          <meshBasicMaterial color={caeData.analysisKind === 'thermal' ? '#f97316' : '#ef4444'} />
        </instancedMesh>
      )}
    </group>
  );
};

/** Direct CAD mesh colored by DFM wall thickness or draft/undercut diagnostics. */
const DfmSurfaceMesh: React.FC<{
  partMesh: CamPartMesh;
  sim: CaeSimulationResult;
  caeData: CaeProjectData;
  fieldView: CaeFieldView;
}> = ({ partMesh, sim, caeData, fieldView }) => {
  const geo = useMemo(() => {
    if (!partMesh.hasRealGeometry || partMesh.indices.length < 3) return null;
    const g = new THREE.BufferGeometry();
    const p = partMesh.positions;
    const idx = partMesh.indices;
    const triCount = Math.floor(idx.length / 3);
    const nonIndexedPos = new Float32Array(triCount * 9);
    const colors = new Float32Array(triCount * 9);
    const c = new THREE.Color();

    for (let t = 0; t < triCount; t++) {
      for (let v = 0; v < 3; v++) {
        const vi = idx[t * 3 + v] * 3;
        const base = (t * 3 + v) * 3;
        nonIndexedPos[base] = p[vi] / 100;
        nonIndexedPos[base + 1] = p[vi + 2] / 100;
        nonIndexedPos[base + 2] = -p[vi + 1] / 100;
      }

      if (fieldView === 'dfm-thickness') {
        const wall = sim.dfm.triangleThicknessMm[t] ?? 99;
        const target = caeData.dfm.minWallTargetMm;
        if (wall < target) c.set('#ef4444');
        else if (wall < target * 1.75) c.set('#f59e0b');
        else c.set('#14b8a6');
      } else {
        const isUnder = sim.dfm.triangleUndercut[t] === 1;
        const draft = sim.dfm.triangleDraftDeg[t] ?? 90;
        if (isUnder) c.set('#ef4444');
        else if (draft < caeData.dfm.minDraftAngleDeg) c.set('#f59e0b');
        else c.set('#22c55e');
      }

      for (let v = 0; v < 3; v++) {
        const base = (t * 3 + v) * 3;
        colors[base] = c.r;
        colors[base + 1] = c.g;
        colors[base + 2] = c.b;
      }
    }

    g.setAttribute('position', new THREE.BufferAttribute(nonIndexedPos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [partMesh, sim.dfm, caeData.dfm, fieldView]);

  useEffect(() => () => geo?.dispose(), [geo]);
  if (!geo) return null;

  return (
    <mesh geometry={geo} castShadow receiveShadow>
      <meshStandardMaterial vertexColors metalness={0.3} roughness={0.45} side={THREE.DoubleSide} />
    </mesh>
  );
};

/** Kinematic mechanism motion viewer animating around user-configured joint & axis. */
const MotionMechanismLayer: React.FC<{
  partMesh: CamPartMesh;
  caeData: CaeProjectData;
  playing: boolean;
  onSampleTelemetry: (val: number) => void;
  color: string;
}> = ({ partMesh, caeData, playing, onSampleTelemetry, color }) => {
  const movingRef = useRef<THREE.Group | null>(null);
  const tRef = useRef(0);

  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    if (!partMesh.hasRealGeometry) {
      const box = new THREE.BoxGeometry(1.0, 0.3, 0.7);
      return box;
    }
    const out = new Float32Array(partMesh.positions.length);
    for (let i = 0; i < partMesh.positions.length; i += 3) {
      out[i] = partMesh.positions[i] / 100;
      out[i + 1] = partMesh.positions[i + 2] / 100;
      out[i + 2] = -partMesh.positions[i + 1] / 100;
    }
    g.setAttribute('position', new THREE.BufferAttribute(out, 3));
    g.setIndex(partMesh.indices);
    g.computeVertexNormals();
    return g;
  }, [partMesh]);

  useEffect(() => () => geo.dispose(), [geo]);

  const pivotThree: [number, number, number] = [
    caeData.motion.pivotMm[0] / 100,
    caeData.motion.pivotMm[2] / 100,
    -caeData.motion.pivotMm[1] / 100,
  ];

  useFrame((_, rawDelta) => {
    const grp = movingRef.current;
    if (!grp) return;
    if (playing) {
      tRef.current += Math.min(rawDelta, 0.05) * caeData.motion.frequencyHz * Math.PI * 2;
    }
    const s = 0.5 + 0.5 * Math.sin(tRef.current);
    const val = caeData.motion.rangeMin + (caeData.motion.rangeMax - caeData.motion.rangeMin) * s;
    onSampleTelemetry(val);

    grp.position.set(0, 0, 0);
    grp.rotation.set(0, 0, 0);
    if (caeData.motion.jointType === 'revolute') {
      const rad = THREE.MathUtils.degToRad(val);
      if (caeData.motion.axis === 'X') grp.rotation.x = rad;
      else if (caeData.motion.axis === 'Y') grp.rotation.z = -rad; // CAD Y -> Three -Z
      else grp.rotation.y = rad; // CAD Z -> Three Y
    } else {
      const offset = val / 100;
      if (caeData.motion.axis === 'X') grp.position.x = offset;
      else if (caeData.motion.axis === 'Y') grp.position.z = -offset;
      else grp.position.y = offset;
    }
  });

  const axisEnd: [number, number, number] =
    caeData.motion.axis === 'X'
      ? [pivotThree[0] + 1.2, pivotThree[1], pivotThree[2]]
      : caeData.motion.axis === 'Y'
        ? [pivotThree[0], pivotThree[1], pivotThree[2] - 1.2]
        : [pivotThree[0], pivotThree[1] + 1.2, pivotThree[2]];
  const axisStart: [number, number, number] =
    caeData.motion.axis === 'X'
      ? [pivotThree[0] - 1.2, pivotThree[1], pivotThree[2]]
      : caeData.motion.axis === 'Y'
        ? [pivotThree[0], pivotThree[1], pivotThree[2] + 1.2]
        : [pivotThree[0], pivotThree[1] - 1.2, pivotThree[2]];

  return (
    <group>
      <Line points={[axisStart, axisEnd]} color="#f59e0b" lineWidth={2} />
      <mesh position={pivotThree}>
        <sphereGeometry args={[0.055, 16, 12]} />
        <meshStandardMaterial color="#f59e0b" />
      </mesh>
      <group position={pivotThree}>
        <group ref={movingRef}>
          <mesh position={[-pivotThree[0], -pivotThree[1], -pivotThree[2]]} geometry={geo} castShadow receiveShadow>
            <meshStandardMaterial color={color} metalness={0.55} roughness={0.35} />
          </mesh>
        </group>
      </group>
    </group>
  );
};

const CameraFitter: React.FC<{
  controlsRef: React.MutableRefObject<OrbitControlsImpl | null>;
  sim: CaeSimulationResult;
  nonce: number;
}> = ({ controlsRef, sim, nonce }) => {
  const { camera } = useThree();
  useEffect(() => {
    const [nx, ny, nz] = sim.gridDims;
    const h = sim.elementSizeMm;
    const cx = (sim.gridOriginMm[0] + (nx * h) / 2) / 100;
    const cy = (sim.gridOriginMm[2] + (nz * h) / 2) / 100;
    const cz = -(sim.gridOriginMm[1] + (ny * h) / 2) / 100;
    const maxDim = Math.max(nx * h, ny * h, nz * h, 60) / 100;
    const d = Math.max(1.8, maxDim * 2.2);
    camera.position.set(cx + d * 0.72, cy + d * 0.62, cz + d * 0.85);
    if (controlsRef.current) {
      controlsRef.current.target.set(cx, cy, cz);
      controlsRef.current.update();
    }
  }, [camera, controlsRef, sim.gridDims, sim.gridOriginMm, sim.elementSizeMm, nonce]);
  return null;
};

export const CaeViewport: React.FC<{
  partMesh: CamPartMesh;
  sim: CaeSimulationResult;
  caeData: CaeProjectData;
  fieldView: CaeFieldView;
}> = ({ partMesh, sim, caeData, fieldView }) => {
  const themeId = useWorkspaceStore((s) => s.themeId);
  const theme = THEMES_BY_ID[themeId];
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  const [playing, setPlaying] = useState(true);
  const [showBcs, setShowBcs] = useState(true);
  const [fitNonce, setFitNonce] = useState(0);
  const [motionVal, setMotionVal] = useState(0);

  const isDfmView = fieldView === 'dfm-thickness' || fieldView === 'dfm-draft';
  const isMotion = caeData.analysisKind === 'motion';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--tn-viewport-bg)] select-none">
      {/* Top-left Study HUD */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex flex-col gap-1">
        <div className="flex items-center gap-2 text-[11px] font-mono-tech text-[var(--tn-text)]">
          <span className="font-display font-semibold uppercase">{caeData.analysisKind}</span>
          <span className="text-[var(--tn-text-subtle)]">·</span>
          <span className="text-[var(--tn-text-muted)]">
            {sim.meshStats.voxelCount} hex voxels ({sim.elementSizeMm.toFixed(1)} mm) · {sim.solveTimeMs.toFixed(0)} ms
          </span>
        </div>
        {isMotion ? (
          <div className="text-[10px] font-mono-tech text-[var(--tn-highlight)]">
            {caeData.motion.jointType.toUpperCase()} {caeData.motion.axis}-axis ·{' '}
            {motionVal.toFixed(1)} {caeData.motion.jointType === 'revolute' ? '°' : 'mm'}
          </div>
        ) : showBcs && !isDfmView ? (
          <div className="flex items-center gap-3 text-[10px] font-mono-tech text-[var(--tn-text-subtle)]">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-[#10b981]" /> Fixed ({caeData.boundary.fixedFace})
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-[#ef4444]" />{' '}
              {caeData.analysisKind === 'thermal'
                ? `Heat (${caeData.boundary.heatSourceFace})`
                : `Load (${caeData.boundary.loadFace})`}
            </span>
          </div>
        ) : null}
      </div>

      {/* Top-right Viewport Controls */}
      <div className="absolute top-2.5 right-14 z-10 flex items-center gap-1 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] p-1 shadow-md">
        {(isMotion || fieldView === 'mode-shape') && (
          <button
            type="button"
            onClick={() => setPlaying((v) => !v)}
            className="inline-flex h-6 items-center gap-1 rounded bg-[var(--tn-primary)] px-2 text-[10px] font-semibold text-[var(--tn-on-primary)] cursor-pointer"
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{playing ? 'Pause' : 'Animate'}</span>
          </button>
        )}
        {!isMotion && !isDfmView && (
          <button
            type="button"
            onClick={() => setShowBcs((v) => !v)}
            className={`inline-flex h-6 items-center rounded px-2 text-[10px] font-medium cursor-pointer ${
              showBcs
                ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                : 'text-[var(--tn-text-subtle)] hover:text-[var(--tn-text)]'
            }`}
          >
            BCs
          </button>
        )}
        <button
          type="button"
          onClick={() => setFitNonce((n) => n + 1)}
          title="Fit camera to model"
          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--tn-text-muted)] hover:text-[var(--tn-highlight)] cursor-pointer"
        >
          <Scan className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setFitNonce((n) => n + 1);
            setPlaying(true);
          }}
          title="Reset view"
          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--tn-text-muted)] hover:text-[var(--tn-text)] cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [2.4, 1.9, 2.6], fov: 36, near: 0.04, far: 120 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      >
        <color attach="background" args={[theme.colors.viewportBg]} />
        <StudioEnv />
        <hemisphereLight args={[theme.isDark ? '#c5dcf7' : '#ffffff', theme.isDark ? '#1e293b' : '#cbd5e1', 0.75]} />
        <directionalLight position={[5, 8, 5]} intensity={1.55} castShadow />
        <directionalLight position={[-5, 4, -4]} intensity={0.75} color="#b8dcff" />

        <Grid
          position={[0, sim.gridOriginMm[2] / 100 - 0.005, 0]}
          args={[18, 18]}
          cellSize={0.5}
          cellThickness={0.5}
          cellColor={theme.colors.gridMinor}
          sectionSize={2.0}
          sectionThickness={1.0}
          sectionColor={theme.colors.gridMajor}
          fadeDistance={18}
          infiniteGrid
        />
        <axesHelper args={[0.9]} />

        {isMotion ? (
          <MotionMechanismLayer
            partMesh={partMesh}
            caeData={caeData}
            playing={playing}
            onSampleTelemetry={setMotionVal}
            color={theme.colors.modelBase}
          />
        ) : isDfmView ? (
          <DfmSurfaceMesh
            partMesh={partMesh}
            sim={sim}
            caeData={caeData}
            fieldView={fieldView}
          />
        ) : (
          <VoxelResultsMesh
            sim={sim}
            caeData={caeData}
            fieldView={fieldView}
            animateMode={playing}
            showBcs={showBcs}
          />
        )}

        <OrbitControls ref={controlsRef} makeDefault enableDamping dampingFactor={0.08} />
        <CameraFitter controlsRef={controlsRef} sim={sim} nonce={fitNonce} />
        <GizmoHelper alignment="top-right" margin={[42, 42]}>
          <GizmoViewcube
            faces={['RIGHT', 'LEFT', 'TOP', 'BOTTOM', 'FRONT', 'BACK']}
            color={theme.colors.panel}
            textColor={theme.colors.text}
            strokeColor={theme.colors.border}
            hoverColor={theme.colors.highlight}
            opacity={0.94}
          />
        </GizmoHelper>
      </Canvas>
    </div>
  );
};
