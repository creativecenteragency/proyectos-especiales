-- Muro de novedades: anotaciones con fecha que después alimentan el informe mensual.
-- Por ahora solo las ve y las edita el Owner (también a través del conector, que usa su sesión).

create table public.news_entries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  entry_date date not null default current_date,
  category text not null default 'otros'
    check (category in ('web', 'redes', 'pauta', 'contenido', 'creadores', 'reuniones', 'otros')),
  title text not null check (char_length(title) between 1 and 200),
  body text check (char_length(body) <= 5000),
  link_url text check (link_url ~* '^https?://'),
  metric_label text check (char_length(metric_label) <= 80),
  metric_before numeric,
  metric_after numeric,
  in_report boolean not null default true,
  asset_ids uuid[] not null default '{}',
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index news_entries_project_date_idx on public.news_entries (project_id, entry_date desc);

create trigger news_entries_updated_at before update on public.news_entries
  for each row execute procedure public.set_updated_at();

alter table public.news_entries enable row level security;

revoke all on public.news_entries from anon;

create policy news_entries_owner on public.news_entries
  for all using (public.is_master()) with check (public.is_master());
