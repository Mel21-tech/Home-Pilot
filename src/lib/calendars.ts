/* Calendriers intégrés (jours fériés, changements d'heure, dates à retenir)
 * et lecture des calendriers externes au format iCalendar (.ics).
 * Sans dépendance navigateur : utilisable aussi côté serveur. */
import { addDays, pad, ymd } from './dates.js';

export interface CalEntry { uid: string; title: string; start: Date; end: Date; allDay: boolean; location?: string; description?: string; url?: string }

/* ------------------------- dates françaises ------------------------- */
/** Dimanche de Pâques (algorithme de Meeus / Butcher). */
export function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}
const lastWeekday = (y: number, month: number, wd: number) => { const d = new Date(y, month + 1, 0); while (d.getDay() !== wd) d.setDate(d.getDate() - 1); return d; };
const nthWeekday = (y: number, month: number, wd: number, n: number) => { const d = new Date(y, month, 1); while (d.getDay() !== wd) d.setDate(d.getDate() + 1); d.setDate(d.getDate() + 7 * (n - 1)); return d; };

/** Les 11 jours fériés de métropole. */
export function holidays(y: number): [Date, string][] {
  const e = easter(y);
  return [
    [new Date(y, 0, 1), 'Jour de l’an'], [addDays(e, 1), 'Lundi de Pâques'], [new Date(y, 4, 1), 'Fête du Travail'],
    [new Date(y, 4, 8), 'Victoire 1945'], [addDays(e, 39), 'Ascension'], [addDays(e, 50), 'Lundi de Pentecôte'],
    [new Date(y, 6, 14), 'Fête nationale'], [new Date(y, 7, 15), 'Assomption'], [new Date(y, 10, 1), 'Toussaint'],
    [new Date(y, 10, 11), 'Armistice 1918'], [new Date(y, 11, 25), 'Noël'],
  ];
}
/** Changements d'heure (dernier dimanche de mars et d'octobre, à 2 h / 3 h). */
export function timeChanges(y: number): [Date, string, string][] {
  const m = lastWeekday(y, 2, 0), o = lastWeekday(y, 9, 0);
  return [
    [new Date(y, 2, m.getDate(), 2), 'Passage à l’heure d’été', 'À 2 h il sera 3 h : on dort une heure de moins.'],
    [new Date(y, 9, o.getDate(), 3), 'Passage à l’heure d’hiver', 'À 3 h il sera 2 h : une heure de sommeil en plus.'],
  ];
}
/** Dates à retenir (fêtes, soldes…). */
export function keyDates(y: number): [Date, string, string?][] {
  const pentecost = addDays(easter(y), 49);
  let mothers = lastWeekday(y, 4, 0);
  if (ymd(mothers) === ymd(pentecost)) mothers = addDays(mothers, 7); // reportée au 1er dimanche de juin
  const thanksgiving = nthWeekday(y, 10, 4, 4);
  const winterSales = nthWeekday(y, 0, 3, 2); // 2e mercredi de janvier
  const summerSales = lastWeekday(y, 5, 3); // dernier mercredi de juin
  return [
    [new Date(y, 1, 14), 'Saint-Valentin', 'Pensez à réserver le resto.'],
    [mothers, 'Fête des mères'], [nthWeekday(y, 5, 0, 3), 'Fête des pères'],
    [new Date(y, 5, 21), 'Fête de la musique'], [new Date(y, 9, 31), 'Halloween'],
    [addDays(thanksgiving, 1), 'Black Friday'], [winterSales, 'Début des soldes d’hiver'], [summerSales, 'Début des soldes d’été'],
    [new Date(y, 11, 24), 'Réveillon de Noël'], [new Date(y, 11, 31), 'Réveillon du Nouvel An'],
  ];
}

export type BuiltinId = 'holidays' | 'dst' | 'keydates';
export const BUILTINS: { id: BuiltinId; name: string; color: string }[] = [
  { id: 'holidays', name: 'Jours fériés', color: '#e8a07a' },
  { id: 'dst', name: 'Changements d’heure', color: '#9fd8d8' },
  { id: 'keydates', name: 'Dates à retenir', color: '#f08fa8' },
];
/** Entrées des calendriers intégrés sur [from, to). */
export function builtinEntries(id: BuiltinId, from: Date, to: Date): CalEntry[] {
  const out: CalEntry[] = [];
  for (let y = from.getFullYear(); y <= to.getFullYear(); y++) {
    const list: [Date, string, string?][] = id === 'holidays' ? holidays(y).map(([d, t]) => [d, t, 'Jour férié']) : id === 'dst' ? timeChanges(y) : keyDates(y);
    for (const [d, title, description] of list) {
      const allDay = id !== 'dst';
      const start = allDay ? new Date(d.getFullYear(), d.getMonth(), d.getDate()) : d;
      if (start >= from && start < to) out.push({ uid: `${id}:${ymd(start)}:${title}`, title, start, end: allDay ? addDays(start, 1) : new Date(start.getTime() + 30 * 60000), allDay, description });
    }
  }
  return out;
}

/* ----------------------------- iCalendar ----------------------------- */
function unfold(text: string) { return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, ''); }
const unescape = (v: string) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
/** Date iCalendar : 20261212, 20261212T203000, 20261212T193000Z (TZID traité comme heure locale). */
function icsDate(v: string): { d: Date; allDay: boolean } | null {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, da, h, mi, s, z] = m;
  if (h == null) return { d: new Date(+y, +mo - 1, +da), allDay: true };
  if (z) return { d: new Date(Date.UTC(+y, +mo - 1, +da, +h, +mi, +(s || 0))), allDay: false };
  return { d: new Date(+y, +mo - 1, +da, +h, +mi, +(s || 0)), allDay: false };
}
/** Lit un fichier .ics et renvoie ses événements sur [from, to) (répétitions simples comprises). */
export function parseICS(text: string, from: Date, to: Date): CalEntry[] {
  const out: CalEntry[] = [];
  const blocks = unfold(text).split('BEGIN:VEVENT').slice(1);
  for (const b of blocks) {
    const body = b.split('END:VEVENT')[0];
    const f: Record<string, { v: string; p: string }> = {};
    for (const line of body.split('\n')) {
      const i = line.indexOf(':'); if (i < 0) continue;
      const [name, ...params] = line.slice(0, i).split(';');
      if (!(name in f)) f[name.toUpperCase()] = { v: line.slice(i + 1).trim(), p: params.join(';') };
    }
    if (f.STATUS?.v === 'CANCELLED') continue;
    const s = f.DTSTART && icsDate(f.DTSTART.v); if (!s) continue;
    const e = (f.DTEND && icsDate(f.DTEND.v)) || null;
    const dur = e ? Math.max(e.d.getTime() - s.d.getTime(), 0) : s.allDay ? 86400000 : 60 * 60000;
    const base = { uid: f.UID?.v ?? `${f.SUMMARY?.v}@${f.DTSTART.v}`, title: unescape(f.SUMMARY?.v ?? 'Événement'), allDay: s.allDay,
      location: f.LOCATION ? unescape(f.LOCATION.v) : undefined, description: f.DESCRIPTION ? unescape(f.DESCRIPTION.v).slice(0, 600) : undefined, url: f.URL?.v };
    const starts: Date[] = [];
    const rr = f.RRULE?.v;
    if (rr) {
      const r = Object.fromEntries(rr.split(';').map((x) => x.split('='))) as Record<string, string>;
      const step = Math.max(1, +(r.INTERVAL || 1));
      const until = r.UNTIL ? icsDate(r.UNTIL)?.d : null;
      const count = r.COUNT ? +r.COUNT : 500;
      let d = new Date(s.d);
      for (let n = 0; n < count && d < to && n < 800; n++) {
        if (until && d > until) break;
        if (d.getTime() + dur > from.getTime()) starts.push(new Date(d));
        if (r.FREQ === 'DAILY') d = addDays(d, step); else if (r.FREQ === 'WEEKLY') d = addDays(d, 7 * step);
        else if (r.FREQ === 'MONTHLY') { d = new Date(d); d.setMonth(d.getMonth() + step); } else if (r.FREQ === 'YEARLY') { d = new Date(d); d.setFullYear(d.getFullYear() + step); } else break;
      }
    } else if (s.d < to && s.d.getTime() + dur > from.getTime()) starts.push(s.d);
    for (const st of starts) out.push({ ...base, uid: `${base.uid}@${st.getTime()}`, start: st, end: new Date(st.getTime() + (dur || 60 * 60000)) });
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/* --------------------------- export .ics ---------------------------- */
const icsEsc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const stamp = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const dayStamp = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
/** Plie les lignes à 75 caractères comme le veut la norme. */
const fold = (l: string) => l.length <= 74 ? l : l.match(/.{1,73}/g)!.join('\r\n ');
export function toICS(name: string, entries: CalEntry[]) {
  const now = stamp(new Date());
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Home Pilot//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${icsEsc(name)}`, 'X-WR-TIMEZONE:Europe/Paris', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  for (const e of entries) {
    lines.push('BEGIN:VEVENT', `UID:${icsEsc(e.uid)}@home-pilot`, `DTSTAMP:${now}`);
    if (e.allDay) lines.push(`DTSTART;VALUE=DATE:${dayStamp(e.start)}`, `DTEND;VALUE=DATE:${dayStamp(e.end > e.start ? e.end : addDays(e.start, 1))}`);
    else lines.push(`DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`);
    lines.push(`SUMMARY:${icsEsc(e.title)}`);
    if (e.location) lines.push(`LOCATION:${icsEsc(e.location)}`);
    if (e.description) lines.push(`DESCRIPTION:${icsEsc(e.description)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
