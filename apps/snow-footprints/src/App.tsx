import { Navigate, Route, Routes } from 'react-router-dom';

import { AppShell } from '@x10/shared/runtime';

import { AboutPage } from './pages/AboutPage';
import { DoormatPage } from './pages/DoormatPage';
import { HomePage } from './pages/HomePage';
import { RosterNudgePage } from './pages/RosterNudgePage';
import { ThawReportPage } from './pages/ThawReportPage';
import { TrailPage } from './pages/TrailPage';
import { WeatherDeskPage } from './pages/WeatherDeskPage';

export function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <AppShell immersive>
            <HomePage />
          </AppShell>
        }
      />
      <Route path="/doormat" element={<AppShell><DoormatPage /></AppShell>} />
      <Route path="/weather" element={<AppShell><WeatherDeskPage /></AppShell>} />
      <Route path="/trail" element={<AppShell><TrailPage /></AppShell>} />
      <Route path="/roster" element={<AppShell><RosterNudgePage /></AppShell>} />
      <Route path="/thaw" element={<AppShell><ThawReportPage /></AppShell>} />
      <Route path="/about" element={<AppShell><AboutPage /></AppShell>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
