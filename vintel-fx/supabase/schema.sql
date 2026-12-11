-- Vintel FX: neutral multi-tenant website management schema.
-- Run once in the Supabase SQL editor.

create extension if not exists pgcrypto;

create table if not exists public.sites (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  domain text unique,
  domain_status text not null default 'none' check (domain_status in ('none', 'pending', 'live')),
  settings jsonb not null default '{}'::jsonb,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_versions (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  version integer not null,
  name text not null,
  settings jsonb not null,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  unique(site_id, version)
);

create index if not exists sites_owner_created_idx on public.sites(owner, created_at desc);
create index if not exists sites_domain_idx on public.sites(domain) where published = true;
create index if not exists site_versions_site_version_idx on public.site_versions(site_id, version desc);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists sites_set_updated_at on public.sites;
create trigger sites_set_updated_at before update on public.sites
for each row execute function public.set_updated_at();

-- Keep a snapshot for every insert/update, making settings changes recoverable.
create or replace function public.snapshot_site_version()
returns trigger language plpgsql security definer set search_path = public as $$
declare next_version integer;
begin
  select coalesce(max(version), 0) + 1 into next_version
  from public.site_versions where site_id = new.id;

  insert into public.site_versions(site_id, version, name, settings, published)
  values (new.id, next_version, new.name, new.settings, new.published);

  return new;
end;
$$;

drop trigger if exists sites_snapshot_version on public.sites;
create trigger sites_snapshot_version after insert or update of name, settings, published on public.sites
for each row execute function public.snapshot_site_version();

alter table public.sites enable row level security;
alter table public.site_versions enable row level security;

drop policy if exists "owners manage their sites" on public.sites;
create policy "owners manage their sites" on public.sites
for all to authenticated
using (owner = auth.uid())
with check (owner = auth.uid());

drop policy if exists "owners read their versions" on public.site_versions;
create policy "owners read their versions" on public.site_versions
for select to authenticated
using (exists (
  select 1 from public.sites s where s.id = site_id and s.owner = auth.uid()
));

-- Public website configuration is intentionally read through the API server,
-- not by granting anonymous access to the underlying customer records.
revoke all on public.sites from anon;
revoke all on public.site_versions from anon;
grant select, insert, update, delete on public.sites to authenticated;
grant select on public.site_versions to authenticated;
