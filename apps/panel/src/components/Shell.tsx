import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Gavel, Gamepad2, History, Layers, LayoutDashboard, LayoutGrid, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Plug, Settings, Sun } from 'lucide-react';
import { useState } from 'react';
import { useTheme } from '../theme';
import { IconButton } from './ui';

const THEME_LABEL = {
  graphite: 'Графит',
  paper: 'Бумага',
  ocean: 'Океан',
  forest: 'Хвоя',
  custom: 'Своя',
  system: 'Системная',
} as const;

export function Shell() {
  const { settings: themeSettings, cycle } = useTheme();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar-collapsed') === '1');
  const ThemeIcon =
    themeSettings.preset === 'paper'
      ? Sun
      : themeSettings.preset === 'system'
        ? Monitor
        : Moon;
  const isWidgetDetail = /^\/widgets\/[^/]+$/.test(location.pathname);

  const toggleSidebar = () => {
    setCollapsed((value) => {
      localStorage.setItem('sidebar-collapsed', value ? '0' : '1');
      return !value;
    });
  };

  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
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
            to="/presets"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <Layers size={18} />
            <span>Пресеты</span>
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
          <IconButton
            label={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
            onClick={toggleSidebar}
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </IconButton>
          <div className="topbar-spacer" />
          <div className="topbar-actions">
            <IconButton label={`Тема: ${THEME_LABEL[themeSettings.preset]}`} onClick={cycle}>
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
          to="/presets"
          className={({ isActive }) => `mobile-link ${isActive ? 'active' : ''}`}
        >
          <Layers size={22} />
          <span>Пресеты</span>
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
