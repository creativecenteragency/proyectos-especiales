import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import { embedSrc, safeHttpUrl } from './reports'

export const MAX_FILE_BYTES = 50 * 1024 * 1024 // límite del bucket (plan gratuito de Supabase)
const MAX_IMAGE_SIDE = 2400
const THUMB_SIDE = 480

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const PASSTHROUGH_IMAGE_TYPES = ['image/gif', 'image/avif']
const ACCEPTED = [...IMAGE_TYPES, ...PASSTHROUGH_IMAGE_TYPES, 'application/pdf', 'video/mp4', 'video/webm']

export const ACCEPT_ATTR = ACCEPTED.join(',')

export interface ProjectAsset {
  id: string
  project_id: string
  kind: 'image' | 'pdf' | 'video' | 'file' | 'link'
  storage_path: string | null
  thumb_path: string | null
  external_url: string | null
  file_name: string | null
  mime_type: string | null
  size_bytes: number | null
  width: number | null
  height: number | null
  alt_es: string | null
  alt_pt: string | null
  created_at: string
  thumbUrl?: string | null
}

export function formatBytes(n: number | null | undefined): string {
  if (!n) return ''
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

function safeName(name: string): string {
  const dot = name.lastIndexOf('.')
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return base || 'archivo'
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('No se pudo leer la imagen'))
    }
    img.src = url
  })
}

function drawToBlob(img: HTMLImageElement, maxSide: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
  const width = Math.max(1, Math.round(img.naturalWidth * scale))
  const height = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve({ blob, width, height }) : reject(new Error('No se pudo procesar la imagen'))), 'image/webp', quality),
  )
}

export type UploadResult = { ok: true; asset: ProjectAsset } | { ok: false; name: string; error: string }

// Sube un archivo: las imágenes se reducen (máx. 2400 px, WebP) y se genera una miniatura; PDF y video se suben tal cual.
export async function uploadReportAsset(projectId: string, file: File, reportId?: string | null): Promise<UploadResult> {
  const name = file.name || 'pegado'
  if (!ACCEPTED.includes(file.type)) return { ok: false, name, error: 'unsupported' }
  if (file.size > MAX_FILE_BYTES && !IMAGE_TYPES.includes(file.type)) return { ok: false, name, error: 'too_big' }

  const id = crypto.randomUUID()
  const folder = `${projectId}/${id}`
  const cleanup: string[] = []
  try {
    let body: Blob = file
    let mime = file.type
    let fileName = `${safeName(name)}${name.includes('.') ? name.slice(name.lastIndexOf('.')).toLowerCase() : ''}`
    let width: number | null = null
    let height: number | null = null
    let thumbPath: string | null = null
    let kind: ProjectAsset['kind'] = file.type === 'application/pdf' ? 'pdf' : file.type.startsWith('video/') ? 'video' : 'image'

    if (IMAGE_TYPES.includes(file.type)) {
      const img = await loadImage(file)
      const main = await drawToBlob(img, MAX_IMAGE_SIDE, 0.86)
      const thumb = await drawToBlob(img, THUMB_SIDE, 0.8)
      body = main.blob
      mime = 'image/webp'
      width = main.width
      height = main.height
      fileName = `${safeName(name)}.webp`
      if (body.size > MAX_FILE_BYTES) return { ok: false, name, error: 'too_big' }
      thumbPath = `${folder}/thumb.webp`
      const t = await supabase.storage.from('report-media').upload(thumbPath, thumb.blob, { contentType: 'image/webp', upsert: false })
      if (t.error) throw t.error
      cleanup.push(thumbPath)
    } else if (PASSTHROUGH_IMAGE_TYPES.includes(file.type)) {
      const img = await loadImage(file).catch(() => null)
      width = img?.naturalWidth ?? null
      height = img?.naturalHeight ?? null
      kind = 'image'
    }

    const path = `${folder}/${fileName}`
    const up = await supabase.storage.from('report-media').upload(path, body, { contentType: mime, upsert: false })
    if (up.error) throw up.error
    cleanup.push(path)

    const { data, error } = await supabase
      .from('report_assets')
      .insert({
        id,
        project_id: projectId,
        report_id: reportId ?? null,
        kind,
        storage_path: path,
        thumb_path: thumbPath,
        file_name: file.name || fileName,
        mime_type: mime,
        size_bytes: body.size,
        width,
        height,
      })
      .select('*')
      .single()
    if (error) throw error
    return { ok: true, asset: data as ProjectAsset }
  } catch (e) {
    if (cleanup.length) await supabase.storage.from('report-media').remove(cleanup)
    return { ok: false, name, error: e instanceof Error ? e.message : 'error' }
  }
}

// Enlace externo (YouTube, Vimeo, Drive, Instagram…): no ocupa almacenamiento.
export async function addExternalAsset(projectId: string, url: string): Promise<UploadResult> {
  const safe = safeHttpUrl(url.trim())
  if (!safe) return { ok: false, name: url, error: 'invalid_url' }
  const { data, error } = await supabase
    .from('report_assets')
    .insert({
      project_id: projectId,
      kind: embedSrc(safe) ? 'video' : 'link',
      external_url: safe,
      file_name: new URL(safe).hostname.replace(/^www\./, ''),
    })
    .select('*')
    .single()
  if (error) return { ok: false, name: url, error: error.message }
  return { ok: true, asset: data as ProjectAsset }
}

export async function deleteReportAsset(asset: ProjectAsset): Promise<void> {
  // Un archivo usado en un informe ya publicado no se borra: el informe se rompería para el cliente.
  const { count, error: usedError } = await supabase
    .from('report_version_assets')
    .select('asset_id', { count: 'exact', head: true })
    .eq('asset_id', asset.id)
  if (usedError) throw usedError
  if ((count ?? 0) > 0) throw new Error('in_use')
  const paths = [asset.storage_path, asset.thumb_path].filter((p): p is string => !!p)
  if (paths.length) {
    const { error } = await supabase.storage.from('report-media').remove(paths)
    if (error) throw error
  }
  const { error } = await supabase.from('report_assets').delete().eq('id', asset.id)
  if (error) throw error
}

export async function updateAssetAlt(id: string, alt_es: string, alt_pt: string): Promise<void> {
  const { error } = await supabase.from('report_assets').update({ alt_es: alt_es || null, alt_pt: alt_pt || null }).eq('id', id)
  if (error) throw error
}

export function useProjectAssets(projectId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['project-assets', projectId],
    enabled: !!projectId && enabled,
    queryFn: async (): Promise<ProjectAsset[]> => {
      const { data, error } = await supabase
        .from('report_assets')
        .select('*')
        .eq('project_id', projectId!)
        .order('created_at', { ascending: false })
      if (error) throw error
      const rows = (data ?? []) as ProjectAsset[]
      const thumbPaths = rows.map((r) => r.thumb_path ?? (r.kind === 'image' ? r.storage_path : null)).filter((p): p is string => !!p)
      const signed = thumbPaths.length ? await supabase.storage.from('report-media').createSignedUrls(thumbPaths, 3600) : { data: [] }
      const urlByPath = new Map((signed.data ?? []).map((s) => [s.path ?? '', s.signedUrl]))
      return rows.map((r) => ({ ...r, thumbUrl: urlByPath.get(r.thumb_path ?? r.storage_path ?? '') ?? null }))
    },
  })
}

export function useRefreshAssets(projectId: string | undefined) {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['project-assets', projectId] })
}
