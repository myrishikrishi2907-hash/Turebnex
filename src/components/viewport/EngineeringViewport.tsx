import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  ContactShadows,
  GizmoHelper,
  GizmoViewcube,
  Grid,
  OrbitControls,
} from '@react-three/drei';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as THREE from 'three';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Compass,
  Grid3X3,
  Hexagon,
  Maximize2,
  MousePointer2,
  Move,
  Rotate3D,
  Ruler,
  Scan,
  ScanFace,
  Scissors,
  CircleDot,
  PenTool,
  X,
} from 'lucide-react';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { THEMES_BY_ID } from '../../config/themes';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { CameraPreset, TransformToolMode } from '../../types/workspace';
import { FeatureOperationBar } from '../cad/FeatureOperationBar';
import { CadObjectsLayer } from './CadObjectsLayer';
import { ParametricBodiesLayer } from './ParametricBodiesLayer';
import { ProceduralAssemblies } from './models/ProceduralAssemblies';

const CAMERA_PRESETS: Record<
  Exclude<CameraPreset, 'fit'>,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  iso: { pos: [5.4, 3.9, 5.8], target: [0, 1.05, 0] },
  front: { pos: [0, 1.25, 7.6], target: [0, 1.15, 0] },
  back: { pos: [0, 1.25, -7.6], target: [0, 1.15, 0] },
  top: { pos: [0.01, 8.6, 0.01], target: [0, 0.6, 0] },
  bottom: { pos: [0.01, -7.4, 0.01], target: [0, 0.8, 0] },
  left: { pos: [-7.6, 1.25, 0], target: [0, 1.15, 0] },
  right: { pos: [7.6, 1.25, 0], target: [0, 1.15, 0] },
};

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

const StudioEnvironment: React.FC = () => {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const envTarget = pmrem.fromScene(room, 0.04);
    scene.environment = envTarget.texture;
    room.dispose();
    return () => {
      scene.environment = null;
      envTarget.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
};

interface CameraRigProps {
  preset: CameraPreset;
  requestNonce: number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  sceneContentRef: React.RefObject<THREE.Group | null>;
}

const CameraRig: React.FC<CameraRigProps> = ({
  preset,
  requestNonce,
  controlsRef,
  sceneContentRef,
}) => {
  const { camera } = useThree();
  const activeGoal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  useEffect(() => {
    if (requestNonce === 0) return;

    if (preset === 'fit') {
      const group = sceneContentRef.current;
      if (group) {
        const box = new THREE.Box3().setFromObject(group);
        if (!box.isEmpty()) {
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z, 0.8);
          const fov =
            camera instanceof THREE.PerspectiveCamera
              ? THREE.MathUtils.degToRad(camera.fov)
              : THREE.MathUtils.degToRad(36);
          const aspect =
            camera instanceof THREE.PerspectiveCamera ? Math.max(0.6, camera.aspect) : 1.5;
          const distY = (maxDim / 2) / Math.tan(fov / 2);
          const distX = distY / aspect;
          const distance = Math.max(2.2, Math.min(28, Math.max(distY, distX) * 1.48));
          const dir = new THREE.Vector3(0.72, 0.52, 0.78).normalize();
          activeGoal.current = {
            pos: center.clone().add(dir.multiplyScalar(distance)),
            target: center,
          };
          return;
        }
      }
      activeGoal.current = {
        pos: new THREE.Vector3(...CAMERA_PRESETS.iso.pos),
        target: new THREE.Vector3(...CAMERA_PRESETS.iso.target),
      };
      return;
    }

    const p = CAMERA_PRESETS[preset];
    activeGoal.current = {
      pos: new THREE.Vector3(...p.pos),
      target: new THREE.Vector3(...p.target),
    };
  }, [preset, requestNonce, camera, sceneContentRef]);

  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const cancel = () => {
      activeGoal.current = null;
    };
    ctrl.addEventListener('start', cancel);
    return () => {
      ctrl.removeEventListener('start', cancel);
    };
  }, [controlsRef]);

  useFrame((_, rawDelta) => {
    const goal = activeGoal.current;
    const ctrl = controlsRef.current;
    if (!goal || !ctrl) return;
    const delta = Math.min(rawDelta, 0.05);
    camera.position.x = THREE.MathUtils.damp(camera.position.x, goal.pos.x, 7, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, goal.pos.y, 7, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, goal.pos.z, 7, delta);
    ctrl.target.x = THREE.MathUtils.damp(ctrl.target.x, goal.target.x, 7, delta);
    ctrl.target.y = THREE.MathUtils.damp(ctrl.target.y, goal.target.y, 7, delta);
    ctrl.target.z = THREE.MathUtils.damp(ctrl.target.z, goal.target.z, 7, delta);
    ctrl.update();
    if (
      camera.position.distanceTo(goal.pos) < 0.04 &&
      ctrl.target.distanceTo(goal.target) < 0.04
    ) {
      activeGoal.current = null;
    }
  });

  return null;
};

class ViewportErrorBoundary extends Component<
  { children: React.ReactNode; fallbackTitle: string },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallbackTitle: string }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--tn-viewport-bg)] p-6 text-center">
          <Box className="h-10 w-10 text-[var(--tn-highlight)] mb-3" />
          <div className="font-display text-base font-semibold text-[var(--tn-text)]">
            {this.props.fallbackTitle}
          </div>
          <p className="mt-1.5 max-w-md text-xs text-[var(--tn-text-muted)]">
            Hardware-accelerated 3D rendering is unavailable in this environment. Switch views or open Drafting and Sketch modes to continue working.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

interface EngineeringViewportProps {
  compactHud?: boolean;
}

const TRANSFORM_TOOLS: { id: TransformToolMode; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'select', label: 'Select', icon: MousePointer2 },
  { id: 'translate', label: 'Move', icon: Move },
  { id: 'rotate', label: 'Rotate', icon: Rotate3D },
  { id: 'scale', label: 'Scale', icon: Maximize2 },
];

export const EngineeringViewport: React.FC<EngineeringViewportProps> = ({ compactHud = false }) => {
  const themeId = useWorkspaceStore((s) => s.themeId);
  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const cameraPreset = useWorkspaceStore((s) => s.cameraPreset);
  const cameraRequestNonce = useWorkspaceStore((s) => s.cameraRequestNonce);
  const triggerCameraPreset = useWorkspaceStore((s) => s.triggerCameraPreset);
  const preferences = useWorkspaceStore((s) => s.preferences);
  const setExplodedFactor = useWorkspaceStore((s) => s.setExplodedFactor);
  const toggleSectionPlane = useWorkspaceStore((s) => s.toggleSectionPlane);
  const showDimensionsOverlay = useWorkspaceStore((s) => s.showDimensionsOverlay);
  const toggleShowDimensions = useWorkspaceStore((s) => s.toggleShowDimensions);
  const transformMode = useWorkspaceStore((s) => s.transformMode);
  const setTransformMode = useWorkspaceStore((s) => s.setTransformMode);
  const selectedNodeId = useWorkspaceStore((s) => s.selectedNodeId);
  const selectedNodeIds = useWorkspaceStore((s) => s.selectedNodeIds);
  const selectNode = useWorkspaceStore((s) => s.selectNode);
  const clearSelection = useWorkspaceStore((s) => s.clearSelection);
  const setCursorCoords = useWorkspaceStore((s) => s.setCursorCoords);
  const project = useWorkspaceStore(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );

  const [dockOpen, setDockOpen] = useState(!compactHud);
  const [contextLost, setContextLost] = useState(false);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const sceneContentRef = useRef<THREE.Group | null>(null);
  const isDraggingGizmoRef = useRef(false);
  const theme = THEMES_BY_ID[themeId];
  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);

  const showReferenceAssembly = Boolean(project.showReferenceAssembly);
  const cadCount = project.cadObjects?.length ?? 0;
  const builtBodies = useParametricStore((s) => s.builtBodies);
  const selectedFace = useParametricStore((s) => s.selectedFace);
  const setSelectedFace = useParametricStore((s) => s.setSelectedFace);
  const facePickMode = useParametricStore((s) => s.facePickMode);
  const setFacePickMode = useParametricStore((s) => s.setFacePickMode);
  const createSketch = useParametricStore((s) => s.createSketch);
  const openFeatureDialog = useParametricStore((s) => s.openFeatureDialog);
  const selectParametricBody = useParametricStore((s) => s.selectParametricBody);
  const paramCount = builtBodies.length;
  const sketchCount = (project.parametricFeatures ?? []).filter((f) => f.kind === 'sketch').length;
  const showEmptyPrompt = !showReferenceAssembly && paramCount === 0 && cadCount === 0 && sketchCount === 0;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--tn-viewport-bg)] select-none touch-none">
      {/* Minimal viewport header readout */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-col gap-0.5">
        <div className="font-display text-xs font-semibold text-[var(--tn-text)]">
          {project.name}
        </div>
        <div className="font-mono-tech text-[11px] text-[var(--tn-text-subtle)]">
          {paramCount > 0 ? `${paramCount} PARAMETRIC · ` : ''}
          {cadCount} SOLID{cadCount === 1 ? '' : 'S'} · {project.material} · {viewMode.toUpperCase()}
          {selectedNodeIds.length > 1 ? ` · ${selectedNodeIds.length} SELECTED` : ''}
        </div>
      </div>

      {/* Compact left-side floating transform rail for mouse & touch ergonomics */}
      <div
        className="absolute top-14 left-3 z-10 flex flex-col gap-1 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] p-1 shadow-lg"
        role="toolbar"
        aria-label="Transform tools"
      >
        {TRANSFORM_TOOLS.map((tool) => {
          const Icon = tool.icon;
          const active = transformMode === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => setTransformMode(tool.id)}
              title={tool.label}
              aria-label={tool.label}
              aria-pressed={active}
              className={`inline-flex h-8 w-8 items-center justify-center rounded transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--tn-primary)] text-[var(--tn-on-primary)]'
                  : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)]'
              }`}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}
        <div className="my-0.5 border-t border-[var(--tn-border)]" />
        <button
          type="button"
          onClick={() => setFacePickMode(!facePickMode)}
          title="Pick planar face for Sketch or Hole"
          aria-label="Pick planar face"
          aria-pressed={facePickMode}
          className={`inline-flex h-8 w-8 items-center justify-center rounded transition-colors cursor-pointer ${
            facePickMode
              ? 'bg-[var(--tn-primary)] text-[var(--tn-on-primary)]'
              : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)]'
          }`}
        >
          <ScanFace className="h-4 w-4" />
        </button>
      </div>

      {/* Opaque quick action bar when a face on a parametric solid is selected */}
      {selectedFace && (
        <div className="absolute top-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-2.5 py-1.5 shadow-lg">
          <span className="font-mono-tech text-[11px] text-[var(--tn-text-muted)]">
            {selectedFace.bodyName} face
          </span>
          <button
            type="button"
            onClick={() =>
              createSketch({
                kind: 'face',
                label: `${selectedFace.bodyName} Face`,
                origin: selectedFace.originMm,
                normal: selectedFace.normal,
                xAxis: selectedFace.xAxis,
                yAxis: selectedFace.yAxis,
                parentBodyId: selectedFace.bodyId,
              })
            }
            className="inline-flex h-6 items-center gap-1 rounded bg-[var(--tn-primary)] px-2 text-[11px] font-medium text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
          >
            <PenTool className="h-3 w-3" />
            <span>Sketch on Face</span>
          </button>
          <button
            type="button"
            onClick={() => openFeatureDialog({ kind: 'hole' })}
            className="inline-flex h-6 items-center gap-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
          >
            <CircleDot className="h-3 w-3 text-[var(--tn-highlight)]" />
            <span>Hole</span>
          </button>
          <button
            type="button"
            onClick={() => setSelectedFace(null)}
            className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:text-[var(--tn-text)] cursor-pointer"
            aria-label="Clear selected face"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Opaque docked feature parameter panel */}
      <FeatureOperationBar />

      {/* Clean empty-state callout when no user sketch or solid exists */}
      {showEmptyPrompt && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
          <div className="pointer-events-auto flex max-w-xs flex-col items-center gap-2.5 rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-5 py-4 text-center shadow-xl">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] text-[var(--tn-highlight)]">
              <PenTool className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-sm font-semibold text-[var(--tn-text)]">
                Blank 2D-to-3D Canvas
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--tn-text-muted)]">
                No template model is loaded. Draw your own 2D profile and extrude it directly into a solid.
              </p>
            </div>
            <button
              type="button"
              onClick={() => createSketch()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--tn-primary)] px-3.5 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
            >
              <PenTool className="h-3.5 w-3.5" />
              <span>Start 2D Sketch</span>
            </button>
          </div>
        </div>
      )}

      {/* Interactive 3D Canvas */}
      <ViewportErrorBoundary fallbackTitle={project.name}>
        {contextLost ? (
          <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-xs text-[var(--tn-text-muted)]">
            WebGL context lost. Reloading viewport...
          </div>
        ) : (
          <Canvas
            shadows={!isSoftwareGl}
            dpr={isSoftwareGl ? 1 : [1, 2]}
            camera={{ position: CAMERA_PRESETS.iso.pos, fov: 36, near: 0.1, far: 150 }}
            gl={{
              antialias: !isSoftwareGl,
              preserveDrawingBuffer: true,
              powerPreference: 'high-performance',
              toneMapping: THREE.ACESFilmicToneMapping,
              toneMappingExposure: 1.08,
            }}
            onPointerMissed={(e) => {
              if (e.type === 'click' && !isDraggingGizmoRef.current) {
                clearSelection();
                selectParametricBody(null);
                setSelectedFace(null);
              }
            }}
            onCreated={({ gl }) => {
              const canvas = gl.domElement;
              const onLost = (e: Event) => {
                e.preventDefault();
                setContextLost(true);
              };
              const onRestored = () => setContextLost(false);
              canvas.addEventListener('webglcontextlost', onLost, false);
              canvas.addEventListener('webglcontextrestored', onRestored, false);
            }}
          >
            <color attach="background" args={[theme.colors.viewportBg]} />
            <fog attach="fog" args={[theme.colors.viewportBg, 18, 42]} />

            {/* Invisible coordinate tracking plane for bottom status bar */}
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              position={[0, 0, 0]}
              onPointerMove={(e) => {
                setCursorCoords([e.point.x * 100, e.point.y * 100, e.point.z * 100]);
              }}
            >
              <planeGeometry args={[80, 80]} />
              <meshBasicMaterial visible={false} />
            </mesh>

            <StudioEnvironment />

            <hemisphereLight
              args={[theme.isDark ? '#c5dcf7' : '#ffffff', theme.isDark ? '#1e293b' : '#cbd5e1', 0.72]}
            />
            <directionalLight
              position={[6, 9, 6]}
              intensity={theme.isDark ? 1.8 : 1.55}
              color="#fff4e6"
              castShadow={!isSoftwareGl}
              shadow-mapSize={[1024, 1024]}
              shadow-camera-left={-7}
              shadow-camera-right={7}
              shadow-camera-top={7}
              shadow-camera-bottom={-7}
              shadow-bias={-0.0005}
              shadow-normalBias={0.02}
            />
            <directionalLight position={[-6, 4, -5]} intensity={0.85} color="#b8dcff" />

            {preferences.showGrid && (
              <Grid
                position={[0, 0, 0]}
                args={[28, 28]}
                cellSize={0.5}
                cellThickness={0.6}
                cellColor={theme.colors.gridMinor}
                sectionSize={2.0}
                sectionThickness={1.1}
                sectionColor={theme.colors.gridMajor}
                fadeDistance={26}
                fadeStrength={1.25}
                infiniteGrid
              />
            )}

            {preferences.showOrigin && <axesHelper args={[1.6]} />}

            <group ref={sceneContentRef} name="scene-cad-content">
              {showReferenceAssembly && (
                <ProceduralAssemblies
                  modelType={project.modelType}
                  features={project.features}
                  selectedNodeId={selectedNodeId}
                  selectedNodeIds={selectedNodeIds}
                  onSelectNode={selectNode}
                  viewMode={viewMode}
                  explodedFactor={preferences.explodedFactor}
                  accentColor={theme.colors.selection}
                  multiSelectColor={theme.colors.multiSelection}
                  modelBaseColor={theme.colors.modelBase}
                  modelSecondaryColor={theme.colors.modelSecondary}
                  showSectionPlane={preferences.showSectionPlane}
                />
              )}

              <CadObjectsLayer
                orbitControlsRef={controlsRef}
                isDraggingGizmoRef={isDraggingGizmoRef}
              />

              <ParametricBodiesLayer />
            </group>

            <ContactShadows
              position={[0, 0.008, 0]}
              opacity={theme.isDark ? 0.42 : 0.26}
              scale={14}
              blur={2.2}
              far={5}
              frames={1}
            />

            <OrbitControls
              ref={controlsRef}
              makeDefault
              enableDamping={!isSoftwareGl}
              dampingFactor={0.08}
              target={CAMERA_PRESETS.iso.target}
              minDistance={1.5}
              maxDistance={28}
              maxPolarAngle={Math.PI}
              touches={{
                ONE: THREE.TOUCH.ROTATE,
                TWO: THREE.TOUCH.DOLLY_PAN,
              }}
            />

            <CameraRig
              preset={cameraPreset}
              requestNonce={cameraRequestNonce}
              controlsRef={controlsRef}
              sceneContentRef={sceneContentRef}
            />

            <GizmoHelper alignment="top-right" margin={[62, 62]}>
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
        )}
      </ViewportErrorBoundary>

      {/* Collapsible Unified Bottom Viewport Dock (zero backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center max-w-[97%]">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="pointer-events-auto mb-1 inline-flex items-center gap-1 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--tn-text-muted)] hover:text-[var(--tn-text)] cursor-pointer"
        >
          {dockOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
          <span>{dockOpen ? 'Hide Controls' : 'Viewport Controls'}</span>
        </button>

        {dockOpen && (
          <div className="pointer-events-auto tn-no-scrollbar flex max-w-full items-center gap-2 overflow-x-auto rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-2.5 py-1.5 shadow-xl">
            <div className="flex items-center gap-0.5 border-r border-[var(--tn-border)] pr-2">
              <button
                type="button"
                onClick={() => triggerCameraPreset('fit')}
                className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium text-[var(--tn-highlight)] hover:bg-[var(--tn-surface-hover)] whitespace-nowrap cursor-pointer"
                title="Fit all geometry (F)"
              >
                <Scan className="h-3 w-3" />
                <span>Fit</span>
              </button>
              {(
                [
                  { id: 'iso', label: 'Iso' },
                  { id: 'front', label: 'Front' },
                  { id: 'back', label: 'Back' },
                  { id: 'top', label: 'Top' },
                  { id: 'bottom', label: 'Bot' },
                  { id: 'left', label: 'Left' },
                  { id: 'right', label: 'Right' },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => triggerCameraPreset(cam.id)}
                  className="inline-flex h-7 items-center gap-1 rounded px-1.5 text-[11px] font-medium text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] whitespace-nowrap cursor-pointer"
                  title={`${cam.label} view`}
                >
                  {cam.id === 'iso' && <Compass className="h-3 w-3 text-[var(--tn-highlight)]" />}
                  <span>{cam.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-0.5 border-r border-[var(--tn-border)] pr-2">
              <button
                type="button"
                onClick={() => setViewMode('solid')}
                className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  viewMode === 'solid'
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                }`}
              >
                <Box className="h-3 w-3" />
                <span>Solid</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('edges')}
                className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  viewMode === 'edges'
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                }`}
              >
                <Hexagon className="h-3 w-3" />
                <span>Edges</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('wireframe')}
                className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  viewMode === 'wireframe'
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                }`}
              >
                <Grid3X3 className="h-3 w-3" />
                <span>Mesh</span>
              </button>
              <button
                type="button"
                onClick={toggleShowDimensions}
                className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  showDimensionsOverlay
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                }`}
                title="Toggle 3D dimension readout overlay"
              >
                <Ruler className="h-3 w-3" />
                <span>Dims</span>
              </button>
              <button
                type="button"
                onClick={toggleSectionPlane}
                className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  preferences.showSectionPlane
                    ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                    : 'text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
                }`}
                title="Toggle section cut plane"
              >
                <Scissors className="h-3 w-3" />
              </button>
            </div>

            {showReferenceAssembly && (
              <div className="flex items-center gap-2 pl-0.5 shrink-0">
                <span className="text-[11px] text-[var(--tn-text-subtle)]">Explode</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={preferences.explodedFactor}
                  onChange={(e) => setExplodedFactor(parseFloat(e.target.value))}
                  className="w-20 accent-[var(--tn-primary)] cursor-pointer"
                  aria-label="Explode assembly slider"
                />
                <span className="w-8 text-right font-mono-tech text-[11px] text-[var(--tn-text)]">
                  {Math.round(preferences.explodedFactor * 100)}%
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
