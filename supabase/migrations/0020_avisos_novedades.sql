-- Registro de los avisos por email enviados de cada novedad: cuándo, en qué idioma y a quién.
alter table public.news_entries add column notifications jsonb not null default '[]'::jsonb;
