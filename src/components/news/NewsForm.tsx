import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { safeHttpUrl } from '../../lib/reports'
import { ACCEPT_ATTR, formatBytes, MAX_FILE_BYTES } from '../../lib/reportAssets'
import { emptyNews, NEWS_CATEGORIES, type Member, type NewsCategory, type NewsValues, type NotifyChoice } from '../../lib/news'
import RecipientPicker from './RecipientPicker'

const FIELD = 'w-full rounded-md border border-brand-line bg-white px-3 py-2 text-sm'

interface Props {
  initial?: NewsValues
  /** Nombre de los archivos que la novedad ya tiene, por id. */
  fileNames?: Record<string, string>
  members: Member[]
  saving: boolean
  onSave: (values: NewsValues, files: File[], notify: NotifyChoice | null) => Promise<boolean>
  onCancel?: () => void
}

// Para anotar rápido: lo único obligatorio es la frase; el resto está en "Más detalles".
export default function NewsForm({ initial, fileNames, members, saving, onSave, onCancel }: Props) {
  const { t } = useTranslation()
  const [values, setValues] = useState<NewsValues>(() => initial ?? emptyNews())
  const [before, setBefore] = useState(initial?.metric_before?.toString() ?? '')
  const [after, setAfter] = useState(initial?.metric_after?.toString() ?? '')
  const [files, setFiles] = useState<File[]>([])
  const [rejected, setRejected] = useState<string[]>([])
  const [more, setMore] = useState(!!initial)
  const [linkError, setLinkError] = useState(false)
  const [notify, setNotify] = useState(false)
  const [choice, setChoice] = useState<NotifyChoice>({ userIds: [], lang: 'es' })
  const willNotify = notify && choice.userIds.length > 0

  const set = <K extends keyof NewsValues>(key: K, value: NewsValues[K]) => setValues((v) => ({ ...v, [key]: value }))
  const number = (s: string) => (s.trim() === '' || !Number.isFinite(Number(s)) ? null : Number(s))

  // Las imágenes se reducen al subirlas; videos y PDF van tal cual, así que se controla el límite antes.
  function addFiles(list: FileList) {
    const accepted: File[] = []
    const problems: string[] = []
    for (const file of Array.from(list)) {
      if (!ACCEPT_ATTR.split(',').includes(file.type)) problems.push(t('news.fileUnsupported', { name: file.name }))
      else if (!file.type.startsWith('image/') && file.size > MAX_FILE_BYTES) problems.push(t('news.fileTooBig', { name: file.name }))
      else accepted.push(file)
    }
    setFiles((current) => [...current, ...accepted])
    setRejected(problems)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const link = values.link_url?.trim() || null
    if (link && !safeHttpUrl(link)) {
      setMore(true)
      setLinkError(true)
      return
    }
    const ok = await onSave(
      {
        ...values,
        title: values.title.trim(),
        body: values.body?.trim() || null,
        link_url: link,
        metric_label: values.metric_label?.trim() || null,
        metric_before: number(before),
        metric_after: number(after),
      },
      files,
      willNotify ? choice : null,
    )
    if (ok && !initial) {
      setValues(emptyNews())
      setBefore('')
      setAfter('')
      setFiles([])
      setRejected([])
      setMore(false)
      setNotify(false)
      setChoice((c) => ({ ...c, userIds: [] }))
    }
  }

  return (
    <form onSubmit={submit} className="bg-white border border-brand-line rounded-xl p-4 sm:p-5 space-y-3">
      <input
        value={values.title}
        onChange={(e) => set('title', e.target.value)}
        placeholder={t('news.titlePlaceholder')}
        aria-label={t('news.titlePlaceholder')}
        maxLength={200}
        required
        className="w-full rounded-md border border-brand-line px-3 py-2.5 text-base"
      />
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" value={values.entry_date} onChange={(e) => set('entry_date', e.target.value)} required aria-label={t('news.date')} className={`${FIELD} !w-auto`} />
        <select value={values.category} onChange={(e) => set('category', e.target.value as NewsCategory)} aria-label={t('news.category')} className={`${FIELD} !w-auto`}>
          {NEWS_CATEGORIES.map((c) => (
            <option key={c} value={c}>{t(`news.categories.${c}`)}</option>
          ))}
        </select>
        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="text-sm text-brand-gray hover:text-brand-carbon px-1">
          {more ? t('news.lessDetails') : t('news.moreDetails')}
        </button>
        <div className="ml-auto flex items-center gap-3">
          {onCancel && (
            <button type="button" onClick={onCancel} className="text-sm text-brand-gray hover:text-brand-carbon">{t('common.cancel')}</button>
          )}
          <button type="submit" disabled={saving || !values.title.trim()} className="text-sm font-semibold px-4 py-2 rounded-md bg-brand-orange text-white disabled:opacity-50">
            {saving ? t('common.saving') : willNotify ? t('news.notify.saveAndReview') : t('news.save')}
          </button>
        </div>
      </div>

      {more && (
        <div className="space-y-3 border-t border-brand-line pt-3">
          <textarea value={values.body ?? ''} onChange={(e) => set('body', e.target.value)} placeholder={t('news.bodyPlaceholder')} aria-label={t('news.bodyPlaceholder')} maxLength={5000} rows={3} className={FIELD} />
          <div>
            <input
              value={values.link_url ?? ''}
              onChange={(e) => {
                setLinkError(false)
                set('link_url', e.target.value)
              }}
              placeholder={t('news.link')}
              aria-label={t('news.link')}
              inputMode="url"
              className={FIELD}
            />
            {linkError && <p className="text-xs text-brand-red mt-1">{t('news.linkError')}</p>}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-[2fr_1fr_1fr] gap-2">
            <input value={values.metric_label ?? ''} onChange={(e) => set('metric_label', e.target.value)} placeholder={t('news.metricLabel')} aria-label={t('news.metricLabel')} maxLength={80} className={`${FIELD} col-span-2 sm:col-span-1`} />
            <input type="number" step="any" value={before} onChange={(e) => setBefore(e.target.value)} placeholder={t('news.metricBefore')} aria-label={t('news.metricBefore')} className={FIELD} />
            <input type="number" step="any" value={after} onChange={(e) => setAfter(e.target.value)} placeholder={t('news.metricAfter')} aria-label={t('news.metricAfter')} className={FIELD} />
          </div>
        </div>
      )}

      <div className="space-y-2">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-brand-line px-3 py-2 text-sm font-semibold text-brand-gray hover:text-brand-carbon hover:border-brand-carbon focus-within:ring-2 focus-within:ring-brand-orange">
          {t('news.attach')}
          <input
            type="file"
            accept={ACCEPT_ATTR}
            multiple
            className="sr-only"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
        {(values.asset_ids.length > 0 || files.length > 0) && (
          <ul className="flex flex-wrap gap-2 text-xs text-brand-carbon">
            {values.asset_ids.map((id) => (
              <FileChip key={id} name={fileNames?.[id] ?? t('news.file')} removeLabel={t('news.removeFile')} onRemove={() => set('asset_ids', values.asset_ids.filter((x) => x !== id))} />
            ))}
            {files.map((file, i) => (
              <FileChip key={`${file.name}-${i}`} name={`${file.name} · ${formatBytes(file.size)}`} removeLabel={t('news.removeFile')} onRemove={() => setFiles((current) => current.filter((_, x) => x !== i))} />
            ))}
          </ul>
        )}
        {rejected.map((message) => (
          <p key={message} role="alert" className="text-xs text-brand-red">{message}</p>
        ))}
      </div>

      <label className="flex items-center gap-2 text-sm text-brand-carbon">
        <input type="checkbox" checked={values.in_report} onChange={(e) => set('in_report', e.target.checked)} />
        {t('news.inReport')}
      </label>
      <label className="flex items-center gap-2 text-sm text-brand-carbon">
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        {t('news.notify.byEmail')}
      </label>
      {notify && <RecipientPicker members={members} value={choice} onChange={setChoice} />}
    </form>
  )
}

function FileChip({ name, removeLabel, onRemove }: { name: string; removeLabel: string; onRemove: () => void }) {
  return (
    <li className="flex max-w-full items-center gap-2 rounded-full border border-brand-line bg-brand-cream px-3 py-1">
      <span className="truncate">{name}</span>
      <button type="button" onClick={onRemove} aria-label={`${removeLabel}: ${name}`} className="text-brand-gray hover:text-brand-red">×</button>
    </li>
  )
}
