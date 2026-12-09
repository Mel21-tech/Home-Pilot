import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';
import { applyPrefs, computeNotifications, DEFAULT_PREFS, type NotifPrefs } from '../src/lib/notifyCore.js';
import type { Item } from '../src/lib/model';

/**
 * Tâche planifiée (Vercel Cron, voir vercel.json) : envoie à chaque membre
 * un récapitulatif de ses notifications par push et/ou e-mail selon ses préférences.
 * Variables serveur nécessaires (jamais préfixées VITE_) :
 *   SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET,
 *   VAPID_PRIVATE_KEY + VITE_VAPID_PUBLIC_KEY (push), RESEND_API_KEY + EMAIL_FROM (e-mail, facultatif)
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'Non autorisé' });
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) return res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY manquante' });
  const sb = createClient(url, service, { auth: { persistSession: false } });

  const vapidPub = process.env.VITE_VAPID_PUBLIC_KEY, vapidPriv = process.env.VAPID_PRIVATE_KEY;
  const pushOn = !!(vapidPub && vapidPriv);
  if (pushOn) webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:contact@example.com', vapidPub!, vapidPriv!);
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
      if (!list.length) continue;
      const title = list.length === 1 ? list[0].title : `${list.length} éléments à regarder aujourd’hui`;
      const body = list.slice(0, 4).map((n) => `• ${n.title}${n.body ? ' — ' + n.body : ''}`).join('\n');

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
          const html = `<div style="font-family:system-ui;max-width:560px"><h2 style="font-weight:500">${escapeHtml(title)}</h2><ul>${list.slice(0, 15).map((n) => `<li><strong>${escapeHtml(n.title)}</strong>${n.body ? ' — ' + escapeHtml(n.body) : ''}</li>`).join('')}</ul><p style="color:#888">Home Pilot · modifiez vos préférences dans Notifications → Préférences.</p></div>`;
          const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to, subject: `Home Pilot — ${title}`, html }) });
          if (r.ok) sent++;
        }
      }
    }
  }
  return res.status(200).json({ ok: true, sent });
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
