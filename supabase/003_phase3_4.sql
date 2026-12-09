-- =====================================================================
-- Home Pilot — Phases 3 & 4 : sauvegardes quotidiennes, restauration,
-- abonnements aux notifications push.
-- Pré-requis : schema.sql et 002_phase2.sql déjà exécutés.
-- À exécuter dans SQL Editor > New query > Run. Peut être relancé sans erreur.
-- =====================================================================

-- ---------- Sauvegardes ----------
-- Une sauvegarde = une copie complète des données de la maison à un instant donné.
-- Aucun accès direct à la table : tout passe par les fonctions ci-dessous,
-- qui ne renvoient à chacun que ce qu'il a le droit de voir.
create table if not exists public.backups (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households on delete cascade,
  created_at timestamptz not null default now(),
  kind text not null default 'auto' check (kind in ('auto', 'manual')),
  item_count int not null default 0,
  snapshot jsonb not null default '[]'::jsonb
);
create index if not exists backups_household on public.backups (household_id, created_at desc);
alter table public.backups enable row level security;
revoke all on public.backups from anon, authenticated;

-- Un élément de sauvegarde est-il visible par l'utilisateur connecté ?
create or replace function public.snap_visible(e jsonb) returns boolean
language sql stable as $$
  select e->>'visibility' = 'household' or e->>'owner_id' = auth.uid()::text
    or (e->>'visibility' = 'members' and e->'shared_with' ? auth.uid()::text);
$$;

create or replace function public.backup_household(p_household uuid, p_kind text default 'auto')
returns bigint language plpgsql security definer set search_path = public as $$
declare bid bigint;
begin
  insert into backups (household_id, kind, item_count, snapshot)
  select p_household, p_kind, count(*), coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb)
  from items i where i.household_id = p_household and i.deleted_at is null
  returning id into bid;
  -- conservation : 30 jours pour les automatiques, 20 manuelles maximum
  delete from backups where household_id = p_household and kind = 'auto' and created_at < now() - interval '30 days';
  delete from backups where id in (select id from backups where household_id = p_household and kind = 'manual' order by created_at desc offset 20);
  return bid;
end $$;
revoke execute on function public.backup_household(uuid, text) from public, anon, authenticated;

-- Tâche quotidienne : sauvegarde de toutes les maisons
create or replace function public.backup_all() returns int
language plpgsql security definer set search_path = public as $$
declare h record; n int := 0;
begin
  for h in select id from households loop perform backup_household(h.id, 'auto'); n := n + 1; end loop;
  return n;
end $$;
revoke execute on function public.backup_all() from public, anon, authenticated;

-- Sauvegarde manuelle (bouton « Sauvegarder maintenant »)
create or replace function public.backup_now(p_household uuid) returns bigint
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_household) then raise exception 'Accès refusé'; end if;
  return backup_household(p_household, 'manual');
end $$;

create or replace function public.list_backups(p_household uuid)
returns table (id bigint, created_at timestamptz, kind text, item_count int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_household) then raise exception 'Accès refusé'; end if;
  return query select b.id, b.created_at, b.kind, b.item_count from backups b where b.household_id = p_household order by b.created_at desc limit 60;
end $$;

-- Contenu d'une sauvegarde (uniquement ce que l'utilisateur peut voir)
create or replace function public.backup_items(p_backup bigint) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
declare hid uuid;
begin
  select household_id into hid from backups where id = p_backup;
  if hid is null or not is_member(hid) then raise exception 'Accès refusé'; end if;
  return query select e from backups b, jsonb_array_elements(b.snapshot) e where b.id = p_backup and snap_visible(e);
end $$;

create or replace function public.restore_snapshot_item(e jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into items (id, household_id, kind, owner_id, visibility, shared_with, parent_id, data, created_at, updated_at, deleted_at)
  values ((e->>'id')::uuid, (e->>'household_id')::uuid, e->>'kind', (e->>'owner_id')::uuid, e->>'visibility',
          coalesce(array(select jsonb_array_elements_text(e->'shared_with'))::uuid[], '{}'), nullif(e->>'parent_id', '')::uuid,
          e->'data', (e->>'created_at')::timestamptz, now(), null)
  on conflict (id) do update set data = excluded.data, visibility = excluded.visibility, shared_with = excluded.shared_with,
    parent_id = excluded.parent_id, deleted_at = null;
end $$;
revoke execute on function public.restore_snapshot_item(jsonb) from public, anon, authenticated;

-- Restauration sélective d'un élément
create or replace function public.restore_item(p_backup bigint, p_item uuid) returns void
language plpgsql security definer set search_path = public as $$
declare hid uuid; e jsonb;
begin
  select household_id into hid from backups where id = p_backup;
  if hid is null or not is_member(hid) then raise exception 'Accès refusé'; end if;
  select x into e from backups b, jsonb_array_elements(b.snapshot) x where b.id = p_backup and (x->>'id')::uuid = p_item;
  if e is null or not snap_visible(e) then raise exception 'Élément introuvable dans cette sauvegarde'; end if;
  perform restore_snapshot_item(e);
end $$;

-- Restauration complète à la date de la sauvegarde.
-- Les éléments créés depuis partent dans la corbeille (rien n'est détruit).
create or replace function public.restore_full(p_backup bigint) returns int
language plpgsql security definer set search_path = public as $$
declare hid uuid; e jsonb; n int := 0;
begin
  select household_id into hid from backups where id = p_backup;
  if hid is null or not is_member(hid) then raise exception 'Accès refusé'; end if;
  -- sécurité : on sauvegarde l'état actuel avant de restaurer
  perform backup_household(hid, 'manual');
  for e in select x from backups b, jsonb_array_elements(b.snapshot) x where b.id = p_backup and snap_visible(x) loop
    perform restore_snapshot_item(e); n := n + 1;
  end loop;
  update items i set deleted_at = now()
  where i.household_id = hid and i.deleted_at is null and can_see(i)
    and not exists (select 1 from backups b, jsonb_array_elements(b.snapshot) x where b.id = p_backup and (x->>'id')::uuid = i.id);
  return n;
end $$;

grant execute on function public.backup_now(uuid) to authenticated;
grant execute on function public.list_backups(uuid) to authenticated;
grant execute on function public.backup_items(bigint) to authenticated;
grant execute on function public.restore_item(bigint, uuid) to authenticated;
grant execute on function public.restore_full(bigint) to authenticated;

-- Planification quotidienne à 3 h (extension pg_cron de Supabase)
do $$ begin
  create extension if not exists pg_cron;
exception when others then raise notice 'pg_cron indisponible : activez-le dans Database > Extensions puis relancez ce script.';
end $$;
do $$ begin
  perform cron.unschedule('home-pilot-backup');
exception when others then null;
end $$;
do $$ begin
  perform cron.schedule('home-pilot-backup', '0 3 * * *', 'select public.backup_all()');
exception when others then raise notice 'Planification impossible : %', sqlerrm;
end $$;

-- ---------- Abonnements aux notifications push ----------
create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "push: perso" on public.push_subscriptions;
create policy "push: perso" on public.push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Droits d'accès de l'API ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant usage, select on all sequences in schema public to authenticated;
notify pgrst, 'reload schema';
