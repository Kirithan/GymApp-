-- Fonte : schéma Supabase pour la synchronisation.
-- À exécuter une fois dans Supabase → SQL Editor → New query → Run.
-- Ré-exécutable sans risque (idempotent).

-- Une seule table : chaque ligne est un document de l'appli
-- (programme, réglages, séance, pesée), stocké en JSON.
create sequence if not exists public.docs_rev_seq;

create table if not exists public.docs (
  user_id    uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text    not null check (kind in ('program', 'settings', 'workout', 'body')),
  id         text    not null,
  data       jsonb,
  -- Horodatage (ms) de la modification sur l'appareil : la plus récente gagne.
  updated_at bigint  not null,
  deleted    boolean not null default false,
  -- Numéro de révision croissant : chaque appareil récupère ce qui a changé depuis sa dernière synchro.
  rev        bigint  not null default nextval('public.docs_rev_seq'),
  primary key (user_id, kind, id)
);

create index if not exists docs_user_rev_idx on public.docs (user_id, rev);

-- Nouvelle révision à chaque écriture ; une version plus ancienne n'écrase jamais une plus récente.
create or replace function public.docs_before_write()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  new.rev := nextval('public.docs_rev_seq');
  return new;
end;
$$;

drop trigger if exists docs_before_write on public.docs;
create trigger docs_before_write
  before insert or update on public.docs
  for each row execute function public.docs_before_write();

-- Sécurité : chaque utilisateur ne voit et ne modifie que ses propres lignes.
alter table public.docs enable row level security;

drop policy if exists "docs_select_own" on public.docs;
drop policy if exists "docs_insert_own" on public.docs;
drop policy if exists "docs_update_own" on public.docs;
drop policy if exists "docs_delete_own" on public.docs;

create policy "docs_select_own" on public.docs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "docs_insert_own" on public.docs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "docs_update_own" on public.docs
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "docs_delete_own" on public.docs
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.docs from anon;
grant select, insert, update, delete on public.docs to authenticated;
grant usage, select on sequence public.docs_rev_seq to authenticated;
