import { create } from 'zustand';
import type { ZoneId } from '../config/zones';

/** État partagé entre la scène 3D et l'interface (survol, sélection tactile). */
export const useHouse = create<{
  hovered: ZoneId | null;
  active: ZoneId | null;
  setHovered: (z: ZoneId | null) => void;
  setActive: (z: ZoneId | null) => void;
  /** élément DOM de l'étiquette flottante (positionné par LabelProjector) */
  labelEl: HTMLElement | null;
  setLabelEl: (el: HTMLElement | null) => void;
}>((set) => ({
  labelEl: null,
  setLabelEl: (labelEl) => set({ labelEl }),
  hovered: null,
  active: null,
  setHovered: (hovered) => set({ hovered }),
  setActive: (active) => set({ active }),
}));
