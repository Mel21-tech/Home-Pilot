import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** Widgets disponibles sur le tableau de bord. */
export type WidgetKind = 'program' | 'today' | 'events' | 'tasks' | 'expenses' | 'notifications' | 'goals' | 'activities' | 'reminders';
export type WidgetSize = 's' | 'm' | 'l';
export interface WidgetItem { id: string; kind: WidgetKind; size: WidgetSize; hidden?: boolean }

export const WIDGET_META: Record<WidgetKind, { title: string; module: string; route: string }> = {
  program: { title: 'Programme du jour', module: 'Assistant', route: '/' },
  today: { title: 'Résumé de la journée', module: 'Tableau de bord', route: '/' },
  events: { title: 'Prochains événements', module: 'Calendrier', route: '/espace/calendrier' },
  tasks: { title: 'Tâches urgentes', module: 'Vie quotidienne', route: '/espace/quotidien' },
  expenses: { title: 'Dépenses à venir', module: 'Finances', route: '/finances' },
  notifications: { title: 'Notifications', module: 'Notifications', route: '/notifications' },
  goals: { title: 'Objectifs', module: 'Espace personnel', route: '/espace/personnel' },
  activities: { title: 'Activités', module: 'Sports et activités', route: '/espace/activites' },
  reminders: { title: 'Rappels & échéances', module: 'Administration', route: '/espace/administration' },
};

const DEFAULT_WIDGETS: WidgetItem[] = [
  { id: 'w-today', kind: 'today', size: 'm' },
  { id: 'w-program', kind: 'program', size: 'm' },
  { id: 'w-events', kind: 'events', size: 's' },
  { id: 'w-tasks', kind: 'tasks', size: 's' },
  { id: 'w-expenses', kind: 'expenses', size: 's' },
  { id: 'w-reminders', kind: 'reminders', size: 's' },
  { id: 'w-goals', kind: 'goals', size: 's' },
  { id: 'w-activities', kind: 'activities', size: 's' },
];

export interface UserPrefs {
  theme: 'dark' | 'light';
  motion: 'full' | 'reduced' | 'off';
  textScale: number;
  quality: 'auto' | 'high' | 'low';
  /** lumière de la maison : suit l'heure réelle, ou figée */
  ambiance: 'auto' | 'day' | 'golden' | 'night';
  widgets: WidgetItem[];
}
const DEFAULT_PREFS: UserPrefs = { theme: 'dark', motion: 'full', textScale: 1, quality: 'auto', ambiance: 'auto', widgets: DEFAULT_WIDGETS };

interface PrefsState {
  byUser: Record<string, UserPrefs>;
  get: (uid: string) => UserPrefs;
  update: (uid: string, patch: Partial<UserPrefs>) => void;
  setWidgets: (uid: string, fn: (w: WidgetItem[]) => WidgetItem[]) => void;
}

/**
 * Préférences par utilisateur — chaque membre a son propre tableau de bord.
 * Phase 1 : persistées dans le navigateur. Phase 2 : synchronisées via la table
 * `dashboard_layouts` (voir supabase/schema.sql).
 */
export const usePrefs = create<PrefsState>()(
  persist(
    (set, get) => ({
      byUser: {},
      get: (uid) => ({ ...DEFAULT_PREFS, ...get().byUser[uid] }),
      update: (uid, patch) => set((s) => ({ byUser: { ...s.byUser, [uid]: { ...DEFAULT_PREFS, ...s.byUser[uid], ...patch } } })),
      setWidgets: (uid, fn) => {
        const cur = get().get(uid);
        get().update(uid, { widgets: fn(cur.widgets) });
      },
    }),
    { name: 'hp.prefs' },
  ),
);

export function useUserPrefs(uid: string | undefined) {
  const byUser = usePrefs((s) => s.byUser);
  return { ...DEFAULT_PREFS, ...(uid ? byUser[uid] : undefined) };
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
