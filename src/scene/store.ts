import { create } from 'zustand';
import type { CarShot, SceneId } from './scenes';

/**
 * Vues de la maison : la vue globale (accueil), les pièces, la voiture,
 * ou un module ouvert en panneau par-dessus une photo (`panel`).
 */
export type ViewId = 'hub' | 'hall' | 'office' | 'kitchen' | 'living' | 'bedroom' | 'library' | 'shed' | 'pool' | 'garden' | 'car' | 'panel';

interface SceneState {
  view: ViewId;
  /** photo affichée derrière un module en panneau */
  panelScene: SceneId;
  /** vue atteinte (transition terminée) */
  arrived: ViewId | null;
  busy: boolean;
  carShot: CarShot;
  night: boolean;
  /** incrémenté à chaque changement de cadrage (les widgets se recalent) */
  camTick: number;
  set: (p: Partial<SceneState>) => void;
}

export const useScene = create<SceneState>((set) => ({
  view: 'hub', panelScene: 'global', arrived: null, busy: false, carShot: 'profil', night: false, camTick: 0,
  set: (p) => set(p),
}));
