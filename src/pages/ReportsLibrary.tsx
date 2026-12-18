import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import BrandMark from '../components/BrandMark'
import LanguageSwitcher from '../components/LanguageSwitcher'
import AssetsPanel from '../components/reports/AssetsPanel'
import {
  accentOf,
  canEditReports,
  groupByMonth,
  isDemo,
  langOf,
  metaSubtitle,
  metaTitle,
  monthLabel,
  useReportList,
  useReportsProject,
} from '../lib/reports'
import type { ReportListItem, ReportStatus } from '../types/reports'

const STATUS_STYLE: Record<ReportStatus, string> = {
  borrador: 'bg-brand-line/70 text-brand-gray',
  en_revision: 'bg-brand-blue/15 text-brand-blue',
  publicado: 'bg-brand-green/15 text-brand-green',
  archivado: 'bg-brand-red/10 text-brand-red',
}

export default function ReportsLibrary() {
  const { t, i18n } = useTranslation()
  const lang = langOf(i18n.resolvedLanguage)
  const locale = lang === 'pt' ? 'pt-BR' : 'es-AR'
  const { slug } = useParams<{ slug: string }>()
  const { data: access, isLoading: loadingAccess } = useReportsProject(slug)
  const projectId = access?.project.id
  const role = access?.role
  const { data: items, isLoading } = useReportList(projectId, role)
  const [yearFilter, setYearFilter] = useState<number | 'all' | null>(null)
  const [showAssets, setShowAssets] = useState(false)
  const editor = canEditReports(role)

  const years = useMemo(() => {
    const ys = new Set<number>()
    for (const it of items ?? []) if (it.meta.period_year) ys.add(it.meta.period_year)
    return [...ys].sort((a, b) => b - a)
  }, [items])

  if (loadingAccess || isLoading || !access) {
    return <div className="min-h-screen flex items-center justify-center text-brand-gray">{t('common.loading')}</div>
  }

  const { project } = access
  const accent = accentOf(undefined, project.clients?.brand_color)
  // Por defecto, el año en curso si tiene informes; si no, el más reciente.
  const currentYear = new Date().getFullYear()
  const selectedYear = yearFilter ?? (years.includes(currentYear) ? currentYear : years[0]) ?? 'all'
  const visible = (items ?? []).filter((it) => selectedYear === 'all' || it.meta.period_year === selectedYear)
  const groups = groupByMonth(visible)
  const stripYear = selectedYear === 'all' ? years[0] : selectedYear
  const countByMonth = new Map<number, number>()
  for (const it of items ?? []) {
    if (it.meta.period_year === stripYear && it.meta.period_month) {
      countByMonth.set(it.meta.period_month, (countByMonth.get(it.meta.period_month) ?? 0) + 1)
    }
  }

  const projectName = lang === 'pt' ? project.name_pt || project.name : project.name

  return (
    <div className="min-h-screen bg-brand-cream">
      <header className="bg-brand-carbon text-white">
        <div className="max-w-5xl mx-auto px-6 py-8">
          <div className="flex items-center justify-between">
            <Link to={`/proyecto/${project.slug}`} className="text-xs text-white/60 hover:text-white">
              {t('informes.backToProject')}
            </Link>
            <LanguageSwitcher className="border-white/20 text-white/80" />
          </div>
          <div className="flex items-center gap-3 mt-4">
            <BrandMark variant="negative" className="h-6 w-6" />
            {(project.clients?.logo_url_negative || project.clients?.logo_url) && (
              <img src={project.clients.logo_url_negative || project.clients.logo_url || ''} alt={project.clients.name} className="h-6 max-w-[120px] object-contain" />
            )}
          </div>
          <h1 className="text-3xl font-bold mt-4">{t('informes.libraryTitle')}</h1>
          <p className="text-white/60 mt-1">{projectName}</p>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8">
        {editor && (
          <div className="mb-6">
            <button
              type="button"
              onClick={() => setShowAssets((v) => !v)}
              aria-expanded={showAssets}
              className="text-sm font-semibold text-brand-carbon hover:text-brand-orange"
            >
              {showAssets ? '▾' : '▸'} {t('informes.assets.title')}
            </button>
          </div>
        )}
        {editor && showAssets && <AssetsPanel projectId={project.id} />}
        {(items ?? []).length === 0 ? (
          <div className="rounded-2xl border border-dashed border-brand-line bg-white/60 p-10 text-center">
            <p className="font-display text-lg font-semibold">{t('informes.emptyTitle')}</p>
            <p className="text-sm text-brand-gray mt-1">{editor ? t('informes.emptyEditor') : t('informes.emptyReader')}</p>
          </div>
        ) : (
          <>
            {/* Año + tira de meses: así se navega por mes */}
            <div className="flex flex-wrap items-center gap-2 mb-4">
              {years.map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setYearFilter(y)}
                  className={`px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
                    selectedYear === y ? 'bg-brand-carbon text-white border-brand-carbon' : 'border-brand-line text-brand-gray hover:text-brand-carbon'
                  }`}
                >
                  {y}
                </button>
              ))}
              {years.length > 1 && (
                <button
                  type="button"
                  onClick={() => setYearFilter('all')}
                  className={`px-4 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
                    selectedYear === 'all' ? 'bg-brand-carbon text-white border-brand-carbon' : 'border-brand-line text-brand-gray hover:text-brand-carbon'
                  }`}
                >
                  {t('informes.allYears')}
                </button>
              )}
            </div>

            {stripYear && (
              <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 mb-10" aria-label={t('informes.monthStrip', { year: stripYear })}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
                  const n = countByMonth.get(m) ?? 0
                  const label = monthLabel(stripYear, m, locale, 'short')
                  return n > 0 ? (
                    <a
                      key={m}
                      href={`#mes-${stripYear}-${m}`}
                      className="rounded-lg py-2 text-center text-xs font-semibold text-white hover:opacity-90"
                      style={{ backgroundColor: accent }}
                      title={t('informes.reportsCount', { count: n })}
                    >
                      {label}
                      <span className="block text-[10px] font-normal opacity-80">{n}</span>
                    </a>
                  ) : (
                    <span key={m} className="rounded-lg py-2 text-center text-xs text-brand-gray/60 border border-brand-line/70">
                      {label}
                      <span className="block text-[10px]">·</span>
                    </span>
                  )
                })}
              </div>
            )}

            <div className="space-y-10">
              {groups.map((g) => (
                <section key={g.key} id={g.year && g.month ? `mes-${g.year}-${g.month}` : 'sin-fecha'} className="scroll-mt-6">
                  <div className="flex items-baseline gap-3 mb-3 border-b border-brand-line pb-2">
                    <h2 className="text-xl font-bold">
                      {g.year && g.month ? `${monthLabel(g.year, g.month, locale)} ${g.year}` : t('informes.noDate')}
                    </h2>
                    <span className="text-xs text-brand-gray">{t('informes.reportsCount', { count: g.items.length })}</span>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {g.items.map((it) => (
                      <ReportCard key={it.id} item={it} projectSlug={project.slug} editor={editor} accent={accent} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  )
}

function ReportCard({ item, projectSlug, editor, accent }: { item: ReportListItem; projectSlug: string; editor: boolean; accent: string }) {
  const { t, i18n } = useTranslation()
  const lang = langOf(i18n.resolvedLanguage)
  const locale = lang === 'pt' ? 'pt-BR' : 'es-AR'
  const { meta } = item
  const subtitle = metaSubtitle(meta, lang)
  return (
    <Link
      to={`/proyecto/${projectSlug}/informes/${meta.slug}`}
      className={`group relative block rounded-2xl bg-white border border-brand-line p-5 pl-6 hover:shadow-md hover:border-brand-orange/50 transition-all overflow-hidden ${
        item.status === 'archivado' ? 'opacity-60' : ''
      }`}
    >
      <span className="absolute left-0 inset-y-0 w-1.5" style={{ backgroundColor: accent }} />
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-lg font-semibold leading-snug group-hover:text-brand-orange transition-colors">{metaTitle(meta, lang) || t('informes.untitled')}</h3>
        <div className="flex flex-col items-end gap-1 shrink-0">
          {editor && (
            <span className={`text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-full ${STATUS_STYLE[item.status]}`}>
              {t(`informes.status.${item.status}`)}
            </span>
          )}
          {isDemo(meta) && (
            <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-full bg-brand-purple/15 text-brand-purple">{t('informes.demoBadge')}</span>
          )}
        </div>
      </div>
      {subtitle && <p className="text-sm text-brand-gray mt-1.5 line-clamp-2">{subtitle}</p>}
      <p className="text-xs text-brand-gray/80 mt-3">
        {item.published_at
          ? t('informes.publishedOn', { date: new Date(item.published_at).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) })
          : t('informes.notPublished')}
        {meta.author_name ? ` · ${meta.author_name}` : ''}
      </p>
    </Link>
  )
}
