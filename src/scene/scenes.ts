/* =====================================================================
 * Les photos de la maison (façon AERIS / VANTA R) et tout ce qui s'y
 * rattache. Toutes les positions sont en fractions de l'image (0 → 1),
 * mesurées sur les photos : x de gauche à droite, y de haut en bas.
 * ===================================================================== */

export type SceneId = 'aerial' | 'facade' | 'door' | 'hall' | 'office' | 'kitchen' | 'living' | 'bedroom' | 'pool' | 'garden' | 'car-side' | 'car-front';
export type Rect = [number, number, number, number]; // x0, y0, x1, y1
export type Pt = [number, number];

export interface SceneDef {
  /** largeur / hauteur de la photo */
  aspect: number;
  /** cadrage final (ce qui doit être visible à l'arrivée) */
  focus?: Rect;
  /** point vers lequel on plonge pour passer à l'image suivante de l'arrivée */
  dive?: Pt;
  /** parties de la photo redessinées AU-DESSUS des widgets (suspensions de la cuisine…) */
  occluders?: Rect[];
  /** lueur du feu (animée) */
  fire?: Rect;
}

const A = 2720 / 1536, B = 1680 / 944;
export const SCENES: Record<SceneId, SceneDef> = {
  aerial: { aspect: B, dive: [0.42, 0.42] },
  facade: { aspect: B, dive: [0.5, 0.52] },
  door: { aspect: B, dive: [0.43, 0.48] },
  hall: { aspect: A },
  office: { aspect: B, focus: [0.35, 0.3, 0.63, 0.57] },
  kitchen: { aspect: B, focus: [0.22, 0.06, 0.78, 0.52], occluders: [[0.36, 0, 0.37, 0.25], [0.31, 0.235, 0.425, 0.29], [0.626, 0, 0.636, 0.25], [0.575, 0.235, 0.69, 0.29]] },
  living: { aspect: B, focus: [0.27, 0.1, 0.73, 0.6], fire: [0.375, 0.47, 0.63, 0.55] },
  bedroom: { aspect: B, focus: [0.25, 0.12, 0.72, 0.5] },
  pool: { aspect: B, focus: [0.15, 0.25, 0.85, 0.85] },
  garden: { aspect: B, focus: [0.15, 0.25, 0.85, 0.85] },
  'car-side': { aspect: A, focus: [0.03, 0.24, 0.97, 0.86] },
  'car-front': { aspect: B, focus: [0.04, 0.12, 0.98, 0.84] },
};

/** Zones où sont posés les widgets (surfaces sombres et vides des photos). */
export const SURFACES = {
  monitor: { scene: 'office', rect: [0.418, 0.362, 0.563, 0.503] as Rect, w: 960 },
  cab1: { scene: 'kitchen', rect: [0.262, 0.124, 0.415, 0.396] as Rect, w: 420 },
  cab2: { scene: 'kitchen', rect: [0.419, 0.124, 0.581, 0.396] as Rect, w: 420 },
  cab3: { scene: 'kitchen', rect: [0.585, 0.124, 0.74, 0.396] as Rect, w: 420 },
  living: { scene: 'living', rect: [0.376, 0.169, 0.623, 0.394] as Rect, w: 780 },
  bed: { scene: 'bedroom', rect: [0.341, 0.19, 0.624, 0.391] as Rect, w: 760 },
} satisfies Record<string, { scene: SceneId; rect: Rect; w: number }>;
export type SurfaceId = keyof typeof SURFACES;

/** Points cliquables du hall. */
export const HOTSPOTS: { id: string; at: Pt; zone: string }[] = [
  { id: 'office', at: [0.06, 0.5], zone: 'office' },
  { id: 'bedroom', at: [0.27, 0.34], zone: 'bedroom' },
  { id: 'garden', at: [0.4, 0.31], zone: 'garden' },
  { id: 'pool', at: [0.52, 0.52], zone: 'pool' },
  { id: 'kitchen', at: [0.73, 0.46], zone: 'kitchen' },
  { id: 'living', at: [0.93, 0.55], zone: 'living' },
  { id: 'garage', at: [0.15, 0.7], zone: 'garage' },
];

/** Plans de la voiture (façon VANTA R) : profil, zoom sur la roue avant, face avant phares allumés. */
export const CAR_SHOTS = {
  profil: { scene: 'car-side' as SceneId },
  entretien: { scene: 'car-side' as SceneId, focus: [0.08, 0.48, 0.34, 0.82] as Rect },
  face: { scene: 'car-front' as SceneId },
};
export type CarShot = keyof typeof CAR_SHOTS;

export const ARRIVAL: SceneId[] = ['aerial', 'facade', 'door', 'hall'];

export const src = (id: SceneId) => `/scenes/${id}${typeof innerWidth !== 'undefined' && Math.max(innerWidth, innerHeight) * Math.min(devicePixelRatio || 1, 2) < 1500 ? '-m' : ''}.webp`;
