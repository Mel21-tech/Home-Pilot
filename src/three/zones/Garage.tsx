import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mats } from '../materials';
import { B, Cyl, RB } from '../prims';
import { useZoneHover } from '../Zone';
import { Swappable } from '../Swappable';
import { F, H } from '../Villa';

/** Voiture procédurale (GT électrique). Remplaçable par un GLB via `modelUrl`. */
function ProceduralCar({ headlights }: { headlights: THREE.MeshStandardMaterial }) {
  const m = mats();
  const paint = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#1d2433', metalness: 0.8, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 }), []);
  const tint = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#0b0f18', metalness: 0.4, roughness: 0.05, transparent: true, opacity: 0.85 }), []);
  const rear = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ff3b3b', emissive: '#ff2020', emissiveIntensity: 1.6, toneMapped: false }), []);
  const wheels: [number, number][] = [[-0.86, 1.4], [0.86, 1.4], [-0.86, -1.45], [0.86, -1.45]];
  return (
    <group>
      <RB p={[0, 0.55, 0]} s={[1.9, 0.6, 4.6]} m={paint} r={0.22} />
      <RB p={[0, 0.98, -0.25]} s={[1.6, 0.48, 2.4]} m={tint} r={0.2} />
      <RB p={[0, 0.62, 2.28]} s={[1.6, 0.12, 0.06]} m={headlights} r={0.03} />
      <RB p={[0, 0.7, -2.29]} s={[1.7, 0.06, 0.04]} m={rear} r={0.02} />
      {wheels.map(([x, z], i) => (
        <group key={i} position={[x, 0.36, z]} rotation={[0, 0, Math.PI / 2]}>
          <Cyl p={[0, 0, 0]} r={0.36} h={0.26} m={m.black} seg={28} />
          <Cyl p={[0, x > 0 ? 0.131 : -0.131, 0]} r={0.24} h={0.01} m={m.brass} seg={20} />
        </group>
      ))}
    </group>
  );
}

export function GarageZone({ modelUrl }: { modelUrl?: string }) {
  const m = mats();
  const hover = useZoneHover();
  const door = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const headlights = useMemo(() => new THREE.MeshStandardMaterial({ color: '#eaf4ff', emissive: '#cfe6ff', emissiveIntensity: 0.3, toneMapped: false }), []);
  const strip = useMemo(() => new THREE.MeshStandardMaterial({ color: '#bfe2ff', emissive: '#9fd2ff', emissiveIntensity: 0.4, toneMapped: false }), []);

  useFrame(() => {
    const h = hover.current;
    if (door.current) { door.current.position.y = F + h * 2.2; door.current.scale.y = 1 - h * 0.82; }
    headlights.emissiveIntensity = 0.3 + h * 4;
    strip.emissiveIntensity = 0.4 + h * 2.5;
    if (light.current) light.current.intensity = 1.5 + h * 8;
  });

  return (
    <group>
      {/* porte sectionnelle (se lève au survol) */}
      <group ref={door} position={[-12, F, 3.12]}>
        {Array.from({ length: 6 }).map((_, i) => (
          <B key={i} p={[0, 0.225 + i * 0.45, 0]} s={[4.8, 0.43, 0.06]} m={i % 2 ? m.frame : m.woodDark} />
        ))}
      </group>
      <Swappable url={modelUrl} fallback={<group position={[-12, F, -0.6]}><ProceduralCar headlights={headlights} /></group>} position={[-12, F, -0.6]} />
      {/* établi + rangements */}
      <B p={[-14.6, F + 1.1, -2]} s={[0.6, 2.2, 3.6]} m={m.frame} />
      <B p={[-12, F + 0.45, -4.6]} s={[3, 0.9, 0.6]} m={m.woodDark} />
      {/* néon linéaire au plafond */}
      <mesh position={[-12, F + H - 0.05, -0.6]} material={strip}><boxGeometry args={[0.08, 0.04, 4.2]} /></mesh>
      <pointLight ref={light} position={[-12, F + 2.6, 0]} color="#cfe6ff" intensity={1.5} distance={8} decay={1.5} />
    </group>
  );
}
