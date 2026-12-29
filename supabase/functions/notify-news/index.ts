// Edge Function: notify-news
//
// Avisa por email una novedad del muro a las personas elegidas. Solo el Owner.
//  - mode "preview": devuelve asunto y HTML sin enviar nada.
//  - mode "test": lo envía únicamente a quien está usando la plataforma.
//  - mode "send": lo envía, un correo por persona, solo a miembros del proyecto (nunca a direcciones sueltas).
//
// Todo se lee con la sesión de quien llama, así que valen las políticas de la base.
// Secretos: RESEND_API_KEY (obligatorio para enviar), MAIL_FROM y SITE_URL (opcionales), DEEPL_API_KEY (para portugués).

import { createClient } from 'jsr:@supabase/supabase-js@2'
import { renderNewsEmail, type EmailData, type Lang } from './email.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const DEEPL_API_KEY = Deno.env.get('DEEPL_API_KEY')
const MAIL_FROM = Deno.env.get('MAIL_FROM') ?? 'Creative Center <administracion@creativecenter.ar>'
const SITE_URL = (Deno.env.get('SITE_URL') ?? 'https://creativecenteragency.github.io/proyectos-especiales').replace(/\/+$/, '')
const LINK_SECONDS = 30 * 24 * 3600
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS_HEADERS } })
}

async function toPortuguese(texts: string[]): Promise<string[]> {
  if (!DEEPL_API_KEY) throw new Error('deepl_not_configured')
  const base = DEEPL_API_KEY.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com'
  const params = new URLSearchParams({ source_lang: 'ES', target_lang: 'PT-BR' })
  for (const t of texts) params.append('text', t)
  const resp = await fetch(`${base}/v2/translate`, {
    method: 'POST',
    headers: { Authorization: `DeepL-Auth-Key ${DEEPL_API_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
  })
  if (!resp.ok) throw new Error('translation_failed')
  return ((await resp.json()).translations as { text: string }[]).map((t) => t.text)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const authHeader = req.headers.get('Authorization') ?? ''
  const token = authHeader.replace('Bearer ', '')
  if (!token) return json({ error: 'missing_auth' }, 401)

  const db = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
  const { data: userData, error: userError } = await db.auth.getUser(token)
  if (userError || !userData?.user) return json({ error: 'invalid_session' }, 401)
  const caller = userData.user
  const { data: profile } = await db.from('profiles').select('is_master, full_name').eq('id', caller.id).maybeSingle()
  if (!profile?.is_master) return json({ error: 'forbidden' }, 403)

  const { entry_id, user_ids, lang: rawLang, mode } = await req.json().catch(() => ({}))
  if (!UUID.test(String(entry_id)) || !['preview', 'test', 'send'].includes(mode)) return json({ error: 'missing_fields' }, 400)
  const lang: Lang = rawLang === 'pt' ? 'pt' : 'es'

  const { data: entry } = await db.from('news_entries').select('*').eq('id', entry_id).maybeSingle()
  if (!entry) return json({ error: 'not_found' }, 404)
  const { data: project } = await db.from('projects').select('id, name, slug, clients(logo_url, logo_url_negative)').eq('id', entry.project_id).single()
  if (!project) return json({ error: 'not_found' }, 404)

  // Destinatarios: solo miembros de este proyecto.
  let recipients: { email: string; name: string | null }[] = []
  if (mode === 'test') recipients = [{ email: caller.email!, name: profile.full_name }]
  else if (mode === 'send') {
    const wanted = new Set(Array.isArray(user_ids) ? user_ids.map(String) : [])
    const { data: members, error } = await db.from('project_members').select('user_id, profiles(email, full_name)').eq('project_id', project.id)
    if (error) return json({ error: 'members_failed' }, 500)
    recipients = (members ?? [])
      .filter((m: any) => wanted.has(m.user_id) && m.profiles?.email)
      .map((m: any) => ({ email: m.profiles.email, name: m.profiles.full_name }))
    if (!recipients.length) return json({ error: 'no_recipients' }, 400)
  }

  // Archivos: enlaces temporales, porque el depósito es privado.
  const images: EmailData['images'] = []
  const files: EmailData['files'] = []
  if (entry.asset_ids?.length) {
    const { data: assets } = await db.from('report_assets').select('id, kind, file_name, storage_path, thumb_path, external_url').eq('project_id', project.id).in('id', entry.asset_ids)
    const sign = async (path: string | null) => (path ? ((await db.storage.from('report-media').createSignedUrl(path, LINK_SECONDS)).data?.signedUrl ?? null) : null)
    for (const id of entry.asset_ids as string[]) {
      const a = (assets ?? []).find((x: any) => x.id === id)
      if (!a) continue
      const full = (await sign(a.storage_path)) ?? a.external_url
      if (!full) continue
      if (a.kind === 'image') images.push({ url: (await sign(a.thumb_path)) ?? full, fullUrl: full, name: a.file_name ?? '' })
      else files.push({ url: full, name: a.file_name ?? '', kind: a.kind === 'video' || a.kind === 'pdf' ? a.kind : 'file' })
    }
  }

  let title: string = entry.title
  let body: string | null = entry.body
  let metricLabel: string | null = entry.metric_label
  if (lang === 'pt') {
    try {
      const source = [title, body, metricLabel].filter((s): s is string => !!s)
      const out = await toPortuguese(source)
      const map = new Map(source.map((s, i) => [s, out[i]]))
      title = map.get(title) ?? title
      body = body ? (map.get(body) ?? body) : null
      metricLabel = metricLabel ? (map.get(metricLabel) ?? metricLabel) : null
    } catch (e) {
      return json({ error: (e as Error).message }, 502)
    }
  }

  const client = project.clients as any
  const logo: string | null = client?.logo_url_negative || null
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  const emailFor = (name: string | null) =>
    renderNewsEmail({
      lang,
      recipientName: name,
      projectName: project.name,
      agencyLogoUrl: `${SITE_URL}/email/creative-center.png`,
      // Los correos no muestran SVG.
      clientLogoUrl: logo && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(logo) ? logo : null,
      date: entry.entry_date,
      category: entry.category,
      title,
      body,
      metricLabel,
      metricBefore: num(entry.metric_before),
      metricAfter: num(entry.metric_after),
      linkUrl: entry.link_url,
      images,
      files,
      projectUrl: `${SITE_URL}/proyecto/${project.slug}`,
    })

  if (mode === 'preview') return json({ ok: true, ...emailFor(null) })
  if (!RESEND_API_KEY) return json({ error: 'resend_not_configured' }, 500)

  // Un correo por persona: nadie ve las direcciones de los demás.
  const batch = recipients.slice(0, 100).map((r) => ({ from: MAIL_FROM, to: [r.email], reply_to: caller.email, ...emailFor(r.name) }))
  const resp = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(batch),
  })
  if (!resp.ok) return json({ error: 'send_failed', detail: (await resp.text().catch(() => '')).slice(0, 300) }, 502)

  if (mode === 'send') {
    const record = { at: new Date().toISOString(), lang, to: recipients.map((r) => r.email) }
    await db.from('news_entries').update({ notifications: [...(entry.notifications ?? []), record] }).eq('id', entry.id)
  }
  return json({ ok: true, sent: batch.length })
})
