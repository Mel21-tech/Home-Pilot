-- =====================================================================
-- Home Pilot — Phase 2 : foyer partagé, données des modules, historique,
-- corbeille, documents, synchronisation temps réel.
-- Pré-requis : supabase/schema.sql déjà exécuté.
-- À exécuter dans SQL Editor > New query > Run. Peut être relancé sans erreur.
-- =====================================================================

-- ---------- Foyer : code d'invitation ----------
alter table public.households add column if not exists invite_code text;
update public.households set invite_code = upper(substr(md5(random()::text || id::text), 1, 6)) where invite_code is null;
alter table public.households alter column invite_code set default upper(substr(md5(random()::text), 1, 6));
create unique index if not exists households_invite_code_key on public.households (invite_code);

drop policy if exists "foyer: mise à jour" on public.households;
create policy "foyer: mise à jour" on public.households for update using (public.is_member(id));

-- Créer un foyer (et en devenir membre) en une seule opération
create or replace function public.create_household(p_name text)
returns public.households language plpgsql security definer set search_path = public as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  insert into households (name, created_by) values (coalesce(nullif(trim(p_name), ''), 'Notre maison'), auth.uid()) returning * into h;
  insert into household_members (household_id, user_id, role) values (h.id, auth.uid(), 'owner');
  return h;
end $$;

-- Rejoindre un foyer avec son code (6 membres maximum)
create or replace function public.join_household(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid; n int;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  select id into hid from households where invite_code = upper(trim(p_code));
  if hid is null then raise exception 'Code invalide'; end if;
  select count(*) into n from household_members where household_id = hid;
  if n >= 6 then raise exception 'Ce foyer est complet'; end if;
  insert into household_members (household_id, user_id) values (hid, auth.uid()) on conflict do nothing;
  return hid;
end $$;

-- Générer un nouveau code (l'ancien ne fonctionne plus)
create or replace function public.regenerate_invite_code(p_household uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public.is_member(p_household) then raise exception 'Accès refusé'; end if;
  c := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
  update households set invite_code = c where id = p_household;
  return c;
end $$;

grant execute on function public.create_household(text) to authenticated;
grant execute on function public.join_household(text) to authenticated;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;

-- ---------- Données des modules ----------
-- Une table unique et typée par `kind` (event, task, transaction, document, trip…)
-- Visibilité : private (moi seul) / members (certains membres) / household (tous).
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  kind text not null,
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  visibility text not null default 'household' check (visibility in ('private', 'members', 'household')),
  shared_with uuid[] not null default '{}',
  parent_id uuid references public.items on delete cascade,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists items_household_kind on public.items (household_id, kind);
create index if not exists items_parent on public.items (parent_id);

create or replace function public.can_see(i public.items) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member(i.household_id) and (
    i.visibility = 'household' or i.owner_id = auth.uid()
    or (i.visibility = 'members' and auth.uid() = any(i.shared_with)));
$$;

alter table public.items enable row level security;
drop policy if exists "items: lecture" on public.items;
create policy "items: lecture" on public.items for select using (public.can_see(items));
drop policy if exists "items: création" on public.items;
create policy "items: création" on public.items for insert with check (public.is_member(household_id) and owner_id = auth.uid());
drop policy if exists "items: modification" on public.items;
create policy "items: modification" on public.items for update using (public.can_see(items)) with check (public.is_member(household_id));
drop policy if exists "items: suppression" on public.items;
create policy "items: suppression" on public.items for delete using (public.can_see(items));

-- ---------- Historique automatique ----------
create table if not exists public.item_history (
  id bigint generated always as identity primary key,
  item_id uuid not null,
  household_id uuid not null references public.households on delete cascade,
  actor uuid,
  action text not null,           -- created / updated / deleted / restored
  data jsonb,
  at timestamptz not null default now()
);
create index if not exists item_history_item on public.item_history (item_id, at desc);
alter table public.item_history enable row level security;
drop policy if exists "historique: lecture" on public.item_history;
create policy "historique: lecture" on public.item_history for select using (
  exists (select 1 from public.items i where i.id = item_history.item_id and public.can_see(i))
);

create or replace function public.items_track() returns trigger
language plpgsql security definer set search_path = public as $$
declare act text;
begin
  if tg_op = 'INSERT' then act := 'created';
  elsif new.deleted_at is not null and old.deleted_at is null then act := 'deleted';
  elsif new.deleted_at is null and old.deleted_at is not null then act := 'restored';
  else act := 'updated'; end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  insert into item_history (item_id, household_id, actor, action, data) values (new.id, new.household_id, auth.uid(), act, new.data);
  return new;
end $$;
drop trigger if exists items_track on public.items;
create trigger items_track before insert or update on public.items for each row execute function public.items_track();

-- ---------- Stockage des fichiers (photos, documents, tickets) ----------
-- Chemin des fichiers : <household_id>/<…>
drop policy if exists "docs: lecture" on storage.objects;
create policy "docs: lecture" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "docs: envoi" on storage.objects;
create policy "docs: envoi" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "docs: suppression" on storage.objects;
create policy "docs: suppression" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.is_member(((storage.foldername(name))[1])::uuid));

-- ---------- Synchronisation temps réel entre membres ----------
do $$ begin
  alter publication supabase_realtime add table public.items;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- ---------- Droits d'accès de l'API (certains projets Supabase récents ne les donnent plus par défaut) ----------
-- La sécurité reste assurée par les règles RLS ci-dessus.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
notify pgrst, 'reload schema';
