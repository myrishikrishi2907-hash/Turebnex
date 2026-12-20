import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import * as THREE from 'three';
import type { AssemblyModelType, FeatureNode, ViewShadeMode } from '../../../types/workspace';

interface ProceduralAssembliesProps {
  modelType: AssemblyModelType;
  features: FeatureNode[];
  selectedNodeId: string | null;
  selectedNodeIds?: string[];
  onSelectNode: (id: string, additive?: boolean) => void;
  viewMode: ViewShadeMode;
  explodedFactor: number;
  accentColor: string;
  multiSelectColor?: string;
  modelBaseColor?: string;
  modelSecondaryColor?: string;
  showSectionPlane: boolean;
}

function getVisibleByName(features: FeatureNode[], keyword: string): boolean {
  const flat: FeatureNode[] = [];
  const walk = (nodes: FeatureNode[]) => {
    for (const n of nodes) {
      flat.push(n);
      if (n.children) walk(n.children);
    }
  };
  walk(features);
  const root = flat[0];
  if (root && !root.visible) return false;
  const match = flat.find((n) => n.name.toLowerCase().includes(keyword.toLowerCase()));
  return match ? match.visible : true;
}

function getNodeIdByKeyword(features: FeatureNode[], keyword: string): string {
  const flat: FeatureNode[] = [];
  const walk = (nodes: FeatureNode[]) => {
    for (const n of nodes) {
      flat.push(n);
      if (n.children) walk(n.children);
    }
  };
  walk(features);
  const match = flat.find((n) => n.name.toLowerCase().includes(keyword.toLowerCase()));
  return match?.id ?? flat[0]?.id ?? 'root';
}

function createGearShape(teeth: number, outerR: number, innerR: number, holeR: number): THREE.Shape {
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.62;
    const a4 = a0 + step * 0.78;
    const p0x = Math.cos(a0) * innerR;
    const p0y = Math.sin(a0) * innerR;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);
    shape.lineTo(Math.cos(a1) * innerR, Math.sin(a1) * innerR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    shape.lineTo(Math.cos(a4) * innerR, Math.sin(a4) * innerR);
  }
  shape.closePath();

  if (holeR > 0) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  return shape;
}

function materialColorForStress(stressLevel: number): string {
  // Clean engineering von Mises spectrum (cool blue -> cyan -> amber -> crimson)
  if (stressLevel > 0.8) return '#e63946';
  if (stressLevel > 0.58) return '#f4a261';
  if (stressLevel > 0.35) return '#38bdf8';
  return '#1d4ed8';
}

export const ProceduralAssemblies: React.FC<ProceduralAssembliesProps> = ({
  modelType,
  features,
  selectedNodeId,
  selectedNodeIds = [],
  onSelectNode,
  viewMode,
  explodedFactor,
  accentColor,
  multiSelectColor,
  modelBaseColor,
  modelSecondaryColor,
  showSectionPlane,
}) => {
  const rotorRef = useRef<THREE.Group>(null);
  const dampedExplode = useRef(0);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    dampedExplode.current = THREE.MathUtils.damp(
      dampedExplode.current,
      explodedFactor,
      8,
      delta,
    );
    if (rotorRef.current && (modelType === 'turbine' || modelType === 'gearbox')) {
      rotorRef.current.rotation.x += delta * (modelType === 'turbine' ? 0.14 : 0.0);
      if (modelType === 'gearbox') {
        rotorRef.current.rotation.z += delta * 0.22;
      }
    }
  });

  const isWireframe = viewMode === 'wireframe';
  const showEdges = viewMode === 'edges';
  const isStress = viewMode === 'stress';
  const hasMulti = selectedNodeIds.length > 1;
  const pickBase = (fallback: string) => modelBaseColor || fallback;
  const pickSec = (fallback: string) => modelSecondaryColor || fallback;

  const isNodeSelected = (nodeId: string) =>
    selectedNodeIds.length > 0 ? selectedNodeIds.includes(nodeId) : selectedNodeId === nodeId;

  const selectEvt = (e: { stopPropagation: () => void; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }, id: string) => {
    e.stopPropagation();
    onSelectNode(id, Boolean(e.shiftKey || e.ctrlKey || e.metaKey));
  };

  const makeProps = (
    nodeId: string,
    baseColor: string,
    metalness: number,
    roughness: number,
    stressVal: number,
  ) => {
    const selected = isNodeSelected(nodeId);
    const emissiveCol = selected ? (hasMulti && multiSelectColor ? multiSelectColor : accentColor) : '#000000';
    return {
      color: isStress ? materialColorForStress(stressVal) : baseColor,
      metalness: isStress ? 0.25 : metalness,
      roughness: isStress ? 0.55 : roughness,
      wireframe: isWireframe,
      emissive: emissiveCol,
      emissiveIntensity: selected ? 0.22 : 0,
      clippingPlanes: undefined,
    };
  };

  // Precomputed geometries for gearbox teeth
  const sunGearGeo = useMemo(() => {
    const shape = createGearShape(16, 0.62, 0.48, 0.2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.72,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    geo.center();
    return geo;
  }, []);

  const planetGearGeo = useMemo(() => {
    const shape = createGearShape(12, 0.42, 0.31, 0.12);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.62,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    geo.center();
    return geo;
  }, []);

  const bladeGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.025);
    shape.quadraticCurveTo(0.35, -0.14, 0.86, -0.05);
    shape.lineTo(0.92, 0.02);
    shape.quadraticCurveTo(0.45, 0.08, 0, 0.04);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.04,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    return geo;
  }, []);

  const bracketStrutGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-1.35, 0);
    shape.lineTo(1.35, 0);
    shape.lineTo(0.65, 1.45);
    shape.lineTo(-0.65, 1.45);
    shape.closePath();

    const hole1 = new THREE.Path();
    hole1.moveTo(-0.85, 0.25);
    hole1.lineTo(-0.18, 0.25);
    hole1.lineTo(-0.36, 1.05);
    hole1.lineTo(-0.56, 1.05);
    hole1.closePath();

    const hole2 = new THREE.Path();
    hole2.moveTo(0.18, 0.25);
    hole2.lineTo(0.85, 0.25);
    hole2.lineTo(0.56, 1.05);
    hole2.lineTo(0.36, 1.05);
    hole2.closePath();

    shape.holes.push(hole1, hole2);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    geo.center();
    return geo;
  }, []);

  const edgeColor = showEdges ? accentColor : undefined;

  // Section cut plane indicator when toggled
  const sectionVisual = showSectionPlane ? (
    <mesh position={[0, 1.25, 0]} rotation={[0, Math.PI / 2, 0]}>
      <planeGeometry args={[4.4, 2.8]} />
      <meshBasicMaterial
        color={accentColor}
        transparent
        opacity={0.14}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
      <Edges color={accentColor} />
    </mesh>
  ) : null;

  if (modelType === 'turbine') {
    const shaftId = getNodeIdByKeyword(features, 'shaft');
    const stage1Id = getNodeIdByKeyword(features, 'stage 1');
    const stage2Id = getNodeIdByKeyword(features, 'stage 2');
    const shroudId = getNodeIdByKeyword(features, 'shroud');
    const boltId = getNodeIdByKeyword(features, 'fastener');

    const exp = explodedFactor * 1.45;
    const blades = Array.from({ length: 14 }, (_, i) => (i / 14) * Math.PI * 2);
    const bolts = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2);

    return (
      <group position={[0, 1.38, 0]}>
        {/* Main Drive Shaft */}
        {getVisibleByName(features, 'shaft') && (
          <group
            onClick={(e) => selectEvt(e, shaftId)}
          >
            <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
              <cylinderGeometry args={[0.26, 0.26, 4.1, 36]} />
              <meshStandardMaterial {...makeProps(shaftId, pickBase('#b8c3d1'), 0.92, 0.22, 0.42)} />
              {showEdges && <Edges color={edgeColor} threshold={22} />}
            </mesh>
            <mesh position={[-1.75, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.36, 0.36, 0.45, 32]} />
              <meshStandardMaterial {...makeProps(shaftId, '#8f9bad', 0.88, 0.28, 0.5)} />
            </mesh>
            <mesh position={[1.75, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.36, 0.36, 0.45, 32]} />
              <meshStandardMaterial {...makeProps(shaftId, '#8f9bad', 0.88, 0.28, 0.5)} />
            </mesh>
          </group>
        )}

        <group ref={rotorRef}>
          {/* LP Impeller Stage 1 */}
          {getVisibleByName(features, 'stage 1') && (
            <group
              position={[-0.75 - exp * 0.65, 0, 0]}
              onClick={(e) => selectEvt(e, stage1Id)}
            >
              <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
                <cylinderGeometry args={[0.56, 0.44, 0.38, 36]} />
                <meshStandardMaterial {...makeProps(stage1Id, '#cfd8e3', 0.94, 0.18, 0.68)} />
                {showEdges && <Edges color={edgeColor} threshold={24} />}
              </mesh>
              {blades.map((angle, i) => (
                <group key={i} rotation={[angle, 0, 0]}>
                  <mesh
                    geometry={bladeGeo}
                    position={[0, 0.34, 0]}
                    rotation={[0.42, 0.1, Math.PI / 2]}
                    castShadow
                  >
                    <meshStandardMaterial {...makeProps(stage1Id, '#dce3ec', 0.92, 0.2, 0.84)} />
                  </mesh>
                </group>
              ))}
            </group>
          )}

          {/* HP Impeller Stage 2 */}
          {getVisibleByName(features, 'stage 2') && (
            <group
              position={[0.52 + exp * 0.55, 0, 0]}
              onClick={(e) => selectEvt(e, stage2Id)}
            >
              <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
                <cylinderGeometry args={[0.48, 0.52, 0.34, 36]} />
                <meshStandardMaterial {...makeProps(stage2Id, '#b9c6d6', 0.92, 0.22, 0.62)} />
                {showEdges && <Edges color={edgeColor} threshold={24} />}
              </mesh>
              {blades.map((angle, i) => (
                <group key={i} rotation={[angle + 0.22, 0, 0]}>
                  <mesh
                    geometry={bladeGeo}
                    scale={[0.88, 0.92, 1]}
                    position={[0, 0.32, 0]}
                    rotation={[-0.38, -0.08, Math.PI / 2]}
                    castShadow
                  >
                    <meshStandardMaterial {...makeProps(stage2Id, '#c8d3e0', 0.9, 0.24, 0.78)} />
                  </mesh>
                </group>
              ))}
            </group>
          )}
        </group>

        {/* Diffuser Containment Ring */}
        {getVisibleByName(features, 'shroud') && (
          <group
            position={[-0.12, exp * 0.9, 0]}
            onClick={(e) => selectEvt(e, shroudId)}
          >
            <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
              <cylinderGeometry args={[1.32, 1.32, 2.05, 48, 1, true, 0, Math.PI * 1.4]} />
              <meshStandardMaterial
                {...makeProps(shroudId, pickSec('#384659'), 0.72, 0.42, 0.28)}
                side={THREE.DoubleSide}
              />
              {showEdges && <Edges color={edgeColor} threshold={20} />}
            </mesh>
            {/* Accent anodized trim rings */}
            {[-1.02, 1.02].map((xPos) => (
              <mesh
                key={xPos}
                position={[xPos, 0, 0]}
                rotation={[0, Math.PI / 2, 0]}
                castShadow
              >
                <torusGeometry args={[1.32, 0.085, 16, 48, Math.PI * 1.4]} />
                <meshStandardMaterial {...makeProps(shroudId, accentColor, 0.65, 0.3, 0.35)} />
              </mesh>
            ))}
          </group>
        )}

        {/* Flange Fastener Array */}
        {getVisibleByName(features, 'fastener') && (
          <group
            position={[1.18 + exp * 0.95, 0, 0]}
            onClick={(e) => selectEvt(e, boltId)}
          >
            {bolts.map((angle, i) => (
              <mesh
                key={i}
                position={[0, Math.cos(angle) * 1.24, Math.sin(angle) * 1.24]}
                rotation={[0, 0, Math.PI / 2]}
                castShadow
              >
                <cylinderGeometry args={[0.055, 0.055, 0.24, 6]} />
                <meshStandardMaterial {...makeProps(boltId, '#e2e8f0', 0.95, 0.2, 0.3)} />
              </mesh>
            ))}
          </group>
        )}

        {/* Grounded Machine Pedestal Feet */}
        <mesh position={[-0.9, -1.24, 0]} receiveShadow castShadow>
          <boxGeometry args={[0.42, 0.28, 1.95]} />
          <meshStandardMaterial color="#273342" metalness={0.5} roughness={0.62} wireframe={isWireframe} />
          {showEdges && <Edges color={edgeColor} />}
        </mesh>
        <mesh position={[0.7, -1.24, 0]} receiveShadow castShadow>
          <boxGeometry args={[0.42, 0.28, 1.95]} />
          <meshStandardMaterial color="#273342" metalness={0.5} roughness={0.62} wireframe={isWireframe} />
          {showEdges && <Edges color={edgeColor} />}
        </mesh>

        {sectionVisual}
      </group>
    );
  }

  if (modelType === 'gearbox') {
    const ringId = getNodeIdByKeyword(features, 'ring');
    const sunId = getNodeIdByKeyword(features, 'sun');
    const planetId = getNodeIdByKeyword(features, 'planet');
    const carrierId = getNodeIdByKeyword(features, 'carrier');
    const exp = explodedFactor * 1.4;
    const planets = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];

    return (
      <group position={[0, 1.55, 0]}>
        {/* Outer Ring Housing */}
        {getVisibleByName(features, 'ring') && (
          <group
            position={[0, 0, -exp * 0.6]}
            onClick={(e) => selectEvt(e, ringId)}
          >
            <mesh castShadow receiveShadow>
              <torusGeometry args={[1.48, 0.26, 20, 48]} />
              <meshStandardMaterial {...makeProps(ringId, pickSec('#4b5563'), 0.78, 0.36, 0.35)} />
              {showEdges && <Edges color={edgeColor} threshold={25} />}
            </mesh>
            <mesh position={[0, 0, -0.32]} castShadow receiveShadow rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[1.65, 1.65, 0.22, 48]} />
              <meshStandardMaterial {...makeProps(ringId, pickSec('#334155'), 0.72, 0.44, 0.25)} />
              {showEdges && <Edges color={edgeColor} threshold={22} />}
            </mesh>
          </group>
        )}

        <group ref={rotorRef}>
          {/* Helical Sun Gear */}
          {getVisibleByName(features, 'sun') && (
            <mesh
              geometry={sunGearGeo}
              position={[0, 0, exp * 0.3]}
              castShadow
              receiveShadow
              onClick={(e) => selectEvt(e, sunId)}
            >
              <meshStandardMaterial {...makeProps(sunId, pickBase('#d4dde8'), 0.94, 0.18, 0.85)} />
              {showEdges && <Edges color={edgeColor} threshold={20} />}
            </mesh>
          )}

          {/* Three Planet Gears */}
          {getVisibleByName(features, 'planet') && (
            <group
              position={[0, 0, exp * 0.65]}
              onClick={(e) => selectEvt(e, planetId)}
            >
              {planets.map((angle, idx) => (
                <group
                  key={idx}
                  position={[Math.cos(angle) * 0.96, Math.sin(angle) * 0.96, 0]}
                >
                  <mesh geometry={planetGearGeo} castShadow receiveShadow>
                    <meshStandardMaterial {...makeProps(planetId, '#9fb0c4', 0.92, 0.22, 0.62)} />
                    {showEdges && <Edges color={edgeColor} threshold={20} />}
                  </mesh>
                  {/* Brass Bushing Pin */}
                  <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.06]} castShadow>
                    <cylinderGeometry args={[0.14, 0.14, 0.74, 24]} />
                    <meshStandardMaterial {...makeProps(carrierId, '#d4af37', 0.88, 0.28, 0.45)} />
                  </mesh>
                </group>
              ))}
            </group>
          )}
        </group>

        {/* Carrier Front Plate */}
        {getVisibleByName(features, 'carrier') && (
          <group
            position={[0, 0, 0.48 + exp * 1.1]}
            onClick={(e) => selectEvt(e, carrierId)}
          >
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[1.28, 1.28, 0.14, 6]} />
              <meshStandardMaterial {...makeProps(carrierId, '#c4a44d', 0.84, 0.34, 0.4)} />
              {showEdges && <Edges color={edgeColor} threshold={20} />}
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.42]} castShadow>
              <cylinderGeometry args={[0.24, 0.24, 0.8, 28]} />
              <meshStandardMaterial {...makeProps(sunId, '#cbd5e1', 0.95, 0.18, 0.55)} />
            </mesh>
          </group>
        )}

        {sectionVisual}
      </group>
    );
  }

  if (modelType === 'bracket') {
    const baseId = getNodeIdByKeyword(features, 'flange');
    const strutId = getNodeIdByKeyword(features, 'truss');
    const bossId = getNodeIdByKeyword(features, 'boss');
    const exp = explodedFactor * 0.9;

    return (
      <group position={[0, 0.14, 0]}>
        {/* Dual Mounting Flanges */}
        {getVisibleByName(features, 'flange') && (
          <group
            position={[0, -exp * 0.1, 0]}
            onClick={(e) => selectEvt(e, baseId)}
          >
            {[-1.15, 1.15].map((xPos) => (
              <group key={xPos} position={[xPos, 0, 0]}>
                <mesh castShadow receiveShadow>
                  <boxGeometry args={[1.05, 0.24, 1.75]} />
                  <meshStandardMaterial {...makeProps(baseId, pickSec('#64748b'), 0.86, 0.32, 0.28)} />
                  {showEdges && <Edges color={edgeColor} />}
                </mesh>
                {[
                  [-0.36, -0.62],
                  [0.36, -0.62],
                  [-0.36, 0.62],
                  [0.36, 0.62],
                ].map(([bx, bz], i) => (
                  <mesh key={i} position={[bx, 0.16, bz]} castShadow>
                    <cylinderGeometry args={[0.09, 0.09, 0.12, 6]} />
                    <meshStandardMaterial {...makeProps(baseId, accentColor, 0.88, 0.24, 0.5)} />
                  </mesh>
                ))}
              </group>
            ))}
          </group>
        )}

        {/* Optimized Truss Arms */}
        {getVisibleByName(features, 'truss') && (
          <group
            position={[0, 0.86 + exp * 0.45, 0]}
            onClick={(e) => selectEvt(e, strutId)}
          >
            <mesh geometry={bracketStrutGeo} position={[0, 0, -0.45]} castShadow receiveShadow>
              <meshStandardMaterial {...makeProps(strutId, pickBase('#b9c6d6'), 0.9, 0.24, 0.72)} />
              {showEdges && <Edges color={edgeColor} threshold={18} />}
            </mesh>
            <mesh geometry={bracketStrutGeo} position={[0, 0, 0.45]} castShadow receiveShadow>
              <meshStandardMaterial {...makeProps(strutId, pickBase('#b9c6d6'), 0.9, 0.24, 0.72)} />
              {showEdges && <Edges color={edgeColor} threshold={18} />}
            </mesh>
          </group>
        )}

        {/* Clevis Pivot Bore */}
        {getVisibleByName(features, 'boss') && (
          <group
            position={[0, 1.65 + exp * 0.95, 0]}
            onClick={(e) => selectEvt(e, bossId)}
          >
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.56, 0.56, 1.38, 36]} />
              <meshStandardMaterial {...makeProps(bossId, '#94a3b8', 0.92, 0.22, 0.9)} />
              {showEdges && <Edges color={edgeColor} threshold={22} />}
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.3, 0.3, 1.44, 32]} />
              <meshStandardMaterial color="#1f2937" metalness={0.5} roughness={0.65} wireframe={isWireframe} />
            </mesh>
          </group>
        )}

        {sectionVisual}
      </group>
    );
  }

  // Hydraulic Manifold default
  const blockId = getNodeIdByKeyword(features, 'block');
  const portsId = getNodeIdByKeyword(features, 'fitting');
  const plateId = getNodeIdByKeyword(features, 'plate');
  const exp = explodedFactor * 0.95;

  return (
    <group position={[0, 0.14, 0]}>
      {/* Machined Sub-Plate */}
      {getVisibleByName(features, 'plate') && (
        <mesh
          position={[0, 0, 0]}
          castShadow
          receiveShadow
          onClick={(e) => selectEvt(e, plateId)}
        >
          <boxGeometry args={[3.3, 0.26, 2.05]} />
          <meshStandardMaterial {...makeProps(plateId, pickSec('#334155'), 0.72, 0.48, 0.2)} />
          {showEdges && <Edges color={edgeColor} />}
        </mesh>
      )}

      {/* Billet Port Block */}
      {getVisibleByName(features, 'block') && (
        <group
          position={[0, 0.88 + exp * 0.5, 0]}
          onClick={(e) => selectEvt(e, blockId)}
        >
          <mesh castShadow receiveShadow>
            <boxGeometry args={[2.7, 1.48, 1.46]} />
            <meshStandardMaterial {...makeProps(blockId, pickBase('#d4dde8'), 0.92, 0.2, 0.54)} />
            {showEdges && <Edges color={edgeColor} />}
          </mesh>
          <mesh position={[-0.7, 0.22, 0.74]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.26, 0.26, 0.08, 28]} />
            <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.65} wireframe={isWireframe} />
          </mesh>
          <mesh position={[0.05, 0.22, 0.74]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.22, 0.22, 0.08, 28]} />
            <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.65} wireframe={isWireframe} />
          </mesh>
          <mesh position={[0.75, -0.18, 0.74]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.3, 0.3, 0.08, 28]} />
            <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.65} wireframe={isWireframe} />
          </mesh>
        </group>
      )}

      {/* Threaded SAE Fittings */}
      {getVisibleByName(features, 'fitting') && (
        <group
          position={[0, 1.72 + exp * 1.1, 0]}
          onClick={(e) => selectEvt(e, portsId)}
        >
          {[-0.82, 0, 0.82].map((xPos, i) => (
            <group key={i} position={[xPos, 0, 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.24, 0.24, 0.24, 6]} />
                <meshStandardMaterial {...makeProps(portsId, accentColor, 0.86, 0.25, 0.72)} />
              </mesh>
              <mesh position={[0, 0.18, 0]} castShadow>
                <cylinderGeometry args={[0.16, 0.18, 0.2, 24]} />
                <meshStandardMaterial {...makeProps(portsId, '#94a3b8', 0.94, 0.22, 0.6)} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {sectionVisual}
    </group>
  );
};
