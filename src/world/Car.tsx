import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/* =====================================================================
 * Voiture procédurale configurable : 6 silhouettes, couleurs au choix.
 * Carrosserie extrudée à partir d'un profil latéral lissé, vitrages,
 * jantes, optiques. Géométries mises en cache par silhouette.
 * ===================================================================== */

export type CarBody = 'citadine' | 'berline' | 'suv' | 'familiale' | 'break' | 'sportive';
export const CAR_BODIES: { id: CarBody; label: string }[] = [
  { id: 'citadine', label: 'Citadine' }, { id: 'berline', label: 'Berline' }, { id: 'suv', label: 'SUV' },
  { id: 'familiale', label: 'Familiale' }, { id: 'break', label: 'Break' }, { id: 'sportive', label: 'Sportive' },
];
export const CAR_COLORS: { id: string; label: string; hex: string; metal: number }[] = [
  { id: 'blanc', label: 'Blanc nacré', hex: '#e9e6e0', metal: 0.35 },
  { id: 'noir', label: 'Noir onyx', hex: '#0e0f12', metal: 0.7 },
  { id: 'graphite', label: 'Gris graphite', hex: '#3b3e44', metal: 0.8 },
  { id: 'argent', label: 'Argent', hex: '#a7abb1', metal: 0.9 },
  { id: 'nuit', label: 'Bleu nuit', hex: '#17243f', metal: 0.8 },
  { id: 'rouge', label: 'Rouge carmin', hex: '#7d1016', metal: 0.7 },
  { id: 'vert', label: 'Vert anglais', hex: '#1d3a2c', metal: 0.7 },
  { id: 'sable', label: 'Sable', hex: '#b9a27f', metal: 0.6 },
  { id: 'champagne', label: 'Champagne', hex: '#c9a978', metal: 0.85 },
];

interface Spec {
  L: number; W: number; H: number; wb: number; r: number; clear: number;
  /** profil : [z depuis l'arrière, y] — z en fraction de L */
  roofRear: number; roofFront: number; glassRear: number; cowl: number;
  deck: number; belt: number; nose: number; rearTop: number;
}
const SPECS: Record<CarBody, Spec> = {
  citadine: { L: 3.95, W: 1.76, H: 1.48, wb: 2.52, r: 0.31, clear: 0.15, roofRear: 0.13, roofFront: 0.6, glassRear: 0.04, cowl: 0.76, deck: 0.95, belt: 0.93, nose: 0.74, rearTop: 1.08 },
  berline: { L: 4.78, W: 1.84, H: 1.44, wb: 2.86, r: 0.33, clear: 0.15, roofRear: 0.31, roofFront: 0.6, glassRear: 0.19, cowl: 0.72, deck: 0.98, belt: 0.95, nose: 0.76, rearTop: 0.98 },
  suv: { L: 4.62, W: 1.9, H: 1.7, wb: 2.72, r: 0.38, clear: 0.24, roofRear: 0.08, roofFront: 0.62, glassRear: 0.02, cowl: 0.75, deck: 1.15, belt: 1.12, nose: 0.98, rearTop: 1.22 },
  familiale: { L: 4.55, W: 1.84, H: 1.68, wb: 2.8, r: 0.33, clear: 0.16, roofRear: 0.06, roofFront: 0.72, glassRear: 0.02, cowl: 0.84, deck: 1.0, belt: 0.98, nose: 0.8, rearTop: 1.2 },
  break: { L: 4.82, W: 1.84, H: 1.47, wb: 2.86, r: 0.33, clear: 0.15, roofRear: 0.07, roofFront: 0.6, glassRear: 0.03, cowl: 0.73, deck: 0.98, belt: 0.95, nose: 0.76, rearTop: 1.06 },
  sportive: { L: 4.46, W: 1.9, H: 1.2, wb: 2.6, r: 0.34, clear: 0.11, roofRear: 0.33, roofFront: 0.55, glassRear: 0.12, cowl: 0.69, deck: 0.86, belt: 0.82, nose: 0.6, rearTop: 0.88 },
};

/** Géométries d'une silhouette (mises en cache, jamais recréées pour rien). */
const cache = new Map<CarBody, ReturnType<typeof build>>();
function build(body: CarBody) {
  const s = SPECS[body];
  const L = s.L, rearAx = (L - s.wb) / 2 + 0.02, frontAx = rearAx + s.wb, ar = s.r + 0.06;
  const P = (fz: number, y: number) => new THREE.Vector2(fz * L, y);

  // ----- silhouette latérale (z vers l'avant, y vers le haut)
  const sh = new THREE.Shape();
  sh.moveTo(0.06, s.clear + 0.06);
  sh.splineThru([
    P(0.0, s.clear + 0.28), P(0.004, s.rearTop * 0.86), P(0.02, s.rearTop), P(s.glassRear, s.deck + 0.03),
    P(s.roofRear, s.H - 0.02), P((s.roofRear + s.roofFront) / 2, s.H), P(s.roofFront, s.H - 0.03),
    P(s.cowl, s.belt + 0.02), P(0.9, s.nose + 0.04), P(0.985, s.nose - 0.06), P(1.0, s.clear + 0.3),
  ]);
  sh.lineTo(L - 0.05, s.clear + 0.04);
  sh.lineTo(frontAx + ar, s.clear + 0.04);
  sh.absarc(frontAx, s.r, ar, 0, Math.PI, false);
  sh.lineTo(rearAx + ar, s.clear + 0.04);
  sh.absarc(rearAx, s.r, ar, 0, Math.PI, false);
  sh.lineTo(0.06, s.clear + 0.06);
  const depth = s.W - 0.16;
  const bodyGeo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.08, bevelSegments: 5, curveSegments: 18, steps: 1 });
  bodyGeo.translate(-L / 2, 0, -depth / 2);
  bodyGeo.rotateY(-Math.PI / 2); // longueur sur l'axe z local, avant vers +z
  bodyGeo.computeVertexNormals();

  // ----- vitres latérales (une seule forme, posée de chaque côté)
  const g = new THREE.Shape();
  const zr = s.glassRear * L + 0.12, zf = s.cowl * L - 0.1, yb = s.belt + 0.06, yt = s.H - 0.07;
  g.moveTo(zr, yb);
  g.lineTo(s.roofRear * L + 0.06, yt);
  g.lineTo(s.roofFront * L - 0.02, yt);
  g.lineTo(zf, yb);
  g.lineTo(zr, yb);
  const sideGlass = new THREE.ShapeGeometry(g);
  sideGlass.translate(-L / 2, 0, 0);
  sideGlass.rotateY(-Math.PI / 2);
  const pillarZ = ((s.roofRear + s.roofFront) / 2) * L - L / 2;

  // ----- pare-brise et lunette (plans inclinés)
  const wsLen = Math.hypot((s.roofFront - s.cowl) * L, s.H - s.belt);
  const wsAngle = Math.atan2(s.H - s.belt, (s.cowl - s.roofFront) * L);
  const rwLen = Math.hypot((s.roofRear - s.glassRear) * L, s.H - s.deck);
  const rwAngle = Math.atan2(s.H - s.deck, (s.roofRear - s.glassRear) * L);
  return {
    s, bodyGeo, sideGlass, pillarZ, rearAx: rearAx - L / 2, frontAx: frontAx - L / 2,
    ws: { len: wsLen, ang: wsAngle, z: ((s.cowl + s.roofFront) / 2) * L - L / 2, y: (s.belt + s.H) / 2 },
    rw: { len: rwLen, ang: rwAngle, z: ((s.glassRear + s.roofRear) / 2) * L - L / 2, y: (s.deck + s.H) / 2 },
  };
}
const geoOf = (b: CarBody) => { if (!cache.has(b)) cache.set(b, build(b)); return cache.get(b)!; };

/* matériaux partagés */
const glass = new THREE.MeshPhysicalMaterial({ color: '#0d1117', metalness: 0.2, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.6, transparent: true, opacity: 0.92, side: THREE.DoubleSide });
const caliper = new THREE.MeshStandardMaterial({ color: '#8a1d1d', roughness: 0.5 });
const rubber = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.92 });
const alloy = new THREE.MeshStandardMaterial({ color: '#b9bcc2', metalness: 1, roughness: 0.28 });
const darkTrim = new THREE.MeshStandardMaterial({ color: '#0b0b0d', roughness: 0.5, metalness: 0.3 });
const chrome = new THREE.MeshStandardMaterial({ color: '#d9dde3', metalness: 1, roughness: 0.12 });
const plate = new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.6 });

let rimGeo: THREE.BufferGeometry | null = null;
function rimGeometry() {
  if (rimGeo) return rimGeo;
  const parts: THREE.BufferGeometry[] = [];
  const spoke = new THREE.BoxGeometry(0.05, 0.5, 0.035);
  for (let i = 0; i < 5; i++) { const g = spoke.clone(); g.translate(0, 0.24, 0); g.rotateZ((i / 5) * Math.PI * 2); parts.push(g); }
  const ring = new THREE.TorusGeometry(0.5, 0.035, 8, 40);
  parts.push(ring);
  const hub = new THREE.CylinderGeometry(0.09, 0.09, 0.06, 20); hub.rotateX(Math.PI / 2); parts.push(hub);
  rimGeo = mergeGeos(parts);
  return rimGeo;
}
function mergeGeos(list: THREE.BufferGeometry[]) {
  const nonIndexed = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let count = 0; nonIndexed.forEach((g) => (count += g.attributes.position.count));
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
  let o = 0;
  nonIndexed.forEach((g) => { pos.set(g.attributes.position.array as Float32Array, o * 3); nor.set(g.attributes.normal.array as Float32Array, o * 3); o += g.attributes.position.count; });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

function Wheel({ x, z, r, side }: { x: number; z: number; r: number; side: 1 | -1 }) {
  return (
    <group position={[x, r, z]} rotation={[0, side === 1 ? Math.PI / 2 : -Math.PI / 2, 0]}>
      <mesh material={rubber} castShadow rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[r, r, 0.24, 32]} /></mesh>
      <mesh material={alloy} position={[0, 0, 0.115]} scale={r * 1.16} geometry={rimGeometry()} castShadow />
      <mesh material={darkTrim} position={[0, 0, 0.09]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[r * 0.66, r * 0.66, 0.02, 28]} /></mesh>
      <mesh material={caliper} position={[0.12, 0.06, 0.07]}><boxGeometry args={[0.1, 0.2, 0.05]} /></mesh>
    </group>
  );
}

/** Ombre douce sous la voiture (ancre visuellement le véhicule au sol). */
let blobTex: THREE.Texture | null = null;
function blob() {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.75)'); g.addColorStop(0.55, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  blobTex = new THREE.CanvasTexture(c);
  return blobTex;
}

export function Car({ body, color, on, position, rotationY = 0 }: { body: CarBody; color: string; on: boolean; position: [number, number, number]; rotationY?: number }) {
  const geo = geoOf(body);
  const { s } = geo;
  const c = CAR_COLORS.find((x) => x.id === color) ?? CAR_COLORS[2];
  const paint = useMemo(() => new THREE.MeshPhysicalMaterial({ color: c.hex, metalness: c.metal, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.25 }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const head = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f4f7fb', emissive: '#dfeaff', emissiveIntensity: 0.15, toneMapped: false, roughness: 0.1 }), []);
  const tail = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5a0b0b', emissive: '#ff1a1a', emissiveIntensity: 0.25, toneMapped: false, roughness: 0.2 }), []);
  const beam = useRef<THREE.SpotLight>(null);
  const beamTarget = useMemo(() => new THREE.Object3D(), []);
  const glow = useRef(0);

  // couleur : transition douce, visible immédiatement
  const target = useMemo(() => new THREE.Color(c.hex), [c.hex]);
  useEffect(() => { paint.metalness = c.metal; }, [paint, c.metal]);
  useEffect(() => () => { paint.dispose(); head.dispose(); tail.dispose(); }, [paint, head, tail]);

  useFrame((_, dt) => {
    if (!paint.color.equals(target)) paint.color.lerp(target, Math.min(1, dt * 6));
    const want = on ? 1 : 0;
    if (Math.abs(glow.current - want) > 0.001) {
      glow.current = THREE.MathUtils.damp(glow.current, want, 4, dt);
      head.emissiveIntensity = 0.15 + glow.current * 5;
      tail.emissiveIntensity = 0.25 + glow.current * 3.5;
      if (beam.current) beam.current.intensity = glow.current * 60;
    }
  });

  const hw = s.W / 2;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <planeGeometry args={[s.W * 1.5, s.L * 1.25]} />
        <meshBasicMaterial map={blob()} transparent depthWrite={false} />
      </mesh>
      <mesh geometry={geo.bodyGeo} material={paint} castShadow receiveShadow />
      {/* vitrages */}
      <mesh geometry={geo.sideGlass} material={glass} position={[hw + 0.012, 0, 0]} />
      <mesh geometry={geo.sideGlass} material={glass} position={[-hw - 0.012, 0, 0]} />
      <mesh material={darkTrim} position={[0, (s.belt + s.H) / 2, geo.pillarZ]}><boxGeometry args={[s.W + 0.03, s.H - s.belt - 0.1, 0.07]} /></mesh>
      <mesh material={glass} position={[0, geo.ws.y + 0.02, geo.ws.z + 0.02]} rotation={[-(Math.PI / 2 - geo.ws.ang), 0, 0]}><planeGeometry args={[s.W - 0.22, geo.ws.len * 0.96]} /></mesh>
      <mesh material={glass} position={[0, geo.rw.y + 0.02, geo.rw.z - 0.02]} rotation={[Math.PI / 2 - geo.rw.ang, Math.PI, 0]}><planeGeometry args={[s.W - 0.3, geo.rw.len * 0.92]} /></mesh>
      {/* optiques */}
      {[-1, 1].map((k) => (
        <group key={k}>
          <mesh material={head} position={[k * (hw - 0.28), s.nose - 0.08, s.L / 2 - 0.05]}><boxGeometry args={[0.42, 0.07, 0.06]} /></mesh>
          <mesh material={darkTrim} position={[k * (hw + 0.02), s.belt + 0.02, s.L / 2 - s.L * (1 - s.cowl) + 0.08]}><boxGeometry args={[0.12, 0.1, 0.18]} /></mesh>
        </group>
      ))}
      <mesh material={tail} position={[0, s.rearTop - 0.12, -s.L / 2 + 0.04]}><boxGeometry args={[s.W - 0.2, 0.06, 0.05]} /></mesh>
      {/* calandre, plaques, poignées */}
      <mesh material={darkTrim} position={[0, s.clear + 0.3, s.L / 2 + 0.03]}><boxGeometry args={[s.W * 0.5, 0.18, 0.04]} /></mesh>
      <mesh material={plate} position={[0, s.clear + 0.22, s.L / 2 + 0.06]}><boxGeometry args={[0.52, 0.11, 0.01]} /></mesh>
      <mesh material={plate} position={[0, s.rearTop - 0.36, -s.L / 2 - 0.02]}><boxGeometry args={[0.52, 0.11, 0.01]} /></mesh>
      {[-1, 1].map((k) => [0.12, -0.55].map((dz) => <mesh key={k + ':' + dz} material={chrome} position={[k * (hw + 0.075), s.belt - 0.12, dz]}><boxGeometry args={[0.02, 0.025, 0.16]} /></mesh>))}
      {/* roues */}
      {([[hw - 0.12, geo.frontAx], [hw - 0.12, geo.rearAx]] as const).flatMap(([x, z]) => [
        <Wheel key={`r${z}`} x={x} z={z} r={s.r} side={1} />, <Wheel key={`l${z}`} x={-x} z={z} r={s.r} side={-1} />,
      ])}
      {/* faisceau des phares quand la voiture « s'allume » */}
      <primitive object={beamTarget} position={[0, 0, s.L / 2 + 8]} />
      <spotLight ref={beam} position={[0, s.nose, s.L / 2]} target={beamTarget} angle={0.5} penumbra={0.7} distance={18} intensity={0} color="#e8f0ff" />
    </group>
  );
}
