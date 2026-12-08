import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Environment, Lightformer, Stars, AdaptiveDpr } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette, SMAA } from '@react-three/postprocessing';
import * as THREE from 'three';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import { ZONES, type ZoneDef } from '../config/zones';
import { Villa } from './Villa';
import { Zone, MotionCtx, LabelProjector } from './Zone';
import { PoolZone, GardenZone, Landscape } from './zones/Exterior';
import { OfficeZone, LivingZone, KitchenZone, EntranceZone, BedroomZone } from './zones/Interior';
import { GarageZone } from './zones/Garage';
import { useHouse } from './houseStore';

const TARGET_WIDE = new THREE.Vector3(-4.2, 1.2, 3.5);
const TARGET_TALL = new THREE.Vector3(-2.6, 1.2, 2.5);

const CONTENT: Record<string, (d: ZoneDef) => React.ReactNode> = {
  pool: () => <PoolZone />, garden: () => <GardenZone />, office: () => <OfficeZone />, living: () => <LivingZone />,
  kitchen: () => <KitchenZone />, entrance: () => <EntranceZone />, bedroom: () => <BedroomZone />,
  garage: (d) => <GarageZone modelUrl={d.modelUrl} />,
};

export interface HouseSceneProps {
  onOpen: (z: ZoneDef) => void;
  motion?: 'full' | 'reduced' | 'off';
  quality?: 'auto' | 'high' | 'low';
}

export default function HouseScene({ onOpen, motion = 'full', quality = 'auto' }: HouseSceneProps) {
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const low = quality === 'low' || (quality === 'auto' && coarse);
  const motionFactor = motion === 'off' ? 0 : motion === 'reduced' ? 0.35 : 1;
  const setActive = useHouse((s) => s.setActive);

  return (
    <Canvas
      shadows={!low ? 'soft' : true}
      dpr={low ? [1, 1.5] : [1, 2]}
      gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      camera={{ fov: 32, near: 0.5, far: 300, position: [30, 40, 70] }}
      onPointerMissed={() => setActive(null)}
      style={{ touchAction: coarse ? 'pan-y' : 'none' }}
    >
      <MotionCtx.Provider value={motionFactor}>
        <color attach="background" args={['#05070d']} />
        <SkyDome />
        <Stars radius={120} depth={40} count={low ? 1200 : 3000} factor={3} saturation={0} fade speed={motionFactor * 0.4} />
        <Lights low={low} />
        <Environment resolution={low ? 64 : 256} frames={1}>
          <Lightformer form="rect" intensity={1.2} color="#8fb8ff" position={[0, 8, -20]} scale={[40, 6, 1]} />
          <Lightformer form="rect" intensity={0.8} color="#e2c497" position={[20, 4, 10]} scale={[10, 4, 1]} rotation-y={-Math.PI / 2} />
          <Lightformer form="ring" intensity={1.5} color="#ffffff" position={[-15, 15, 15]} scale={4} />
        </Environment>
        <Suspense fallback={null}>
          <ParallaxGroup strength={motionFactor}>
            <Villa />
            <Landscape />
            {ZONES.map((z) => (
              <Zone key={z.id} def={z} onOpen={onOpen}>{CONTENT[z.id](z)}</Zone>
            ))}
          </ParallaxGroup>
        </Suspense>
        <LabelProjector />
        <CameraRig intro={motionFactor > 0} coarse={coarse} />
        {!low ? (
          <EffectComposer multisampling={0}>
            <SMAA />
            <Bloom mipmapBlur intensity={0.75} luminanceThreshold={0.85} luminanceSmoothing={0.2} />
            <Vignette offset={0.25} darkness={0.75} />
          </EffectComposer>
        ) : (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur intensity={0.6} luminanceThreshold={0.9} />
          </EffectComposer>
        )}
        <AdaptiveDpr pixelated={false} />
      </MotionCtx.Provider>
    </Canvas>
  );
}

function Lights({ low }: { low: boolean }) {
  return (
    <>
      <hemisphereLight args={['#4a6bb0', '#0b0d12', 0.55]} />
      <ambientLight intensity={0.12} color="#8fa6d6" />
      {/* clair de lune */}
      <directionalLight
        position={[-22, 30, 18]} intensity={1.3} color="#b9cdf5" castShadow
        shadow-mapSize={low ? [1024, 1024] : [2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.03}
        shadow-camera-left={-28} shadow-camera-right={28} shadow-camera-top={24} shadow-camera-bottom={-24} shadow-camera-far={90}
      />
      {/* contre-jour chaud (coucher de soleil discret) */}
      <directionalLight position={[25, 6, -20]} intensity={0.35} color="#e2a86a" />
    </>
  );
}

function SkyDome() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {},
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; void main(){
      float h = clamp(vP.y*0.5+0.5,0.0,1.0);
      vec3 top = vec3(0.012,0.02,0.05); vec3 mid = vec3(0.04,0.07,0.16); vec3 hor = vec3(0.09,0.10,0.17);
      vec3 c = mix(hor, mid, smoothstep(0.45,0.56,h)); c = mix(c, top, smoothstep(0.56,0.95,h));
      gl_FragColor = vec4(c,1.0);
      #include <colorspace_fragment>
    }`,
  }), []);
  return <mesh material={mat} scale={200}><sphereGeometry args={[1, 32, 16]} /></mesh>;
}

/** La maquette s'incline légèrement en suivant le pointeur (parallaxe). */
function ParallaxGroup({ children, strength }: { children: React.ReactNode; strength: number }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ pointer }, dt) => {
    if (!g.current) return;
    g.current.rotation.y = THREE.MathUtils.damp(g.current.rotation.y, pointer.x * 0.035 * strength, 3, dt);
    g.current.rotation.x = THREE.MathUtils.damp(g.current.rotation.x, -pointer.y * 0.015 * strength, 3, dt);
  });
  return <group ref={g}>{children}</group>;
}

/** Arrivée cinématique de la caméra puis contrôle libre mais borné. */
function CameraRig({ intro, coarse }: { intro: boolean; coarse: boolean }) {
  const { camera, size } = useThree();
  const controls = useRef<OrbitImpl>(null);
  const t = useRef(intro ? 0 : 1);
  const aspect = size.width / size.height;
  const tall = aspect < 0.8;
  const dist = tall ? 102 : aspect < 1.2 ? 60 : 44;
  const TARGET = tall ? TARGET_TALL : TARGET_WIDE;
  const end = useMemo(() => (tall ? new THREE.Vector3(0.12, 0.62, 0.78) : new THREE.Vector3(0.35, 0.52, 0.78)).normalize().multiplyScalar(dist).add(TARGET), [dist, tall, TARGET]);
  const start = useMemo(() => end.clone().add(new THREE.Vector3(30, 26, 40)), [end]);

  useEffect(() => { if (!intro) camera.position.copy(end); }, [intro, end, camera]);

  useFrame((_, dt) => {
    if (t.current < 1) {
      t.current = Math.min(1, t.current + dt / 3.2);
      const e = 1 - Math.pow(1 - t.current, 4);
      camera.position.lerpVectors(start, end, e);
      controls.current?.update();
    }
  });

  return (
    <>
    <fog attach="fog" args={['#070b16', dist * 1.0, dist * 2.6]} />
    <OrbitControls
      ref={controls} target={TARGET} enablePan={false} enableDamping dampingFactor={0.06}
      enableZoom={false} enableRotate={!coarse}
      minDistance={dist * 0.45} maxDistance={dist * 1.25}
      minPolarAngle={0.55} maxPolarAngle={1.2}
      minAzimuthAngle={-0.25} maxAzimuthAngle={1.05}
      rotateSpeed={coarse ? 0.5 : 0.4} zoomSpeed={0.6}
    />
    </>
  );
}
