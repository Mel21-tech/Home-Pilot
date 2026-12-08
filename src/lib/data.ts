import { create } from 'zustand';
import { useMemo } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { useAuth } from './auth';

/* =====================================================================
 * Couche de données de Home Pilot
 * - Supabase : table `items` (RLS), historique automatique, temps réel.
 * - Mode local (sans Supabase) : même API, stockée dans le navigateur.
 * ===================================================================== */

export type Visibility = 'private' | 'members' | 'household';
export interface Item<T = Record<string, unknown>> {
  id: string;
  household_id: string;
  kind: string;
  owner_id: string;
  visibility: Visibility;
  shared_with: string[];
  parent_id: string | null;
  data: T;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
export interface Household { id: string; name: string; invite_code: string }
export interface Member { id: string; name: string; avatar?: string; color: string; status: string; role: string }
export interface HistoryEntry { id: number | string; action: string; actor: string | null; at: string; data: unknown }

const LS_ITEMS = 'hp.local.items';
const LS_HIST = 'hp.local.history';
const LOCAL_HH = 'local-household';

const readLS = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) || '') ?? d; } catch { return d; } };
const writeLS = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota */ } };

interface DataState {
  household: Household | null;
  members: Member[];
  items: Record<string, Item>;
  status: 'idle' | 'loading' | 'ready' | 'no-household' | 'error';
  error?: string;
  channel?: RealtimeChannel;
  load: () => Promise<void>;
  reset: () => void;
  createHousehold: (name: string) => Promise<void>;
  joinHousehold: (code: string) => Promise<void>;
  renameHousehold: (name: string) => Promise<void>;
  regenerateCode: () => Promise<void>;
}

export const useData = create<DataState>((set, get) => ({
  household: null, members: [], items: {}, status: 'idle',

  reset() { get().channel?.unsubscribe(); set({ household: null, members: [], items: {}, status: 'idle', channel: undefined }); },

  async load() {
    const user = useAuth.getState().user;
    if (!user) return;
    set({ status: 'loading' });
    if (!supabase) {
      const all = readLS<Item[]>(LS_ITEMS, []);
      set({
        household: { id: LOCAL_HH, name: 'Ma maison (local)', invite_code: '——' },
        members: [{ id: user.id, name: user.name, avatar: user.avatar, color: user.color, status: user.status, role: 'owner' }],
        items: Object.fromEntries(all.filter((i) => !i.deleted_at).map((i) => [i.id, i])),
        status: 'ready',
      });
      return;
    }
    try {
      const { data: mem, error: e1 } = await supabase.from('household_members').select('household_id, role').eq('user_id', user.id).limit(1);
      if (e1) throw e1;
      if (!mem?.length) { set({ status: 'no-household' }); return; }
      const hid = mem[0].household_id as string;
      const [{ data: hh }, { data: allMem }, { data: items, error: e2 }] = await Promise.all([
        supabase.from('households').select('id, name, invite_code').eq('id', hid).single(),
        supabase.from('household_members').select('user_id, role').eq('household_id', hid),
        supabase.from('items').select('*').eq('household_id', hid).is('deleted_at', null).limit(10000),
      ]);
      if (e2) throw e2;
      const ids = (allMem ?? []).map((m) => m.user_id as string);
      const { data: profs } = await supabase.from('profiles').select('*').in('id', ids);
      const members: Member[] = (allMem ?? []).map((m) => {
        const p = profs?.find((x) => x.id === m.user_id);
        return { id: m.user_id, role: m.role, name: p?.name ?? 'Membre', avatar: p?.avatar_url ?? undefined, color: p?.color ?? '#e2c497', status: p?.status ?? '' };
      });
      get().channel?.unsubscribe();
      const channel = supabase.channel(`items-${hid}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `household_id=eq.${hid}` }, (p) => {
          const row = (p.new && Object.keys(p.new).length ? p.new : p.old) as Item;
          set((s) => {
            const next = { ...s.items };
            if (p.eventType === 'DELETE' || row.deleted_at) delete next[row.id]; else next[row.id] = row;
            return { items: next };
          });
        })
        .subscribe();
      set({ household: hh as Household, members, items: Object.fromEntries((items as Item[]).map((i) => [i.id, i])), status: 'ready', channel });
    } catch (e) {
      set({ status: 'error', error: (e as Error).message });
    }
  },

  async createHousehold(name) {
    if (!supabase) return;
    const { error } = await supabase.rpc('create_household', { p_name: name });
    if (error) throw new Error(error.message);
    await get().load();
  },
  async joinHousehold(code) {
    if (!supabase) return;
    const { error } = await supabase.rpc('join_household', { p_code: code });
    if (error) throw new Error(/invalide/i.test(error.message) ? 'Code invalide.' : error.message);
    await get().load();
  },
  async renameHousehold(name) {
    const h = get().household; if (!h || !supabase) return;
    await supabase.from('households').update({ name }).eq('id', h.id);
    set({ household: { ...h, name } });
  },
  async regenerateCode() {
    const h = get().household; if (!h || !supabase) return;
    const { data, error } = await supabase.rpc('regenerate_invite_code', { p_household: h.id });
    if (error) throw new Error(error.message);
    set({ household: { ...h, invite_code: data as string } });
  },
}));

/* ---------------- Mutations ---------------- */
function persistLocal(item: Item, action: string) {
  const all = readLS<Item[]>(LS_ITEMS, []);
  const i = all.findIndex((x) => x.id === item.id);
  if (i >= 0) all[i] = item; else all.push(item);
  writeLS(LS_ITEMS, all);
  const h = readLS<HistoryEntry[]>(LS_HIST, []);
  h.push({ id: crypto.randomUUID(), action, actor: item.owner_id, at: new Date().toISOString(), data: { ...(item.data as object), __item: item.id } });
  writeLS(LS_HIST, h.slice(-3000));
}

export interface CreateOpts { visibility?: Visibility; shared_with?: string[]; parent_id?: string | null }

export const db = {
  async create<T extends object>(kind: string, data: T, o: CreateOpts = {}): Promise<Item<T>> {
    const { household } = useData.getState();
    const uid = useAuth.getState().user!.id;
    const now = new Date().toISOString();
    const item: Item<T> = {
      id: crypto.randomUUID(), household_id: household!.id, kind, owner_id: uid,
      visibility: o.visibility ?? 'household', shared_with: o.shared_with ?? [], parent_id: o.parent_id ?? null,
      data, created_at: now, updated_at: now, deleted_at: null,
    };
    useData.setState((s) => ({ items: { ...s.items, [item.id]: item as Item } }));
    if (supabase) {
      const { error } = await supabase.from('items').insert(item);
      if (error) { useData.setState((s) => { const n = { ...s.items }; delete n[item.id]; return { items: n }; }); throw new Error(error.message); }
    } else persistLocal(item as Item, 'created');
    return item;
  },

  /** Fusionne `patch` dans data (et/ou met à jour la visibilité). */
  async update<T extends object>(id: string, patch: Partial<T>, meta: Partial<Pick<Item, 'visibility' | 'shared_with'>> = {}) {
    const cur = useData.getState().items[id];
    if (!cur) return;
    const next: Item = { ...cur, ...meta, data: { ...cur.data, ...patch }, updated_at: new Date().toISOString() };
    useData.setState((s) => ({ items: { ...s.items, [id]: next } }));
    if (supabase) {
      const { error } = await supabase.from('items').update({ data: next.data, ...meta }).eq('id', id);
      if (error) { useData.setState((s) => ({ items: { ...s.items, [id]: cur } })); throw new Error(error.message); }
    } else persistLocal(next, 'updated');
  },

  /** Suppression douce : l'élément part dans la corbeille (restaurable). */
  async remove(id: string) {
    const cur = useData.getState().items[id];
    if (!cur) return;
    const children = Object.values(useData.getState().items).filter((i) => i.parent_id === id);
    useData.setState((s) => { const n = { ...s.items }; delete n[id]; children.forEach((c) => delete n[c.id]); return { items: n }; });
    const at = new Date().toISOString();
    if (supabase) await supabase.from('items').update({ deleted_at: at }).in('id', [id, ...children.map((c) => c.id)]);
    else [cur, ...children].forEach((c) => persistLocal({ ...c, deleted_at: at }, 'deleted'));
  },

  async trash(): Promise<Item[]> {
    const hid = useData.getState().household?.id;
    if (supabase) {
      const { data } = await supabase.from('items').select('*').eq('household_id', hid!).not('deleted_at', 'is', null).order('deleted_at', { ascending: false }).limit(300);
      return (data ?? []) as Item[];
    }
    return readLS<Item[]>(LS_ITEMS, []).filter((i) => i.deleted_at).sort((a, b) => (b.deleted_at! > a.deleted_at! ? 1 : -1));
  },
  async restore(item: Item) {
    const back = { ...item, deleted_at: null };
    if (supabase) await supabase.from('items').update({ deleted_at: null }).or(`id.eq.${item.id},parent_id.eq.${item.id}`);
    else persistLocal(back, 'restored');
    if (!supabase) readLS<Item[]>(LS_ITEMS, []).filter((i) => i.parent_id === item.id).forEach((c) => persistLocal({ ...c, deleted_at: null }, 'restored'));
    await useData.getState().load();
  },
  async purge(item: Item) {
    if (supabase) await supabase.from('items').delete().eq('id', item.id);
    else writeLS(LS_ITEMS, readLS<Item[]>(LS_ITEMS, []).filter((i) => i.id !== item.id && i.parent_id !== item.id));
  },
  async history(id: string): Promise<HistoryEntry[]> {
    if (supabase) {
      const { data } = await supabase.from('item_history').select('id, action, actor, at, data').eq('item_id', id).order('at', { ascending: false }).limit(50);
      return (data ?? []) as HistoryEntry[];
    }
    return readLS<HistoryEntry[]>(LS_HIST, []).filter((h) => (h.data as { __item?: string })?.__item === id).reverse();
  },
};

/* ---------------- Lecture ---------------- */
/** Tous les éléments visibles d'un type (option : enfants d'un parent). */
export function useKind<T = Record<string, unknown>>(kind: string, parentId?: string | null): Item<T>[] {
  const items = useData((s) => s.items);
  return useMemo(
    () => Object.values(items).filter((i) => i.kind === kind && (parentId === undefined || i.parent_id === parentId)).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)) as Item<T>[],
    [items, kind, parentId],
  );
}
export function useItem<T = Record<string, unknown>>(id: string | undefined): Item<T> | undefined {
  return useData((s) => (id ? (s.items[id] as Item<T> | undefined) : undefined));
}
export function useMembers() { return useData((s) => s.members); }
export function useMe() { return useAuth((s) => s.user!); }
export const memberName = (members: Member[], id?: string | null) => members.find((m) => m.id === id)?.name ?? '—';

/* ---------------- Fichiers ---------------- */
export interface FileRef { path: string; name: string; size: number; type: string; at?: string; by?: string }
const urlCache = new Map<string, { url: string; exp: number }>();

export const files = {
  async upload(file: File, folder = 'files'): Promise<FileRef> {
    const hid = useData.getState().household!.id;
    const safe = file.name.normalize('NFD').replace(/[^\w.-]+/g, '_').slice(-80);
    const path = `${hid}/${folder}/${crypto.randomUUID()}-${safe}`;
    const by = useAuth.getState().user!.id;
    if (supabase) {
      const { error } = await supabase.storage.from('documents').upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw new Error(error.message);
    } else {
      if (file.size > 1.5 * 1024 * 1024) throw new Error('Mode local : fichiers limités à 1,5 Mo. Configurez Supabase pour le stockage complet.');
      const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(file); });
      try { localStorage.setItem('hp.file.' + path, data); } catch { throw new Error('Stockage local plein. Configurez Supabase.'); }
    }
    return { path, name: file.name, size: file.size, type: file.type, at: new Date().toISOString(), by };
  },
  async url(path: string): Promise<string | null> {
    if (!supabase) return localStorage.getItem('hp.file.' + path);
    const c = urlCache.get(path);
    if (c && c.exp > Date.now()) return c.url;
    const { data } = await supabase.storage.from('documents').createSignedUrl(path, 3600);
    if (data?.signedUrl) urlCache.set(path, { url: data.signedUrl, exp: Date.now() + 3300_000 });
    return data?.signedUrl ?? null;
  },
  async remove(path: string) {
    if (supabase) await supabase.storage.from('documents').remove([path]);
    else localStorage.removeItem('hp.file.' + path);
  },
};
