-- =====================================================================
-- Home Pilot — schéma de base (Phase 1 → fondations pour la Phase 2)
-- À exécuter dans Supabase : SQL Editor > New query > Run
-- Peut être relancé sans erreur (idempotent).
-- =====================================================================

-- Profils (1 par compte)
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default 'Membre',
  avatar_url text,
  color text not null default '#e2c497',
  status text not null default 'Disponible',
  created_at timestamptz not null default now()
);

-- Espace partagé (le « foyer ») et ses membres
create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Notre maison',
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.household_members (
  household_id uuid references public.households on delete cascade,
  user_id uuid references auth.users on delete cascade,
  role text not null default 'member',
  primary key (household_id, user_id)
);

-- Tableau de bord personnel (widgets + préférences d'affichage)
create table if not exists public.dashboard_layouts (
  user_id uuid primary key references auth.users on delete cascade,
  prefs jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Visibilité commune à tous les futurs modules : privé / certains membres / tous
do $$ begin
  create type visibility as enum ('private', 'members', 'household');
exception when duplicate_object then null; end $$;

-- ---------------- Sécurité (Row Level Security) ----------------
alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.dashboard_layouts enable row level security;

create or replace function public.is_member(h uuid) returns boolean
language sql security definer stable as $$
  select exists (select 1 from public.household_members where household_id = h and user_id = auth.uid());
$$;

-- profils : je modifie le mien, je vois ceux des membres de mes foyers
drop policy if exists "profil: lecture" on public.profiles;
create policy "profil: lecture" on public.profiles for select using (
  id = auth.uid() or exists (
    select 1 from public.household_members a join public.household_members b using (household_id)
    where a.user_id = auth.uid() and b.user_id = profiles.id)
);
drop policy if exists "profil: écriture" on public.profiles;
create policy "profil: écriture" on public.profiles for insert with check (id = auth.uid());
drop policy if exists "profil: mise à jour" on public.profiles;
create policy "profil: mise à jour" on public.profiles for update using (id = auth.uid());

drop policy if exists "foyer: lecture" on public.households;
create policy "foyer: lecture" on public.households for select using (public.is_member(id));
drop policy if exists "foyer: création" on public.households;
create policy "foyer: création" on public.households for insert with check (created_by = auth.uid());
drop policy if exists "membres: lecture" on public.household_members;
create policy "membres: lecture" on public.household_members for select using (public.is_member(household_id));
drop policy if exists "membres: rejoindre son foyer" on public.household_members;
create policy "membres: rejoindre son foyer" on public.household_members for insert with check (user_id = auth.uid());

drop policy if exists "dashboard: perso" on public.dashboard_layouts;
create policy "dashboard: perso" on public.dashboard_layouts for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Stockage : bucket privé « documents » (Phase 2) et public « avatars »
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true) on conflict do nothing;
insert into storage.buckets (id, name, public) values ('documents', 'documents', false) on conflict do nothing;
