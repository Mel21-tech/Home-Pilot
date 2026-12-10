import type { SceneId } from './scenes';
import type { ViewId } from './store';

/** Les lieux de la maison : route, photo, nom et module. */
export interface RoomDef { view: Exclude<ViewId, 'hub' | 'panel'>; route: string; label: string; module: string; full?: string; fullLabel?: string }

export const ROOMS: RoomDef[] = [
  { view: 'hall', route: '/piece/hall', label: 'Hall', module: 'Messages & notifications', full: '/messages', fullLabel: 'Messagerie' },
  { view: 'living', route: '/piece/salon', label: 'Salon', module: 'Calendrier & nous deux', full: '/espace/calendrier', fullLabel: 'Calendrier complet' },
  { view: 'kitchen', route: '/piece/cuisine', label: 'Cuisine', module: 'Tâches ménagères', full: '/espace/quotidien', fullLabel: 'Toutes les tâches' },
  { view: 'office', route: '/piece/bureau', label: 'Bureau', module: 'Administration', full: '/espace/administration', fullLabel: 'Module complet' },
  { view: 'library', route: '/piece/bibliotheque', label: 'Bibliothèque', module: 'Finances', full: '/finances', fullLabel: 'Finances complètes' },
  { view: 'bedroom', route: '/piece/chambre', label: 'Chambre', module: 'Notes & espace perso', full: '/espace/personnel', fullLabel: 'Espace complet' },
  { view: 'pool', route: '/piece/piscine', label: 'Piscine', module: 'Vacances & voyages', full: '/espace/vacances', fullLabel: 'Tous les voyages' },
  { view: 'garden', route: '/piece/jardin', label: 'Jardin', module: 'Sports & activités', full: '/espace/activites', fullLabel: 'Toutes les activités' },
  { view: 'shed', route: '/piece/cabane', label: 'Cabane', module: 'Projets à long terme', full: '/projets', fullLabel: 'Tous les projets' },
  { view: 'car', route: '/voiture', label: 'Voiture', module: 'Garage & entretien', full: '/espace/vehicules', fullLabel: 'Carnet complet' },
];
export const roomByRoute = (p: string) => ROOMS.find((r) => r.route === p);
export const roomByView = (v: string) => ROOMS.find((r) => r.view === v);

/** Photo affichée derrière les modules ouverts en panneau (plus de page « à part »). */
export function panelSceneFor(path: string): SceneId {
  const m: [RegExp, SceneId][] = [
    [/^\/finances/, 'library'], [/^\/projets/, 'shed'], [/^\/(messages|notifications)/, 'hall'],
    [/^\/espace\/vacances/, 'pool'], [/^\/espace\/activites/, 'garden'], [/^\/espace\/vehicules/, 'studio'],
    [/^\/espace\/administration/, 'office'], [/^\/espace\/(calendrier|nous-deux)/, 'living'], [/^\/espace\/(quotidien|cuisine)/, 'kitchen'],
    [/^\/espace\/personnel/, 'bedroom'],
  ];
  return m.find(([r]) => r.test(path))?.[1] ?? 'global';
}

/** Heures strictes : jour de 8 h 00 à 19 h 59, nuit de 20 h 00 à 7 h 59. */
export const isNightHour = (d = new Date()) => d.getHours() >= 20 || d.getHours() < 8;
