import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Client Supabase (auth + base de données + stockage).
 * Les clés « anon » sont publiques par conception : la sécurité repose sur les
 * règles RLS définies dans supabase/schema.sql. Aucune clé secrète ici.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && anon ? createClient(url, anon) : null;
export const isSupabaseConfigured = !!supabase;
