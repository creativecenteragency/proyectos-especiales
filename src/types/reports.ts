// Informes de gestión. Refleja supabase/migrations/0015_informes.sql.

export type ReportStatus = 'borrador' | 'en_revision' | 'publicado' | 'archivado'

export type Lang = 'es' | 'pt'

// Contenido de un bloque: textos por idioma (es / pt) y datos que no dependen del idioma (data).
export interface BlockContent {
  es?: Record<string, unknown>
  pt?: Record<string, unknown>
  data?: Record<string, unknown>
}

export interface SnapshotBlock {
  key: string
  parent_key: string | null
  slot: string | null
  sort_order: number
  type: string
  content: BlockContent
}

export interface ReportMeta {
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
  theme: Record<string, unknown>
  author_name: string | null
  draft_version?: number
}

// Lo que lee el lector: igual para una versión publicada y para un borrador.
export interface ReportSnapshot {
  meta: ReportMeta
  blocks: SnapshotBlock[]
}

// Una fila de la biblioteca.
export interface ReportListItem {
  id: string
  meta: ReportMeta
  status: ReportStatus
  published_at: string | null
}

export interface AssetInfo {
  id: string
  kind: 'image' | 'pdf' | 'video' | 'file' | 'link'
  url: string | null
  name: string | null
  alt_es: string | null
  alt_pt: string | null
}
