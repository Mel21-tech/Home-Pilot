import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import { useWorld, type ViewId } from './store';
import { hubShot, introPath, roomPath, type Shot } from './shots';

/* Réalisateur : déplace la caméra le long de trajectoires lissées entre les plans,
 * avec une courbe d'accélération douce. La vue d'ensemble garde une rotation
 * libre mais bornée ; dans les pièces, la caméra est fixe (léger mouvement de tête). */

const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const outQuart = (t: number) => 1 - Math.pow(1 - t, 4);

interface Move { pos: THREE.CatmullRomCurve3; tgt: THREE.CatmullRomCurve3; fov0: number; fov1: number; t: number; dur: number; view: ViewId; intro: boolean }

export function Director({ reduced }: { reduced: boolean }) {
  const { camera, size } = useThree();
  const cam = camera as THREE.PerspectiveCamera;
  const controls = useRef<OrbitImpl>(null);
  const target = useRef(new THREE.Vector3(-4.2, 1.2, 3.5));
  const move = useRef<Move | null>(null);
  const first = useRef(true);
  const settled = useRef<{ pos: THREE.Vector3; tgt: THREE.Vector3 } | null>(null);
  const view = useWorld((s) => s.view);
  const aspect = size.width / size.height;
  const dive = useWorld((s) => s.dive);

  // Démarre un déplacement quand la vue demandée change
  useEffect(() => {
    if (view === 'away') return;
    if (view === 'hub' && useWorld.getState().arrived === 'hub' && !move.current) return; // fin d'intro : déjà en place
    const from = { pos: cam.position.clone(), tgt: target.current.clone() };
    let via: Shot[] = [], end: Shot, dur: number;
    const intro = view === 'intro';
    if (intro) { const p = introPath(aspect); via = p.via; end = p.end; dur = p.duration; cam.position.copy(via[0].pos); from.pos.copy(via[0].pos); from.tgt.copy(via[0].target); via = via.slice(1); }
    else if (view === 'hub') {
      end = hubShot(aspect); dur = 2.1;
      const prev = useWorld.getState().arrived ?? move.current?.view;
      const back = prev ? roomPath(prev, aspect) : null;
      if (back) via = [...back.via].reverse();
    } else {
      const p = roomPath(view, aspect)!;
      via = p.via; end = p.end; dur = p.duration;
    }
    if (reduced || (!intro && first.current)) dur = 0.001; // première image : on est déjà en place
    first.current = false;
    const pts = [from.pos, ...via.map((v) => v.pos), end.pos];
    const tgs = [from.tgt, ...via.map((v) => v.target), end.target];
    move.current = {
      pos: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), tgt: new THREE.CatmullRomCurve3(tgs, false, 'centripetal'),
      fov0: cam.fov, fov1: end.fov, t: 0, dur, view, intro,
    };
    settled.current = null;
    useWorld.getState().set({ moving: true, arrived: null });
    if (controls.current) controls.current.enabled = false;
  }, [view, aspect]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vol bref vers une zone avant de changer de page (piscine, jardin…)
  useEffect(() => {
    if (!dive || move.current) return;
    const p = new THREE.Vector3(...dive);
    const pos = cam.position.clone().lerp(p, 0.45);
    move.current = { pos: new THREE.CatmullRomCurve3([cam.position.clone(), pos]), tgt: new THREE.CatmullRomCurve3([target.current.clone(), p]), fov0: cam.fov, fov1: cam.fov * 0.85, t: 0, dur: reduced ? 0.001 : 0.7, view: 'hub', intro: false };
  }, [dive]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame(({ pointer }, dt) => {
    const m = move.current;
    if (m) {
      // pas de temps borné : après un chargement lourd, l'animation ne « saute » pas
      m.t = Math.min(1, m.t + Math.min(dt, 1 / 20) / m.dur);
      const k = m.intro ? m.t : inOut(m.t);
      m.pos.getPoint(m.intro ? k : outQuart(k) * 0.15 + k * 0.85, cam.position);
      m.tgt.getPoint(k, target.current);
      cam.fov = THREE.MathUtils.lerp(m.fov0, m.fov1, k);
      cam.updateProjectionMatrix();
      cam.lookAt(target.current);
      if (m.intro) useWorld.getState().set({ door: THREE.MathUtils.smoothstep(m.t, 0.22, 0.42) * (1 - THREE.MathUtils.smoothstep(m.t, 0.75, 0.95)) });
      if (m.t >= 1) {
        move.current = null;
        settled.current = { pos: cam.position.clone(), tgt: target.current.clone() };
        const arrived = m.intro ? 'hub' : useWorld.getState().dive ? 'hub' : m.view;
        if (m.intro) { try { sessionStorage.setItem('hp.intro', '1'); } catch { /* */ } }
        useWorld.getState().set({ moving: false, arrived, introPlayed: true, ...(m.intro ? { view: 'hub', door: 0 } : {}) });
        if (controls.current && arrived === 'hub') { controls.current.target.copy(target.current); controls.current.enabled = true; controls.current.update(); }
      }
      return;
    }
    // Pièce : léger mouvement de tête qui suit le pointeur (vivant, sans gêner la lecture)
    const v = useWorld.getState().view;
    if (settled.current && v !== 'hub' && v !== 'away' && !reduced) {
      const s = settled.current;
      const right = new THREE.Vector3().subVectors(s.tgt, s.pos).cross(cam.up).normalize();
      const off = right.multiplyScalar(pointer.x * 0.035).add(new THREE.Vector3(0, pointer.y * 0.02, 0));
      cam.position.lerp(s.pos.clone().add(off), 1 - Math.exp(-dt * 4));
      cam.lookAt(s.tgt);
    }
  });

  const coarse = typeof window !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const tall = aspect < 0.8;
  const dist = tall ? 102 : aspect < 1.2 ? 60 : 44;
  return (
    <OrbitControls
      ref={controls} makeDefault={false} enabled={false} enablePan={false} enableDamping dampingFactor={0.06}
      enableZoom={false} enableRotate={!coarse}
      minDistance={dist * 0.45} maxDistance={dist * 1.25} minPolarAngle={0.55} maxPolarAngle={1.2}
      minAzimuthAngle={-0.25} maxAzimuthAngle={1.05} rotateSpeed={0.4}
    />
  );
}
