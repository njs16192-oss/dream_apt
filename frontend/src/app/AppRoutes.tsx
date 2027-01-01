import { Navigate, Route, Routes, useLocation } from 'react-router'
import { Layout } from '../components/Layout'
import { RequireLogin } from '../components/RequireLogin'
import { AccountPage } from '../pages/AccountPage'
import { ComplexPage } from '../pages/ComplexPage'
import { ExplorePage } from '../pages/ExplorePage'
import { LoginPage } from '../pages/LoginPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { NotificationsPage } from '../pages/NotificationsPage'
import { PrivacyPage } from '../pages/PrivacyPage'
import { RegionPage } from '../pages/RegionPage'
import { SignupPage } from '../pages/SignupPage'
import { SimulatorPage } from '../pages/SimulatorPage'
import { WatchlistPage } from '../pages/WatchlistPage'

/** 옛 지도 주소. 검색과 한 화면으로 합쳐져서 쿼리(lat·lng·r)를 그대로 들고 첫 화면으로 간다 */
function MapRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/', search }} replace />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<ExplorePage />} />
        <Route path="complexes/:aptSeq" element={<ComplexPage />} />
        <Route path="regions/:sggCd" element={<RegionPage />} />
        <Route path="simulator" element={<SimulatorPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="signup" element={<SignupPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route
          path="watchlist"
          element={
            <RequireLogin>
              <WatchlistPage />
            </RequireLogin>
          }
        />
        <Route
          path="notifications"
          element={
            <RequireLogin>
              <NotificationsPage />
            </RequireLogin>
          }
        />
        <Route
          path="account"
          element={
            <RequireLogin>
              <AccountPage />
            </RequireLogin>
          }
        />
        <Route path="map" element={<MapRedirect />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
