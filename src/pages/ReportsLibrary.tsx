import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import BrandMark from '../components/BrandMark'
import LanguageSwitcher from '../components/LanguageSwitcher'
import AssetsPanel from '../components/reports/AssetsPanel'
import { accentOf, canEditReports, langOf, useReportList, useReportsProject } from '../lib/reports'
import LibraryBody from '../components/reports/LibraryBody'
import ShareLinksPanel from '../components/reports/ShareLinksPanel'

export default function ReportsLibrary() {
  const { t, i18n } = useTranslation()
  const lang = langOf(i18n.resolvedLanguage)
  const { slug } = useParams<{ slug: string }>()
  const { data: access, isLoading: loadingAccess } = useReportsProject(slug)
  const projectId = access?.project.id
  const role = access?.role
  const { data: items, isLoading } = useReportList(projectId, role)
  const [showAssets, setShowAssets] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const editor = canEditReports(role)

  if (loadingAccess || isLoading || !access) {
    return <div className="min-h-screen flex items-center justify-center text-brand-gray">{t('common.loading')}</div>
  }

  const { project } = access
  const accent = accentOf(undefined, project.clients?.brand_color)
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
          <div className="mb-6 flex flex-wrap gap-x-6 gap-y-2">
            <button
              type="button"
              onClick={() => setShowAssets((v) => !v)}
              aria-expanded={showAssets}
              className="text-sm font-semibold text-brand-carbon hover:text-brand-orange"
            >
              {showAssets ? '▾' : '▸'} {t('informes.assets.title')}
            </button>
            {role === 'owner' && (
              <button
                type="button"
                onClick={() => setShowShare((v) => !v)}
                aria-expanded={showShare}
                className="text-sm font-semibold text-brand-carbon hover:text-brand-orange"
              >
                {showShare ? '▾' : '▸'} {t('informes.share.title')}
              </button>
            )}
          </div>
        )}
        {editor && showAssets && <AssetsPanel projectId={project.id} />}
        {role === 'owner' && showShare && <ShareLinksPanel projectId={project.id} reports={items ?? []} />}
        <LibraryBody items={items ?? []} accent={accent} hrefFor={(s) => `/proyecto/${project.slug}/informes/${s}`} editor={editor} />
      </main>
    </div>
  )
}

