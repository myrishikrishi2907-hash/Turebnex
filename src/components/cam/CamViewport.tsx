import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { GizmoHelper, GizmoViewcube, Grid, OrbitControls } from '@react-three/drei';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  Box,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Route,
  Scan,
  ShieldAlert,
  StepBack,
  StepForward,
} from 'lucide-react';
import { THEMES_BY_ID } from '../../config/themes';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type {
  CamHeightfieldGrid,
  CamMachineSetup,
  CamMoveSegment,
  CamPartMesh,
  CamTool,
} from '../../types/cam';
import type { Vec3 } from '../../types/parametric';

/** CAD Z-up mm -> Three.js Y-up (1 unit = 100mm) */
function cadToThree(v: Vec3): [number, number, number] {
  return [v[0] / 100, v[2] / 100, -v[1] / 100];
}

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

/** Composite 3D CNC toolholder + shank + profile-accurate cutter tip. */
const CncToolHead: React.FC<{
  position: Vec3;
  tool: CamTool | null;
  spinning: boolean;
  accentColor: string;
}> = ({ position, tool, spinning, accentColor }) => {
  const spinRef = useRef<THREE.Group | null>(null);
  useFrame((_, rawDelta) => {
    if (spinning && spinRef.current) {
      spinRef.current.rotation.y += Math.min(rawDelta, 0.05) * 28;
    }
  });

  const threePos = cadToThree(position);
  const diam = Math.max(0.03, (tool?.diameterMm ?? 10) / 100);
  const r = diam / 2;
  const fluteH = Math.max(0.12, (tool?.fluteLengthMm ?? 28) / 100);
  const shankR = Math.max(0.025, (tool?.shankDiameterMm ?? tool?.diameterMm ?? 10) / 200);
  const overallH = Math.max(fluteH + 0.16, (tool?.overallLengthMm ?? 65) / 100);
  const shankH = Math.max(0.08, overallH - fluteH);
  const holderR = Math.max(shankR * 1.9, (tool?.holderDiameterMm ?? 32) / 200);
  const holderH = Math.max(0.22, (tool?.holderLengthMm ?? 40) / 100);
  const type = tool?.type ?? 'flat-endmill';

  return (
    <group position={threePos} name="cnc-toolhead">
      <group ref={spinRef}>
        {/* Cutter tip / flute body pivoted at tip Y=0 */}
        {type === 'ball-nose' ? (
          <>
            <mesh position={[0, r, 0]}>
              <sphereGeometry args={[r, 20, 14]} />
              <meshStandardMaterial color="#f5d061" metalness={0.85} roughness={0.22} />
            </mesh>
            <mesh position={[0, r + (fluteH - r) / 2, 0]}>
              <cylinderGeometry args={[r, r, Math.max(0.02, fluteH - r), 20]} />
              <meshStandardMaterial color="#e5b842" metalness={0.82} roughness={0.28} />
            </mesh>
          </>
        ) : type === 'drill' || type === 'chamfer' ? (
          <>
            <mesh position={[0, r * 0.65, 0]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[r, r * 1.3, 20]} />
              <meshStandardMaterial color="#f5d061" metalness={0.85} roughness={0.22} />
            </mesh>
            <mesh position={[0, r * 1.3 + fluteH / 2, 0]}>
              <cylinderGeometry args={[r, r, fluteH, 20]} />
              <meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.3} />
            </mesh>
          </>
        ) : type === 'face-mill' ? (
          <>
            <mesh position={[0, fluteH / 2, 0]}>
              <cylinderGeometry args={[r, r * 0.96, fluteH, 28]} />
              <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.32} />
            </mesh>
            <mesh position={[0, 0.015, 0]}>
              <cylinderGeometry args={[r * 1.02, r * 1.02, 0.03, 10]} />
              <meshStandardMaterial color="#f5c542" metalness={0.86} roughness={0.2} />
            </mesh>
          </>
        ) : (
          <mesh position={[0, fluteH / 2, 0]}>
            <cylinderGeometry args={[r, r, fluteH, 20]} />
            <meshStandardMaterial color="#f5c542" metalness={0.84} roughness={0.25} />
          </mesh>
        )}

        {/* Shank */}
        <mesh position={[0, fluteH + shankH / 2, 0]}>
          <cylinderGeometry args={[shankR, shankR, shankH, 20]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} />
        </mesh>

        {/* Collet nut / taper holder */}
        <mesh position={[0, fluteH + shankH + holderH * 0.25, 0]}>
          <cylinderGeometry args={[holderR * 0.82, holderR * 0.65, holderH * 0.5, 24]} />
          <meshStandardMaterial color="#1e293b" metalness={0.62} roughness={0.45} />
        </mesh>
        <mesh position={[0, fluteH + shankH + holderH * 0.72, 0]}>
          <cylinderGeometry args={[holderR, holderR * 0.92, holderH * 0.48, 24]} />
          <meshStandardMaterial color="#334155" metalness={0.68} roughness={0.36} />
        </mesh>
        {/* Spindle collar ring accent */}
        <mesh position={[0, fluteH + shankH + holderH * 0.5, 0]}>
          <cylinderGeometry args={[holderR * 0.98, holderR * 0.98, 0.03, 24]} />
          <meshStandardMaterial color={accentColor} metalness={0.4} roughness={0.38} />
        </mesh>
      </group>
    </group>
  );
};

/** Real live-deforming stock heightfield mesh with remaining-excess & gouge heatmap colors. */
const StockHeightfieldMesh: React.FC<{
  grid: CamHeightfieldGrid;
  version: number;
  showHeatmap: boolean;
  baseColor: string;
}> = ({ grid, version, showHeatmap, baseColor }) => {
  const geo = useMemo(() => new THREE.BufferGeometry(), []);
  const matRef = useRef<THREE.MeshStandardMaterial | null>(null);

  useEffect(() => {
    const { nx, ny, minX, minY, dx, dy, bottomZ, stockHeights, partHeights, initialStock } = grid;
    const vx = nx + 1;
    const vy = ny + 1;
    const topVertCount = vx * vy;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];

    const cRaw = new THREE.Color(baseColor);
    const cNear = new THREE.Color('#22c55e');
    const cStock = new THREE.Color('#38bdf8');
    const cGouge = new THREE.Color('#ef4444');
    const tmp = new THREE.Color();

    // Sample corner heights from surrounding cell heights
    const sampleCorner = (arr: Float32Array, ix: number, iy: number): number => {
      const cx0 = Math.max(0, ix - 1);
      const cx1 = Math.min(nx - 1, ix);
      const cy0 = Math.max(0, iy - 1);
      const cy1 = Math.min(ny - 1, iy);
      return (
        (arr[cy0 * nx + cx0] +
          arr[cy0 * nx + cx1] +
          arr[cy1 * nx + cx0] +
          arr[cy1 * nx + cx1]) /
        4
      );
    };

    for (let iy = 0; iy < vy; iy++) {
      const yCad = minY + iy * dy;
      for (let ix = 0; ix < vx; ix++) {
        const xCad = minX + ix * dx;
        const zCad = sampleCorner(stockHeights, ix, iy);
        const zPart = sampleCorner(partHeights, ix, iy);
        const zInit = sampleCorner(initialStock, ix, iy);
        pos.push(xCad / 100, zCad / 100, -yCad / 100);

        if (showHeatmap) {
          if (zPart > bottomZ + 0.05 && zCad < zPart - 0.35) {
            tmp.copy(cGouge);
          } else {
            const excess = Math.max(0, zCad - zPart);
            if (excess < 0.8 && zCad < zInit - 0.05) {
              tmp.copy(cNear);
            } else if (zCad < zInit - 0.15) {
              const t = Math.min(1, excess / 15);
              tmp.copy(cNear).lerp(cStock, t);
            } else {
              tmp.copy(cRaw);
            }
          }
        } else {
          tmp.copy(cRaw);
        }
        col.push(tmp.r, tmp.g, tmp.b);
      }
    }

    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = iy * vx + ix;
        const b = a + 1;
        const c = a + vx;
        const d = c + 1;
        // Outward winding in Three.js Y-up (since -yCad flips Z)
        idx.push(a, c, b, b, c, d);
      }
    }

    // Side skirts + bottom so stock reads as a solid block
    const skirtBase = pos.length / 3;
    const addSkirt = (i0: number, i1: number) => {
      const x0 = pos[i0 * 3], y0 = pos[i0 * 3 + 1], z0 = pos[i0 * 3 + 2];
      const x1 = pos[i1 * 3], y1 = pos[i1 * 3 + 1], z1 = pos[i1 * 3 + 2];
      const bY = bottomZ / 100;
      const base = pos.length / 3;
      pos.push(x0, y0, z0, x1, y1, z1, x0, bY, z0, x1, bY, z1);
      for (let k = 0; k < 4; k++) col.push(cRaw.r * 0.72, cRaw.g * 0.72, cRaw.b * 0.72);
      idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    };
    void skirtBase;
    for (let ix = 0; ix < nx; ix++) {
      addSkirt(ix, ix + 1); // front
      addSkirt(ny * vx + ix + 1, ny * vx + ix); // back
    }
    for (let iy = 0; iy < ny; iy++) {
      addSkirt((iy + 1) * vx, iy * vx); // left
      addSkirt(iy * vx + nx, (iy + 1) * vx + nx); // right
    }
    void topVertCount;

    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }, [geo, grid, version, showHeatmap, baseColor]);

  useEffect(() => {
    return () => {
      geo.dispose();
    };
  }, [geo]);

  return (
    <mesh geometry={geo} receiveShadow castShadow>
      <meshStandardMaterial
        ref={matRef}
        vertexColors
        metalness={0.35}
        roughness={0.58}
        transparent
        opacity={0.78}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
};

/** Actual CAD Part target mesh rendered cleanly inside the stock envelope. */
const CadPartMeshLayer: React.FC<{ partMesh: CamPartMesh; color: string }> = ({
  partMesh,
  color,
}) => {
  const geo = useMemo(() => {
    if (!partMesh.hasRealGeometry) return null;
    const g = new THREE.BufferGeometry();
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

  useEffect(() => {
    return () => {
      geo?.dispose();
    };
  }, [geo]);

  if (!geo) return null;
  return (
    <mesh geometry={geo} castShadow receiveShadow>
      <meshStandardMaterial
        color={color}
        metalness={0.62}
        roughness={0.34}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
};

/** Color-coded toolpath lines (cut, rapid, plunge, entry/exit, collision, active segment). */
const ToolpathLinesLayer: React.FC<{
  segments: CamMoveSegment[];
  showRapids: boolean;
  activeSegmentIndex: number;
  selectedOpId: string | null;
  cutColor: string;
}> = ({ segments, showRapids, activeSegmentIndex, selectedOpId, cutColor }) => {
  const { cutGeo, rapidGeo, plungeGeo, entryGeo, warnPtsGeo } = useMemo(() => {
    const cutPos: number[] = [];
    const rapidPos: number[] = [];
    const plungePos: number[] = [];
    const entryPos: number[] = [];
    const warnPts: number[] = [];

    for (const s of segments) {
      if (s.kind === 'tool-change' || s.kind === 'spindle') continue;
      if (s.collision || s.overTravel) {
        const [tx, ty, tz] = cadToThree(s.to);
        warnPts.push(tx, ty, tz);
      }
      const p0 = cadToThree(s.from);
      const p1 = cadToThree(s.to);
      if (s.kind === 'rapid') {
        if (showRapids) rapidPos.push(...p0, ...p1);
      } else if (s.kind === 'plunge') {
        plungePos.push(...p0, ...p1);
      } else if (s.kind === 'entry' || s.kind === 'exit') {
        entryPos.push(...p0, ...p1);
      } else {
        cutPos.push(...p0, ...p1);
      }
    }

    const mk = (arr: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      return g;
    };
    return {
      cutGeo: mk(cutPos),
      rapidGeo: mk(rapidPos),
      plungeGeo: mk(plungePos),
      entryGeo: mk(entryPos),
      warnPtsGeo: mk(warnPts),
    };
  }, [segments, showRapids]);

  const activeGeo = useMemo(() => {
    const seg = segments.find((s) => s.index === activeSegmentIndex);
    if (!seg || seg.kind === 'tool-change' || seg.kind === 'spindle') return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([...cadToThree(seg.from), ...cadToThree(seg.to)], 3),
    );
    return g;
  }, [segments, activeSegmentIndex]);

  const selectedOpGeo = useMemo(() => {
    if (!selectedOpId) return null;
    const arr: number[] = [];
    for (const s of segments) {
      if (s.opId !== selectedOpId || s.kind === 'rapid' || s.kind === 'tool-change' || s.kind === 'spindle') continue;
      arr.push(...cadToThree(s.from), ...cadToThree(s.to));
    }
    if (arr.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    return g;
  }, [segments, selectedOpId]);

  useEffect(() => {
    return () => {
      cutGeo.dispose();
      rapidGeo.dispose();
      plungeGeo.dispose();
      entryGeo.dispose();
      warnPtsGeo.dispose();
    };
  }, [cutGeo, rapidGeo, plungeGeo, entryGeo, warnPtsGeo]);

  useEffect(() => {
    return () => {
      activeGeo?.dispose();
    };
  }, [activeGeo]);

  useEffect(() => {
    return () => {
      selectedOpGeo?.dispose();
    };
  }, [selectedOpGeo]);

  return (
    <group name="cam-toolpath-lines">
      <lineSegments geometry={cutGeo}>
        <lineBasicMaterial color={cutColor} transparent opacity={selectedOpId ? 0.42 : 0.9} />
      </lineSegments>
      {showRapids && (
        <lineSegments geometry={rapidGeo}>
          <lineBasicMaterial color="#f59e0b" transparent opacity={0.55} />
        </lineSegments>
      )}
      <lineSegments geometry={plungeGeo}>
        <lineBasicMaterial color="#e879f9" transparent opacity={0.85} />
      </lineSegments>
      <lineSegments geometry={entryGeo}>
        <lineBasicMaterial color="#10b981" transparent opacity={0.85} />
      </lineSegments>
      {selectedOpGeo && (
        <lineSegments geometry={selectedOpGeo}>
          <lineBasicMaterial color="#38bdf8" />
        </lineSegments>
      )}
      {activeGeo && (
        <lineSegments geometry={activeGeo}>
          <lineBasicMaterial color="#ffffff" />
        </lineSegments>
      )}
      {warnPtsGeo.attributes.position.count > 0 && (
        <points geometry={warnPtsGeo}>
          <pointsMaterial color="#ef4444" size={0.14} sizeAttenuation />
        </points>
      )}
    </group>
  );
};

/** Machine travel envelope wireframe cage translated by work offset. */
const TravelEnvelopeCage: React.FC<{ setup: CamMachineSetup }> = ({ setup }) => {
  const minX = (setup.travelMinMm[0] - setup.workOffsetMm[0]) / 100;
  const maxX = (setup.travelMaxMm[0] - setup.workOffsetMm[0]) / 100;
  const minY = (setup.travelMinMm[2] - setup.workOffsetMm[2]) / 100;
  const maxY = (setup.travelMaxMm[2] - setup.workOffsetMm[2]) / 100;
  const minZ = -(setup.travelMaxMm[1] - setup.workOffsetMm[1]) / 100;
  const maxZ = -(setup.travelMinMm[1] - setup.workOffsetMm[1]) / 100;

  const w = Math.max(0.2, maxX - minX);
  const h = Math.max(0.2, maxY - minY);
  const d = Math.max(0.2, maxZ - minZ);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;

  const edgeGeo = useMemo(() => {
    const b = new THREE.BoxGeometry(w, h, d);
    const e = new THREE.EdgesGeometry(b);
    b.dispose();
    return e;
  }, [w, h, d]);

  useEffect(() => () => edgeGeo.dispose(), [edgeGeo]);

  return (
    <lineSegments position={[cx, cy, cz]} geometry={edgeGeo}>
      <lineBasicMaterial color="#64748b" transparent opacity={0.38} />
    </lineSegments>
  );
};

const CamCameraFit: React.FC<{
  controlsRef: React.MutableRefObject<OrbitControlsImpl | null>;
  sizeMm: Vec3;
  posMm: Vec3;
  nonce: number;
}> = ({ controlsRef, sizeMm, posMm, nonce }) => {
  const { camera } = useThree();
  useEffect(() => {
    const cx = posMm[0] / 100;
    const cy = (posMm[2] + sizeMm[2] * 0.5) / 100;
    const cz = -posMm[1] / 100;
    const maxDim = Math.max(sizeMm[0], sizeMm[1], sizeMm[2], 60) / 100;
    const dist = Math.max(2.2, maxDim * 2.1);
    camera.position.set(cx + dist * 0.72, cy + dist * 0.62, cz + dist * 0.85);
    if (controlsRef.current) {
      controlsRef.current.target.set(cx, cy, cz);
      controlsRef.current.update();
    }
  }, [camera, controlsRef, sizeMm, posMm, nonce]);
  return null;
};

interface CamViewportProps {
  setup: CamMachineSetup;
  partMesh: CamPartMesh;
  grid: CamHeightfieldGrid;
  stockVersion: number;
  segments: CamMoveSegment[];
  tools: CamTool[];
  selectedOpId: string | null;
  currentSegIndex: number;
  isPlaying: boolean;
  speed: number;
  onPlayToggle: () => void;
  onReset: () => void;
  onScrub: (segIndex: number) => void;
  onSpeedChange: (speed: number) => void;
  collisionCount: number;
  overTravelCount: number;
}

export const CamViewport: React.FC<CamViewportProps> = ({
  setup,
  partMesh,
  grid,
  stockVersion,
  segments,
  tools,
  selectedOpId,
  currentSegIndex,
  isPlaying,
  speed,
  onPlayToggle,
  onReset,
  onScrub,
  onSpeedChange,
  collisionCount,
  overTravelCount,
}) => {
  const themeId = useWorkspaceStore((s) => s.themeId);
  const theme = THEMES_BY_ID[themeId];
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  const [showPart, setShowPart] = useState(true);
  const [showStock, setShowStock] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showToolpath, setShowToolpath] = useState(true);
  const [showRapids, setShowRapids] = useState(true);
  const [showTravelCage, setShowTravelCage] = useState(false);
  const [fitNonce, setFitNonce] = useState(0);

  const activeSeg = segments[Math.min(Math.max(0, currentSegIndex), Math.max(0, segments.length - 1))];
  const activeTool =
    (activeSeg ? tools.find((t) => t.id === activeSeg.toolId) : null) ?? tools[0] ?? null;
  const toolPos: Vec3 = activeSeg
    ? activeSeg.to
    : [setup.stock.positionMm[0], setup.stock.positionMm[1], setup.safeHeights.clearanceMm];

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--tn-viewport-bg)] select-none">
      {/* Compact top-left legend (opaque, zero backdrop-blur) */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex flex-col gap-1">
        <div className="flex items-center gap-2 text-[11px] font-mono-tech text-[var(--tn-text)]">
          <span className="font-display font-semibold">{setup.wcs}</span>
          <span className="text-[var(--tn-text-subtle)]">·</span>
          <span className="text-[var(--tn-text-muted)]">
            {partMesh.hasRealGeometry ? partMesh.sourceLabel : 'Stock Envelope Only'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-[10px] font-mono-tech text-[var(--tn-text-subtle)]">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-1.5 w-3 bg-[#38bdf8]" /> Cut
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-1.5 w-3 bg-[#f59e0b]" /> Rapid
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-1.5 w-3 bg-[#e879f9]" /> Plunge
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-1.5 w-3 bg-[#10b981]" /> Entry/Exit
          </span>
          {(collisionCount > 0 || overTravelCount > 0) && (
            <span className="inline-flex items-center gap-1 text-red-400 font-semibold">
              <ShieldAlert className="h-3 w-3" /> {collisionCount + overTravelCount} Alerts
            </span>
          )}
        </div>
      </div>

      {/* Compact top-right layer toggles */}
      <div className="absolute top-2.5 right-14 z-10 flex items-center gap-1 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] p-1 shadow-md">
        {[
          { id: 'part', label: 'Part', icon: Box, active: showPart, toggle: () => setShowPart((v) => !v) },
          { id: 'stock', label: 'Stock', icon: Layers, active: showStock, toggle: () => setShowStock((v) => !v) },
          { id: 'map', label: 'Map', active: showHeatmap, toggle: () => setShowHeatmap((v) => !v) },
          { id: 'path', label: 'Path', icon: Route, active: showToolpath, toggle: () => setShowToolpath((v) => !v) },
          { id: 'rapid', label: 'G0', active: showRapids, toggle: () => setShowRapids((v) => !v) },
          { id: 'cage', label: 'Box', active: showTravelCage, toggle: () => setShowTravelCage((v) => !v) },
        ].map((btn) => (
          <button
            key={btn.id}
            type="button"
            onClick={btn.toggle}
            className={`inline-flex h-6 items-center gap-1 rounded px-1.5 text-[10px] font-medium cursor-pointer ${
              btn.active
                ? 'bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                : 'text-[var(--tn-text-subtle)] hover:text-[var(--tn-text)]'
            }`}
          >
            {btn.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setFitNonce((n) => n + 1)}
          title="Fit camera to stock"
          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--tn-text-muted)] hover:text-[var(--tn-highlight)] cursor-pointer"
        >
          <Scan className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Live Tool Position Readout */}
      <div className="pointer-events-none absolute bottom-14 left-2.5 z-10 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2.5 py-1 font-mono-tech text-[10px] text-[var(--tn-text)]">
        <span className="text-[var(--tn-highlight)] font-semibold">
          T{activeTool?.number ?? '-'}
        </span>{' '}
        X{toolPos[0].toFixed(2)} Y{toolPos[1].toFixed(2)} Z{toolPos[2].toFixed(2)} mm
        {activeSeg && (
          <span className="ml-2 text-[var(--tn-text-subtle)]">
            {activeSeg.kind.toUpperCase()}
            {activeSeg.feedMmMin > 0 ? ` · F${Math.round(activeSeg.feedMmMin)}` : ''}
          </span>
        )}
      </div>

      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [2.8, 2.2, 3.0], fov: 36, near: 0.05, far: 150 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      >
        <color attach="background" args={[theme.colors.viewportBg]} />
        <StudioEnv />
        <hemisphereLight args={[theme.isDark ? '#c5dcf7' : '#ffffff', theme.isDark ? '#1e293b' : '#cbd5e1', 0.72]} />
        <directionalLight position={[5, 8, 5]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} />
        <directionalLight position={[-5, 4, -4]} intensity={0.8} color="#b8dcff" />

        <Grid
          position={[0, setup.stock.positionMm[2] / 100 - 0.002, 0]}
          args={[20, 20]}
          cellSize={0.5}
          cellThickness={0.5}
          cellColor={theme.colors.gridMinor}
          sectionSize={2.0}
          sectionThickness={1.0}
          sectionColor={theme.colors.gridMajor}
          fadeDistance={20}
          infiniteGrid
        />
        <axesHelper args={[1.0]} />

        {showPart && <CadPartMeshLayer partMesh={partMesh} color={theme.colors.modelBase} />}
        {showStock && (
          <StockHeightfieldMesh
            grid={grid}
            version={stockVersion}
            showHeatmap={showHeatmap}
            baseColor={theme.isDark ? '#64748b' : '#94a3b8'}
          />
        )}
        {showToolpath && (
          <ToolpathLinesLayer
            segments={segments}
            showRapids={showRapids}
            activeSegmentIndex={currentSegIndex}
            selectedOpId={selectedOpId}
            cutColor={theme.colors.highlight}
          />
        )}
        {showTravelCage && <TravelEnvelopeCage setup={setup} />}

        <CncToolHead
          position={toolPos}
          tool={activeTool}
          spinning={isPlaying}
          accentColor={theme.colors.highlight}
        />

        <OrbitControls ref={controlsRef} makeDefault enableDamping dampingFactor={0.08} />
        <CamCameraFit
          controlsRef={controlsRef}
          sizeMm={setup.stock.sizeMm}
          posMm={setup.stock.positionMm}
          nonce={fitNonce}
        />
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

      {/* Opaque bottom simulation transport bar */}
      <div className="absolute bottom-2 left-2.5 right-2.5 z-10 flex items-center gap-2 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-2.5 py-1.5 shadow-lg">
        <button
          type="button"
          onClick={onReset}
          title="Reset stock & toolpath"
          className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--tn-border)] text-[var(--tn-text-muted)] hover:text-[var(--tn-text)] cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onScrub(Math.max(0, currentSegIndex - 1))}
          title="Step back"
          className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--tn-border)] text-[var(--tn-text-muted)] hover:text-[var(--tn-text)] cursor-pointer"
        >
          <StepBack className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onPlayToggle}
          title={isPlaying ? 'Pause simulation' : 'Play simulation'}
          className="inline-flex h-7 items-center gap-1 rounded bg-[var(--tn-primary)] px-2.5 text-[11px] font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{isPlaying ? 'Pause' : 'Play'}</span>
        </button>
        <button
          type="button"
          onClick={() => onScrub(Math.min(Math.max(0, segments.length - 1), currentSegIndex + 1))}
          title="Step forward"
          className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--tn-border)] text-[var(--tn-text-muted)] hover:text-[var(--tn-text)] cursor-pointer"
        >
          <StepForward className="h-3.5 w-3.5" />
        </button>

        <input
          type="range"
          min={0}
          max={Math.max(0, segments.length - 1)}
          value={Math.min(currentSegIndex, Math.max(0, segments.length - 1))}
          onChange={(e) => onScrub(parseInt(e.target.value, 10) || 0)}
          className="min-w-[80px] flex-1 accent-[var(--tn-primary)] cursor-pointer"
          aria-label="Simulation timeline scrubber"
        />

        <span className="font-mono-tech text-[10px] text-[var(--tn-text-subtle)] shrink-0">
          {segments.length > 0 ? `${currentSegIndex + 1}/${segments.length}` : '0/0'}
        </span>

        <select
          value={speed}
          onChange={(e) => onSpeedChange(parseFloat(e.target.value) || 1)}
          aria-label="Simulation speed"
          className="h-7 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 font-mono-tech text-[10px] text-[var(--tn-text)] cursor-pointer"
        >
          {[0.25, 0.5, 1, 2, 4, 8, 16].map((sp) => (
            <option key={sp} value={sp}>
              {sp}×
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
