// Edge Function: mcp
//
// Conector MCP de Proyectos Especiales para preparar informes de gestión conversando desde ChatGPT o Claude.
//
// Seguridad:
//  - La autenticación es OAuth 2.1 de Supabase Auth (el cliente MCP abre la pantalla /oauth/consent de la web).
//    Cada consulta corre con la sesión de quien autorizó, así que las políticas RLS limitan qué proyectos e
//    informes ve y edita: nadie accede a más de lo que ya puede en la web. Necesita Verify JWT desactivado
//    (la función valida el token ella misma) para poder responder el descubrimiento OAuth.
//  - El conector SOLO prepara borradores. No existe ninguna herramienta que publique: publicar se hace desde
//    la web con la cuenta autorizada, después de revisar el borrador (sobre todo los bloques de código).
//  - No inventar contenido: la guía (get_authoring_guide) le recuerda al asistente que no cree resultados,
//    cifras ni materiales que la persona no le haya dado.

import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@^2.0.0'
import { pipeline } from 'npm:@supabase/middleware@^1.0.0'
import { withOAuthProtectedResource, withSupabase } from 'npm:@supabase/server@^1.9.0'
import { z } from 'npm:zod@^4.3.6'
import { descargar, detectarTipo } from './archivos.ts'

const SITE_URL = (Deno.env.get('SITE_URL') ?? 'https://creativecenteragency.github.io/proyectos-especiales').replace(/\/+$/, '')

const LIBS_PERMITIDAS = ['chartjs@4.6.3']
const TIPOS_CONOCIDOS = ['section', 'text', 'callout', 'image', 'gallery', 'compare', 'video', 'pdf', 'button', 'status', 'kpi', 'timeline', 'columns', 'separator', 'code']
const ESTADOS_SECCION = ['planificado', 'en_ejecucion', 'finalizado', 'pausado']
const CATEGORIAS_NOVEDAD = ['web', 'redes', 'pauta', 'contenido', 'creadores', 'reuniones', 'otros'] as const
const MAX_BLOQUE_BYTES = 250_000
const MAX_IMAGEN_BYTES = 4 * 1024 * 1024
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const GUIA = `
# Cómo armar un informe de gestión (leer antes de crear o editar)

## Reglas de contenido (no negociables)
- NO inventes resultados, indicadores, cifras, citas, fechas ni materiales del cliente. Si falta un dato, dejá el espacio vacío o un bloque marcado como pendiente y preguntale a la persona.
- Todo se guarda como BORRADOR. No hay forma de publicar desde acá: la persona revisa en la web (enlace en ver_informe) y publica ella.
- El informe se lee en español y portugués de Brasil. Cargá "es" y, cuando puedas, "pt". Lo que falte en "pt" se muestra en español.
- Organización por mes: cada informe lleva anio y mes (periodo que cubre). La biblioteca los agrupa por mes.

## Estructura
Un informe = datos generales (titulo, subtitulo, resumen, anio, mes, autor, acento) + bloques.
Los bloques forman un árbol: los de primer nivel suelen ser "section" (cada una es un acordeón numerado con estado) y adentro van los demás bloques (padre = key de la sección). Dentro de "columns", cada hijo usa slot "0", "1"… para elegir la columna.
Cada bloque: key (única en el informe, minúsculas/números/guiones), tipo, padre (key de otro bloque), slot, orden (número; menor = primero; dejá saltos de 10), oculto (true lo esconde del lector) y el contenido en tres partes:
- es: textos en español. pt: los mismos textos en portugués. data: valores que no dependen del idioma.
Al guardar un bloque que ya existe, lo que mandes en es/pt/data reemplaza esa parte completa; lo que omitas queda como estaba.

## Tipos de bloque (campos)
- section: es{title, summary?} data{state: planificado|en_ejecucion|finalizado|pausado}
- text: es{body}  — markdown simple: **negrita**, *cursiva*, [texto](https://enlace), listas con "- ", párrafos separados por línea en blanco. No admite HTML.
- callout: es{title?, body}
- image: data{asset_id | url(https)} es{caption?, alt?}
- gallery: data{items:[{asset_id|url, caption:{es,pt}}]}
- compare (antes/después con deslizador): data{before_asset_id|before_url, after_asset_id|after_url} es{before_label?, after_label?, caption?}
- video: data{asset_id | url (YouTube, Vimeo o Drive), orientation: "vertical"|"horizontal"} es{caption?}
- pdf: data{asset_id} es{title, caption?}
- button: data{url(https)} es{label}
- status: data{state} es{label}
- kpi (tarjetas de indicadores): data{items:[{label:{es,pt}, value:"12.5K", delta?:"+8%", note?:{es,pt}}]}. El valor es texto: usá solo cifras que la persona te dio.
- timeline: data{items:[{date:"15 oct", title:{es,pt}, body?:{es,pt}}]}
- columns: contenedor de 2 columnas (hijos con slot "0" y "1"). Sin campos propios.
- separator: línea divisoria.
- code (bloque libre, ver abajo).
Si un tipo no está en la lista, el lector muestra un aviso y no rompe; preferí los tipos conocidos.

## Bloque de código libre ("code") — para lo que los demás no cubren
Es la forma de construir con código gráficos, tablas animadas, comparadores, líneas de tiempo, infografías, etc.
Se muestra dentro de un marco aislado (sin acceso a la sesión, a la base ni a internet). Campos en data:
- html: el HTML del cuerpo (sin <html>, <head>, <meta>, <link>, <iframe>, <form>: se descartan).
- css: estilos. Variables disponibles: --accent (color del informe), --carbon, --cream, --gray, --line, --green, --blue, --red. Tipografía base Inter.
- js: JavaScript (se ejecuta al final del cuerpo). Sin fetch/XHR/WebSocket/imports: la red está bloqueada.
- libs: lista con librerías permitidas. Hoy: ["chartjs@4.6.3"] (expone Chart).
- height: alto inicial en px (el marco se ajusta solo al contenido).
- values: datos (números, listas) que el código lee. Mantené los números acá y no escritos dentro del js.
- asset_ids: lista de ids de archivos del proyecto que el código necesita.
- es / pt: textos que el código muestra (título, notas, etiquetas).
Dentro del código existe window.REPORT = { id, lang: "es"|"pt", text, values, accent, assets }:
  - REPORT.text = es/pt del bloque en el idioma activo; REPORT.values = data.values; REPORT.assets[id].url = URL firmada del archivo.
Siempre mostrá los textos desde REPORT.text (así funciona en español y portugués) y los números desde REPORT.values.
Ejemplo mínimo (barras): data{libs:["chartjs@4.6.3"], values:{labels:["Sep","Oct"],series:[10,24]}, html:"<canvas id='c'></canvas>", js:"new Chart(document.getElementById('c'),{type:'bar',data:{labels:REPORT.values.labels,datasets:[{label:REPORT.text.series,data:REPORT.values.series,backgroundColor:REPORT.accent}]}})"} es{series:"Seguidores"} pt{series:"Seguidores"}.
Los bloques de código los revisa la persona en el borrador antes de publicar: dejá el código simple y legible.

## Archivos
- Fotos, PDF y videos de hasta 50 MB se suben desde la web (panel "Archivos del proyecto"): la persona te pasa el id (botón "Copiar ID").
- Si la persona adjunta una foto, un video (MP4 o WebM) o un PDF en el chat, subilo con subir_archivo pasando el adjunto en "archivo" (hasta 50 MB). No lo conviertas a base64.
- subir_imagen es solo para imágenes chicas que generes vos en base64; agregar_enlace guarda enlaces externos (YouTube, Vimeo, Drive, Instagram).
- Para usar un archivo en un bloque, poné su id en data.asset_id (o before_asset_id/after_asset_id/asset_ids/items[].asset_id).
- Material que todavía no existe: dejá el bloque sin asset_id; el lector muestra un recuadro "Material de demostración" con el epígrafe.

## Muro de novedades
Anotaciones con fecha del día a día de cada proyecto (solo las ve el Owner). Para cargarlas usá cargar_novedad; para corregirlas, actualizar_novedad.
- Antes de armar el informe de un mes, llamá listar_novedades con anio, mes y solo_para_informe: true. Es la materia prima que la persona fue anotando.
- Las que tienen va_al_informe en false son notas internas: no las pongas en ningún informe.
- Cargá solo lo que la persona te contó; no completes cifras ni detalles por tu cuenta.
- Archivos: asset_ids admite fotos, videos y PDF del proyecto. Para una novedad con adjuntos: primero subir_archivo por cada uno y después cargar_novedad con esos ids en asset_ids. Si la subida falla, avisale a la persona y no digas que la foto quedó cargada. Para un video en YouTube, Vimeo o Drive usá "enlace".
- En el informe, los adjuntos de una novedad se usan con los bloques image, gallery, video o pdf.

## Flujo recomendado
1. listar_proyectos y listar_informes para ver qué hay. 2. crear_informe (o ver_informe si ya existe). 3. guardar_bloques de a pocas secciones (hasta 40 bloques por llamada). 4. Pasale a la persona el enlace de vista previa de ver_informe para que lo revise. 5. Si ella lo pide, actualizar_informe con estado "en_revision". Nunca digas que publicaste: no podés.
`.trim()

function texto(data: unknown) {
  return { content: [{ type: 'text' as const, text: typeof data === 'string' ? data : JSON.stringify(data) }] }
}

function slugificar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

// Ids de archivos que un bloque dice usar (para avisar si no existen en el proyecto).
function idsDeArchivos(data: any): string[] {
  const ids = new Set<string>()
  const ver = (v: any) => typeof v === 'string' && UUID.test(v) && ids.add(v.toLowerCase())
  if (!data || typeof data !== 'object') return []
  for (const k of ['asset_id', 'before_asset_id', 'after_asset_id']) ver(data[k])
  if (Array.isArray(data.asset_ids)) data.asset_ids.forEach(ver)
  if (Array.isArray(data.items)) for (const it of data.items) if (it && typeof it === 'object') ver((it as any).asset_id)
  return [...ids]
}

function advertenciasDeCodigo(data: any): string[] {
  const out: string[] = []
  const js = String(data?.js ?? '')
  const html = String(data?.html ?? '')
  if (/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b|\bimport\s*\(/.test(js)) out.push('El JavaScript usa red o imports dinámicos: están bloqueados y no van a funcionar.')
  if (/<script[^>]+src=|<link[^>]+href=|@import|url\(\s*['"]?https?:/i.test(html + String(data?.css ?? ''))) out.push('Hay recursos externos (script/link/@import/url): no se cargan. Usá solo las librerías de "libs".')
  if (!data?.values && /\d{3,}/.test(js)) out.push('Hay cifras escritas dentro del js; conviene ponerlas en data.values.')
  return out
}

Deno.serve(
  pipeline(
    // 1. Descubrimiento OAuth para el cliente MCP, 2. verifica el token y arma un cliente con los permisos del usuario.
    [withOAuthProtectedResource(), withSupabase({ auth: 'user' })],
    async (req, { supabase }) => {
      // Un servidor nuevo por pedido: las Edge Functions no guardan estado.
      const handler = createMcpHandler(() => {
        const server = new McpServer({ name: 'proyectos-especiales-informes', version: '0.3.0' })

        async function proyectos() {
          const { data, error } = await supabase.from('projects').select('id, name, slug').order('name')
          if (error) throw new Error(error.message)
          return (data ?? []) as any[]
        }

        // Resuelve nombre o slug (parcial, sin importar mayúsculas) a un proyecto.
        async function proyectoDe(ref: string) {
          const todos = await proyectos()
          const n = ref.trim().toLowerCase()
          const exacto = todos.find((p) => p.slug.toLowerCase() === n || p.name.toLowerCase() === n)
          const parciales = todos.filter((p) => p.name.toLowerCase().includes(n) || p.slug.toLowerCase().includes(n))
          const elegido = exacto ?? (parciales.length === 1 ? parciales[0] : null)
          if (!elegido) {
            throw new Error(
              parciales.length > 1
                ? `Hay varios proyectos que coinciden con "${ref}": ${parciales.map((p) => p.name).join(', ')}. Indicá cuál.`
                : `No encontré el proyecto "${ref}". Proyectos disponibles: ${todos.map((p) => p.name).join(', ') || '(ninguno)'}.`
            )
          }
          return elegido as { id: string; name: string; slug: string }
        }

        async function informeDe(proyectoRef: string, informeRef: string) {
          const proyecto = await proyectoDe(proyectoRef)
          const { data, error } = await supabase.from('reports').select('*').eq('project_id', proyecto.id).eq('slug', informeRef).maybeSingle()
          if (error) throw new Error(error.message)
          if (!data) {
            const { data: otros } = await supabase.from('reports').select('slug').eq('project_id', proyecto.id).order('period_year').order('period_month')
            throw new Error(
              `No encontré el informe "${informeRef}" en ${proyecto.name} (o no tenés permiso para editarlo). Informes: ${(otros ?? []).map((r: any) => r.slug).join(', ') || '(ninguno)'}.`
            )
          }
          return { proyecto, informe: data as any }
        }

        async function versionDe(reportId: string): Promise<number> {
          const { data } = await supabase.from('reports').select('version').eq('id', reportId).maybeSingle()
          return (data as any)?.version ?? 0
        }

        const urlBorrador = (proyectoSlug: string, informeSlug: string) => `${SITE_URL}/proyecto/${proyectoSlug}/informes/${informeSlug}?ver=borrador`
        const urlLector = (proyectoSlug: string, informeSlug: string) => `${SITE_URL}/proyecto/${proyectoSlug}/informes/${informeSlug}`

        const resumirInforme = (r: any, proyectoSlug: string) => ({
          slug: r.slug,
          titulo_es: r.title_es,
          titulo_pt: r.title_pt || undefined,
          anio: r.period_year,
          mes: r.period_month,
          estado: r.status,
          version_borrador: r.version,
          publicado_el: r.published_at,
          demo: r.theme?.demo === true ? true : undefined,
          actualizado: r.updated_at,
          vista_previa_borrador: urlBorrador(proyectoSlug, r.slug),
        })

        // ---------- Guía ----------

        server.registerTool(
          'get_authoring_guide',
          {
            description:
              'Guía completa para armar informes: reglas de contenido (no inventar datos), tipos de bloque con sus campos, bloque de código libre (HTML/CSS/JS en marco aislado, Chart.js) y flujo recomendado. LEELA antes de crear o editar un informe.',
            inputSchema: z.object({}),
            annotations: { readOnlyHint: true },
          },
          async () => texto(GUIA)
        )

        // ---------- Consulta ----------

        server.registerTool(
          'listar_proyectos',
          {
            description: 'Lista los proyectos a los que el usuario tiene acceso y si puede preparar informes en cada uno.',
            inputSchema: z.object({}),
            annotations: { readOnlyHint: true },
          },
          async () => {
            const lista = await proyectos()
            const out = []
            for (const p of lista) {
              const { data } = await supabase.rpc('can_edit_reports', { p_id: p.id })
              out.push({ nombre: p.name, slug: p.slug, puede_editar_informes: data === true })
            }
            return texto(out)
          }
        )

        server.registerTool(
          'listar_informes',
          {
            description: 'Lista los informes (borradores y publicados) de un proyecto, ordenados por mes. Opcionalmente de un solo año.',
            inputSchema: z.object({
              proyecto: z.string().describe('Nombre o slug del proyecto, ej. "Oxford"'),
              anio: z.number().int().min(2000).max(2100).optional(),
            }),
            annotations: { readOnlyHint: true },
          },
          async ({ proyecto, anio }) => {
            const p = await proyectoDe(proyecto)
            let q = supabase.from('reports').select('*').eq('project_id', p.id).order('period_year', { ascending: false }).order('period_month', { ascending: false })
            if (anio) q = q.eq('period_year', anio)
            const { data, error } = await q
            if (error) throw new Error(error.message)
            return texto({ proyecto: p.name, cantidad: data?.length ?? 0, informes: (data ?? []).map((r: any) => resumirInforme(r, p.slug)) })
          }
        )

        server.registerTool(
          'ver_informe',
          {
            description:
              'Devuelve un informe completo en su estado de borrador: datos generales, todos los bloques con su contenido, versión actual (para guardar sin pisar cambios) y enlace de vista previa para que la persona lo revise.',
            inputSchema: z.object({ proyecto: z.string(), informe: z.string().describe('Slug del informe, ej. "2026-12"') }),
            annotations: { readOnlyHint: true },
          },
          async ({ proyecto, informe }) => {
            const { proyecto: p, informe: r } = await informeDe(proyecto, informe)
            const { data: bloques, error } = await supabase.from('report_blocks').select('key, parent_key, slot, sort_order, type, content, hidden').eq('report_id', r.id).order('sort_order')
            if (error) throw new Error(error.message)
            return texto({
              ...resumirInforme(r, p.slug),
              subtitulo: { es: r.subtitle_es, pt: r.subtitle_pt },
              resumen: { es: r.summary_es, pt: r.summary_pt },
              autor: r.author_name,
              acento: r.theme?.accent,
              portada_asset_id: r.cover_asset_id,
              enlace_lector: urlLector(p.slug, r.slug),
              bloques: (bloques ?? []).map((b: any) => ({ key: b.key, tipo: b.type, padre: b.parent_key, slot: b.slot, orden: b.sort_order, oculto: b.hidden || undefined, es: b.content?.es, pt: b.content?.pt, data: b.content?.data })),
            })
          }
        )

        server.registerTool(
          'historial_informe',
          {
            description: 'Versiones publicadas y actividad reciente de un informe (quién cambió el estado y cuándo).',
            inputSchema: z.object({ proyecto: z.string(), informe: z.string() }),
            annotations: { readOnlyHint: true },
          },
          async ({ proyecto, informe }) => {
            const { informe: r } = await informeDe(proyecto, informe)
            const { data: versiones } = await supabase.from('report_versions').select('version_no, note, is_current, published_at').eq('report_id', r.id).order('version_no', { ascending: false }).limit(20)
            const { data: actividad } = await supabase.from('report_activity').select('action, detail, created_at').eq('report_id', r.id).order('created_at', { ascending: false }).limit(30)
            return texto({ versiones_publicadas: versiones ?? [], actividad: actividad ?? [] })
          }
        )

        // ---------- Escritura de borradores ----------

        const COLOR = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color en formato #RRGGBB')

        server.registerTool(
          'crear_informe',
          {
            description:
              'Crea un informe nuevo en estado BORRADOR, vacío. Después cargá los bloques con guardar_bloques. El informe cubre un mes (anio y mes).',
            inputSchema: z.object({
              proyecto: z.string(),
              titulo_es: z.string().min(1).max(160),
              titulo_pt: z.string().max(160).optional(),
              subtitulo_es: z.string().max(300).optional(),
              subtitulo_pt: z.string().max(300).optional(),
              resumen_es: z.string().max(4000).optional().describe('Resumen ejecutivo'),
              resumen_pt: z.string().max(4000).optional(),
              anio: z.number().int().min(2000).max(2100),
              mes: z.number().int().min(1).max(12),
              autor: z.string().max(120).optional(),
              acento: COLOR.optional().describe('Color de acento del informe; si no, usa el del proyecto/marca'),
              slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,60}$/).optional().describe('Por defecto AAAA-MM'),
            }),
          },
          async (a) => {
            const p = await proyectoDe(a.proyecto)
            const slug = a.slug ?? `${a.anio}-${String(a.mes).padStart(2, '0')}`
            const { data, error } = await supabase
              .from('reports')
              .insert({
                project_id: p.id,
                slug,
                title_es: a.titulo_es,
                title_pt: a.titulo_pt ?? '',
                subtitle_es: a.subtitulo_es ?? null,
                subtitle_pt: a.subtitulo_pt ?? null,
                summary_es: a.resumen_es ?? null,
                summary_pt: a.resumen_pt ?? null,
                period_year: a.anio,
                period_month: a.mes,
                author_name: a.autor ?? null,
                theme: a.acento ? { accent: a.acento } : {},
              })
              .select('*')
              .single()
            if (error) {
              throw new Error(error.code === '23505' ? `Ya existe un informe con el slug "${slug}" en ${p.name}. Usá ver_informe para editarlo o elegí otro slug.` : error.message)
            }
            return texto({ creado: true, ...resumirInforme(data, p.slug), siguiente_paso: 'Cargá las secciones con guardar_bloques y pasale a la persona el enlace vista_previa_borrador.' })
          }
        )

        server.registerTool(
          'actualizar_informe',
          {
            description:
              'Cambia datos generales de un informe (títulos, resumen, mes, autor, color) o su estado entre borrador, en_revision y archivado. No puede publicar.',
            inputSchema: z.object({
              proyecto: z.string(),
              informe: z.string(),
              titulo_es: z.string().min(1).max(160).optional(),
              titulo_pt: z.string().max(160).optional(),
              subtitulo_es: z.string().max(300).optional(),
              subtitulo_pt: z.string().max(300).optional(),
              resumen_es: z.string().max(4000).optional(),
              resumen_pt: z.string().max(4000).optional(),
              anio: z.number().int().min(2000).max(2100).optional(),
              mes: z.number().int().min(1).max(12).optional(),
              autor: z.string().max(120).optional(),
              acento: COLOR.optional(),
              portada_asset_id: z.string().uuid().optional(),
              estado: z.enum(['borrador', 'en_revision', 'archivado']).optional(),
            }),
          },
          async (a) => {
            const { informe: r } = await informeDe(a.proyecto, a.informe)
            const o: Record<string, unknown> = {}
            if (a.titulo_es !== undefined) o.title_es = a.titulo_es
            if (a.titulo_pt !== undefined) o.title_pt = a.titulo_pt
            if (a.subtitulo_es !== undefined) o.subtitle_es = a.subtitulo_es
            if (a.subtitulo_pt !== undefined) o.subtitle_pt = a.subtitulo_pt
            if (a.resumen_es !== undefined) o.summary_es = a.resumen_es
            if (a.resumen_pt !== undefined) o.summary_pt = a.resumen_pt
            if (a.anio !== undefined) o.period_year = a.anio
            if (a.mes !== undefined) o.period_month = a.mes
            if (a.autor !== undefined) o.author_name = a.autor
            if (a.acento !== undefined) o.theme = { ...(r.theme ?? {}), accent: a.acento }
            if (a.portada_asset_id !== undefined) o.cover_asset_id = a.portada_asset_id
            if (a.estado !== undefined) {
              if (r.status === 'publicado') throw new Error('Este informe está publicado: cambiar su estado se hace desde la web.')
              o.status = a.estado
            }
            if (!Object.keys(o).length) throw new Error('No indicaste ningún campo para cambiar.')
            const { error } = await supabase.from('reports').update(o).eq('id', r.id)
            if (error) throw new Error(error.message)
            return texto({ actualizado: Object.keys(o) })
          }
        )

        const BLOQUE = z.object({
          key: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, 'Solo minúsculas, números, guiones y guion bajo'),
          tipo: z.string().regex(/^[a-z][a-z0-9_]*$/).describe('section, text, callout, image, gallery, compare, video, pdf, button, status, kpi, timeline, columns, separator, code'),
          padre: z.string().nullable().optional().describe('key del bloque contenedor (una sección o columns); omitir o null = primer nivel'),
          slot: z.string().max(20).nullable().optional().describe('Columna dentro de un bloque columns: "0", "1"'),
          orden: z.number().int().optional().describe('Menor = primero. Si se omite en un bloque nuevo, va al final.'),
          oculto: z.boolean().optional(),
          es: z.record(z.string(), z.unknown()).optional(),
          pt: z.record(z.string(), z.unknown()).optional(),
          data: z.record(z.string(), z.unknown()).optional(),
        })

        server.registerTool(
          'guardar_bloques',
          {
            description:
              'Crea o actualiza bloques de un informe en borrador (hasta 40 por llamada). Si la key ya existe, se actualiza; lo que mandes en es/pt/data reemplaza esa parte y lo omitido queda igual. Pasá version_esperada (de ver_informe) para no pisar cambios hechos en la web mientras tanto. Antes de usarla leé get_authoring_guide.',
            inputSchema: z.object({
              proyecto: z.string(),
              informe: z.string(),
              version_esperada: z.number().int().optional(),
              bloques: z.array(BLOQUE).min(1).max(40),
            }),
          },
          async ({ proyecto, informe, version_esperada, bloques }) => {
            const { proyecto: p, informe: r } = await informeDe(proyecto, informe)
            if (r.status === 'archivado') throw new Error('El informe está archivado.')
            if (version_esperada !== undefined && version_esperada !== r.version) {
              throw new Error(`El borrador cambió desde que lo leíste (versión ${r.version}, esperabas ${version_esperada}). Volvé a leerlo con ver_informe antes de guardar.`)
            }

            const keys = bloques.map((b) => b.key)
            if (new Set(keys).size !== keys.length) throw new Error('Hay keys repetidas en la misma llamada.')

            const { data: existentes, error: e1 } = await supabase.from('report_blocks').select('key, content, sort_order, parent_key, slot, hidden').eq('report_id', r.id)
            if (e1) throw new Error(e1.message)
            const porKey = new Map((existentes ?? []).map((b: any) => [b.key, b]))
            const todasLasKeys = new Set([...porKey.keys(), ...keys])
            let siguienteOrden = Math.max(0, ...(existentes ?? []).map((b: any) => b.sort_order)) + 10

            const avisos: string[] = []
            const idsUsados = new Set<string>()
            const filas = bloques.map((b) => {
              if (b.padre && !todasLasKeys.has(b.padre)) throw new Error(`El bloque "${b.key}" apunta a un padre que no existe: "${b.padre}". Creá primero el padre (puede ir en la misma llamada).`)
              if (b.padre === b.key) throw new Error(`El bloque "${b.key}" no puede ser su propio padre.`)
              const previo: any = porKey.get(b.key)
              const content: Record<string, unknown> = { ...(previo?.content ?? {}) }
              if (b.es !== undefined) content.es = b.es
              if (b.pt !== undefined) content.pt = b.pt
              if (b.data !== undefined) content.data = b.data
              if (JSON.stringify(content).length > MAX_BLOQUE_BYTES) throw new Error(`El bloque "${b.key}" es demasiado grande (máximo ${Math.round(MAX_BLOQUE_BYTES / 1000)} KB).`)
              if (!TIPOS_CONOCIDOS.includes(b.tipo)) avisos.push(`"${b.key}": tipo "${b.tipo}" no es de los conocidos (${TIPOS_CONOCIDOS.join(', ')}); el lector lo muestra como aviso.`)
              const d: any = content.data
              if ((b.tipo === 'section' || b.tipo === 'status') && d?.state && !ESTADOS_SECCION.includes(d.state)) avisos.push(`"${b.key}": estado "${d.state}" no válido (${ESTADOS_SECCION.join(', ')}).`)
              if (b.tipo === 'code') {
                const libs: unknown[] = Array.isArray(d?.libs) ? d.libs : []
                const malas = libs.filter((l) => !LIBS_PERMITIDAS.includes(String(l)))
                if (malas.length) throw new Error(`"${b.key}": librerías no permitidas: ${malas.join(', ')}. Permitidas: ${LIBS_PERMITIDAS.join(', ')}.`)
                if (!d?.html && !d?.js) avisos.push(`"${b.key}": el bloque de código no tiene html ni js.`)
                for (const w of advertenciasDeCodigo(d)) avisos.push(`"${b.key}": ${w}`)
              }
              for (const id of idsDeArchivos(d)) idsUsados.add(id)
              return {
                report_id: r.id,
                key: b.key,
                parent_key: b.padre === undefined ? (previo?.parent_key ?? null) : b.padre,
                slot: b.slot === undefined ? (previo?.slot ?? null) : b.slot,
                sort_order: b.orden ?? previo?.sort_order ?? (siguienteOrden += 10),
                type: b.tipo,
                content,
                hidden: b.oculto ?? previo?.hidden ?? false,
              }
            })

            if (idsUsados.size) {
              const { data: encontrados } = await supabase.from('report_assets').select('id').eq('project_id', p.id).in('id', [...idsUsados])
              const ok = new Set((encontrados ?? []).map((a: any) => a.id))
              const faltan = [...idsUsados].filter((id) => !ok.has(id))
              if (faltan.length) throw new Error(`Estos archivos no existen en el proyecto: ${faltan.join(', ')}. Revisá los ids con listar_archivos.`)
            }

            const { error } = await supabase.from('report_blocks').upsert(filas, { onConflict: 'report_id,key' })
            if (error) throw new Error(error.message)
            return texto({
              guardados: filas.length,
              version_borrador: await versionDe(r.id),
              advertencias: avisos.length ? avisos : undefined,
              vista_previa_borrador: urlBorrador(p.slug, r.slug),
            })
          }
        )

        server.registerTool(
          'mover_bloques',
          {
            description: 'Cambia el orden, el contenedor o la columna de bloques existentes sin tocar su contenido.',
            inputSchema: z.object({
              proyecto: z.string(),
              informe: z.string(),
              movimientos: z
                .array(
                  z.object({
                    key: z.string(),
                    orden: z.number().int().optional(),
                    padre: z.string().nullable().optional(),
                    slot: z.string().max(20).nullable().optional(),
                  })
                )
                .min(1)
                .max(80),
            }),
          },
          async ({ proyecto, informe, movimientos }) => {
            const { informe: r } = await informeDe(proyecto, informe)
            for (const m of movimientos) {
              const o: Record<string, unknown> = {}
              if (m.orden !== undefined) o.sort_order = m.orden
              if (m.padre !== undefined) o.parent_key = m.padre
              if (m.slot !== undefined) o.slot = m.slot
              if (!Object.keys(o).length) continue
              if (m.padre === m.key) throw new Error(`El bloque "${m.key}" no puede ser su propio padre.`)
              const { data, error } = await supabase.from('report_blocks').update(o).eq('report_id', r.id).eq('key', m.key).select('key')
              if (error) throw new Error(error.message)
              if (!data?.length) throw new Error(`No encontré el bloque "${m.key}".`)
            }
            return texto({ movidos: movimientos.length, version_borrador: await versionDe(r.id) })
          }
        )

        server.registerTool(
          'borrar_bloques',
          {
            description: 'Borra bloques de un informe en borrador. Por defecto borra también todo lo que contienen (por ejemplo, una sección con sus bloques). No se puede deshacer.',
            inputSchema: z.object({
              proyecto: z.string(),
              informe: z.string(),
              keys: z.array(z.string()).min(1).max(100),
              con_hijos: z.boolean().default(true),
            }),
            annotations: { destructiveHint: true },
          },
          async ({ proyecto, informe, keys, con_hijos }) => {
            const { informe: r } = await informeDe(proyecto, informe)
            const { data: todos, error: e1 } = await supabase.from('report_blocks').select('key, parent_key').eq('report_id', r.id)
            if (e1) throw new Error(e1.message)
            const borrar = new Set(keys)
            if (con_hijos) {
              let crecio = true
              while (crecio) {
                crecio = false
                for (const b of todos ?? []) {
                  if ((b as any).parent_key && borrar.has((b as any).parent_key) && !borrar.has((b as any).key)) {
                    borrar.add((b as any).key)
                    crecio = true
                  }
                }
              }
            }
            const { data, error } = await supabase.from('report_blocks').delete().eq('report_id', r.id).in('key', [...borrar]).select('key')
            if (error) throw new Error(error.message)
            return texto({ borrados: (data ?? []).map((b: any) => b.key), version_borrador: await versionDe(r.id) })
          }
        )

        // ---------- Archivos ----------

        server.registerTool(
          'listar_archivos',
          {
            description: 'Lista los archivos y enlaces cargados en un proyecto (fotos, PDF, videos) con su id, para usarlos en los bloques.',
            inputSchema: z.object({ proyecto: z.string(), tipo: z.enum(['image', 'pdf', 'video', 'file', 'link']).optional() }),
            annotations: { readOnlyHint: true },
          },
          async ({ proyecto, tipo }) => {
            const p = await proyectoDe(proyecto)
            let q = supabase.from('report_assets').select('id, kind, file_name, mime_type, size_bytes, width, height, alt_es, alt_pt, external_url, created_at').eq('project_id', p.id).order('created_at', { ascending: false }).limit(200)
            if (tipo) q = q.eq('kind', tipo)
            const { data, error } = await q
            if (error) throw new Error(error.message)
            return texto({ proyecto: p.name, cantidad: data?.length ?? 0, archivos: data ?? [] })
          }
        )

        server.registerTool(
          'agregar_enlace',
          {
            description: 'Guarda un enlace externo (YouTube, Vimeo, Google Drive, Instagram…) para usarlo en un bloque de video o botón. No ocupa almacenamiento.',
            inputSchema: z.object({ proyecto: z.string(), url: z.string().url().describe('Enlace https'), nombre: z.string().max(160).optional() }),
          },
          async ({ proyecto, url, nombre }) => {
            const p = await proyectoDe(proyecto)
            let u: URL
            try {
              u = new URL(url)
            } catch {
              throw new Error('El enlace no es válido.')
            }
            if (u.protocol !== 'https:') throw new Error('Solo se aceptan enlaces https.')
            const host = u.hostname.replace(/^www\./, '')
            const esVideo = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com)$/.test(host) || host === 'drive.google.com'
            const { data, error } = await supabase
              .from('report_assets')
              .insert({ project_id: p.id, kind: esVideo ? 'video' : 'link', external_url: u.toString(), file_name: nombre ?? host })
              .select('id, kind, file_name, external_url')
              .single()
            if (error) throw new Error(error.message)
            return texto({ creado: data })
          }
        )

        server.registerTool(
          'subir_imagen',
          {
            description:
              'Sube una imagen chica (PNG, JPG o WebP, hasta 4 MB) en base64 al proyecto. Para fotos pesadas, PDF o videos, la persona los sube desde la web y te pasa el id.',
            inputSchema: z.object({
              proyecto: z.string(),
              nombre: z.string().min(1).max(120).describe('Nombre del archivo, ej. portada.png'),
              mime: z.enum(['image/png', 'image/jpeg', 'image/webp']),
              base64: z.string().min(20),
              alt_es: z.string().max(300).optional(),
              alt_pt: z.string().max(300).optional(),
            }),
          },
          async ({ proyecto, nombre, mime, base64, alt_es, alt_pt }) => {
            const p = await proyectoDe(proyecto)
            const limpio = base64.replace(/^data:[^,]+,/, '').replace(/\s+/g, '')
            let bytes: Uint8Array
            try {
              bytes = Uint8Array.from(atob(limpio), (c) => c.charCodeAt(0))
            } catch {
              throw new Error('El base64 no es válido.')
            }
            if (bytes.length > MAX_IMAGEN_BYTES) throw new Error('La imagen pesa más de 4 MB: subila desde la web.')
            const firma = (...b: number[]) => b.every((v, i) => bytes[i] === v)
            const coincide = mime === 'image/png' ? firma(0x89, 0x50, 0x4e, 0x47) : mime === 'image/jpeg' ? firma(0xff, 0xd8, 0xff) : firma(0x52, 0x49, 0x46, 0x46)
            if (!coincide) throw new Error('El contenido no coincide con el tipo de imagen indicado.')
            const id = crypto.randomUUID()
            const ext = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'webp'
            const base = slugificar(nombre.replace(/\.[a-z0-9]+$/i, '')) || 'imagen'
            const path = `${p.id}/${id}/${base}.${ext}`
            const up = await supabase.storage.from('report-media').upload(path, bytes, { contentType: mime, upsert: false })
            if (up.error) throw new Error(up.error.message)
            const { data, error } = await supabase
              .from('report_assets')
              .insert({ id, project_id: p.id, kind: 'image', storage_path: path, file_name: nombre, mime_type: mime, size_bytes: bytes.length, alt_es: alt_es ?? null, alt_pt: alt_pt ?? null })
              .select('id, kind, file_name, size_bytes')
              .single()
            if (error) {
              await supabase.storage.from('report-media').remove([path])
              throw new Error(error.message)
            }
            return texto({ creado: data })
          }
        )

        server.registerTool(
          'subir_archivo',
          {
            description:
              'Sube al proyecto una foto, un video (MP4 o WebM) o un PDF que la persona adjuntó en el chat, de hasta 50 MB. Devuelve el id para usar en asset_ids de una novedad o en los bloques de un informe.',
            inputSchema: z.object({
              proyecto: z.string(),
              archivo: z
                .object({
                  download_url: z.string(),
                  file_id: z.string(),
                  mime_type: z.string().optional(),
                  file_name: z.string().optional(),
                })
                .describe('El archivo adjunto en el chat.'),
              alt_es: z.string().max(300).optional(),
              alt_pt: z.string().max(300).optional(),
            }),
            // Le indica a ChatGPT que este campo recibe un adjunto y que tiene que pasar un enlace de descarga.
            _meta: { 'openai/fileParams': ['archivo'] },
          },
          async ({ proyecto, archivo, alt_es, alt_pt }) => {
            const p = await proyectoDe(proyecto)
            const bytes = await descargar(archivo.download_url)
            const tipo = detectarTipo(bytes)
            if (!tipo) throw new Error('Ese formato no se puede mostrar en la web. Sirven JPG, PNG, WebP, GIF, AVIF, PDF, MP4 y WebM (las fotos HEIC y los videos MOV hay que convertirlos).')
            const id = crypto.randomUUID()
            const nombre = (archivo.file_name ?? `adjunto.${tipo.ext}`).slice(0, 120)
            const base = slugificar(nombre.replace(/\.[a-z0-9]+$/i, '')) || 'adjunto'
            const path = `${p.id}/${id}/${base}.${tipo.ext}`
            const up = await supabase.storage.from('report-media').upload(path, bytes, { contentType: tipo.mime, upsert: false })
            if (up.error) throw new Error(up.error.message)
            const { data, error } = await supabase
              .from('report_assets')
              .insert({ id, project_id: p.id, kind: tipo.kind, storage_path: path, file_name: nombre, mime_type: tipo.mime, size_bytes: bytes.length, alt_es: alt_es ?? null, alt_pt: alt_pt ?? null })
              .select('id, kind, file_name, size_bytes')
              .single()
            if (error) {
              await supabase.storage.from('report-media').remove([path])
              throw new Error(error.message)
            }
            return texto({ creado: data })
          }
        )

        server.registerTool(
          'actualizar_archivo',
          {
            description: 'Cambia el texto alternativo (descripción para accesibilidad) de una imagen, en español y portugués.',
            inputSchema: z.object({ id: z.string().uuid(), alt_es: z.string().max(300).optional(), alt_pt: z.string().max(300).optional() }),
          },
          async ({ id, alt_es, alt_pt }) => {
            const o: Record<string, unknown> = {}
            if (alt_es !== undefined) o.alt_es = alt_es || null
            if (alt_pt !== undefined) o.alt_pt = alt_pt || null
            if (!Object.keys(o).length) throw new Error('No indicaste ningún campo para cambiar.')
            const { data, error } = await supabase.from('report_assets').update(o).eq('id', id).select('id')
            if (error) throw new Error(error.message)
            if (!data?.length) throw new Error('No encontré ese archivo (o no tenés permiso).')
            return texto({ actualizado: id })
          }
        )

        // ---------- Muro de novedades (la base solo se lo permite al Owner) ----------

        const camposNovedad = {
          fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('AAAA-MM-DD. Si se omite al cargar, es hoy (Argentina).'),
          categoria: z.enum(CATEGORIAS_NOVEDAD).optional(),
          detalle: z.string().max(5000).optional(),
          enlace: z.string().max(2000).regex(/^https?:\/\//i).optional(),
          metrica: z
            .object({ nombre: z.string().max(80), antes: z.number().optional(), despues: z.number().optional() })
            .optional()
            .describe('Un número que cambió, ej. {nombre:"seguidores", antes:12400, despues:12950}. Solo cifras que la persona te dio.'),
          va_al_informe: z.boolean().optional().describe('false = nota interna. Por defecto true.'),
          asset_ids: z.array(z.string().uuid()).max(20).optional().describe('Fotos, videos o PDF ya subidos al proyecto (subir_archivo o listar_archivos).'),
        }

        function filaNovedad(a: any): Record<string, unknown> {
          const fila: Record<string, unknown> = {}
          if (a.titulo !== undefined) fila.title = a.titulo
          if (a.fecha !== undefined) fila.entry_date = a.fecha
          if (a.categoria !== undefined) fila.category = a.categoria
          if (a.detalle !== undefined) fila.body = a.detalle || null
          if (a.enlace !== undefined) fila.link_url = a.enlace
          if (a.metrica !== undefined) {
            fila.metric_label = a.metrica.nombre || null
            fila.metric_before = a.metrica.antes ?? null
            fila.metric_after = a.metrica.despues ?? null
          }
          if (a.va_al_informe !== undefined) fila.in_report = a.va_al_informe
          if (a.asset_ids !== undefined) fila.asset_ids = a.asset_ids
          return fila
        }

        async function revisarFotos(projectId: string, ids?: string[]) {
          if (!ids?.length) return
          const { data } = await supabase.from('report_assets').select('id').eq('project_id', projectId).in('id', ids)
          const ok = new Set((data ?? []).map((a: any) => a.id))
          const faltan = ids.filter((id) => !ok.has(id.toLowerCase()))
          if (faltan.length) throw new Error(`Estos archivos no existen en el proyecto: ${faltan.join(', ')}. Revisá los ids con listar_archivos.`)
        }

        const resumirNovedad = (n: any) => ({
          id: n.id,
          fecha: n.entry_date,
          categoria: n.category,
          titulo: n.title,
          detalle: n.body ?? undefined,
          enlace: n.link_url ?? undefined,
          metrica: n.metric_label || n.metric_before !== null || n.metric_after !== null ? { nombre: n.metric_label ?? undefined, antes: n.metric_before ?? undefined, despues: n.metric_after ?? undefined } : undefined,
          va_al_informe: n.in_report,
          asset_ids: n.asset_ids?.length ? n.asset_ids : undefined,
        })

        server.registerTool(
          'cargar_novedad',
          {
            description:
              'Anota una novedad en el muro del proyecto (cambios en la web, seguidores, pauta, contenido, creadores, reuniones…). El título es una frase corta. No inventes datos que la persona no dio.',
            inputSchema: z.object({ proyecto: z.string(), titulo: z.string().min(1).max(200), ...camposNovedad }),
          },
          async (a) => {
            const p = await proyectoDe(a.proyecto)
            await revisarFotos(p.id, a.asset_ids)
            const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date())
            const { data, error } = await supabase
              .from('news_entries')
              .insert({ entry_date: hoy, ...filaNovedad(a), project_id: p.id })
              .select('*')
              .single()
            if (error) throw new Error(error.message)
            return texto({ cargada: resumirNovedad(data), ver_en: `${SITE_URL}/proyecto/${p.slug}/novedades` })
          }
        )

        server.registerTool(
          'listar_novedades',
          {
            description: 'Lista las novedades del muro de un proyecto, de la más nueva a la más vieja. Usala antes de armar el informe de un mes.',
            inputSchema: z.object({
              proyecto: z.string(),
              anio: z.number().int().min(2020).max(2100).optional(),
              mes: z.number().int().min(1).max(12).optional().describe('Requiere anio.'),
              categoria: z.enum(CATEGORIAS_NOVEDAD).optional(),
              solo_para_informe: z.boolean().optional(),
            }),
          },
          async ({ proyecto, anio, mes, categoria, solo_para_informe }) => {
            const p = await proyectoDe(proyecto)
            let q = supabase.from('news_entries').select('*').eq('project_id', p.id).order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(200)
            if (mes && !anio) throw new Error('Para filtrar por mes indicá también el año.')
            if (anio) {
              const desde = new Date(Date.UTC(anio, mes ? mes - 1 : 0, 1))
              const hasta = new Date(Date.UTC(anio, mes ? mes : 12, 1))
              q = q.gte('entry_date', desde.toISOString().slice(0, 10)).lt('entry_date', hasta.toISOString().slice(0, 10))
            }
            if (categoria) q = q.eq('category', categoria)
            if (solo_para_informe) q = q.eq('in_report', true)
            const { data, error } = await q
            if (error) throw new Error(error.message)
            return texto({ novedades: (data ?? []).map(resumirNovedad) })
          }
        )

        server.registerTool(
          'actualizar_novedad',
          {
            description: 'Corrige una novedad ya cargada (id de listar_novedades). Solo cambia los campos que mandes; metrica y asset_ids se reemplazan completos. Para borrarla, la persona lo hace desde la web.',
            inputSchema: z.object({ id: z.string().uuid(), titulo: z.string().min(1).max(200).optional(), ...camposNovedad }),
          },
          async (a) => {
            const fila = filaNovedad(a)
            if (!Object.keys(fila).length) throw new Error('No indicaste ningún campo para cambiar.')
            const { data: actual } = await supabase.from('news_entries').select('project_id').eq('id', a.id).maybeSingle()
            if (!actual) throw new Error('No encontré esa novedad (o no tenés permiso).')
            await revisarFotos((actual as any).project_id, a.asset_ids)
            const { data, error } = await supabase.from('news_entries').update(fila).eq('id', a.id).select('*').single()
            if (error) throw new Error(error.message)
            return texto({ actualizada: resumirNovedad(data) })
          }
        )

        return server
      })

      return handler.fetch(req)
    }
  )
)
