import { create } from 'zustand';
import { supabase, isSupabaseConfigured } from './supabase';

export interface Profile {
  id: string;
  email: string;
  name: string;
  avatar?: string;     // data URL (local) ou URL de stockage (Supabase)
  color: string;       // couleur personnelle
  status: string;
}

interface AuthState {
  user: Profile | null;
  ready: boolean;
  mode: 'supabase' | 'local';
  /** arrivée depuis le lien « mot de passe oublié » */
  recovery: boolean;
  changePassword: (pw: string) => Promise<void>;
  signOutEverywhere: () => Promise<void>;
  init: () => Promise<void>;
  signUp: (p: { email: string; password: string; name: string; avatar?: string }) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<string>;
  updateProfile: (patch: Partial<Profile>) => Promise<void>;
}

/* ------------------------------------------------------------------
 * MODE LOCAL (sans backend) — uniquement pour tester l'interface.
 * Les comptes sont stockés dans ce navigateur (mot de passe haché SHA-256 + sel).
 * Ce n'est PAS une authentification sécurisée : configurer Supabase pour la prod.
 * ------------------------------------------------------------------ */
const LS_USERS = 'hp.local.users';
const LS_SESSION = 'hp.local.session';
const PALETTE = ['#e2c497', '#8fb8ff', '#c9a0dc', '#8fc9a7', '#e8a07a'];

type LocalUser = Profile & { salt: string; hash: string };
const readUsers = (): LocalUser[] => { try { return JSON.parse(localStorage.getItem(LS_USERS) || '[]'); } catch { return []; } };
const writeUsers = (u: LocalUser[]) => localStorage.setItem(LS_USERS, JSON.stringify(u));
async function sha(salt: string, pw: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pw));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const strip = ({ salt: _s, hash: _h, ...p }: LocalUser): Profile => p;

function translate(msg: string) {
  if (/invalid login/i.test(msg)) return 'E-mail ou mot de passe incorrect.';
  if (/already registered/i.test(msg)) return 'Un compte existe déjà avec cet e-mail.';
  if (/password should be/i.test(msg)) return 'Le mot de passe doit contenir au moins 8 caractères.';
  return msg;
}

/**
 * Profil de l'utilisateur connecté.
 * La session est lue sur l'appareil (getSession, qui la renouvelle toute seule) et non
 * revérifiée sur le réseau : un réseau lent ou coupé au retour dans l'app ne doit jamais
 * déconnecter. Le profil est gardé en cache pour la même raison.
 */
const PROFILE_CACHE = 'hp.profile.';
async function loadSupabaseProfile(): Promise<Profile | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const u = data.session?.user;
  if (!u) return null;
  const fallback: Profile = { id: u.id, email: u.email ?? '', name: (u.user_metadata?.name as string) ?? 'Membre', color: PALETTE[0], status: 'Disponible' };
  let cached: Profile | null = null;
  try { cached = JSON.parse(localStorage.getItem(PROFILE_CACHE + u.id) || 'null'); } catch { /* */ }
  try {
    const { data: p, error } = await supabase.from('profiles').select('*').eq('id', u.id).maybeSingle();
    if (error) throw error;
    const prof: Profile = {
      id: u.id, email: u.email ?? '',
      name: p?.name ?? fallback.name,
      avatar: p?.avatar_url ?? undefined, color: p?.color ?? PALETTE[0], status: p?.status ?? 'Disponible',
    };
    try { localStorage.setItem(PROFILE_CACHE + u.id, JSON.stringify(prof)); } catch { /* */ }
    return prof;
  } catch {
    return cached ?? fallback; // hors ligne : on reste connecté avec le dernier profil connu
  }
}

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  ready: false,
  mode: isSupabaseConfigured ? 'supabase' : 'local',
  recovery: false,

  async changePassword(pw) {
    if (pw.length < 8) throw new Error('Le mot de passe doit contenir au moins 8 caractères.');
    if (!supabase) throw new Error('Disponible avec Supabase uniquement.');
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) throw new Error(translate(error.message));
    set({ recovery: false });
  },
  async signOutEverywhere() {
    if (supabase) await supabase.auth.signOut({ scope: 'global' });
    localStorage.removeItem(LS_SESSION);
    set({ user: null });
  },

  async init() {
    if (supabase) {
      set({ user: await loadSupabaseProfile(), ready: true });
      supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') set({ recovery: true });
        // Seule une vraie déconnexion fait sortir de l'app (pas un renouvellement de jeton raté ou un réseau absent).
        if (event === 'SIGNED_OUT') { set({ user: null }); return; }
        if (!session?.user) return;
        if (session.user.id === get().user?.id && event !== 'USER_UPDATED') return;
        // différé : Supabase déconseille d'attendre un appel Supabase dans ce rappel (risque de blocage)
        setTimeout(() => { loadSupabaseProfile().then((user) => { if (user) set({ user }); }); }, 0);
      });
      return;
    }
    const id = localStorage.getItem(LS_SESSION);
    const u = readUsers().find((x) => x.id === id);
    set({ user: u ? strip(u) : null, ready: true });
  },

  async signUp({ email, password, name, avatar }) {
    if (password.length < 8) throw new Error('Le mot de passe doit contenir au moins 8 caractères.');
    email = email.trim().toLowerCase();
    if (supabase) {
      // La confirmation par e-mail doit être désactivée dans Supabase (Auth > Providers > Email)
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name } } });
      if (error) throw new Error(translate(error.message));
      if (data.user) await supabase.from('profiles').upsert({ id: data.user.id, name, avatar_url: avatar ?? null });
      set({ user: await loadSupabaseProfile() });
      return;
    }
    const users = readUsers();
    if (users.some((u) => u.email === email)) throw new Error('Un compte existe déjà avec cet e-mail.');
    const salt = crypto.randomUUID();
    const u: LocalUser = {
      id: crypto.randomUUID(), email, name, avatar, color: PALETTE[users.length % PALETTE.length],
      status: 'Disponible', salt, hash: await sha(salt, password),
    };
    writeUsers([...users, u]);
    localStorage.setItem(LS_SESSION, u.id);
    set({ user: strip(u) });
  },

  async signIn(email, password) {
    email = email.trim().toLowerCase();
    if (supabase) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(translate(error.message));
      set({ user: await loadSupabaseProfile() });
      return;
    }
    const u = readUsers().find((x) => x.email === email);
    if (!u || (await sha(u.salt, password)) !== u.hash) throw new Error('E-mail ou mot de passe incorrect.');
    localStorage.setItem(LS_SESSION, u.id);
    set({ user: strip(u) });
  },

  async signOut() {
    if (supabase) await supabase.auth.signOut();
    localStorage.removeItem(LS_SESSION);
    set({ user: null });
  },

  async resetPassword(email) {
    if (supabase) {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}${location.pathname}` });
      if (error) throw new Error(translate(error.message));
      return 'Si un compte existe, un lien de réinitialisation vient d’être envoyé.';
    }
    throw new Error('La récupération par e-mail nécessite Supabase (mode local actif). Voir le README.');
  },

  async updateProfile(patch) {
    const cur = get().user;
    if (!cur) return;
    const next = { ...cur, ...patch };
    if (supabase) {
      await supabase.from('profiles').upsert({ id: cur.id, name: next.name, avatar_url: next.avatar ?? null, color: next.color, status: next.status });
    } else {
      writeUsers(readUsers().map((u) => (u.id === cur.id ? { ...u, ...patch } : u)));
    }
    set({ user: next });
  },
}));
