import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";

const KNOWN_PARTS = new Set(["foundation", "walls", "roof", "electrical", "plumbing", "finishing"]);

function partMaterial(part, activePart) {
  const isKnown = KNOWN_PARTS.has(activePart);
  const isActive = isKnown && part === activePart;
  return {
    color: isActive ? "#ff6b00" : "#f4efe8",
    emissive: isActive ? "#ff7a18" : "#000000",
    emissiveIntensity: isActive ? 0.28 : 0,
    transparent: true,
    opacity: isKnown && !isActive ? 0.26 : 0.92,
    roughness: 0.62,
    metalness: 0.05
  };
}

function HouseMesh({ activePart, activeStageIndex }) {
  const groupRef = useRef();
  const targetRotation = activeStageIndex * 0.6;

  useFrame(() => {
    if (!groupRef.current) return;
    groupRef.current.rotation.y += (targetRotation - groupRef.current.rotation.y) * 0.07;
  });

  const materials = useMemo(() => ({
    foundation: partMaterial("foundation", activePart),
    walls: partMaterial("walls", activePart),
    roof: partMaterial("roof", activePart),
    electrical: partMaterial("electrical", activePart),
    plumbing: partMaterial("plumbing", activePart),
    finishing: partMaterial("finishing", activePart)
  }), [activePart]);

  return (
    <group ref={groupRef} position={[0, -0.55, 0]}>
      <mesh position={[0, -0.55, 0]}>
        <boxGeometry args={[3.6, 0.32, 2.7]} />
        <meshStandardMaterial {...materials.foundation} />
      </mesh>

      <mesh position={[0, 0.18, 0]}>
        <boxGeometry args={[3.05, 1.45, 2.2]} />
        <meshStandardMaterial {...materials.walls} />
      </mesh>

      <mesh position={[-0.85, 0.18, 1.12]}>
        <boxGeometry args={[0.38, 0.72, 0.04]} />
        <meshStandardMaterial {...materials.finishing} />
      </mesh>
      <mesh position={[0.85, 0.18, 1.12]}>
        <boxGeometry args={[0.38, 0.72, 0.04]} />
        <meshStandardMaterial {...materials.finishing} />
      </mesh>
      <mesh position={[0, -0.1, 1.13]}>
        <boxGeometry args={[0.42, 0.94, 0.05]} />
        <meshStandardMaterial {...materials.finishing} />
      </mesh>

      <mesh position={[0, 1.15, 0]} rotation={[0, 0, Math.PI / 4]}>
        <boxGeometry args={[2.45, 2.45, 2.35]} />
        <meshStandardMaterial {...materials.roof} />
      </mesh>

      <mesh position={[-1.62, 0.2, -0.2]}>
        <boxGeometry args={[0.05, 1.15, 0.08]} />
        <meshStandardMaterial {...materials.electrical} />
      </mesh>
      <mesh position={[-1.62, 0.45, 0.35]}>
        <boxGeometry args={[0.05, 0.08, 1.05]} />
        <meshStandardMaterial {...materials.electrical} />
      </mesh>

      <mesh position={[1.62, 0.04, -0.25]}>
        <cylinderGeometry args={[0.055, 0.055, 1.5, 20]} />
        <meshStandardMaterial {...materials.plumbing} />
      </mesh>
      <mesh position={[1.25, -0.28, -1.18]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.065, 0.065, 1.2, 20]} />
        <meshStandardMaterial {...materials.plumbing} />
      </mesh>
    </group>
  );
}

export function ThreeHouseModel({ activePart, activeStageIndex }) {
  return (
    <div className="modelViewport">
      <Canvas camera={{ position: [4.3, 3.0, 5.2], fov: 42 }}>
        <ambientLight intensity={0.75} />
        <directionalLight position={[4, 6, 4]} intensity={1.7} />
        <pointLight position={[-3, 3, -3]} intensity={0.7} />
        <HouseMesh activePart={activePart} activeStageIndex={activeStageIndex} />
      </Canvas>
    </div>
  );
}
