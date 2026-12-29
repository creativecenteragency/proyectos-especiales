// Diseño del correo de aviso de una novedad. Sin dependencias: tablas y estilos en línea, que es lo que
// entienden Gmail y Outlook. Todo el texto que viene de la base se escapa.

export type Lang = 'es' | 'pt'

export interface EmailData {
  lang: Lang
  recipientName: string | null
  projectName: string
  agencyLogoUrl: string
  clientLogoUrl: string | null
  date: string // YYYY-MM-DD
  category: string
  title: string
  body: string | null
  metricLabel: string | null
  metricBefore: number | null
  metricAfter: number | null
  linkUrl: string | null
  images: { url: string; fullUrl: string; name: string }[]
  files: { url: string; name: string; kind: 'video' | 'pdf' | 'file' }[]
  projectUrl: string
}

const TEXT = {
  es: {
    badge: 'Novedad',
    hello: 'Hola',
    intro: 'Tenemos algo nuevo para contarte.',
    was: 'antes',
    video: 'Ver video',
    pdf: 'Abrir PDF',
    file: 'Abrir archivo',
    link: 'Abrir enlace',
    cta: 'Entrar a la plataforma',
    footer: (p: string) => `Recibís este aviso porque tenés acceso a ${p} en Proyectos Especiales de Creative Center.`,
    expires: 'Los enlaces a las fotos y archivos vencen en 30 días.',
    categories: { web: 'Web', redes: 'Redes', pauta: 'Pauta', contenido: 'Contenido', creadores: 'Creadores', reuniones: 'Reuniones', otros: 'Otros' } as Record<string, string>,
  },
  pt: {
    badge: 'Novidade',
    hello: 'Olá',
    intro: 'Temos uma novidade para contar.',
    was: 'antes',
    video: 'Ver vídeo',
    pdf: 'Abrir PDF',
    file: 'Abrir arquivo',
    link: 'Abrir link',
    cta: 'Acessar a plataforma',
    footer: (p: string) => `Você recebe este aviso porque tem acesso a ${p} em Projetos Especiais da Creative Center.`,
    expires: 'Os links das fotos e arquivos expiram em 30 dias.',
    categories: { web: 'Web', redes: 'Redes', pauta: 'Mídia paga', contenido: 'Conteúdo', creadores: 'Criadores', reuniones: 'Reuniões', otros: 'Outros' } as Record<string, string>,
  },
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? esc(u) : '#')
const FONT = "font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;"

export function renderNewsEmail(d: EmailData): { subject: string; html: string } {
  const t = TEXT[d.lang]
  const locale = d.lang === 'pt' ? 'pt-BR' : 'es-AR'
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d.date}T12:00:00Z`))
  const fmt = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 2 })
  const first = d.recipientName?.trim().split(/\s+/)[0]
  const current = d.metricAfter ?? d.metricBefore
  const delta = d.metricBefore !== null && d.metricAfter !== null ? d.metricAfter - d.metricBefore : null

  const metric =
    current === null
      ? ''
      : `<tr><td style="padding:22px 32px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1eb;border-radius:12px;"><tr><td style="padding:20px 24px;${FONT}">
${d.metricLabel ? `<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#746d64;">${esc(d.metricLabel)}</div>` : ''}
<div style="margin-top:4px;font-size:40px;line-height:1.1;font-weight:700;color:#151514;">${fmt(current)}${
          delta ? ` <span style="font-size:17px;font-weight:700;color:${delta > 0 ? '#2f6b48' : '#9b4a43'};">${delta > 0 ? '▲ +' : '▼ '}${fmt(delta)}</span>` : ''
        }</div>
${d.metricBefore !== null && d.metricAfter !== null ? `<div style="margin-top:4px;font-size:13px;color:#746d64;">${t.was} ${fmt(d.metricBefore)}</div>` : ''}
</td></tr></table></td></tr>`

  // Fotos: una sola ocupa todo el ancho; varias van de a dos.
  const single = d.images.length === 1
  const cell = (img: EmailData['images'][number]) =>
    `<td width="${single ? '100%' : '50%'}" valign="top" style="padding:4px;"><a href="${safeUrl(img.fullUrl)}"><img src="${safeUrl(single ? img.fullUrl : img.url)}" alt="${esc(img.name)}" width="${single ? 528 : 260}" style="display:block;width:100%;height:auto;border-radius:10px;border:0;"></a></td>`
  const rows: string[] = []
  for (let i = 0; i < d.images.length; i += single ? 1 : 2) {
    const pair = d.images.slice(i, i + (single ? 1 : 2))
    rows.push(`<tr>${pair.map(cell).join('')}${!single && pair.length === 1 ? '<td width="50%"></td>' : ''}</tr>`)
  }
  const gallery = rows.length ? `<tr><td style="padding:18px 28px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.join('')}</table></td></tr>` : ''

  const fileRow = (label: string, name: string, url: string, tag: string) =>
    `<tr><td style="padding:10px 32px 0;"><a href="${safeUrl(url)}" style="text-decoration:none;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #ddd6cc;border-radius:12px;"><tr>
<td width="64" style="padding:14px 0 14px 16px;"><div style="${FONT}background:#fdeadb;color:#c25a0a;font-size:11px;font-weight:700;text-align:center;border-radius:8px;padding:12px 0;width:44px;">${tag}</div></td>
<td style="padding:14px 12px;${FONT}font-size:14px;font-weight:700;color:#151514;word-break:break-all;">${esc(name)}</td>
<td align="right" style="padding:14px 16px 14px 0;${FONT}font-size:13px;font-weight:700;color:#f47a20;white-space:nowrap;">${label} →</td>
</tr></table></a></td></tr>`
  const attachments = [
    ...d.files.map((f) => fileRow(f.kind === 'video' ? t.video : f.kind === 'pdf' ? t.pdf : t.file, f.name, f.url, f.kind === 'video' ? '▶' : f.kind === 'pdf' ? 'PDF' : '•')),
    ...(d.linkUrl ? [fileRow(t.link, d.linkUrl.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 60), d.linkUrl, '↗')] : []),
  ].join('')

  const clientLogo = d.clientLogoUrl
    ? `<td style="padding:0 16px;"><div style="width:1px;height:30px;background:#4a4a47;"></div></td><td><img src="${safeUrl(d.clientLogoUrl)}" alt="" height="34" style="display:block;height:34px;width:auto;max-width:150px;border:0;"></td>`
    : ''

  const subject = `${d.projectName}: ${d.title}`
  const html = `<!doctype html>
<html lang="${d.lang === 'pt' ? 'pt-BR' : 'es'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f1eb;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc((d.body ?? t.intro).slice(0, 120))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1eb;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="background:#151514;padding:24px 32px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td><img src="${safeUrl(d.agencyLogoUrl)}" alt="Creative Center" width="161" height="34" style="display:block;height:34px;width:161px;border:0;color:#ffffff;${FONT}font-size:16px;"></td>${clientLogo}</tr></table>
<div style="${FONT}margin-top:18px;font-size:13px;color:#b9b4ac;">${esc(d.projectName)}</div>
</td></tr>
<tr><td style="height:4px;background:#f47a20;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:28px 32px 0;${FONT}font-size:15px;color:#746d64;">${t.hello}${first ? `, ${esc(first)}` : ''}. ${t.intro}</td></tr>
<tr><td style="padding:20px 32px 0;${FONT}">
<span style="display:inline-block;background:#fdeadb;color:#c25a0a;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;border-radius:20px;padding:6px 12px;">${t.badge} · ${esc(t.categories[d.category] ?? d.category)}</span>
<span style="font-size:13px;color:#746d64;">&nbsp; ${date}</span>
<h1 style="${FONT}margin:14px 0 0;font-size:26px;line-height:1.25;color:#151514;">${esc(d.title)}</h1>
${d.body ? `<p style="${FONT}margin:12px 0 0;font-size:15px;line-height:1.65;color:#33332f;">${esc(d.body).replace(/\r?\n/g, '<br>')}</p>` : ''}
</td></tr>
${metric}${gallery}${attachments}
<tr><td align="center" style="padding:30px 32px 32px;">
<a href="${safeUrl(d.projectUrl)}" style="${FONT}display:inline-block;background:#f47a20;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;padding:14px 28px;">${t.cta}</a>
</td></tr>
<tr><td style="border-top:1px solid #ddd6cc;padding:20px 32px 24px;${FONT}font-size:12px;line-height:1.6;color:#8b857c;">${esc(t.footer(d.projectName))}${d.images.length || d.files.length ? `<br>${t.expires}` : ''}</td></tr>
</table>
</td></tr></table>
</body></html>`
  return { subject, html }
}
