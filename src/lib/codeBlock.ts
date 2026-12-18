// Bloque de código libre de los informes: HTML + CSS + JavaScript que escribe quien arma el informe
// (por ejemplo, ChatGPT por MCP) y que se muestra dentro de un marco aislado.
//
// Seguridad (no negociable):
//  - El marco usa sandbox="allow-scripts" SIN allow-same-origin: el código corre con origen "opaco"
//    y no puede leer la sesión, el almacenamiento local, las cookies ni hablar con Supabase.
//  - Una política CSP dentro del documento bloquea conexiones de red (connect-src 'none'), formularios,
//    marcos y objetos. Solo se permiten las librerías de la lista de abajo, imágenes data:/blob: y
//    archivos firmados del propio proyecto.
//  - El código se guarda dentro de cada versión publicada, así que revisarlo en borrador antes de publicar
//    (solo el Owner publica) es la última barrera.

export const CODE_LIBS: Record<string, { file: string; global: string; description: string }> = {
  'chartjs@4.6.3': {
    file: 'vendor/chartjs-4.6.3.umd.js',
    global: 'Chart',
    description: 'Gráficos (barras, líneas, tortas, radar…). Expone la variable global Chart.',
  },
}

export interface CodeFramePayload {
  id: string
  lang: 'es' | 'pt'
  // Textos del bloque en el idioma activo (lo que falta en portugués cae al español).
  text: Record<string, unknown>
  // Valores numéricos o estructurados que no dependen del idioma.
  values: Record<string, unknown>
  accent: string
  assets: Record<string, { url: string | null; kind: string; name: string | null }>
}

export interface CodeFrameInput {
  html: string
  css: string
  js: string
  // Código fuente de las librerías ya descargadas por la plataforma (ver fetchLibSource).
  libSources: string[]
  payload: CodeFramePayload
}

function escapeForScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .split(String.fromCharCode(0x2028)).join('\\u2028')
    .split(String.fromCharCode(0x2029)).join('\\u2029')
}

export function buildSrcDoc({ html, css, js, libSources, payload }: CodeFrameInput): string {
  const csp = [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    'img-src data: blob: https://*.supabase.co',
    'media-src blob: https://*.supabase.co',
    'font-src data:',
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "frame-src 'none'",
    "object-src 'none'",
  ].join('; ')

  // Las librerías van incrustadas en el propio marco: así no hace falta ninguna conexión externa.
  const libTags = libSources.map((src) => '<script>' + src.replace(/<\/script/gi, '<\\/script') + '</script>').join('\n')

  // Se quitan etiquetas que podrían redirigir o cambiar la base del documento.
  const safeHtml = html.replace(/<\s*(meta|base|link|iframe|object|embed|form)\b[^>]*>/gi, '')
  const safeCss = css.replace(/<\/style/gi, '<\\/style')
  const safeJs = js.replace(/<\/script/gi, '<\\/script')

  return `<!doctype html>
<html lang="${payload.lang === 'pt' ? 'pt-BR' : 'es'}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root{--accent:${/^#[0-9a-f]{6}$/i.test(payload.accent) ? payload.accent : '#f47a20'};--carbon:#151514;--cream:#f4f1eb;--gray:#746d64;--line:#ddd6cc;--green:#2f6b48;--blue:#1f4f7a}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:transparent}
html{overflow:hidden}
body{display:flow-root;font-family:Inter,system-ui,'Segoe UI',Roboto,sans-serif;color:var(--carbon);line-height:1.5}
</style>
<style>${safeCss}</style>
</head>
<body>
${safeHtml}
<script>window.REPORT=${escapeForScriptJson(payload)};
(function(){var id=window.REPORT.id;function send(){parent.postMessage({source:'pe-report-frame',id:id,height:Math.ceil(document.body.getBoundingClientRect().height)},'*')}
if(window.ResizeObserver){new ResizeObserver(send).observe(document.body)}
window.addEventListener('load',send);setTimeout(send,250);setTimeout(send,1200)})();</script>
${libTags}
<script>
try{
${safeJs}
}catch(e){document.body.insertAdjacentHTML('beforeend','<pre style="color:#9b4a43;font-size:12px;white-space:pre-wrap">'+String(e&&e.message||e).replace(/</g,'&lt;')+'</pre>')}
</script>
</body>
</html>`
}

// Las librerías se descargan una sola vez desde la propia plataforma (copias con versión fija en /vendor).
const libCache = new Map<string, Promise<string>>()

export function fetchLibSource(lib: string): Promise<string> {
  const info = CODE_LIBS[lib]
  if (!info) return Promise.resolve('')
  let p = libCache.get(lib)
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}${info.file}`).then((r) => (r.ok ? r.text() : ''))
    libCache.set(lib, p)
  }
  return p
}
