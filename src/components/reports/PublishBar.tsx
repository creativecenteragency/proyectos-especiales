import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { ReportStatus } from '../../types/reports'

export interface PublishBarProps {
  reportId: string
  status: ReportStatus
  hasPublished: boolean
  // El borrador difiere de la versión que ve el cliente.
  hasChanges: boolean
  canPublish: boolean
  onPublished: () => void
}

// Estado de publicación y sus acciones. Publicar guarda una foto del borrador (publish_report);
// despublicar lo vuelve a borrador y el cliente deja de verlo. La base valida los permisos.
export default function PublishBar({ reportId, status, hasPublished, hasChanges, canPublish, onPublished }: PublishBarProps) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const [confirming, setConfirming] = useState<'publish' | 'unpublish' | null>(null)
  const live = status === 'publicado' && hasPublished

  const action = useMutation({
    mutationFn: async (kind: 'publish' | 'unpublish') => {
      if (kind === 'publish') {
        const { error } = await supabase.rpc('publish_report', { p_report: reportId })
        if (error) throw error
      } else {
        const { error } = await supabase.from('reports').update({ status: 'borrador' }).eq('id', reportId)
        if (error) throw error
      }
    },
    onSuccess: async (_, kind) => {
      await Promise.all([qc.invalidateQueries({ queryKey: ['report'] }), qc.invalidateQueries({ queryKey: ['report-list'] })])
      setConfirming(null)
      if (kind === 'publish') onPublished()
    },
  })

  const stateText = !live ? t('informes.publish.stateHidden') : hasChanges ? t('informes.publish.statePending') : t('informes.publish.stateLive')
  const button = 'rounded-full px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-60'

  if (confirming) {
    return (
      <>
        <span className="font-semibold text-brand-carbon">{t(`informes.publish.${confirming}Question`)}</span>
        <button type="button" disabled={action.isPending} onClick={() => action.mutate(confirming)} className={`${button} bg-brand-orange text-white hover:opacity-90`}>
          {action.isPending ? t('common.loading') : t(`informes.publish.${confirming}Confirm`)}
        </button>
        <button type="button" disabled={action.isPending} onClick={() => setConfirming(null)} className="underline underline-offset-2 hover:text-brand-orange">
          {t('informes.publish.cancel')}
        </button>
        {action.isError && <span className="text-brand-red">{t('informes.publish.error')}</span>}
      </>
    )
  }

  return (
    <>
      <span className={`font-semibold ${live && !hasChanges ? 'text-brand-green' : 'text-brand-orange'}`}>{stateText}</span>
      {canPublish && (!live || hasChanges) && (
        <button type="button" onClick={() => setConfirming('publish')} className={`${button} bg-brand-carbon text-white hover:bg-brand-orange`}>
          {live ? t('informes.publish.publishChanges') : t('informes.publish.publish')}
        </button>
      )}
      {canPublish && live && (
        <button type="button" onClick={() => setConfirming('unpublish')} className="underline underline-offset-2 hover:text-brand-red">
          {t('informes.publish.unpublish')}
        </button>
      )}
    </>
  )
}
