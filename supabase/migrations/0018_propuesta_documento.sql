-- Documento HTML de la propuesta original de cada proyecto.
-- El contenido vive en la base (es material del cliente, no va al repositorio).
-- Lo leen los miembros del proyecto; solo el Owner lo sube, reemplaza o quita.

create table public.project_proposals (
  project_id uuid primary key references public.projects(id) on delete cascade,
  html text not null check (octet_length(html) <= 5242880),
  file_name text,
  updated_at timestamptz not null default now()
);

alter table public.project_proposals enable row level security;

revoke all on public.project_proposals from anon;

create policy project_proposals_select on public.project_proposals
  for select using (public.is_master() or public.is_project_member(project_id));

create policy project_proposals_write on public.project_proposals
  for all using (public.is_master()) with check (public.is_master());
