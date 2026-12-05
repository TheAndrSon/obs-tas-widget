import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronRight,
  Disc3,
  ExternalLink,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trophy,
} from 'lucide-react';
import {
  formatMoney,
  type AppSettings,
  type RouletteState,
  type SpinTask,
} from '@obs-widgets/core';
import { api, type WidgetDetail, type WidgetSummary } from '../api';
import {
  Button,
  Card,
  ColorField,
  EmptyState,
  Field,
  PageHead,
  RangeField,
  Select,
  Switch,
  TextInput,
  useToast,
} from '../components/ui';

const EMPTY_STATE: RouletteState = {
  tasks: [],
  colors: [],
  mode: 'auction',
  format: 'normal',
  pending: 0,
  spinning: false,
  lastWinner: null,
  winner: null,
  eliminated: null,
  centerImage: '',
  palette: 'violet',
  lights: { enabled: true, symbol: '★', count: 18, size: 10, color: '#FFD166' },
  panelBackground: true,
  appearance: { accent: '#A78BFA', text: '#F2EDE7', glass: 0.55, tint: '#17121F', tinted: true },
};

export default function WheelPage() {
  const toast = useToast();
  const [widgets, setWidgets] = useState<WidgetSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<WidgetDetail | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const roulettes = widgets.filter((widget) => widget.type === 'roulette');
  const state = (detail?.state as RouletteState | null) ?? EMPTY_STATE;

  const load = async () => {
    try {
      const [list, appSettings] = await Promise.all([api.widgets(), api.settings()]);
      setWidgets(list);
      setSettings(appSettings);
      setSelectedId((current) => {
        if (current && list.some((widget) => widget.id === current)) return current;
        return (
          list.find((widget) => widget.type === 'roulette' && widget.name.includes('Колесо'))?.id ??
          list.find((widget) => widget.type === 'roulette')?.id ??
          ''
        );
      });
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let alive = true;
    const refresh = async () => {
      try {
        const next = await api.widget(selectedId);
        if (alive) setDetail(next);
      } catch (reason) {
        if (alive) setError((reason as Error).message);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [selectedId]);

  const totalWeight = state.tasks.reduce((sum, task) => sum + Math.max(0, task.weight), 0);

  const participants = useMemo(
    () =>
      state.tasks.map((task: SpinTask, index) => ({
        ...task,
        color: state.colors[index] ?? '#A78BFA',
        chance: totalWeight > 0 ? (Math.max(0, task.weight) / totalWeight) * 100 : 0,
      })),
    [state.tasks, state.colors, totalWeight],
  );

  const updateConfig = async (patch: Record<string, unknown>) => {
    if (!selectedId) return;
    try {
      await api.updateWidget(selectedId, { config: patch });
      const fresh = await api.widget(selectedId);
      setDetail(fresh);
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const run = async (action: 'spin' | 'reset') => {
    if (!selectedId) return;
    setBusy(action);
    try {
      const result = await api.action(selectedId, action);
      if (result.state) {
        setDetail((current) => (current ? { ...current, state: result.state! } : current));
      }
      if (action === 'spin') toast('Колесо запущено');
      if (action === 'reset') toast('Колесо сброшено');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const createWheel = async () => {
    setBusy('create');
    try {
      const created = await api.createWidget('roulette', 'Колесо удачи');
      await api.updateWidget(created.id, {
        config: { mode: 'auction', format: 'normal', wheel: { palette: 'violet' } },
      });
      await load();
      setSelectedId(created.id);
      toast('Колесо создано');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const useAuctionLots = async () => {
    await updateConfig({ mode: 'auction' });
    toast('Колесо переключено на лоты аукциона');
  };

  const finishAuction = async () => {
    if (!window.confirm('Завершить аукцион и записать победителя в историю?')) return;
    setBusy('finish');
    try {
      const winnerId = participants.find((item) => item.label === state.winner)?.id;
      await api.finishAuction('wheel', winnerId);
      toast('Аукцион сохранён в истории');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHead
        title="Колесо удачи"
        subtitle="Крутите колесо по лотам аукциона или по заданиям. Обычный режим и выбывание."
        actions={
          <>
            <Button icon={<Plus size={18} />} loading={busy === 'create'} onClick={() => void createWheel()}>
              Новое колесо
            </Button>
            <Button icon={<Trophy size={18} />} onClick={() => void finishAuction()} disabled={!participants.length}>
              Завершить аукцион
            </Button>
          </>
        }
      />

      {error ? <Card className="danger-card">{error}</Card> : null}

      {roulettes.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Disc3 size={28} />}
            title="Колеса пока нет"
            text="Создайте колесо удачи — оно появится на дашборде и в OBS."
            action={
              <Button icon={<Plus size={16} />} loading={busy === 'create'} onClick={() => void createWheel()}>
                Создать колесо
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="wheel-layout">
          <Card className="wheel-stage-card" padded={false}>
            <div className="preview-head">
              <span>Превью колеса · живое</span>
              <div className="preview-actions">
                <Select
                  value={selectedId}
                  aria-label="Выбор колеса"
                  onChange={(event) => setSelectedId(event.target.value)}
                >
                  {roulettes.map((widget) => (
                    <option key={widget.id} value={widget.id}>
                      {widget.name}
                    </option>
                  ))}
                </Select>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<RefreshCw size={14} />}
                  onClick={() => setPreviewKey((key) => key + 1)}
                >
                  Обновить
                </Button>
              </div>
            </div>
            <div className="wheel-stage">
              {detail ? (
                <iframe
                  key={previewKey}
                  title="Колесо удачи"
                  src={`${detail.url}?scene=1&always=1&v=${previewKey}`}
                />
              ) : null}
            </div>
            <div className="wheel-controls">
              <Button
                variant="primary"
                icon={<Sparkles size={18} />}
                loading={busy === 'spin'}
                disabled={participants.length < 2}
                onClick={() => void run('spin')}
              >
                Крутить
              </Button>
              <Button
                icon={<RotateCcw size={16} />}
                loading={busy === 'reset'}
                onClick={() => void run('reset')}
              >
                Сбросить
              </Button>
              {state.mode !== 'auction' ? (
                <Button icon={<ChevronRight size={16} />} onClick={() => void useAuctionLots()}>
                  Взять лоты аукциона
                </Button>
              ) : null}
              {detail ? (
                <a className="btn btn-ghost" href={detail.url} target="_blank" rel="noreferrer">
                  <ExternalLink size={14} />
                  <span>Открыть</span>
                </a>
              ) : null}
            </div>
            {state.winner ? (
              <div className="wheel-winner">
                <span>Победитель</span>
                <strong>{state.winner}</strong>
              </div>
            ) : state.eliminated ? (
              <div className="wheel-winner eliminated">
                <span>Выбыл</span>
                <strong>{state.eliminated}</strong>
              </div>
            ) : null}
          </Card>

          <div className="wheel-side">
            <Card>
              <h2 className="card-title">Участники</h2>
              <p className="muted">
                {state.mode === 'auction'
                  ? 'Лоты аукциона и их шансы. Суммы берутся из вкладки «Аукцион».'
                  : 'Задания из настроек колеса.'}
              </p>
              <div className="participant-list">
                {participants.map((item, index) => (
                  <div className="participant-row" key={item.id}>
                    <span className="participant-index" style={{ background: item.color }}>
                      {index + 1}
                    </span>
                    <span className="participant-name">{item.label}</span>
                    <span className="participant-amount">
                      {state.mode === 'auction'
                        ? settings?.auction.hideAmounts
                          ? '•••'
                          : formatMoney(item.weight, 'RUB')
                        : `вес ${item.weight}`}
                    </span>
                    <span className="participant-chance">{item.chance.toFixed(1)}%</span>
                  </div>
                ))}
                {participants.length === 0 ? <p className="muted">Пока пусто.</p> : null}
              </div>
              <div className="wheel-links">
                <Link to="/auction">← Вернуться к аукциону</Link>
                <Link to="/history">История аукционов →</Link>
              </div>
            </Card>

            <Card>
              <h2 className="card-title">Настройки колеса</h2>
              <div className="form-grid">
                <Field label="Режим" htmlFor="wheel-mode">
                  <Select
                    id="wheel-mode"
                    value={state.mode}
                    onChange={(event) => void updateConfig({ mode: event.target.value })}
                  >
                    <option value="auction">Лоты аукциона</option>
                    <option value="tasks">Задания</option>
                  </Select>
                </Field>
                <Field label="Формат" htmlFor="wheel-format">
                  <Select
                    id="wheel-format"
                    value={state.format}
                    onChange={(event) => void updateConfig({ format: event.target.value })}
                  >
                    <option value="normal">Обычный</option>
                    <option value="dropout">Выбывание</option>
                  </Select>
                </Field>
                <Field label="Палитра" htmlFor="wheel-palette">
                  <Select
                    id="wheel-palette"
                    value={state.palette}
                    onChange={(event) => void updateConfig({ wheel: { palette: event.target.value } })}
                  >
                    <option value="violet">Фиолетовая</option>
                    <option value="pastel">Пастель</option>
                    <option value="mono">Один цвет</option>
                    <option value="carnival">Ярмарка</option>
                    <option value="ocean">Океан</option>
                    <option value="sunset">Закат</option>
                  </Select>
                </Field>
                <Field label="Изображение в центре" htmlFor="wheel-center">
                  <TextInput
                    id="wheel-center"
                    defaultValue={state.centerImage}
                    placeholder="https://…"
                    onBlur={(event) => void updateConfig({ wheel: { centerImage: event.target.value } })}
                  />
                </Field>
                <div className="field field-wide">
                  <Switch
                    label="Огоньки по кругу"
                    checked={state.lights.enabled}
                    onChange={(value) => void updateConfig({ wheel: { lightsEnabled: value } })}
                  />
                </div>
                <Field label="Символ огонька" htmlFor="wheel-light-symbol">
                  <Select
                    id="wheel-light-symbol"
                    value={state.lights.symbol}
                    onChange={(event) => void updateConfig({ wheel: { lightSymbol: event.target.value } })}
                  >
                    <option value="★">★ Звезда</option>
                    <option value="✦">✦ Искра</option>
                    <option value="bulb">Лампочка</option>
                    <option value="❤">❤ Сердце</option>
                    <option value="💎">💎 Алмаз</option>
                    <option value="🎁">🎁 Подарок</option>
                  </Select>
                </Field>
                <RangeField
                  label="Количество огоньков"
                  min={0}
                  max={48}
                  step={1}
                  value={state.lights.count}
                  onChange={(value) => void updateConfig({ wheel: { lightCount: value } })}
                />
                <RangeField
                  label="Размер огоньков"
                  min={4}
                  max={24}
                  step={1}
                  value={state.lights.size}
                  onChange={(value) => void updateConfig({ wheel: { lightSize: value } })}
                />
                <ColorField
                  label="Цвет огоньков"
                  value={state.lights.color}
                  onChange={(value) => void updateConfig({ wheel: { lightColor: value } })}
                />
                <div className="field">
                  <span className="field-label">Прокрут</span>
                  <p className="muted">
                    {state.spinning ? 'идёт' : 'ожидает'} · в очереди: {state.pending}
                  </p>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
