import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { uploadReportAsset, useProjectAssets, useRefreshAssets } from '../lib/reportAssets'
import { formatNewsMonth, NEWS_CATEGORIES, toValues, type Member, type NewsCategory, type NewsEntry, type NewsValues, type NotifyChoice } from '../lib/news'
import NewsForm from '../components/news/NewsForm'
import NewsCard from '../components/news/NewsCard'
import NotifyDialog from '../components/news/NotifyDialog'

export default function NewsWall() {
  const { t, i18n } = useTranslation()
  const { slug } = useParams<{ slug: string }>()
  const { profile, session } = useAuth()
  const queryClient = useQueryClient()
  const isMaster = !!profile?.is_master
  const [category, setCategory] = useState<NewsCategory | ''>('')
  const [month, setMonth] = useState('')
  const [notice, setNotice] = useState<{ id: string; title: string; choice: NotifyChoice } | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)

  const projectQuery = useQuery({
    queryKey: ['news-project', slug],
    enabled: !!slug && !!session,
    queryFn: async () => {
      const { data, error } = await supabase.from('projects').select('id, name, slug').eq('slug', slug!).single()
      if (error) throw error
      return data as { id: string; name: string; slug: string }
    },
  })
  const projectId = projectQuery.data?.id

  const entriesQuery = useQuery({
    queryKey: ['news', projectId],
    enabled: !!projectId && isMaster,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('news_entries')
        .select('*')
        .eq('project_id', projectId!)
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(500)
      if (error) throw error
      return (data ?? []) as NewsEntry[]
    },
  })

  const membersQuery = useQuery({
    queryKey: ['news-members', projectId],
    enabled: !!projectId && isMaster,
    queryFn: async (): Promise<Member[]> => {
      const { data, error } = await supabase.from('project_members').select('user_id, role, profiles(email, full_name)').eq('project_id', projectId!)
      if (error) throw error
      const rows = (data ?? []) as unknown as { user_id: string; role: Member['role']; profiles: { email: string; full_name: string | null } | null }[]
      return rows
        .filter((m) => m.profiles && m.user_id !== session?.user.id)
        .map((m) => ({ id: m.user_id, email: m.profiles!.email, name: m.profiles!.full_name, role: m.role }))
        .sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email))
    },
  })
  const members = membersQuery.data ?? []

  const assets = useProjectAssets(projectId, isMaster)
  const refreshAssets = useRefreshAssets(projectId)
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['news', projectId] })
  const fail = (err: unknown) => alert(t('news.saveError', { error: (err as { message?: string }).message ?? String(err) }))

  const save = useMutation({
    mutationFn: async ({ id, values, files }: { id?: string; values: NewsValues; files: File[]; notify: NotifyChoice | null }) => {
      const uploaded: string[] = []
      const failed: string[] = []
      for (const file of files) {
        const result = await uploadReportAsset(projectId!, file)
        if (result.ok) uploaded.push(result.asset.id)
        else failed.push(result.name)
      }
      const row = { ...values, asset_ids: [...values.asset_ids, ...uploaded] }
      const { data: saved, error } = id
        ? await supabase.from('news_entries').update(row).eq('id', id).select('id').single()
        : await supabase.from('news_entries').insert({ ...row, project_id: projectId }).select('id').single()
      if (error) throw error
      return { failed, id: saved.id as string }
    },
    onSuccess: ({ failed, id }, { values, notify }) => {
      // Se guarda primero; el correo se revisa en una vista previa y se envía aparte.
      if (notify) setNotice({ id, title: values.title, choice: notify })
      setEditing(null)
      invalidate()
      refreshAssets()
      if (failed.length) alert(t('news.fileError', { names: failed.join(', ') }))
    },
    onError: fail,
  })

  const toggleReport = useMutation({
    mutationFn: async (entry: NewsEntry) => {
      const { error } = await supabase.from('news_entries').update({ in_report: !entry.in_report }).eq('id', entry.id)
      if (error) throw error
    },
    onSuccess: invalidate,
    onError: fail,
  })

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('news_entries').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
    onError: fail,
  })

  // Enlaces temporales a los archivos completos que usa alguna novedad (el depósito es privado).
  const used = new Set((entriesQuery.data ?? []).flatMap((e) => e.asset_ids))
  const paths = (assets.data ?? []).filter((a) => used.has(a.id) && a.storage_path).map((a) => a.storage_path!)
  const urlsQuery = useQuery({
    queryKey: ['news-files', projectId, paths],
    enabled: paths.length > 0,
    staleTime: 45 * 60 * 1000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from('report-media').createSignedUrls(paths, 3600)
      if (error) throw error
      return new Map((data ?? []).map((s) => [s.path ?? '', s.signedUrl]))
    },
  })

  if (profile && !isMaster) return <Navigate to={`/proyecto/${slug}`} replace />
  if (projectQuery.error || entriesQuery.error) return <div className="min-h-screen flex items-center justify-center text-brand-red">{t('news.loadError')}</div>
  if (!projectQuery.data || !profile) return <div className="min-h-screen flex items-center justify-center text-brand-gray">{t('common.loading')}</div>

  const allMonths = [...new Set((entriesQuery.data ?? []).map((e) => e.entry_date.slice(0, 7)))]
  const entries = (entriesQuery.data ?? []).filter((e) => (!category || e.category === category) && (!month || e.entry_date.startsWith(month)))
  const months = [...new Set(entries.map((e) => e.entry_date.slice(0, 7)))]
  const filesOf = (entry: NewsEntry) =>
    entry.asset_ids.flatMap((id) => {
      const a = assets.data?.find((x) => x.id === id)
      return a
        ? [{ id, kind: a.kind, name: a.file_name ?? '', size: a.size_bytes, url: (a.storage_path ? urlsQuery.data?.get(a.storage_path) : a.external_url) ?? null, thumbUrl: a.thumbUrl ?? null }]
        : []
    })

  return (
    <div className="min-h-screen bg-brand-cream">
      <header className="bg-brand-carbon text-white">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6">
          <Link to={`/proyecto/${slug}`} className="text-xs text-white/60 hover:text-white">{t('projectDetail.backToProject')}</Link>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-display font-semibold">{t('news.title')}</h1>
            <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded-full bg-white/10">{t('news.adminOnly')}</span>
          </div>
          <p className="text-sm text-white/60">{projectQuery.data.name}</p>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        <NewsForm members={members} saving={save.isPending && !editing} onSave={(values, files, notify) => save.mutateAsync({ values, files, notify }).then(() => true, () => false)} />

        <label className="flex items-center gap-2 text-sm text-brand-gray">
          {t('news.month')}
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-md border border-brand-line bg-white px-3 py-1.5 text-sm text-brand-carbon">
            <option value="">{t('news.allMonths')}</option>
            {allMonths.map((m) => (
              <option key={m} value={m}>{formatNewsMonth(m, i18n.language)}</option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap gap-2" role="group" aria-label={t('news.category')}>
          {(['', ...NEWS_CATEGORIES] as const).map((c) => (
            <button
              key={c || 'all'}
              type="button"
              onClick={() => setCategory(c)}
              aria-pressed={category === c}
              className={`text-xs font-semibold px-3 py-1.5 rounded-full border ${category === c ? 'bg-brand-carbon text-white border-brand-carbon' : 'bg-white text-brand-gray border-brand-line'}`}
            >
              {c ? t(`news.categories.${c}`) : t('news.all')}
            </button>
          ))}
        </div>

        {entriesQuery.isLoading && <p className="text-sm text-brand-gray">{t('common.loading')}</p>}
        {!entriesQuery.isLoading && entries.length === 0 && <p className="text-sm text-brand-gray">{t('news.empty')}</p>}

        {months.map((month) => (
          <section key={month} className="space-y-3">
            <h2 className="text-sm font-display font-semibold text-brand-carbon">{formatNewsMonth(month, i18n.language)}</h2>
            {entries
              .filter((e) => e.entry_date.startsWith(month))
              .map((entry) =>
                editing === entry.id ? (
                  <NewsForm
                    key={entry.id}
                    initial={toValues(entry)}
                    fileNames={Object.fromEntries(filesOf(entry).map((f) => [f.id, f.name]))}
                    members={members}
                    saving={save.isPending}
                    onCancel={() => setEditing(null)}
                    onSave={(values, files, notify) => save.mutateAsync({ id: entry.id, values, files, notify }).then(() => true, () => false)}
                  />
                ) : (
                  <NewsCard
                    key={entry.id}
                    entry={entry}
                    files={filesOf(entry)}
                    onOpenPhoto={setPhotoUrl}
                    onToggleReport={() => toggleReport.mutate(entry)}
                    onNotify={() => setNotice({ id: entry.id, title: entry.title, choice: { userIds: [], lang: 'es' } })}
                    onEdit={() => setEditing(entry.id)}
                    onDelete={() => {
                      if (confirm(t('news.deleteConfirm', { title: entry.title }))) remove.mutate(entry.id)
                    }}
                  />
                ),
              )}
          </section>
        ))}
      </main>

      {notice && (
        <NotifyDialog
          entryId={notice.id}
          title={notice.title}
          members={members}
          initial={notice.choice}
          onClose={(sent) => {
            setNotice(null)
            if (sent) invalidate()
          }}
        />
      )}

      {photoUrl && (
        <button type="button" onClick={() => setPhotoUrl(null)} aria-label={t('news.closePhoto')} className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 cursor-zoom-out">
          <img src={photoUrl} alt="" className="max-h-full max-w-full object-contain" />
        </button>
      )}
    </div>
  )
}
