/* Utilitaires de dates (heure locale, français). */
export type Freq = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export interface Recurrence { freq: Freq; interval?: number; until?: string }

export const pad = (n: number) => String(n).padStart(2, '0');
/** Date locale au format AAAA-MM-JJ (jamais toISOString, qui passe en UTC). */
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
/** Parse une date AAAA-MM-JJ (ou AAAA-MM-JJTHH:MM) en heure locale. */
export function parse(s: string): Date {
  const [d, t] = s.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm] = (t ?? '00:00').split(':').map(Number);
  return new Date(y, m - 1, day, hh || 0, mm || 0);
}
export const toLocalInput = (d: Date) => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const addMonths = (d: Date, n: number) => { const x = new Date(d); const day = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() + n); x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return x; };
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const startOfWeek = (d: Date) => { const x = startOfDay(d); const wd = (x.getDay() + 6) % 7; return addDays(x, -wd); };
export const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
export const sameDay = (a: Date, b: Date) => ymd(a) === ymd(b);
export const daysBetween = (a: Date, b: Date) => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86400000);

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', o);
export const fDay = (d: Date) => fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(d);
export const fShort = (d: Date) => fmt({ day: 'numeric', month: 'short' }).format(d);
export const fDate = (s?: string) => (s ? fmt({ day: 'numeric', month: 'short', year: 'numeric' }).format(parse(s)) : '—');
export const fTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const fMonth = (d: Date) => fmt({ month: 'long', year: 'numeric' }).format(d);
export const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

/** « dans 3 j », « aujourd'hui », « il y a 2 j » */
export function relDay(s: string) {
  const n = daysBetween(new Date(), parse(s));
  if (n === 0) return "aujourd'hui";
  if (n === 1) return 'demain';
  if (n === -1) return 'hier';
  return n > 0 ? `dans ${n} j` : `il y a ${-n} j`;
}

export function nextDate(d: Date, r: Recurrence): Date {
  const k = r.interval || 1;
  switch (r.freq) {
    case 'daily': return addDays(d, k);
    case 'weekly': return addDays(d, 7 * k);
    case 'monthly': return addMonths(d, k);
    case 'yearly': return addMonths(d, 12 * k);
    default: return d;
  }
}

/** Occurrences d'un élément récurrent qui commencent dans [from, to). */
export function occurrences(start: Date, r: Recurrence | undefined, from: Date, to: Date, max = 400): Date[] {
  if (!r || r.freq === 'none') return start >= from && start < to ? [start] : [];
  const until = r.until ? addDays(parse(r.until), 1) : null;
  const out: Date[] = [];
  let d = new Date(start), i = 0;
  // avance rapide pour les séries quotidiennes/hebdo
  if ((r.freq === 'daily' || r.freq === 'weekly') && d < from) {
    const step = (r.freq === 'daily' ? 1 : 7) * (r.interval || 1);
    const skip = Math.floor(daysBetween(d, from) / step) - 1;
    if (skip > 0) d = addDays(d, skip * step);
  }
  while (d < to && i++ < max) {
    if (until && d >= until) break;
    if (d >= from) out.push(new Date(d));
    d = nextDate(d, r);
  }
  return out;
}

export const FREQ_LABEL: Record<Freq, string> = { none: 'Jamais', daily: 'Chaque jour', weekly: 'Chaque semaine', monthly: 'Chaque mois', yearly: 'Chaque année' };
