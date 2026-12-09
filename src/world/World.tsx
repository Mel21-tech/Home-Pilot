import { memo, Suspense, useEffect, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette, SMAA } from '@react-three/postprocessing';
import * as THREE from 'three';
import { ZONES, type ZoneDef } from '../config/zones';
import { Villa } from '../three/Villa';
import { Zone, MotionCtx } from '../three/Zone';
import { PoolZone, GardenZone, Landscape } from '../three/zones/Exterior';
import { OfficeZone, LivingZone, KitchenZone, EntranceZone, BedroomZone } from '../three/zones/Interior';
import { GarageZone } from '../three/zones/Garage';
import { Atmosphere, usePhase, type Ambiance } from './Atmosphere';
import { Director } from './Director';
import { Street } from './Street';
import { Car, type CarBody } from './Car';
import { SurfaceProjector } from './surfaces';
import { BeaconProjector } from './beacons';
import { useWorld } from './store';

/* =====================================================================
 * Le monde 3D unique de Home Pilot. Il reste monté pendant toute la
 * session : revenir dans une pièce déjà vue est instantané. Quand une
 * page classique est affichée, le rendu est suspendu (0 calcul).
 * ===================================================================== */

export interface WorldProps {
  onOpen: (z: ZoneDef) => void;
  motion: 'full' | 'reduced' | 'off';
  quality: 'auto' | 'high' | 'low';
  ambiance: Ambiance;
  car: { body: CarBody; color: string };
}

const CONTENT: Record<string, () => React.ReactNode> = {
  pool: () => <PoolZone />, garden: () => <GardenZone />, office: () => <OfficeZone />, living: () => <LivingZone />,
  kitchen: () => <KitchenZone />, entrance: () => <EntranceZone />, bedroom: () => <BedroomZone />, garage: () => <GarageZone />,
};

export default memo(World);
function World({ onOpen, motion, quality, ambiance, car }: WorldProps) {
  const coarse = typeof window !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const small = typeof window !== 'undefined' && Math.min(innerWidth, innerHeight) < 600;
  const low = quality === 'low' || (quality === 'auto' && (coarse || small));
  const [dpr, setDpr] = useState(low ? 1.25 : Math.min(2, devicePixelRatio || 1));
  const [fx, setFx] = useState(!low);
  const motionFactor = motion === 'off' ? 0 : motion === 'reduced' ? 0.35 : 1;
  const phase = usePhase(ambiance);
  const view = useWorld((s) => s.view);
  const offscreen = useWorld((s) => s.offscreen);
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => { const f = () => setHidden(document.hidden); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const paused = view === 'away' || hidden || offscreen;

  return (
    <Canvas
      frameloop={paused ? 'never' : 'always'}
      shadows={low ? 'basic' : 'soft'}
      dpr={dpr}
      gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, stencil: false }}
      camera={{ fov: 45, near: 0.1, far: 900, position: [-7.5, 1.7, 30] }}
      onCreated={() => requestAnimationFrame(() => useWorld.getState().set({ ready: true }))}
      style={{ touchAction: coarse ? 'pan-y' : 'none' }}
    >
      <PerformanceMonitor
        onDecline={() => { setDpr((d) => Math.max(0.85, d - 0.25)); if (dpr <= 1.25) setFx(false); }}
        onIncline={() => setDpr((d) => Math.min(low ? 1.5 : 2, d + 0.25))}
        flipflops={4}
      />
      <MotionCtx.Provider value={motionFactor}>
        <Atmosphere phase={phase} low={low} fogNear={70} fogFar={240} />
        <ShadowPolicy low={low} />
        <Suspense fallback={null}>
          <Villa />
          <Landscape />
          <Street phase={phase} />
          {ZONES.map((z) => (
            <Zone key={z.id} def={z} onOpen={onOpen}>{CONTENT[z.id]()}</Zone>
          ))}
          <Car body={car.body} color={car.color} on={view === 'car'} position={[-12.3, 0.03, 10.2]} rotationY={Math.PI - 0.12} />
        </Suspense>
        <Director reduced={motionFactor === 0} />
        <SurfaceProjector />
        <BeaconProjector />
        {fx ? (
          <EffectComposer multisampling={0} enableNormalPass={false}>
            <SMAA />
            <Bloom mipmapBlur intensity={phase === 'night' ? 0.8 : 0.45} luminanceThreshold={phase === 'night' ? 0.85 : 1.1} luminanceSmoothing={0.2} />
            <Vignette offset={0.3} darkness={0.55} />
          </EffectComposer>
        ) : null}
      </MotionCtx.Provider>
    </Canvas>
  );
}

/** Ombres : mises à jour en continu seulement quand c'est utile (moins de calculs). */
function ShadowPolicy({ low }: { low: boolean }) {
  const gl = useThree((s) => s.gl);
  const acc = useState({ t: 0 })[0];
  useEffect(() => { gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = true; }, [gl]);
  useFrame((_, dt) => {
    acc.t += dt;
    const { moving, view } = useWorld.getState();
    // les objets animés (porte, ballons, chaise) bougent surtout pendant les déplacements
    const every = low ? 0.5 : moving || view === 'intro' ? 0.1 : 0.25;
    if (acc.t >= every) { acc.t = 0; gl.shadowMap.needsUpdate = true; }
  });
  return null;
}
