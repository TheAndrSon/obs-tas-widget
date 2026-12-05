import { useEffect, useState } from 'react';
import { Check, Monitor, Paintbrush2, Server } from 'lucide-react';
import type { AppSettings, CustomTheme, ThemePreset } from '@obs-widgets/core';
import { api, type Me } from '../api';
import { Button, Card, ColorField, Field, NumberInput, PageHead, RangeField, Switch, useToast } from '../components/ui';
import { MediaPicker } from '../components/MediaPicker';
import { useTheme } from '../theme';
import { THEME_PRESETS } from '../theme-presets';

const CUSTOM_COLORS: Array<{ key: keyof CustomTheme; label: string }> = [
  { key: 'background', label: 'Фон' },
  { key: 'surface', label: 'Поверхности' },
  { key: 'accent', label: 'Акцент' },
  { key: 'text', label: 'Текст' },
];

export default function SettingsPage() {
  const { settings: themeSettings, setPreset, previewCustomTheme, saveCustomTheme } = useTheme();
  const toast = useToast();
  const [me, setMe] = useState<Me | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [customTheme, setCustomTheme] = useState<CustomTheme>(themeSettings.custom);
  const [themeSaving, setThemeSaving] = useState(false);

  useEffect(() => setCustomTheme(themeSettings.custom), [themeSettings.custom]);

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
      setSettings(await api.updateSettings({ auction: settings.auction }));
      toast('Настройки сохранены');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const chooseTheme = async (preset: ThemePreset) => {
    try {
      await setPreset(preset);
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const editCustomTheme = (patch: Partial<CustomTheme>) => {
    setCustomTheme((current) => {
      const next = { ...current, ...patch };
      previewCustomTheme(next);
      return next;
    });
  };

  const saveCustom = async () => {
    setThemeSaving(true);
    try {
      await saveCustomTheme(customTheme);
      toast('Своя тема сохранена');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setThemeSaving(false);
    }
  };

  return (
    <>
      <PageHead title="Настройки" subtitle="Внешний вид, аукцион и сведения о стенде" />

      <Card className="theme-settings-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Тема панели</h2>
            <p className="muted">Выберите готовую палитру или настройте свою. Изменения применяются сразу.</p>
          </div>
          <span className="chip chip-muted">Сохраняется на сервере</span>
        </div>
        <div className="theme-grid">
          {THEME_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`theme-card ${themeSettings.preset === preset.id ? 'active' : ''}`}
              onClick={() => void chooseTheme(preset.id)}
            >
              <span className="theme-preview" aria-hidden>
                <i style={{ background: preset.colors[0] }} />
                <i style={{ background: preset.colors[1] }} />
                <i style={{ background: preset.colors[2] }} />
              </span>
              <span className="theme-card-copy">
                <strong>{preset.name}</strong>
                <span>{preset.description}</span>
              </span>
              {themeSettings.preset === preset.id ? <Check size={17} /> : null}
            </button>
          ))}
          <button
            type="button"
            className={`theme-card ${themeSettings.preset === 'custom' ? 'active' : ''}`}
            onClick={() => void chooseTheme('custom')}
          >
            <span className="theme-preview" aria-hidden>
              <i style={{ background: customTheme.background }} />
              <i style={{ background: customTheme.surface }} />
              <i style={{ background: customTheme.accent }} />
            </span>
            <span className="theme-card-copy">
              <strong>Своя тема</strong>
              <span>Настройте палитру проекта</span>
            </span>
            <Paintbrush2 size={17} />
          </button>
        </div>
        <div className={`custom-theme-editor ${themeSettings.preset === 'custom' ? 'active' : ''}`}>
          <div className="custom-theme-heading">
            <div>
              <h3>Настроить палитру</h3>
              <p className="muted">Подберите фон, поверхности, акцент и текст.</p>
            </div>
            <Button
              size="sm"
              variant="primary"
              loading={themeSaving}
              disabled={themeSettings.preset !== 'custom'}
              onClick={() => void saveCustom()}
            >
              Сохранить тему
            </Button>
          </div>
          <div className="custom-theme-colors">
            {CUSTOM_COLORS.map((item) => (
              <ColorField
                key={item.key}
                label={item.label}
                value={customTheme[item.key]}
                disabled={themeSettings.preset !== 'custom'}
                onChange={(value) => editCustomTheme({ [item.key]: value })}
              />
            ))}
          </div>
        </div>
        <button type="button" className={`system-theme-row ${themeSettings.preset === 'system' ? 'active' : ''}`} onClick={() => void chooseTheme('system')}>
          <Monitor size={17} />
          <span>
            <strong>Следовать системе</strong>
            <small>Переключать между «Графит» и «Бумага» по настройке ОС</small>
          </span>
          {themeSettings.preset === 'system' ? <Check size={16} /> : null}
        </button>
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
              <NumberInput
                id="auction-default-amount"
                min={0}
                value={settings.auction.defaultLotAmount}
                onChange={(value) => patchAuction({ defaultLotAmount: value })}
              />
            </Field>
            <Field label="Фон аукциона">
              <MediaPicker
                value={settings.auction.backgroundImage}
                onChange={(backgroundImage) => patchAuction({ backgroundImage })}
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
