export const NEWS_CATEGORIES = ['web', 'redes', 'pauta', 'contenido', 'creadores', 'reuniones', 'otros'] as const
export type NewsCategory = (typeof NEWS_CATEGORIES)[number]

export interface NewsEntry {
  id: string
  project_id: string
  entry_date: string // YYYY-MM-DD
  category: NewsCategory
  title: string
  body: string | null
  link_url: string | null
  metric_label: string | null
  metric_before: number | null
  metric_after: number | null
  in_report: boolean
  asset_ids: string[]
  created_at: string
  notifications?: { at: string; lang: 'es' | 'pt'; to: string[] }[]
}

export type NewsValues = Omit<NewsEntry, 'id' | 'project_id' | 'created_at' | 'notifications'>

// Persona del proyecto a la que se le puede avisar.
export interface Member {
  id: string
  email: string
  name: string | null
  role: 'team' | 'auditor'
}

export interface NotifyChoice {
  userIds: string[]
  lang: 'es' | 'pt'
}

// Fecha de hoy según el reloj de la persona (toISOString daría el día siguiente por la noche).
export function todayLocal(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Solo los campos editables (sin id, fechas de sistema ni autor).
export function toValues(e: NewsEntry): NewsValues {
  const { entry_date, category, title, body, link_url, metric_label, metric_before, metric_after, in_report, asset_ids } = e
  return { entry_date, category, title, body, link_url, metric_label, metric_before, metric_after, in_report, asset_ids }
}

export function emptyNews(): NewsValues {
  return {
    entry_date: todayLocal(),
    category: 'otros',
    title: '',
    body: null,
    link_url: null,
    metric_label: null,
    metric_before: null,
    metric_after: null,
    in_report: true,
    asset_ids: [],
  }
}

export const formatNewsDate = (date: string, lang: string) =>
  new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(new Date(`${date}T12:00:00`))

export function formatNewsMonth(month: string, lang: string): string {
  const text = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(new Date(`${month}-15T12:00:00`))
  return text.charAt(0).toUpperCase() + text.slice(1)
}
