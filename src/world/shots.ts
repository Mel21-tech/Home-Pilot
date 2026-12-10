import * as THREE from 'three';
import type { ViewId } from './store';

/* Plans de caméra (coordonnées de la scène, en mètres).
 * Chaque pièce a un plan final et des points de passage pour donner
 * l'impression d'entrer réellement dans la pièce. */

export interface Shot { pos: THREE.Vector3; target: THREE.Vector3; fov: number }
export interface Path { via: Shot[]; end: Shot; duration: number }
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const s = (pos: THREE.Vector3, target: THREE.Vector3, fov = 40): Shot => ({ pos, target, fov });

export const F = 0.15;                 // niveau du rez-de-chaussée
export const FY = F + 3.2 + 0.31;      // niveau de l'étage

/** Vue d'ensemble (hall) selon le format de l'écran. */
export function hubShot(aspect: number): Shot {
  const tall = aspect < 0.8;
  const target = tall ? v(-2.6, 1.2, 2.5) : v(-4.2, 1.2, 3.5);
  const dist = tall ? 102 : aspect < 1.2 ? 60 : 44;
  const dir = (tall ? v(0.12, 0.62, 0.78) : v(0.35, 0.52, 0.78)).normalize();
  return s(dir.multiplyScalar(dist).add(target), target, 32);
}

/** Plans des pièces. `mobile` : cadrages plus larges (les widgets passent en bas d'écran). */
export function roomPath(view: ViewId, aspect: number): Path | null {
  const mobile = aspect < 0.8;
  switch (view) {
    case 'office': // on s'approche du bureau puis on s'assoit face à l'écran
      return {
        duration: 2.4,
        via: [s(v(-3.5, 4.2, 4.5), v(-3.5, 1.2, -3)), s(v(-3.4, 1.75, -0.9), v(-3.5, 1.35, -3.45))],
        end: mobile ? s(v(-3.5, 1.45, -1.25), v(-3.5, 1.2, -3.45), 50) : s(v(-3.5, 1.5, -2.12), v(-3.5, 1.3, -3.45), 40),
      };
    case 'kitchen': // face aux meubles hauts
      return {
        duration: 2.2,
        via: [s(v(8.4, 4.6, 5), v(8.4, 1.6, -3)), s(v(8.4, 2.3, 0.6), v(8.4, 2.0, -4.6))],
        end: mobile ? s(v(8.4, 1.9, -0.4), v(8.4, 1.4, -4.6), 55) : s(v(8.4, 2.05, -1.66), v(8.4, 2.05, -4.6), 40),
      };
    case 'living': // on vient s'asseoir dans le canapé, face à la cheminée
      return {
        duration: 2.6,
        via: [s(v(2.5, 4.6, 6), v(0, 1.5, -2.1)), s(v(4.6, 1.7, 0.4), v(-0.6, 1.6, -2.1))],
        end: mobile ? s(v(3.4, 1.25, -2.1), v(-0.6, 1.35, -2.1), 58) : s(v(3.7, 1.18, -2.1), v(-0.6, 1.62, -2.1), 32),
      };
    case 'bedroom': // porte, lit, puis allongé, les widgets au-dessus du lit
      return {
        duration: 3.0,
        via: [s(v(-8.4, FY + 1.7, 3.2), v(-12.5, FY + 0.8, -2)), s(v(-11.2, FY + 1.65, 0.4), v(-12.5, FY + 0.6, -3.4)), s(v(-12.5, FY + 1.2, -3.6), v(-12.5, FY + 1.1, 0))],
        end: mobile ? s(v(-12.5, FY + 0.95, -4.3), v(-12.5, FY + 1.35, -1.6), 62) : s(v(-12.5, FY + 0.78, -4.35), v(-12.5, FY + 1.55, -1.6), 40),
      };
    case 'car': // on se rapproche de la voiture, garée devant la maison
      return {
        duration: 2.0,
        via: [s(v(-6, 3.4, 15), v(-12.3, 0.6, 10))],
        end: mobile ? s(v(-9.6, 2.4, 16.5), v(-12.3, 0.5, 10.2), 52) : s(v(-5.4, 2.0, 16.6), v(-10.86, 1.0, 8.28), 40),
      };
    default: return null;
  }
}

/** Intro : on remonte l'allée, la porte s'ouvre, on la franchit, puis on prend de la hauteur. */
export function introPath(aspect: number): Path {
  const hub = hubShot(aspect);
  return {
    duration: 6.2,
    via: [
      s(v(-7.5, 1.7, 30), v(-7.5, 1.5, 3), 45),
      s(v(-7.5, 1.7, 11), v(-7.5, 1.6, 3), 45),
      s(v(-7.5, 1.7, 4.4), v(-7.5, 1.65, 0), 48),
      s(v(-7.5, 1.75, 0.6), v(-6.5, 1.7, -4), 52),
      s(v(-4, 7, 3), v(-3, 0.5, -1.5), 45),
    ],
    end: hub,
  };
}

/** Positions des panneaux intégrés (surfaces) — partagées entre la scène et l'interface. */
export const SURFACES = {
  monitor: { pos: [-3.5, F + 0.01 + 0.77 + 0.48, -3.45 + 0.025] as const, rot: [0, 0, 0] as const, w: 0.98, h: 0.545, px: [1280, 712] as const },
  cab1: { pos: [7.3, 2.05, -4.56] as const, rot: [0, 0, 0] as const, w: 0.98, h: 0.8, px: [430, 351] as const },
  cab2: { pos: [8.4, 2.05, -4.56] as const, rot: [0, 0, 0] as const, w: 0.98, h: 0.8, px: [430, 351] as const },
  cab3: { pos: [9.5, 2.05, -4.56] as const, rot: [0, 0, 0] as const, w: 0.98, h: 0.8, px: [430, 351] as const },
  living: { pos: [-0.585, 2.12, -2.1] as const, rot: [0, Math.PI / 2, 0] as const, w: 2.3, h: 1.29, px: [960, 538] as const },
  bed: { pos: [-12.5, FY + 1.72, -1.7] as const, rot: [0, Math.PI, 0] as const, w: 1.6, h: 0.96, px: [800, 480] as const },
  car: { pos: [-7.5, 1.75, 10.2] as const, rot: [0, 0.32, 0] as const, w: 2.0, h: 1.26, px: [760, 480] as const },
};
export type SurfaceId = keyof typeof SURFACES;
