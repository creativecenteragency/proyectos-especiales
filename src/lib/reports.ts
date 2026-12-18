import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { useAuth } from '../context/AuthContext'
import type { Client, Project } from '../types/database'
import type {
  AssetInfo,
  BlockContent,
  Lang,
  ReportListItem,
  ReportMeta,
  ReportSnapshot,
  ReportStatus,
  SnapshotBlock,
} from '../types/reports'

export function langOf(resolved: string | undefined): Lang {
  return resolved === 'pt-BR' ? 'pt' : 'es'
}

// ---------- lectura segura de contenido jsonb ----------

export function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

export function arr(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []
}

export function rec(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

// Campos de texto de un bloque en el idioma activo; lo que falte en portugués cae al español.
export function pick(content: BlockContent, lang: Lang): Record<string, unknown> {
  const base = content.es ?? {}
  return lang === 'es' ? base : { ...base, ...(content.pt ?? {}) }
}

// Par { es, pt } anidado (ítems de listas): devuelve el texto del idioma, con respaldo en español.
export function pair(v: unknown, lang: Lang): string {
  const r = rec(v)
  return (lang === 'pt' ? str(r.pt) || str(r.es) : str(r.es)) || ''
}

export function metaTitle(meta: ReportMeta, lang: Lang): string {
  return (lang === 'pt' ? meta.title_pt || meta.title_es : meta.title_es || meta.title_pt) || ''
}

export function metaSubtitle(meta: ReportMeta, lang: Lang): string {
  return (lang === 'pt' ? meta.subtitle_pt || meta.subtitle_es : meta.subtitle_es || meta.subtitle_pt) ?? ''
}

export function metaSummary(meta: ReportMeta, lang: Lang): string {
  return (lang === 'pt' ? meta.summary_pt || meta.summary_es : meta.summary_es || meta.summary_pt) ?? ''
}

export function isDemo(meta: ReportMeta): boolean {
  return meta.theme?.demo === true
}

export function accentOf(theme: Record<string, unknown> | undefined, fallback: string | null | undefined): string {
  const candidate = str(theme?.accent) || fallback || ''
  return /^#[0-9a-f]{6}$/i.test(candidate) ? candidate : '#f47a20'
}

// ---------- meses ----------

export function monthLabel(year: number, month: number, locale: string, style: 'long' | 'short' = 'long'): string {
  const label = new Intl.DateTimeFormat(locale, { month: style }).format(new Date(year, month - 1, 1))
  return label.charAt(0).toUpperCase() + label.slice(1).replace('.', '')
}

export function periodKey(meta: ReportMeta): number {
  return meta.period_year && meta.period_month ? meta.period_year * 100 + meta.period_month : 0
}

// Más nuevo primero; dentro de un mismo mes, por orden manual.
export function sortReports(items: ReportListItem[]): ReportListItem[] {
  return [...items].sort(
    (a, b) => periodKey(b.meta) - periodKey(a.meta) || a.meta.sort_order - b.meta.sort_order || a.meta.slug.localeCompare(b.meta.slug),
  )
}

export interface MonthGroup {
  key: number
  year: number | null
  month: number | null
  items: ReportListItem[]
}

export function groupByMonth(items: ReportListItem[]): MonthGroup[] {
  const groups = new Map<number, MonthGroup>()
  for (const item of sortReports(items)) {
    const key = periodKey(item.meta)
    const g = groups.get(key) ?? { key, year: item.meta.period_year, month: item.meta.period_month, items: [] }
    g.items.push(item)
    groups.set(key, g)
  }
  return [...groups.values()]
}

// ---------- árbol de bloques ----------

export interface BlockNode {
  block: SnapshotBlock
  children: BlockNode[]
}

export function buildTree(blocks: SnapshotBlock[]): BlockNode[] {
  const sorted = [...blocks].sort((a, b) => a.sort_order - b.sort_order)
  const nodes = new Map<string, BlockNode>(sorted.map((b) => [b.key, { block: b, children: [] }]))
  const roots: BlockNode[] = []
  for (const b of sorted) {
    const node = nodes.get(b.key)!
    const parent = b.parent_key ? nodes.get(b.parent_key) : undefined
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}

// ---------- videos incrustados (lista cerrada de sitios) ----------

export function safeHttpUrl(url: string): string | null {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null
  } catch {
    return null
  }
}

export function embedSrc(url: string): string | null {
  const safe = safeHttpUrl(url)
  if (!safe) return null
  const u = new URL(safe)
  const host = u.hostname.replace(/^www\./, '')
  if (host === 'youtu.be') return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}`
  if (host === 'youtube.com' || host === 'm.youtube.com') {
    const id = u.searchParams.get('v') ?? u.pathname.match(/^\/(?:shorts|embed)\/([\w-]+)/)?.[1]
    return id ? `https://www.youtube-nocookie.com/embed/${id}` : null
  }
  if (host === 'vimeo.com') {
    const id = u.pathname.match(/^\/(\d+)/)?.[1]
    return id ? `https://player.vimeo.com/video/${id}` : null
  }
  if (host === 'drive.google.com') {
    const id = u.pathname.match(/^\/file\/d\/([\w-]+)/)?.[1]
    return id ? `https://drive.google.com/file/d/${id}/preview` : null
  }
  return null
}

// ---------- acceso y datos ----------

export type ReportsRole = 'owner' | 'team' | 'auditor'

export function useReportsProject(slug: string | undefined) {
  const { session, profile } = useAuth()
  const userId = session?.user.id
  return useQuery({
    queryKey: ['reports-project', slug, userId],
    enabled: !!slug && !!userId,
    queryFn: async () => {
      const { data: project, error } = await supabase.from('projects').select('*, clients(*)').eq('slug', slug).single()
      if (error) throw error
      const { data: member } = await supabase
        .from('project_members')
        .select('role, can_publish')
        .eq('project_id', project.id)
        .eq('user_id', userId!)
        .maybeSingle()
      const role: ReportsRole = profile?.is_master ? 'owner' : member?.role === 'team' ? 'team' : 'auditor'
      // Publicar: el Owner siempre; el Equipo solo si tiene el permiso (la base lo vuelve a verificar).
      const canPublish = role === 'owner' || (role === 'team' && !!member?.can_publish)
      return { project: project as Project & { clients: Client | null }, role, canPublish }
    },
  })
}

export const canEditReports = (role: ReportsRole | undefined) => role === 'owner' || role === 'team'

type ListRow = {
  id: string
  slug: string
  title_es: string
  title_pt: string
  subtitle_es: string | null
  subtitle_pt: string | null
  summary_es: string | null
  summary_pt: string | null
  cover_asset_id: string | null
  period_year: number | null
  period_month: number | null
  sort_order: number
  status: ReportStatus
  theme: Record<string, unknown>
  author_name: string | null
  published_at: string | null
}

// Owner/Equipo ven los informes (borrador incluido). El Auditor lee solo versiones publicadas.
export function useReportList(projectId: string | undefined, role: ReportsRole | undefined) {
  return useQuery({
    queryKey: ['report-list', projectId, role],
    enabled: !!projectId && !!role,
    queryFn: async (): Promise<ReportListItem[]> => {
      if (canEditReports(role)) {
        const { data, error } = await supabase.from('reports').select('*').eq('project_id', projectId!)
        if (error) throw error
        return ((data ?? []) as ListRow[]).map((r) => ({
          id: r.id,
          status: r.status,
          published_at: r.published_at,
          meta: {
            slug: r.slug,
            title_es: r.title_es,
            title_pt: r.title_pt,
            subtitle_es: r.subtitle_es,
            subtitle_pt: r.subtitle_pt,
            summary_es: r.summary_es,
            summary_pt: r.summary_pt,
            cover_asset_id: r.cover_asset_id,
            period_year: r.period_year,
            period_month: r.period_month,
            sort_order: r.sort_order,
            theme: r.theme ?? {},
            author_name: r.author_name,
          },
        }))
      }
      const { data, error } = await supabase
        .from('report_versions')
        .select('report_id, published_at, meta:snapshot->meta')
        .eq('project_id', projectId!)
        .eq('is_current', true)
      if (error) throw error
      return ((data ?? []) as unknown as { report_id: string; published_at: string; meta: ReportMeta }[]).map((v) => ({
        id: v.report_id,
        status: 'publicado' as const,
        published_at: v.published_at,
        meta: { ...v.meta, theme: v.meta.theme ?? {} },
      }))
    },
  })
}

export interface LoadedReport {
  id: string
  status: ReportStatus
  published: ReportSnapshot | null
  draft: ReportSnapshot | null
}

export function useReport(projectId: string | undefined, reportSlug: string | undefined, role: ReportsRole | undefined) {
  return useQuery({
    queryKey: ['report', projectId, reportSlug, role],
    enabled: !!projectId && !!reportSlug && !!role,
    queryFn: async (): Promise<LoadedReport | null> => {
      if (canEditReports(role)) {
        const { data: r, error } = await supabase
          .from('reports')
          .select('*')
          .eq('project_id', projectId!)
          .eq('slug', reportSlug!)
          .maybeSingle()
        if (error) throw error
        if (!r) return null
        const row = r as ListRow
        const [{ data: blocks }, { data: version }] = await Promise.all([
          supabase.from('report_blocks').select('key,parent_key,slot,sort_order,type,content,hidden').eq('report_id', row.id),
          supabase.from('report_versions').select('snapshot').eq('report_id', row.id).eq('is_current', true).maybeSingle(),
        ])
        const draft: ReportSnapshot = {
          meta: {
            slug: row.slug,
            title_es: row.title_es,
            title_pt: row.title_pt,
            subtitle_es: row.subtitle_es,
            subtitle_pt: row.subtitle_pt,
            summary_es: row.summary_es,
            summary_pt: row.summary_pt,
            cover_asset_id: row.cover_asset_id,
            period_year: row.period_year,
            period_month: row.period_month,
            sort_order: row.sort_order,
            theme: row.theme ?? {},
            author_name: row.author_name,
          },
          blocks: ((blocks ?? []) as (SnapshotBlock & { hidden: boolean })[]).filter((b) => !b.hidden),
        }
        return { id: row.id, status: row.status, draft, published: (version?.snapshot as ReportSnapshot | undefined) ?? null }
      }
      const { data: version, error } = await supabase
        .from('report_versions')
        .select('report_id, snapshot')
        .eq('project_id', projectId!)
        .eq('is_current', true)
        .eq('snapshot->meta->>slug', reportSlug!)
        .maybeSingle()
      if (error) throw error
      if (!version) return null
      return { id: version.report_id, status: 'publicado', draft: null, published: version.snapshot as ReportSnapshot }
    },
  })
}

// ¿El borrador muestra algo distinto de lo publicado? Compara contenido, sin depender del orden de las claves.
export function differsFromPublished(draft: ReportSnapshot, published: ReportSnapshot): boolean {
  const canon = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(canon)
    if (!v || typeof v !== 'object') return v ?? null
    return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canon(x)]))
  }
  const norm = (s: ReportSnapshot) => {
    const meta: Record<string, unknown> = { ...s.meta }
    delete meta.draft_version
    const blocks = [...s.blocks]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((b) => ({ key: b.key, parent_key: b.parent_key, slot: b.slot, sort_order: b.sort_order, type: b.type, content: b.content }))
    return JSON.stringify(canon({ meta, blocks }))
  }
  return norm(draft) !== norm(published)
}

function collectAssetIds(snapshot: ReportSnapshot): string[] {
  const ids = new Set<string>()
  if (snapshot.meta.cover_asset_id) ids.add(snapshot.meta.cover_asset_id)
  const visit = (v: unknown) => {
    if (!v || typeof v !== 'object') return
    if (Array.isArray(v)) return v.forEach(visit)
    for (const [k, val] of Object.entries(v)) {
      if ((k === 'asset_id' || k === 'before_asset_id' || k === 'after_asset_id') && typeof val === 'string') ids.add(val)
      else if (k === 'asset_ids' && Array.isArray(val)) val.forEach((x) => typeof x === 'string' && ids.add(x))
      else visit(val)
    }
  }
  snapshot.blocks.forEach((b) => visit(b.content))
  return [...ids]
}

// Archivos privados: se piden URLs firmadas que vencen (no hay enlaces permanentes a los archivos).
export function useAssetUrls(snapshot: ReportSnapshot | null) {
  const ids = snapshot ? collectAssetIds(snapshot).sort() : []
  return useQuery({
    queryKey: ['report-assets', ids.join(',')],
    enabled: ids.length > 0,
    staleTime: 30 * 60 * 1000,
    queryFn: async (): Promise<Record<string, AssetInfo>> => {
      const { data, error } = await supabase
        .from('report_assets')
        .select('id, kind, storage_path, external_url, file_name, alt_es, alt_pt')
        .in('id', ids)
      if (error) throw error
      const rows = (data ?? []) as {
        id: string
        kind: AssetInfo['kind']
        storage_path: string | null
        external_url: string | null
        file_name: string | null
        alt_es: string | null
        alt_pt: string | null
      }[]
      const paths = rows.map((r) => r.storage_path).filter((p): p is string => !!p)
      const signed = paths.length ? await supabase.storage.from('report-media').createSignedUrls(paths, 3600) : { data: [] }
      const urlByPath = new Map((signed.data ?? []).map((s) => [s.path ?? '', s.signedUrl]))
      const out: Record<string, AssetInfo> = {}
      for (const r of rows) {
        out[r.id] = {
          id: r.id,
          kind: r.kind,
          url: (r.storage_path ? urlByPath.get(r.storage_path) : null) ?? safeHttpUrl(r.external_url ?? ''),
          name: r.file_name,
          alt_es: r.alt_es,
          alt_pt: r.alt_pt,
        }
      }
      return out
    },
  })
}
