import { useMemo } from 'react';
import { useData, type Item } from './data';
import { parse, daysBetween, addDays, occurrences, startOfDay } from './dates';
import type { DocumentData, EventData, GoalData, ProcedureData, RecurringData, ReminderData, TaskData, VehicleData } from './types';

export interface Deadline { id: string; date: string; title: string; source: string; route: string; amount?: number; overdue: boolean; days: number }

/** Toutes les échéances à venir de la maison (tâches, factures, documents, véhicules…). */
export function useDeadlines(horizonDays = 60): Deadline[] {
  const items = useData((s) => s.items);
  return useMemo(() => {
    const out: Deadline[] = [];
    const now = new Date();
    const push = (it: Item, date: string | undefined, title: string, source: string, route: string, amount?: number) => {
      if (!date) return;
      const days = daysBetween(now, parse(date));
      if (days > horizonDays) return;
      out.push({ id: it.id + source + date, date, title, source, route, amount, overdue: days < 0, days });
    };
    for (const it of Object.values(items)) {
      const d = it.data as Record<string, unknown>;
      switch (it.kind) {
        case 'task': { const t = d as unknown as TaskData; if (!t.done) push(it, t.due, t.title, 'Tâche', t.area === 'cuisine' || t.area === 'courses' ? '/espace/cuisine' : '/espace/quotidien'); break; }
        case 'reminder': { const r = d as unknown as ReminderData; if (!r.done) push(it, r.at?.slice(0, 10), r.title, 'Rappel', '/espace/personnel'); break; }
        case 'recurring': { const r = d as unknown as RecurringData; if (r.active) push(it, r.next, r.label, r.kind === 'revenu' ? 'Revenu' : 'Paiement', '/finances', r.amount); break; }
        case 'document': { const x = d as unknown as DocumentData; if (x.expires) push(it, x.expires, x.title, 'Expiration', '/espace/administration'); break; }
        case 'procedure': { const x = d as unknown as ProcedureData; if (x.status !== 'terminée') push(it, x.due, x.title, 'Démarche', '/espace/administration'); break; }
        case 'goal': { const g = d as unknown as GoalData; push(it, g.deadline, g.title, 'Objectif', '/espace/personnel'); break; }
        case 'couple_date': {
          const c = d as { title?: string; date?: string };
          if (!c.date) break;
          const o = parse(c.date); let n = new Date(now.getFullYear(), o.getMonth(), o.getDate());
          if (daysBetween(now, n) < 0) n = new Date(now.getFullYear() + 1, o.getMonth(), o.getDate());
          push(it, `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`, c.title ?? 'Date', 'Nos dates', '/espace/nous-deux');
          break;
        }
        case 'warranty': { const w = d as { name?: string; until?: string }; if (w.until && daysBetween(now, parse(w.until)) >= 0) push(it, w.until, `Fin de garantie — ${w.name}`, 'Garantie', '/espace/administration'); break; }
        case 'vehicle': {
          const v = d as unknown as VehicleData;
          push(it, v.ct_due, `Contrôle technique — ${v.name}`, 'Véhicule', '/espace/vehicules');
          push(it, v.insurance_due, `Assurance — ${v.name}`, 'Véhicule', '/espace/vehicules');
          push(it, v.service_due, `Révision — ${v.name}`, 'Véhicule', '/espace/vehicules');
          break;
        }
      }
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : 1));
  }, [items, horizonDays]);
}

export interface Occ { item: Item<EventData>; start: Date; end: Date }
/** Occurrences des événements dans une période (récurrences développées). */
export function expandEvents(events: Item<EventData>[], from: Date, to: Date): Occ[] {
  const out: Occ[] = [];
  for (const ev of events) {
    const s = parse(ev.data.start), e = parse(ev.data.end || ev.data.start);
    const dur = Math.max(e.getTime() - s.getTime(), ev.data.all_day ? 86400000 - 60000 : 15 * 60000);
    const look = new Date(from.getTime() - dur);
    for (const o of occurrences(s, ev.data.recurrence, look, to)) {
      const oe = new Date(o.getTime() + dur);
      if (oe > from) out.push({ item: ev, start: o, end: oe });
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

const people = (o: Occ) => (o.item.data.participants?.length ? o.item.data.participants : [o.item.owner_id]);
/** Paires d'occurrences qui se chevauchent pour au moins un participant commun. */
export function conflictsOf(occs: Occ[]): Set<string> {
  const bad = new Set<string>();
  const key = (o: Occ) => o.item.id + '@' + o.start.getTime();
  for (let i = 0; i < occs.length; i++) for (let j = i + 1; j < occs.length; j++) {
    const a = occs[i], b = occs[j];
    if (b.start >= a.end) break;
    if (a.item.data.all_day || b.item.data.all_day) continue;
    if (people(a).some((p) => people(b).includes(p))) { bad.add(key(a)); bad.add(key(b)); }
  }
  return bad;
}
export const occKey = (o: Occ) => o.item.id + '@' + o.start.getTime();

/** Créneaux libres communs (indisponibilités + événements), 8 h – 22 h. */
export function freeSlots(occs: Occ[], avail: Item<{ member: string; weekday: number; start: string; end: string }>[], who: string[], minutes: number, days = 14, max = 8) {
  const res: { start: Date; end: Date }[] = [];
  const step = 30 * 60000, len = minutes * 60000;
  let day = startOfDay(new Date());
  for (let k = 0; k < days && res.length < max; k++, day = addDays(day, 1)) {
    for (let t = day.getTime() + 8 * 3600000; t + len <= day.getTime() + 22 * 3600000 && res.length < max; t += step) {
      const s = new Date(t), e = new Date(t + len);
      if (s < new Date()) continue;
      const wd = (s.getDay() + 6) % 7;
      const busyAvail = avail.some((a) => who.includes(a.data.member) && a.data.weekday === wd && (() => {
        const [h1, m1] = a.data.start.split(':').map(Number), [h2, m2] = a.data.end.split(':').map(Number);
        const bs = day.getTime() + (h1 * 60 + m1) * 60000, be = day.getTime() + (h2 * 60 + m2) * 60000;
        return t < be && t + len > bs;
      })());
      if (busyAvail) continue;
      const busyEv = occs.some((o) => !o.item.data.all_day && o.start < e && o.end > s && people(o).some((p) => who.includes(p)));
      if (busyEv) continue;
      res.push({ start: s, end: e });
      t += len - step; // pas de créneaux qui se chevauchent
    }
  }
  return res;
}
