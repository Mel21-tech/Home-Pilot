/* Calendriers supplémentaires affichés dans le calendrier du foyer :
 * - intégrés (jours fériés, changements d'heure, dates à retenir) ;
 * - abonnements à des liens .ics (matchs, vacances scolaires, agenda pro…).
 * Ils sont en lecture seule : on les affiche, on ne les modifie pas. */
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { supabase } from './supabase';
import { useKind, type Item } from './data';
import { BUILTINS, builtinEntries, parseICS, type BuiltinId, type CalEntry } from './calendars';
import type { EventData } from './types';
import { toLocalInput } from './dates';

export interface CalSubData { name: string; url: string; color: string; enabled: boolean }
export interface FeedData { token: string }

const KEY = 'hp.cal.builtins';
const read = (): Record<BuiltinId, boolean> => { try { return { holidays: true, dst: true, keydates: true, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { holidays: true, dst: true, keydates: true }; } };
export const useBuiltins = create<{ on: Record<BuiltinId, boolean>; toggle: (id: BuiltinId) => void }>((set, get) => ({
  on: read(),
  toggle: (id) => { const on = { ...get().on, [id]: !get().on[id] }; try { localStorage.setItem(KEY, JSON.stringify(on)); } catch { /* */ } set({ on }); },
}));

/* --- cache des liens .ics (30 min en mémoire, 12 h hors ligne) --- */
const mem = new Map<string, { at: number; text: string }>();
const inflight = new Map<string, Promise<string>>();
export const calErrors = create<Record<string, string | undefined>>(() => ({}));
async function fetchICS(url: string, force = false): Promise<string> {
  const hit = mem.get(url);
  if (!force && hit && Date.now() - hit.at < 30 * 60000) return hit.text;
  if (!force && inflight.has(url)) return inflight.get(url)!;
  const p = (async () => {
    const token = (await supabase?.auth.getSession())?.data.session?.access_token;
    if (!token) throw new Error('Disponible une fois connecté au serveur.');
    const r = await fetch(`./api/ics?url=${encodeURIComponent(url)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Erreur ${r.status}`);
    const text = await r.text();
    mem.set(url, { at: Date.now(), text });
    try { localStorage.setItem('hp.ics.' + url, JSON.stringify({ at: Date.now(), text: text.slice(0, 1_500_000) })); } catch { /* quota */ }
    return text;
  })().catch((e) => {
    try { const c = JSON.parse(localStorage.getItem('hp.ics.' + url) || 'null'); if (c && Date.now() - c.at < 12 * 3600000) { mem.set(url, c); return c.text as string; } } catch { /* */ }
    throw e;
  }).finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}
/** Teste un lien avant de l'enregistrer : renvoie le nombre d'événements à venir. */
export async function testICS(url: string) {
  const text = await fetchICS(url, true);
  const now = new Date();
  return parseICS(text, now, new Date(now.getTime() + 400 * 86400000)).length;
}

/** Fausse fiche « événement » (lecture seule) pour réutiliser l'affichage du calendrier. */
export interface ExtMeta { source: string; color: string; url?: string; description?: string }
export type ExtItem = Item<EventData> & { ext: ExtMeta };
const toItem = (e: CalEntry, source: string, color: string): ExtItem => ({
  id: 'x:' + e.uid, household_id: '', kind: 'event', owner_id: '', visibility: 'household', shared_with: [], parent_id: null, created_at: '', updated_at: '', deleted_at: null,
  data: { title: e.title, start: toLocalInput(e.start), end: toLocalInput(e.end), all_day: e.allDay, location: e.location, description: e.description, color, participants: [], category: source },
  ext: { source, color, url: e.url, description: e.description },
});
export const isExt = (i: Item<EventData>): i is ExtItem => i.id.startsWith('x:');

/** Événements des calendriers supplémentaires sur [from, to). */
export function useExternalEvents(from: Date, to: Date): ExtItem[] {
  const on = useBuiltins((s) => s.on);
  const subs = useKind<CalSubData>('calendar_sub').filter((s) => s.data.enabled);
  const dates = useKind<{ title: string; date: string; type?: string }>('couple_date');
  const [texts, setTexts] = useState<Record<string, string>>({});
  const key = subs.map((s) => s.data.url).join('|');
  useEffect(() => {
    let live = true;
    subs.forEach((s) => fetchICS(s.data.url)
      .then((t) => { if (live) { setTexts((x) => (x[s.data.url] === t ? x : { ...x, [s.data.url]: t })); calErrors.setState({ [s.id]: undefined }); } })
      .catch((e) => calErrors.setState({ [s.id]: (e as Error).message })));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const f = from.getTime(), t = to.getTime();
  return useMemo(() => {
    const out: ExtItem[] = [];
    for (const b of BUILTINS) if (on[b.id]) builtinEntries(b.id, new Date(f), new Date(t)).forEach((e) => out.push(toItem(e, b.name, b.color)));
    // Nos dates (anniversaires, rencontre…) : chaque année
    for (const d of dates) {
      if (!d.data.date) continue;
      const o = new Date(d.data.date + 'T00:00');
      for (let y = new Date(f).getFullYear(); y <= new Date(t).getFullYear(); y++) {
        const st = new Date(y, o.getMonth(), o.getDate());
        if (st.getTime() >= f && st.getTime() < t) { const n = y - o.getFullYear(); out.push(toItem({ uid: `cd:${d.id}:${y}`, title: `${d.data.type === 'anniversaire' ? '🎂' : d.data.type === 'rencontre' ? '💞' : d.data.type === 'mariage' ? '💍' : '⭐'} ${d.data.title}${n > 0 && d.data.type !== 'fête' ? ` (${n} an${n > 1 ? 's' : ''})` : ''}`, start: st, end: new Date(y, o.getMonth(), o.getDate() + 1), allDay: true }, 'Nos dates', '#f08fa8')); }
      }
    }
    for (const s of subs) { const tx = texts[s.data.url]; if (tx) parseICS(tx, new Date(f), new Date(t)).forEach((e) => out.push(toItem(e, s.data.name, s.data.color))); }
    return out;
  }, [on, texts, key, f, t, dates]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Jeton secret du flux à ajouter sur l'iPhone (48 caractères hexadécimaux). */
export function newFeedToken() {
  const b = new Uint8Array(24); crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
