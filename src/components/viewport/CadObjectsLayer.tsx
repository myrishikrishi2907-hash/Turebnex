import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Edges, Html, TransformControls } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { TransformControls as TransformControlsImpl } from 'three-stdlib';
import { THEMES_BY_ID } from '../../config/themes';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { CadObject, ProjectRecord, UnitSystem, ViewShadeMode } from '../../types/workspace';
import { mmToUnits } from '../../utils/cadMath';

interface CadObjectsLayerProps {
  orbitControlsRef: React.RefObject<OrbitControlsImpl | null>;
  isDraggingGizmoRef: React.MutableRefObject<boolean>;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function materialColorForStress(val: number): string {
  if (val > 0.78) return '#e63946';
  if (val > 0.55) return '#f4a261';
  if (val > 0.32) return '#38bdf8';
  return '#1d4ed8';
}

function getBoundingBoxWorld(obj: CadObject): [number, number, number] {
  const w = Math.max(0.02, obj.dimensionsMm.width / 100);
  const h = Math.max(0.02, obj.dimensionsMm.height / 100);
  const d = Math.max(0.02, obj.dimensionsMm.depth / 100);

  switch (obj.type) {
    case 'cylinder':
    case 'cone':
      return [w, h, w];
    case 'sphere':
      return [w, w, w];
    case 'torus': {
      const R = Math.max(0.08, w / 2);
      const r = Math.max(0.03, Math.min(d / 2, R * 0.65));
      const span = (R + r) * 2;
      return [span, r * 2, span];
    }
    case 'block':
    case 'wedge':
    default:
      return [w, h, d];
  }
}

function formatDimsBadge(obj: CadObject, units: UnitSystem): string {
  const sx = Math.abs(obj.scale[0]);
  const sy = Math.abs(obj.scale[1]);
  const sz = Math.abs(obj.scale[2]);
  const fmt = (mm: number) => mmToUnits(mm, units);

  switch (obj.type) {
    case 'sphere':
      return `Ø ${fmt(obj.dimensionsMm.width * sx)} ${units}`;
    case 'cylinder':
    case 'cone':
      return `Ø ${fmt(obj.dimensionsMm.width * sx)} × H ${fmt(obj.dimensionsMm.height * sy)} ${units}`;
    case 'torus':
      return `Ø ${fmt(obj.dimensionsMm.width * sx)} / T ${fmt(obj.dimensionsMm.depth * sz)} ${units}`;
    case 'block':
    case 'wedge':
    default:
      return `${fmt(obj.dimensionsMm.width * sx)} × ${fmt(obj.dimensionsMm.height * sy)} × ${fmt(obj.dimensionsMm.depth * sz)} ${units}`;
  }
}

interface CadSolidMeshProps {
  obj: CadObject;
  isSelected: boolean;
  isMultiSelected: boolean;
  showDimensions: boolean;
  viewMode: ViewShadeMode;
  units: UnitSystem;
  baseColor: string;
  edgeColor: string;
  selectionColor: string;
  multiSelectionColor: string;
  isDarkTheme: boolean;
  panelBg: string;
  panelText: string;
  onSelect: (id: string, additive: boolean) => void;
  registerRef: (id: string, el: THREE.Group | null) => void;
}

const CadSolidMesh: React.FC<CadSolidMeshProps> = ({
  obj,
  isSelected,
  isMultiSelected,
  showDimensions,
  viewMode,
  units,
  baseColor,
  edgeColor,
  selectionColor,
  multiSelectionColor,
  panelBg,
  panelText,
  onSelect,
  registerRef,
}) => {
  const w = Math.max(0.02, obj.dimensionsMm.width / 100);
  const h = Math.max(0.02, obj.dimensionsMm.height / 100);
  const d = Math.max(0.02, obj.dimensionsMm.depth / 100);

  const wedgeGeo = useMemo(() => {
    if (obj.type !== 'wedge') return null;
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, -h / 2);
    shape.lineTo(w / 2, -h / 2);
    shape.lineTo(-w / 2, h / 2);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: d,
      bevelEnabled: false,
    });
    geo.translate(0, 0, -d / 2);
    geo.computeVertexNormals();
    return geo;
  }, [obj.type, w, h, d]);

  useEffect(() => {
    return () => {
      wedgeGeo?.dispose();
    };
  }, [wedgeGeo]);

  const [bx, by, bz] = useMemo(() => getBoundingBoxWorld(obj), [obj]);

  const bboxEdgesGeo = useMemo(() => {
    if (!isSelected) return null;
    const box = new THREE.BoxGeometry(bx + 0.04, by + 0.04, bz + 0.04);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    return edges;
  }, [isSelected, bx, by, bz]);

  useEffect(() => {
    return () => {
      bboxEdgesGeo?.dispose();
    };
  }, [bboxEdgesGeo]);

  if (!obj.visible) return null;

  const isWireframe = viewMode === 'wireframe';
  const showEdges = viewMode === 'edges' || isSelected;
  const isStress = viewMode === 'stress';
  const highlightColor = isMultiSelected ? multiSelectionColor : selectionColor;
  const resolvedColor = isStress
    ? materialColorForStress(0.56)
    : obj.customColor || baseColor;
  const resolvedEdgeColor = isSelected ? highlightColor : edgeColor;

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const additive = Boolean(e.shiftKey || e.ctrlKey || e.metaKey);
    onSelect(obj.id, additive);
  };

  const renderGeometry = () => {
    switch (obj.type) {
      case 'cylinder':
        return <cylinderGeometry args={[w / 2, w / 2, h, 40]} />;
      case 'sphere':
        return <sphereGeometry args={[w / 2, 36, 24]} />;
      case 'cone':
        return <coneGeometry args={[w / 2, h, 40]} />;
      case 'torus': {
        const majorR = Math.max(0.08, w / 2);
        const tubeR = Math.max(0.03, Math.min(d / 2, majorR * 0.65));
        return <torusGeometry args={[majorR, tubeR, 20, 48]} />;
      }
      case 'wedge':
        return wedgeGeo ? <primitive object={wedgeGeo} attach="geometry" /> : null;
      case 'block':
      default:
        return <boxGeometry args={[w, h, d]} />;
    }
  };

  return (
    <group
      ref={(el) => registerRef(obj.id, el)}
      name={obj.id}
      position={obj.position}
      rotation={[obj.rotation[0] * DEG2RAD, obj.rotation[1] * DEG2RAD, obj.rotation[2] * DEG2RAD]}
      scale={obj.scale}
    >
      <mesh
        castShadow
        receiveShadow
        rotation={obj.type === 'torus' ? [Math.PI / 2, 0, 0] : [0, 0, 0]}
        onClick={handleClick}
      >
        {renderGeometry()}
        <meshStandardMaterial
          color={resolvedColor}
          metalness={isStress ? 0.25 : 0.72}
          roughness={isStress ? 0.55 : 0.3}
          wireframe={isWireframe}
          emissive={isSelected ? highlightColor : '#000000'}
          emissiveIntensity={isSelected ? 0.2 : 0}
        />
        {showEdges && (
          <Edges color={resolvedEdgeColor} threshold={obj.type === 'sphere' ? 35 : 20} />
        )}
      </mesh>

      {isSelected && bboxEdgesGeo && (
        <lineSegments geometry={bboxEdgesGeo} raycast={() => null}>
          <lineBasicMaterial color={highlightColor} transparent opacity={0.85} />
        </lineSegments>
      )}

      {showDimensions && (
        <Html
          position={[0, by / 2 + 0.24, 0]}
          center
          distanceFactor={8}
          style={{ pointerEvents: 'none', userSelect: 'none' }}
        >
          <div
            style={{
              backgroundColor: panelBg,
              color: panelText,
              border: `1px solid ${highlightColor}`,
              borderRadius: '4px',
              padding: '3px 7px',
              fontSize: '10px',
              lineHeight: 1.25,
              whiteSpace: 'nowrap',
              fontFamily: "'JetBrains Mono', monospace",
              boxShadow: '0 4px 14px rgba(0,0,0,0.35)',
            }}
          >
            <div style={{ fontWeight: 600, color: highlightColor }}>{obj.name}</div>
            <div>{formatDimsBadge(obj, units)}</div>
          </div>
        </Html>
      )}
    </group>
  );
};

export const CadObjectsLayer: React.FC<CadObjectsLayerProps> = ({
  orbitControlsRef,
  isDraggingGizmoRef,
}) => {
  const themeId = useWorkspaceStore((s) => s.themeId);
  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const selectedNodeIds = useWorkspaceStore((s) => s.selectedNodeIds);
  const selectedNodeId = useWorkspaceStore((s) => s.selectedNodeId);
  const selectNode = useWorkspaceStore((s) => s.selectNode);
  const transformMode = useWorkspaceStore((s) => s.transformMode);
  const showDimensionsOverlay = useWorkspaceStore((s) => s.showDimensionsOverlay);
  const units = useWorkspaceStore((s) => s.preferences.units);
  const gridSnap = useWorkspaceStore((s) => s.preferences.gridSnap);
  const updateCadObject = useWorkspaceStore((s) => s.updateCadObject);
  const commitHistorySnapshot = useWorkspaceStore((s) => s.commitHistorySnapshot);
  const persistActiveProjectQuietly = useWorkspaceStore((s) => s.persistActiveProjectQuietly);
  const project = useWorkspaceStore(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );

  const theme = THEMES_BY_ID[themeId];
  const cadObjects = project.cadObjects ?? [];
  const selectedCadIds = useMemo(
    () => selectedNodeIds.filter((id) => cadObjects.some((o) => o.id === id)),
    [selectedNodeIds, cadObjects],
  );
  const isMultiSelected = selectedCadIds.length > 1;

  const groupRefs = useRef<Record<string, THREE.Group | null>>({});
  const [attachedObject, setAttachedObject] = useState<THREE.Group | null>(null);
  const transformRef = useRef<TransformControlsImpl | null>(null);
  const preDragSnapshotRef = useRef<ProjectRecord | null>(null);

  const primaryCadObj = useMemo(() => {
    if (!selectedNodeId) return null;
    const found = cadObjects.find((o) => o.id === selectedNodeId && o.visible);
    return found ?? null;
  }, [cadObjects, selectedNodeId]);

  const registerRef = useCallback((id: string, el: THREE.Group | null) => {
    groupRefs.current[id] = el;
  }, []);

  useEffect(() => {
    if (!primaryCadObj || transformMode === 'select') {
      setAttachedObject(null);
      return;
    }
    const el = groupRefs.current[primaryCadObj.id] ?? null;
    setAttachedObject(el);
  }, [primaryCadObj?.id, primaryCadObj?.visible, transformMode]);

  useEffect(() => {
    const controls = transformRef.current;
    if (!controls) return;

    const handleDraggingChanged = (event: { value?: unknown }) => {
      const dragging = Boolean(event.value);
      isDraggingGizmoRef.current = dragging;
      if (orbitControlsRef.current) {
        orbitControlsRef.current.enabled = !dragging;
      }
      if (dragging) {
        const activeProj = useWorkspaceStore.getState().getActiveProject();
        preDragSnapshotRef.current = structuredClone(activeProj);
      } else {
        if (preDragSnapshotRef.current) {
          commitHistorySnapshot(preDragSnapshotRef.current);
          preDragSnapshotRef.current = null;
        }
        persistActiveProjectQuietly();
      }
    };

    const handleObjectChange = () => {
      if (!primaryCadObj || !attachedObject || !isDraggingGizmoRef.current) return;
      const p = attachedObject.position;
      const r = attachedObject.rotation;
      const sc = attachedObject.scale;
      updateCadObject(
        primaryCadObj.id,
        {
          position: [
            Number(p.x.toFixed(3)),
            Number(p.y.toFixed(3)),
            Number(p.z.toFixed(3)),
          ],
          rotation: [
            Number((r.x * RAD2DEG).toFixed(1)),
            Number((r.y * RAD2DEG).toFixed(1)),
            Number((r.z * RAD2DEG).toFixed(1)),
          ],
          scale: [
            Number(Math.max(0.05, sc.x).toFixed(3)),
            Number(Math.max(0.05, sc.y).toFixed(3)),
            Number(Math.max(0.05, sc.z).toFixed(3)),
          ],
        },
        false,
      );
    };

    const ctrlAny = controls as unknown as {
      addEventListener: (name: string, fn: (e: { value?: unknown }) => void) => void;
      removeEventListener: (name: string, fn: (e: { value?: unknown }) => void) => void;
    };
    ctrlAny.addEventListener('dragging-changed', handleDraggingChanged);
    ctrlAny.addEventListener('objectChange', handleObjectChange);
    return () => {
      ctrlAny.removeEventListener('dragging-changed', handleDraggingChanged);
      ctrlAny.removeEventListener('objectChange', handleObjectChange);
      if (orbitControlsRef.current) {
        orbitControlsRef.current.enabled = true;
      }
      isDraggingGizmoRef.current = false;
    };
  }, [
    attachedObject,
    primaryCadObj,
    orbitControlsRef,
    isDraggingGizmoRef,
    commitHistorySnapshot,
    persistActiveProjectQuietly,
    updateCadObject,
  ]);

  return (
    <group name="cad-solids-layer">
      {cadObjects.map((obj) => {
        const isSelected = selectedNodeIds.includes(obj.id);
        return (
          <CadSolidMesh
            key={obj.id}
            obj={obj}
            isSelected={isSelected}
            isMultiSelected={isSelected && isMultiSelected}
            showDimensions={
              showDimensionsOverlay && isSelected && !isMultiSelected && obj.id === primaryCadObj?.id
            }
            viewMode={viewMode}
            units={units}
            baseColor={theme.colors.modelBase}
            edgeColor={theme.colors.wireEdge}
            selectionColor={theme.colors.selection}
            multiSelectionColor={theme.colors.multiSelection}
            isDarkTheme={theme.isDark}
            panelBg={theme.colors.panel}
            panelText={theme.colors.text}
            onSelect={selectNode}
            registerRef={registerRef}
          />
        );
      })}

      {transformMode !== 'select' && attachedObject && primaryCadObj && (
        <TransformControls
          ref={transformRef}
          object={attachedObject}
          mode={transformMode}
          size={0.8}
          translationSnap={gridSnap ? 0.1 : null}
          rotationSnap={gridSnap ? 5 * DEG2RAD : null}
          scaleSnap={gridSnap ? 0.05 : null}
        />
      )}
    </group>
  );
};
