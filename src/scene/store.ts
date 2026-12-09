import { create } from 'zustand';
import type { CarShot } from './scenes';

/** Vues de la maison : le hall (accueil), les pièces, la voiture, ou « ailleurs » (page classique). */
export type ViewId = 'intro' | 'hub' | 'office' | 'kitchen' | 'living' | 'bedroom' | 'car' | 'away';

interface SceneState {
  view: ViewId;
  /** vue atteinte (transition terminée) */
  arrived: ViewId | null;
  busy: boolean;
  introPlayed: boolean;
  carShot: CarShot;
  /** incrémenté à chaque changement de cadrage (les widgets se recalent) */
  camTick: number;
  set: (p: Partial<SceneState>) => void;
}

export const useScene = create<SceneState>((set) => ({
  view: 'away', arrived: null, busy: false, carShot: 'profil', camTick: 0,
  introPlayed: (() => { try { return sessionStorage.getItem('hp.intro') === '1'; } catch { return false; } })(),
  set: (p) => set(p),
}));
