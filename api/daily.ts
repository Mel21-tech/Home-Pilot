// heure de Paris pour toutes les dates (le serveur tourne en UTC)
process.env.TZ = 'Europe/Paris';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';
import { VAPID_PUBLIC_KEY } from '../src/lib/vapid.js';
import { applyPrefs, computeNotifications, DEFAULT_PREFS, type NotifPrefs } from '../src/lib/notifyCore.js';
import type { Item } from '../src/lib/model';
import { builtinEntries } from '../src/lib/calendars.js';
import { addDays, occurrences, parse, ymd } from '../src/lib/dates.js';
import type { EventData, TaskData } from '../src/lib/types';

/**
 * Tâche planifiée (Vercel Cron, voir vercel.json) : envoie à chaque membre
 * un récapitulatif de ses notifications par push et/ou e-mail selon ses préférences.
 * Variables serveur nécessaires (jamais préfixées VITE_) :
 *   SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET,
 *   VAPID_PRIVATE_KEY (push ; clé publique dans src/lib/vapid.ts), RESEND_API_KEY + EMAIL_FROM (e-mail, facultatif)
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'Non autorisé' });
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) return res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY manquante' });
  const sb = createClient(url, service, { auth: { persistSession: false } });

  const vapidPub = VAPID_PUBLIC_KEY, vapidPriv = process.env.VAPID_PRIVATE_KEY?.replace(/[\s"'`]/g, '');
  const pushOn = !!(vapidPub && vapidPriv);
  if (pushOn) webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://home-pilot-six.vercel.app', vapidPub!, vapidPriv!);
  const resend = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM || 'Home Pilot <onboarding@resend.dev>';

  // heure de Paris (les préférences sont exprimées en heure locale)
  const now = new Date();
  const parisHour = Number(new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', hour12: false, timeZone: 'Europe/Paris' }).format(now));
  const hourly = process.env.CRON_HOURLY === '1';
  const isMonday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Europe/Paris' }).format(now) === 'Mon';

  const { data: households } = await sb.from('households').select('id');
  let sent = 0;
  for (const h of households ?? []) {
    const [{ data: members }, { data: items }] = await Promise.all([
      sb.from('household_members').select('user_id').eq('household_id', h.id),
      sb.from('items').select('*').eq('household_id', h.id).is('deleted_at', null).limit(20000),
    ]);
    const all = (items ?? []) as Item[];
    const { data: profs } = await sb.from('profiles').select('id, name').in('id', (members ?? []).map((m) => m.user_id));
    const names = new Map((profs ?? []).map((p) => [p.id as string, p.name as string]));
    for (const m of members ?? []) {
      const uid = m.user_id as string;
      const prefItem = all.find((i) => i.kind === 'notif_prefs' && i.owner_id === uid);
      const prefs: NotifPrefs = { ...DEFAULT_PREFS, ...(prefItem?.data as Partial<NotifPrefs>), channels: { ...DEFAULT_PREFS.channels, ...(prefItem?.data as Partial<NotifPrefs>)?.channels } };
      if (!prefs.enabled || (!prefs.channels.push && !prefs.channels.email)) continue;
      if (hourly && prefs.hour !== parisHour) continue;
      if (prefs.frequency === 'weekly' && !isMonday) continue;
      const state = all.find((i) => i.kind === 'notif_state' && i.owner_id === uid)?.data as { archived?: string[]; done?: string[]; lastSeen?: Record<string, string>; muted?: string[] } | undefined;
      const list = applyPrefs(computeNotifications(all, uid, now, state?.lastSeen ?? {}, state?.muted ?? []), prefs)
        .filter((n) => !state?.archived?.includes(n.key) && !state?.done?.includes(n.key));
      // Brief du matin : envoyé chaque jour (même s'il n'y a rien d'urgent), sinon le récap classique
      const brief = prefs.brief !== false ? await morningBrief(all, uid, now, prefs.city, names.get(uid)) : null;
      if (!list.length && !brief) continue;
      const title = brief?.title ?? (list.length === 1 ? list[0].title : `${list.length} éléments à regarder aujourd’hui`);
      const body = [...(brief?.lines ?? []), ...list.slice(0, brief ? 2 : 4).map((n) => `• ${n.title}${n.body ? ' — ' + n.body : ''}`)].join('\n');

      if (prefs.channels.push && pushOn) {
        const { data: subs } = await sb.from('push_subscriptions').select('*').eq('user_id', uid);
        for (const s of subs ?? []) {
          try {
            await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify({ title, body, route: list.length === 1 ? list[0].route : '/notifications' }));
            sent++;
          } catch (e) {
            const code = (e as { statusCode?: number }).statusCode;
            if (code === 404 || code === 410) await sb.from('push_subscriptions').delete().eq('id', s.id); // abonnement expiré
          }
        }
      }
      if (prefs.channels.email && resend) {
        const { data: u } = await sb.auth.admin.getUserById(uid);
        const to = u?.user?.email;
        if (to) {
          const html = `<div style="font-family:system-ui;max-width:560px"><h2 style="font-weight:500">${escapeHtml(title)}</h2>${(brief?.lines ?? []).map((l) => `<p style="margin:4px 0">${escapeHtml(l)}</p>`).join('')}<ul>${list.slice(0, 15).map((n) => `<li><strong>${escapeHtml(n.title)}</strong>${n.body ? ' — ' + escapeHtml(n.body) : ''}</li>`).join('')}</ul><p style="color:#888">Home Pilot · modifiez vos préférences dans Notifications → Préférences.</p></div>`;
          const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to, subject: `Home Pilot — ${title}`, html }) });
          if (r.ok) sent++;
        }
      }
    }
  }
  return res.status(200).json({ ok: true, sent });
}

/* ------------------------------ brief du matin ------------------------------ */
const weatherCache = new Map<string, { tmin: number; tmax: number; code: number; rain: number } | null>();
async function weather(city?: string) {
  if (!city) return null;
  if (weatherCache.has(city)) return weatherCache.get(city)!;
  try {
    const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=fr`, { signal: AbortSignal.timeout(4000) }).then((r) => r.json()) as { results?: { latitude: number; longitude: number }[] };
    const p = g.results?.[0]; if (!p) { weatherCache.set(city, null); return null; }
    const f = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&timezone=Europe%2FParis&forecast_days=1`, { signal: AbortSignal.timeout(4000) }).then((r) => r.json()) as { daily?: { temperature_2m_max: number[]; temperature_2m_min: number[]; weather_code: number[]; precipitation_probability_max: number[] } };
    const d = f.daily; const w = d ? { tmin: Math.round(d.temperature_2m_min[0]), tmax: Math.round(d.temperature_2m_max[0]), code: d.weather_code[0], rain: d.precipitation_probability_max?.[0] ?? 0 } : null;
    weatherCache.set(city, w); return w;
  } catch { weatherCache.set(city, null); return null; }
}
const SKY = (c: number) => c === 0 ? ['☀️', 'grand soleil'] : c <= 2 ? ['🌤️', 'éclaircies'] : c === 3 ? ['☁️', 'couvert'] : c <= 48 ? ['🌫️', 'brouillard'] : c <= 67 || (c >= 80 && c <= 82) ? ['🌧️', 'pluie'] : c <= 77 || c === 85 || c === 86 ? ['❄️', 'neige'] : ['⛈️', 'orages'];
const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
async function morningBrief(all: Item[], uid: string, now: Date, city?: string, name?: string) {
  const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()), t1 = addDays(t0, 1);
  const visible = (i: Item) => !i.deleted_at && (i.visibility === 'household' || i.owner_id === uid || (i.visibility === 'members' && i.shared_with?.includes(uid)));
  const evs: { title: string; s: Date; allDay?: boolean }[] = [];
  for (const e of all.filter((i) => i.kind === 'event' && visible(i)) as unknown as Item<EventData>[]) {
    const mine = e.data.participants?.length ? e.data.participants.includes(uid) : e.owner_id === uid;
    if (!mine) continue;
    for (const o of occurrences(parse(e.data.start), e.data.recurrence, t0, t1)) evs.push({ title: e.data.title, s: o, allDay: e.data.all_day });
  }
  evs.sort((a, b) => a.s.getTime() - b.s.getTime());
  const tasks = (all.filter((i) => i.kind === 'task' && visible(i)) as unknown as Item<TaskData>[]).filter((t) => !t.data.done && t.data.due && t.data.due <= ymd(now) && (!t.data.assignee || t.data.assignee === uid));
  const special = [...builtinEntries('holidays', t0, t1).map((e) => `🎉 Jour férié : ${e.title}`), ...builtinEntries('dst', t0, addDays(t0, 2)).map((e) => `🕑 ${e.title} ${e.start.getDate() === now.getDate() ? 'cette nuit' : 'demain'}`)];
  const w = await weather(city);
  const lines: string[] = [];
  if (w) { const [, label] = SKY(w.code); lines.push(`${label[0].toUpperCase()}${label.slice(1)}, ${w.tmin}° à ${w.tmax}°${w.rain >= 50 ? ` · ${w.rain} % de pluie, prends un parapluie` : ''}`); }
  lines.push(...special);
  if (evs.length) lines.push(`📅 ${evs.length} rendez-vous : ${evs.slice(0, 3).map((e) => (e.allDay ? e.title : `${e.title} à ${hm(e.s)}`)).join(', ')}`);
  if (tasks.length) lines.push(`✅ ${tasks.length} tâche${tasks.length > 1 ? 's' : ''} pour aujourd’hui${tasks.some((t) => t.data.due! < ymd(now)) ? ' (dont en retard)' : ''}`);
  if (!evs.length && !tasks.length) lines.push('Rien de prévu aujourd’hui : profitez-en.');
  const icon = w ? SKY(w.code)[0] : '☀️';
  return { title: `${icon} Bonjour${name ? ' ' + name : ''}${w ? ` — ${w.tmax}°` : ''}`, lines };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
