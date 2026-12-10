import { useEffect, useMemo, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Environment, Lightformer, Sky, Stars } from '@react-three/drei';
import * as THREE from 'three';

/* Lumière naturelle qui suit l'heure réelle : jour, heure dorée, nuit.
 * L'ambiance peut aussi être forcée dans les réglages. */

export type Ambiance = 'auto' | 'day' | 'golden' | 'night';
export type Phase = 'day' | 'golden' | 'night';

/** Facteur global des lumières intérieures (lampes, cheminée…) selon l'ambiance. */
export const LIGHT = { k: 1 };

export function phaseOf(a: Ambiance, d = new Date()): Phase {
  if (a !== 'auto') return a;
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 7.5 && h < 17.5) return 'day';
  if ((h >= 17.5 && h < 20.5) || (h >= 6 && h < 7.5)) return 'golden';
  return 'night';
}

interface Look {
  sun: THREE.Vector3; sunColor: string; sunI: number;
  hemiSky: string; hemiGround: string; hemiI: number;
  fog: string; exposure: number; interior: number; bg: string;
}
const LOOKS: Record<Phase, Look> = {
  day: { sun: new THREE.Vector3(-26, 34, 22), sunColor: '#fff3e2', sunI: 2.7, hemiSky: '#cfe2ff', hemiGround: '#6b5a45', hemiI: 0.85, fog: '#cdd9e6', exposure: 0.92, interior: 0.3, bg: '#b9cbe0' },
  golden: { sun: new THREE.Vector3(-42, 9, 14), sunColor: '#ffb06a', sunI: 2.3, hemiSky: '#a9b9da', hemiGround: '#4a372a', hemiI: 0.6, fog: '#d9b48f', exposure: 0.98, interior: 0.75, bg: '#e2b48a' },
  night: { sun: new THREE.Vector3(-22, 30, 18), sunColor: '#b9cdf5', sunI: 1.15, hemiSky: '#4a6bb0', hemiGround: '#0b0d12', hemiI: 0.5, fog: '#070b16', exposure: 1.05, interior: 1, bg: '#05070d' },
};

export function usePhase(ambiance: Ambiance) {
  const [phase, setPhase] = useState<Phase>(() => phaseOf(ambiance));
  useEffect(() => {
    setPhase(phaseOf(ambiance));
    const t = setInterval(() => setPhase(phaseOf(ambiance)), 60_000);
    return () => clearInterval(t);
  }, [ambiance]);
  return phase;
}

export function Atmosphere({ phase, low, fogNear, fogFar }: { phase: Phase; low: boolean; fogNear: number; fogFar: number }) {
  const look = LOOKS[phase];
  const gl = useThree((s) => s.gl);
  LIGHT.k = look.interior;
  useEffect(() => { gl.toneMappingExposure = look.exposure; }, [gl, look.exposure]);
  const sunDir = useMemo(() => look.sun.clone().normalize(), [look]);

  return (
    <>
      <color attach="background" args={[look.bg]} />
      <fog attach="fog" args={[look.fog, fogNear, fogFar]} />
      {phase === 'night' ? <>
        <NightDome />
        <Stars radius={120} depth={40} count={low ? 1200 : 2600} factor={3} saturation={0} fade speed={0.3} />
      </> : (
        <Sky distance={400} sunPosition={sunDir.clone().multiplyScalar(100)} turbidity={phase === 'golden' ? 7 : 4.5} rayleigh={phase === 'golden' ? 2.4 : 1.1} mieCoefficient={0.006} mieDirectionalG={0.86} />
      )}
      <hemisphereLight args={[look.hemiSky, look.hemiGround, look.hemiI]} />
      <directionalLight
        position={look.sun} intensity={look.sunI} color={look.sunColor} castShadow
        shadow-mapSize={low ? [1024, 1024] : [2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.035}
        shadow-camera-left={-30} shadow-camera-right={30} shadow-camera-top={28} shadow-camera-bottom={-26} shadow-camera-far={120}
      />
      {/* reflets réalistes (carrosserie, verre, marbre) : environnement généré à partir du ciel */}
      <Environment key={phase} resolution={low ? 64 : 128} frames={1}>
        {phase === 'night' ? <>
          <Lightformer form="rect" intensity={1.2} color="#8fb8ff" position={[0, 8, -20]} scale={[40, 6, 1]} />
          <Lightformer form="ring" intensity={1.5} color="#ffffff" position={[-15, 15, 15]} scale={4} />
        </> : <>
          <Sky distance={400} sunPosition={sunDir.clone().multiplyScalar(100)} turbidity={phase === 'golden' ? 7 : 4.5} rayleigh={phase === 'golden' ? 2.4 : 1.1} />
          <Lightformer form="rect" intensity={phase === 'golden' ? 2 : 1.2} color={look.sunColor} position={sunDir.clone().multiplyScalar(30).toArray()} scale={[12, 12, 1]} target={[0, 0, 0]} />
        </>}
        <Lightformer form="rect" intensity={0.6} color="#e2c497" position={[20, 4, 10]} scale={[10, 4, 1]} rotation-y={-Math.PI / 2} />
      </Environment>
    </>
  );
}

function NightDome() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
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
