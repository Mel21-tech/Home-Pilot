import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useKind, useMe } from '../lib/data';
import { addDays, fShort, fTime, parse, relDay, sameDay, startOfWeek, today, ymd } from '../lib/dates';
import { expandEvents, useDeadlines } from '../lib/deadlines';
import { eur } from '../lib/money';
import type { ActivityData, EventData, GoalData, RecurringData, SessionData, TaskData } from '../lib/types';
import type { WidgetKind } from '../lib/prefs';
import { goalProgress, toggleTask } from '../modules/shared';
import { Progress } from './ui';
import { useNotifications } from '../lib/notifications';
import { askAssistant } from './Assistant';

function greeting() {
  const h = new Date().getHours();
  return h < 6 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
}
const Empty = ({ text }: { text: string }) => <div className="w-empty"><p>{text}</p></div>;

export function WidgetContent({ kind }: { kind: WidgetKind }) {
  switch (kind) {
    case 'today': return <Today />;
    case 'events': return <Events />;
    case 'tasks': return <Tasks />;
    case 'expenses': return <Expenses />;
    case 'goals': return <Goals />;
    case 'activities': return <Activities />;
    case 'reminders': return <Reminders />;
    case 'notifications': return <Notifs />;
    case 'program': return <Program />;
  }
}

function useUpcoming(days: number) {
  const events = useKind<EventData>('event');
  return useMemo(() => { const s = new Date(); s.setHours(0, 0, 0, 0); return expandEvents(events, s, addDays(s, days)).filter((o) => o.end > new Date()); }, [events, days]);
}

function Today() {
  const { user } = useAuth();
  const me = useMe();
  const occ = useUpcoming(1).filter((o) => sameDay(o.start, new Date()));
  const tasks = useKind<TaskData>('task').filter((t) => !t.data.done && t.data.due && t.data.due <= today() && (!t.data.assignee || t.data.assignee === me.id));
  const dl = useDeadlines(3).filter((d) => d.source !== 'Tâche');
  const d = new Date();
  const parts = [
    occ.length ? `${occ.length} événement${occ.length > 1 ? 's' : ''} aujourd’hui` : 'aucun événement aujourd’hui',
    tasks.length ? `${tasks.length} tâche${tasks.length > 1 ? 's' : ''} à faire` : 'aucune tâche urgente',
    dl.length ? `${dl.length} échéance${dl.length > 1 ? 's' : ''} d’ici 3 jours` : null,
  ].filter(Boolean);
  return (
    <div className="w-today">
      <p className="w-today__date">{d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <h3 className="display w-today__hello">{greeting()}, <span className="gold-text">{user?.name}</span>.</h3>
      <p className="muted">Au programme : {parts.join(', ')}.</p>
      {occ.slice(0, 3).map((o) => <div key={o.item.id + o.start.getTime()} className="w-line"><span className="swatch" style={{ background: o.item.data.color }} /><span>{o.item.data.all_day ? 'Journée' : fTime(o.start)}</span><strong>{o.item.data.title}</strong></div>)}
    </div>
  );
}

function Events() {
  const occ = useUpcoming(30).slice(0, 4);
  if (!occ.length) return <Empty text="Aucun événement dans les 30 prochains jours." />;
  return <div className="w-list">{occ.map((o) => <div key={o.item.id + o.start.getTime()} className="w-line"><span className="swatch" style={{ background: o.item.data.color }} /><span>{sameDay(o.start, new Date()) ? fTime(o.start) : fShort(o.start)}</span><strong>{o.item.data.title}</strong></div>)}</div>;
}

function Tasks() {
  const me = useMe();
  const list = useKind<TaskData>('task').filter((t) => !t.data.done && (t.data.priority === 'haute' || (t.data.due && t.data.due <= ymd(addDays(new Date(), 2)))))
    .sort((a, b) => ((a.data.due ?? '9') < (b.data.due ?? '9') ? -1 : 1)).slice(0, 4);
  if (!list.length) return <Empty text="Aucune tâche urgente." />;
  return <div className="w-list">{list.map((t) => (
    <div key={t.id} className="w-line" onClick={(e) => e.stopPropagation()}>
      <button className="tick" style={{ width: 22, height: 22 }} onClick={() => toggleTask(t, me.id)} aria-label="Terminer" />
      <strong>{t.data.title}</strong>{t.data.due && <span className={`tag ${t.data.due < today() ? 'tag--danger' : ''}`}>{relDay(t.data.due)}</span>}
    </div>
  ))}</div>;
}

function Expenses() {
  const rec = useKind<RecurringData>('recurring').filter((r) => r.data.active && r.data.kind !== 'revenu' && r.data.next <= ymd(addDays(new Date(), 14))).sort((a, b) => (a.data.next < b.data.next ? -1 : 1));
  if (!rec.length) return <Empty text="Rien à payer dans les 14 prochains jours." />;
  return <div className="w-list">
    {rec.slice(0, 4).map((r) => <div key={r.id} className="w-line"><span>{relDay(r.data.next)}</span><strong>{r.data.label}</strong><span className="amount">{eur(r.data.amount)}</span></div>)}
    <small className="muted">Total : {eur(rec.reduce((s, r) => s + r.data.amount, 0))}</small>
  </div>;
}

function Goals() {
  const goals = useKind<GoalData>('goal').slice(0, 3);
  if (!goals.length) return <Empty text="Aucun objectif défini." />;
  return <div className="w-list">{goals.map((g) => <div key={g.id}><div className="w-line"><strong>{g.data.title}</strong><span className="amount">{Math.round(goalProgress(g.data) * 100)} %</span></div><Progress value={goalProgress(g.data) * 100} /></div>)}</div>;
}

function Activities() {
  const me = useMe();
  const acts = useKind<ActivityData>('activity');
  const sess = useKind<SessionData>('session');
  const wk = ymd(startOfWeek(new Date()));
  const week = sess.filter((s) => s.data.date >= wk && s.data.by.includes(me.id));
  if (!acts.length) return <Empty text="Aucune activité enregistrée." />;
  return <div className="w-list">
    <div className="w-line"><strong>{week.length} séance{week.length > 1 ? 's' : ''} cette semaine</strong></div>
    {acts.slice(0, 3).map((a) => { const n = sess.filter((s) => s.parent_id === a.id && s.data.date >= wk).length; return <div key={a.id} className="w-line"><span className="swatch" style={{ background: a.data.color }} /><strong>{a.data.name}</strong><span>{n}{a.data.goal?.per_week ? `/${a.data.goal.per_week}` : ''}</span></div>; })}
  </div>;
}

function Reminders() {
  const nav = useNavigate();
  const dl = useDeadlines(30).filter((d) => d.source !== 'Tâche').slice(0, 4);
  if (!dl.length) return <Empty text="Aucun rappel ni échéance dans les 30 jours." />;
  return <div className="w-list">{dl.map((d) => <div key={d.id} className="w-line" onClick={(e) => { e.stopPropagation(); nav(d.route); }}><span className={`tag ${d.overdue ? 'tag--danger' : ''}`}>{relDay(d.date)}</span><strong>{d.title}</strong></div>)}<small className="muted">{fShort(parse(today()))} → 30 jours</small></div>;
}

function Notifs() {
  const nav = useNavigate();
  const list = useNotifications().filter((n) => !n.read && !n.archived && !n.done).slice(0, 4);
  if (!list.length) return <Empty text="Vous êtes à jour." />;
  return <div className="w-list">{list.map((n) => <div key={n.key} className="w-line" onClick={(e) => { e.stopPropagation(); nav(n.route); }}><span className={`notif__dot ${n.priority === 'high' ? 'is-high' : ''}`} /><strong>{n.title}</strong></div>)}</div>;
}

/** Tableau de bord intelligent : programme du jour hiérarchisé. */
function Program() {
  const me = useMe();
  const nav = useNavigate();
  const occ = useUpcoming(1).filter((o) => sameDay(o.start, new Date()) && (!o.item.data.participants?.length || o.item.data.participants.includes(me.id)));
  const tasks = useKind<TaskData>('task').filter((t) => !t.data.done && (!t.data.assignee || t.data.assignee === me.id) && t.data.due && t.data.due <= today());
  const high = useNotifications().filter((n) => n.priority === 'high' && !n.done && !n.archived && n.category !== 'calendrier' && n.category !== 'tâches');
  type Row = { k: string; when: string; label: string; tone?: string; route: string; sort: number };
  const rows: Row[] = [
    ...high.map((n) => ({ k: n.key, when: '!', label: n.title, tone: 'tag--danger', route: n.route, sort: 0 })),
    ...tasks.filter((t) => t.data.due! < today()).map((t) => ({ k: t.id, when: 'Retard', label: t.data.title, tone: 'tag--danger', route: '/espace/quotidien', sort: 1 })),
    ...occ.map((o) => ({ k: o.item.id + o.start.getTime(), when: o.item.data.all_day ? 'Journée' : fTime(o.start), label: o.item.data.title, route: '/espace/calendrier', sort: 2 + o.start.getHours() / 100 })),
    ...tasks.filter((t) => t.data.due === today()).map((t) => ({ k: t.id, when: 'Auj.', label: t.data.title, tone: t.data.priority === 'haute' ? 'tag--gold' : '', route: '/espace/quotidien', sort: t.data.priority === 'haute' ? 1.5 : 3 })),
  ].sort((a, b) => a.sort - b.sort);
  return (
    <div className="w-list">
      {rows.length ? rows.slice(0, 6).map((r) => <div key={r.k} className="w-line" onClick={(e) => { e.stopPropagation(); nav(r.route); }}><span className={`tag ${r.tone ?? ''}`}>{r.when}</span><strong>{r.label}</strong></div>)
        : <p className="muted" style={{ margin: 0 }}>Journée libre : rien d’urgent ni de prévu.</p>}
      <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={(e) => { e.stopPropagation(); askAssistant('Propose-moi un programme pour aujourd’hui, en hiérarchisant les priorités.'); }}>Programme détaillé par l’assistant</button>
    </div>
  );
}
