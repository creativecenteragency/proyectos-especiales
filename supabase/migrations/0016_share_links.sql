-- 0016: Enlaces compartidos de informes (ver sin crear cuenta).
-- Cada enlace lleva un código aleatorio de 256 bits. Solo el Owner los crea, ve y revoca (RLS).
-- Quien abre el enlace NO toca esta tabla: la Edge Function "share" valida el código con la clave de servicio
-- y entrega únicamente informes publicados y sus archivos, con URLs temporales.
-- report_id null = el enlace abre la biblioteca completa de informes publicados del proyecto.

create table public.report_share_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  report_id uuid references public.reports(id) on delete cascade,
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{43}$'),
  label text not null default '',
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  open_count int not null default 0,
  last_opened_at timestamptz
);
create index report_share_links_project_idx on public.report_share_links (project_id);

-- El informe del enlace tiene que ser del mismo proyecto.
create function public.report_share_links_check()
returns trigger language plpgsql as $$
begin
  if new.report_id is not null and public.report_project(new.report_id) is distinct from new.project_id then
    raise exception 'El informe no pertenece a ese proyecto' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger report_share_links_check_trg before insert or update on public.report_share_links
  for each row execute procedure public.report_share_links_check();

alter table public.report_share_links enable row level security;

create policy share_links_owner_all on public.report_share_links
  for all to authenticated
  using (public.is_master())
  with check (public.is_master());

revoke all on table public.report_share_links from anon;
