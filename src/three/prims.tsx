import type * as THREE from 'three';
import type { ReactNode } from 'react';

type R = [number, number];
/** Boîte définie par ses bornes (plus lisible pour de l'architecture). */
export function Bx({ x, y, z, m, cast = true, receive = true, children }: {
  x: R; y: R; z: R; m: THREE.Material; cast?: boolean; receive?: boolean; children?: ReactNode;
}) {
  return (
    <mesh
      position={[(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2]}
      material={m} castShadow={cast} receiveShadow={receive}
    >
      <boxGeometry args={[Math.abs(x[1] - x[0]), Math.abs(y[1] - y[0]), Math.abs(z[1] - z[0])]} />
      {children}
    </mesh>
  );
}

/** Boîte centrée. */
export function B({ p, s, m, r, cast = true }: { p: [number, number, number]; s: [number, number, number]; m: THREE.Material; r?: [number, number, number]; cast?: boolean }) {
  return (
    <mesh position={p} rotation={r} material={m} castShadow={cast} receiveShadow>
      <boxGeometry args={s} />
    </mesh>
  );
}

/** Cylindre centré. */
export function Cyl({ p, r, h, m, seg = 24, rot }: { p: [number, number, number]; r: number | [number, number]; h: number; m: THREE.Material; seg?: number; rot?: [number, number, number] }) {
  const [rt, rb] = Array.isArray(r) ? r : [r, r];
  return (
    <mesh position={p} rotation={rot} material={m} castShadow receiveShadow>
      <cylinderGeometry args={[rt, rb, h, seg]} />
    </mesh>
  );
}

/** Boîte arrondie légère (mobilier). */
export function RB({ p, s, m, r = 0.06, rot }: { p: [number, number, number]; s: [number, number, number]; m: THREE.Material; r?: number; rot?: [number, number, number] }) {
  return <RoundedMesh p={p} s={s} m={m} r={r} rot={rot} />;
}

import { RoundedBox } from '@react-three/drei';
function RoundedMesh({ p, s, m, r, rot }: { p: [number, number, number]; s: [number, number, number]; m: THREE.Material; r: number; rot?: [number, number, number] }) {
  return (
    <RoundedBox args={s} radius={Math.min(r, Math.min(...s) / 2 - 0.001)} smoothness={3} position={p} rotation={rot} castShadow receiveShadow material={m} />
  );
}
