import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mats, stripeBallTexture, footballTexture } from '../materials';
import { Bx, B, Cyl, RB } from '../prims';
import { useZoneHover, useMotion } from '../Zone';
import { LIGHT } from '../../world/Atmosphere';

/* =========================== PISCINE =========================== */
const waterVert = /* glsl */ `
  uniform float uTime; uniform float uAmp;
  varying vec2 vUv; varying float vH; varying vec3 vWorld;
  void main(){
    vUv = uv;
    vec3 p = position;
    float h = sin(p.x*2.2 + uTime*1.3)*0.5 + sin(p.y*3.1 - uTime*1.7)*0.35 + sin((p.x+p.y)*5.0 + uTime*2.3)*0.15;
    p.z += h * uAmp;
    vH = h;
    vec4 w = modelMatrix * vec4(p,1.0); vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const waterFrag = /* glsl */ `
  uniform float uTime; uniform float uGlow;
  varying vec2 vUv; varying float vH; varying vec3 vWorld;
  float caustic(vec2 uv){
    vec2 p = uv*14.0; float c = 0.0;
    for(int i=0;i<3;i++){ float fi=float(i); p += vec2(sin(p.y*0.9+uTime*0.6+fi), cos(p.x*0.8-uTime*0.5+fi)); c += 0.5/length(fract(p)-0.5+0.001); }
    return clamp(c*0.06,0.0,1.0);
  }
  void main(){
    vec3 deep = vec3(0.02,0.16,0.28); vec3 shallow = vec3(0.12,0.55,0.70);
    float edge = smoothstep(0.0,0.12,min(min(vUv.x,1.0-vUv.x),min(vUv.y,1.0-vUv.y)));
    vec3 col = mix(shallow, deep, edge*0.85);
    col += vec3(0.55,0.85,1.0) * pow(caustic(vUv*vec2(2.0,1.0)),3.0) * (0.35 + uGlow*0.5);
    col += vec3(1.0,0.85,0.6) * smoothstep(0.75,1.0,vH) * (0.25 + uGlow*0.6); // reflets chauds
    vec3 V = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - max(V.y,0.0), 3.0);
    col = mix(col, vec3(0.08,0.12,0.22), fres*0.6);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

export function PoolZone() {
  const m = mats();
  const hover = useZoneHover();
  const motion = useMotion();
  const water = useRef<THREE.ShaderMaterial>(null);
  const balls = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uAmp: { value: 0.02 }, uGlow: { value: 0 } }), []);
  const ballTex = useMemo(() => [
    stripeBallTexture(['#e9c46a', '#f4f1e8', '#e07a5f', '#f4f1e8', '#81b29a', '#f4f1e8']),
    stripeBallTexture(['#3d5a80', '#f4f1e8', '#e9c46a', '#f4f1e8', '#ee6c4d', '#f4f1e8']),
    stripeBallTexture(['#f4f1e8', '#c99a5b', '#f4f1e8', '#c99a5b']),
  ], []);
  const ballSeeds = [[2.2, 9.6, 0], [6.8, 11.6, 1.7], [8.6, 9.3, 3.1]];

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime * motion;
    const h = hover.current;
    uniforms.uTime.value = t;
    uniforms.uAmp.value = THREE.MathUtils.damp(uniforms.uAmp.value, 0.02 + h * 0.05, 4, dt);
    uniforms.uGlow.value = h;
    if (light.current) light.current.intensity = (6 + h * 10) * Math.max(LIGHT.k, 0.3);
    balls.current?.children.forEach((b, i) => {
      const [x, z, s] = ballSeeds[i];
      b.position.x = x + Math.sin(t * 0.3 + s) * (0.25 + h * 0.5);
      b.position.z = z + Math.cos(t * 0.25 + s) * (0.2 + h * 0.4);
      b.position.y = 0.42 + Math.sin(t * 1.6 + s) * (0.02 + h * 0.06);
      b.rotation.y = t * 0.2 + s + h * Math.sin(t * 2) * 0.6;
      b.rotation.z = Math.sin(t * 1.1 + s) * (0.08 + h * 0.25);
    });
  });

  return (
    <group>
      {/* bassin surélevé en pierre */}
      <Bx x={[-0.2, 10.2]} y={[0.08, 0.36]} z={[7.8, 8.2]} m={m.stoneLight} />
      <Bx x={[-0.2, 10.2]} y={[0.08, 0.36]} z={[12.8, 13.2]} m={m.stoneLight} />
      <Bx x={[-0.2, 0.2]} y={[0.08, 0.36]} z={[8.2, 12.8]} m={m.stoneLight} />
      <Bx x={[9.8, 10.2]} y={[0.08, 0.36]} z={[8.2, 12.8]} m={m.stoneLight} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[5, 0.3, 10.5]}>
        <planeGeometry args={[9.6, 4.6, 96, 48]} />
        <shaderMaterial ref={water} vertexShader={waterVert} fragmentShader={waterFrag} uniforms={uniforms} />
      </mesh>
      <pointLight ref={light} position={[5, 0.9, 10.5]} color="#5fc8ff" intensity={6} distance={9} decay={1.6} />
      {/* ballons gonflables */}
      <group ref={balls}>
        {ballTex.map((tx, i) => (
          <mesh key={i} castShadow>
            <sphereGeometry args={[0.32, 32, 16]} />
            <meshStandardMaterial map={tx} roughness={0.25} />
          </mesh>
        ))}
      </group>
      {/* bain de soleil + parasol */}
      {[1.6, 3.6].map((x, i) => (
        <group key={i} position={[x, 0.08, 14.6]} rotation={[0, Math.PI, 0]}>
          <B p={[0, 0.22, 0]} s={[0.75, 0.06, 1.9]} m={m.woodLight} />
          <RB p={[0, 0.3, 0.1]} s={[0.7, 0.08, 1.5]} m={m.fabric} r={0.03} />
          <RB p={[0, 0.48, -0.75]} s={[0.7, 0.08, 0.6]} m={m.fabric} r={0.03} rot={[-0.9, 0, 0]} />
          {[[-0.32, -0.85], [0.32, -0.85], [-0.32, 0.85], [0.32, 0.85]].map(([lx, lz], k) => (
            <B key={k} p={[lx, 0.1, lz]} s={[0.05, 0.2, 0.05]} m={m.frame} />
          ))}
        </group>
      ))}
      <group position={[2.6, 0.08, 15.6]}>
        <Cyl p={[0, 1.2, 0]} r={0.035} h={2.4} m={m.frame} />
        <mesh position={[0, 2.3, 0]} castShadow>
          <coneGeometry args={[1.5, 0.45, 8, 1, true]} />
          <meshStandardMaterial color="#e8e0d2" roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      </group>
      {/* bornes lumineuses */}
      {[[-0.6, 8], [-0.6, 13], [10.6, 8], [10.6, 13]].map(([x, z], i) => (
        <group key={i}>
          <Cyl p={[x, 0.35, z]} r={0.08} h={0.55} m={m.frame} />
          <Cyl p={[x, 0.55, z]} r={0.07} h={0.1} m={m.warmLight} />
        </group>
      ))}
    </group>
  );
}

/* =========================== JARDIN =========================== */
export function GardenZone() {
  const m = mats();
  const hover = useZoneHover();
  const motion = useMotion();
  const ball = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.Group>(null);
  const kb = useRef<THREE.Group>(null);
  const spot = useRef<THREE.PointLight>(null);
  const ballTex = useMemo(() => footballTexture(), []);
  const yogaMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#9c8fb5', roughness: 0.9 }), []);
  const roll = useRef(0);

  useFrame(({ clock }, dt) => {
    const h = hover.current;
    const t = clock.elapsedTime * motion;
    if (ball.current) {
      const target = -4.6 + h * 1.4; // le ballon roule vers le but
      const prev = ball.current.position.x;
      ball.current.position.x = THREE.MathUtils.damp(prev, target + Math.sin(t * 0.8) * 0.05 * motion, 2.5, dt);
      roll.current -= (ball.current.position.x - prev) / 0.22;
      ball.current.rotation.z = roll.current;
    }
    if (mat.current) mat.current.scale.z = 0.25 + h * 0.75; // le tapis se déroule
    if (kb.current) kb.current.position.y = 0.06 + Math.max(0, Math.sin(t * 3)) * 0.12 * h;
    if (spot.current) spot.current.intensity = (8 + h * 22) * LIGHT.k;
  });

  return (
    <group>
      {/* bordures du terrain */}
      <Bx x={[-9.5, -1.5]} y={[-0.01, 0.0]} z={[8, 17]} m={m.grass} cast={false} />
      {/* ballon */}
      <mesh ref={ball} position={[-4.6, 0.22, 11.2]} castShadow>
        <sphereGeometry args={[0.22, 32, 16]} />
        <meshStandardMaterial map={ballTex} roughness={0.5} />
      </mesh>
      {/* petit but */}
      <group position={[-2.2, 0, 11.2]} rotation={[0, -Math.PI / 2, 0]}>
        {[[-1, 0], [1, 0]].map(([x], i) => <Cyl key={i} p={[x, 0.55, 0]} r={0.04} h={1.1} m={m.white} />)}
        <Cyl p={[0, 1.1, 0]} r={0.04} h={2.08} m={m.white} rot={[0, 0, Math.PI / 2]} />
        <mesh position={[0, 0.55, -0.4]} rotation={[0.35, 0, 0]}>
          <planeGeometry args={[2, 1.2, 12, 8]} />
          <meshStandardMaterial color="#ffffff" wireframe transparent opacity={0.35} />
        </mesh>
      </group>
      {/* espace Pilates / yoga : deck + tapis + kettlebell */}
      <Bx x={[-9.3, -6.5]} y={[-0.01, 0.07]} z={[13.5, 16.6]} m={m.deck} />
      <group ref={mat} position={[-7.9, 0.08, 14.0]}>
        <B p={[0, 0.01, 0.9]} s={[0.66, 0.02, 1.8]} m={yogaMat} />
      </group>
      <Cyl p={[-7.9, 0.16, 14.0]} r={0.1} h={0.66} m={yogaMat} rot={[0, 0, Math.PI / 2]} />
      <group ref={kb} position={[-8.9, 0.06, 16.1]}>
        <mesh castShadow position={[0, 0.14, 0]}><sphereGeometry args={[0.15, 20, 14]} /><meshStandardMaterial color="#1c1c1e" metalness={0.6} roughness={0.4} /></mesh>
        <mesh position={[0, 0.3, 0]}><torusGeometry args={[0.09, 0.02, 8, 20, Math.PI]} /><meshStandardMaterial color="#1c1c1e" metalness={0.6} roughness={0.4} /></mesh>
      </group>
      {/* banc */}
      <group position={[-4.2, 0, 16.4]}>
        <B p={[0, 0.45, 0]} s={[1.8, 0.08, 0.45]} m={m.woodLight} />
        {[-0.7, 0.7].map((x, i) => <B key={i} p={[x, 0.22, 0]} s={[0.08, 0.44, 0.4]} m={m.concreteDark} />)}
      </group>
      <pointLight ref={spot} position={[-5.5, 3.5, 13]} color="#ffe2b0" intensity={20} distance={12} decay={1.6} />
    </group>
  );
}

/* =========================== PAYSAGE (non interactif) =========================== */
export function Landscape() {
  const motion = useMotion();
  const trees = useMemo(() => [
    [-18, -8, 1.2], [-12, -9, 1.0], [-4, -9, 1.3], [4, -8.5, 1.1], [12, -8, 1.25], [15, -2, 1.0], [15, 6, 1.15],
    [14, 13, 0.9], [-19, 4, 1.1], [-19, 12, 1.0], [-16.4, 19, 0.8], [13.5, 18.5, 0.75], [-8, -8.6, 0.9], [8, -9, 0.95],
  ] as [number, number, number][], []);
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * motion;
    group.current?.children.forEach((tr, i) => {
      const crown = tr.children[tr.children.length - 1];
      if (crown) { crown.rotation.z = Math.sin(t * 0.7 + i) * 0.025; crown.rotation.x = Math.cos(t * 0.55 + i * 1.3) * 0.02; }
    });
  });
  return (
    <group>
      <group ref={group}>{trees.map(([x, z, s], i) => <Tree key={i} position={[x, 0, z]} scale={s} seed={i} />)}</group>
      <Hedges />
      <Planters />
    </group>
  );
}

function Tree({ position, scale, seed }: { position: [number, number, number]; scale: number; seed: number }) {
  const m = mats();
  const kind = seed % 3 === 2 ? 'cypress' : 'olive';
  const blobs = useMemo(() => {
    let s = seed * 97 + 13;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    return Array.from({ length: 16 }, () => {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 1.5;
      return [Math.cos(a) * d, 3.0 + r() * 1.8 - d * 0.35, Math.sin(a) * d, 0.45 + r() * 0.45, r()] as const;
    });
  }, [seed]);
  if (kind === 'cypress') {
    return (
      <group position={position} scale={scale}>
        <Cyl p={[0, 0.5, 0]} r={[0.08, 0.12]} h={1} m={m.bark} seg={6} />
        <group>
          <mesh position={[0, 3.0, 0]} scale={[0.75, 2.9, 0.75]} material={m.leafDark} castShadow><sphereGeometry args={[1, 16, 14]} /></mesh>
        </group>
      </group>
    );
  }
  return (
    <group position={position} scale={scale}>
      <Cyl p={[0, 1.3, 0]} r={[0.1, 0.18]} h={2.6} m={m.bark} seg={7} />
      <Cyl p={[0.35, 2.5, 0.1]} r={[0.05, 0.09]} h={1.2} m={m.bark} seg={6} rot={[0.2, 0, -0.5]} />
      <group>
        {blobs.map(([x, y, z, r, v], i) => (
          <mesh key={i} position={[x, y, z]} scale={[1, 0.72, 1]} material={v > 0.66 ? m.leaf : v > 0.33 ? m.leafDark : m.leafOlive} castShadow>
            <icosahedronGeometry args={[r, 2]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function Hedges() {
  const m = mats();
  return (
    <group>
      <RB p={[-2, 0.6, -7]} s={[34, 1.2, 0.9]} m={m.leafDark} r={0.3} />
      <RB p={[16.5, 0.6, 5]} s={[0.9, 1.2, 24]} m={m.leafDark} r={0.3} />
      <RB p={[-17, 0.6, 5]} s={[0.9, 1.2, 22]} m={m.leafDark} r={0.3} />
    </group>
  );
}

function Planters() {
  const m = mats();
  const pots: [number, number][] = [[-0.4, 3.9], [11, 3.9], [-5.6, 3.9]];
  return (
    <group>
      {pots.map(([x, z], i) => (
        <group key={i} position={[x, 0.08, z]}>
          <Cyl p={[0, 0.35, 0]} r={[0.32, 0.25]} h={0.7} m={m.concreteDark} />
          <mesh position={[0, 0.95, 0]} material={m.leaf} castShadow><icosahedronGeometry args={[0.45, 1]} /></mesh>
        </group>
      ))}
      {/* lumière d'ambiance façade */}
      <Bx x={[-9, 11]} y={[0.08, 0.12]} z={[3.25, 3.3]} m={m.warmLight} cast={false} />
    </group>
  );
}
