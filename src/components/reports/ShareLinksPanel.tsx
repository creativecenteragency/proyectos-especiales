import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { langOf, metaTitle } from '../../lib/reports'
import { shareUrl, useCreateShareLink, useRevokeShareLink, useShareLinks, type ShareLink } from '../../lib/share'
import type { ReportListItem } from '../../types/reports'

// Panel del Owner: genera, copia y revoca enlaces para ver informes publicados sin crear cuenta.
export default function ShareLinksPanel({ projectId, reports }: { projectId: string; reports: ReportListItem[] }) {
  const { t, i18n } = useTranslation()
  const lang = langOf(i18n.resolvedLanguage)
  const locale = lang === 'pt' ? 'pt-BR' : 'es-AR'
  const { data: links, isLoading } = useShareLinks(projectId)
  const create = useCreateShareLink(projectId)
  const revoke = useRevokeShareLink(projectId)
  const [target, setTarget] = useState<string>('') // '' = biblioteca completa
  const [label, setLabel] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const published = reports.filter((r) => r.status === 'publicado')
  const reportById = new Map(reports.map((r) => [r.id, r]))

  async function onCreate() {
    setError(null)
    try {
      await create.mutateAsync({ reportId: target || null, label })
      setLabel('')
    } catch {
      setError(t('informes.share.createError'))
    }
  }

  async function copy(link: ShareLink) {
    const url = shareUrl(link.token)
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      window.prompt(t('informes.share.copyManual'), url)
    }
    setCopied(link.id)
    setTimeout(() => setCopied((c) => (c === link.id ? null : c)), 2000)
  }

  const date = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  const active = (links ?? []).filter((l) => !l.revoked_at)
  const revoked = (links ?? []).filter((l) => l.revoked_at)

  return (
    <section className="mb-8 rounded-2xl border border-brand-line bg-white p-5 sm:p-6">
      <h2 className="font-display text-lg font-semibold">{t('informes.share.title')}</h2>
      <p className="text-sm text-brand-gray mt-1">{t('informes.share.intro')}</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] items-end">
        <label className="block text-xs font-semibold text-brand-gray">
          {t('informes.share.scope')}
          <select
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="mt-1 w-full rounded-lg border border-brand-line bg-white px-3 py-2 text-sm text-brand-carbon font-normal"
          >
            <option value="">{t('informes.share.scopeLibrary')}</option>
            {published.map((r) => (
              <option key={r.id} value={r.id}>
                {metaTitle(r.meta, lang)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-semibold text-brand-gray">
          {t('informes.share.label')}
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={80}
            placeholder={t('informes.share.labelPlaceholder')}
            className="mt-1 w-full rounded-lg border border-brand-line bg-white px-3 py-2 text-sm text-brand-carbon font-normal"
          />
        </label>
        <button
          type="button"
          onClick={onCreate}
          disabled={create.isPending}
          className="rounded-lg bg-brand-carbon text-white text-sm font-semibold px-4 py-2 hover:bg-brand-orange transition-colors disabled:opacity-60"
        >
          {t('informes.share.create')}
        </button>
      </div>
      {error && <p className="text-sm text-brand-red mt-2">{error}</p>}
      <p className="text-xs text-brand-gray mt-2">{t('informes.share.note')}</p>

      <div className="mt-5 space-y-2">
        {isLoading && <p className="text-sm text-brand-gray">{t('common.loading')}</p>}
        {!isLoading && active.length === 0 && <p className="text-sm text-brand-gray">{t('informes.share.none')}</p>}
        {active.map((l) => {
          const rep = l.report_id ? reportById.get(l.report_id) : null
          const stale = !!l.report_id && rep?.status !== 'publicado'
          return (
            <div key={l.id} className="rounded-xl border border-brand-line p-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">
                  {l.label || t('informes.share.noLabel')}
                  <span className="ml-2 text-xs font-normal text-brand-gray">
                    {l.report_id ? (rep ? metaTitle(rep.meta, lang) : t('informes.share.reportGone')) : t('informes.share.scopeLibrary')}
                  </span>
                </p>
                <p className="text-xs text-brand-gray mt-0.5">
                  {t('informes.share.createdOn', { date: date(l.created_at) })} · {t('informes.share.opens', { count: l.open_count })}
                  {l.last_opened_at ? ` · ${t('informes.share.lastOpen', { date: date(l.last_opened_at) })}` : ''}
                </p>
                {stale && <p className="text-xs text-brand-orange mt-0.5">{t('informes.share.notPublished')}</p>}
              </div>
              <button type="button" onClick={() => copy(l)} className="text-sm font-semibold text-brand-carbon hover:text-brand-orange">
                {copied === l.id ? t('informes.share.copied') : t('informes.share.copy')}
              </button>
              {confirming === l.id ? (
                <button
                  type="button"
                  onClick={() => {
                    revoke.mutate(l.id)
                    setConfirming(null)
                  }}
                  className="text-sm font-semibold text-brand-red"
                >
                  {t('informes.share.revokeConfirm')}
                </button>
              ) : (
                <button type="button" onClick={() => setConfirming(l.id)} className="text-sm text-brand-gray hover:text-brand-red">
                  {t('informes.share.revoke')}
                </button>
              )}
            </div>
          )
        })}
        {revoked.length > 0 && (
          <p className="text-xs text-brand-gray pt-1">{t('informes.share.revokedCount', { count: revoked.length })}</p>
        )}
      </div>
    </section>
  )
}
