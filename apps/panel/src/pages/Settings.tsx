import { useEffect, useState } from 'react';
import { Monitor, Moon, Server, Sun } from 'lucide-react';
import type { AppSettings } from '@obs-widgets/core';
import { api, type Me } from '../api';
import { Button, Card, Field, PageHead, RangeField, Switch, TextInput, useToast } from '../components/ui';
import { useTheme } from '../theme';

const CHOICES = [
  { value: 'dark', label: 'Тёмная', description: 'Чёрный бархат', icon: Moon },
  { value: 'light', label: 'Светлая', description: 'Тёплая бумага', icon: Sun },
  { value: 'system', label: 'Системная', description: 'Как в ОС', icon: Monitor },
] as const;

export default function SettingsPage() {
  const { choice, setChoice } = useTheme();
  const toast = useToast();
  const [me, setMe] = useState<Me | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.me().then(setMe).catch(() => undefined);
    api.settings().then(setSettings).catch(() => undefined);
  }, []);

  const patchAuction = (patch: Partial<AppSettings['auction']>) => {
    setSettings((current) =>
      current ? { ...current, auction: { ...current.auction, ...patch } } : current,
    );
  };

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      setSettings(await api.updateSettings(settings));
      toast('Настройки сохранены');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHead title="Настройки" subtitle="Внешний вид, аукцион и сведения о стенде" />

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
        <div className="card-head">
          <h2 className="card-title">Аукцион</h2>
          <Button size="sm" variant="primary" loading={saving} disabled={!settings} onClick={() => void save()}>
            Сохранить
          </Button>
        </div>
        {settings ? (
          <div className="form-grid">
            <div className="field field-toggle">
              <Switch
                label="Показывать шансы"
                help="Процент рядом с каждым лотом."
                checked={settings.auction.showChances}
                onChange={(value) => patchAuction({ showChances: value })}
              />
            </div>
            <div className="field field-toggle">
              <Switch
                label="Показывать участников"
                help="Имена донатеров в строке лота."
                checked={settings.auction.showContributors}
                onChange={(value) => patchAuction({ showContributors: value })}
              />
            </div>
            <div className="field field-toggle">
              <Switch
                label="Скрывать суммы"
                help="Показывать ••• вместо денег в панели."
                checked={settings.auction.hideAmounts}
                onChange={(value) => patchAuction({ hideAmounts: value })}
              />
            </div>
            <div className="field field-toggle">
              <Switch
                label="Показывать общий банк"
                checked={settings.auction.showTotal}
                onChange={(value) => patchAuction({ showTotal: value })}
              />
            </div>
            <Field label="Сумма нового лота" htmlFor="auction-default-amount" help="Подставляется в форму.">
              <TextInput
                id="auction-default-amount"
                type="number"
                min="0"
                value={settings.auction.defaultLotAmount}
                onChange={(event) => patchAuction({ defaultLotAmount: Number(event.target.value) || 0 })}
              />
            </Field>
            <Field label="Фон аукциона (URL)" htmlFor="auction-background">
              <TextInput
                id="auction-background"
                value={settings.auction.backgroundImage}
                placeholder="https://…"
                onChange={(event) => patchAuction({ backgroundImage: event.target.value })}
              />
            </Field>
            <RangeField
              label="Затемнение фона"
              min={0}
              max={0.9}
              step={0.05}
              value={settings.auction.backgroundOpacity}
              onChange={(value) => patchAuction({ backgroundOpacity: value })}
            />
            <RangeField
              label="Размытие фона"
              min={0}
              max={40}
              step={1}
              value={settings.auction.backgroundBlur}
              onChange={(value) => patchAuction({ backgroundBlur: value })}
            />
          </div>
        ) : (
          <p className="muted">Загрузка…</p>
        )}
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
