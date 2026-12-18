import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import BrandMark from '../components/BrandMark'
import LanguageSwitcher from '../components/LanguageSwitcher'
import LibraryBody from '../components/reports/LibraryBody'
import ReportView from '../components/reports/ReportView'
import { accentOf, langOf, metaTitle, sortReports } from '../lib/reports'
import { useSharedReport } from '../lib/share'
import type { ReportListItem } from '../types/reports'

// Vista pública de un enlace compartido (/compartido/:token y /compartido/:token/:informe). No pide cuenta.
export default function SharedReport() {
  const { t, i18n } = useTranslation()
  const lang = langOf(i18n.resolvedLanguage)
  const { token, reportSlug } = useParams<{ token: string; reportSlug?: string }>()
  const { data, isLoading, isError } = useSharedReport(token, reportSlug)

  // Que ningún buscador lo indexe y que el código del enlace no viaje en el Referer hacia otros sitios.
  useEffect(() => {
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex, nofollow'
    const referrer = document.createElement('meta')
    referrer.name = 'referrer'
    referrer.content = 'no-referrer'
    document.head.append(robots, referrer)
    return () => {
      robots.remove()
      referrer.remove()
    }
  }, [])

  if (isLoading) return <div className="min-h-screen flex items-center justify-center text-brand-gray">{t('common.loading')}</div>

  if (isError || !data) {
    return (
      <div className="min-h-screen bg-brand-cream flex flex-col items-center justify-center gap-4 px-6 text-center">
        <BrandMark className="h-8 w-8" />
        <p className="font-display text-xl font-semibold">{t('informes.share.invalidTitle')}</p>
        <p className="text-sm text-brand-gray max-w-sm">{isError ? t('informes.share.errorBody') : t('informes.share.invalidBody')}</p>
        <LanguageSwitcher />
      </div>
    )
  }

  const client = data.project.client
  const accent = accentOf(undefined, client?.brand_color)
  const logo = client?.logo_url_negative || client?.logo_url || null
  const libraryHref = `/compartido/${token}`

  // Un informe abierto
  if (data.report) {
    const { report } = data
    const items = sortReports(data.reports.map((r) => ({ id: r.id, meta: r.meta, status: 'publicado', published_at: r.published_at }) as ReportListItem))
    const idx = items.findIndex((it) => it.meta.slug === report.slug)
    const newer = idx > 0 ? items[idx - 1] : null
    const older = idx >= 0 && idx < items.length - 1 ? items[idx + 1] : null
    const link = (it: ReportListItem) => ({ to: `/compartido/${token}/${it.meta.slug}`, title: metaTitle(it.meta, lang) })
    return (
      <ReportView
        snapshot={report.snapshot}
        assets={report.assets}
        accent={accentOf(report.snapshot.meta.theme, client?.brand_color)}
        client={client ? { name: client.name, logo } : null}
        publishedAt={report.published_at}
        viewingDraft={false}
        back={data.scope === 'library' ? { to: libraryHref, label: t('informes.backToLibrary') } : null}
        older={data.scope === 'library' && older ? link(older) : null}
        newer={data.scope === 'library' && newer ? link(newer) : null}
      />
    )
  }

  // Biblioteca compartida
  const items: ReportListItem[] = data.reports.map((r) => ({ id: r.id, meta: r.meta, status: 'publicado', published_at: r.published_at }))
  const projectName = lang === 'pt' ? data.project.name_pt || data.project.name : data.project.name
  return (
    <div className="min-h-screen bg-brand-cream">
      <header className="bg-brand-carbon text-white">
        <div className="max-w-5xl mx-auto px-6 py-8">
          <div className="flex items-center justify-end">
            <LanguageSwitcher className="border-white/20 text-white/80" />
          </div>
          <div className="flex items-center gap-3 mt-4">
            <BrandMark variant="negative" className="h-6 w-6" />
            {logo && <img src={logo} alt={client?.name ?? ''} className="h-6 max-w-[120px] object-contain" />}
          </div>
          <h1 className="text-3xl font-bold mt-4">{t('informes.libraryTitle')}</h1>
          <p className="text-white/60 mt-1">{projectName}</p>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-6 py-8">
        <LibraryBody items={items} accent={accent} hrefFor={(s) => `${libraryHref}/${s}`} editor={false} />
      </main>
      <footer className="border-t border-brand-line py-8 text-center text-xs text-brand-gray flex items-center justify-center gap-2">
        <Link to={libraryHref} className="inline-flex items-center gap-2">
          <BrandMark className="h-4 w-4" /> Creative Center
        </Link>
      </footer>
    </div>
  )
}
