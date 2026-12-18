import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ACCEPT_ATTR,
  addExternalAsset,
  deleteReportAsset,
  formatBytes,
  updateAssetAlt,
  uploadReportAsset,
  useProjectAssets,
  useRefreshAssets,
  type ProjectAsset,
} from '../../lib/reportAssets'

type Line = { key: string; name: string; state: 'uploading' | 'done' | 'error'; detail?: string }

// Archivos privados del proyecto: se arrastran, se pegan o se eligen varios a la vez.
export default function AssetsPanel({ projectId }: { projectId: string }) {
  const { t } = useTranslation()
  const { data: assets, isLoading } = useProjectAssets(projectId, true)
  const refresh = useRefreshAssets(projectId)
  const [lines, setLines] = useState<Line[]>([])
  const [dragging, setDragging] = useState(false)
  const [link, setLink] = useState('')
  const [linkError, setLinkError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const upload = useCallback(
    async (files: File[]) => {
      if (!files.length) return
      const batch = files.map((f) => ({ key: crypto.randomUUID(), f }))
      setLines((prev) => [...batch.map((b) => ({ key: b.key, name: b.f.name || t('informes.assets.pasted'), state: 'uploading' as const })), ...prev])
      for (const { key, f } of batch) {
        const res = await uploadReportAsset(projectId, f)
        setLines((prev) =>
          prev.map((l) =>
            l.key !== key
              ? l
              : res.ok
                ? { ...l, state: 'done' }
                : { ...l, state: 'error', detail: res.error === 'too_big' ? t('informes.assets.tooBig') : res.error === 'unsupported' ? t('informes.assets.unsupported') : res.error },
          ),
        )
        refresh()
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectId, t],
  )

  // Pegar imágenes desde el portapapeles (por ejemplo, una captura de pantalla).
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length) {
        e.preventDefault()
        upload(files)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [upload])

  async function addLink() {
    setLinkError(null)
    const res = await addExternalAsset(projectId, link)
    if (res.ok) {
      setLink('')
      refresh()
    } else setLinkError(t('informes.assets.invalidLink'))
  }

  return (
    <section className="mb-10 rounded-2xl border border-brand-line bg-white p-5">
      <h2 className="font-display text-lg font-bold">{t('informes.assets.title')}</h2>
      <p className="text-sm text-brand-gray mt-1">{t('informes.assets.help')}</p>

      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          upload([...e.dataTransfer.files])
        }}
        className={`mt-4 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${dragging ? 'border-brand-orange bg-brand-orange/5' : 'border-brand-line'}`}
      >
        <p className="text-sm text-brand-gray">{t('informes.assets.drop')}</p>
        <button type="button" onClick={() => inputRef.current?.click()} className="mt-3 text-sm font-semibold px-4 py-2 rounded-lg bg-brand-carbon text-white hover:bg-brand-orange transition-colors">
          {t('informes.assets.choose')}
        </button>
        <input ref={inputRef} type="file" multiple accept={ACCEPT_ATTR} className="hidden" onChange={(e) => { upload([...(e.target.files ?? [])]); e.target.value = '' }} />
        <p className="text-xs text-brand-gray/80 mt-3">{t('informes.assets.limits')}</p>
      </div>

      {lines.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {lines.slice(0, 8).map((l) => (
            <li key={l.key} className="flex items-center gap-2">
              <span className={l.state === 'done' ? 'text-brand-green' : l.state === 'error' ? 'text-brand-red' : 'text-brand-gray'}>
                {l.state === 'done' ? '✓' : l.state === 'error' ? '✕' : '…'}
              </span>
              <span className="truncate">{l.name}</span>
              {l.detail && <span className="text-xs text-brand-red">{l.detail}</span>}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex gap-2">
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && link.trim() && addLink()}
          placeholder={t('informes.assets.linkPlaceholder')}
          className="flex-1 rounded-lg border border-brand-line px-3 py-2 text-sm"
        />
        <button type="button" disabled={!link.trim()} onClick={addLink} className="text-sm font-semibold px-4 py-2 rounded-lg border border-brand-line hover:border-brand-orange disabled:opacity-40">
          {t('informes.assets.addLink')}
        </button>
      </div>
      {linkError && <p className="text-xs text-brand-red mt-1">{linkError}</p>}

      <div className="mt-6">
        {isLoading ? (
          <p className="text-sm text-brand-gray">{t('common.loading')}</p>
        ) : !assets?.length ? (
          <p className="text-sm text-brand-gray">{t('informes.assets.empty')}</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {assets.map((a) => (
              <AssetCard key={a.id} asset={a} onChanged={refresh} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function AssetCard({ asset, onChanged }: { asset: ProjectAsset; onChanged: () => void }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const [editing, setEditing] = useState(false)
  const [altEs, setAltEs] = useState(asset.alt_es ?? '')
  const [altPt, setAltPt] = useState(asset.alt_pt ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove() {
    try {
      await deleteReportAsset(asset)
      onChanged()
    } catch (e) {
      setConfirmDelete(false)
      setError(e instanceof Error && e.message === 'in_use' ? t('informes.assets.inUse') : t('informes.assets.deleteFailed'))
    }
  }

  async function copyId() {
    await navigator.clipboard.writeText(asset.id)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="rounded-xl border border-brand-line overflow-hidden bg-brand-cream/40 flex flex-col">
      <div className="aspect-square bg-brand-line/30 flex items-center justify-center overflow-hidden">
        {asset.thumbUrl ? (
          <img src={asset.thumbUrl} alt={asset.alt_es ?? ''} className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <span className="text-[11px] font-bold uppercase tracking-wider text-brand-gray">{asset.kind}</span>
        )}
      </div>
      <div className="p-2.5 text-xs flex-1 flex flex-col gap-1">
        <p className="font-semibold truncate" title={asset.file_name ?? ''}>{asset.file_name ?? asset.external_url}</p>
        <p className="text-brand-gray">
          {[asset.kind, asset.width && asset.height ? `${asset.width}×${asset.height}` : '', formatBytes(asset.size_bytes)].filter(Boolean).join(' · ')}
        </p>
        <div className="flex flex-wrap gap-x-3 gap-y-1 mt-auto pt-1">
          <button type="button" onClick={copyId} className="underline underline-offset-2 hover:text-brand-orange">
            {copied ? t('informes.assets.copied') : t('informes.assets.copyId')}
          </button>
          {asset.kind === 'image' && (
            <button type="button" onClick={() => setEditing((v) => !v)} className="underline underline-offset-2 hover:text-brand-orange">
              {t('informes.assets.altText')}
            </button>
          )}
          {confirmDelete ? (
            <button type="button" onClick={remove} className="font-semibold text-brand-red">
              {t('informes.assets.confirmDelete')}
            </button>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} onBlur={() => setConfirmDelete(false)} className="underline underline-offset-2 hover:text-brand-red">
              {t('common.delete')}
            </button>
          )}
        </div>
        {error && <p className="text-brand-red">{error}</p>}
        {editing && (
          <div className="space-y-1 mt-1">
            <input value={altEs} onChange={(e) => setAltEs(e.target.value)} placeholder="ES" className="w-full rounded border border-brand-line px-2 py-1" />
            <input value={altPt} onChange={(e) => setAltPt(e.target.value)} placeholder="PT" className="w-full rounded border border-brand-line px-2 py-1" />
            <button
              type="button"
              onClick={async () => {
                await updateAssetAlt(asset.id, altEs, altPt)
                setEditing(false)
                onChanged()
              }}
              className="font-semibold text-brand-blue"
            >
              {t('common.saveChanges')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
