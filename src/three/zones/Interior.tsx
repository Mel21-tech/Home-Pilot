import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mats, screenTexture } from '../materials';
import { Bx, B, Cyl, RB } from '../prims';
import { useZoneHover, useMotion } from '../Zone';
import { F, H } from '../Villa';
import { Fire } from '../../world/Fire';
import { useWorld } from '../../world/store';
import { LIGHT } from '../../world/Atmosphere';

const y0 = F + 0.01; // niveau du sol intérieur

function Rug({ p, s, color }: { p: [number, number]; s: [number, number]; color: string }) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 1 }), [color]);
  return <Bx x={[p[0] - s[0] / 2, p[0] + s[0] / 2]} y={[y0, y0 + 0.015]} z={[p[1] - s[1] / 2, p[1] + s[1] / 2]} m={mat} cast={false} />;
}
function Plant({ p, s = 1 }: { p: [number, number, number]; s?: number }) {
  const m = mats();
  return (
    <group position={p} scale={s}>
      <Cyl p={[0, 0.25, 0]} r={[0.22, 0.17]} h={0.5} m={m.black} />
      {[[0, 0.85, 0, 0.32], [0.15, 1.15, 0.05, 0.24], [-0.12, 1.05, -0.08, 0.22]].map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]} material={m.leaf} castShadow><icosahedronGeometry args={[r, 1]} /></mesh>
      ))}
    </group>
  );
}

/* =========================== BUREAU =========================== */
export function OfficeZone() {
  const m = mats();
  const hover = useZoneHover();
  const motion = useMotion();
  const chair = useRef<THREE.Group>(null);
  const screen = useRef<THREE.MeshStandardMaterial>(null);
  const lamp = useRef<THREE.PointLight>(null);
  const globe = useRef<THREE.Mesh>(null);
  const strip = useRef<THREE.MeshStandardMaterial>(null);
  const tex = useMemo(() => screenTexture(), []);

  useFrame(({ clock }, dt) => {
    const h = hover.current, t = clock.elapsedTime * motion;
    const seated = useWorld.getState().view === 'office';
    if (chair.current) { chair.current.rotation.y = Math.PI + (seated ? 0 : Math.sin(t * 0.4) * 0.04 + h * 0.55); chair.current.position.z = THREE.MathUtils.damp(chair.current.position.z, seated ? -1.75 : -2.2, 3, dt); }
    if (screen.current) screen.current.emissiveIntensity = 0.08 + h * 1.4;
    if (lamp.current) lamp.current.intensity = (4 + h * 8) * LIGHT.k;
    if (globe.current) globe.current.rotation.y += dt * (0.2 + h * 2.5) * motion;
    if (strip.current) strip.current.emissiveIntensity = 0.6 + h * 2.6;
  });

  return (
    <group>
      <Rug p={[-3.5, -1.6]} s={[3.2, 2.6]} color="#2d3240" />
      {/* bureau en noyer, plateau suspendu */}
      <B p={[-3.5, y0 + 0.74, -3.2]} s={[2.2, 0.05, 0.85]} m={m.woodDark} />
      <B p={[-4.55, y0 + 0.37, -3.2]} s={[0.06, 0.74, 0.8]} m={m.frame} />
      <B p={[-2.45, y0 + 0.37, -3.2]} s={[0.06, 0.74, 0.8]} m={m.frame} />
      <B p={[-2.9, y0 + 0.6, -3.2]} s={[0.8, 0.22, 0.7]} m={m.woodDark} />
      {/* écran */}
      <group position={[-3.5, y0 + 0.77, -3.45]}>
        <B p={[0, 0.02, 0]} s={[0.3, 0.02, 0.2]} m={m.frame} />
        <B p={[0, 0.2, -0.04]} s={[0.04, 0.38, 0.04]} m={m.frame} />
        <B p={[0, 0.48, 0]} s={[1.04, 0.6, 0.04]} m={m.black} />
        <mesh position={[0, 0.48, 0.022]}>
          <planeGeometry args={[0.98, 0.54]} />
          <meshStandardMaterial ref={screen} map={tex} emissiveMap={tex} emissive="#ffffff" emissiveIntensity={0.08} toneMapped={false} />
        </mesh>
      </group>
      {/* clavier, carnet, lampe de bureau */}
      <B p={[-3.5, y0 + 0.78, -2.95]} s={[0.45, 0.015, 0.14]} m={m.white} />
      <B p={[-2.7, y0 + 0.78, -2.95]} s={[0.22, 0.02, 0.3]} m={m.fabricDark} />
      <group position={[-4.3, y0 + 0.77, -3.4]}>
        <Cyl p={[0, 0.01, 0]} r={0.08} h={0.02} m={m.brass} />
        <Cyl p={[0.05, 0.22, 0]} r={0.01} h={0.45} m={m.brass} rot={[0, 0, -0.2]} />
        <Cyl p={[0.12, 0.44, 0]} r={[0.03, 0.08]} h={0.12} m={m.brass} />
      </group>
      <pointLight ref={lamp} position={[-3.6, y0 + 1.6, -2.4]} color="#ffcf8f" intensity={4} distance={6} decay={1.5} />
      {/* globe décoratif */}
      <mesh ref={globe} position={[-2.75, y0 + 1.1, -3.3]} castShadow>
        <sphereGeometry args={[0.13, 24, 16]} />
        <meshStandardMaterial color="#c99a5b" metalness={0.8} roughness={0.25} wireframe />
      </mesh>
      {/* chaise ergonomique (pivote) */}
      <group ref={chair} position={[-3.5, y0, -2.2]} rotation={[0, Math.PI, 0]}>
        {[0, 1, 2, 3, 4].map((i) => (
          <B key={i} p={[Math.cos((i / 5) * Math.PI * 2) * 0.22, 0.04, Math.sin((i / 5) * Math.PI * 2) * 0.22]} s={[0.36, 0.03, 0.05]} r={[0, -(i / 5) * Math.PI * 2, 0]} m={m.frame} />
        ))}
        <Cyl p={[0, 0.25, 0]} r={0.03} h={0.42} m={m.frame} />
        <RB p={[0, 0.5, 0]} s={[0.52, 0.09, 0.5]} m={m.fabricDark} r={0.04} />
        <RB p={[0, 0.88, 0.24]} s={[0.48, 0.62, 0.07]} m={m.fabricDark} r={0.04} rot={[-0.12, 0, 0]} />
        {[-0.28, 0.28].map((x, i) => <B key={i} p={[x, 0.66, 0.02]} s={[0.05, 0.04, 0.34]} m={m.frame} />)}
      </group>
      {/* pouf */}
      <mesh position={[-1.9, y0 + 0.2, -1.2]} castShadow material={m.fabric}><cylinderGeometry args={[0.3, 0.3, 0.4, 24]} /></mesh>
      {/* étagères murales + objets */}
      <group position={[-5.88, y0, -2]}>
        {[0.5, 1.1, 1.7, 2.3].map((y, i) => (
          <group key={i}>
            <B p={[0.16, y, 0]} s={[0.32, 0.04, 2.4]} m={m.woodDark} />
            {[-0.9, -0.55, -0.3, 0.2, 0.6].map((z, k) => (
              (k + i) % 3 !== 0 && <B key={k} p={[0.16, y + 0.14, z]} s={[0.22, 0.24 + ((k * 7 + i) % 3) * 0.03, 0.06 + (k % 2) * 0.04]} m={(k + i) % 2 ? m.fabric : m.fabricDark} />
            ))}
          </group>
        ))}
        <B p={[0.04, 1.4, 0]} s={[0.04, 2.6, 2.4]} m={m.wood} />
      </group>
      {/* bandeau lumineux d'ambiance */}
      <mesh position={[-3.5, F + H - 0.25, -4.95]}>
        <boxGeometry args={[4.6, 0.03, 0.03]} />
        <meshStandardMaterial ref={strip} color="#ffd9a0" emissive="#ffbf6e" emissiveIntensity={0.6} toneMapped={false} />
      </mesh>
      <Plant p={[-1.6, y0, -4.4]} s={1.3} />
    </group>
  );
}

/* =========================== SALON =========================== */
export function LivingZone() {
  const m = mats();
  const hover = useZoneHover();
  const motion = useMotion();
  const ambient = useRef<THREE.MeshStandardMaterial>(null);
  const goldCushion = useMemo(() => new THREE.MeshStandardMaterial({ color: '#c99a5b', roughness: 0.8 }), []);

  useFrame(({ clock }) => {
    const h = hover.current; void clock; void motion;
    if (ambient.current) ambient.current.emissiveIntensity = 0.8 + h * 2.2;
  });

  return (
    <group>
      <Rug p={[2.2, -2]} s={[3.8, 3]} color="#3a3229" />
      {/* cheminée design encastrée : foyer en acier, vrai feu animé */}
      <Bx x={[-0.6, -0.32]} y={[F, F + 0.95]} z={[-3.15, -1.05]} m={m.black} />
      <Bx x={[-0.33, -0.31]} y={[F + 0.22, F + 0.9]} z={[-3.0, -1.2]} m={m.glass} cast={false} />
      <Bx x={[-0.62, -0.28]} y={[F + 0.9, F + 0.96]} z={[-3.2, -1.0]} m={m.stoneLight} />
      <Fire position={[-0.5, F + 0.24, -2.1]} rotationY={Math.PI / 2} width={1.55} />
      {/* cadre où s'affiche le calendrier commun (widget intégré) */}
      <B p={[-0.6, 2.12, -2.1]} s={[0.04, 1.37, 2.38]} m={m.frame} />
      {/* canapé d'angle */}
      <group position={[3.6, y0, -2.1]}>
        <RB p={[0, 0.22, 0]} s={[1.0, 0.44, 3.0]} m={m.fabric} r={0.08} />
        <RB p={[0.4, 0.62, 0]} s={[0.22, 0.5, 3.0]} m={m.fabric} r={0.08} />
        <RB p={[-0.4, 0.22, 1.85]} s={[1.8, 0.44, 0.9]} m={m.fabric} r={0.08} />
        <RB p={[-0.4, 0.62, 2.22]} s={[1.8, 0.5, 0.2]} m={m.fabric} r={0.08} />
        {[-0.9, 0, 0.9].map((z, i) => <RB key={i} p={[-0.05, 0.52, z]} s={[0.8, 0.14, 0.82]} m={m.fabric} r={0.06} />)}
        <RB p={[0.18, 0.72, -0.6]} s={[0.14, 0.38, 0.38]} m={m.fabricDark} r={0.06} rot={[0, 0, -0.3]} />
        <RB p={[0.18, 0.72, 0.7]} s={[0.14, 0.38, 0.38]} m={goldCushion} r={0.06} rot={[0, 0, -0.3]} />
      </group>
      {/* table basse marbre */}
      <Cyl p={[1.6, y0 + 0.36, -2.1]} r={0.6} h={0.05} m={m.marble} seg={40} />
      <Cyl p={[1.6, y0 + 0.17, -2.1]} r={0.4} h={0.34} m={m.woodDark} seg={32} />
      <B p={[1.5, y0 + 0.42, -2.0]} s={[0.3, 0.05, 0.22]} m={m.fabricDark} />
      <Cyl p={[1.8, y0 + 0.48, -2.3]} r={0.07} h={0.18} m={m.brass} />
      {/* lampadaire arc */}
      <group position={[4.8, y0, -4.4]}>
        <Cyl p={[0, 0.03, 0]} r={0.2} h={0.06} m={m.marble} />
        <mesh position={[-0.9, 1.1, 0.5]} material={m.brass}>
          <torusGeometry args={[1.0, 0.015, 8, 32, Math.PI * 0.75]} />
        </mesh>
        <mesh position={[-1.75, 1.85, 0.95]} material={m.warmLight}><sphereGeometry args={[0.14, 20, 12]} /></mesh>
      </group>
      {/* fauteuil */}
      <group position={[1.4, y0, 0.8]} rotation={[0, Math.PI * 0.85, 0]}>
        <RB p={[0, 0.25, 0]} s={[0.8, 0.4, 0.8]} m={m.fabricDark} r={0.12} />
        <RB p={[0, 0.6, 0.32]} s={[0.8, 0.5, 0.16]} m={m.fabricDark} r={0.08} />
      </group>
      {/* gorge lumineuse */}
      <mesh position={[2.5, F + H - 0.2, -4.94]}>
        <boxGeometry args={[6.4, 0.03, 0.03]} />
        <meshStandardMaterial ref={ambient} color="#ffd9a0" emissive="#ffbf6e" emissiveIntensity={0.8} toneMapped={false} />
      </mesh>
      <Plant p={[5.4, y0, 1.6]} s={1.6} />
    </group>
  );
}

/* =========================== CUISINE =========================== */
export function KitchenZone() {
  const m = mats();
  const hover = useZoneHover();
  const motion = useMotion();
  const pend = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const bulbs = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffd9a0', emissive: '#ffbf6e', emissiveIntensity: 1.5, toneMapped: false }), []);

  useFrame(({ clock }) => {
    const h = hover.current, t = clock.elapsedTime * motion;
    pend.current?.children.forEach((p, i) => { p.rotation.z = Math.sin(t * 1.4 + i) * 0.04 * h; });
    bulbs.emissiveIntensity = 1.5 + h * 3;
    if (light.current) light.current.intensity = (4 + h * 8) * LIGHT.k;
  });

  return (
    <group>
      {/* linéaire du fond */}
      <B p={[8.4, y0 + 0.45, -4.65]} s={[4.4, 0.9, 0.65]} m={m.woodDark} />
      <B p={[8.4, y0 + 0.92, -4.65]} s={[4.44, 0.04, 0.68]} m={m.marble} />
      <B p={[8.4, y0 + 1.27, -4.98]} s={[4.4, 0.66, 0.02]} m={m.marble} />
      {/* meubles hauts : chaque porte porte un widget (catégories, à faire, terminées) */}
      <B p={[8.4, 2.05, -4.79]} s={[3.5, 0.84, 0.38]} m={m.woodDark} />
      <B p={[8.4, 2.68, -4.79]} s={[3.5, 0.42, 0.38]} m={m.woodDark} />
      {[7.3, 8.4, 9.5].map((x) => <B key={x} p={[x, 2.05, -4.595]} s={[1.02, 0.82, 0.02]} m={m.woodLight} />)}
      {[7.3, 8.4, 9.5].map((x) => <B key={'h' + x} p={[x, 1.6, -4.57]} s={[0.5, 0.012, 0.02]} m={m.brass} />)}
      <B p={[8.4, 1.63, -4.7]} s={[3.4, 0.015, 0.2]} m={m.warmLight} cast={false} />
      <B p={[7.6, y0 + 0.95, -4.6]} s={[0.6, 0.02, 0.4]} m={m.black} />
      <Cyl p={[9.4, y0 + 1.1, -4.85]} r={0.02} h={0.35} m={m.brass} />
      {/* colonnes (frigo, four) */}
      <B p={[10.6, y0 + 1.25, -3.4]} s={[0.7, 2.5, 1.6]} m={m.woodDark} />
      <B p={[10.24, y0 + 1.25, -3.4]} s={[0.02, 2.3, 0.02]} m={m.brass} />
      <B p={[10.24, y0 + 1.1, -2.85]} s={[0.02, 0.5, 0.5]} m={m.black} />
      {/* îlot central */}
      <B p={[8.3, y0 + 0.45, -1.6]} s={[2.6, 0.9, 1.0]} m={m.woodDark} />
      <B p={[8.3, y0 + 0.93, -1.5]} s={[2.9, 0.06, 1.25]} m={m.marble} />
      {[7.5, 8.3, 9.1].map((x, i) => (
        <group key={i} position={[x, y0, -0.55]}>
          <Cyl p={[0, 0.65, 0]} r={0.19} h={0.06} m={m.fabricDark} />
          <Cyl p={[0, 0.32, 0]} r={0.02} h={0.64} m={m.brass} />
          <mesh position={[0, 0.3, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.brass}><torusGeometry args={[0.15, 0.01, 6, 20]} /></mesh>
        </group>
      ))}
      {/* corbeille de fruits */}
      <Cyl p={[8.6, y0 + 1.0, -1.6]} r={[0.2, 0.14]} h={0.1} m={m.white} />
      {['#e07a5f', '#e9c46a', '#81b29a'].map((c, i) => (
        <mesh key={i} position={[8.52 + i * 0.09, y0 + 1.1, -1.6 + (i % 2) * 0.06]}><sphereGeometry args={[0.06, 12, 8]} /><meshStandardMaterial color={c} roughness={0.5} /></mesh>
      ))}
      {/* suspensions */}
      <group ref={pend}>
        {[7.6, 8.3, 9.0].map((x, i) => (
          <group key={i} position={[x, F + H, -1.55]}>
            <Cyl p={[0, -0.45, 0]} r={0.005} h={0.9} m={m.black} />
            <mesh position={[0, -0.95, 0]} material={m.brass}><sphereGeometry args={[0.13, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
            <mesh position={[0, -0.98, 0]} material={bulbs}><sphereGeometry args={[0.05, 12, 8]} /></mesh>
          </group>
        ))}
      </group>
      <pointLight ref={light} position={[8.3, F + 2.0, -1.5]} color="#ffcf8f" intensity={4} distance={7} decay={1.5} />
      <Plant p={[6.6, y0, 2.2]} s={1.1} />
    </group>
  );
}

/* =========================== ENTRÉE =========================== */
export function EntranceZone() {
  const m = mats();
  const hover = useZoneHover();
  const door = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const halo = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(() => {
    const h = hover.current;
    if (door.current) door.current.rotation.y = Math.max(h, useWorld.getState().door) * 1.25;
    if (light.current) light.current.intensity = (3 + h * 7) * LIGHT.k;
    if (halo.current) halo.current.emissiveIntensity = 1 + h * 3;
  });
  const steps = Array.from({ length: 13 }, (_, i) => i);
  return (
    <group>
      {/* porte pivot en bois */}
      <group ref={door} position={[-8.25, F, 3]}>
        <B p={[0.78, 1.3, 0]} s={[1.5, 2.58, 0.08]} m={m.woodDark} />
        <B p={[1.35, 1.2, 0.08]} s={[0.03, 0.9, 0.04]} m={m.brass} />
      </group>
      {/* escalier suspendu vers la chambre */}
      {steps.map((i) => (
        <B key={i} p={[-8.45, F + 0.26 * (i + 1), 1.8 - i * 0.42]} s={[0.9, 0.06, 0.38]} m={m.wood} />
      ))}
      {/* console, miroir rond, lampe */}
      <B p={[-6.35, y0 + 0.8, -3.6]} s={[0.4, 0.05, 1.6]} m={m.woodDark} />
      <B p={[-6.35, y0 + 0.4, -3.6]} s={[0.04, 0.8, 1.4]} m={m.brass} />
      <mesh position={[-6.13, y0 + 1.75, -3.6]} rotation={[0, -Math.PI / 2, 0]}>
        <circleGeometry args={[0.55, 40]} />
        <meshStandardMaterial color="#b8c4d6" metalness={1} roughness={0.05} />
      </mesh>
      <mesh position={[-6.12, y0 + 1.75, -3.6]} rotation={[0, -Math.PI / 2, 0]}>
        <ringGeometry args={[0.55, 0.6, 40]} />
        <meshStandardMaterial ref={halo} color="#ffd9a0" emissive="#ffbf6e" emissiveIntensity={1} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      <Cyl p={[-6.35, y0 + 1.0, -3.0]} r={[0.05, 0.1]} h={0.35} m={m.marble} />
      <Plant p={[-6.5, y0, 2.3]} s={1.3} />
      <pointLight ref={light} position={[-7.4, F + 2.4, 1]} color="#ffd59a" intensity={3} distance={6} decay={1.5} />
    </group>
  );
}

/* =========================== CHAMBRE (étage) =========================== */
export function BedroomZone() {
  const m = mats();
  const hover = useZoneHover();
  const motion = useMotion();
  const fy = F + H + 0.31;
  const lamps = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffe0b0', emissive: '#ffbf6e', emissiveIntensity: 1, toneMapped: false }), []);
  const light = useRef<THREE.PointLight>(null);
  const curtain = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const h = hover.current, t = clock.elapsedTime * motion;
    lamps.emissiveIntensity = 1 + h * 3;
    if (light.current) light.current.intensity = (3 + h * 7) * LIGHT.k;
    if (curtain.current) curtain.current.rotation.y = Math.sin(t * 0.9) * 0.03 + h * 0.12;
  });
  return (
    <group>
      <Bx x={[-14.8, -10.2]} y={[fy, fy + 0.015]} z={[-3.5, 1.0]} m={useMemo(() => new THREE.MeshStandardMaterial({ color: '#d9d0c2', roughness: 1 }), [])} cast={false} />
      {/* lit */}
      <group position={[-12.5, fy, -3.6]}>
        <RB p={[0, 0.6, -1.4]} s={[2.4, 1.2, 0.14]} m={m.fabricDark} r={0.05} />
        <B p={[0, 0.18, 0]} s={[2.0, 0.3, 2.3]} m={m.woodDark} />
        <RB p={[0, 0.42, 0.05]} s={[1.9, 0.22, 2.15]} m={m.white} r={0.06} />
        <RB p={[0, 0.5, 0.55]} s={[1.92, 0.08, 1.2]} m={useMemo(() => new THREE.MeshStandardMaterial({ color: '#8c7a62', roughness: 1 }), [])} r={0.03} />
        {[-0.45, 0.45].map((x, i) => <RB key={i} p={[x, 0.62, -0.85]} s={[0.75, 0.16, 0.42]} m={m.fabric} r={0.06} />)}
      </group>
      {/* chevets + lampes */}
      {[-14.2, -10.8].map((x, i) => (
        <group key={i} position={[x, fy, -4.8]}>
          <B p={[0, 0.25, 0]} s={[0.5, 0.5, 0.45]} m={m.woodDark} />
          <Cyl p={[0, 0.62, 0]} r={0.03} h={0.25} m={m.brass} />
          <mesh position={[0, 0.82, 0]} material={lamps}><sphereGeometry args={[0.14, 20, 14]} /></mesh>
        </group>
      ))}
      <pointLight ref={light} position={[-12.5, fy + 1.6, -2.6]} color="#ffcf9a" intensity={3} distance={7} decay={1.5} />
      {/* dressing */}
      <B p={[-15.7, fy + 1.2, 0.2]} s={[0.55, 2.4, 3.2]} m={m.woodLight} />
      {[-1, 0, 1].map((k) => <B key={k} p={[-15.42, fy + 1.2, 0.2 + k * 1.05]} s={[0.02, 2.2, 0.01]} m={m.black} />)}
      {/* écran suspendu au-dessus du lit (support des widgets de la chambre) */}
      <B p={[-12.5, fy + 1.72, -1.655]} s={[1.7, 1.06, 0.05]} m={m.black} />
      {[-0.7, 0.7].map((x) => <Cyl key={x} p={[-12.5 + x, fy + 2.7, -1.655]} r={0.012} h={0.92} m={m.brass} />)}
      {/* banc + plaid */}
      <RB p={[-12.5, fy + 0.22, -1.0]} s={[1.6, 0.4, 0.45]} m={m.fabric} r={0.06} />
      {/* voilage */}
      <mesh ref={curtain} position={[-9.3, fy + 1.4, -2.6]} rotation={[0, 0, 0]}>
        <planeGeometry args={[0.02, 2.8]} />
        <meshStandardMaterial color="#f2ece2" transparent opacity={0.5} side={THREE.DoubleSide} />
      </mesh>
      <B p={[-9.35, fy + 1.4, -2.6]} s={[0.04, 2.7, 2.2]} m={useMemo(() => new THREE.MeshStandardMaterial({ color: '#f2ece2', transparent: true, opacity: 0.4, roughness: 1 }), [])} />
      <Plant p={[-10, fy, 3.2]} s={1.4} />
      <RB p={[-13.6, fy + 0.3, 2.6]} s={[0.7, 0.6, 0.7]} m={m.fabricDark} r={0.15} />
    </group>
  );
}
