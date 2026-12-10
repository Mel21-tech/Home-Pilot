/* =====================================================================
 * Les photos de la maison (façon AERIS / VANTA R) et tout ce qui s'y
 * rattache. Toutes les positions sont en fractions de l'image (0 → 1),
 * mesurées sur les photos : x de gauche à droite, y de haut en bas.
 * ===================================================================== */

export type SceneId =
  | 'global' | 'hall' | 'office' | 'kitchen' | 'living' | 'bedroom' | 'library' | 'shed' | 'pool' | 'garden' | 'studio'
  // anciennes photos, gardées pour compatibilité
  | 'aerial' | 'facade' | 'door' | 'car-side' | 'car-front';
export type Rect = [number, number, number, number]; // x0, y0, x1, y1
export type Pt = [number, number];

export interface SceneDef {
  /** largeur / hauteur de la photo */
  aspect: number;
  /** cadrage final (ce qui doit être visible à l'arrivée) */
  focus?: Rect;
  /** remplissage du cadrage (0.9 par défaut) */
  fill?: number;
  /** une version de nuit existe (`<id>-night.webp`) */
  night?: boolean;
  /** la voiture du foyer est posée sur la photo : centre x, bas des roues y, largeur (fractions).
   *  `scene` : version préparée pour la photo (lumière, ombre portée, phares la nuit) ; sinon détourage brut (studio). */
  car?: { cx: number; bottom: number; w: number; scene?: boolean };
  /** place de la 2e voiture du foyer (plus loin dans l'allée, devant le garage) */
  car2?: { cx: number; bottom: number; w: number };
}

const A = 2720 / 1536, B = 1680 / 944;
export const SCENES: Record<SceneId, SceneDef> = {
  global: { aspect: B, night: true, car: { cx: 0.215, bottom: 0.705, w: 0.115, scene: true }, car2: { cx: 0.137, bottom: 0.648, w: 0.108 } },
  hall: { aspect: A, night: true },
  office: { aspect: B, night: true, focus: [0.41, 0.35, 0.571, 0.515], fill: 0.96 },
  kitchen: { aspect: B, night: true, focus: [0.235, 0.09, 0.765, 0.44] },
  living: { aspect: B, night: true, focus: [0.365, 0.155, 0.634, 0.408], fill: 0.95 },
  bedroom: { aspect: B, night: true, focus: [0.33, 0.175, 0.635, 0.405], fill: 0.95 },
  library: { aspect: B, night: true, focus: [0.36, 0.2, 0.64, 0.5], fill: 0.95 },
  shed: { aspect: B, night: true, focus: [0.29, 0.17, 0.665, 0.53], fill: 0.95 },
  pool: { aspect: B, night: true },
  garden: { aspect: B, night: true },
  studio: { aspect: B, focus: [0.1, 0.12, 0.9, 0.88], car: { cx: 0.45, bottom: 0.8, w: 0.56 } },
  aerial: { aspect: B }, facade: { aspect: B }, door: { aspect: B },
  'car-side': { aspect: A }, 'car-front': { aspect: B },
};

/** Zones où sont posés les widgets (surfaces sombres et vides des photos). `w` = largeur de maquette en px. */
export const SURFACES = {
  monitor: { scene: 'office', rect: [0.418, 0.362, 0.563, 0.503] as Rect, w: 1180 },
  cab1: { scene: 'kitchen', rect: [0.262, 0.124, 0.415, 0.396] as Rect, w: 420 },
  cab2: { scene: 'kitchen', rect: [0.419, 0.124, 0.581, 0.396] as Rect, w: 420 },
  cab3: { scene: 'kitchen', rect: [0.585, 0.124, 0.74, 0.396] as Rect, w: 420 },
  living: { scene: 'living', rect: [0.376, 0.169, 0.623, 0.394] as Rect, w: 960 },
  bed: { scene: 'bedroom', rect: [0.341, 0.19, 0.624, 0.391] as Rect, w: 1000 },
  shelf: { scene: 'library', rect: [0.377, 0.236, 0.623, 0.465] as Rect, w: 900 },
  board: { scene: 'shed', rect: [0.308, 0.203, 0.645, 0.497] as Rect, w: 1000 },
} satisfies Record<string, { scene: SceneId; rect: Rect; w: number }>;
export type SurfaceId = keyof typeof SURFACES;

/** Points cliquables de la vue globale. `zone` = clé de la pièce. */
export const HOTSPOTS: { id: string; at: Pt }[] = [
  { id: 'hall', at: [0.352, 0.455] },
  { id: 'bedroom', at: [0.275, 0.335] },
  { id: 'office', at: [0.355, 0.285] },
  { id: 'living', at: [0.44, 0.44] },
  { id: 'kitchen', at: [0.575, 0.445] },
  { id: 'library', at: [0.705, 0.43] },
  { id: 'pool', at: [0.64, 0.62] },
  { id: 'garden', at: [0.44, 0.7] },
  { id: 'shed', at: [0.9, 0.53] },
  { id: 'car', at: [0.218, 0.575] },
];

/** Plans de la voiture (façon VANTA R) sur le fond studio. */
export const CAR_SHOTS = {
  profil: { scene: 'studio' as SceneId, focus: [0.1, 0.12, 0.9, 0.88] as Rect },
  entretien: { scene: 'studio' as SceneId, focus: [0.1, 0.12, 0.9, 0.88] as Rect },
  style: { scene: 'studio' as SceneId, focus: [0.1, 0.12, 0.9, 0.88] as Rect },
};
export type CarShot = keyof typeof CAR_SHOTS;

const small = () => typeof innerWidth !== 'undefined' && Math.max(innerWidth, innerHeight) * Math.min(devicePixelRatio || 1, 2) < 1500;
export const src = (id: SceneId) => `/scenes/${id}${small() ? '-m' : ''}.webp`;
export const nightSrc = (id: SceneId) => `/scenes/${id}-night${small() ? '-m' : ''}.webp`;

/** Silhouettes et teintes disponibles (une photo détourée par combinaison). */
export const CAR_BODIES = [
  { id: 'berline', label: 'Berline' }, { id: 'citadine', label: 'Citadine' }, { id: 'suv', label: 'SUV' },
  { id: 'familiale', label: 'Familiale' }, { id: 'break', label: 'Break' }, { id: 'sportive', label: 'Sportive' },
] as const;
export const CAR_COLORS = [
  { id: 'noir', label: 'Noir mat', hex: '#121316' }, { id: 'blanc', label: 'Blanc nacré', hex: '#e9e6e0' },
  { id: 'graphite', label: 'Graphite', hex: '#44474d' }, { id: 'rouge', label: 'Rouge carmin', hex: '#8a1219' },
  { id: 'nuit', label: 'Bleu nuit', hex: '#1b2c66' }, { id: 'vert', label: 'Vert anglais', hex: '#1d4a30' },
] as const;
const OLD_COLOR: Record<string, string> = { argent: 'graphite', sable: 'blanc', champagne: 'blanc' };
/** Identifiant de photo : `<silhouette>-<teinte>` (ex. berline-noir). */
export function carKey(body?: string, color?: string) {
  const b = CAR_BODIES.some((x) => x.id === body) ? body : 'berline';
  const c0 = OLD_COLOR[color ?? ''] ?? color;
  const c = CAR_COLORS.some((x) => x.id === c0) ? c0 : 'noir';
  return `${b}-${c}`;
}
/** Géométrie des versions « scène » (voir scripts de préparation) : marges autour de la voiture, en largeurs de voiture. */
export const CAR_SPRITE = { width: 717 / 440, left: 242 / 440, bottom: 185 / 440 };
