import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import BrandMark from '../BrandMark'
import LanguageSwitcher from '../LanguageSwitcher'
import { BlockView, RichText, type BlockCtx } from './blocks'
import { buildTree, langOf, metaSubtitle, metaSummary, metaTitle, monthLabel, pick, str } from '../../lib/reports'
import type { AssetInfo, ReportSnapshot } from '../../types/reports'

export interface ReportViewProps {
  snapshot: ReportSnapshot
  assets: Record<string, AssetInfo>
  accent: string
  client: { name: string; logo: string | null } | null
  // null = todavía sin publicar (borrador)
  publishedAt: string | null
  viewingDraft: boolean
  back: { to: string; label: string } | null
  banner?: ReactNode
  older: { to: string; title: string } | null
  newer: { to: string; title: string } | null
}

// Lector del informe: es el mismo para quien entra con cuenta y para quien lo abre con un enlace compartido.
export default function ReportView({ snapshot, assets, accent, client, publishedAt, viewingDraft, back, banner, older, newer }: ReportViewProps) {
  const { t, i18n } = useTranslation()
  const lang = langOf(i18n.resolvedLanguage)
  const locale = lang === 'pt' ? 'pt-BR' : 'es-AR'

  const tree = useMemo(() => buildTree(snapshot.blocks), [snapshot])
  const sections = tree.filter((n) => n.block.type === 'section')
  const sectionNumber = useMemo(() => Object.fromEntries(sections.map((n, i) => [n.block.key, i + 1])), [sections])
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set())

  // Al cargar: abre la sección del enlace (#clave) o, si no hay, la primera.
  useEffect(() => {
    const hash = decodeURIComponent(window.location.hash.replace(/^#/, ''))
    const target = sections.find((n) => n.block.key === hash)
    setOpenKeys(new Set(target ? [target.block.key] : sections[0] ? [sections[0].block.key] : []))
    if (target) setTimeout(() => document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.meta.slug, viewingDraft])

  // Si el enlace a una sección cambia con el informe ya abierto (por ejemplo, al pegar otro enlace), la abre.
  useEffect(() => {
    function onHash() {
      const hash = decodeURIComponent(window.location.hash.replace(/^#/, ''))
      if (!tree.some((n) => n.block.type === 'section' && n.block.key === hash)) return
      setOpenKeys((prev) => new Set(prev).add(hash))
      setTimeout(() => document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [tree])

  const meta = snapshot.meta
  const coverUrl = meta.cover_asset_id ? assets[meta.cover_asset_id]?.url : null
  const title = metaTitle(meta, lang)
  const subtitle = metaSubtitle(meta, lang)
  const summary = metaSummary(meta, lang)
  const period = meta.period_year && meta.period_month ? `${monthLabel(meta.period_year, meta.period_month, locale)} ${meta.period_year}` : ''

  function toggle(key: string) {
    setOpenKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function goTo(key: string) {
    setOpenKeys((prev) => new Set(prev).add(key))
    history.replaceState(null, '', `#${key}`)
    setTimeout(() => document.getElementById(key)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  const allOpen = sections.length > 0 && sections.every((n) => openKeys.has(n.block.key))
  const ctx: BlockCtx = { lang, assets, accent, openKeys, toggle, sectionNumber }
  const topLevelLoose = tree.filter((n) => n.block.type !== 'section')

  return (
    <div className="min-h-screen bg-brand-cream text-brand-carbon">
      <div className="sticky top-0 z-30 bg-brand-carbon/95 backdrop-blur text-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-3">
          {back ? (
            <Link to={back.to} className="text-xs text-white/70 hover:text-white whitespace-nowrap">
              ← {back.label}
            </Link>
          ) : (
            <span className="flex items-center gap-2 text-xs text-white/70">
              <BrandMark variant="negative" className="h-4 w-4" /> Creative Center
            </span>
          )}
          <div className="flex items-center gap-3">
            {sections.length > 1 && (
              <button
                type="button"
                onClick={() => setOpenKeys(allOpen ? new Set() : new Set(sections.map((n) => n.block.key)))}
                className="text-xs text-white/70 hover:text-white whitespace-nowrap"
              >
                {allOpen ? t('informes.collapseAll') : t('informes.expandAll')}
              </button>
            )}
            <LanguageSwitcher className="border-white/20 text-white/80" />
          </div>
        </div>
      </div>

      {banner}

      {/* Portada */}
      <header className="relative bg-brand-carbon text-white overflow-hidden">
        {coverUrl && <img src={coverUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-35" />}
        <div className="absolute inset-x-0 bottom-0 h-1.5" style={{ backgroundColor: accent }} />
        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 pt-14 pb-16 sm:pt-20 sm:pb-24">
          <div className="flex items-center gap-3 mb-10">
            <BrandMark variant="negative" className="h-7 w-7" />
            {client?.logo && <img src={client.logo} alt={client.name} className="h-7 max-w-[140px] object-contain" />}
            <span className="text-xs uppercase tracking-[0.18em] font-semibold" style={{ color: accent }}>
              {t('informes.coverKicker')}
            </span>
          </div>
          {period && <p className="text-sm uppercase tracking-[0.2em] text-white/60 mb-3">{period}</p>}
          <h1 className="text-4xl sm:text-6xl font-bold leading-[1.05] max-w-3xl">{title || t('informes.untitled')}</h1>
          {subtitle && <p className="text-lg sm:text-xl text-white/75 mt-5 max-w-2xl">{subtitle}</p>}
          <p className="text-xs text-white/50 mt-8">
            {publishedAt && !viewingDraft
              ? t('informes.publishedOn', { date: new Date(publishedAt).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) })
              : t('informes.notPublished')}
            {meta.author_name ? ` · ${meta.author_name}` : ''}
          </p>
        </div>
      </header>

      {/* Índice */}
      {sections.length > 1 && (
        <nav className="sticky top-12 z-20 bg-brand-cream/95 backdrop-blur border-b border-brand-line" aria-label={t('informes.index')}>
          <SectionPills
            items={sections.map((n) => ({ key: n.block.key, number: String(sectionNumber[n.block.key]).padStart(2, '0'), title: str(pick(n.block.content, lang).title) }))}
            onGo={goTo}
          />
        </nav>
      )}

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        {summary && (
          <div className="mb-10 rounded-2xl bg-white border border-brand-line p-6 sm:p-8">
            <p className="text-xs uppercase tracking-[0.18em] font-semibold mb-3" style={{ color: accent }}>
              {t('informes.executiveSummary')}
            </p>
            <RichText text={summary} className="text-[17px] leading-relaxed text-brand-carbon/85" />
          </div>
        )}

        {topLevelLoose.length > 0 && (
          <div className="space-y-6 mb-8">
            {topLevelLoose.map((n) => (
              <BlockView key={n.block.key} node={n} ctx={ctx} />
            ))}
          </div>
        )}

        <div className="border-t border-brand-line">
          {sections.map((n) => (
            <BlockView key={n.block.key} node={n} ctx={ctx} />
          ))}
        </div>

        {tree.length === 0 && <p className="text-brand-gray text-center py-10">{t('informes.noContent')}</p>}

        {(older || newer) && (
          <div className="grid sm:grid-cols-2 gap-3 mt-16">
            {older ? (
              <Link to={older.to} className="rounded-2xl bg-white border border-brand-line p-5 hover:border-brand-orange/60 transition-colors">
                <span className="text-xs text-brand-gray">← {t('informes.previousReport')}</span>
                <span className="block font-semibold mt-1">{older.title}</span>
              </Link>
            ) : (
              <span />
            )}
            {newer && (
              <Link to={newer.to} className="rounded-2xl bg-white border border-brand-line p-5 text-right hover:border-brand-orange/60 transition-colors">
                <span className="text-xs text-brand-gray">{t('informes.nextReport')} →</span>
                <span className="block font-semibold mt-1">{newer.title}</span>
              </Link>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-brand-line py-8 text-center text-xs text-brand-gray flex items-center justify-center gap-2">
        <BrandMark className="h-4 w-4" /> Creative Center
      </footer>
    </div>
  )
}

// Índice de secciones: en pantallas angostas se desliza de costado y lo avisa con un degradé y flechas en los bordes;
// en pantallas anchas se acomoda en varias filas para que se vea completo.
function SectionPills({ items, onGo }: { items: { key: string; number: string; title: string }[]; onGo: (key: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })

  const measure = useCallback(() => {
    const el = ref.current
    if (!el) return
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 })
  }, [])

  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure, items.length])

  function slide(dir: 1 | -1) {
    ref.current?.scrollBy({ left: dir * Math.max(160, (ref.current?.clientWidth ?? 300) * 0.7), behavior: 'smooth' })
  }

  const arrow = 'absolute top-0 bottom-0 w-9 flex items-center text-brand-carbon text-lg sm:hidden'
  return (
    <div className="max-w-5xl mx-auto relative">
      {edges.left && (
        <button type="button" onClick={() => slide(-1)} aria-hidden tabIndex={-1} className={`${arrow} left-0 pl-2 justify-start bg-gradient-to-r from-brand-cream via-brand-cream/90 to-transparent`}>
          ‹
        </button>
      )}
      <div
        ref={ref}
        onScroll={measure}
        className="px-4 sm:px-6 py-2.5 flex gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((it) => (
          <button
            key={it.key}
            type="button"
            onClick={() => onGo(it.key)}
            className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full border border-brand-line bg-white hover:border-brand-orange hover:text-brand-orange transition-colors"
          >
            <span className="text-brand-gray mr-1.5">{it.number}</span>
            {it.title}
          </button>
        ))}
      </div>
      {edges.right && (
        <button type="button" onClick={() => slide(1)} aria-hidden tabIndex={-1} className={`${arrow} right-0 pr-2 justify-end bg-gradient-to-l from-brand-cream via-brand-cream/90 to-transparent`}>
          ›
        </button>
      )}
    </div>
  )
}
