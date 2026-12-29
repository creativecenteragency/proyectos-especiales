import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { arr, embedSrc, pair, pick, rec, safeHttpUrl, str, type BlockNode } from '../../lib/reports'
import { buildSrcDoc, fetchLibSource } from '../../lib/codeBlock'
import type { AssetInfo, BlockContent, Lang } from '../../types/reports'

export interface BlockCtx {
  lang: Lang
  assets: Record<string, AssetInfo>
  accent: string
  openKeys: Set<string>
  toggle: (key: string) => void
  // Posición de cada sección de primer nivel (para el número 01, 02…).
  sectionNumber: Record<string, number>
}

// ---------- texto enriquecido mínimo (sin HTML: **negrita**, *cursiva*, [texto](https://…), listas con "- ") ----------

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g
  let last = 0
  let i = 0
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const tok = m[0]
    if (tok.startsWith('**')) out.push(<strong key={i++}>{tok.slice(2, -2)}</strong>)
    else if (tok.startsWith('[')) {
      const mm = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      const href = mm ? safeHttpUrl(mm[2]) : null
      out.push(
        href ? (
          <a key={i++} href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 text-brand-blue hover:text-brand-orange">
            {mm![1]}
          </a>
        ) : (
          tok
        ),
      )
    } else out.push(<em key={i++}>{tok.slice(1, -1)}</em>)
    last = m.index + tok.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export function RichText({ text, className = '' }: { text: string; className?: string }) {
  const blocks = text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean)
  return (
    <div className={`space-y-4 ${className}`}>
      {blocks.map((b, i) => {
        const lines = b.split('\n')
        if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
          return (
            <ul key={i} className="list-disc pl-5 space-y-1.5">
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*[-•]\s+/, ''))}</li>
              ))}
            </ul>
          )
        }
        return (
          <p key={i}>
            {lines.map((l, j) => (
              <span key={j}>
                {j > 0 && <br />}
                {inline(l)}
              </span>
            ))}
          </p>
        )
      })}
    </div>
  )
}

// ---------- piezas auxiliares ----------

function Placeholder({ label, className = '' }: { label: string; className?: string }) {
  const { t } = useTranslation()
  return (
    <div
      className={`flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-brand-line bg-white/60 text-brand-gray text-xs text-center p-4 ${className}`}
    >
      <span className="uppercase tracking-wider font-semibold text-[10px]">{t('informes.demoMaterial')}</span>
      <span>{label}</span>
    </div>
  )
}

function mediaOf(data: Record<string, unknown>, ctx: BlockCtx, idKey = 'asset_id', urlKey = 'url') {
  const asset = ctx.assets[str(data[idKey])]
  const url = asset?.url ?? safeHttpUrl(str(data[urlKey]))
  return { url, asset }
}

function Caption({ text }: { text: string }) {
  return text ? <p className="mt-2 text-sm text-brand-gray">{text}</p> : null
}

export const STATE_STYLE: Record<string, string> = {
  planificado: 'bg-brand-line/60 text-brand-gray',
  en_ejecucion: 'bg-brand-orange/15 text-brand-orange',
  finalizado: 'bg-brand-green/15 text-brand-green',
  pausado: 'bg-brand-red/15 text-brand-red',
}

export function StatePill({ state }: { state: string }) {
  const { t } = useTranslation()
  if (!state) return null
  return (
    <span className={`inline-block text-[11px] font-semibold px-2.5 py-1 rounded-full whitespace-nowrap ${STATE_STYLE[state] ?? STATE_STYLE.planificado}`}>
      {t(`informes.state.${state}`, { defaultValue: state })}
    </span>
  )
}

// ---------- ampliar imágenes ----------

interface ZoomItem {
  src: string
  alt: string
  caption: string
}

function Lightbox({ items, index, onIndex, onClose }: { items: ZoomItem[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const closeRef = useRef<HTMLButtonElement>(null)
  const item = items[index]
  const many = items.length > 1

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
      else if (many && e.key === 'ArrowRight') onIndex((index + 1) % items.length)
      else if (many && e.key === 'ArrowLeft') onIndex((index - 1 + items.length) % items.length)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, items.length, many, onClose, onIndex])

  if (!item) return null
  const nav = 'absolute top-1/2 -translate-y-1/2 h-11 w-11 rounded-full bg-white/10 hover:bg-white/25 text-white text-2xl flex items-center justify-center'
  return (
    <div role="dialog" aria-modal="true" aria-label={item.alt || t('informes.lightbox.title')} className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4" onClick={onClose}>
      <button ref={closeRef} type="button" onClick={onClose} aria-label={t('informes.lightbox.close')} className="absolute top-4 right-4 h-11 w-11 rounded-full bg-white/10 hover:bg-white/25 text-white text-xl flex items-center justify-center">
        ✕
      </button>
      {many && (
        <>
          <button type="button" aria-label={t('informes.lightbox.prev')} className={`${nav} left-3`} onClick={(e) => { e.stopPropagation(); onIndex((index - 1 + items.length) % items.length) }}>
            ‹
          </button>
          <button type="button" aria-label={t('informes.lightbox.next')} className={`${nav} right-3`} onClick={(e) => { e.stopPropagation(); onIndex((index + 1) % items.length) }}>
            ›
          </button>
        </>
      )}
      <figure className="max-w-[96vw] max-h-full flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
        <img src={item.src} alt={item.alt} className="max-w-[96vw] max-h-[82vh] object-contain rounded-lg" />
        {(item.caption || many) && (
          <figcaption className="mt-3 text-sm text-white/80 text-center max-w-2xl">
            {item.caption}
            {many && <span className="block text-xs text-white/50 mt-1">{index + 1} / {items.length}</span>}
          </figcaption>
        )}
      </figure>
    </div>
  )
}

// Imagen que se amplía al hacer clic (o con Enter). Si recibe `group`, se puede pasar de una a otra.
function ZoomImage({ items, index, className }: { items: ZoomItem[]; index: number; className: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<number | null>(null)
  const item = items[index]
  return (
    <>
      <button type="button" onClick={() => setOpen(index)} aria-label={t('informes.lightbox.open')} className="block w-full cursor-zoom-in rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange">
        <img src={item.src} alt={item.alt} loading="lazy" className={className} />
      </button>
      {open !== null && <Lightbox items={items} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </>
  )
}

function Compare({ before, after, labels }: { before: string | null; after: string | null; labels: [string, string] }) {
  const { t } = useTranslation()
  const [pos, setPos] = useState(50)
  return (
    <div>
      <div className="relative aspect-video rounded-xl overflow-hidden border border-brand-line bg-brand-line/40 select-none">
        {after ? <img src={after} alt={labels[1]} className="absolute inset-0 w-full h-full object-cover" /> : <div className="absolute inset-0 bg-brand-orange/10" />}
        <div className="absolute inset-y-0 left-0 overflow-hidden border-r-2 border-white" style={{ width: `${pos}%` }}>
          {before ? (
            <img src={before} alt={labels[0]} className="absolute inset-y-0 left-0 max-w-none h-full object-cover" style={{ width: `${10000 / Math.max(pos, 1)}%` }} />
          ) : (
            <div className="absolute inset-0 bg-brand-gray/20" />
          )}
        </div>
        <span className="absolute top-3 left-3 text-[11px] font-semibold bg-black/60 text-white px-2 py-0.5 rounded-full">{labels[0]}</span>
        <span className="absolute top-3 right-3 text-[11px] font-semibold bg-black/60 text-white px-2 py-0.5 rounded-full">{labels[1]}</span>
        {!before && !after && (
          <span className="absolute inset-0 flex items-center justify-center text-xs text-brand-gray">{t('informes.demoMaterial')}</span>
        )}
        <input
          type="range"
          min={2}
          max={98}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label={t('informes.compareSlider')}
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
        />
      </div>
    </div>
  )
}

// ---------- bloque de código libre (marco aislado, ver src/lib/codeBlock.ts) ----------

function CodeFrame({ content, ctx, blockKey }: { content: BlockContent; ctx: BlockCtx; blockKey: string }) {
  const { t } = useTranslation()
  const frameId = useId()
  const ref = useRef<HTMLIFrameElement>(null)
  const data = rec(content.data)
  const [height, setHeight] = useState(Math.min(Math.max(Number(data.height) || 240, 60), 2000))
  const wantedAssets = Array.isArray(data.asset_ids) ? (data.asset_ids as unknown[]).filter((x): x is string => typeof x === 'string') : []
  const text = pick(content, ctx.lang)
  const libs = Array.isArray(data.libs) ? (data.libs as unknown[]).filter((x): x is string => typeof x === 'string') : []
  const libsKey = libs.join(',')
  const [libSources, setLibSources] = useState<string[] | null>(libs.length ? null : [])

  useEffect(() => {
    let alive = true
    if (!libs.length) {
      setLibSources([])
      return
    }
    Promise.all(libs.map(fetchLibSource)).then((srcs) => alive && setLibSources(srcs))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libsKey])

  const srcDoc = useMemo(() => {
    if (!libSources) return ''
    const assets: Record<string, { url: string | null; kind: string; name: string | null }> = {}
    for (const id of wantedAssets) {
      const a = ctx.assets[id]
      if (a) assets[id] = { url: a.url, kind: a.kind, name: a.name }
    }
    return buildSrcDoc({
      html: str(data.html),
      css: str(data.css),
      js: str(data.js),
      libSources,
      payload: { id: frameId, lang: ctx.lang, text, values: rec(data.values), accent: ctx.accent, assets },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(content), ctx.lang, ctx.accent, JSON.stringify(wantedAssets.map((id) => ctx.assets[id]?.url ?? null)), frameId, libSources])

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.source !== ref.current?.contentWindow) return
      const d = e.data as { source?: string; id?: string; height?: number } | null
      if (!d || d.source !== 'pe-report-frame' || d.id !== frameId || typeof d.height !== 'number') return
      setHeight(Math.min(Math.max(Math.ceil(d.height), 40), 4000))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [frameId])

  if (!str(data.html) && !str(data.js)) return <Placeholder label={t('informes.emptyCode')} className="aspect-video" />
  if (!libSources) return <div className="rounded-xl bg-white/60 border border-brand-line" style={{ height }} aria-busy="true" />
  return (
    <iframe
      ref={ref}
      title={str(text.title) || t('informes.codeBlockTitle', { key: blockKey })}
      srcDoc={srcDoc}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      loading="lazy"
      className="w-full border-0 block"
      style={{ height }}
    />
  )
}

// ---------- video embebido ----------

// El reproductor de Drive no baja de 320 px de ancho: en un marco más angosto se centra en esos 320 y se corta
// (franja negra a un lado y video y controles recortados del otro). Por eso el iframe nunca se dibuja con menos;
// si el marco es más chico, se reduce entero a escala.
const DRIVE_MIN_WIDTH = 320

export function EmbeddedVideo({ src, title, vertical, className }: { src: string; title: string; vertical: boolean; className: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const minWidth = src.startsWith('https://drive.google.com/') ? DRIVE_MIN_WIDTH : 0

  useEffect(() => {
    const el = box.current
    if (!el || !minWidth) return
    const measure = () => setWidth(el.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [minWidth])

  const scaled = minWidth > 0 && width > 0 && width < minWidth
  return (
    <div ref={box} className={`relative overflow-hidden rounded-xl border border-brand-line bg-black ${className}`}>
      <iframe
        src={src}
        title={title}
        className="absolute top-0 left-0 border-0 origin-top-left"
        style={
          scaled
            ? { width: minWidth, height: vertical ? (minWidth * 16) / 9 : (minWidth * 9) / 16, transform: `scale(${width / minWidth})` }
            : { width: '100%', height: '100%' }
        }
        allow="encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-presentation"
      />
    </div>
  )
}

// ---------- bloque ----------

export function BlockView({ node, ctx }: { node: BlockNode; ctx: BlockCtx }): ReactNode {
  const { block, children } = node
  const { t } = useTranslation()
  const lang = ctx.lang
  const text = pick(block.content, lang)
  const data = rec(block.content.data)

  switch (block.type) {
    case 'section': {
      const open = ctx.openKeys.has(block.key)
      const n = ctx.sectionNumber[block.key]
      const summary = str(text.summary)
      return (
        <section id={block.key} className="scroll-mt-28 border-b border-brand-line last:border-b-0">
          <button
            type="button"
            onClick={() => ctx.toggle(block.key)}
            aria-expanded={open}
            className="w-full flex items-center gap-3 sm:gap-4 py-5 text-left group"
          >
            {n !== undefined && <span className="text-xs font-semibold text-brand-gray tabular-nums w-6">{String(n).padStart(2, '0')}</span>}
            <span className="flex-1 font-display text-xl sm:text-2xl font-semibold text-brand-carbon group-hover:text-brand-orange transition-colors">
              {str(text.title)}
            </span>
            <StatePill state={str(data.state)} />
            <span className={`text-brand-gray transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden>
              ▾
            </span>
          </button>
          {open && (
            <div className="pb-8 pl-0 sm:pl-10 space-y-6">
              {summary && <RichText text={summary} className="text-brand-carbon/80 text-[17px] leading-relaxed" />}
              {children.map((c) => (
                <BlockView key={c.block.key} node={c} ctx={ctx} />
              ))}
            </div>
          )}
        </section>
      )
    }

    case 'text':
      return <RichText text={str(text.body)} className="text-brand-carbon/85 text-base leading-relaxed" />

    case 'callout':
      return (
        <div className="rounded-xl p-5 border-l-4 bg-white" style={{ borderColor: ctx.accent }}>
          {str(text.title) && <p className="font-display font-semibold mb-1">{str(text.title)}</p>}
          <RichText text={str(text.body)} className="text-brand-carbon/80 text-[15px]" />
        </div>
      )

    case 'image': {
      const { url, asset } = mediaOf(data, ctx)
      const alt = (lang === 'pt' ? asset?.alt_pt || asset?.alt_es : asset?.alt_es) || str(text.alt) || str(text.caption)
      return (
        <figure>
          {url ? (
            <ZoomImage items={[{ src: url, alt, caption: str(text.caption) }]} index={0} className="w-full rounded-xl border border-brand-line" />
          ) : (
            <Placeholder label={str(text.caption)} className="aspect-video" />
          )}
          {url && <Caption text={str(text.caption)} />}
        </figure>
      )
    }

    case 'gallery': {
      const items = arr(data.items)
      const resolved = items.map((it) => ({ url: mediaOf(it, ctx).url, caption: pair(it.caption, lang) }))
      // Solo las fotos con archivo se pueden ampliar y recorrer.
      const zoomItems: ZoomItem[] = resolved.filter((r) => r.url).map((r) => ({ src: r.url as string, alt: r.caption, caption: r.caption }))
      let zoomIndex = -1
      return (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {resolved.map((r, i) => {
            if (r.url) zoomIndex++
            return (
              <figure key={i}>
                {r.url ? (
                  <ZoomImage items={zoomItems} index={zoomIndex} className="w-full aspect-square object-cover rounded-lg border border-brand-line" />
                ) : (
                  <Placeholder label={r.caption} className="aspect-square" />
                )}
                {r.url && <Caption text={r.caption} />}
              </figure>
            )
          })}
        </div>
      )
    }

    case 'compare': {
      const before = mediaOf(data, ctx, 'before_asset_id', 'before_url').url
      const after = mediaOf(data, ctx, 'after_asset_id', 'after_url').url
      return (
        <figure>
          <Compare before={before} after={after} labels={[str(text.before_label) || t('informes.before'), str(text.after_label) || t('informes.after')]} />
          <Caption text={str(text.caption)} />
        </figure>
      )
    }

    case 'video': {
      const vertical = str(data.orientation) === 'vertical'
      const asset = ctx.assets[str(data.asset_id)]
      const external = str(data.url)
      const src = external ? embedSrc(external) : null
      // Los verticales van centrados en su columna y hasta 340 px de ancho.
      const frame = vertical ? 'aspect-[9/16] w-full max-w-[340px] mx-auto' : 'aspect-video w-full'
      return (
        <figure>
          {src ? (
            <EmbeddedVideo src={src} title={str(text.caption) || t('informes.video')} vertical={vertical} className={frame} />
          ) : asset?.url ? (
            <video src={asset.url} controls playsInline preload="metadata" className={`${frame} rounded-xl border border-brand-line bg-black`} />
          ) : (
            <Placeholder label={str(text.caption) || t('informes.video')} className={frame} />
          )}
          <div className={vertical ? 'max-w-[340px] mx-auto' : ''}>
            <Caption text={str(text.caption)} />
          </div>
        </figure>
      )
    }

    case 'pdf': {
      const { url, asset } = mediaOf(data, ctx)
      const title = str(text.title) || asset?.name || t('informes.pdfDefault')
      return (
        <div className="rounded-xl border border-brand-line bg-white p-5 flex items-center gap-4">
          <span className="flex h-12 w-10 items-center justify-center rounded bg-brand-red/10 text-brand-red text-[11px] font-bold">PDF</span>
          <div className="flex-1 min-w-0">
            <p className="font-semibold truncate">{title}</p>
            {str(text.caption) && <p className="text-sm text-brand-gray">{str(text.caption)}</p>}
          </div>
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold px-4 py-2 rounded-lg bg-brand-carbon text-white hover:bg-brand-orange transition-colors">
              {t('informes.openPdf')}
            </a>
          ) : (
            <span className="text-xs text-brand-gray">{t('informes.demoMaterial')}</span>
          )}
        </div>
      )
    }

    case 'button': {
      const href = safeHttpUrl(str(data.url))
      const label = str(text.label) || t('informes.openLink')
      return href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 text-sm font-semibold px-5 py-2.5 rounded-lg text-white hover:opacity-90 transition-opacity"
          style={{ backgroundColor: ctx.accent }}
        >
          {label} <span aria-hidden>↗</span>
        </a>
      ) : (
        <span className="inline-flex text-sm font-semibold px-5 py-2.5 rounded-lg bg-brand-line text-brand-gray">{label}</span>
      )
    }

    case 'status':
      return (
        <div className="flex items-center gap-3">
          <StatePill state={str(data.state)} />
          <span className="text-sm text-brand-gray">{str(text.label)}</span>
        </div>
      )

    case 'kpi': {
      const items = arr(data.items)
      return (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {items.map((it, i) => (
            <div key={i} className="rounded-xl bg-white border border-brand-line p-4">
              <p className="text-xs text-brand-gray">{pair(it.label, lang)}</p>
              <p className="font-display text-3xl font-semibold mt-1" style={{ color: ctx.accent }}>
                {str(it.value) || '—'}
              </p>
              {str(it.delta) && <p className="text-sm font-semibold text-brand-green mt-0.5">{str(it.delta)}</p>}
              {pair(it.note, lang) && <p className="text-xs text-brand-gray mt-1">{pair(it.note, lang)}</p>}
            </div>
          ))}
        </div>
      )
    }

    case 'timeline': {
      const items = arr(data.items)
      return (
        <ol className="relative border-l-2 border-brand-line ml-2 space-y-5">
          {items.map((it, i) => (
            <li key={i} className="pl-6 relative">
              <span className="absolute -left-[7px] top-1.5 h-3 w-3 rounded-full border-2 border-white" style={{ backgroundColor: ctx.accent }} />
              {str(it.date) && <p className="text-xs font-semibold text-brand-gray uppercase tracking-wide">{str(it.date)}</p>}
              <p className="font-display font-semibold">{pair(it.title, lang)}</p>
              {pair(it.body, lang) && <p className="text-sm text-brand-carbon/75 mt-0.5">{pair(it.body, lang)}</p>}
            </li>
          ))}
        </ol>
      )
    }

    case 'code':
      return <CodeFrame content={block.content} ctx={ctx} blockKey={block.key} />

    case 'separator':
      return <hr className="border-brand-line" />

    case 'columns': {
      const slots = [...new Set(children.map((c) => c.block.slot ?? '0'))].sort()
      return (
        <div className="grid gap-6 md:grid-cols-2">
          {slots.map((s) => (
            <div key={s} className="space-y-4">
              {children
                .filter((c) => (c.block.slot ?? '0') === s)
                .map((c) => (
                  <BlockView key={c.block.key} node={c} ctx={ctx} />
                ))}
            </div>
          ))}
        </div>
      )
    }

    default:
      // Tipo desconocido (por ejemplo, creado por una versión futura): no rompe el informe.
      return (
        <div className="rounded-lg border border-dashed border-brand-line p-3 text-xs text-brand-gray">
          {t('informes.unknownBlock', { type: block.type })}
        </div>
      )
  }
}
