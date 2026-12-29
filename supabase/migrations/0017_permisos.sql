-- Ajuste de permisos de lectura y escritura.

-- Resumen por eje: la app no lo usa; queda sin acceso desde la API y respeta los permisos de quien consulta.
alter view public.axis_budget_summary set (security_invoker = true);
revoke all on public.axis_budget_summary from anon, authenticated;

-- Proveedores: Owner y Equipo ven todos; el cliente solo los que aparecen en tareas de sus proyectos.
-- (las subconsultas a tasks y task_costs ya vienen filtradas por los permisos de quien consulta)
drop policy "providers_select" on public.providers;
create policy "providers_select" on public.providers
  for select using (
    public.is_master()
    or exists (select 1 from public.project_members pm where pm.user_id = auth.uid() and pm.role = 'team')
    or exists (select 1 from public.tasks t where t.provider_id = providers.id)
    or exists (select 1 from public.task_costs c where c.provider_id = providers.id)
  );

drop policy "provider_projects_select" on public.provider_projects;
create policy "provider_projects_select" on public.provider_projects
  for select using (public.is_master() or public.is_project_member(project_id));

-- Comentarios: nadie puede escribir en nombre de otra persona.
drop policy "comments_insert" on public.comments;
create policy "comments_insert" on public.comments
  for insert with check (
    author_id = auth.uid()
    and (public.is_master() or public.is_project_member(public.project_of_task(task_id)))
  );

-- Integraciones: solo el Owner decide qué cuenta publicitaria corresponde a cada proyecto.
drop policy "integrations_write" on public.integrations;
create policy "integrations_write" on public.integrations
  for all using (public.is_master()) with check (public.is_master());

-- Logos: el bucket sigue siendo público para mostrarlos por su enlace, pero ya no se puede listar.
drop policy "client_logos_public_read" on storage.objects;
create policy "client_logos_master_read" on storage.objects
  for select using (bucket_id = 'client-logos' and public.is_master());
