import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/shell/AppShell'
import { BiometricsPage } from './features/biometrics/BiometricsPage'
import { CortanaPage } from './features/cortana/CortanaPage'
import { DreamsPage } from './features/dreams/DreamsPage'
import { LockScreen } from './features/lock/LockScreen'
import { ObjectivesPage } from './features/objectives/ObjectivesPage'
import { PathPage } from './features/path/PathPage'
import { TemporalPage } from './features/temporal/TemporalPage'
import './styles/tokens.css'

function RequireUnlock() {
  const ok = sessionStorage.getItem('sputnik.unlocked') === '1'
  if (!ok) return <Navigate to="/lock" replace />
  return <Outlet />
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/lock" element={<LockScreen />} />
        <Route element={<RequireUnlock />}>
          <Route element={<AppShell />}>
            <Route index element={<ObjectivesPage />} />
            <Route path="temporal" element={<TemporalPage />} />
            <Route path="biometrics" element={<BiometricsPage />} />
            <Route path="path" element={<PathPage />} />
            <Route path="dreams" element={<DreamsPage />} />
            <Route path="cortana" element={<CortanaPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
