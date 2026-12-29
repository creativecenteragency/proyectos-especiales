// Descarga y validación de los adjuntos que ChatGPT pasa a subir_archivo. Sin dependencias, para poder probarlo aparte.

export const MAX_ARCHIVO_BYTES = 50 * 1024 * 1024 // límite del depósito report-media

export interface TipoArchivo {
  mime: string
  ext: string
  kind: 'image' | 'video' | 'pdf'
}

// El tipo sale del contenido, no de lo que declare quien llama.
export function detectarTipo(b: Uint8Array): TipoArchivo | null {
  const firma = (desde: number, ...v: number[]) => v.every((x, i) => b[desde + i] === x)
  const texto = (desde: number, largo: number) => String.fromCharCode(...b.subarray(desde, desde + largo))
  if (firma(0, 0x89, 0x50, 0x4e, 0x47)) return { mime: 'image/png', ext: 'png', kind: 'image' }
  if (firma(0, 0xff, 0xd8, 0xff)) return { mime: 'image/jpeg', ext: 'jpg', kind: 'image' }
  if (texto(0, 4) === 'GIF8') return { mime: 'image/gif', ext: 'gif', kind: 'image' }
  if (texto(0, 4) === 'RIFF' && texto(8, 4) === 'WEBP') return { mime: 'image/webp', ext: 'webp', kind: 'image' }
  if (texto(0, 5) === '%PDF-') return { mime: 'application/pdf', ext: 'pdf', kind: 'pdf' }
  if (firma(0, 0x1a, 0x45, 0xdf, 0xa3)) return { mime: 'video/webm', ext: 'webm', kind: 'video' }
  if (texto(4, 4) === 'ftyp') {
    const marca = texto(8, 4)
    if (marca === 'avif' || marca === 'avis') return { mime: 'image/avif', ext: 'avif', kind: 'image' }
    // HEIC (fotos de iPhone) y MOV no se pueden mostrar en la web.
    if (/^(hei|hev|mif1|msf1|qt)/.test(marca)) return null
    return { mime: 'video/mp4', ext: 'mp4', kind: 'video' }
  }
  return null
}

// El enlace llega desde afuera: solo https hacia un nombre público, nunca una IP ni un host interno.
export function urlPermitida(valor: string): URL {
  let u: URL
  try {
    u = new URL(valor)
  } catch {
    throw new Error('El enlace del archivo no es válido.')
  }
  const host = u.hostname.toLowerCase().replace(/\.$/, '')
  const interno = !host.includes('.') || /^[\d.]+$/.test(host) || host.startsWith('[') || /\.(localhost|local|internal|lan|home|arpa)$/.test(host)
  if (u.protocol !== 'https:' || u.port || u.username || u.password || interno) throw new Error('El enlace del archivo no está permitido.')
  return u
}

export async function descargar(valor: string, pedir: typeof fetch = fetch): Promise<Uint8Array> {
  let url = urlPermitida(valor)
  let resp: Response | null = null
  // Las redirecciones se siguen a mano para validar cada destino.
  for (let salto = 0; salto < 4; salto++) {
    const r = await pedir(url, { redirect: 'manual', signal: AbortSignal.timeout(60_000) })
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      url = urlPermitida(new URL(r.headers.get('location')!, url).toString())
      continue
    }
    resp = r
    break
  }
  if (!resp) throw new Error('El enlace del archivo redirige demasiadas veces.')
  if (!resp.ok || !resp.body) throw new Error(`No pude descargar el archivo (respuesta ${resp.status}). Volvé a adjuntarlo.`)
  const demasiado = 'El archivo pesa más de 50 MB: hay que achicarlo.'
  if (Number(resp.headers.get('content-length') ?? 0) > MAX_ARCHIVO_BYTES) throw new Error(demasiado)

  const partes: Uint8Array[] = []
  let total = 0
  const lector = resp.body.getReader()
  for (;;) {
    const { done, value } = await lector.read()
    if (done) break
    total += value.length
    if (total > MAX_ARCHIVO_BYTES) {
      await lector.cancel()
      throw new Error(demasiado)
    }
    partes.push(value)
  }
  const todo = new Uint8Array(total)
  let pos = 0
  for (const p of partes) {
    todo.set(p, pos)
    pos += p.length
  }
  return todo
}
