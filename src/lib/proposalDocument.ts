// Prepara el HTML de una propuesta (un documento completo, con su menú y sus estilos) para mostrarlo
// dentro de un marco aislado: sandbox sin allow-same-origin, así que no puede leer la sesión ni hablar
// con la base; la política CSP además bloquea conexiones y formularios.

// Gráficos: los enlaces a Chart.js de un CDN se reemplazan por la copia que sirve la propia plataforma.
const CHART_TAG = /<script\b[^>]*\bsrc=["'][^"']*chart(?:\.umd)?(?:\.min)?\.js[^"']*["'][^>]*>\s*<\/script>/gi

export const usesChartLib = (html: string) => new RegExp(CHART_TAG.source, 'i').test(html)

const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  'font-src data: https://fonts.gstatic.com',
  'img-src data: blob: https://*.supabase.co',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
  "object-src 'none'",
].join('; ')

// En un marco con srcdoc, un enlace "#seccion" apuntaría a la página de la plataforma: se resuelve acá.
const ANCHORS = `document.addEventListener('click',function(e){
var a=e.target.closest&&e.target.closest('a[href^="#"]');if(!a)return;e.preventDefault();
var id=a.getAttribute('href').slice(1),el=id&&document.getElementById(id);
if(el){el.scrollIntoView({behavior:'smooth'})}else{window.scrollTo({top:0,behavior:'smooth'})}
var menu=a.closest('.open');if(menu){menu.classList.remove('open')}},true)`

export function buildProposalSrcDoc(html: string, chartSource: string): string {
  const head = `<meta http-equiv="Content-Security-Policy" content="${CSP}"><script>${ANCHORS}</script>`
  const cleaned = html
    .replace(/<meta\b[^>]*http-equiv=["']?refresh[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(CHART_TAG, () => '<script>' + chartSource.replace(/<\/script/gi, '<\\/script') + '</script>')
  return /<head\b[^>]*>/i.test(cleaned) ? cleaned.replace(/<head\b[^>]*>/i, (tag) => tag + head) : head + cleaned
}
