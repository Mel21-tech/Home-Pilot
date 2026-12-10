import { guessRayon } from './rayons';
import { create } from 'zustand';
import { db, useData, type Item, type Member } from './data';
import { supabase } from './supabase';
import { useAuth } from './auth';
import { addDays, parse, today, toLocalInput, ymd } from './dates';
import { expandEvents } from './deadlines';
import { AUTOMATION_LABEL, type AutomationData, type AutomationType } from './notifyCore';
import type { BudgetData, EventData, GoalData, ProjectData, RecurringData, ShoppingData, TaskData, TransactionData, TripData } from './types';
import { projectProgressOf } from './progress';

/* =====================================================================
 * Assistant : construit le contexte envoyé au modèle, appelle la fonction
 * serveur /api/assistant et exécute les actions APRÈS confirmation.
 * ===================================================================== */

export interface Action { id: string; tool: string; input: Record<string, unknown>; status?: 'pending' | 'done' | 'cancelled' | 'error'; error?: string }
export interface Msg { role: 'user' | 'assistant'; content: string; actions?: Action[] }

export const useAssistant = create<{ open: boolean; draft: string; messages: Msg[]; busy: boolean; configured: boolean | null; setOpen: (o: boolean, draft?: string) => void }>((set) => ({
  open: false, draft: '', messages: [], busy: false, configured: null,
  setOpen: (open, draft) => set({ open, ...(draft != null ? { draft } : {}) }),
}));

const of = <T,>(items: Item[], k: string) => items.filter((i) => i.kind === k) as unknown as Item<T>[];

/** Instantané compact des données visibles par l'utilisateur. */
export function buildContext() {
  const { items: map, members, household } = useData.getState();
  const me = useAuth.getState().user!;
  const items = Object.values(map);
  const name = (id?: string | null) => members.find((m) => m.id === id)?.name ?? null;
  const now = new Date();
  const month = today().slice(0, 7);
  const tx = of<TransactionData>(items, 'transaction');
  const occ = expandEvents(of<EventData>(items, 'event'), addDays(now, -1), addDays(now, 45));
  return {
    aujourdhui: `${today()} (${now.toLocaleDateString('fr-FR', { weekday: 'long' })}) ${now.toTimeString().slice(0, 5)}`,
    moi: me.name, maison: household?.name, membres: members.map((m) => m.name),
    evenements: occ.slice(0, 60).map((o) => ({ id: o.item.id, titre: o.item.data.title, debut: toLocalInput(o.start), fin: toLocalInput(o.end), journee: !!o.item.data.all_day, lieu: o.item.data.location, participants: o.item.data.participants.map(name) })),
    taches_ouvertes: of<TaskData>(items, 'task').filter((t) => !t.data.done).slice(0, 60).map((t) => ({ id: t.id, titre: t.data.title, echeance: t.data.due, pour: name(t.data.assignee), priorite: t.data.priority, categorie: t.data.area })),
    paiements_recurrents: of<RecurringData>(items, 'recurring').filter((r) => r.data.active).map((r) => ({ libelle: r.data.label, montant: r.data.amount, prochaine: r.data.next, type: r.data.kind, frequence: r.data.frequency })),
    finances_du_mois: { revenus: sum(tx.filter((t) => t.data.type === 'income' && t.data.date.startsWith(month))), depenses: sum(tx.filter((t) => t.data.type === 'expense' && t.data.date.startsWith(month))) },
    budgets: of<BudgetData>(items, 'budget').map((b) => ({ categorie: b.data.category, budget: b.data.amount, depense: sum(tx.filter((t) => t.data.type === 'expense' && t.data.date.startsWith(month) && t.data.category === b.data.category)) })),
    dernieres_depenses: tx.filter((t) => t.data.type === 'expense').sort((a, b) => (a.data.date < b.data.date ? 1 : -1)).slice(0, 15).map((t) => ({ montant: t.data.amount, categorie: t.data.category, date: t.data.date, description: t.data.description, payeur: name(t.data.payer) })),
    courses: of<ShoppingData>(items, 'shopping').filter((s) => !s.data.checked).map((s) => s.data.name),
    voyages: of<TripData>(items, 'trip').map((t) => ({ destination: t.data.destination, statut: t.data.status, depart: t.data.start, retour: t.data.end, budget: t.data.budget })),
    projets: of<ProjectData>(items, 'project').map((p) => ({ nom: p.data.name, statut: p.data.status, progression: Math.round(projectProgressOf(p.data) * 100) + ' %', prochaine_etape: p.data.steps.find((s) => !s.done)?.label, echeance: p.data.due })),
    objectifs: of<GoalData>(items, 'goal').map((g) => ({ titre: g.data.title, echeance: g.data.deadline, derniere_maj: g.updated_at.slice(0, 10) })),
    documents_qui_expirent: items.filter((i) => i.kind === 'document' && (i.data as { expires?: string }).expires && (i.data as { expires: string }).expires <= ymd(addDays(now, 90))).map((d) => ({ titre: (d.data as { title: string }).title, expire: (d.data as { expires: string }).expires })),
    nos_dates: items.filter((i) => i.kind === 'couple_date').map((d) => ({ titre: (d.data as { title: string }).title, date: (d.data as { date: string }).date })),
    idees_de_sorties: items.filter((i) => i.kind === 'outing' && !(i.data as { done?: boolean }).done).slice(0, 30).map((o) => ({ titre: (o.data as { title: string }).title, type: (o.data as { kind: string }).kind })),
    repas_prevus: items.filter((i) => i.kind === 'meal' && (i.data as { date: string }).date >= today()).slice(0, 14).map((m) => ({ date: (m.data as { date: string }).date, moment: (m.data as { slot: string }).slot, plat: (m.data as { title: string }).title })),
    automatisations: of<AutomationData>(items, 'automation').map((a) => AUTOMATION_LABEL[a.data.type]),
  };
}
const sum = (l: Item<TransactionData>[]) => Math.round(l.reduce((s, t) => s + t.data.amount, 0) * 100) / 100;

export async function ask(text: string) {
  const st = useAssistant.getState();
  const messages: Msg[] = [...st.messages, { role: 'user', content: text }];
  useAssistant.setState({ messages, busy: true, draft: '' });
  try {
    const token = (await supabase?.auth.getSession())?.data.session?.access_token;
    if (!supabase || !token) throw Object.assign(new Error('Assistant disponible une fois Supabase configuré.'), { code: 'nosb' });
    const r = await fetch('./api/assistant', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messages: messages.map((m) => ({ role: m.role, content: m.content || '(actions proposées)' })), context: buildContext() }),
    });
    if (r.status === 404) throw Object.assign(new Error('La fonction serveur /api/assistant est introuvable (application non déployée sur Vercel ?).'), { code: 'nf' });
    const data = await r.json().catch(() => ({}));
    if (r.status === 503 && data.error === 'not_configured') { useAssistant.setState({ configured: false }); throw new Error('L’assistant n’est pas encore configuré : ajoutez la variable ANTHROPIC_API_KEY dans Vercel (voir README).'); }
    if (!r.ok) throw new Error(data.error ?? `Erreur ${r.status}`);
    useAssistant.setState({ configured: true, messages: [...messages, { role: 'assistant', content: data.text ?? '', actions: (data.actions ?? []).map((a: Action) => ({ ...a, status: 'pending' })) }] });
  } catch (e) {
    useAssistant.setState({ messages: [...messages, { role: 'assistant', content: `⚠ ${(e as Error).message}` }] });
  } finally { useAssistant.setState({ busy: false }); }
}

/* ---------------- Exécution des actions (après confirmation) ---------------- */
const memberId = (members: Member[], n?: unknown) => (typeof n === 'string' ? members.find((m) => m.name.toLowerCase() === n.toLowerCase() || m.name.toLowerCase().startsWith(n.toLowerCase()))?.id : undefined);

export function describe(a: Action): string {
  const i = a.input as Record<string, string | number | boolean | string[]>;
  switch (a.tool) {
    case 'create_event': return `Créer l’événement « ${i.title} » le ${fmt(String(i.start))}${i.location ? ' à ' + i.location : ''}`;
    case 'update_event': return `Modifier l’événement${i.title ? ' → « ' + i.title + ' »' : ''}${i.start ? ' au ' + fmt(String(i.start)) : ''}`;
    case 'create_task': return `Créer la tâche « ${i.title} »${i.due ? ' pour le ' + i.due : ''}${i.assignee ? ' (' + i.assignee + ')' : ''}`;
    case 'complete_task': return 'Marquer la tâche comme faite';
    case 'create_reminder': return `Rappel « ${i.title} » le ${fmt(String(i.at))}`;
    case 'add_expense': return `Dépense de ${Number(i.amount).toFixed(2).replace('.', ',')} € — ${i.category}${i.description ? ' (' + i.description + ')' : ''}`;
    case 'add_shopping': return `Ajouter aux courses : ${(i.items as string[]).join(', ')}`;
    case 'add_trip_idea': return `Ajouter « ${i.destination} » aux idées de voyage`;
    case 'add_outing': return `Ajouter l’idée de sortie « ${i.title} »`;
    case 'add_wish': return `Ajouter « ${i.title} » à tes envies`;
    case 'add_couple_date': return `Retenir « ${i.title} » (${fmt(String(i.date))}) chaque année`;
    case 'plan_meal': return `Prévoir « ${i.title} » le ${fmt(String(i.date))} (${i.slot})${(i.ingredients as string[] | undefined)?.length ? ` — ${(i.ingredients as string[]).length} ingrédients` : ''}`;
    case 'add_warranty': return `Enregistrer l’achat « ${i.name} »${i.until ? ' (garantie jusqu’au ' + fmt(String(i.until)) + ')' : ''}`;
    case 'create_automation': return `Activer l’automatisation : ${AUTOMATION_LABEL[i.type as AutomationType] ?? i.type}`;
    default: return a.tool;
  }
}
const fmt = (s: string) => { try { return parse(s).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: s.includes('T') ? 'short' : undefined }); } catch { return s; } };

export async function execute(a: Action) {
  const { members, items } = useData.getState();
  const me = useAuth.getState().user!;
  const i = a.input as Record<string, unknown>;
  switch (a.tool) {
    case 'create_event': {
      const start = String(i.start); const end = i.end ? String(i.end) : toLocalInput(new Date(parse(start).getTime() + 3600000));
      const participants = Array.isArray(i.participants) && i.participants.length ? (i.participants as string[]).map((n) => memberId(members, n)).filter(Boolean) as string[] : [me.id];
      return db.create<EventData>('event', { title: String(i.title), start, end, all_day: !!i.all_day, location: i.location as string | undefined, color: '#e2c497', category: 'Couple', participants, rsvp: {}, recurrence: { freq: 'none' }, reminders: [60], attachments: [], task_ids: [] });
    }
    case 'update_event': {
      if (!items[String(i.event_id)]) throw new Error('Événement introuvable');
      const p: Partial<EventData> = {};
      if (i.title) p.title = String(i.title); if (i.start) p.start = String(i.start); if (i.end) p.end = String(i.end); if (i.location) p.location = String(i.location);
      return db.update<EventData>(String(i.event_id), p);
    }
    case 'create_task': return db.create<TaskData>('task', { title: String(i.title), due: i.due as string | undefined, assignee: memberId(members, i.assignee) ?? me.id, area: (i.area as TaskData['area']) ?? 'autre', priority: 'normale', recurrence: { freq: (i.recurrence as 'none') ?? 'none' }, log: [] });
    case 'complete_task': {
      const t = items[String(i.task_id)] as unknown as Item<TaskData> | undefined;
      if (!t) throw new Error('Tâche introuvable');
      return db.update<TaskData>(t.id, { done: true, log: [...(t.data.log ?? []), { by: me.id, at: new Date().toISOString() }] });
    }
    case 'create_reminder': return db.create('reminder', { title: String(i.title), at: String(i.at), for: [me.id] }, { visibility: 'private' });
    case 'add_expense': {
      const scope = i.scope === 'personal' ? 'personal' : 'common';
      const participants = scope === 'common' ? members.map((m) => m.id) : [me.id];
      return db.create<TransactionData>('transaction', { type: 'expense', amount: Number(i.amount), category: String(i.category), date: (i.date as string) ?? today(), description: i.description as string | undefined, payer: memberId(members, i.payer) ?? me.id, scope, participants, split: scope === 'common' && participants.length > 1 ? { mode: 'equal', shares: {} } : undefined, reimburse: !!i.reimburse }, { visibility: scope === 'personal' ? 'private' : 'household' });
    }
    case 'add_shopping': for (const n of (i.items as string[]) ?? []) await db.create<ShoppingData>('shopping', { name: n, rayon: guessRayon(n), by: me.id }); return;
    case 'add_outing': return db.create('outing', { title: String(i.title), kind: (i.kind as string) ?? 'sortie', place: i.place as string | undefined });
    case 'add_wish': return db.create('wish', { title: String(i.title), for: me.id, price: i.price as number | undefined, link: i.link as string | undefined });
    case 'add_couple_date': return db.create('couple_date', { title: String(i.title), date: String(i.date), type: (i.type as string) ?? 'autre', remind: 7 });
    case 'plan_meal': return db.create('meal', { date: String(i.date), slot: i.slot === 'midi' ? 'midi' : 'soir', title: String(i.title), ingredients: (i.ingredients as string[] | undefined) ?? [] });
    case 'add_warranty': return db.create('warranty', { name: String(i.name), store: i.store as string | undefined, bought: (i.bought as string) ?? today(), until: i.until as string | undefined, price: i.price as number | undefined, files: [] });
    case 'add_trip_idea': return db.create<TripData>('trip', { destination: String(i.destination), status: 'idée', budget: i.budget as number | undefined, photos: [], places: [], packing: [], info: { notes: i.notes as string | undefined } });
    case 'create_automation': return db.create<AutomationData>('automation', { type: i.type as AutomationType, enabled: true, params: { days: i.days as number, title: i.title as string, freq: i.freq as 'weekly', weekday: i.weekday as number, amount: i.amount as number } });
    default: throw new Error('Action inconnue');
  }
}
