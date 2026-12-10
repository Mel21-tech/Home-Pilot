import { useEffect, useMemo, useRef } from 'react';
import { db, useData, useMe, type Item } from './data';
import { supabase } from './supabase';
import { applyPrefs, computeNotifications, DEFAULT_PREFS, dueRecurringTasks, type AutomationData, type Notif, type NotifPrefs } from './notifyCore';
import { today } from './dates';

/* Préférences et état (lu / archivé / traité) : éléments privés de chaque membre. */
export interface NotifState { read: string[]; archived: string[]; done: string[]; lastSeen: Record<string, string>; muted: string[] }
const EMPTY_STATE: NotifState = { read: [], archived: [], done: [], lastSeen: {}, muted: [] };

function useMine<T>(kind: string): Item<T> | undefined {
  const me = useMe();
  const items = useData((s) => s.items);
  return useMemo(() => Object.values(items).find((i) => i.kind === kind && i.owner_id === me.id) as Item<T> | undefined, [items, kind, me.id]);
}

export function useNotifPrefs(): [NotifPrefs, (p: Partial<NotifPrefs>) => Promise<void>] {
  const item = useMine<NotifPrefs>('notif_prefs');
  const prefs: NotifPrefs = { ...DEFAULT_PREFS, ...item?.data, categories: { ...DEFAULT_PREFS.categories, ...item?.data?.categories }, channels: { ...DEFAULT_PREFS.channels, ...item?.data?.channels } };
  const save = async (p: Partial<NotifPrefs>) => {
    if (item) await db.update<NotifPrefs>(item.id, p);
    else await db.create<NotifPrefs>('notif_prefs', { ...prefs, ...p }, { visibility: 'private' });
  };
  return [prefs, save];
}

let stateWrite: Promise<unknown> = Promise.resolve();
export function useNotifState() {
  const item = useMine<NotifState>('notif_state');
  const state: NotifState = { ...EMPTY_STATE, ...item?.data };
  /** Modifie l'état en série (évite d'écraser deux mises à jour rapprochées). */
  const patch = (fn: (s: NotifState) => Partial<NotifState>) => {
    stateWrite = stateWrite.then(async () => {
      const me = useData.getState();
      const cur = Object.values(me.items).find((i) => i.kind === 'notif_state' && i.id === item?.id) as Item<NotifState> | undefined;
      const base = { ...EMPTY_STATE, ...cur?.data };
      const next = fn(base);
      // on borne la taille des listes
      (['read', 'archived', 'done'] as const).forEach((k) => { if (next[k]) next[k] = next[k]!.slice(-800); });
      if (cur) await db.update<NotifState>(cur.id, next);
      else await db.create<NotifState>('notif_state', { ...base, ...next }, { visibility: 'private' });
    }).catch(() => undefined);
    return stateWrite;
  };
  return { state, patch };
}

export interface NotifView extends Notif { read: boolean; archived: boolean; done: boolean }

/** Notifications du membre connecté, filtrées par ses préférences. */
export function useNotifications(): NotifView[] {
  const me = useMe();
  const items = useData((s) => s.items);
  const [prefs] = useNotifPrefs();
  const { state } = useNotifState();
  const minute = Math.floor(Date.now() / 60000);
  return useMemo(() => {
    const list = applyPrefs(computeNotifications(Object.values(items), me.id, new Date(), state.lastSeen, state.muted), prefs);
    return list.map((n) => ({ ...n, read: state.read.includes(n.key), archived: state.archived.includes(n.key), done: state.done.includes(n.key) }));
  }, [items, me.id, prefs, state, minute]); // eslint-disable-line react-hooks/exhaustive-deps
}
export const unreadCount = (l: NotifView[]) => l.filter((n) => !n.read && !n.archived && !n.done).length;

/** Exécute les automatisations « tâche récurrente » à l'ouverture puis toutes les 10 minutes. */
export function useAutomationRunner() {
  const status = useData((s) => s.status);
  useEffect(() => {
    if (status !== 'ready') return;
    const run = async () => {
      for (const { automation, task } of dueRecurringTasks(Object.values(useData.getState().items))) {
        await db.create('task', task);
        await db.update<AutomationData>(automation.id, { last_run: today() });
      }
    };
    run();
    const t = setInterval(run, 600_000);
    return () => clearInterval(t);
  }, [status]);
}

/** Notifications système (navigateur / app installée) pour les nouveautés importantes. */
export function useSystemNotifications(list: NotifView[], prefs: NotifPrefs) {
  const shown = useRef<Set<string>>(new Set(JSON.parse(localStorage.getItem('hp.notified') || '[]')));
  useEffect(() => {
    if (!prefs.enabled || prefs.frequency !== 'instant' || !prefs.channels.push) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const fresh = list.filter((n) => !n.read && !n.archived && !shown.current.has(n.key) && (n.priority === 'high' || n.category === 'messages'));
    if (!fresh.length) return;
    fresh.slice(0, 3).forEach((n) => {
      shown.current.add(n.key);
      navigator.serviceWorker?.ready.then((r) => r.showNotification(n.title, { body: n.body, icon: './favicon.svg', tag: n.key, data: { route: n.route } })).catch(() => {
        try { new Notification(n.title, { body: n.body }); } catch { /* */ }
      });
    });
    localStorage.setItem('hp.notified', JSON.stringify([...shown.current].slice(-500)));
  }, [list, prefs]);
}

/* ---------------- Push (serveur) ---------------- */
// la clé est nettoyée (espaces, retours à la ligne, guillemets collés par erreur dans Vercel)
const VAPID = ((import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '').replace(/[\s"'`]/g, '').replace(/^VITE_VAPID_PUBLIC_KEY=/, '') || undefined;
export const pushConfigured = !!VAPID && !!supabase;
const b64 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...raw].map((c) => c.charCodeAt(0))); };

/** Demande l'autorisation et enregistre l'appareil pour les notifications push. */
export async function enablePush(): Promise<string> {
  if (typeof Notification === 'undefined') throw new Error('Notifications non prises en charge par ce navigateur. Sur iPhone/iPad : installez d’abord Home Pilot sur l’écran d’accueil (Partager → Sur l’écran d’accueil).');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Autorisation refusée. Vous pouvez la réactiver dans les réglages du navigateur.');
  if (!pushConfigured) return 'Notifications activées sur cet appareil (quand l’application est ouverte). Les envois serveur nécessitent la configuration VAPID (voir README).';
  let key: Uint8Array;
  try { key = b64(VAPID!); } catch { key = new Uint8Array(); }
  if (key.length !== 65 || key[0] !== 4) throw new Error(`La clé VITE_VAPID_PUBLIC_KEY mise dans Vercel n'est pas une clé publique VAPID valide (${VAPID!.length} caractères, ${VAPID!.slice(0, 4)}…). Une clé publique fait 87 caractères et commence par « B ».`);
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource }));
  const json = sub.toJSON();
  const { error } = await supabase!.from('push_subscriptions').upsert({ endpoint: json.endpoint, keys: json.keys }, { onConflict: 'endpoint' });
  if (error) throw new Error(error.message);
  return 'Notifications push activées sur cet appareil.';
}
