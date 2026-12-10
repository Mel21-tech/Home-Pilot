/* =====================================================================
 * Moteur de notifications et d'automatisations — PUR (aucune API navigateur).
 * Utilisé à la fois par l'application et par la fonction serveur quotidienne
 * (api/daily.ts) pour les notifications push et e-mail.
 * ===================================================================== */
import type { Item } from './model';
import type {
  BudgetData, DocumentData, EventData, GoalData, ProjectData, RecurringData, ReminderData,
  StockData, TaskData, TransactionData, VehicleData,
} from './types';
import { addDays, daysBetween, occurrences, parse, startOfWeek, ymd } from './dates.js';

export type NotifCategory = 'finances' | 'calendrier' | 'maison' | 'messages' | 'tâches' | 'projets';
export const CATEGORIES: { id: NotifCategory; label: string }[] = [
  { id: 'finances', label: 'Finances' }, { id: 'calendrier', label: 'Calendrier' }, { id: 'maison', label: 'Maison' },
  { id: 'messages', label: 'Messages' }, { id: 'tâches', label: 'Tâches' }, { id: 'projets', label: 'Projets' },
];

export interface Notif {
  key: string;            // identifiant stable (évite les doublons)
  category: NotifCategory;
  title: string;
  body?: string;
  route: string;
  priority: 'high' | 'normal';
  at: string;             // date ISO de référence
  actionable: boolean;    // va dans la boîte « À traiter »
}

export interface NotifPrefs {
  enabled: boolean;
  categories: Record<NotifCategory, boolean>;
  frequency: 'instant' | 'daily' | 'weekly';
  hour: number;           // heure d'envoi des récapitulatifs
  channels: { inapp: boolean; push: boolean; email: boolean };
  /** brief du matin (météo, rendez-vous, tâches, échéances) — activé par défaut */
  brief?: boolean;
  /** ville pour la météo du brief */
  city?: string;
}
export const DEFAULT_PREFS: NotifPrefs = {
  enabled: true,
  categories: { finances: true, calendrier: true, maison: true, messages: true, tâches: true, projets: true },
  frequency: 'instant', hour: 8,
  channels: { inapp: true, push: false, email: false },
};

export type AutomationType = 'deadline_reminder' | 'recurring_task' | 'goal_stale' | 'weekly_recap' | 'expense_threshold';
export interface AutomationData {
  type: AutomationType; enabled: boolean; label?: string;
  params: { days?: number; title?: string; area?: string; assignee?: string | null; freq?: 'daily' | 'weekly' | 'monthly'; weekday?: number; amount?: number; category?: string };
  last_run?: string;
}
export const AUTOMATION_LABEL: Record<AutomationType, string> = {
  deadline_reminder: 'Rappel avant chaque échéance',
  recurring_task: 'Créer une tâche récurrente',
  goal_stale: 'Alerte quand un objectif n’avance plus',
  weekly_recap: 'Récapitulatif de la semaine',
  expense_threshold: 'Alerte quand une dépense dépasse un seuil',
};

const ofKind = <T,>(items: Item[], k: string) => items.filter((i) => i.kind === k) as unknown as Item<T>[];

/** Règle de visibilité (identique aux règles RLS de la base). */
export function canSee(i: Item, uid: string) {
  return i.visibility === 'household' || i.owner_id === uid || (i.visibility === 'members' && i.shared_with.includes(uid));
}

const iso = (d: Date) => d.toISOString();
const fmtDay = (s: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(parse(s));
const euro = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n);
const rel = (days: number) => (days < 0 ? `en retard de ${-days} j` : days === 0 ? "aujourd'hui" : days === 1 ? 'demain' : `dans ${days} j`);

/**
 * Calcule toutes les notifications pertinentes pour un membre.
 * @param items éléments de la maison (non supprimés)
 * @param uid   membre concerné
 * @param lastSeen dernière lecture de chaque conversation (messages non lus)
 */
export function computeNotifications(all: Item[], uid: string, now = new Date(), lastSeen: Record<string, string> = {}, muted: string[] = []): Notif[] {
  const items = all.filter((i) => !i.deleted_at && canSee(i, uid));
  const out: Notif[] = [];
  const today = ymd(now);
  const push = (n: Notif) => out.push(n);
  const of = <T,>(k: string) => ofKind<T>(items, k);

  // --- Finances : paiements récurrents
  for (const r of of<RecurringData>('recurring')) {
    if (!r.data.active || r.data.kind === 'revenu') continue;
    const d = daysBetween(now, parse(r.data.next));
    if (d <= (r.data.kind === 'abonnement' ? 7 : 3)) push({ key: `rec:${r.id}:${r.data.next}`, category: 'finances', title: `${r.data.label} — ${euro(r.data.amount)}`, body: `Échéance ${rel(d)} (${fmtDay(r.data.next)})`, route: '/finances', priority: d < 0 ? 'high' : 'normal', at: iso(parse(r.data.next)), actionable: true });
  }
  // --- Finances : budgets
  const month = today.slice(0, 7);
  const tx = of<TransactionData>('transaction');
  for (const b of of<BudgetData>('budget')) {
    const used = tx.filter((t) => t.data.type === 'expense' && t.data.date.startsWith(month) && t.data.category === b.data.category).reduce((s, t) => s + t.data.amount, 0);
    const pct = b.data.amount ? (used / b.data.amount) * 100 : 0;
    if (pct >= (b.data.alert ?? 80)) push({ key: `budget:${b.id}:${month}:${pct >= 100 ? 'over' : 'warn'}`, category: 'finances', title: pct >= 100 ? `Budget « ${b.data.category} » dépassé` : `Budget « ${b.data.category} » à ${Math.round(pct)} %`, body: `${euro(used)} sur ${euro(b.data.amount)}`, route: '/finances', priority: pct >= 100 ? 'high' : 'normal', at: iso(now), actionable: false });
  }
  // --- Calendrier : prochaines 24 h + conflits sur 7 jours
  const events = of<EventData>('event');
  const mine = (e: Item<EventData>) => (e.data.participants?.length ? e.data.participants.includes(uid) : e.owner_id === uid);
  const occ: { e: Item<EventData>; s: Date; en: Date }[] = [];
  for (const e of events) {
    const s = parse(e.data.start), en = parse(e.data.end || e.data.start);
    const dur = Math.max(en.getTime() - s.getTime(), 15 * 60000);
    for (const o of occurrences(s, e.data.recurrence, addDays(now, -1), addDays(now, 7))) occ.push({ e, s: o, en: new Date(o.getTime() + dur) });
  }
  for (const o of occ) {
    const h = (o.s.getTime() - now.getTime()) / 3600000;
    if (mine(o.e) && h >= 0 && h <= 24) push({ key: `ev:${o.e.id}:${o.s.getTime()}`, category: 'calendrier', title: o.e.data.title, body: o.e.data.all_day ? `Toute la journée — ${fmtDay(ymd(o.s))}` : `À ${String(o.s.getHours()).padStart(2, '0')}:${String(o.s.getMinutes()).padStart(2, '0')}${o.e.data.location ? ' — ' + o.e.data.location : ''}`, route: '/espace/calendrier', priority: h <= 2 ? 'high' : 'normal', at: iso(o.s), actionable: false });
    if (mine(o.e) && o.e.data.participants?.includes(uid) && !o.e.data.rsvp?.[uid] && o.e.owner_id !== uid && o.s > now) push({ key: `rsvp:${o.e.id}`, category: 'calendrier', title: `Serez-vous présent à « ${o.e.data.title} » ?`, body: fmtDay(ymd(o.s)), route: '/espace/calendrier', priority: 'normal', at: iso(o.s), actionable: true });
  }
  const sorted = occ.filter((o) => mine(o.e) && !o.e.data.all_day && o.en > now).sort((a, b) => a.s.getTime() - b.s.getTime());
  for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length && sorted[j].s < sorted[i].en; j++) {
    const a = sorted[i], b = sorted[j];
    if (a.e.id === b.e.id) continue;
    push({ key: `conflict:${a.e.id}:${b.e.id}:${a.s.getTime()}`, category: 'calendrier', title: 'Conflit d’agenda', body: `« ${a.e.data.title} » et « ${b.e.data.title} » se chevauchent le ${fmtDay(ymd(a.s))}`, route: '/espace/calendrier', priority: 'high', at: iso(a.s), actionable: true });
  }
  // --- Tâches
  for (const t of of<TaskData>('task')) {
    if (t.data.done || !t.data.due) continue;
    if (t.data.assignee && t.data.assignee !== uid) continue;
    const d = daysBetween(now, parse(t.data.due));
    if (d <= 0) push({ key: `task:${t.id}:${t.data.due}`, category: 'tâches', title: t.data.title, body: d < 0 ? `En retard de ${-d} jour(s)` : 'À faire aujourd’hui', route: '/espace/quotidien', priority: d < 0 || t.data.priority === 'haute' ? 'high' : 'normal', at: iso(parse(t.data.due)), actionable: true });
  }
  for (const r of of<ReminderData>('reminder')) {
    if (r.data.done || (r.data.for?.length && !r.data.for.includes(uid))) continue;
    if (parse(r.data.at).getTime() <= now.getTime() + 3600000) push({ key: `rem:${r.id}`, category: 'tâches', title: r.data.title, body: `Rappel — ${fmtDay(r.data.at.slice(0, 10))}`, route: '/espace/personnel', priority: 'normal', at: iso(parse(r.data.at)), actionable: true });
  }
  // --- Maison : documents, véhicules, stocks
  for (const doc of of<DocumentData>('document')) {
    if (!doc.data.expires) continue;
    const d = daysBetween(now, parse(doc.data.expires));
    if (d <= (doc.data.remind_days ?? 30)) push({ key: `doc:${doc.id}:${doc.data.expires}`, category: 'maison', title: `${doc.data.title} ${d < 0 ? 'a expiré' : 'expire bientôt'}`, body: `Expiration ${rel(d)}`, route: '/espace/administration', priority: d < 7 ? 'high' : 'normal', at: iso(parse(doc.data.expires)), actionable: true });
  }
  for (const v of of<VehicleData>('vehicle')) {
    for (const [label, date] of [['Contrôle technique', v.data.ct_due], ['Assurance', v.data.insurance_due], ['Révision', v.data.service_due]] as const) {
      if (!date) continue;
      const d = daysBetween(now, parse(date));
      if (d <= 30) push({ key: `veh:${v.id}:${label}:${date}`, category: 'maison', title: `${label} — ${v.data.name}`, body: `Échéance ${rel(d)}`, route: '/espace/vehicules', priority: d < 7 ? 'high' : 'normal', at: iso(parse(date)), actionable: true });
    }
  }
  // --- Nous deux : dates à ne pas oublier (anniversaires, rencontre…)
  for (const c of of<{ title: string; date: string; remind?: number }>('couple_date')) {
    if (!c.data.date) continue;
    const o = parse(c.data.date);
    let n = new Date(now.getFullYear(), o.getMonth(), o.getDate());
    if (daysBetween(now, n) < 0) n = new Date(now.getFullYear() + 1, o.getMonth(), o.getDate());
    const d = daysBetween(now, n);
    if (d <= (c.data.remind ?? 7)) push({ key: `cdate:${c.id}:${n.getFullYear()}`, category: 'calendrier', title: d === 0 ? `C’est aujourd’hui : ${c.data.title} 🎉` : `${c.data.title} ${rel(d)}`, body: fmtDay(ymd(n)), route: '/espace/nous-deux', priority: d <= 1 ? 'high' : 'normal', at: iso(n), actionable: false });
  }
  // --- Garanties qui se terminent
  for (const w of of<{ name: string; until?: string }>('warranty')) {
    if (!w.data.until) continue;
    const d = daysBetween(now, parse(w.data.until));
    if (d >= 0 && d <= 30) push({ key: `war:${w.id}:${w.data.until}`, category: 'maison', title: `Garantie « ${w.data.name} » : fin ${rel(d)}`, body: 'Un souci avec l’appareil ? C’est le moment de le faire réparer gratuitement.', route: '/espace/administration', priority: d < 7 ? 'high' : 'normal', at: iso(parse(w.data.until)), actionable: true });
  }
  for (const s of of<StockData>('stock')) {
    if (s.data.min != null && s.data.qty <= s.data.min) push({ key: `stock:${s.id}:${s.data.qty}`, category: 'maison', title: `Stock bas : ${s.data.name}`, body: `Il en reste ${s.data.qty}${s.data.unit ? ' ' + s.data.unit : ''}`, route: '/espace/cuisine', priority: 'normal', at: iso(now), actionable: false });
  }
  // --- Projets & objectifs
  for (const g of of<GoalData>('goal')) {
    if (g.data.deadline && daysBetween(now, parse(g.data.deadline)) < 0) push({ key: `goal-late:${g.id}`, category: 'projets', title: `Objectif « ${g.data.title} » : échéance dépassée`, route: '/espace/personnel', priority: 'normal', at: iso(parse(g.data.deadline)), actionable: true });
  }
  for (const p of of<ProjectData>('project')) {
    if (p.data.status === 'terminé') continue;
    for (const st of p.data.steps) if (!st.done && st.due && st.due < today) push({ key: `step:${p.id}:${st.id}`, category: 'projets', title: `${p.data.name} : étape en retard`, body: st.label, route: '/projets', priority: 'normal', at: iso(parse(st.due)), actionable: true });
  }
  // --- Messages non lus (3 derniers jours)
  const since = addDays(now, -3).toISOString();
  const unread = items.filter((m) => (m.kind === 'message' || m.kind === 'comment') && m.owner_id !== uid && m.created_at > since && m.created_at > (lastSeen[channelOf(m)] ?? '') && !muted.includes(channelOf(m)));
  const byChan = new Map<string, Item[]>();
  unread.forEach((m) => byChan.set(channelOf(m), [...(byChan.get(channelOf(m)) ?? []), m]));
  byChan.forEach((list, ch) => push({ key: `msg:${ch}:${list[list.length - 1].id}`, category: 'messages', title: list.length > 1 ? `${list.length} nouveaux messages` : 'Nouveau message', body: String((list[list.length - 1].data as { body?: string }).body ?? 'Pièce jointe').slice(0, 120), route: `/messages?c=${encodeURIComponent(ch)}`, priority: 'normal', at: list[list.length - 1].created_at, actionable: false }));

  // --- Automatisations
  out.push(...runAutomationNotifs(items, uid, now));
  // dédoublonnage
  const seen = new Set<string>();
  return out.filter((n) => (seen.has(n.key) ? false : (seen.add(n.key), true))).sort((a, b) => (a.priority === b.priority ? (a.at < b.at ? -1 : 1) : a.priority === 'high' ? -1 : 1));
}

export function channelOf(m: Item): string {
  if (m.kind === 'comment') return `event:${m.parent_id}`;
  return String((m.data as { channel?: string }).channel ?? 'general');
}

/** Notifications produites par les automatisations actives. */
export function runAutomationNotifs(items: Item[], uid: string, now = new Date()): Notif[] {
  const out: Notif[] = [];
  const today = ymd(now);
  for (const a of ofKind<AutomationData>(items, 'automation')) {
    if (!a.data.enabled) continue;
    const p = a.data.params;
    switch (a.data.type) {
      case 'deadline_reminder': {
        const days = p.days ?? 3;
        for (const r of ofKind<RecurringData>(items, 'recurring')) {
          if (!r.data.active) continue;
          const d = daysBetween(now, parse(r.data.next));
          if (d >= 0 && d <= days) out.push({ key: `auto:${a.id}:${r.id}:${r.data.next}`, category: 'finances', title: `Rappel : ${r.data.label}`, body: `${euro(r.data.amount)} ${rel(d)}`, route: '/finances', priority: 'normal', at: iso(now), actionable: true });
        }
        for (const t of ofKind<TaskData>(items, 'task')) {
          if (t.data.done || !t.data.due || (t.data.assignee && t.data.assignee !== uid)) continue;
          const d = daysBetween(now, parse(t.data.due));
          if (d > 0 && d <= days) out.push({ key: `auto:${a.id}:${t.id}:${t.data.due}`, category: 'tâches', title: `Bientôt : ${t.data.title}`, body: rel(d), route: '/espace/quotidien', priority: 'normal', at: iso(now), actionable: false });
        }
        break;
      }
      case 'goal_stale': {
        const days = p.days ?? 14;
        for (const g of ofKind<GoalData>(items, 'goal')) {
          const done = g.data.metric.type === 'number' ? (g.data.metric.current ?? 0) >= (g.data.metric.target ?? Infinity) : g.data.subgoals.length > 0 && g.data.subgoals.every((s) => s.done);
          const idle = daysBetween(new Date(g.updated_at), now);
          if (!done && idle >= days) out.push({ key: `auto:${a.id}:${g.id}:${g.updated_at.slice(0, 10)}`, category: 'projets', title: `« ${g.data.title} » n’avance plus`, body: `Aucune mise à jour depuis ${idle} jours`, route: '/espace/personnel', priority: 'normal', at: iso(now), actionable: true });
        }
        break;
      }
      case 'weekly_recap': {
        if (now.getDay() !== (p.weekday ?? 0)) break;
        const wk = ymd(startOfWeek(now));
        const tasks = ofKind<TaskData>(items, 'task');
        const done = tasks.reduce((n, t) => n + (t.data.log ?? []).filter((l) => l.at.slice(0, 10) >= wk).length, 0);
        const spent = (ofKind<TransactionData>(items, 'transaction')).filter((t) => t.data.type === 'expense' && t.data.date >= wk).reduce((s, t) => s + t.data.amount, 0);
        const open = tasks.filter((t) => !t.data.done).length;
        out.push({ key: `auto:${a.id}:${today}`, category: 'tâches', title: 'Récapitulatif de la semaine', body: `${done} tâche(s) réalisée(s), ${open} en attente, ${euro(spent)} dépensés.`, route: '/', priority: 'normal', at: iso(now), actionable: false });
        break;
      }
      case 'expense_threshold': {
        const lim = p.amount ?? 100;
        for (const t of ofKind<TransactionData>(items, 'transaction')) {
          if (t.data.type !== 'expense' || t.data.amount < lim || (p.category && t.data.category !== p.category)) continue;
          if (daysBetween(parse(t.data.date), now) > 7) continue;
          out.push({ key: `auto:${a.id}:${t.id}`, category: 'finances', title: `Dépense de ${euro(t.data.amount)}`, body: `${t.data.description || t.data.category} — au-dessus de votre seuil de ${euro(lim)}`, route: '/finances', priority: 'high', at: t.created_at, actionable: false });
        }
        break;
      }
      case 'recurring_task': break; // action : voir dueRecurringTasks()
    }
  }
  return out;
}

/** Automatisations « créer une tâche récurrente » à exécuter maintenant. */
export function dueRecurringTasks(items: Item[], now = new Date()): { automation: Item<AutomationData>; task: TaskData }[] {
  const today = ymd(now);
  const res: { automation: Item<AutomationData>; task: TaskData }[] = [];
  for (const a of ofKind<AutomationData>(items, 'automation')) {
    if (!a.data.enabled || a.data.type !== 'recurring_task' || !a.data.params.title) continue;
    const last = a.data.last_run;
    const f = a.data.params.freq ?? 'weekly';
    const due = !last || (f === 'daily' ? last < today : f === 'weekly' ? daysBetween(parse(last), now) >= 7 : last.slice(0, 7) < today.slice(0, 7));
    const open = ofKind<TaskData>(items, 'task').some((t) => !t.data.done && t.data.title === a.data.params.title);
    if (due && !open) res.push({ automation: a, task: { title: a.data.params.title, area: (a.data.params.area as TaskData['area']) ?? 'ménage', assignee: a.data.params.assignee ?? null, due: today, priority: 'normale', log: [] } });
  }
  return res;
}

/** Filtre selon les préférences d'un membre. */
export function applyPrefs(list: Notif[], prefs: NotifPrefs) {
  if (!prefs.enabled) return [];
  return list.filter((n) => prefs.categories[n.category] !== false);
}
