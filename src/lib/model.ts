/* Types de données partagés (sans dépendance au navigateur : utilisables côté serveur). */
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

export interface FileRef { path: string; name: string; size: number; type: string; at?: string; by?: string }
export interface CheckItem { id: string; label: string; done: boolean; note?: string }
