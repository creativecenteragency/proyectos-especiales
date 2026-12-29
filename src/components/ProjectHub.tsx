import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

// Accesos principales del proyecto: es lo primero que ve cualquier persona al entrar.
const SECTIONS = [
  {
    id: 'monthlyReports',
    path: 'informes',
    icon: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
  },
  {
    id: 'investment',
    path: 'inversion',
    icon: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3',
  },
  {
    id: 'budgetReport',
    path: 'informe',
    icon: 'M6 3h9l4 4v14H6zM15 3v4h4M12.5 10.5v7M14.5 12h-3a1.25 1.25 0 0 0 0 2.5h2a1.25 1.25 0 0 1 0 2.5h-3',
  },
  {
    id: 'proposal',
    path: 'propuesta',
    icon: 'M12 3a6 6 0 0 1 3.5 10.9c-.6.5-1 1.2-1 2V17h-5v-1.1c0-.8-.4-1.5-1-2A6 6 0 0 1 12 3zM10 20h4',
  },
] as const

// Muro de novedades: por ahora solo para el Owner (la base también lo restringe).
const ADMIN_SECTIONS = [
  {
    id: 'news',
    path: 'novedades',
    icon: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  },
] as const

export default function ProjectHub({ slug, personName, isAdmin }: { slug: string; personName?: string | null; isAdmin?: boolean }) {
  const { t } = useTranslation()
  const firstName = personName?.trim().split(/\s+/)[0]
  return (
    <section>
      <h2 className="text-2xl sm:text-3xl font-display font-semibold text-brand-carbon mb-5">
        {firstName ? t('projectHub.greetingName', { name: firstName }) : t('projectHub.greeting')}
      </h2>
      <nav aria-label={t('projectHub.label')} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[...SECTIONS, ...(isAdmin ? ADMIN_SECTIONS : [])].map((section) => (
          <Link
            key={section.id}
            to={`/proyecto/${slug}/${section.path}`}
            className={`${section.id === 'news' ? 'sm:col-span-2 ' : ''}group flex items-center gap-4 sm:gap-5 bg-white border border-brand-line rounded-2xl p-5 sm:p-8 sm:min-h-[150px] transition hover:border-brand-orange hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange`}
          >
            <span className="shrink-0 h-14 w-14 rounded-xl bg-brand-orange/15 text-brand-orange flex items-center justify-center transition group-hover:bg-brand-orange group-hover:text-white">
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={section.icon} />
              </svg>
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-lg sm:text-xl font-display font-semibold text-brand-carbon leading-snug">
                {t(`projectHub.${section.id}.title`)}
              </span>
              <span className="block text-sm text-brand-gray mt-1">{t(`projectHub.${section.id}.description`)}</span>
            </span>
            <span aria-hidden="true" className="shrink-0 text-xl text-brand-gray group-hover:text-brand-orange">→</span>
          </Link>
        ))}
      </nav>
    </section>
  )
}
