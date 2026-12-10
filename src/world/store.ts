import { create } from 'zustand';

/** Vues de la maison : le hall (vue d'ensemble), les pièces immersives, la voiture. */
export type ViewId = 'intro' | 'hub' | 'office' | 'kitchen' | 'living' | 'bedroom' | 'car' | 'away';
export const ROOM_VIEWS: ViewId[] = ['office', 'kitchen', 'living', 'bedroom', 'car'];

interface WorldState {
  /** vue demandée par l'interface */
  view: ViewId;
  /** vue réellement atteinte par la caméra (après l'animation) */
  arrived: ViewId | null;
  /** 0 → 1 pendant un déplacement de caméra */
  moving: boolean;
  /** la scène a dessiné sa première image */
  ready: boolean;
  /** porte d'entrée : 0 fermée → 1 ouverte (pilotée par l'intro) */
  door: number;
  /** cible de vol vers une zone avant une transition de page (piscine, jardin…) */
  dive: [number, number, number] | null;
  introPlayed: boolean;
  /** le Hall est défilé jusqu'aux widgets : la 3D n'est plus visible */
  offscreen: boolean;
  setView: (v: ViewId) => void;
  set: (p: Partial<WorldState>) => void;
}

export const useWorld = create<WorldState>((set) => ({
  view: 'away', arrived: null, moving: false, ready: false, door: 0, dive: null, offscreen: false,
  introPlayed: (() => { try { return sessionStorage.getItem('hp.intro') === '1'; } catch { return false; } })(),
  setView: (view) => set((s) => (s.view === view ? s : { view, arrived: null })),
  set: (p) => set(p),
}));
