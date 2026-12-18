// Edge Function: share
//
// Entrega informes publicados a quien abre un enlace compartido, sin cuenta.
//
//   GET /functions/v1/share?t=<código>            -> proyecto + lista de informes publicados que el enlace permite ver
//   GET /functions/v1/share?t=<código>&r=<slug>   -> además, ese informe completo (versión publicada) y sus archivos
//
// Seguridad:
//  - Necesita Verify JWT DESACTIVADO (es pública a propósito); la única credencial es el código del enlace
//    (256 bits aleatorios, guardado en report_share_links, que solo el Owner puede leer o crear).
//  - Usa la clave de servicio, así que acá se limita todo a mano: solo enlaces no revocados, solo informes en estado
//    "publicado", solo su versión vigente y solo los archivos de esa versión (report_version_assets).
//  - Los archivos se entregan con URLs firmadas que vencen en 1 hora; el bucket sigue siendo privado.
//  - Cualquier problema (código inválido, revocado, informe despublicado) responde el mismo 404 genérico.

import { createClient } from 'jsr:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })

const HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS })
const notFound = () => json({ error: 'not_found' }, 404)

const TOKEN = /^[A-Za-z0-9_-]{43}$/
const SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS })
  if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405)

  const url = new URL(req.url)
  const token = url.searchParams.get('t') ?? ''
  const wanted = url.searchParams.get('r')
  if (!TOKEN.test(token) || (wanted && !SLUG.test(wanted))) return notFound()

  const { data: link } = await admin.from('report_share_links').select('*').eq('token', token).is('revoked_at', null).maybeSingle()
  if (!link) return notFound()

  const { data: project } = await admin
    .from('projects')
    .select('id, name, name_pt, slug, clients(name, logo_url, logo_url_negative, brand_color)')
    .eq('id', link.project_id)
    .maybeSingle()
  if (!project) return notFound()

  // Informes publicados que este enlace permite ver (uno solo, o todos los del proyecto).
  let reportsQuery = admin.from('reports').select('id, slug, published_at').eq('project_id', link.project_id).eq('status', 'publicado')
  if (link.report_id) reportsQuery = reportsQuery.eq('id', link.report_id)
  const { data: reports } = await reportsQuery
  const live = reports ?? []

  const { data: versions } = live.length
    ? await admin.from('report_versions').select('id, report_id, snapshot').in('report_id', live.map((r) => r.id)).eq('is_current', true)
    : { data: [] as any[] }
  const versionOf = new Map((versions ?? []).map((v: any) => [v.report_id, v]))

  const list = live
    .map((r) => ({ id: r.id, slug: r.slug, published_at: r.published_at, meta: versionOf.get(r.id)?.snapshot?.meta }))
    .filter((r) => r.meta)

  // Un enlace de un solo informe que ya no está publicado no muestra nada.
  if (link.report_id && list.length === 0) return notFound()

  const scope = link.report_id ? 'report' : 'library'
  const client = (project as any).clients
  const base = {
    scope,
    project: { name: project.name, name_pt: project.name_pt, slug: project.slug, client: client ?? null },
    reports: list,
  }

  // Sin informe pedido: en un enlace de un solo informe se abre ese; en el de biblioteca, solo la lista.
  const slug = wanted ?? (scope === 'report' ? list[0]?.slug : null)
  if (!slug) return json({ ...base, report: null })

  const target = list.find((r) => r.slug === slug)
  if (!target) return notFound()
  const version = versionOf.get(target.id)

  // Archivos de esa versión publicada, con URLs temporales.
  const { data: vAssets } = await admin.from('report_version_assets').select('asset_id').eq('version_id', version.id)
  const ids = (vAssets ?? []).map((a: any) => a.asset_id)
  const assets: Record<string, unknown> = {}
  if (ids.length) {
    const { data: rows } = await admin.from('report_assets').select('id, kind, storage_path, external_url, file_name, alt_es, alt_pt').in('id', ids)
    const paths = (rows ?? []).map((r: any) => r.storage_path).filter(Boolean)
    const signed = paths.length ? await admin.storage.from('report-media').createSignedUrls(paths, 3600) : { data: [] as any[] }
    const urlByPath = new Map((signed.data ?? []).map((s: any) => [s.path, s.signedUrl]))
    for (const r of rows ?? []) {
      const a = r as any
      assets[a.id] = {
        id: a.id,
        kind: a.kind,
        url: (a.storage_path ? urlByPath.get(a.storage_path) : null) ?? (/^https?:\/\//i.test(a.external_url ?? '') ? a.external_url : null),
        name: a.file_name,
        alt_es: a.alt_es,
        alt_pt: a.alt_pt,
      }
    }
  }

  // Conteo de aperturas (no crítico: si falla, el informe se entrega igual).
  await admin
    .from('report_share_links')
    .update({ open_count: (link.open_count ?? 0) + 1, last_opened_at: new Date().toISOString() })
    .eq('id', link.id)

  return json({ ...base, report: { slug: target.slug, published_at: target.published_at, snapshot: version.snapshot, assets } })
})
