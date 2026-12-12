import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FlaskConical,
  History as HistoryIcon,
  Layers,
  Link2,
  Minus,
  Move,
  Palette,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  formatMoney,
  formatTimer,
  type AuctionLotsState,
  type AuctionRulesWidgetState,
  type AuctionTimerWidgetState,
  type DesignPreset,
  type GoalBarState,
  type PriceTagState,
  type PrizeBarState,
  type QueueState,
  type RouletteState,
  type TimerPublicState,
} from '@obs-widgets/core';
import { api, type WidgetDetail } from '../api';
import { DonationHistory } from '../components/DonationHistory';
import { SettingsForm } from '../components/SettingsForm';
import { Sheet } from '../components/Sheet';
import { useConfirm } from '../components/Confirm';
import {
  Button,
  Card,
  CopyField,
  Field,
  IconButton,
  NumberInput,
  PageHead,
  PageLoader,
  Select,
  StatusChip,
  TextArea,
  TextInput,
  useToast,
} from '../components/ui';

type View = 'menu' | 'logic' | 'design' | 'donations' | 'queue';

const LOGIC_GROUPS: Record<string, string[]> = {
  'donate-timer': ['donations', 'timer', 'price', 'goal', 'messages'],
  'price-tag': ['source', 'label'],
  'goal-bar': ['donations', 'source', 'goal'],
  'prize-bar': ['donations', 'source', 'roulette', 'prize'],
  roulette: ['tasks', 'spin'],
  'auction-wheel': ['format', 'spin'],
  'auction-lots': ['rows'],
  'auction-timer': ['messages'],
  'auction-rules': ['messages'],
  queue: ['roulette', 'queue'],
};
const DESIGN_GROUPS = ['appearance', 'wheel'];

const PREVIEW_DONATIONS = [
  { donationId: 'preview-1', name: 'Nikita', amount: 500, currency: 'RUB', seconds: 600, counted: true },
  { donationId: 'preview-2', name: 'Mira', amount: 150, currency: 'RUB', seconds: 180, counted: true },
  { donationId: 'preview-3', name: 'Kasper', amount: 1000, currency: 'RUB', seconds: 1200, counted: true },
];

const VIEW_TITLE: Record<Exclude<View, 'menu'>, string> = {
  logic: 'Логика',
  design: 'Дизайн',
  donations: 'Донаты',
  queue: 'Очередь',
};

export default function WidgetPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();

  const [detail, setDetail] = useState<WidgetDetail | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('menu');
  const [busy, setBusy] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [moveMode, setMoveMode] = useState(false);
  const textPositionsRef = useRef<Record<string, { x: number; y: number }>>({});
  const [nameDraft, setNameDraft] = useState('');
  const [timeDays, setTimeDays] = useState('0');
  const [timeHours, setTimeHours] = useState('0');
  const [timeMinutes, setTimeMinutes] = useState('0');
  const [timeSeconds, setTimeSeconds] = useState('0');
  const [timeMode, setTimeMode] = useState<'set' | 'add'>('set');
  const [allWidgets, setAllWidgets] = useState<Array<{ id: string; name: string; type: string }>>([]);
  const [donationIndex, setDonationIndex] = useState(0);
  const previewRef = useRef<HTMLIFrameElement | null>(null);
  const [previewPatch, setPreviewPatch] = useState<{
    values: Record<string, unknown>;
    nonce: number;
  } | null>(null);
  const [presets, setPresets] = useState<DesignPreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [designDraft, setDesignDraft] = useState<Record<string, unknown> | null>(null);
  const [presetOpen, setPresetOpen] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [presetSaving, setPresetSaving] = useState(false);
  const [testName, setTestName] = useState('Тестер');
  const [testAmount, setTestAmount] = useState('100');
  const [testMessage, setTestMessage] = useState('');

  useEffect(() => {
    setView('menu');
    setMoveMode(false);
    api
      .widgets()
      .then((list) =>
        setAllWidgets(list.map(({ id: widgetId, name, type }) => ({ id: widgetId, name, type }))),
      )
      .catch(() => undefined);
    api
      .widget(id)
      .then((widget) => {
        setDetail(widget);
        setDesignDraft(widget.config);
        const positions = (widget.config.appearance as { textPositions?: Record<string, { x: number; y: number }> } | undefined)?.textPositions;
        textPositionsRef.current = positions ?? {};
        setTestAmount(String((widget.state as { price?: number } | null)?.price ?? 100));
      })
      .catch((reason: Error) => setError(reason.message));
  }, [id]);

  useEffect(() => {
    if (!detail) return;
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${protocol}://${location.host}/w/${detail.publicToken}/ws`);
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data as string) as { type: string; payload: unknown };
        if (message.type === 'state' || message.type === 'hello') {
          const payload = message.payload as { state?: WidgetDetail['state'] };
          if (payload.state) {
            setDetail((current) => (current ? { ...current, state: payload.state! } : current));
          }
        }
      } catch {
        // игнорируем
      }
    };
    return () => socket.close();
  }, [detail?.publicToken]);

  useEffect(() => {
    if (!detail || !['donate-timer', 'goal-bar', 'prize-bar'].includes(detail.type)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        element?: string;
        x?: number;
        y?: number;
      };
      if (data?.type === 'preview-text-reset') {
        textPositionsRef.current = {};
        setPreviewPatch((current) => ({
          values: { 'appearance.textPositions': {} },
          nonce: (current?.nonce ?? 0) + 1,
        }));
        return;
      }
      if (data?.type === 'preview-text-position') {
        if (!data.element || typeof data.x !== 'number' || typeof data.y !== 'number') return;
        textPositionsRef.current = {
          ...textPositionsRef.current,
          [data.element]: { x: data.x, y: data.y },
        };
        setPreviewPatch((current) => ({
          values: { 'appearance.textPositions': textPositionsRef.current },
          nonce: (current?.nonce ?? 0) + 1,
        }));
        return;
      }
      if (data?.type !== 'preview-price-position') return;
      if (typeof data.x !== 'number' || typeof data.y !== 'number') return;
      setPreviewPatch((current) => ({
        values: {
          'appearance.priceX': Math.round(data.x!),
          'appearance.priceY': Math.round(data.y!),
        },
        nonce: (current?.nonce ?? 0) + 1,
      }));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [detail?.type]);

  useEffect(() => {
    if (view !== 'design' && moveMode) setMoveMode(false);
  }, [view, moveMode]);

  useEffect(() => {
    if (!detail) return;
    api
      .presets(detail.type)
      .then(setPresets)
      .catch(() => undefined);
  }, [detail?.type]);

  const run = async (action: string, payload: Record<string, unknown> = {}) => {
    setBusy(action);
    try {
      const result = await api.action(id, action, payload);
      if (result.state) {
        setDetail((current) => (current ? { ...current, state: result.state! } : current));
      }
      if (action === 'pause') toast('Таймер на паузе');
      if (action === 'resume') toast('Таймер запущен');
      if (action === 'reset') toast('Таймер сброшен');
      if (action === 'reset-goal') toast('Полоска донатов сброшена');
      if (action === 'test-donation') toast('Тестовый донат отправлен');
      if (action === 'test-spin') toast('Призовая рулетка запущена');
      if (action === 'refresh') toast('Оверлей перезагружен');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const resetDonations = async () => {
    if (!detail) return;
    if (detail.type !== 'donate-timer' && detail.type !== 'goal-bar' && detail.type !== 'prize-bar') {
      toast('Этот виджет не хранит прогресс донатов', 'error');
      return;
    }
    if (
      !(await confirm({
        title: 'Сбросить прогресс',
        message: 'Сбросить прогресс только этого виджета? Остальные виджеты сохранят свои суммы.',
        confirmLabel: 'Сбросить',
        danger: true,
      }))
    ) {
      return;
    }
    setBusy('reset-goal');
    try {
      await api.action(id, 'reset-goal');
      const fresh = await api.widget(id);
      setDetail(fresh);
      toast('Прогресс виджета сброшен');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const saveSettings = async (config: Record<string, unknown>) => {    setSaving(true);
    try {
      await api.updateWidget(id, { config });
      const fresh = await api.widget(id);
      setDetail(fresh);
      setPreviewKey((key) => key + 1);
      toast('Настройки сохранены');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const openTime = () => {
    const timer = detail?.type === 'donate-timer' ? (detail.state as TimerPublicState | null) : null;
    const total = Math.max(0, Math.floor(timer?.remaining ?? 0));
    setTimeDays(String(Math.floor(total / 86_400)));
    setTimeHours(String(Math.floor((total % 86_400) / 3600)));
    setTimeMinutes(String(Math.floor((total % 3600) / 60)));
    setTimeSeconds(String(total % 60));
    setTimeMode('set');
    setTimeOpen(true);
  };

  const openRename = () => {
    setNameDraft(detail?.name ?? '');
    setRenameOpen(true);
  };

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    const name = nameDraft.trim();
    if (!name) return;
    try {
      await api.updateWidget(id, { name });
      setDetail((current) => (current ? { ...current, name } : current));
      setRenameOpen(false);
      toast('Название сохранено');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const sendPreviewConfig = (config: Record<string, unknown>) => {
    setDesignDraft(config);
    previewRef.current?.contentWindow?.postMessage({ type: 'preview-config', config }, '*');
  };

  const sendPreviewProgress = (ratio: number) => {
    previewRef.current?.contentWindow?.postMessage({ type: 'preview-progress', ratio }, '*');
  };

  const toggleMoveMode = () => {
    const next = !moveMode;
    setMoveMode(next);
    previewRef.current?.contentWindow?.postMessage({ type: 'text-move', enabled: next }, '*');
  };

  const resetTextPlacement = () => {
    textPositionsRef.current = {};
    const values: Record<string, unknown> = { 'appearance.textPositions': {} };
    if (detail?.type === 'donate-timer') {
      values['appearance.priceX'] = 50;
      values['appearance.priceY'] = 50;
    }
    setPreviewPatch((current) => ({
      values,
      nonce: (current?.nonce ?? 0) + 1,
    }));
    previewRef.current?.contentWindow?.postMessage({ type: 'text-reset' }, '*');
  };

  const applyPreset = () => {
    const preset = presets.find((item) => item.id === selectedPresetId);
    if (!preset) return;
    setPreviewPatch((current) => ({
      values: { appearance: preset.config },
      nonce: (current?.nonce ?? 0) + 1,
    }));
    toast(`Пресет «${preset.name}» применён к превью. Нажмите «Сохранить».`);
  };

  const openPresetSave = () => {
    setPresetName('');
    setPresetOpen(true);
  };

  const savePreset = async () => {
    if (!detail) return;
    const appearance = (designDraft?.appearance ?? detail.config.appearance) as DesignPreset['config'];
    setPresetSaving(true);
    try {
      const preset = await api.createPreset(
        presetName || `${detail.name} — пресет`,
        detail.type,
        appearance,
      );
      setPresets((current) => [preset, ...current]);
      setPresetOpen(false);
      setSelectedPresetId(preset.id);
      toast('Пресет сохранён');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setPresetSaving(false);
    }
  };

  const triggerPreviewDonation = () => {
    const payload = PREVIEW_DONATIONS[donationIndex % PREVIEW_DONATIONS.length]!;
    setDonationIndex((index) => index + 1);
    previewRef.current?.contentWindow?.postMessage({ type: 'preview-donation', payload }, '*');
  };

  const removeQueueItem = async (itemId: string) => {
    try {
      await api.deleteQueueItem(id, itemId);
      const fresh = await api.widget(id);
      setDetail(fresh);
      toast('Задание выполнено');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const rotateToken = async () => {
    if (
      !(await confirm({
        title: 'Новая ссылка',
        message: 'Старая ссылка перестанет работать. Продолжить?',
        confirmLabel: 'Обновить ссылку',
      }))
    ) {
      return;
    }
    try {
      const updated = await api.rotateToken(id);
      setDetail((current) => (current ? { ...current, ...updated } : current));
      toast('Ссылка обновлена');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const removeWidget = async () => {
    if (
      !(await confirm({
        title: 'Удалить виджет',
        message: 'Удалить виджет и всю историю донатов? Действие необратимо.',
        confirmLabel: 'Удалить',
        danger: true,
      }))
    ) {
      return;
    }
    try {
      await api.deleteWidget(id);
      toast('Виджет удалён');
      navigate('/');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  if (error) {
    return (
      <Card className="danger-card">
        <p>{error}</p>
        <Link to="/">Вернуться на дашборд</Link>
      </Card>
    );
  }

  if (!detail) return <PageLoader />;

  const timer = detail.type === 'donate-timer' ? (detail.state as TimerPublicState | null) : null;
  const priceTag = detail.type === 'price-tag' ? (detail.state as PriceTagState | null) : null;
  const goalBar = detail.type === 'goal-bar' ? (detail.state as GoalBarState | null) : null;
  const prizeBar = detail.type === 'prize-bar' ? (detail.state as PrizeBarState | null) : null;
  const roulette = detail.type === 'roulette' ? (detail.state as RouletteState | null) : null;
  const auctionWheel = detail.type === 'auction-wheel' ? (detail.state as RouletteState | null) : null;
  const queue = detail.type === 'queue' ? (detail.state as QueueState | null) : null;
  const auctionLots = detail.type === 'auction-lots' ? (detail.state as AuctionLotsState | null) : null;
  const auctionTimer = detail.type === 'auction-timer' ? (detail.state as AuctionTimerWidgetState | null) : null;
  const auctionRules = detail.type === 'auction-rules' ? (detail.state as AuctionRulesWidgetState | null) : null;

  let tone: 'ok' | 'warn' | 'muted' | 'danger' = 'muted';
  let label = 'нет данных';
  if (timer) {
    tone = timer.remaining <= 0 ? 'danger' : timer.running ? 'ok' : 'warn';
    label = timer.remaining <= 0 ? 'время вышло' : timer.running ? 'идёт' : 'пауза';
  } else if (priceTag) {
    tone = priceTag.price > 0 ? 'ok' : 'warn';
    label = priceTag.price > 0 ? 'активен' : 'нет источника';
  } else if (goalBar) {
    tone = 'ok';
    label = 'активен';
  } else if (prizeBar) {
    tone = prizeBar.active ? 'ok' : 'warn';
    label = prizeBar.active ? `сегментов: ${prizeBar.passed}` : 'выключена';
  } else if (roulette) {
    tone = roulette.spinning ? 'ok' : roulette.pending > 0 ? 'warn' : 'muted';
    label = roulette.spinning ? 'крутится' : roulette.pending > 0 ? `в очереди ${roulette.pending}` : 'ожидает';
  } else if (queue) {
    tone = queue.items.length > 0 ? 'ok' : 'muted';
    label = `${queue.items.length} заданий`;
  } else if (auctionLots) {
    tone = auctionLots.lots.length > 0 ? 'ok' : 'muted';
    label = `${auctionLots.lots.length} лотов`;
  } else if (auctionTimer) {
    tone = auctionTimer.finished ? 'danger' : auctionTimer.running ? 'ok' : 'warn';
    label = auctionTimer.finished ? 'завершён' : auctionTimer.running ? 'идёт' : 'пауза';
  } else if (auctionRules) {
    tone = 'muted';
    label = `${auctionRules.text.length} символов`;
  }
  const shutdown = detail.manifest.obs?.shutdownWhenNotVisible;

  const back =
    view === 'menu' ? (
      <Link to="/" className="back-link" aria-label="Назад на дашборд">
        <ArrowLeft size={18} />
      </Link>
    ) : (
      <button
        type="button"
        className="back-link"
        aria-label="Назад в меню виджета"
        onClick={() => setView('menu')}
      >
        <ArrowLeft size={18} />
      </button>
    );

  return (
    <>
      <PageHead
        back={back}
        title={view === 'menu' ? detail.name : VIEW_TITLE[view]}
        subtitle={
          view === 'menu'
            ? `${detail.manifest.name} · ${detail.manifest.size.w}×${detail.manifest.size.h}`
            : detail.name
        }
        actions={
          <>
            <IconButton label="Переименовать виджет" onClick={openRename}>
              <Pencil size={16} />
            </IconButton>
            <StatusChip tone={tone}>{label}</StatusChip>
          </>
        }
      />

      {view === 'menu' ? (
        <>
          <Card className="summary-card">
            {timer ? (
              <>
                <div className="summary-top">
                  <div>
                    <div className="summary-timer">
                      {formatTimer(timer.remaining, timer.timeFormat)}
                    </div>
                    <div className="summary-price">
                      {formatMoney(timer.price, timer.currency)} / мин
                    </div>
                  </div>
                </div>
                <div className="summary-meta">
                  <span>Полоска донатов</span>
                  <span>
                    {formatMoney(timer.goalRaised, timer.currency)} из{' '}
                    {formatMoney(timer.goalMax, timer.currency)}
                  </span>
                </div>
                <div className="widget-bars">
                  <span className="mini-bar">
                    <i style={{ width: `${timer.timerBarPct}%` }} />
                  </span>
                  <span className="mini-bar mini-bar-goal">
                    <i style={{ width: `${timer.goalPct}%` }} />
                  </span>
                </div>
              </>
            ) : null}

            {priceTag ? (
              <>
                <div className="summary-timer">{formatMoney(priceTag.price, priceTag.currency)}</div>
                <div className="summary-price">{priceTag.label}</div>
                <div className="summary-meta">
                  <span>Источник</span>
                  <span>{priceTag.price > 0 ? 'цена получена' : 'выберите таймер в логике'}</span>
                </div>
              </>
            ) : null}

            {goalBar ? (
              <>
                <div className="summary-timer">
                  {formatMoney(goalBar.raised, goalBar.currency)}
                </div>
                <div className="summary-price">
                  {goalBar.label} · из {formatMoney(goalBar.goalMax, goalBar.currency)}
                </div>
                <div className="widget-bars">
                  <span className="mini-bar mini-bar-goal">
                    <i style={{ width: `${goalBar.goalPct}%` }} />
                  </span>
                </div>
              </>
            ) : null}

            {prizeBar ? (
              <>
                <div className="summary-timer">
                  {formatMoney(prizeBar.raised, prizeBar.currency)}
                </div>
                <div className="summary-price">
                  Пройдено сегментов: {prizeBar.passed} · из{' '}
                  {formatMoney(prizeBar.max, prizeBar.currency)}
                </div>
                <div className="widget-bars">
                  <span className="mini-bar">
                    <i style={{ width: `${Math.min(100, (prizeBar.raised / prizeBar.max) * 100)}%` }} />
                  </span>
                </div>
              </>
            ) : null}

            {roulette ? (
              <>
                <div className="summary-timer">{roulette.pending}</div>
                <div className="summary-price">
                  Прокрутов в очереди · заданий: {roulette.tasks.length}
                </div>
                <div className="summary-meta">
                  <span>Последний приз</span>
                  <span>{roulette.lastWinner ?? 'ещё не крутилась'}</span>
                </div>
              </>
            ) : null}

            {queue ? (
              <>
                <div className="summary-timer">{queue.items.length}</div>
                <div className="summary-price">{queue.title}</div>
                <div className="summary-meta">
                  <span>Первое задание</span>
                  <span>{queue.items[0]?.text ?? 'пусто'}</span>
                </div>
              </>
            ) : null}

            {auctionLots ? (
              <>
                <div className="summary-timer">{auctionLots.lots.length}</div>
                <div className="summary-price">{auctionLots.name}</div>
                <div className="summary-meta">
                  <span>Общий банк</span>
                  <span>{formatMoney(auctionLots.total, 'RUB')}</span>
                </div>
              </>
            ) : null}

            {auctionTimer ? (
              <>
                <div className="summary-timer">{formatTimer(auctionTimer.remaining, 'hhmmss')}</div>
                <div className="summary-price">
                  {auctionTimer.finished ? auctionTimer.endedText : auctionTimer.label}
                </div>
                <div className="summary-meta">
                  <span>Аукцион</span>
                  <span>{auctionTimer.name}</span>
                </div>
              </>
            ) : null}

            {auctionRules ? (
              <>
                <div className="summary-timer">{auctionRules.text.length}</div>
                <div className="summary-price">{auctionRules.title}</div>
                <div className="summary-meta">
                  <span>Формат</span>
                  <span>{auctionRules.ordered ? 'С нумерацией' : 'Обычный текст'}</span>
                </div>
              </>
            ) : null}
          </Card>

          {timer ? (
            <Card className="control-card">
              <div className="control-bar">
                <Button
                  variant={timer.running ? 'secondary' : 'primary'}
                  icon={timer.running ? <Pause size={16} /> : <Play size={16} />}
                  disabled={busy !== null || (!timer.running && timer.remaining <= 0)}
                  onClick={() => void run(timer.running ? 'pause' : 'resume')}
                >
                  {timer.running ? 'Пауза' : 'Пуск'}
                </Button>

                <span className="control-sep" />

                <Button
                  icon={<Minus size={16} />}
                  disabled={busy !== null}
                  onClick={() => void run('add-time', { seconds: -60 })}
                >
                  1 мин
                </Button>
                <Button
                  icon={<Plus size={16} />}
                  disabled={busy !== null}
                  onClick={() => void run('add-time', { seconds: 60 })}
                >
                  1 мин
                </Button>
                <Button
                  icon={<RotateCcw size={16} />}
                  disabled={busy !== null}
                  onClick={() => void run('reset')}
                >
                  Сброс
                </Button>
                <Button icon={<Clock size={16} />} onClick={openTime}>
                  Время
                </Button>
                <Button icon={<FlaskConical size={16} />} onClick={() => setTestOpen(true)}>
                  Тест-донат
                </Button>
              </div>
            </Card>
          ) : null}

          <div className="menu-grid">
            <MenuCard
              icon={<SlidersHorizontal size={20} />}
              title="Логика"
              text={
                timer
                  ? 'Таймер, цена и полоска'
                  : priceTag
                    ? 'Источник цены и подпись'
                    : goalBar
                      ? 'Источник донатов и шкала'
                      : prizeBar
                        ? 'Сегменты, символы и рулетка'
                        : roulette
                          ? 'Задания и скорость прокрута'
                          : auctionWheel
                            ? 'Формат, скорость и результат'
                            : detail.type === 'auction-lots'
                              ? 'Прозрачность строк'
                              : detail.type === 'auction-timer'
                                ? 'Текст и завершение'
                                : detail.type === 'auction-rules'
                                  ? 'Заголовок'
                                  : 'Источник и заголовок'
              }
              onClick={() => setView('logic')}
            />
            <MenuCard
              icon={<Palette size={20} />}
              title="Дизайн"
              text="Стекло, цвет, фон и анимация"
              onClick={() => setView('design')}
            />
            {roulette || auctionWheel ? (
              <MenuCard
                icon={<FlaskConical size={20} />}
                title="Тест-прокрут"
                text="Запустить колесо вручную"
                busy={busy === 'test-spin'}
                onClick={() => void run('test-spin')}
              />
            ) : null}
            {queue ? (
              <MenuCard
                icon={<HistoryIcon size={20} />}
                title="Очередь"
                text={`${queue.items.length} заданий`}
                onClick={() => setView('queue')}
              />
            ) : null}
            {timer ? (
              <MenuCard
                icon={<HistoryIcon size={20} />}
                title="Донаты"
                text="История и повтор событий"
                onClick={() => setView('donations')}
              />
            ) : null}
            {timer || goalBar || prizeBar ? (
              <MenuCard
                icon={<RotateCcw size={20} />}
                title="Сброс прогресса"
                text="Обнулить полоску и полученные донаты"
                busy={busy === 'reset-goal'}
                onClick={() => void resetDonations()}
              />
            ) : null}
            <MenuCard
              icon={<Link2 size={20} />}
              title="Ссылка для OBS"
              text="Скопировать и инструкция"
              onClick={() => setLinkOpen(true)}
            />
            <MenuCard
              icon={<RefreshCw size={20} />}
              title="Обновить"
              text="Сбросить состояние в OBS"
              busy={busy === 'refresh'}
              onClick={() => void run('refresh')}
            />
          </div>

          <Card className="danger-card">
            <h2 className="card-title">Опасная зона</h2>
            <p className="muted">
              Виджет и его настройки удалятся. История донатов и системный лог сохранятся.
            </p>
            <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => void removeWidget()}>
              Удалить виджет
            </Button>
          </Card>
        </>
      ) : null}

      {view === 'logic' ? (
        <SettingsForm
          manifest={detail.manifest}
          config={detail.config}
          saving={saving}
          groups={LOGIC_GROUPS[detail.type] ?? []}
          widgets={allWidgets}
          onSave={saveSettings}
        />
      ) : null}

      {view === 'design' ? (
        <div className="design-layout">
          <div className="design-preview">
            <Card padded={false}>
              <div className="preview-head">
                <span>Превью · живые настройки без сохранения</span>
                <div className="preview-actions">
                  {detail.type === 'goal-bar' || detail.type === 'prize-bar' ? (
                    <div className="segmented preview-progress" role="group" aria-label="Прогресс превью">
                      <button type="button" onClick={() => sendPreviewProgress(0)}>
                        0%
                      </button>
                      <button type="button" onClick={() => sendPreviewProgress(0.5)}>
                        50%
                      </button>
                      <button type="button" onClick={() => sendPreviewProgress(1)}>
                        100%
                      </button>
                    </div>
                  ) : null}
                  {detail.type === 'donate-timer' ||
                  detail.type === 'goal-bar' ||
                  detail.type === 'prize-bar' ? (
                    <Button
                      size="sm"
                      variant={moveMode ? 'primary' : 'secondary'}
                      icon={<Move size={14} />}
                      aria-pressed={moveMode}
                      onClick={toggleMoveMode}
                    >
                      {moveMode ? 'Готово' : 'Перемещение'}
                    </Button>
                  ) : null}
                  {moveMode ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<RotateCcw size={14} />}
                      onClick={resetTextPlacement}
                    >
                      Сбросить
                    </Button>
                  ) : null}
                  {timer ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<FlaskConical size={14} />}
                      onClick={triggerPreviewDonation}
                    >
                      Тест анимации
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<RefreshCw size={14} />}
                    onClick={() => setPreviewKey((key) => key + 1)}
                  >
                    Обновить
                  </Button>
                  <a className="btn btn-ghost btn-sm" href={detail.url} target="_blank" rel="noreferrer">
                    <ExternalLink size={14} />
                    <span>Открыть</span>
                  </a>
                </div>
              </div>
              <div className="preview-checker">
              <div
                className="preview-ratio"
                style={{
                  aspectRatio: `${detail.manifest.size.w} / ${detail.manifest.size.h}`,
                }}
              >
                  <iframe
                    key={previewKey}
                    ref={previewRef}
                    src={`${detail.url}?scene=1${detail.type === 'auction-wheel' ? '&always=1' : ''}${timer || roulette ? '&demo=1' : ''}&design=1&v=${previewKey}`}
                    title="Превью виджета"
                  />
                </div>
              </div>
            </Card>
          </div>

          <div className={`design-settings ${moveMode ? 'design-locked' : ''}`}>
            {moveMode ? (
              <div className="design-lock-note">
                Настройки дизайна заблокированы. Перетащите нужный текст на превью и нажмите «Готово».
              </div>
            ) : null}
            <Card className="preset-toolbar">
              <div className="preset-toolbar-row">
                <Field label="Пресет оформления" htmlFor="widget-preset">
                  <Select
                    id="widget-preset"
                    value={selectedPresetId}
                    onChange={(event) => setSelectedPresetId(event.target.value)}
                  >
                    <option value="">Не выбран</option>
                    {presets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Layers size={14} />}
                  disabled={!selectedPresetId}
                  onClick={applyPreset}
                >
                  Применить
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Save size={14} />}
                  onClick={openPresetSave}
                >
                  Сохранить как пресет
                </Button>
              </div>
            </Card>
            <SettingsForm
              manifest={detail.manifest}
              config={detail.config}
              saving={saving}
              groups={DESIGN_GROUPS}
              widgets={allWidgets}
              onDraftChange={sendPreviewConfig}
              previewPatch={previewPatch ?? undefined}
              onSave={saveSettings}
            />
          </div>
        </div>
      ) : null}

      {view === 'donations' && timer ? (
        <Card>
          <DonationHistory widgetId={id} currency={timer.currency} />
        </Card>
      ) : null}

      {view === 'queue' && queue ? (
        <Card>
          <h2 className="card-title">Очередь заданий</h2>
          {queue.items.length === 0 ? (
            <p className="muted">Пока пусто — задания появятся после прокрутов рулетки.</p>
          ) : (
            <div className="queue-manage">
              {queue.items.map((item, index) => (
                <div className="queue-manage-row" key={item.id}>
                  <span className="queue-manage-index">{index + 1}</span>
                  <span className="queue-manage-text">{item.text}</span>
                  <Button size="sm" variant="ghost" onClick={() => void removeQueueItem(item.id)}>
                    Выполнено
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}

      <Sheet open={linkOpen} onClose={() => setLinkOpen(false)} title="Ссылка для OBS">
        <p className="muted sheet-note">
          Добавьте источник «Браузер» и вставьте ссылку. Размер источника —{' '}
          {detail.manifest.size.w}×{detail.manifest.size.h}.
        </p>
        <p className="copy-label">
          Источник · {detail.manifest.size.w}×{detail.manifest.size.h}
        </p>
        <CopyField value={detail.url} />
        {timer ? (
          <>
            <p className="copy-label">Только цена (вид таймера) · 640×220</p>
            <CopyField value={`${detail.url}?view=price`} />
            <p className="copy-label">Только полоска (вид таймера) · 960×260</p>
            <CopyField value={`${detail.url}?view=goal`} />
          </>
        ) : null}
        <ul className="hint-list">
          <li>
            «Не выключать источник, когда он не виден» — {shutdown ? 'можно не трогать' : 'включить'}.
          </li>
          <li>Фон прозрачный: виджет сам рисует стеклянную панель.</li>
          <li>Если OBS показывает старое состояние — нажмите «Обновить» в меню виджета.</li>
        </ul>
        <div className="sheet-actions">
          <Button variant="ghost" icon={<Link2 size={16} />} onClick={() => void rotateToken()}>
            Новая ссылка
          </Button>
          <Button variant="primary" onClick={() => setLinkOpen(false)}>
            Готово
          </Button>
        </div>
      </Sheet>

      <Sheet open={timeOpen} onClose={() => setTimeOpen(false)} title="Установить время">
        <form
          className="test-form"
          onSubmit={(event) => {
            event.preventDefault();
            const seconds =
              Number(timeDays) * 86_400 +
              Number(timeHours) * 3600 +
              Number(timeMinutes) * 60 +
              Number(timeSeconds);
            const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
            if (timeMode === 'add') {
              void run('add-time', { seconds: safe });
            } else {
              void run('reset', { seconds: safe });
            }
            setTimeOpen(false);
          }}
        >
          <div className="segmented" role="group" aria-label="Режим времени">
            <button
              type="button"
              className={timeMode === 'set' ? 'on' : ''}
              onClick={() => setTimeMode('set')}
            >
              Установить
            </button>
            <button
              type="button"
              className={timeMode === 'add' ? 'on' : ''}
              onClick={() => setTimeMode('add')}
            >
              Добавить
            </button>
          </div>

          <div className="time-grid">
            <Field label="Дни" htmlFor="time-days">
              <NumberInput
                id="time-days"
                min={0}
                value={Number(timeDays) || 0}
                onChange={(value) => setTimeDays(String(value))}
              />
            </Field>
            <Field label="Часы" htmlFor="time-hours">
              <NumberInput
                id="time-hours"
                min={0}
                value={Number(timeHours) || 0}
                onChange={(value) => setTimeHours(String(value))}
              />
            </Field>
            <Field label="Минуты" htmlFor="time-minutes">
              <NumberInput
                id="time-minutes"
                min={0}
                max={59}
                value={Number(timeMinutes) || 0}
                onChange={(value) => setTimeMinutes(String(value))}
              />
            </Field>
            <Field label="Секунды" htmlFor="time-seconds">
              <NumberInput
                id="time-seconds"
                min={0}
                max={59}
                value={Number(timeSeconds) || 0}
                onChange={(value) => setTimeSeconds(String(value))}
              />
            </Field>
          </div>
          <div className="sheet-actions">
            <Button type="button" variant="ghost" onClick={() => setTimeOpen(false)}>
              Отмена
            </Button>
            <Button type="submit" variant="primary">
              Установить
            </Button>
          </div>
        </form>
      </Sheet>

      <Sheet open={presetOpen} onClose={() => setPresetOpen(false)} title="Сохранить пресет">
        <div className="preset-form">
          <Field label="Название пресета" htmlFor="preset-save-name">
            <TextInput
              id="preset-save-name"
              value={presetName}
              maxLength={64}
              placeholder={`${detail.name} — пресет`}
              onChange={(event) => setPresetName(event.target.value)}
            />
          </Field>
          <p className="muted">
            Сохраняется текущее оформление из формы. Логика, данные и ссылки виджета не копируются.
          </p>
          <div className="sheet-actions">
            <Button type="button" variant="ghost" onClick={() => setPresetOpen(false)}>
              Отмена
            </Button>
            <Button type="button" variant="primary" loading={presetSaving} onClick={() => void savePreset()}>
              Сохранить
            </Button>
          </div>
        </div>
      </Sheet>

      <Sheet open={renameOpen} onClose={() => setRenameOpen(false)} title="Название виджета">
        <form className="test-form" onSubmit={saveName}>
          <Field label="Название" htmlFor="widget-name">
            <TextInput
              id="widget-name"
              value={nameDraft}
              autoFocus
              onChange={(event) => setNameDraft(event.target.value)}
            />
          </Field>
          <div className="sheet-actions">
            <Button type="button" variant="ghost" onClick={() => setRenameOpen(false)}>
              Отмена
            </Button>
            <Button type="submit" variant="primary">
              Сохранить
            </Button>
          </div>
        </form>
      </Sheet>

      <Sheet open={testOpen} onClose={() => setTestOpen(false)} title="Тестовый донат">
        <form
          className="test-form"
          onSubmit={(event) => {
            event.preventDefault();
            void run('test-donation', {
              name: testName,
              amount: Number(testAmount),
              message: testMessage,
            });
            setTestOpen(false);
          }}
        >
          <Field label="Ник" htmlFor="test-name">
            <TextInput
              id="test-name"
              value={testName}
              onChange={(event) => setTestName(event.target.value)}
            />
          </Field>
          <Field label="Сумма" htmlFor="test-amount">
            <NumberInput
              id="test-amount"
              min={1}
              value={Number(testAmount) || 1}
              onChange={(value) => setTestAmount(String(value))}
            />
          </Field>
          <Field label="Сообщение" htmlFor="test-message">
            <TextArea
              id="test-message"
              rows={2}
              maxLength={350}
              value={testMessage}
              onChange={(event) => setTestMessage(event.target.value)}
              placeholder="Необязательно"
            />
          </Field>
          <div className="sheet-actions">
            <Button type="button" variant="ghost" onClick={() => setTestOpen(false)}>
              Отмена
            </Button>
            <Button type="submit" variant="primary">
              Отправить
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}

function MenuCard({
  icon,
  title,
  text,
  onClick,
  busy,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  onClick: () => void;
  busy?: boolean;
}) {
  return (
    <button type="button" className="menu-card" onClick={onClick} disabled={busy}>
      <span className="menu-icon">{busy ? <span className="spinner" /> : icon}</span>
      <span className="menu-text">
        <strong>{title}</strong>
        <span>{text}</span>
      </span>
      <ChevronRight size={18} />
    </button>
  );
}
