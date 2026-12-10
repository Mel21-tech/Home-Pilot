import { useMemo } from 'react';
import * as THREE from 'three';
import { mats } from '../three/materials';
import { Bx, Cyl } from '../three/prims';
import type { Phase } from './Atmosphere';

/* Rue devant la propriété : chaussée, trottoir, bordures, lampadaires. */

function asphalt() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#2b2d31'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 7000; i++) { const v = Math.random(); x.fillStyle = `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${0.03 + Math.random() * 0.05})`; x.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(20, 2); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function Street({ phase }: { phase: Phase }) {
  const m = mats();
  const road = useMemo(() => new THREE.MeshStandardMaterial({ map: asphalt(), roughness: 0.88 }), []);
  const line = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e9e4d8', roughness: 0.6 }), []);
  const lampOn = phase !== 'day';
  return (
    <group>
      {/* trottoir et bordure */}
      <Bx x={[-45, 45]} y={[-0.02, 0.1]} z={[19.6, 22]} m={m.stoneLight} />
      <Bx x={[-45, 45]} y={[-0.02, 0.12]} z={[21.9, 22.1]} m={m.concrete} />
      {/* chaussée */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 26]} receiveShadow material={road}><planeGeometry args={[90, 8]} /></mesh>
      {Array.from({ length: 22 }, (_, i) => <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[-42 + i * 4, 0.012, 26]} material={line}><planeGeometry args={[2, 0.12]} /></mesh>)}
      <Bx x={[-45, 45]} y={[-0.02, 0.1]} z={[30, 32]} m={m.stoneLight} />
      {/* bateau devant l'allée */}
      <Bx x={[-15, -9.6]} y={[-0.01, 0.11]} z={[19.6, 22.1]} m={m.stone} />
      {/* lampadaires */}
      {[-20, -2, 14].map((x) => (
        <group key={x} position={[x, 0.1, 20.4]}>
          <Cyl p={[0, 2.2, 0]} r={[0.05, 0.08]} h={4.4} m={m.frame} seg={10} />
          <Bx x={[-0.05, 0.05]} y={[4.3, 4.36]} z={[0, 0.9]} m={m.frame} />
          <Bx x={[-0.18, 0.18]} y={[4.24, 4.32]} z={[0.75, 1.05]} m={lampOn ? m.warmLight : m.white} cast={false} />
          {lampOn && <pointLight position={[0, 4.0, 0.9]} color="#ffcf8f" intensity={10} distance={14} decay={1.6} />}
        </group>
      ))}
      {/* boîte aux lettres + numéro */}
      <group position={[-9.2, 0.1, 19.2]}>
        <Cyl p={[0, 0.55, 0]} r={0.04} h={1.1} m={m.frame} seg={8} />
        <Bx x={[-0.2, 0.2]} y={[1.05, 1.35]} z={[-0.15, 0.15]} m={m.woodDark} />
      </group>
    </group>
  );
}
