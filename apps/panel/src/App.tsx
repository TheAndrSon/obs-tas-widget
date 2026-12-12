import { Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import Catalog from './pages/Catalog';
import Presets from './pages/Presets';
import Dashboard from './pages/Dashboard';
import AuctionPage from './pages/Auction';
import SlovotronPage from './pages/Slovotron';
import Integrations from './pages/Integrations';
import HistoryPage from './pages/History';
import SettingsPage from './pages/Settings';
import WidgetPage from './pages/WidgetPage';

export default function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Dashboard />} />
        <Route path="widgets" element={<Catalog />} />
        <Route path="presets" element={<Presets />} />
        <Route path="widgets/:id" element={<WidgetPage />} />
        <Route path="integrations" element={<Integrations />} />
        <Route path="auction" element={<AuctionPage />} />
        <Route path="wheel" element={<Navigate to="/auction?view=wheel" replace />} />
        <Route path="slovotron" element={<SlovotronPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route
          path="*"
          element={
            <div className="empty">
              <h2>Страница не найдена</h2>
              <p>Проверьте адрес.</p>
            </div>
          }
        />
      </Route>
    </Routes>
  );
}
