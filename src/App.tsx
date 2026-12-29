import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from './context/AuthContext'
import Login from './pages/Login'
import SetPassword from './pages/SetPassword'
import ProjectsList from './pages/ProjectsList'
import ProjectDetail from './pages/ProjectDetail'
import ProvidersPage from './pages/ProvidersPage'
import ReportPrint from './pages/ReportPrint'
import MarcaEnAccion from './pages/MarcaEnAccion'
import Conexiones from './pages/Conexiones'
import ProjectProposal from './pages/ProjectProposal'
import ReportsLibrary from './pages/ReportsLibrary'
import ReportReader from './pages/ReportReader'
import OAuthConsent from './pages/OAuthConsent'
import SharedReport from './pages/SharedReport'
import NewsWall from './pages/NewsWall'

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()
  const { session, loading, passwordRecovery } = useAuth()
  const location = useLocation()

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-brand-gray">{t('common.loading')}</div>
  }
  // Se recuerda la página pedida para volver a ella después de iniciar sesión (enlaces directos a informes).
  if (!session) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}${location.hash}` }} />
  if (passwordRecovery) return <SetPassword />
  return <>{children}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            <ProjectsList />
          </RequireAuth>
        }
      />
      <Route
        path="/proyecto/:slug"
        element={
          <RequireAuth>
            <ProjectDetail />
          </RequireAuth>
        }
      />
      <Route
        path="/proyecto/:slug/inversion"
        element={
          <RequireAuth>
            <ProjectDetail view="inversion" />
          </RequireAuth>
        }
      />
      <Route
        path="/proyecto/:slug/informe"
        element={
          <RequireAuth>
            <ReportPrint />
          </RequireAuth>
        }
      />
      <Route path="/oauth/consent" element={<OAuthConsent />} />
      <Route path="/compartido/:token" element={<SharedReport />} />
      <Route path="/compartido/:token/:reportSlug" element={<SharedReport />} />
      <Route
        path="/proyecto/:slug/informes"
        element={
          <RequireAuth>
            <ReportsLibrary />
          </RequireAuth>
        }
      />
      <Route
        path="/proyecto/:slug/informes/:reportSlug"
        element={
          <RequireAuth>
            <ReportReader />
          </RequireAuth>
        }
      />
      <Route
        path="/proyecto/:slug/novedades"
        element={
          <RequireAuth>
            <NewsWall />
          </RequireAuth>
        }
      />
      <Route
        path="/proyecto/:slug/propuesta"
        element={
          <RequireAuth>
            <ProjectProposal />
          </RequireAuth>
        }
      />
      <Route
        path="/proyecto/:slug/marca-en-accion"
        element={
          <RequireAuth>
            <MarcaEnAccion />
          </RequireAuth>
        }
      />
      <Route
        path="/proveedores"
        element={
          <RequireAuth>
            <ProvidersPage />
          </RequireAuth>
        }
      />
      <Route
        path="/conexiones"
        element={
          <RequireAuth>
            <Conexiones />
          </RequireAuth>
        }
      />
    </Routes>
  )
}
