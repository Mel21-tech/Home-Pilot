/**
 * Notifications push instantanées (message, tâche assignée, nouvel événement).
 * Appelé par l'appli juste après une création : POST { id } avec le jeton de session de l'utilisateur.
 * Le serveur vérifie tout lui-même (auteur, foyer, visibilité, préférences) : le client ne choisit ni le texte ni les destinataires.
 * Variables Vercel : SUPABASE_SERVICE_ROLE_KEY, VAPID_PRIVATE_KEY (clé publique dans src/lib/vapid.ts) (VAPID_SUBJECT facultatif).
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';
import { VAPID_PUBLIC_KEY } from '../src/lib/vapid.js';
import { DEFAULT_PREFS, channelOf, type NotifCategory, type NotifPrefs } from '../src/lib/notifyCore.js';
import type { Item } from '../src/lib/model';
import type { EventData, TaskData } from '../src/lib/types';

const FRESH_MS = 5 * 60 * 1000;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST uniquement' });
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const pub = VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY?.replace(/[\s"'`]/g, '');
  if (!url || !service || !priv) return res.status(503).json({ error: `Push non configuré dans Vercel : ${[!url && 'VITE_SUPABASE_URL', !service && 'SUPABASE_SERVICE_ROLE_KEY', !priv && 'VAPID_PRIVATE_KEY'].filter(Boolean).join(', ')} manquante(s)` });

  const jwt = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body ?? {}) as { id?: string; reason?: string; test?: boolean };
  const id = String(body.id ?? '');
  if (!jwt || (!body.test && !/^[0-9a-f-]{36}$/i.test(id))) return res.status(400).json({ error: 'Requête invalide' });

  const sb = createClient(url, service, { auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser(jwt);
  const uid = u?.user?.id;
  if (!uid) return res.status(401).json({ error: 'Non autorisé' });

  try { webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://home-pilot-six.vercel.app', pub, priv); }
  catch (e) { return res.status(500).json({ error: `Clé VAPID_PRIVATE_KEY invalide dans Vercel (${(e as Error).message})` }); }

  // test : envoie une notif sur mes propres appareils et renvoie le détail
  if (body.test) {
    const { data: mine, error } = await sb.from('push_subscriptions').select('*').eq('user_id', uid);
    if (error) return res.status(500).json({ error: `Table push_subscriptions : ${error.message}` });
    const results = await Promise.all((mine ?? []).map(async (s) => {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify({ title: 'Home Pilot', body: 'Les notifications marchent 🎉', route: '/notifications', tag: 'test' }), { TTL: 600, urgency: 'high' }); return 'ok'; }
      catch (e) {
        const err = e as { statusCode?: number; body?: string };
        if (err.statusCode === 404 || err.statusCode === 410) await sb.from('push_subscriptions').delete().eq('id', s.id);
        return `${err.statusCode ?? 'erreur'} ${String(err.body ?? (e as Error).message).slice(0, 80)}`;
      }
    }));
    return res.status(200).json({ devices: results.length, results });
  }

  const { data: row } = await sb.from('items').select('*').eq('id', id).maybeSingle();
  const item = row as Item | null;
  if (!item || item.deleted_at) return res.status(404).json({ error: 'Introuvable' });

  // l'expéditeur doit être membre du foyer, et l'élément tout juste créé (ou réassigné) par lui
  const { data: members } = await sb.from('household_members').select('user_id').eq('household_id', item.household_id);
  const ids = (members ?? []).map((m) => m.user_id as string);
  if (!ids.includes(uid)) return res.status(403).json({ error: 'Non autorisé' });
  const reassigned = body.reason === 'assign' && item.kind === 'task';
  const stamp = reassigned ? item.updated_at : item.created_at;
  if ((!reassigned && item.owner_id !== uid) || Date.now() - new Date(stamp).getTime() > FRESH_MS) return res.status(200).json({ sent: 0 });

  // qui peut voir l'élément ?
  const canSee = (to: string) => item.visibility === 'household' || item.owner_id === to || (item.visibility === 'members' && (item.shared_with ?? []).includes(to));
  let to = ids.filter((m) => m !== uid && canSee(m));

  const { data: me } = await sb.from('profiles').select('name').eq('id', uid).maybeSingle();
  const who = (me?.name as string | undefined)?.split(' ')[0] || 'Quelqu’un';
  let title = '', text = '', route = '/', category: NotifCategory = 'maison', channel: string | null = null;
  const d = item.data as Record<string, unknown>;

  if (item.kind === 'message' || item.kind === 'comment') {
    channel = channelOf(item);
    if (channel.startsWith('dm:')) to = to.filter((m) => channel!.split(':').includes(m));
    title = item.kind === 'comment' ? `${who} a commenté` : channel.startsWith('dm:') ? who : `${who} · Conversation générale`;
    text = String(d.body ?? '') || (d.voice ? '🎤 Message vocal' : '📎 Pièce jointe');
    route = item.kind === 'comment' ? '/espace/calendrier' : `/messages?c=${encodeURIComponent(channel)}`;
    category = 'messages';
  } else if (item.kind === 'task') {
    const t = d as unknown as TaskData;
    if (!t.assignee || t.assignee === uid || t.done) return res.status(200).json({ sent: 0 });
    to = to.filter((m) => m === t.assignee);
    title = `${who} t’a confié une tâche`; text = t.title + (t.due ? ` · pour le ${new Date(t.due).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' })}` : '');
    route = '/espace/quotidien'; category = 'tâches';
  } else if (item.kind === 'event') {
    const e = d as unknown as EventData;
    const when = new Date(e.start).toLocaleString('fr-FR', e.all_day ? { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Paris' } : { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
    title = `${who} a ajouté un rendez-vous`; text = `${e.title} · ${when}`;
    route = '/espace/calendrier'; category = 'calendrier';
  } else return res.status(200).json({ sent: 0 });
  if (!to.length) return res.status(200).json({ sent: 0 });

  // préférences de chaque destinataire (activé, push, catégorie, conversation en sourdine)
  const { data: prefRows } = await sb.from('items').select('kind, owner_id, data').eq('household_id', item.household_id).in('kind', ['notif_prefs', 'notif_state']).in('owner_id', to).is('deleted_at', null);
  to = to.filter((m) => {
    const raw = prefRows?.find((r) => r.kind === 'notif_prefs' && r.owner_id === m)?.data as Partial<NotifPrefs> | undefined;
    const p: NotifPrefs = { ...DEFAULT_PREFS, ...raw, channels: { ...DEFAULT_PREFS.channels, ...raw?.channels }, categories: { ...DEFAULT_PREFS.categories, ...raw?.categories } };
    const muted = (prefRows?.find((r) => r.kind === 'notif_state' && r.owner_id === m)?.data as { muted?: string[] } | undefined)?.muted ?? [];
    return p.enabled && p.channels.push && p.categories[category] !== false && !(channel && muted.includes(channel));
  });
  if (!to.length) return res.status(200).json({ sent: 0 });

  const { data: subs } = await sb.from('push_subscriptions').select('*').in('user_id', to);
  const payload = JSON.stringify({ title, body: text.slice(0, 160), route, tag: channel ? `msg:${channel}` : `item:${item.id}` });
  let sent = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: 60 * 60 * 24, urgency: 'high' }); sent++; }
    catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sb.from('push_subscriptions').delete().eq('id', s.id);
    }
  }));
  return res.status(200).json({ sent });
}
