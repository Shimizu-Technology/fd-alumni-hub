import { Suspense, lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { BackendAvailabilityProvider } from './hooks/useBackendAvailability'
import { PublicLayout } from './components/PublicLayout'
import { HomePage } from './pages/public/HomePage'
import { FundraiserDetailPage } from './pages/public/FundraiserDetailPage'
import { HostYearPage } from './pages/public/HostYearPage'
import { TodayPage } from './pages/public/TodayPage'
import { SchedulePage } from './pages/public/SchedulePage'
import { BracketPage } from './pages/public/BracketPage'
import { StandingsPage } from './pages/public/StandingsPage'
import { TicketsPage } from './pages/public/TicketsPage'
import { WatchPage } from './pages/public/WatchPage'
import { NewsPage } from './pages/public/NewsPage'
import { GalleryPage } from './pages/public/GalleryPage'
import { HistoryPage } from './pages/public/HistoryPage'
import { HistoryDetailPage } from './pages/public/HistoryDetailPage'
import { SponsorsPage } from './pages/public/SponsorsPage'
import { InfoPage } from './pages/public/InfoPage'
import { TeamsPage } from './pages/public/TeamsPage'
import { TeamProfilePage } from './pages/public/TeamProfilePage'
import { ClassProfilePage } from './pages/public/ClassProfilePage'
import { PrivacyPage } from './pages/public/PrivacyPage'
import { NotFoundPage } from './pages/public/NotFoundPage'

const AdminRoutesApp = lazy(() => import('./AdminRoutesApp'))

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001/api/v1'
const HEALTH_URL = new URL('/health', API_BASE_URL).toString()

function AdminLoadingFallback() {
  return (
    <div className="admin-loading-shell" role="status" aria-live="polite" style={{ padding: '2rem', textAlign: 'center' }}>
      Loading admin workspace…
    </div>
  )
}

export function App() {
  return (
    <BackendAvailabilityProvider healthUrl={HEALTH_URL}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<HomePage />} />
          <Route path="host-year" element={<HostYearPage />} />
          <Route path="host-year/:slug" element={<HostYearPage />} />
          <Route path="host-year/events/:id" element={<FundraiserDetailPage />} />
          <Route path="fundraisers" element={<Navigate to="/host-year" replace />} />
          <Route path="fundraisers/:id" element={<FundraiserDetailPage />} />
          <Route path="today" element={<TodayPage />} />
          <Route path="schedule" element={<SchedulePage />} />
          <Route path="bracket" element={<BracketPage />} />
          <Route path="standings" element={<StandingsPage />} />
          <Route path="tickets" element={<TicketsPage />} />
          <Route path="watch" element={<WatchPage />} />
          <Route path="news" element={<NewsPage />} />
          <Route path="gallery" element={<GalleryPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="history/:year" element={<HistoryDetailPage />} />
          <Route path="classes/:classKey" element={<ClassProfilePage />} />
          <Route path="teams" element={<TeamsPage />} />
          <Route path="teams/:teamId" element={<TeamProfilePage />} />
          <Route path="sponsors" element={<SponsorsPage />} />
          <Route path="info" element={<InfoPage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route
          path="/admin/*"
          element={(
            <Suspense fallback={<AdminLoadingFallback />}>
              <AdminRoutesApp />
            </Suspense>
          )}
        />
      </Routes>
    </BackendAvailabilityProvider>
  )
}
