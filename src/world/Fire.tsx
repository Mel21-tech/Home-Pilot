import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useWorld } from './store';
import { LIGHT } from './Atmosphere';

/* Vrai feu de cheminée : flammes en shader (bruit animé), braises qui montent,
 * lueur orangée et lumière vacillante. Ne s'anime que lorsque le salon
 * ou la vue d'ensemble est affiché. */

const flameVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const flameFrag = /* glsl */ `
  uniform float uTime; uniform float uSeed; varying vec2 vUv;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
  float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }
  void main(){
    vec2 uv = vUv;
    float t = uTime * 1.6 + uSeed;
    float n = fbm(vec2(uv.x * 3.0, uv.y * 2.2 - t));
    float shape = smoothstep(0.55, 0.0, abs(uv.x - 0.5) * (1.2 + uv.y * 1.6)) ;   // plus étroit en haut
    float body = shape * smoothstep(1.0, 0.05, uv.y + n * 0.55) * smoothstep(0.0, 0.08, uv.y);
    float core = smoothstep(0.35, 0.9, body);
    vec3 col = mix(vec3(0.95, 0.28, 0.04), vec3(1.0, 0.72, 0.28), core);
    col = mix(col, vec3(1.0, 0.95, 0.75), smoothstep(0.85, 1.0, body));
    float a = smoothstep(0.08, 0.5, body);
    if (a < 0.01) discard;
    gl_FragColor = vec4(col * 2.2, a);
  }`;

export function Fire({ position, width = 1.5, rotationY = 0 }: { position: [number, number, number]; width?: number; rotationY?: number }) {
  const mats = useMemo(() => [0, 1, 2].map((i) => new THREE.ShaderMaterial({
    vertexShader: flameVert, fragmentShader: flameFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uSeed: { value: i * 7.3 } },
  })), []);
  const light = useRef<THREE.PointLight>(null);
  const embers = useRef<THREE.Points>(null);
  const glow = useRef<THREE.Mesh>(null);
  const N = 36;
  const seeds = useMemo(() => Float32Array.from({ length: N * 3 }, () => Math.random()), []);
  const emberGeo = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); return g; }, []);
  const glowTex = useMemo(() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,150,60,0.55)'); g.addColorStop(1, 'rgba(255,90,20,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  }, []);

  useFrame(({ clock }) => {
    const v = useWorld.getState().view;
    if (v !== 'living' && v !== 'hub' && v !== 'intro') return; // pièce inactive : rien à calculer
    const t = clock.elapsedTime;
    mats.forEach((m) => (m.uniforms.uTime.value = t));
    const flick = 0.75 + Math.sin(t * 11.3) * 0.12 + Math.sin(t * 17.1 + 1.3) * 0.08 + Math.sin(t * 5.7) * 0.1 + (Math.random() - 0.5) * 0.08;
    if (light.current) light.current.intensity = 7 * flick * Math.max(LIGHT.k, 0.6);
    if (glow.current) glow.current.scale.setScalar(1.6 + flick * 0.25);
    const pos = emberGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < N; i++) {
      const life = (t * (0.25 + seeds[i * 3] * 0.35) + seeds[i * 3 + 1]) % 1;
      pos.setXYZ(i, (seeds[i * 3 + 2] - 0.5) * width * 0.7 + Math.sin(t * 2 + i) * 0.04 * life, life * 0.9, Math.sin(i * 12.9) * 0.08);
    }
    pos.needsUpdate = true;
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {mats.map((m, i) => (
        <mesh key={i} material={m} position={[(i - 1) * width * 0.28, 0.32, (i % 2) * 0.03]} rotation={[0, (i - 1) * 0.35, 0]} scale={[width * (i === 1 ? 0.62 : 0.45), i === 1 ? 0.75 : 0.55, 1]}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
      <points ref={embers} geometry={emberGeo} position={[0, 0.05, 0]}>
        <pointsMaterial color="#ffb060" size={0.025} transparent opacity={0.9} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </points>
      <mesh ref={glow} position={[0, 0.3, 0.05]}>
        <planeGeometry args={[1.2, 1.2]} />
        <meshBasicMaterial map={glowTex} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* bûches */}
      {[-0.25, 0.22].map((x, i) => (
        <mesh key={i} position={[x * width * 0.6, 0.06, 0]} rotation={[0, 0, Math.PI / 2 + (i ? 0.15 : -0.1)]} castShadow>
          <cylinderGeometry args={[0.06, 0.07, width * 0.55, 10]} />
          <meshStandardMaterial color="#2a1a10" roughness={1} emissive="#5a1e05" emissiveIntensity={0.6} />
        </mesh>
      ))}
      <pointLight ref={light} position={[0, 0.5, 0.6]} color="#ff9142" intensity={6} distance={8} decay={1.4} />
    </group>
  );
}
