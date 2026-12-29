import { useTranslation } from 'react-i18next'
import { embedSrc, safeHttpUrl } from '../../lib/reports'
import { formatBytes } from '../../lib/reportAssets'
import { EmbeddedVideo } from '../reports/blocks'
import { formatNewsDate, type NewsEntry } from '../../lib/news'

export interface NewsFile {
  id: string
  kind: string
  name: string
  size: number | null
  url: string | null
  thumbUrl: string | null
}

interface Props {
  entry: NewsEntry
  files: NewsFile[]
  onOpenPhoto: (url: string) => void
  onToggleReport: () => void
  onNotify: () => void
  onEdit: () => void
  onDelete: () => void
}

export default function NewsCard({ entry, files, onOpenPhoto, onToggleReport, onNotify, onEdit, onDelete }: Props) {
  const { t, i18n } = useTranslation()
  const { metric_before: before, metric_after: after } = entry
  const fmt = (n: number) => n.toLocaleString(i18n.language, { maximumFractionDigits: 2 })
  const delta = before !== null && after !== null ? Number(after) - Number(before) : null
  const current = after ?? before
  const link = entry.link_url ? safeHttpUrl(entry.link_url) : null
  const player = link ? embedSrc(link) : null
  const lastNotice = entry.notifications?.at(-1)
  const photos = files.filter((f) => f.kind === 'image')
  const videos = files.filter((f) => f.kind === 'video' && f.url)
  const documents = files.filter((f) => f.kind !== 'image' && f.kind !== 'video' && f.url)

  return (
    <article className="bg-white border border-brand-line rounded-xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-gray">
        <span>
          <time dateTime={entry.entry_date}>{formatNewsDate(entry.entry_date, i18n.language)}</time>
          {' · '}
          {t(`news.categories.${entry.category}`)}
        </span>
        <button
          type="button"
          onClick={onToggleReport}
          aria-pressed={entry.in_report}
          className={`font-semibold px-2 py-1 rounded-full border ${entry.in_report ? 'border-brand-orange text-brand-orange' : 'border-brand-line text-brand-gray'}`}
        >
          {entry.in_report ? `✓ ${t('news.inReport')}` : t('news.internalNote')}
        </button>
      </div>

      <h3 className="mt-2 text-base font-display font-semibold text-brand-carbon break-words">{entry.title}</h3>
      {entry.body && <p className="mt-1 text-sm text-brand-carbon/80 whitespace-pre-line break-words">{entry.body}</p>}

      {(current !== null || entry.metric_label) && (
        <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
          {current !== null && <span className="text-2xl font-display font-semibold text-brand-carbon">{fmt(Number(current))}</span>}
          <span className="text-sm text-brand-gray">
            {entry.metric_label}
            {before !== null && after !== null && ` · ${t('news.was', { value: fmt(Number(before)) })}`}
          </span>
          {delta !== null && delta !== 0 && (
            <span className={`text-sm font-semibold ${delta > 0 ? 'text-emerald-700' : 'text-brand-red'}`}>
              {delta > 0 ? '+' : ''}
              {fmt(delta)}
            </span>
          )}
        </p>
      )}

      {player && <EmbeddedVideo src={player} title={entry.title} vertical={link!.includes('/shorts/')} className={link!.includes('/shorts/') ? 'mt-3 aspect-[9/16] w-full max-w-[280px]' : 'mt-3 aspect-video w-full'} />}
      {link && (
        <a href={link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm text-brand-orange hover:underline break-all">
          {link}
        </a>
      )}

      {videos.map((v) => (
        <video key={v.id} src={v.url!} controls playsInline preload="metadata" className="mt-3 w-full max-h-[70vh] rounded-xl border border-brand-line bg-black" />
      ))}

      {photos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {photos.map((p) => (
            <button key={p.id} type="button" onClick={() => p.url && onOpenPhoto(p.url)} aria-label={`${t('news.openPhoto')}: ${p.name}`} className="h-24 w-32 rounded-md overflow-hidden bg-brand-cream border border-brand-line">
              {(p.thumbUrl ?? p.url) && <img src={(p.thumbUrl ?? p.url)!} alt={p.name} className="h-full w-full object-cover" />}
            </button>
          ))}
        </div>
      )}

      {documents.map((d) => (
        <a key={d.id} href={d.url!} target="_blank" rel="noopener noreferrer" className="mt-3 flex items-center gap-3 rounded-xl border border-brand-line p-3 hover:border-brand-orange">
          <span className="flex h-12 w-10 shrink-0 items-center justify-center rounded bg-brand-red/10 text-brand-red text-[11px] font-bold">PDF</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-brand-carbon">{d.name}</span>
            <span className="block text-xs text-brand-gray">{formatBytes(d.size)}</span>
          </span>
          <span className="shrink-0 text-sm text-brand-orange">{t('news.openFile')}</span>
        </a>
      ))}

      {lastNotice && (
        <p className="mt-3 text-xs text-brand-gray" title={lastNotice.to.join(', ')}>
          {t('news.notify.notified', { date: new Date(lastNotice.at).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }), n: lastNotice.to.length })}
        </p>
      )}

      <div className="mt-3 flex justify-end gap-4 text-xs">
        <button type="button" onClick={onNotify} className="mr-auto font-semibold text-brand-orange hover:underline">{t('news.notify.byEmail')}</button>
        <button type="button" onClick={onEdit} className="text-brand-gray hover:text-brand-carbon">{t('news.edit')}</button>
        <button type="button" onClick={onDelete} className="text-brand-gray hover:text-brand-red">{t('common.delete')}</button>
      </div>
    </article>
  )
}
