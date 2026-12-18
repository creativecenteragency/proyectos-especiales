import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import ReportView from '../components/reports/ReportView'
import PublishBar from '../components/reports/PublishBar'
import {
  accentOf,
  canEditReports,
  differsFromPublished,
  isDemo,
  langOf,
  metaTitle,
  sortReports,
  useAssetUrls,
  useReport,
  useReportList,
  useReportsProject,
} from '../lib/reports'
import type { ReportSnapshot } from '../types/reports'

export default function ReportReader() {
  const { t, i18n } = useTranslation()
  const lang = langOf(i18n.resolvedLanguage)
  const { slug, reportSlug } = useParams<{ slug: string; reportSlug: string }>()
  const [search, setSearch] = useSearchParams()
  const { data: access, isLoading: loadingAccess } = useReportsProject(slug)
  const projectId = access?.project.id
  const role = access?.role
  const editor = canEditReports(role)
  const { data: report, isLoading } = useReport(projectId, reportSlug, role)
  const { data: list } = useReportList(projectId, role)

  const wantsDraft = search.get('ver') === 'borrador'
  const snapshot: ReportSnapshot | null = report
    ? editor && (wantsDraft || !report.published)
      ? report.draft
      : report.published
    : null
  const viewingDraft = !!report && editor && snapshot === report.draft
  const { data: assets } = useAssetUrls(snapshot)

  if (loadingAccess || isLoading || !access) {
    return <div className="min-h-screen flex items-center justify-center text-brand-gray">{t('common.loading')}</div>
  }
  if (!report || !snapshot) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-brand-gray">
        <p>{t('informes.notFound')}</p>
        <Link to={`/proyecto/${slug}/informes`} className="text-brand-orange font-semibold">
          {t('informes.backToLibrary')}
        </Link>
      </div>
    )
  }

  const { project } = access
  const accent = accentOf(snapshot.meta.theme, project.clients?.brand_color)
  const ordered = sortReports((list ?? []).filter((it) => it.status !== 'archivado'))
  const idx = ordered.findIndex((it) => it.id === report.id)
  const newer = idx > 0 ? ordered[idx - 1] : null
  const older = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null
  const demo = isDemo(snapshot.meta)
  const publishedAt = list?.find((it) => it.id === report.id)?.published_at ?? (report.published ? new Date().toISOString() : null)
  const link = (it: NonNullable<typeof newer>) => ({ to: `/proyecto/${project.slug}/informes/${it.meta.slug}`, title: metaTitle(it.meta, lang) })

  return (
    <ReportView
      snapshot={snapshot}
      assets={assets ?? {}}
      accent={accent}
      client={project.clients ? { name: project.clients.name, logo: project.clients.logo_url_negative || project.clients.logo_url || null } : null}
      publishedAt={report.published ? publishedAt : null}
      viewingDraft={viewingDraft}
      back={{ to: `/proyecto/${project.slug}/informes`, label: t('informes.backToLibrary') }}
      older={older ? link(older) : null}
      newer={newer ? link(newer) : null}
      banner={
        (demo || editor) && (
          <div className="bg-brand-carbon/5 border-b border-brand-line">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-brand-gray">
              {demo && <span className="font-semibold text-brand-purple">{t('informes.demoBanner')}</span>}
              {editor && (
                <PublishBar
                  key={report.id}
                  reportId={report.id}
                  status={report.status}
                  hasPublished={!!report.published}
                  hasChanges={!!report.published && !!report.draft && differsFromPublished(report.draft, report.published)}
                  canPublish={access.canPublish}
                  onPublished={() => {
                    const next = new URLSearchParams(search)
                    next.delete('ver')
                    setSearch(next, { replace: true })
                  }}
                />
              )}
              {editor && report.published && report.draft && (
                <button
                  type="button"
                  onClick={() => {
                    const next = new URLSearchParams(search)
                    if (viewingDraft) next.delete('ver')
                    else next.set('ver', 'borrador')
                    setSearch(next, { replace: true })
                  }}
                  className="underline underline-offset-2 hover:text-brand-orange"
                >
                  {viewingDraft ? t('informes.viewPublished') : t('informes.viewDraft')}
                </button>
              )}
            </div>
          </div>
        )
      }
    />
  )
}
