import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { db, useData, useKind, useMe, useMembers, type Item } from '../lib/data';
import { addDays, fShort, fTime, relDay, sameDay, today, ymd } from '../lib/dates';
import { expandEvents, useDeadlines } from '../lib/deadlines';
import type { EventData, TaskData } from '../lib/types';
import { taskSummary, taskSummaryText } from '../lib/summary';
import { toggleTask } from '../modules/shared';
import { toast } from './ui';

type Prio =
  | { kind: 'task'; id: string; task: Item<TaskData>; late: boolean }
  | { kind: 'event'; id: string; title: string; when: string; route: string }
  | { kind: 'deadline'; id: string; title: string; when: string; route: string; late: boolean };

/** Les 3 priorités du jour, actionnables sans quitter l'accueil :
 *  tâches en retard, puis tâches du jour, puis prochain rendez-vous ou échéance proche. */
export function Priorities() {
  const nav = useNavigate();
  const me = useMe();
  const members = useMembers();
  const tasks = useKind<TaskData>('task');
  const events = useKind<EventData>('event');
  const deadlines = useDeadlines(7);
  const [busy, setBusy] = useState<string | null>(null);
  const t0 = today();
  const sum = taskSummary(tasks, t0);

  const list = useMemo<Prio[]>(() => {
    const open = tasks.filter((t) => !t.data.done && t.data.due);
    const late = open.filter((t) => t.data.due! < t0).sort((a, b) => (a.data.due! < b.data.due! ? -1 : 1));
    const prioRank = (t: Item<TaskData>) => (t.data.priority === 'haute' ? 0 : t.data.priority === 'basse' ? 2 : 1);
    const todayT = open.filter((t) => t.data.due === t0).sort((a, b) => prioRank(a) - prioRank(b));
    const out: Prio[] = [...late.map((t) => ({ kind: 'task' as const, id: t.id, task: t, late: true })), ...todayT.map((t) => ({ kind: 'task' as const, id: t.id, task: t, late: false }))];
    if (out.length < 3) {
      const s = new Date(); s.setHours(0, 0, 0, 0);
      const next = expandEvents(events, s, addDays(s, 14)).find((o) => o.end > new Date());
      if (next) out.push({ kind: 'event', id: `ev-${next.item.id}-${next.start.getTime()}`, title: next.item.data.title, when: sameDay(next.start, new Date()) ? (next.item.data.all_day ? 'Aujourd’hui' : `Aujourd’hui · ${fTime(next.start)}`) : fShort(next.start), route: '/piece/salon' });
    }
    if (out.length < 3) {
      const d = deadlines.find((x) => x.source !== 'Tâche');
      if (d) out.push({ kind: 'deadline', id: `dl-${d.id}`, title: d.title, when: relDay(d.date), route: d.route, late: d.overdue });
    }
    return out.slice(0, 3);
  }, [tasks, events, deadlines, t0]);

  const other = members.find((m) => m.id !== me.id);
  const offlineNote = () => { if (useData.getState().offline || !navigator.onLine) toast('Hors connexion : c’est noté, ce sera synchronisé au retour du réseau.'); };
  const act = async (id: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(id);
    try { await fn(); offlineNote(); if (ok) toast(ok); }
    catch (e) { toast(`Ça n’a pas pu être enregistré (${(e as Error).message}). Rien n’a changé, réessaie.`, 'err'); }
    setBusy(null);
  };
  const tomorrow = ymd(addDays(new Date(), 1));
  const nameOf = (id?: string | null) => members.find((m) => m.id === id)?.name?.split(' ')[0];

  return (
    <section className="prio card" aria-label="Priorités du jour">
      <div className="prio__head">
        <div>
          <span className="eyebrow">Aujourd’hui</span>
          <p className="prio__sum">{sum.late || sum.dueToday ? taskSummaryText(sum).replace(/^./, (c) => c.toUpperCase()) : 'Rien d’urgent aujourd’hui'}</p>
        </div>
        <button className="prio__all" onClick={() => nav('/piece/cuisine')}>Toutes les tâches →</button>
      </div>
      {list.length === 0 && <p className="muted prio__empty">Journée tranquille : aucune tâche due, aucun rendez-vous proche.</p>}
      <ul className="prio__list">
        <AnimatePresence initial={false}>
          {list.map((p) => (
            <motion.li key={p.id} layout className={`prio__item ${p.kind === 'task' && p.late ? 'is-late' : ''}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}>
              {p.kind === 'task' ? (
                <>
                  <button className="tick prio__tick" disabled={busy === p.id} aria-label={`Marquer « ${p.task.data.title} » comme faite`} onClick={() => act(p.id, () => toggleTask(p.task, me.id))} />
                  <div className="prio__txt">
                    <strong>{p.task.data.title}</strong>
                    <small>{p.late ? `En retard · ${relDay(p.task.data.due!)}` : 'Pour aujourd’hui'}{p.task.data.priority === 'haute' ? ' · prioritaire' : ''}{p.task.data.assignee ? ` · ${p.task.data.assignee === me.id ? 'toi' : nameOf(p.task.data.assignee) ?? ''}` : ''}</small>
                  </div>
                  <div className="prio__acts">
                    <button className="prio__btn" disabled={busy === p.id} onClick={() => act(p.id, () => db.update<TaskData>(p.id, { due: tomorrow }), 'Reportée à demain')}>Demain</button>
                    {other && <button className="prio__btn" disabled={busy === p.id} onClick={() => { const to = p.task.data.assignee === other.id ? me.id : other.id; act(p.id, () => db.update<TaskData>(p.id, { assignee: to }), `Confiée à ${to === me.id ? 'toi' : nameOf(to)}`); }}>
                      {p.task.data.assignee === other.id ? 'Je la prends' : `À ${nameOf(other.id) ?? 'l’autre'}`}
                    </button>}
                  </div>
                </>
              ) : (
                <button className="prio__link" onClick={() => nav(p.route)}>
                  <span className="prio__ico" aria-hidden>{p.kind === 'event' ? '📅' : '⏳'}</span>
                  <div className="prio__txt"><strong>{p.title}</strong><small className={p.kind === 'deadline' && p.late ? 'is-late' : ''}>{p.kind === 'event' ? `Rendez-vous · ${p.when}` : `Échéance · ${p.when}`}</small></div>
                  <span className="prio__go" aria-hidden>›</span>
                </button>
              )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}
