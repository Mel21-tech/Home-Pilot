import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mats } from '../materials';
import { B } from '../prims';
import { useZoneHover } from '../Zone';
import { LIGHT } from '../../world/Atmosphere';
import { F, H } from '../Villa';

export function GarageZone() {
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
    if (light.current) light.current.intensity = (1.5 + h * 4) * LIGHT.k;
  });

  return (
    <group>
      {/* porte sectionnelle (se lève au survol) */}
      <group ref={door} position={[-12, F, 3.12]}>
        {Array.from({ length: 6 }).map((_, i) => (
          <B key={i} p={[0, 0.225 + i * 0.45, 0]} s={[4.8, 0.43, 0.06]} m={i % 2 ? m.frame : m.woodDark} />
        ))}
      </group>
      {/* établi + rangements */}
      <B p={[-14.6, F + 1.1, -2]} s={[0.6, 2.2, 3.6]} m={m.frame} />
      <B p={[-12, F + 0.45, -4.6]} s={[3, 0.9, 0.6]} m={m.woodDark} />
      {/* néon linéaire au plafond */}
      <mesh position={[-12, F + H - 0.05, -0.6]} material={strip}><boxGeometry args={[0.08, 0.04, 4.2]} /></mesh>
      <pointLight ref={light} position={[-12, F + 2.6, 0]} color="#cfe6ff" intensity={1.5} distance={8} decay={1.5} />
    </group>
  );
}
