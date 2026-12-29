import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import type { Member, NotifyChoice } from '../../lib/news'
import RecipientPicker from './RecipientPicker'

interface Props {
  entryId: string
  title: string
  members: Member[]
  initial: NotifyChoice
  /** Se llama al cerrar; sent indica si se envió algún aviso. */
  onClose: (sent: boolean) => void
}

async function callNotify(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('notify-news', { body })
  if (!error) return data as { subject?: string; html?: string; sent?: number }
  const detail = await (error as { context?: Response }).context?.json?.().catch(() => null)
  throw new Error(detail?.error ?? error.message)
}

export default function NotifyDialog({ entryId, title, members, initial, onClose }: Props) {
  const { t } = useTranslation()
  const [choice, setChoice] = useState(initial)
  const [sent, setSent] = useState(false)
  const [message, setMessage] = useState('')

  const errorText = (e: unknown) => {
    const code = (e as Error).message
    return code === 'resend_not_configured' ? t('news.notify.noKey') : t('news.notify.error', { error: code })
  }

  const preview = useQuery({
    queryKey: ['news-mail-preview', entryId, choice.lang],
    queryFn: () => callNotify({ entry_id: entryId, lang: choice.lang, mode: 'preview' }),
    retry: false,
    gcTime: 0,
  })

  const send = useMutation({
    mutationFn: (mode: 'test' | 'send') => callNotify({ entry_id: entryId, lang: choice.lang, mode, user_ids: choice.userIds }),
    onSuccess: (data, mode) => {
      if (mode === 'send') setSent(true)
      setMessage(mode === 'test' ? t('news.notify.testSent') : t('news.notify.sent', { n: data.sent }))
    },
    onError: (e) => setMessage(errorText(e)),
  })

  return (
    <div role="dialog" aria-modal="true" aria-label={t('news.notify.title')} onKeyDown={(e) => e.key === 'Escape' && onClose(sent)} className="fixed inset-0 z-40 overflow-y-auto bg-black/60 p-3 sm:p-6">
      <div className="mx-auto max-w-2xl space-y-3 rounded-2xl bg-white p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-display font-semibold text-brand-carbon">{t('news.notify.title')}</h2>
            <p className="truncate text-sm text-brand-gray">{title}</p>
          </div>
          <button type="button" autoFocus onClick={() => onClose(sent)} className="text-sm text-brand-gray hover:text-brand-carbon">{t('news.notify.close')}</button>
        </div>

        <RecipientPicker members={members} value={choice} onChange={setChoice} />

        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-brand-gray">{t('news.notify.preview')}</p>
          {preview.data?.html ? (
            <>
              <p className="mb-2 text-sm text-brand-carbon break-words">{preview.data.subject}</p>
              <iframe title={t('news.notify.preview')} srcDoc={preview.data.html} sandbox="" className="h-[420px] w-full rounded-lg border border-brand-line bg-brand-cream" />
            </>
          ) : (
            <p className={`text-sm ${preview.error ? 'text-brand-red' : 'text-brand-gray'}`}>{preview.error ? errorText(preview.error) : t('common.loading')}</p>
          )}
        </div>

        <p role="status" className="text-sm font-semibold text-brand-carbon">{message}</p>

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => send.mutate('test')} disabled={send.isPending || !preview.data} className="rounded-md border border-brand-line px-4 py-2 text-sm font-semibold text-brand-carbon disabled:opacity-50">
            {t('news.notify.test')}
          </button>
          <button type="button" onClick={() => send.mutate('send')} disabled={send.isPending || sent || !preview.data || choice.userIds.length === 0} className="rounded-md bg-brand-orange px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {send.isPending ? t('news.notify.sending') : t('news.notify.send', { n: choice.userIds.length })}
          </button>
        </div>
      </div>
    </div>
  )
}
