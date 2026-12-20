import React, { useEffect, useMemo } from 'react';
import { Edges, Line } from '@react-three/drei';
import * as THREE from 'three';
import {
  cadToThree,
  extractClosedProfiles,
  makePlaneBasis,
  sampleArcPoints,
  catmullRomSample,
  sketchToCad3D,
  threeNormalToCad,
  threeToCad,
} from '../../cad/sketchGeometry';
import { THEMES_BY_ID } from '../../config/themes';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type {
  BuiltSolidBody,
  ParametricSketchEntity,
  SketchFeature,
  SketchPlaneDef,
  Vec2,
  Vec3,
} from '../../types/parametric';

function sampleEntity2D(ent: ParametricSketchEntity): Vec2[] {
  switch (ent.kind) {
    case 'line':
    case 'centerline':
      return [
        [ent.x1, ent.y1],
        [ent.x2, ent.y2],
      ];
    case 'rect':
      return [
        [ent.x1, ent.y1],
        [ent.x2, ent.y1],
        [ent.x2, ent.y2],
        [ent.x1, ent.y2],
        [ent.x1, ent.y1],
      ];
    case 'circle': {
      const r = Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1);
      if (r < 0.1) return [];
      const pts: Vec2[] = [];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        pts.push([ent.x1 + Math.cos(a) * r, ent.y1 + Math.sin(a) * r]);
      }
      return pts;
    }
    case 'ellipse': {
      const rx = Math.abs(ent.x2 - ent.x1);
      const ry = Math.abs(ent.y2 - ent.y1);
      if (rx < 0.1 || ry < 0.1) return [];
      const pts: Vec2[] = [];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        pts.push([ent.x1 + Math.cos(a) * rx, ent.y1 + Math.sin(a) * ry]);
      }
      return pts;
    }
    case 'polygon': {
      const r = Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1);
      const sides = Math.max(3, Math.min(24, ent.sides ?? 6));
      const baseAngle = Math.atan2(ent.y2 - ent.y1, ent.x2 - ent.x1);
      const pts: Vec2[] = [];
      for (let i = 0; i <= sides; i++) {
        const a = baseAngle + (i / sides) * Math.PI * 2;
        pts.push([ent.x1 + Math.cos(a) * r, ent.y1 + Math.sin(a) * r]);
      }
      return pts;
    }
    case 'slot': {
      const dx = ent.x2 - ent.x1;
      const dy = ent.y2 - ent.y1;
      const len = Math.hypot(dx, dy);
      if (len < 0.1) return [];
      const halfW =
        ent.x3 !== undefined && ent.y3 !== undefined
          ? Math.max(1, Math.hypot(ent.x3 - ent.x2, ent.y3 - ent.y2))
          : Math.max(3, len * 0.22);
      const baseAngle = Math.atan2(dy, dx);
      const pts: Vec2[] = [];
      for (let i = 0; i <= 12; i++) {
        const a = baseAngle - Math.PI / 2 + (i / 12) * Math.PI;
        pts.push([ent.x2 + Math.cos(a) * halfW, ent.y2 + Math.sin(a) * halfW]);
      }
      for (let i = 0; i <= 12; i++) {
        const a = baseAngle + Math.PI / 2 + (i / 12) * Math.PI;
        pts.push([ent.x1 + Math.cos(a) * halfW, ent.y1 + Math.sin(a) * halfW]);
      }
      pts.push(pts[0]);
      return pts;
    }
    case 'arc':
    case 'arc3pt':
      return sampleArcPoints(ent, 28);
    case 'polyline':
      return ent.points && ent.points.length >= 2 ? ent.points : [[ent.x1, ent.y1], [ent.x2, ent.y2]];
    case 'spline':
      return ent.points && ent.points.length >= 2
        ? catmullRomSample(ent.points, 10)
        : [[ent.x1, ent.y1], [ent.x2, ent.y2]];
    default:
      return [];
  }
}

function sketchLineToThree(p: Vec2, plane: SketchPlaneDef): [number, number, number] {
  const c = sketchToCad3D(p, plane, 0.25); // tiny lift above face to prevent z-fighting
  return cadToThree(c);
}

const ParametricBodyMesh: React.FC<{
  body: BuiltSolidBody;
  isSelected: boolean;
  viewMode: 'solid' | 'edges' | 'wireframe' | 'stress';
  baseColor: string;
  selectionColor: string;
  highlightColor: string;
  facePickMode: boolean;
  onSelectBodyAndFace: (
    body: BuiltSolidBody,
    worldPoint: THREE.Vector3,
    worldNormal: THREE.Vector3,
  ) => void;
}> = ({
  body,
  isSelected,
  viewMode,
  baseColor,
  selectionColor,
  highlightColor,
  facePickMode,
  onSelectBodyAndFace,
}) => {
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(body.positions, 3));
    geo.setIndex(new THREE.BufferAttribute(body.indices, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }, [body.positions, body.indices]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  if (!body.visible) return null;

  const isWireframe = viewMode === 'wireframe';
  const color = isSelected
    ? selectionColor
    : viewMode === 'stress'
      ? '#38bdf8'
      : baseColor;

  return (
    <mesh
      name={`parametric-${body.id}`}
      geometry={geometry}
      castShadow
      receiveShadow
      onClick={(e) => {
        e.stopPropagation();
        const worldNormal = new THREE.Vector3(0, 1, 0);
        if (e.face?.normal) {
          worldNormal
            .copy(e.face.normal)
            .transformDirection(e.object.matrixWorld)
            .normalize();
        }
        onSelectBodyAndFace(body, e.point.clone(), worldNormal);
      }}
      onPointerOver={(e) => {
        if (facePickMode) {
          e.stopPropagation();
          document.body.style.cursor = 'crosshair';
        }
      }}
      onPointerOut={() => {
        if (facePickMode) {
          document.body.style.cursor = 'auto';
        }
      }}
    >
      <meshStandardMaterial
        color={color}
        metalness={viewMode === 'stress' ? 0.25 : 0.45}
        roughness={viewMode === 'stress' ? 0.4 : 0.36}
        wireframe={isWireframe}
        emissive={isSelected ? selectionColor : facePickMode ? highlightColor : '#000000'}
        emissiveIntensity={isSelected ? 0.12 : facePickMode ? 0.04 : 0}
      />
      {(viewMode === 'edges' || viewMode === 'solid' || isSelected) && !isWireframe && (
        <Edges
          threshold={22}
          color={isSelected ? highlightColor : '#1f2937'}
          opacity={isSelected ? 0.95 : 0.55}
          transparent
        />
      )}
    </mesh>
  );
};

const Sketch3DPreview: React.FC<{
  sketch: SketchFeature;
  isSelected: boolean;
  color: string;
  highlightColor: string;
}> = ({ sketch, isSelected, color, highlightColor }) => {
  const polylines = useMemo(() => {
    const out: { pts: [number, number, number][]; dashed: boolean }[] = [];
    for (const ent of sketch.entities) {
      const pts2d = sampleEntity2D(ent);
      if (pts2d.length < 2) continue;
      out.push({
        pts: pts2d.map((p) => sketchLineToThree(p, sketch.plane)),
        dashed: Boolean(ent.construction || ent.kind === 'centerline'),
      });
    }
    return out;
  }, [sketch.entities, sketch.plane]);

  const profileCount = useMemo(
    () => extractClosedProfiles(sketch.entities).length,
    [sketch.entities],
  );

  if (sketch.suppressed || polylines.length === 0) return null;

  const lineColor = isSelected ? highlightColor : profileCount > 0 ? color : '#94a3b8';

  return (
    <group name={`sketch3d-${sketch.id}`}>
      {polylines.map((pl, idx) => (
        <Line
          key={`${sketch.id}-${idx}`}
          points={pl.pts}
          color={lineColor}
          lineWidth={isSelected ? 2.4 : pl.dashed ? 1.0 : 1.6}
          dashed={pl.dashed}
          dashSize={0.08}
          gapSize={0.05}
        />
      ))}
    </group>
  );
};

const PreviewSolidMesh: React.FC<{
  positions: Float32Array;
  indices: Uint32Array;
  color: string;
}> = ({ positions, indices, color }) => {
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeVertexNormals();
    return geo;
  }, [positions, indices]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <mesh geometry={geometry} renderOrder={2}>
      <meshStandardMaterial
        color={color}
        transparent
        opacity={0.44}
        roughness={0.3}
        metalness={0.1}
        depthWrite={false}
      />
      <Edges threshold={20} color={color} />
    </mesh>
  );
};

export const ParametricBodiesLayer: React.FC = () => {
  const themeId = useWorkspaceStore((s) => s.themeId);
  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const project = useWorkspaceStore(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );

  const builtBodies = useParametricStore((s) => s.builtBodies);
  const selectedParametricBodyId = useParametricStore((s) => s.selectedParametricBodyId);
  const selectedParametricFeatureId = useParametricStore((s) => s.selectedParametricFeatureId);
  const selectParametricBody = useParametricStore((s) => s.selectParametricBody);
  const selectParametricFeature = useParametricStore((s) => s.selectParametricFeature);
  const selectedFace = useParametricStore((s) => s.selectedFace);
  const setSelectedFace = useParametricStore((s) => s.setSelectedFace);
  const facePickMode = useParametricStore((s) => s.facePickMode);
  const previewMesh = useParametricStore((s) => s.previewMesh);

  const theme = THEMES_BY_ID[themeId];

  const sketches = useMemo(
    () =>
      (project.parametricFeatures ?? []).filter(
        (f): f is SketchFeature => f.kind === 'sketch' && !f.suppressed,
      ),
    [project.parametricFeatures],
  );

  const faceGizmoPose = useMemo(() => {
    if (!selectedFace) return null;
    const pos = new THREE.Vector3(...cadToThree(selectedFace.originMm));
    const cadN = selectedFace.normal;
    // Three.js Y-up normal from CAD Z-up normal
    const nThree = new THREE.Vector3(cadN[0], cadN[2], -cadN[1]).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      nThree,
    );
    const arrowEnd = pos.clone().add(nThree.clone().multiplyScalar(0.35));
    return {
      pos,
      quat,
      linePts: [
        [pos.x, pos.y, pos.z] as [number, number, number],
        [arrowEnd.x, arrowEnd.y, arrowEnd.z] as [number, number, number],
      ],
    };
  }, [selectedFace]);

  const handleSelectBodyAndFace = (
    body: BuiltSolidBody,
    worldPoint: THREE.Vector3,
    worldNormal: THREE.Vector3,
  ) => {
    selectParametricBody(body.id);
    selectParametricFeature(body.sourceFeatureId);

    const cadOrigin: Vec3 = threeToCad([worldPoint.x, worldPoint.y, worldPoint.z]);
    const cadNormal: Vec3 = threeNormalToCad([worldNormal.x, worldNormal.y, worldNormal.z]);
    const basis = makePlaneBasis(cadNormal);

    setSelectedFace({
      bodyId: body.id,
      bodyName: body.name,
      originMm: cadOrigin,
      normal: basis.normal,
      xAxis: basis.xAxis,
      yAxis: basis.yAxis,
    });
  };

  return (
    <group name="parametric-bodies-layer">
      {builtBodies.map((body) => (
        <ParametricBodyMesh
          key={body.id}
          body={body}
          isSelected={selectedParametricBodyId === body.id}
          viewMode={viewMode}
          baseColor={theme.colors.modelBase}
          selectionColor={theme.colors.selection}
          highlightColor={theme.colors.highlight}
          facePickMode={facePickMode}
          onSelectBodyAndFace={handleSelectBodyAndFace}
        />
      ))}

      {sketches.map((sk) => (
        <Sketch3DPreview
          key={sk.id}
          sketch={sk}
          isSelected={selectedParametricFeatureId === sk.id}
          color={theme.colors.secondary}
          highlightColor={theme.colors.highlight}
        />
      ))}

      {previewMesh && previewMesh.positions.length > 0 && (
        <PreviewSolidMesh
          positions={previewMesh.positions}
          indices={previewMesh.indices}
          color={theme.colors.highlight}
        />
      )}

      {faceGizmoPose && (
        <group>
          <mesh position={faceGizmoPose.pos} quaternion={faceGizmoPose.quat} renderOrder={4}>
            <ringGeometry args={[0.07, 0.14, 32]} />
            <meshBasicMaterial
              color={theme.colors.highlight}
              side={THREE.DoubleSide}
              transparent
              opacity={0.9}
              depthTest={false}
            />
          </mesh>
          <Line
            points={faceGizmoPose.linePts}
            color={theme.colors.highlight}
            lineWidth={2}
          />
        </group>
      )}
    </group>
  );
};
