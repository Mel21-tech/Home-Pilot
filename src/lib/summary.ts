/* Source unique pour la salutation et le résumé des tâches :
 * accueil, tableau de bord et badges des pièces s'en servent tous. */
import type { Item } from './model';
import type { TaskData } from './types';
import { today } from './dates';

/** Avant 12 h « Bonjour », de 12 h à 18 h « Bon après-midi », après 18 h (et la nuit) « Bonsoir ». */
export function greeting(d: Date = new Date()): string {
  const h = d.getHours();
  return h >= 5 && h < 12 ? 'Bonjour' : h >= 12 && h < 18 ? 'Bon après-midi' : 'Bonsoir';
}

export interface TaskSummary {
  open: number;
  /** échue avant aujourd'hui */
  late: number;
  /** due aujourd'hui */
  dueToday: number;
  /** en retard, ou due aujourd'hui et prioritaire */
  urgent: number;
}

/** Tâches du foyer non faites (même périmètre que le badge de la Cuisine). */
export function taskSummary(tasks: Item<TaskData>[], t0: string = today()): TaskSummary {
  const open = tasks.filter((t) => !t.data.done);
  const late = open.filter((t) => t.data.due && t.data.due < t0).length;
  const todayList = open.filter((t) => t.data.due === t0);
  const urgent = late + todayList.filter((t) => t.data.priority === 'haute').length;
  return { open: open.length, late, dueToday: todayList.length, urgent };
}

const pl = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;

/** Phrase courte et exacte : « 1 tâche en retard, 2 pour aujourd'hui », « Rien d'urgent aujourd'hui »… */
export function taskSummaryText(s: TaskSummary): string {
  const parts = [s.late && `${pl(s.late, 'tâche')} en retard`, s.dueToday && `${s.late ? s.dueToday : pl(s.dueToday, 'tâche')} pour aujourd’hui`].filter(Boolean) as string[];
  return parts.length ? parts.join(', ') : 'rien d’urgent aujourd’hui';
}
