import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SURFACES, type SurfaceId } from './shots';

/* =====================================================================
 * Widgets intégrés à la scène : des éléments HTML normaux (avec toute la
 * logique de l'application) sont projetés en perspective sur des surfaces
 * 3D (écran d'ordinateur, portes de placard, mur du salon…).
 * Chaque image, on projette les 4 coins de la surface et on applique au
 * HTML la transformation projective (matrix3d) correspondante.
 * ===================================================================== */

const els = new Map<SurfaceId, HTMLElement>();
/** À utiliser comme `ref` sur l'élément HTML d'une surface. */
export const surfaceRef = (id: SurfaceId) => (el: HTMLElement | null) => { if (el) els.set(id, el); else els.delete(id); };

/** Résout la transformation projective qui envoie le rectangle (0,0)-(w,h) sur 4 points. */
function homography(w: number, h: number, p: number[][]): string | null {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p; // haut-gauche, haut-droite, bas-droite, bas-gauche
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(det) < 1e-9) return null;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const hh = (dx1 * dy3 - dx3 * dy1) / det;
  const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, c = x0;
  const d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3, f = y0;
  // mise à l'échelle du carré unité vers (w,h)
  const A = a / w, B = b / h, D = d / w, E = e / h, G = g / w, H = hh / h;
  return `matrix3d(${A},${D},0,${G},${B},${E},0,${H},0,0,1,0,${c},${f},0,1)`;
}

const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const tmp = new THREE.Vector3();
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();

/** Projette, à chaque image, toutes les surfaces qui ont un élément HTML monté. */
export function SurfaceProjector() {
  useFrame(({ camera, size }) => {
    if (!els.size) return;
    camera.updateMatrixWorld();
    for (const [id, el] of els) {
      const s = SURFACES[id];
      e.set(s.rot[0], s.rot[1], s.rot[2]);
      m.compose(tmp.set(s.pos[0], s.pos[1], s.pos[2]), q.setFromEuler(e), new THREE.Vector3(1, 1, 1));
      const hw = s.w / 2, hh = s.h / 2;
      corners[0].set(-hw, hh, 0); corners[1].set(hw, hh, 0); corners[2].set(hw, -hh, 0); corners[3].set(-hw, -hh, 0);
      let behind = false;
      const pts = corners.map((c) => {
        c.applyMatrix4(m);
        const view = c.clone().applyMatrix4(camera.matrixWorldInverse);
        if (view.z > -0.05) behind = true;
        c.project(camera);
        return [(c.x * 0.5 + 0.5) * size.width, (-c.y * 0.5 + 0.5) * size.height];
      });
      const tr = behind ? null : homography(s.px[0], s.px[1], pts);
      const key = tr ?? 'hidden';
      if (el.dataset.tr === key) continue; // aucun changement : pas d'écriture dans le DOM
      el.dataset.tr = key;
      if (!tr) { el.style.visibility = 'hidden'; continue; }
      el.style.visibility = 'visible';
      el.style.transform = tr;
    }
  });
  return null;
}
