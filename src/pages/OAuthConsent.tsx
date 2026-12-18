import { useEffect, useState } from 'react'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import LanguageSwitcher from '../components/LanguageSwitcher'

type Details = { authorization_id: string; client: { name: string; uri: string }; user: { email: string }; scope: string }

// Pantalla de "autorizar acceso" de Supabase Auth (servidor OAuth 2.1): ChatGPT, Claude u otro cliente MCP
// pide acceder a los informes en nombre del usuario. Al aprobar, el cliente actúa con los mismos permisos
// que esa persona (RLS) y nada más; publicar no está entre las herramientas del conector.
export default function OAuthConsent() {
  const { t } = useTranslation()
  const { session, loading } = useAuth()
  const [params] = useSearchParams()
  const location = useLocation()
  const authorizationId = params.get('authorization_id')
  const [details, setDetails] = useState<Details | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (loading || !session || !authorizationId) return
    let cancelled = false
    supabase.auth.oauth.getAuthorizationDetails(authorizationId).then(({ data, error: err }) => {
      if (cancelled) return
      if (err || !data) {
        setError(err?.message ?? t('oauth.readError'))
      } else if ('authorization_id' in data) {
        setDetails(data as Details)
      } else {
        // Ya había dado permiso antes: sigue directo.
        window.location.href = data.redirect_url
      }
    })
    return () => {
      cancelled = true
    }
  }, [loading, session, authorizationId, t])

  if (loading) return <div className="p-8 text-sm text-brand-gray">{t('common.loading')}</div>

  if (!authorizationId) return <div className="p-8 text-sm text-brand-red">{t('oauth.missing')}</div>

  // Sin sesión: se inicia sesión y el login devuelve a esta misma pantalla con el pedido intacto.
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />

  async function decide(approve: boolean) {
    if (!authorizationId) return
    setBusy(true)
    setError(null)
    const { data, error: err } = approve
      ? await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await supabase.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true })
    if (err || !data) {
      setError(err?.message ?? t('oauth.failed'))
      setBusy(false)
      return
    }
    window.location.href = data.redirect_url
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-brand-cream px-4">
      <div className="w-full max-w-md bg-white rounded-xl shadow-sm border border-brand-line p-8 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-xl font-semibold font-display text-brand-carbon">{t('oauth.title')}</h1>
          <LanguageSwitcher />
        </div>

        {error && <p className="text-sm text-brand-red">{error}</p>}
        {!details && !error && <p className="text-sm text-brand-gray">{t('oauth.loadingRequest')}</p>}

        {details && (
          <>
            <p className="text-sm text-brand-carbon">
              {t('oauth.wants', { client: details.client.name || t('oauth.anApp'), email: details.user.email })}
            </p>
            <p className="text-xs text-brand-gray">{t('oauth.scope')}</p>
            <div className="flex gap-2">
              <button
                onClick={() => decide(false)}
                disabled={busy}
                className="flex-1 rounded-md border border-brand-line px-4 py-2 text-sm hover:bg-brand-cream disabled:opacity-50"
              >
                {t('oauth.cancel')}
              </button>
              <button
                onClick={() => decide(true)}
                disabled={busy}
                className="flex-1 rounded-md bg-brand-orange px-4 py-2 text-sm font-semibold text-brand-carbon hover:opacity-90 disabled:opacity-50"
              >
                {busy ? t('oauth.wait') : t('oauth.authorize')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
