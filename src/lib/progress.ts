import type { ProjectData } from './types';

/** Progression d'un projet (0 → 1) : sous-tâches, ou étapes si elles n'en ont pas. */
export const projectProgressOf = (p: ProjectData) => {
  const units = p.steps.flatMap((s) => (s.tasks.length ? s.tasks.map((t) => t.done) : [s.done]));
  return units.length ? units.filter(Boolean).length / units.length : 0;
};
