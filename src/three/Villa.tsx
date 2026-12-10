import { useMemo } from 'react';
import { mats } from './materials';
import { Bx } from './prims';

/**
 * Coque architecturale de la villa (vue « maquette en coupe » : les pièces du rez-de-chaussée
 * et de l'étage sont ouvertes par le haut pour lire les espaces, comme une présentation d'architecte).
 *
 * Plan (mètres) — x : gauche→droite, z : fond→avant
 *   Garage   x[-15,-9]   | Entrée x[-9,-6] | Bureau x[-6,-1] | Salon x[-1,6] | Cuisine x[6,11]
 *   Chambre (étage) x[-16,-9] au-dessus du garage, en porte-à-faux
 *   Terrasse bois z[3,7], piscine x[0,10] z[8,13], jardin x[-9.5,-1.5] z[8,17], allée garage x[-15,-9.5]
 */
export const F = 0.15;   // niveau fini du rez-de-chaussée
export const H = 3.2;    // hauteur sous plafond

export function Villa() {
  const m = mats();
  return (
    <group>
      <Ground />
      {/* Dalle + socle */}
      <Bx x={[-15.2, 11.2]} y={[-0.05, F]} z={[-5.2, 3.2]} m={m.concreteDark} />
      {/* Parquet intérieur */}
      <Bx x={[-9, 11]} y={[F, F + 0.01]} z={[-5, 3]} m={m.floor} cast={false} />
      {/* Sol garage (résine) */}
      <Bx x={[-15, -9]} y={[F, F + 0.01]} z={[-5, 3]} m={m.concrete} cast={false} />

      {/* --- Murs extérieurs --- */}
      <Bx x={[-15.2, 11.2]} y={[F, F + H]} z={[-5.2, -5]} m={m.concrete} />
      {/* bardage bois sur le mur du fond (salon/bureau) */}
      <Bx x={[-5.8, 5.8]} y={[F, F + H - 0.2]} z={[-5, -4.94]} m={m.wood} />
      <Bx x={[-15.2, -15]} y={[F, F + H]} z={[-5.2, 3.2]} m={m.concrete} />
      {/* pignon droit avec fenêtre en bande */}
      <Bx x={[11, 11.2]} y={[F, F + 1.0]} z={[-5.2, 3.2]} m={m.concrete} />
      <Bx x={[11, 11.2]} y={[F + 2.4, F + H]} z={[-5.2, 3.2]} m={m.concrete} />
      <Bx x={[11.04, 11.16]} y={[F + 1.0, F + 2.4]} z={[-5, 3]} m={m.glass} cast={false} />

      {/* --- Garage : volume fermé, porte sectionnelle animée dans GarageZone --- */}
      <Bx x={[-9.2, -9]} y={[F, F + H]} z={[-5, 3.2]} m={m.concrete} />
      <Bx x={[-15, -14.4]} y={[F, F + H]} z={[3, 3.2]} m={m.concrete} />
      <Bx x={[-9.6, -9]} y={[F, F + H]} z={[3, 3.2]} m={m.concrete} />
      <Bx x={[-14.4, -9.6]} y={[F + 2.7, F + H]} z={[3, 3.2]} m={m.concrete} />

      {/* --- Cloisons intérieures (avec passages) --- */}
      <Bx x={[-6.1, -5.9]} y={[F, F + H]} z={[-5, -1.2]} m={m.white} />
      <Bx x={[-6.1, -5.9]} y={[F, F + H]} z={[0.2, 3]} m={m.white} />
      <Bx x={[-1.1, -0.9]} y={[F, F + H]} z={[-5, 0]} m={m.white} />
      {/* mur TV / cheminée en pierre */}
      <Bx x={[-0.9, -0.6]} y={[F, F + H]} z={[-3.6, -0.6]} m={m.stone} />
      {/* séparation salon/cuisine : claustra bois */}
      {Array.from({ length: 9 }).map((_, i) => (
        <Bx key={i} x={[5.95, 6.05]} y={[F, F + H]} z={[-5 + i * 0.32, -4.92 + i * 0.32]} m={m.woodDark} />
      ))}

      {/* --- Façade avant vitrée (entrée → cuisine) --- */}
      <Glazing x0={-9} x1={-8.3} />
      <Glazing x0={-6.7} x1={11} />
      <Bx x={[-8.3, -8.15]} y={[F, F + 2.6]} z={[2.9, 3.1]} m={m.frame} />
      <Bx x={[-6.85, -6.7]} y={[F, F + 2.6]} z={[2.9, 3.1]} m={m.frame} />
      <Bx x={[-8.3, -6.7]} y={[F + 2.6, F + H]} z={[2.95, 3.05]} m={m.frame} />

      {/* --- Étage : chambre en porte-à-faux sur le garage --- */}
      <Bx x={[-16.2, -8.8]} y={[F + H, F + H + 0.3]} z={[-5.5, 4.2]} m={m.concrete} />
      <Bx x={[-16, -9]} y={[F + H + 0.3, F + H + 0.31]} z={[-5.3, 4]} m={m.floor} cast={false} />
      <Bx x={[-16.2, -8.8]} y={[F + H + 0.3, F + H * 2 + 0.1]} z={[-5.5, -5.3]} m={m.concrete} />
      <Bx x={[-16.2, -16]} y={[F + H + 0.3, F + H * 2 + 0.1]} z={[-5.5, 4.2]} m={m.wood} />
      <Bx x={[-9, -8.8]} y={[F + H + 0.3, F + H + 1.1]} z={[-5.5, 4.2]} m={m.concrete} />
      <Bx x={[-8.98, -8.82]} y={[F + H + 1.1, F + H * 2 + 0.1]} z={[-5.3, 4.0]} m={m.glass} cast={false} />
      {/* garde-corps vitré */}
      <Bx x={[-16, -9]} y={[F + H + 0.3, F + H + 1.4]} z={[4.08, 4.14]} m={m.glass} cast={false} />
      <Bx x={[-16, -9]} y={[F + H + 1.38, F + H + 1.42]} z={[4.06, 4.16]} m={m.brass} />

      {/* --- Pergola bioclimatique au-dessus de la terrasse --- */}
      <Pergola />
      {/* --- Terrasse bois --- */}
      <Bx x={[-9, 11.5]} y={[-0.05, 0.08]} z={[3.2, 7.2]} m={m.deck} />
      <Bx x={[-1, 11.5]} y={[-0.05, 0.08]} z={[7.2, 16.8]} m={m.deck} />
      {/* marches */}
      <Bx x={[-9, -6]} y={[0.08, F]} z={[3.2, 3.6]} m={m.stoneLight} />
    </group>
  );
}

function Glazing({ x0, x1 }: { x0: number; x1: number }) {
  const m = mats();
  const n = Math.max(1, Math.round((x1 - x0) / 2.2));
  const w = (x1 - x0) / n;
  return (
    <group>
      <Bx x={[x0, x1]} y={[F, F + H]} z={[2.97, 3.03]} m={m.glass} cast={false} />
      <Bx x={[x0, x1]} y={[F + H - 0.08, F + H]} z={[2.92, 3.08]} m={m.frame} />
      <Bx x={[x0, x1]} y={[F, F + 0.05]} z={[2.92, 3.08]} m={m.frame} />
      {Array.from({ length: n + 1 }).map((_, i) => (
        <Bx key={i} x={[x0 + i * w - 0.03, x0 + i * w + 0.03]} y={[F, F + H]} z={[2.94, 3.06]} m={m.frame} />
      ))}
    </group>
  );
}

function Pergola() {
  const m = mats();
  const y = F + H + 0.05;
  return (
    <group>
      {[[-0.6, 6.9], [10.9, 6.9]].map(([x, z], i) => (
        <Bx key={i} x={[x - 0.1, x + 0.1]} y={[0.08, y]} z={[z - 0.1, z + 0.1]} m={m.frame} />
      ))}
      <Bx x={[-0.8, 11.1]} y={[y - 0.18, y]} z={[6.8, 7.0]} m={m.frame} />
      <Bx x={[-0.8, -0.6]} y={[y - 0.18, y]} z={[3.0, 7.0]} m={m.frame} />
      <Bx x={[10.9, 11.1]} y={[y - 0.18, y]} z={[3.0, 7.0]} m={m.frame} />
      {Array.from({ length: 24 }).map((_, i) => (
        <Bx key={i} x={[-0.6 + i * 0.48, -0.6 + i * 0.48 + 0.1]} y={[y - 0.16, y - 0.02]} z={[3.0, 6.8]} m={m.frame} />
      ))}
    </group>
  );
}

function Ground() {
  const m = mats();
  const tiles = useMemo(() => Array.from({ length: 9 }, (_, i) => i), []);
  return (
    <group>
      {/* sol lointain */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.06, 0]} receiveShadow>
        <planeGeometry args={[400, 400]} />
        <meshStandardMaterial color="#0c1410" roughness={1} />
      </mesh>
      {/* pelouse générale */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-2, -0.02, 4]} receiveShadow material={m.grass}>
        <planeGeometry args={[160, 140]} />
      </mesh>
      {/* allée du garage (pavés) */}
      <Bx x={[-15, -9.6]} y={[-0.02, 0.03]} z={[3.2, 22]} m={m.stone} cast={false} />
      {/* pas japonais vers l'entrée */}
      {tiles.map((i) => (
        <Bx key={i} x={[-8.1, -6.9]} y={[-0.02, 0.04]} z={[7.6 + i * 0.95, 8.3 + i * 0.95]} m={m.stoneLight} cast={false} />
      ))}
    </group>
  );
}
