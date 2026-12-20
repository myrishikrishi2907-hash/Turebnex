import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  Edges,
  GizmoHelper,
  GizmoViewcube,
  Grid,
  Line,
  OrbitControls,
  TransformControls,
} from '@react-three/drei';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Eye,
  EyeOff,
  Link2,
  Lock,
  Move,
  Pause,
  Play,
  Plus,
  Rotate3D,
  Save,
  ShieldAlert,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  buildPrimitiveMeshData,
  computeMeshStats,
  createComponentFromCadObject,
  createStarterAssemblyComponents,
  detectAssemblyCollisions,
  parseStlToMeshData,
  solveAssemblyConstraints,
  threeBodyPositionsToCadMesh,
} from '../../cad/assemblyEngine';
import { THEMES_BY_ID } from '../../config/themes';
import { saveProjectRecord } from '../../db/indexedDb';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type {
  AssemblyComponent,
  AssemblyConstraint,
  AssemblyConstraintKind,
  AssemblyData,
  AssemblyGeometryRef,
  AssemblyRefKind,
  CollisionPair,
} from '../../types/assembly';
import type { Vec3 } from '../../types/parametric';
import type { PrimitiveType } from '../../types/workspace';

/** CAD Z-up mm -> Three.js Y-up (1 unit = 100mm) */
function cadMmToThree(v: Vec3): [number, number, number] {
  return [v[0] / 100, v[2] / 100, -v[1] / 100];
}

function threeToCadMm(v: [number, number, number]): Vec3 {
  return [v[0] * 100, -v[2] * 100, v[1] * 100];
}

function cadLocalToThreeGeometry(positions: number[], indices: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    out[i] = positions[i] / 100;
    out[i + 1] = positions[i + 2] / 100;
    out[i + 2] = -positions[i + 1] / 100;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(out, 3));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

const StudioEnv: React.FC = () => {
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

const ExplodeAnimator: React.FC<{
  playing: boolean;
  onTick: (val: number) => void;
}> = ({ playing, onTick }) => {
  const tRef = useRef(0);
  useFrame((_, delta) => {
    if (!playing) return;
    tRef.current += Math.min(delta, 0.05) * 1.15;
    const factor = 0.5 - 0.5 * Math.cos(tRef.current);
    onTick(factor);
  });
  return null;
};

const AssemblyComponentMesh: React.FC<{
  comp: AssemblyComponent;
  explodedFactor: number;
  isSelected: boolean;
  hasInterference: boolean;
  baseColor: string;
  selectionColor: string;
  highlightColor: string;
  pickMode: AssemblyRefKind | null;
  onPick: (comp: AssemblyComponent, localPtMm: Vec3, localDir: Vec3) => void;
  registerMesh: (id: string, mesh: THREE.Mesh | null) => void;
}> = ({
  comp,
  explodedFactor,
  isSelected,
  hasInterference,
  baseColor,
  selectionColor,
  highlightColor,
  pickMode,
  onPick,
  registerMesh,
}) => {
  const geometry = useMemo(
    () => cadLocalToThreeGeometry(comp.mesh.positions, comp.mesh.indices),
    [comp.mesh.positions, comp.mesh.indices],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);

  const pos = useMemo<[number, number, number]>(
    () =>
      cadMmToThree([
        comp.positionMm[0] + comp.explodeVectorMm[0] * explodedFactor,
        comp.positionMm[1] + comp.explodeVectorMm[1] * explodedFactor,
        comp.positionMm[2] + comp.explodeVectorMm[2] * explodedFactor,
      ]),
    [comp.positionMm, comp.explodeVectorMm, explodedFactor],
  );

  const rot = useMemo<[number, number, number]>(
    () => [
      THREE.MathUtils.degToRad(comp.rotationDeg[0]),
      THREE.MathUtils.degToRad(comp.rotationDeg[2]),
      THREE.MathUtils.degToRad(-comp.rotationDeg[1]),
    ],
    [comp.rotationDeg],
  );

  if (!comp.visible) return null;

  const color = hasInterference
    ? '#ef4444'
    : isSelected
      ? selectionColor
      : comp.color || baseColor;

  return (
    <mesh
      ref={(el) => registerMesh(comp.id, el)}
      geometry={geometry}
      position={pos}
      rotation={rot}
      scale={comp.scale}
      castShadow
      receiveShadow
      onClick={(e) => {
        e.stopPropagation();
        const meshObj = e.object as THREE.Mesh;
        const localPtThree = meshObj.worldToLocal(e.point.clone());
        const localPtMm = threeToCadMm([localPtThree.x, localPtThree.y, localPtThree.z]);
        const nThree = e.face?.normal ? e.face.normal.clone().normalize() : new THREE.Vector3(0, 1, 0);
        const localDir: Vec3 =
          pickMode === 'axis'
            ? [0, 0, 1]
            : pickMode === 'edge'
              ? (() => {
                  // Tangent perpendicular to normal
                  const ref = Math.abs(nThree.z) < 0.8 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
                  const t = new THREE.Vector3().crossVectors(nThree, ref).normalize();
                  return [t.x, -t.z, t.y] as Vec3;
                })()
              : [nThree.x, -nThree.z, nThree.y];
        const mag = Math.hypot(localDir[0], localDir[1], localDir[2]) || 1;
        onPick(comp, localPtMm, [localDir[0] / mag, localDir[1] / mag, localDir[2] / mag]);
      }}
    >
      <meshStandardMaterial
        color={color}
        metalness={0.48}
        roughness={0.35}
        emissive={hasInterference ? '#dc2626' : isSelected ? selectionColor : '#000000'}
        emissiveIntensity={hasInterference ? 0.22 : isSelected ? 0.14 : 0}
      />
      <Edges
        threshold={24}
        color={hasInterference ? '#fca5a5' : isSelected ? highlightColor : '#1e293b'}
        opacity={isSelected || hasInterference ? 0.95 : 0.45}
        transparent
      />
    </mesh>
  );
};

const CONSTRAINT_KINDS: { id: AssemblyConstraintKind; label: string; needsValue?: boolean; unit?: string }[] = [
  { id: 'fixed', label: 'Fixed' },
  { id: 'coincident', label: 'Coincident' },
  { id: 'concentric', label: 'Concentric' },
  { id: 'parallel', label: 'Parallel' },
  { id: 'perpendicular', label: 'Perpendicular' },
  { id: 'distance', label: 'Distance', needsValue: true, unit: 'mm' },
  { id: 'angle', label: 'Angle', needsValue: true, unit: '°' },
  { id: 'tangent', label: 'Tangent' },
];

export const AssemblyModule: React.FC = () => {
  const themeId = useWorkspaceStore((s) => s.themeId);
  const projects = useWorkspaceStore((s) => s.projects);
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const saveActiveProject = useWorkspaceStore((s) => s.saveActiveProject);
  const project = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const builtBodies = useParametricStore((s) => s.builtBodies);
  const theme = THEMES_BY_ID[themeId];

  const [selectedCompId, setSelectedCompId] = useState<string | null>(null);
  const [gizmoMode, setGizmoMode] = useState<'none' | 'translate' | 'rotate'>('translate');
  const [pickMode, setPickMode] = useState<AssemblyRefKind | null>(null);
  const [refA, setRefA] = useState<AssemblyGeometryRef | null>(null);
  const [refB, setRefB] = useState<AssemblyGeometryRef | null>(null);
  const [newConstraintKind, setNewConstraintKind] = useState<AssemblyConstraintKind>('coincident');
  const [newConstraintVal, setNewConstraintVal] = useState<number>(20);
  const [collisions, setCollisions] = useState<CollisionPair[]>([]);
  const [explodePlaying, setExplodePlaying] = useState(false);
  const [liveExplode, setLiveExplode] = useState<number>(project.assemblyData?.explodedFactor ?? 0);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [tab, setTab] = useState<'tree' | 'constraints' | 'collisions'>('tree');

  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const meshMapRef = useRef<Record<string, THREE.Mesh | null>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachedMesh, setAttachedMesh] = useState<THREE.Mesh | null>(null);

  const assemblyData: AssemblyData = useMemo(
    () =>
      project.assemblyData ?? {
        components: [],
        constraints: [],
        explodedFactor: 0,
        updatedAt: 0,
      },
    [project.assemblyData],
  );

  const commitAssembly = (next: AssemblyData) => {
    const updated = {
      ...project,
      assemblyData: { ...next, updatedAt: Date.now() },
      updatedAt: Date.now(),
    };
    useWorkspaceStore.setState((s) => ({
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    void saveProjectRecord(updated);
  };

  // Initialize assembly from the user's own CAD parts (never force a template model)
  useEffect(() => {
    if (!project.assemblyData) {
      const userBodies = useParametricStore.getState().builtBodies;
      const comps: AssemblyComponent[] = [];
      for (const b of userBodies) {
        const mesh = threeBodyPositionsToCadMesh(b.positions, b.indices);
        const stats = computeMeshStats(mesh, b.material);
        comps.push({
          id: `ac-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          name: b.name,
          sourceKind: 'parametric-part',
          sourceProjectId: project.id,
          sourceBodyId: b.id,
          parentId: null,
          visible: true,
          fixed: comps.length === 0,
          material: b.material,
          positionMm: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          explodeVectorMm: [0, 0, comps.length * 60],
          mesh,
          ...stats,
          createdAt: Date.now(),
        });
      }
      for (const o of project.cadObjects ?? []) {
        comps.push(createComponentFromCadObject(o));
      }
      commitAssembly({
        components: comps,
        constraints: [],
        explodedFactor: 0,
        updatedAt: Date.now(),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  // Sync attached TransformControls mesh safely outside ref callbacks
  useEffect(() => {
    if (gizmoMode === 'none' || !selectedCompId) {
      setAttachedMesh(null);
      return;
    }
    const sel = assemblyData.components.find((c) => c.id === selectedCompId);
    if (!sel || sel.fixed || !sel.visible) {
      setAttachedMesh(null);
      return;
    }
    setAttachedMesh(meshMapRef.current[selectedCompId] ?? null);
  }, [selectedCompId, gizmoMode, assemblyData.components]);

  const selectedComp = assemblyData.components.find((c) => c.id === selectedCompId) ?? null;

  const interferingIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of collisions) {
      if (c.severity === 'interference') {
        set.add(c.componentAId);
        set.add(c.componentBId);
      }
    }
    return set;
  }, [collisions]);

  const handleCreateNewAssembly = () => {
    commitAssembly({ components: [], constraints: [], explodedFactor: 0, updatedAt: Date.now() });
    setSelectedCompId(null);
    setLiveExplode(0);
    setCollisions([]);
    setRefA(null);
    setRefB(null);
    pushToast('Created blank assembly.', 'success');
  };

  const handleLoadStarterTemplate = () => {
    const comps = createStarterAssemblyComponents();
    commitAssembly({ components: comps, constraints: [], explodedFactor: 0, updatedAt: Date.now() });
    setAddMenuOpen(false);
    setLiveExplode(0);
    setCollisions([]);
    setRefA(null);
    setRefB(null);
    pushToast('Loaded sample 3-part assembly.', 'info');
  };

  const handleAddPrimitive = (type: PrimitiveType) => {
    const dims =
      type === 'cylinder' || type === 'cone'
        ? { width: 60, height: 60, depth: 60 }
        : type === 'sphere'
          ? { width: 60, height: 60, depth: 60 }
          : type === 'torus'
            ? { width: 80, height: 18, depth: 18 }
            : { width: 90, height: 30, depth: 60 };
    const mesh = buildPrimitiveMeshData(type, dims);
    const stats = computeMeshStats(mesh, project.material);
    const offset = assemblyData.components.length * 45;
    const comp: AssemblyComponent = {
      id: `ac-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${type.charAt(0).toUpperCase() + type.slice(1)} ${assemblyData.components.length + 1}`,
      sourceKind: 'primitive',
      primitiveType: type,
      dimensionsMm: dims,
      parentId: selectedCompId ?? null,
      visible: true,
      fixed: false,
      material: project.material,
      positionMm: [offset, 0, dims.height / 2 + 24],
      rotationDeg: [0, 0, 0],
      scale: [1, 1, 1],
      explodeVectorMm: [offset * 0.6, 0, 80],
      mesh,
      ...stats,
      createdAt: Date.now(),
    };
    commitAssembly({ ...assemblyData, components: [...assemblyData.components, comp] });
    setSelectedCompId(comp.id);
    setAddMenuOpen(false);
    pushToast(`Added ${comp.name} to assembly.`);
  };

  const handleAddActiveParametricBodies = () => {
    if (builtBodies.length === 0 && (project.cadObjects?.length ?? 0) === 0) {
      pushToast('No parametric solids or CAD primitives in current project yet.', 'warning');
      return;
    }
    const added: AssemblyComponent[] = [];
    for (const b of builtBodies) {
      const mesh = threeBodyPositionsToCadMesh(b.positions, b.indices);
      const stats = computeMeshStats(mesh, b.material);
      added.push({
        id: `ac-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: b.name,
        sourceKind: 'parametric-part',
        sourceProjectId: project.id,
        sourceBodyId: b.id,
        parentId: null,
        visible: true,
        fixed: false,
        material: b.material,
        positionMm: [0, 0, 0],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        explodeVectorMm: [0, 0, 80 + added.length * 60],
        mesh,
        ...stats,
        createdAt: Date.now(),
      });
    }
    for (const o of project.cadObjects ?? []) {
      added.push(createComponentFromCadObject(o));
    }
    commitAssembly({ ...assemblyData, components: [...assemblyData.components, ...added] });
    setAddMenuOpen(false);
    pushToast(`Inserted ${added.length} CAD part${added.length === 1 ? '' : 's'} into assembly.`, 'success');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const name = file.name.replace(/\.(stl|json)$/i, '');
      if (file.name.toLowerCase().endsWith('.stl')) {
        const buf = await file.arrayBuffer();
        const mesh = parseStlToMeshData(buf);
        if (mesh.indices.length < 3) {
          pushToast('STL file contained no readable triangles.', 'warning');
          return;
        }
        const stats = computeMeshStats(mesh, project.material);
        const comp: AssemblyComponent = {
          id: `ac-stl-${Date.now()}`,
          name,
          sourceKind: 'imported-stl',
          parentId: null,
          visible: true,
          fixed: false,
          material: project.material,
          positionMm: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          explodeVectorMm: [0, 0, 90],
          mesh,
          ...stats,
          createdAt: Date.now(),
        };
        commitAssembly({ ...assemblyData, components: [...assemblyData.components, comp] });
        setSelectedCompId(comp.id);
        pushToast(`Imported STL component "${name}" (${Math.round(mesh.indices.length / 3)} tris).`, 'success');
      } else if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text) as { positions?: number[]; indices?: number[]; name?: string };
        if (!Array.isArray(parsed.positions) || !Array.isArray(parsed.indices)) {
          pushToast('JSON component must include positions[] and indices[].', 'warning');
          return;
        }
        const mesh = { positions: parsed.positions, indices: parsed.indices };
        const stats = computeMeshStats(mesh, project.material);
        const comp: AssemblyComponent = {
          id: `ac-json-${Date.now()}`,
          name: parsed.name || name,
          sourceKind: 'imported-json',
          parentId: null,
          visible: true,
          fixed: false,
          material: project.material,
          positionMm: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          explodeVectorMm: [0, 0, 90],
          mesh,
          ...stats,
          createdAt: Date.now(),
        };
        commitAssembly({ ...assemblyData, components: [...assemblyData.components, comp] });
        setSelectedCompId(comp.id);
        pushToast(`Imported component "${comp.name}".`, 'success');
      }
    } catch {
      pushToast('Failed to import component file.', 'warning');
    } finally {
      e.target.value = '';
    }
  };

  const updateComponent = (id: string, patch: Partial<AssemblyComponent>, reSolve = false) => {
    const nextComps = assemblyData.components.map((c) => (c.id === id ? { ...c, ...patch } : c));
    if (reSolve && assemblyData.constraints.length > 0) {
      const solved = solveAssemblyConstraints(nextComps, assemblyData.constraints);
      commitAssembly({ ...assemblyData, components: solved.components, constraints: solved.constraints });
    } else {
      commitAssembly({ ...assemblyData, components: nextComps });
    }
  };

  const removeComponent = (id: string) => {
    const nextComps = assemblyData.components
      .filter((c) => c.id !== id)
      .map((c) => (c.parentId === id ? { ...c, parentId: null } : c));
    const nextConstraints = assemblyData.constraints.filter(
      (k) => k.refA.componentId !== id && k.refB?.componentId !== id,
    );
    commitAssembly({ ...assemblyData, components: nextComps, constraints: nextConstraints });
    if (selectedCompId === id) setSelectedCompId(null);
    pushToast('Component removed from assembly.');
  };

  const handlePickGeometry = (comp: AssemblyComponent, localPtMm: Vec3, localDir: Vec3) => {
    setSelectedCompId(comp.id);
    if (!pickMode) return;
    const ref: AssemblyGeometryRef = {
      componentId: comp.id,
      refKind: pickMode,
      localPointMm: localPtMm,
      localDirection: localDir,
      label: `${comp.name} ${pickMode}`,
    };
    if (!refA || (refA && refB)) {
      setRefA(ref);
      setRefB(null);
      pushToast(`Picked Reference A: ${ref.label}. Now pick Reference B.`);
    } else {
      setRefB(ref);
      pushToast(`Picked Reference B: ${ref.label}. Click Apply Constraint.`);
    }
  };

  const handleAddConstraint = () => {
    if (!refA) {
      pushToast('Select a face, edge, or axis first.', 'warning');
      return;
    }
    if (newConstraintKind !== 'fixed' && !refB) {
      pushToast('Select both Reference A and Reference B on two components.', 'warning');
      return;
    }
    const c: AssemblyConstraint = {
      id: `ak-${Date.now()}`,
      name: `${newConstraintKind.charAt(0).toUpperCase() + newConstraintKind.slice(1)} ${assemblyData.constraints.length + 1}`,
      kind: newConstraintKind,
      refA,
      refB: newConstraintKind === 'fixed' ? undefined : refB ?? undefined,
      value: newConstraintKind === 'distance' || newConstraintKind === 'angle' ? newConstraintVal : undefined,
      enabled: true,
    };
    const nextComps =
      newConstraintKind === 'fixed'
        ? assemblyData.components.map((cp) => (cp.id === refA.componentId ? { ...cp, fixed: true } : cp))
        : assemblyData.components;
    const solved = solveAssemblyConstraints(nextComps, [...assemblyData.constraints, c]);
    commitAssembly({ ...assemblyData, components: solved.components, constraints: solved.constraints });
    setCollisions(detectAssemblyCollisions(solved.components, liveExplode));
    setRefA(null);
    setRefB(null);
    setPickMode(null);
    pushToast(
      `Solved ${c.name}: ${solved.solvedCount} satisfied, ${solved.failedCount} unsatisfied.`,
      solved.failedCount === 0 ? 'success' : 'warning',
    );
  };

  const handleSolveAll = () => {
    const solved = solveAssemblyConstraints(assemblyData.components, assemblyData.constraints);
    commitAssembly({ ...assemblyData, components: solved.components, constraints: solved.constraints });
    pushToast(`Solved constraints: ${solved.solvedCount} OK, ${solved.failedCount} unsatisfied.`);
  };

  const handleRunCollisions = () => {
    const hits = detectAssemblyCollisions(assemblyData.components, liveExplode);
    setCollisions(hits);
    setTab('collisions');
    const interferences = hits.filter((h) => h.severity === 'interference').length;
    pushToast(
      interferences > 0
        ? `Detected ${interferences} interference${interferences === 1 ? '' : 's'} (${hits.length} pair${hits.length === 1 ? '' : 's'}).`
        : hits.length > 0
          ? `${hits.length} contact pair(s), zero interferences.`
          : 'No collisions or interferences detected.',
      interferences > 0 ? 'warning' : 'success',
    );
  };

  const renderHierarchy = (parentId: string | null, depth: number) =>
    assemblyData.components
      .filter((c) => (c.parentId ?? null) === parentId)
      .map((comp) => {
        const isSel = selectedCompId === comp.id;
        const hasHit = interferingIds.has(comp.id);
        return (
          <div key={comp.id}>
            <div
              onClick={() => setSelectedCompId(comp.id)}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              className={`group flex items-center gap-1 rounded px-1.5 py-1 text-[11px] cursor-pointer ${
                isSel
                  ? 'bg-[var(--tn-surface-active)] text-[var(--tn-text)]'
                  : 'text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)]'
              }`}
            >
              <Box className={`h-3 w-3 shrink-0 ${hasHit ? 'text-red-400' : isSel ? 'text-[var(--tn-highlight)]' : 'opacity-70'}`} />
              <span className={`min-w-0 flex-1 truncate font-medium ${!comp.visible ? 'opacity-40 line-through' : ''}`}>
                {comp.name}
              </span>
              {comp.fixed && <Lock className="h-2.5 w-2.5 text-amber-400 shrink-0" />}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  updateComponent(comp.id, { fixed: !comp.fixed });
                }}
                className="hidden group-hover:inline-flex h-4 w-4 items-center justify-center rounded hover:bg-black/20 cursor-pointer"
                title={comp.fixed ? 'Unfix component' : 'Fix component'}
              >
                {comp.fixed ? <Unlock className="h-2.5 w-2.5" /> : <Lock className="h-2.5 w-2.5" />}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  updateComponent(comp.id, { visible: !comp.visible });
                }}
                className="inline-flex h-4 w-4 items-center justify-center rounded hover:bg-black/20 cursor-pointer"
                title={comp.visible ? 'Hide' : 'Show'}
              >
                {comp.visible ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeComponent(comp.id);
                }}
                className="hidden group-hover:inline-flex h-4 w-4 items-center justify-center rounded text-red-400 hover:bg-black/20 cursor-pointer"
                title="Remove"
              >
                <Trash2 className="h-2.5 w-2.5" />
              </button>
            </div>
            {renderHierarchy(comp.id, depth + 1)}
          </div>
        );
      });

  return (
    <div className="flex h-full w-full overflow-hidden bg-[var(--tn-viewport-bg)]">
      <input
        ref={fileInputRef}
        type="file"
        accept=".stl,.json"
        className="hidden"
        onChange={(e) => void handleImportFile(e)}
      />

      {/* Left Assembly Tree & Constraints Rail */}
      <aside className="flex w-72 shrink-0 flex-col border-r border-[var(--tn-border)] bg-[var(--tn-panel-alt)]">
        <div className="flex items-center justify-between border-b border-[var(--tn-border)] px-3 py-2">
          <span className="font-display text-xs font-semibold text-[var(--tn-text)]">
            Assembly Studio
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleCreateNewAssembly}
              className="rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--tn-text-muted)] hover:text-[var(--tn-text)] cursor-pointer"
              title="Clear and create a blank assembly"
            >
              New
            </button>
            <button
              type="button"
              onClick={() => void saveActiveProject()}
              className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] text-[var(--tn-highlight)] cursor-pointer"
              title="Save assembly to IndexedDB"
            >
              <Save className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Add / Import Toolbar */}
        <div className="flex items-center gap-1 border-b border-[var(--tn-border)] p-2">
          <button
            type="button"
            onClick={() => setAddMenuOpen((v) => !v)}
            className="flex flex-1 items-center justify-center gap-1 rounded bg-[var(--tn-primary)] py-1 text-[11px] font-medium text-[var(--tn-on-primary)] cursor-pointer"
          >
            <Plus className="h-3 w-3" />
            <span>Add Part</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 py-1 text-[11px] text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
            title="Import STL or JSON component"
          >
            <Upload className="h-3 w-3" />
            <span>Import</span>
          </button>
        </div>

        {addMenuOpen && (
          <div className="border-b border-[var(--tn-border)] bg-[var(--tn-panel)] p-2 space-y-1.5">
            <button
              type="button"
              onClick={handleAddActiveParametricBodies}
              className="w-full rounded border border-[var(--tn-highlight)]/50 bg-[var(--tn-surface-active)] py-1 text-[11px] font-medium text-[var(--tn-highlight)] cursor-pointer"
            >
              Insert Active Project CAD Parts
            </button>
            <div className="grid grid-cols-3 gap-1">
              {(['block', 'cylinder', 'sphere', 'cone', 'torus', 'wedge'] as PrimitiveType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleAddPrimitive(t)}
                  className="rounded border border-[var(--tn-border)] py-1 text-[10px] capitalize text-[var(--tn-text-muted)] hover:text-[var(--tn-text)] cursor-pointer"
                >
                  {t}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleLoadStarterTemplate}
              className="w-full rounded border border-[var(--tn-border)] py-1 text-[10px] text-[var(--tn-text-subtle)] hover:text-[var(--tn-text)] cursor-pointer"
            >
              Load Sample 3-Part Assembly
            </button>
          </div>
        )}

        {/* Tabs */}
        <div className="grid grid-cols-3 border-b border-[var(--tn-border)] text-[10px] font-semibold">
          {([
            ['tree', `Parts (${assemblyData.components.length})`],
            ['constraints', `Mates (${assemblyData.constraints.length})`],
            ['collisions', `Check (${collisions.filter((c) => c.severity === 'interference').length})`],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`py-1.5 border-b-2 cursor-pointer ${
                tab === id
                  ? 'border-[var(--tn-highlight)] text-[var(--tn-highlight)] bg-[var(--tn-panel)]'
                  : 'border-transparent text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="tn-scrollbar flex-1 overflow-y-auto p-2 space-y-2">
          {tab === 'tree' && (
            <>
              <div className="space-y-0.5">{renderHierarchy(null, 0)}</div>
              {selectedComp && (
                <div className="mt-3 space-y-2 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2 text-[11px]">
                  <div className="flex items-center justify-between font-semibold text-[var(--tn-text)]">
                    <span className="truncate">{selectedComp.name}</span>
                    <span className="font-mono-tech text-[10px] text-[var(--tn-highlight)]">
                      {selectedComp.fixed ? 'FIXED' : 'FREE'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['X', 'Y', 'Z'] as const).map((ax, i) => (
                      <label key={ax} className="text-[9px] text-[var(--tn-text-subtle)]">
                        {ax} mm
                        <input
                          type="number"
                          step={5}
                          disabled={selectedComp.fixed}
                          value={Math.round(selectedComp.positionMm[i] * 10) / 10}
                          onChange={(e) => {
                            const next: Vec3 = [...selectedComp.positionMm];
                            next[i] = parseFloat(e.target.value) || 0;
                            updateComponent(selectedComp.id, { positionMm: next }, true);
                          }}
                          className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1 py-0.5 font-mono-tech text-[10px] text-[var(--tn-text)]"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['Rx', 'Ry', 'Rz'] as const).map((ax, i) => (
                      <label key={ax} className="text-[9px] text-[var(--tn-text-subtle)]">
                        {ax}°
                        <input
                          type="number"
                          step={15}
                          disabled={selectedComp.fixed}
                          value={Math.round(selectedComp.rotationDeg[i] * 10) / 10}
                          onChange={(e) => {
                            const next: Vec3 = [...selectedComp.rotationDeg];
                            next[i] = parseFloat(e.target.value) || 0;
                            updateComponent(selectedComp.id, { rotationDeg: next }, true);
                          }}
                          className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1 py-0.5 font-mono-tech text-[10px] text-[var(--tn-text)]"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['Ex', 'Ey', 'Ez'] as const).map((ax, i) => (
                      <label key={ax} className="text-[9px] text-[var(--tn-text-subtle)]">
                        {ax} mm
                        <input
                          type="number"
                          step={10}
                          value={selectedComp.explodeVectorMm[i]}
                          onChange={(e) => {
                            const next: Vec3 = [...selectedComp.explodeVectorMm];
                            next[i] = parseFloat(e.target.value) || 0;
                            updateComponent(selectedComp.id, { explodeVectorMm: next });
                          }}
                          className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1 py-0.5 font-mono-tech text-[10px] text-[var(--tn-text)]"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="flex justify-between text-[10px] text-[var(--tn-text-subtle)] font-mono-tech pt-1 border-t border-[var(--tn-border)]">
                    <span>{(selectedComp.volumeMm3 / 1000).toFixed(1)} cm³</span>
                    <span>{selectedComp.massKg.toFixed(2)} kg</span>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'constraints' && (
            <div className="space-y-2.5 text-[11px]">
              <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2 space-y-2">
                <div className="text-[10px] font-semibold text-[var(--tn-text-subtle)]">
                  Pick Reference Geometry
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['face', 'edge', 'axis'] as AssemblyRefKind[]).map((rk) => (
                    <button
                      key={rk}
                      type="button"
                      onClick={() => setPickMode(pickMode === rk ? null : rk)}
                      className={`rounded border py-1 text-[10px] capitalize cursor-pointer ${
                        pickMode === rk
                          ? 'border-[var(--tn-highlight)] bg-[var(--tn-primary)] text-[var(--tn-on-primary)]'
                          : 'border-[var(--tn-border)] text-[var(--tn-text-muted)]'
                      }`}
                    >
                      {rk}
                    </button>
                  ))}
                </div>
                <div className="text-[10px] space-y-0.5 font-mono-tech text-[var(--tn-text-muted)]">
                  <div>A: <span className="text-[var(--tn-text)]">{refA?.label ?? 'Click 3D part'}</span></div>
                  {newConstraintKind !== 'fixed' && (
                    <div>B: <span className="text-[var(--tn-text)]">{refB?.label ?? 'Click 2nd part'}</span></div>
                  )}
                </div>
                <select
                  value={newConstraintKind}
                  onChange={(e) => setNewConstraintKind(e.target.value as AssemblyConstraintKind)}
                  className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 py-1 text-[11px] text-[var(--tn-text)]"
                >
                  {CONSTRAINT_KINDS.map((ck) => (
                    <option key={ck.id} value={ck.id}>{ck.label}</option>
                  ))}
                </select>
                {(newConstraintKind === 'distance' || newConstraintKind === 'angle') && (
                  <input
                    type="number"
                    value={newConstraintVal}
                    onChange={(e) => setNewConstraintVal(parseFloat(e.target.value) || 0)}
                    className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 py-1 font-mono-tech text-[11px] text-[var(--tn-text)]"
                  />
                )}
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={handleAddConstraint}
                    className="flex flex-1 items-center justify-center gap-1 rounded bg-[var(--tn-primary)] py-1 text-[11px] font-medium text-[var(--tn-on-primary)] cursor-pointer"
                  >
                    <Link2 className="h-3 w-3" />
                    <span>Apply Mate</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSolveAll}
                    className="rounded border border-[var(--tn-border)] px-2 py-1 text-[10px] text-[var(--tn-text)] cursor-pointer"
                  >
                    Solve
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                {assemblyData.constraints.map((k) => (
                  <div
                    key={k.id}
                    className="rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] p-1.5 text-[10px]"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-[var(--tn-text)] flex items-center gap-1">
                        {k.satisfied ? (
                          <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <AlertTriangle className="h-3 w-3 text-amber-400" />
                        )}
                        {k.name}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          commitAssembly({
                            ...assemblyData,
                            constraints: assemblyData.constraints.filter((x) => x.id !== k.id),
                          })
                        }
                        className="text-red-400 hover:opacity-80 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="text-[var(--tn-text-subtle)] truncate">
                      {k.refA.label}{k.refB ? ` ↔ ${k.refB.label}` : ''}
                    </div>
                    {k.message && (
                      <div className="font-mono-tech text-[9px] text-[var(--tn-highlight)]">
                        {k.message}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'collisions' && (
            <div className="space-y-2 text-[11px]">
              <button
                type="button"
                onClick={handleRunCollisions}
                className="flex w-full items-center justify-center gap-1.5 rounded bg-[var(--tn-primary)] py-1.5 font-medium text-[var(--tn-on-primary)] cursor-pointer"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>Run Interference Check</span>
              </button>
              {collisions.length === 0 ? (
                <div className="rounded border border-dashed border-[var(--tn-border)] p-3 text-center text-[10px] text-[var(--tn-text-subtle)]">
                  Click &ldquo;Run Interference Check&rdquo; to inspect triangle-level overlaps.
                </div>
              ) : (
                collisions.map((c) => (
                  <div
                    key={c.id}
                    className={`rounded border p-2 text-[10px] ${
                      c.severity === 'interference'
                        ? 'border-red-500/60 bg-red-500/10 text-red-200'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                    }`}
                  >
                    <div className="font-semibold capitalize">{c.severity}: {c.componentAName} × {c.componentBName}</div>
                    <div className="font-mono-tech text-[9px] mt-0.5">
                      Overlap box {(c.approxOverlapMm3 / 1000).toFixed(2)} cm³ · {c.triangleIntersections} tri hits
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Main 3D Assembly Viewport */}
      <div className="relative min-w-0 flex-1 overflow-hidden">
        {/* Opaque floating Gizmo mode rail */}
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] p-1 shadow-lg">
          <button
            type="button"
            onClick={() => setGizmoMode('translate')}
            className={`inline-flex h-7 w-7 items-center justify-center rounded cursor-pointer ${
              gizmoMode === 'translate' ? 'bg-[var(--tn-primary)] text-[var(--tn-on-primary)]' : 'text-[var(--tn-text-muted)]'
            }`}
            title="Move Component"
          >
            <Move className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setGizmoMode('rotate')}
            className={`inline-flex h-7 w-7 items-center justify-center rounded cursor-pointer ${
              gizmoMode === 'rotate' ? 'bg-[var(--tn-primary)] text-[var(--tn-on-primary)]' : 'text-[var(--tn-text-muted)]'
            }`}
            title="Rotate Component"
          >
            <Rotate3D className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRunCollisions}
            className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-[var(--tn-highlight)]" />
            <span>Check Collisions</span>
          </button>
        </div>

        {/* Opaque bottom Exploded View & Animation Bar */}
        <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-3 py-1.5 shadow-xl">
          <button
            type="button"
            onClick={() => setExplodePlaying((v) => !v)}
            className="inline-flex h-7 w-7 items-center justify-center rounded bg-[var(--tn-primary)] text-[var(--tn-on-primary)] cursor-pointer"
            title={explodePlaying ? 'Pause Explode Animation' : 'Play Explode Animation'}
          >
            {explodePlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <span className="text-[11px] text-[var(--tn-text-subtle)]">Explode</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={liveExplode}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              setExplodePlaying(false);
              setLiveExplode(v);
              commitAssembly({ ...assemblyData, explodedFactor: v });
            }}
            className="w-28 accent-[var(--tn-primary)] cursor-pointer"
          />
          <span className="w-9 text-right font-mono-tech text-[11px] text-[var(--tn-text)]">
            {Math.round(liveExplode * 100)}%
          </span>
        </div>

        <Canvas
          shadows
          camera={{ position: [4.2, 3.1, 4.6], fov: 36, near: 0.05, far: 120 }}
          onPointerMissed={() => setSelectedCompId(null)}
        >
          <color attach="background" args={[theme.colors.viewportBg]} />
          <StudioEnv />
          <hemisphereLight args={[theme.isDark ? '#c5dcf7' : '#ffffff', theme.isDark ? '#1e293b' : '#cbd5e1', 0.75]} />
          <directionalLight position={[6, 9, 6]} intensity={1.7} castShadow />
          <directionalLight position={[-6, 4, -5]} intensity={0.8} />

          <Grid
            position={[0, 0, 0]}
            args={[24, 24]}
            cellSize={0.5}
            sectionSize={2}
            cellColor={theme.colors.gridMinor}
            sectionColor={theme.colors.gridMajor}
            infiniteGrid
          />
          <axesHelper args={[1.4]} />

          <ExplodeAnimator playing={explodePlaying} onTick={setLiveExplode} />

          {assemblyData.components.map((comp) => (
            <AssemblyComponentMesh
              key={comp.id}
              comp={comp}
              explodedFactor={liveExplode}
              isSelected={selectedCompId === comp.id}
              hasInterference={interferingIds.has(comp.id)}
              baseColor={theme.colors.modelBase}
              selectionColor={theme.colors.selection}
              highlightColor={theme.colors.highlight}
              pickMode={pickMode}
              onPick={handlePickGeometry}
              registerMesh={(id, m) => {
                meshMapRef.current[id] = m;
              }}
            />
          ))}

          {/* Visualize interference overlap bounding boxes in red */}
          {collisions
            .filter((c) => c.severity === 'interference')
            .map((c) => {
              const cx = (c.overlapBoxMinMm[0] + c.overlapBoxMaxMm[0]) / 2;
              const cy = (c.overlapBoxMinMm[1] + c.overlapBoxMaxMm[1]) / 2;
              const cz = (c.overlapBoxMinMm[2] + c.overlapBoxMaxMm[2]) / 2;
              const sx = Math.max(0.05, (c.overlapBoxMaxMm[0] - c.overlapBoxMinMm[0]) / 100);
              const sy = Math.max(0.05, (c.overlapBoxMaxMm[2] - c.overlapBoxMinMm[2]) / 100);
              const sz = Math.max(0.05, (c.overlapBoxMaxMm[1] - c.overlapBoxMinMm[1]) / 100);
              return (
                <mesh key={c.id} position={cadMmToThree([cx, cy, cz])}>
                  <boxGeometry args={[sx, sy, sz]} />
                  <meshBasicMaterial color="#ef4444" transparent opacity={0.32} wireframe={false} depthTest={false} />
                  <Edges color="#fecaca" />
                </mesh>
              );
            })}

          {/* Reference A / B pick markers */}
          {[refA, refB].map((r, i) => {
            if (!r) return null;
            const comp = assemblyData.components.find((c) => c.id === r.componentId);
            if (!comp) return null;
            const w = cadMmToThree([
              comp.positionMm[0] + r.localPointMm[0],
              comp.positionMm[1] + r.localPointMm[1],
              comp.positionMm[2] + r.localPointMm[2],
            ]);
            const end = cadMmToThree([
              comp.positionMm[0] + r.localPointMm[0] + r.localDirection[0] * 35,
              comp.positionMm[1] + r.localPointMm[1] + r.localDirection[1] * 35,
              comp.positionMm[2] + r.localPointMm[2] + r.localDirection[2] * 35,
            ]);
            return (
              <group key={i}>
                <mesh position={w}>
                  <sphereGeometry args={[0.045, 16, 16]} />
                  <meshBasicMaterial color={i === 0 ? '#22d3ee' : '#f59e0b'} depthTest={false} />
                </mesh>
                <Line points={[w, end]} color={i === 0 ? '#22d3ee' : '#f59e0b'} lineWidth={2.2} />
              </group>
            );
          })}

          {attachedMesh && gizmoMode !== 'none' && (
            <TransformControls
              object={attachedMesh}
              mode={gizmoMode}
              onMouseDown={() => {
                if (controlsRef.current) controlsRef.current.enabled = false;
              }}
              onMouseUp={() => {
                if (controlsRef.current) controlsRef.current.enabled = true;
                if (!selectedCompId || !attachedMesh) return;
                const posCad = threeToCadMm([
                  attachedMesh.position.x,
                  attachedMesh.position.y,
                  attachedMesh.position.z,
                ]);
                const rotDeg: Vec3 = [
                  THREE.MathUtils.radToDeg(attachedMesh.rotation.x),
                  THREE.MathUtils.radToDeg(-attachedMesh.rotation.z),
                  THREE.MathUtils.radToDeg(attachedMesh.rotation.y),
                ];
                updateComponent(selectedCompId, { positionMm: posCad, rotationDeg: rotDeg }, true);
              }}
            />
          )}

          <OrbitControls
            ref={controlsRef}
            makeDefault
            enableDamping
            dampingFactor={0.08}
            touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
          />
          <GizmoHelper alignment="top-right" margin={[58, 58]}>
            <GizmoViewcube
              faces={['RIGHT', 'LEFT', 'TOP', 'BOTTOM', 'FRONT', 'BACK']}
              color={theme.colors.panel}
              textColor={theme.colors.text}
              strokeColor={theme.colors.border}
              hoverColor={theme.colors.highlight}
            />
          </GizmoHelper>
        </Canvas>
      </div>
    </div>
  );
};
