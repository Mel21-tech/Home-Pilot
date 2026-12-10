// heure de Paris pour interpréter les dates des événements (le serveur tourne en UTC)
process.env.TZ = 'Europe/Paris';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { addDays, occurrences, parse } from '../src/lib/dates.js';
import { toICS, type CalEntry } from '../src/lib/calendars.js';
import type { Item } from '../src/lib/model';
import type { EventData } from '../src/lib/types';

/**
 * Flux iCalendar d'un membre, pour s'abonner depuis l'iPhone (Réglages →
 * Calendrier → Comptes → Ajouter un calendrier avec abonnement) ou Google Agenda.
 * Le lien contient un jeton secret créé dans Home Pilot ; on peut le
 * régénérer à tout moment (l'ancien lien cesse alors de marcher).
 * On n'y met que les événements que ce membre a le droit de voir.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const t = String(req.query.t ?? '');
  if (!/^[a-f0-9]{48}$/.test(t)) return res.status(404).send('Introuvable');
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) return res.status(503).send('Service non configuré');
  const sb = createClient(url, service, { auth: { persistSession: false } });

  const { data: feeds } = await sb.from('items').select('household_id, owner_id').eq('kind', 'ics_feed').is('deleted_at', null).eq('data->>token', t).limit(1);
  const feed = feeds?.[0];
  if (!feed) return res.status(404).send('Introuvable');
  const { data: member } = await sb.from('household_members').select('user_id').eq('household_id', feed.household_id).eq('user_id', feed.owner_id).maybeSingle();
  if (!member) return res.status(404).send('Introuvable');

  const { data } = await sb.from('items').select('*').eq('household_id', feed.household_id).eq('kind', 'event').is('deleted_at', null).limit(5000);
  const me = feed.owner_id as string;
  const visible = ((data ?? []) as Item<EventData>[]).filter((i) => i.visibility === 'household' || i.owner_id === me || (i.visibility === 'members' && i.shared_with?.includes(me)));
  const from = addDays(new Date(), -60), to = addDays(new Date(), 400);
  const entries: CalEntry[] = [];
  for (const ev of visible) {
    const s = parse(ev.data.start), e = parse(ev.data.end || ev.data.start);
    const dur = Math.max(e.getTime() - s.getTime(), ev.data.all_day ? 86400000 : 30 * 60000);
    for (const o of occurrences(s, ev.data.recurrence, from, to)) {
      entries.push({ uid: `${ev.id}-${o.getTime()}`, title: ev.data.title, start: o, end: new Date(o.getTime() + dur), allDay: !!ev.data.all_day, location: ev.data.location, description: ev.data.description });
    }
  }
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'inline; filename="home-pilot.ics"');
  res.setHeader('Cache-Control', 'private, max-age=600');
  return res.status(200).send(toICS('Home Pilot', entries));
}
