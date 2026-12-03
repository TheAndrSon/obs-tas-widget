import { useEffect, useState } from 'react';
import { Monitor, Moon, Server, Sun } from 'lucide-react';
import { api, type Me } from '../api';
import { Card, PageHead } from '../components/ui';
import { useTheme } from '../theme';

const CHOICES = [
  { value: 'dark', label: 'Тёмная', description: 'Чёрный бархат', icon: Moon },
  { value: 'light', label: 'Светлая', description: 'Тёплая бумага', icon: Sun },
  { value: 'system', label: 'Системная', description: 'Как в ОС', icon: Monitor },
] as const;

export default function SettingsPage() {
  const { choice, setChoice } = useTheme();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    api.me().then(setMe).catch(() => undefined);
  }, []);

  return (
    <>
      <PageHead title="Настройки" subtitle="Внешний вид и сведения о стенде" />

      <Card>
        <h2 className="card-title">Тема</h2>
        <div className="theme-grid">
          {CHOICES.map((option) => {
            const Icon = option.icon;
            return (
              <button
                key={option.value}
                type="button"
                className={`theme-card ${choice === option.value ? 'active' : ''}`}
                onClick={() => setChoice(option.value)}
              >
                <Icon size={20} />
                <strong>{option.label}</strong>
                <span>{option.description}</span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card>
        <h2 className="card-title">Язык</h2>
        <div className="settings-row">
          <div>
            <strong>Русский</strong>
            <p className="muted">Английская локаль появится позже. Строки уже готовы к переводу.</p>
          </div>
          <span className="chip chip-muted">RU</span>
        </div>
      </Card>

      <Card>
        <h2 className="card-title">Стенд</h2>
        <div className="settings-row">
          <div className="settings-icon">
            <Server size={18} />
          </div>
          <div>
            <strong>Локальный режим</strong>
            <p className="muted">
              Один пользователь без авторизации. Хостинг и личные кабинеты — отдельная фаза.
            </p>
          </div>
        </div>
        {me ? (
          <dl className="kv">
            <div>
              <dt>Сервер</dt>
              <dd>{me.baseUrl}</dd>
            </div>
            <div>
              <dt>Пользователь</dt>
              <dd>{me.displayName}</dd>
            </div>
            <div>
              <dt>Роль</dt>
              <dd>{me.role}</dd>
            </div>
            <div>
              <dt>Тариф</dt>
              <dd>{me.plan}</dd>
            </div>
          </dl>
        ) : null}
      </Card>

      <Card>
        <h2 className="card-title">OBS</h2>
        <ul className="hint-list">
          <li>OBS 28+ содержит встроенный WebSocket, отдельный плагин не нужен.</li>
          <li>Для управления из панели позже понадобится Tools → WebSocket Server Settings.</li>
          <li>Виджеты добавляются как источник «Браузер» по ссылке из карточки.</li>
        </ul>
      </Card>
    </>
  );
}
