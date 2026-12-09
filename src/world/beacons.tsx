import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ZONES } from '../config/zones';
import { useWorld } from './store';

/* Repères intégrés à la vue d'ensemble : une étiquette par pièce, accrochée
 * à sa position 3D, qui affiche une information vivante (tâches, prochain
 * événement, échéance…). Le HTML vit dans l'arbre React normal. */

const els = new Map<string, HTMLElement>();
export const beaconRef = (id: string) => (el: HTMLElement | null) => { if (el) els.set(id, el); else els.delete(id); };

const v = new THREE.Vector3();
export function BeaconProjector() {
  const shown = useRef(false);
  useFrame(({ camera, size }) => {
    const { view, arrived, moving } = useWorld.getState();
    const on = view === 'hub' && arrived === 'hub' && !moving;
    if (!on) {
      if (shown.current) { els.forEach((el) => el.classList.remove('is-on')); shown.current = false; }
      return;
    }
    shown.current = true;
    for (const z of ZONES) {
      const el = els.get(z.id);
      if (!el) continue;
      v.set(...z.label3d).project(camera);
      if (v.z > 1) { el.classList.remove('is-on'); continue; }
      el.classList.add('is-on');
      el.style.transform = `translate3d(${((v.x * 0.5 + 0.5) * size.width).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * size.height).toFixed(1)}px, 0)`;
    }
  });
  return null;
}
