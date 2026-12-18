-- 0015: Informes de gestión (solo tablas nuevas; no modifica nada existente salvo una columna nueva en project_members).
-- Idea central: el borrador vive en reports + report_blocks (solo Owner/Equipo). Publicar guarda una foto inmutable
-- en report_versions. El Auditor/Cliente lee únicamente esa foto, nunca las tablas de borrador.

alter table public.project_members add column can_publish boolean not null default false;

-- ============================================================
-- TABLAS
-- ============================================================
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  slug text not null,
  title_es text not null default '',
  title_pt text not null default '',
  subtitle_es text,
  subtitle_pt text,
  summary_es text,
  summary_pt text,
  cover_asset_id uuid,
  period_year int check (period_year between 2000 and 2100),
  period_month int check (period_month between 1 and 12),
  sort_order int not null default 0,
  status text not null default 'borrador'
    check (status in ('borrador', 'en_revision', 'publicado', 'archivado')),
  theme jsonb not null default '{}'::jsonb,
  author_name text,
  version int not null default 1,
  published_version_id uuid,
  published_at timestamptz,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, slug)
);

create table public.report_blocks (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  key text not null,
  parent_key text,
  slot text,
  sort_order int not null default 0,
  type text not null check (type ~ '^[a-z][a-z0-9_]*$'),
  content jsonb not null default '{}'::jsonb,
  hidden boolean not null default false,
  es_updated_at timestamptz,
  pt_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  unique (report_id, key)
);
create index report_blocks_report_idx on public.report_blocks (report_id, sort_order);

create table public.report_versions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  version_no int not null,
  snapshot jsonb not null,
  note text,
  is_current boolean not null default true,
  published_by uuid references public.profiles(id) on delete set null,
  published_at timestamptz not null default now(),
  unique (report_id, version_no)
);
create unique index report_versions_one_current on public.report_versions (report_id) where is_current;

alter table public.reports
  add constraint reports_published_version_fk
  foreign key (published_version_id) references public.report_versions(id) on delete set null;

create table public.report_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  report_id uuid references public.reports(id) on delete set null,
  kind text not null check (kind in ('image', 'pdf', 'video', 'file', 'link')),
  storage_path text,
  thumb_path text,
  external_url text,
  file_name text,
  mime_type text,
  size_bytes bigint,
  width int,
  height int,
  alt_es text,
  alt_pt text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (storage_path is not null or external_url is not null)
);
create index report_assets_project_idx on public.report_assets (project_id);

alter table public.reports
  add constraint reports_cover_asset_fk
  foreign key (cover_asset_id) references public.report_assets(id) on delete set null;

create table public.report_version_assets (
  version_id uuid not null references public.report_versions(id) on delete cascade,
  asset_id uuid not null references public.report_assets(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  primary key (version_id, asset_id)
);

create table public.report_activity (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  user_id uuid default auth.uid() references public.profiles(id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index report_activity_report_idx on public.report_activity (report_id, created_at desc);

-- ============================================================
-- FUNCIONES AUXILIARES (security definer, como las existentes)
-- ============================================================
create function public.can_edit_reports(p_id uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select public.is_master() or public.is_project_team(p_id);
$$;

create function public.can_publish_reports(p_id uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select public.is_master() or exists (
    select 1 from public.project_members
    where project_id = p_id and user_id = auth.uid() and role = 'team' and can_publish
  );
$$;

create function public.report_project(r_id uuid)
returns uuid language sql security definer stable set search_path = public as $$
  select project_id from public.reports where id = r_id;
$$;

create function public.report_is_live(r_id uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.reports where id = r_id and status = 'publicado');
$$;

create function public.asset_is_published(a_id uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1
    from public.report_version_assets va
    join public.report_versions v on v.id = va.version_id
    where va.asset_id = a_id and v.is_current and public.report_is_live(v.report_id)
  );
$$;

-- Carpeta de proyecto dentro del bucket: <project_id>/...  (devuelve null si no es un uuid válido)
create function public.media_project(obj_name text)
returns uuid language sql immutable set search_path = public as $$
  select case when split_part(obj_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(obj_name, '/', 1)::uuid end;
$$;

create function public.media_is_published(obj_name text)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1
    from public.report_assets a
    where (a.storage_path = obj_name or a.thumb_path = obj_name)
      and public.is_project_member(a.project_id)
      and public.asset_is_published(a.id)
  );
$$;

-- ============================================================
-- TRIGGERS
-- ============================================================
create trigger reports_updated_at before update on public.reports
  for each row execute procedure public.set_updated_at();
create trigger report_blocks_updated_at before update on public.report_blocks
  for each row execute procedure public.set_updated_at();

-- Detección de traducciones desactualizadas: marca cuándo cambió cada idioma de un bloque.
create function public.report_blocks_lang_stamps()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.content ? 'es' then new.es_updated_at := now(); end if;
    if new.content ? 'pt' then new.pt_updated_at := now(); end if;
  else
    if (new.content -> 'es') is distinct from (old.content -> 'es') then new.es_updated_at := now(); end if;
    if (new.content -> 'pt') is distinct from (old.content -> 'pt') then new.pt_updated_at := now(); end if;
  end if;
  return new;
end;
$$;
create trigger report_blocks_lang before insert or update on public.report_blocks
  for each row execute procedure public.report_blocks_lang_stamps();

-- Cada cambio de bloques sube el contador de versión del borrador (control de concurrencia para la web y el MCP).
create function public.report_blocks_bump_version()
returns trigger language plpgsql as $$
declare r uuid;
begin
  r := coalesce(new.report_id, old.report_id);
  update public.reports set version = version + 1, updated_by = auth.uid() where id = r;
  return null;
end;
$$;
create trigger report_blocks_bump after insert or update or delete on public.report_blocks
  for each row execute procedure public.report_blocks_bump_version();

-- Solo publish_report() puede dejar un informe en "publicado"; despublicar exige permiso de publicación.
create function public.reports_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('app.publishing', true), '') = 'on' then
    return new;
  end if;
  if new.status = 'publicado' and old.status is distinct from 'publicado' then
    raise exception 'Un informe solo se publica con publish_report()' using errcode = '42501';
  end if;
  if new.published_version_id is distinct from old.published_version_id
     or new.published_at is distinct from old.published_at then
    raise exception 'La versión publicada solo cambia al publicar' using errcode = '42501';
  end if;
  if old.status = 'publicado' and new.status <> 'publicado' and not public.can_publish_reports(old.project_id) then
    raise exception 'No tenés permiso para despublicar este informe' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger reports_guard_trg before update on public.reports
  for each row execute procedure public.reports_guard();

create function public.reports_log_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into public.report_activity (report_id, user_id, action, detail)
    values (new.id, auth.uid(), 'status_changed', jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  return null;
end;
$$;
create trigger reports_log_status_trg after update on public.reports
  for each row execute procedure public.reports_log_status();

-- ============================================================
-- PUBLICAR: guarda una foto inmutable del borrador
-- ============================================================
create function public.publish_report(p_report uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  r public.reports;
  v_id uuid;
  v_no int;
  snap jsonb;
begin
  select * into r from public.reports where id = p_report for update;
  if not found then
    raise exception 'Informe inexistente' using errcode = 'P0002';
  end if;
  if not public.can_publish_reports(r.project_id) then
    raise exception 'No tenés permiso para publicar' using errcode = '42501';
  end if;
  if btrim(r.title_es) = '' and btrim(r.title_pt) = '' then
    raise exception 'El informe necesita título antes de publicarse' using errcode = '22023';
  end if;

  select coalesce(max(version_no), 0) + 1 into v_no from public.report_versions where report_id = p_report;

  snap := jsonb_build_object(
    'meta', jsonb_build_object(
      'slug', r.slug,
      'title_es', r.title_es, 'title_pt', r.title_pt,
      'subtitle_es', r.subtitle_es, 'subtitle_pt', r.subtitle_pt,
      'summary_es', r.summary_es, 'summary_pt', r.summary_pt,
      'cover_asset_id', r.cover_asset_id,
      'period_year', r.period_year, 'period_month', r.period_month,
      'sort_order', r.sort_order, 'theme', r.theme, 'author_name', r.author_name,
      'draft_version', r.version
    ),
    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', b.key, 'parent_key', b.parent_key, 'slot', b.slot,
        'sort_order', b.sort_order, 'type', b.type, 'content', b.content
      ) order by b.sort_order, b.key)
      from public.report_blocks b where b.report_id = p_report and not b.hidden
    ), '[]'::jsonb)
  );

  update public.report_versions set is_current = false where report_id = p_report and is_current;

  insert into public.report_versions (report_id, project_id, version_no, snapshot, note, published_by)
  values (p_report, r.project_id, v_no, snap, p_note, auth.uid())
  returning id into v_id;

  insert into public.report_version_assets (version_id, asset_id, project_id)
  select v_id, a.id, a.project_id
  from public.report_assets a
  where a.project_id = r.project_id and position(a.id::text in snap::text) > 0;

  perform set_config('app.publishing', 'on', true);
  update public.reports
     set status = 'publicado', published_version_id = v_id, published_at = now()
   where id = p_report;
  perform set_config('app.publishing', 'off', true);

  insert into public.report_activity (report_id, user_id, action, detail)
  values (p_report, auth.uid(), 'published', jsonb_build_object('version_no', v_no, 'note', p_note));

  return v_id;
end;
$$;
revoke all on function public.publish_report(uuid, text) from public, anon;
grant execute on function public.publish_report(uuid, text) to authenticated;

-- ============================================================
-- RLS
-- ============================================================
alter table public.reports enable row level security;
alter table public.report_blocks enable row level security;
alter table public.report_versions enable row level security;
alter table public.report_assets enable row level security;
alter table public.report_version_assets enable row level security;
alter table public.report_activity enable row level security;

revoke all on public.reports, public.report_blocks, public.report_versions,
  public.report_assets, public.report_version_assets, public.report_activity from anon;
revoke insert, update, delete on public.report_versions, public.report_version_assets from authenticated;

-- reports / bloques: borrador, solo Owner y Equipo (el Auditor no entra nunca)
create policy reports_select on public.reports
  for select using (public.can_edit_reports(project_id));
create policy reports_insert on public.reports
  for insert with check (
    public.can_edit_reports(project_id) and status <> 'publicado'
    and published_version_id is null and published_at is null
  );
create policy reports_update on public.reports
  for update using (public.can_edit_reports(project_id)) with check (public.can_edit_reports(project_id));
create policy reports_delete on public.reports
  for delete using (public.is_master());

create policy report_blocks_all on public.report_blocks
  for all using (public.can_edit_reports(public.report_project(report_id)))
  with check (public.can_edit_reports(public.report_project(report_id)));

-- versiones publicadas: Equipo ve el historial; el Auditor solo la versión vigente de informes publicados
create policy report_versions_select on public.report_versions
  for select using (
    public.can_edit_reports(project_id)
    or (public.is_project_member(project_id) and is_current and public.report_is_live(report_id))
  );

create policy report_assets_select on public.report_assets
  for select using (
    public.can_edit_reports(project_id)
    or (public.is_project_member(project_id) and public.asset_is_published(id))
  );
create policy report_assets_insert on public.report_assets
  for insert with check (public.can_edit_reports(project_id));
create policy report_assets_update on public.report_assets
  for update using (public.can_edit_reports(project_id)) with check (public.can_edit_reports(project_id));
create policy report_assets_delete on public.report_assets
  for delete using (public.can_edit_reports(project_id));

create policy report_version_assets_select on public.report_version_assets
  for select using (public.can_edit_reports(project_id));

create policy report_activity_select on public.report_activity
  for select using (public.can_edit_reports(public.report_project(report_id)));
create policy report_activity_insert on public.report_activity
  for insert with check (public.can_edit_reports(public.report_project(report_id)) and user_id = auth.uid());

-- ============================================================
-- STORAGE: bucket privado (carpeta = project_id)
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'report-media', 'report-media', false, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
        'application/pdf', 'video/mp4', 'video/webm']
)
on conflict (id) do nothing;

create policy report_media_select on storage.objects
  for select using (
    bucket_id = 'report-media'
    and (public.can_edit_reports(public.media_project(name)) or public.media_is_published(name))
  );
create policy report_media_insert on storage.objects
  for insert with check (bucket_id = 'report-media' and public.can_edit_reports(public.media_project(name)));
create policy report_media_update on storage.objects
  for update using (bucket_id = 'report-media' and public.can_edit_reports(public.media_project(name)));
create policy report_media_delete on storage.objects
  for delete using (bucket_id = 'report-media' and public.can_edit_reports(public.media_project(name)));
