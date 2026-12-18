import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { AssetInfo, ReportMeta, ReportSnapshot } from '../types/reports'

export interface ShareLink {
  id: string
  project_id: string
  report_id: string | null
  token: string
  label: string
  created_at: string
  revoked_at: string | null
  open_count: number
  last_opened_at: string | null
}

// Código aleatorio de 256 bits en base64url (43 caracteres). Solo se guarda en la base; quien lo tiene, puede ver.
export function newShareToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function shareUrl(token: string, reportSlug?: string): string {
  const base = `${window.location.origin}${(import.meta.env.VITE_BASE_PATH ?? '/').replace(/\/$/, '')}`
  return `${base}/compartido/${token}${reportSlug ? `/${reportSlug}` : ''}`
}

// ---------- Owner: administrar enlaces (RLS: solo el Owner puede leer y escribir la tabla) ----------

export function useShareLinks(projectId: string | undefined) {
  return useQuery({
    queryKey: ['share-links', projectId],
    enabled: !!projectId,
    queryFn: async (): Promise<ShareLink[]> => {
      const { data, error } = await supabase
        .from('report_share_links')
        .select('id, project_id, report_id, token, label, created_at, revoked_at, open_count, last_opened_at')
        .eq('project_id', projectId!)
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as ShareLink[]
    },
  })
}

export function useCreateShareLink(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { reportId: string | null; label: string }) => {
      const { error } = await supabase.from('report_share_links').insert({
        project_id: projectId,
        report_id: input.reportId,
        label: input.label.trim(),
        token: newShareToken(),
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['share-links', projectId] }),
  })
}

export function useRevokeShareLink(projectId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('report_share_links').update({ revoked_at: new Date().toISOString() }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['share-links', projectId] }),
  })
}

// ---------- Vista pública: sin sesión, todo pasa por la función "share" ----------

export interface SharedPayload {
  scope: 'report' | 'library'
  project: {
    name: string
    name_pt: string | null
    slug: string
    client: { name: string; logo_url: string | null; logo_url_negative: string | null; brand_color: string | null } | null
  }
  reports: { id: string; slug: string; published_at: string | null; meta: ReportMeta }[]
  report: { slug: string; published_at: string | null; snapshot: ReportSnapshot; assets: Record<string, AssetInfo> } | null
}

export function useSharedReport(token: string | undefined, reportSlug: string | undefined) {
  return useQuery({
    queryKey: ['shared', token, reportSlug ?? null],
    enabled: !!token,
    retry: false,
    staleTime: 20 * 60 * 1000,
    queryFn: async (): Promise<SharedPayload | null> => {
      const params = new URLSearchParams({ t: token! })
      if (reportSlug) params.set('r', reportSlug)
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/share?${params}`, {
        headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
      })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`share ${res.status}`)
      return (await res.json()) as SharedPayload
    },
  })
}
