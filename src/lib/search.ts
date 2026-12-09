import type { Item } from './data';
import { addDays, parse, startOfWeek, ymd } from './dates';
import type { Deadline } from './deadlines';

/* Recherche globale + compréhension de formulations simples en français. */

export interface Hit { id: string; kind: string; label: string; title: string; sub?: string; route: string; score: number }

const KIND: Record<string, [string, string]> = {
  event: ['Événement', '/espace/calendrier'], transaction: ['Dépense / revenu', '/finances'], recurring: ['Paiement récurrent', '/finances'],
  document: ['Document', '/espace/administration'], procedure: ['Démarche', '/espace/administration'], task: ['Tâche', '/espace/quotidien'],
  message: ['Message', '/messages'], comment: ['Commentaire', '/espace/calendrier'], reminder: ['Rappel', '/espace/personnel'],
  project: ['Projet', '/projets'], trip: ['Voyage', '/espace/vacances'], activity: ['Activité', '/espace/activites'], session: ['Séance', '/espace/activites'],
  vehicle: ['Véhicule', '/espace/vehicules'], vehicle_event: ['Entretien', '/espace/vehicules'], goal: ['Objectif', '/espace/personnel'], habit: ['Habitude', '/espace/quotidien'],
  shopping: ['Course', '/espace/cuisine'], stock: ['Stock', '/espace/cuisine'], note: ['Note', '/espace/personnel'], budget: ['Budget', '/finances'], saving: ['Épargne', '/finances'],
};

export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s€.,-]/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set(['le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'et', 'a', 'au', 'aux', 'en', 'pour', 'que', 'qu', 'quoi', 'je', 'on', 'nous', 'mes', 'mon', 'ma', 'nos', 'notre', 'est', 'ce', 'cette', 'dois', 'doit', 'faut', 'il', 'quel', 'quels', 'quelle', 'quelles', 'y', 'qui', 'sont', 'encore']);

/** Texte indexable d'un élément. */
export function textOf(i: Item): { title: string; body: string } {
  const d = i.data as Record<string, unknown>;
  const title = String(d.title ?? d.name ?? d.label ?? d.destination ?? d.description ?? d.category ?? d.body ?? d.type ?? '');
  const extra = ['description', 'notes', 'location', 'category', 'body', 'country', 'brand', 'model', 'plate', 'sport', 'area', 'garage', 'qty', 'rayon']
    .map((k) => d[k]).filter((v) => typeof v === 'string').join(' ');
  const tags = Array.isArray(d.tags) ? d.tags.join(' ') : '';
  const file = (d.file as { name?: string } | undefined)?.name ?? '';
  return { title, body: `${extra} ${tags} ${file}` };
}

export function fullText(items: Item[], q: string, limit = 40): Hit[] {
  const words = norm(q).split(' ').filter((w) => w.length > 1 && !STOP.has(w));
  if (!words.length) return [];
  const hits: Hit[] = [];
  for (const i of items) {
    const meta = KIND[i.kind];
    if (!meta) continue;
    const { title, body } = textOf(i);
    const t = norm(title), b = norm(body);
    let score = 0;
    for (const w of words) { if (t.includes(w)) score += t.startsWith(w) ? 4 : 3; else if (b.includes(w)) score += 1; else { score = 0; break; } }
    if (score) hits.push({ id: i.id, kind: i.kind, label: meta[0], title: title || meta[0], sub: body.trim().slice(0, 90), route: meta[1], score });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/* ---------- Intentions ---------- */
export interface Range { from: string; to: string; label: string }
export function parseRange(q: string, now = new Date()): Range | null {
  const n = norm(q);
  const t = ymd(now);
  if (/aujourd ?hui|ce jour/.test(n)) return { from: t, to: t, label: 'aujourd’hui' };
  if (/demain/.test(n)) { const d = ymd(addDays(now, 1)); return { from: d, to: d, label: 'demain' }; }
  if (/semaine prochaine/.test(n)) { const s = addDays(startOfWeek(now), 7); return { from: ymd(s), to: ymd(addDays(s, 6)), label: 'la semaine prochaine' }; }
  if (/cette semaine|la semaine|7 jours|sept jours/.test(n)) { const s = startOfWeek(now); return { from: t, to: ymd(addDays(s, 6)), label: 'cette semaine' }; }
  if (/mois prochain/.test(n)) { const s = new Date(now.getFullYear(), now.getMonth() + 1, 1); return { from: ymd(s), to: ymd(new Date(s.getFullYear(), s.getMonth() + 1, 0)), label: 'le mois prochain' }; }
  if (/ce mois|du mois|le mois/.test(n)) return { from: t, to: ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0)), label: 'ce mois-ci' };
  if (/week ?end/.test(n)) { const s = addDays(startOfWeek(now), 5); return { from: ymd(s), to: ymd(addDays(s, 1)), label: 'ce week-end' }; }
  return null;
}

export type Intent =
  | { type: 'pay'; range: Range }
  | { type: 'tasks'; late: boolean }
  | { type: 'events'; range: Range }
  | { type: 'expiring' }
  | { type: 'spent'; range: Range }
  | null;

export function parseIntent(q: string, now = new Date()): Intent {
  const n = norm(q);
  const range = parseRange(q, now);
  if (/(payer|paye|regler|prelev|facture|echeance|a payer)/.test(n)) return { type: 'pay', range: range ?? { from: ymd(now), to: ymd(addDays(now, 30)), label: 'dans les 30 jours' } };
  if (/(depense|depenses|combien.*(depense|claque)|depense)/.test(n) && !/a venir/.test(n)) return { type: 'spent', range: range && range.from <= ymd(now) ? { ...range, from: range.label === 'ce mois-ci' ? ymd(new Date(now.getFullYear(), now.getMonth(), 1)) : ymd(startOfWeek(now)), to: ymd(now) } : { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now), label: 'ce mois-ci' } };
  if (/(tache|taches|a faire|en attente|en retard|menage)/.test(n)) return { type: 'tasks', late: /retard/.test(n) };
  if (/(expire|expiration|perime)/.test(n)) return { type: 'expiring' };
  if (/(rendez|rdv|evenement|agenda|prevu|planning|calendrier)/.test(n) || (range && /(qu.?est.?ce|quoi)/.test(n))) return { type: 'events', range: range ?? { from: ymd(now), to: ymd(addDays(now, 7)), label: 'dans les 7 jours' } };
  return null;
}

export const inRange = (d: string, r: Range) => d >= r.from && d <= r.to;
export const payables = (deadlines: Deadline[], r: Range) => deadlines.filter((d) => d.amount != null && inRange(d.date, r) && d.source === 'Paiement');
export { parse };
