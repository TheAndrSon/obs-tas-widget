import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Disc3, Gavel, Gamepad2, History, LayoutDashboard, LayoutGrid, Monitor, Moon, Plug, Settings, Sun } from 'lucide-react';
import { useTheme } from '../theme';
import { IconButton } from './ui';

const THEME_LABEL = { dark: 'тёмная', light: 'светлая', system: 'системная' } as const;

export function Shell() {
  const { choice, cycle } = useTheme();
  const location = useLocation();
  const ThemeIcon = choice === 'dark' ? Moon : choice === 'light' ? Sun : Monitor;
  const isWidgetDetail = /^\/widgets\/[^/]+$/.test(location.pathname);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">W</span>
          <span className="brand-name">OBS Widgets</span>
        </div>

        <nav className="nav" aria-label="Разделы">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `nav-link ${isActive || isWidgetDetail ? 'active' : ''}`
            }
          >
            <LayoutDashboard size={18} />
            <span>Дашборд</span>
          </NavLink>
          <NavLink
            to="/widgets"
            end
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <LayoutGrid size={18} />
            <span>Виджеты</span>
          </NavLink>
          <NavLink
            to="/history"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <History size={18} />
            <span>История</span>
          </NavLink>
          <NavLink
            to="/auction"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <Gavel size={18} />
            <span>Аукцион</span>
          </NavLink>
          <NavLink
            to="/wheel"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <Disc3 size={18} />
            <span>Колесо удачи</span>
          </NavLink>
          <NavLink
            to="/slovotron"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <Gamepad2 size={18} />
            <span>Словотрон</span>
          </NavLink>
          <NavLink
            to="/integrations"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <Plug size={18} />
            <span>Интеграции</span>
          </NavLink>
          <NavLink
            to="/settings"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <Settings size={18} />
            <span>Настройки</span>
          </NavLink>
        </nav>

        <div className="sidebar-foot">
          <span className="dot" />
          Локальный режим
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-spacer" />
          <div className="topbar-actions">
            <IconButton label={`Тема: ${THEME_LABEL[choice]}`} onClick={cycle}>
              <ThemeIcon size={18} />
            </IconButton>
            <div className="avatar" title="Локальный пользователь">
              Л
            </div>
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Мобильная навигация">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `mobile-link ${isActive || isWidgetDetail ? 'active' : ''}`
          }
        >
          <LayoutDashboard size={22} />
          <span>Дашборд</span>
        </NavLink>
        <NavLink
          to="/widgets"
          end
          className={({ isActive }) => `mobile-link ${isActive ? 'active' : ''}`}
        >
          <LayoutGrid size={22} />
          <span>Виджеты</span>
        </NavLink>
        <NavLink
          to="/history"
          className={({ isActive }) => `mobile-link ${isActive ? 'active' : ''}`}
        >
          <History size={22} />
          <span>История</span>
        </NavLink>
        <NavLink
          to="/auction"
          className={({ isActive }) => `mobile-link ${isActive ? 'active' : ''}`}
        >
          <Gavel size={22} />
          <span>Аукцион</span>
        </NavLink>
        <NavLink
          to="/wheel"
          className={({ isActive }) => `mobile-link ${isActive ? 'active' : ''}`}
        >
          <Disc3 size={22} />
          <span>Колесо</span>
        </NavLink>
        <NavLink
          to="/slovotron"
          className={({ isActive }) => `mobile-link ${isActive ? 'active' : ''}`}
        >
          <Gamepad2 size={22} />
          <span>Словотрон</span>
        </NavLink>
        <NavLink
          to="/integrations"
          className={({ isActive }) => `mobile-link ${isActive ? 'active' : ''}`}
        >
          <Plug size={22} />
          <span>Интеграции</span>
        </NavLink>
        <NavLink
          to="/settings"
          className={({ isActive }) => `mobile-link ${isActive ? 'active' : ''}`}
        >
          <Settings size={22} />
          <span>Настройки</span>
        </NavLink>
      </nav>
    </div>
  );
}
