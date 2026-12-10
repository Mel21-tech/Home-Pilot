import { get, set } from 'idb-keyval';
import type { Household, Item, Member } from './data';

/* Stockage local (IndexedDB) pour le mode hors connexion :
 * - cache : dernière copie synchronisée des données de la maison ;
 * - outbox : modifications faites hors connexion, rejouées au retour du réseau. */

export interface Snapshot { household: Household; members: Member[]; items: Item[]; at: string }
export type Op =
  | { id: string; op: 'create'; item: Item }
  | { id: string; op: 'update'; itemId: string; base: string; data: Record<string, unknown>; meta: Partial<Pick<Item, 'visibility' | 'shared_with'>> }
  | { id: string; op: 'remove'; itemIds: string[]; at: string };
export interface Conflict { id: string; itemId: string; title: string; local: Record<string, unknown>; server: Item; meta: Partial<Pick<Item, 'visibility' | 'shared_with'>> }

const k = (uid: string, what: string) => `hp:${what}:${uid}`;
const safe = async <T,>(p: Promise<T>, d: T): Promise<T> => { try { return await p; } catch { return d; } };

export const offline = {
  saveCache: (uid: string, s: Snapshot) => safe(set(k(uid, 'cache'), s), undefined),
  loadCache: (uid: string) => safe(get<Snapshot>(k(uid, 'cache')), undefined),
  outbox: async (uid: string) => (await safe(get<Op[]>(k(uid, 'outbox')), undefined)) ?? [],
  setOutbox: (uid: string, ops: Op[]) => safe(set(k(uid, 'outbox'), ops), undefined),
  conflicts: async (uid: string) => (await safe(get<Conflict[]>(k(uid, 'conflicts')), undefined)) ?? [],
  setConflicts: (uid: string, c: Conflict[]) => safe(set(k(uid, 'conflicts'), c), undefined),
};

/** Erreur due au réseau (et non à un refus du serveur) ? */
export const isNetworkError = (msg?: string) => (typeof navigator !== 'undefined' && !navigator.onLine) || /failed to fetch|load failed|network|fetch|timeout|ERR_INTERNET/i.test(msg ?? '');

/** Un élément modifié hors connexion a-t-il aussi été modifié sur le serveur entre-temps ? */
export function isConflict(base: string, server: Pick<Item, 'updated_at'> | null | undefined) {
  return !!server && server.updated_at > base;
}
