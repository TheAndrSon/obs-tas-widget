import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  Gavel,
  ImagePlus,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Star,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  formatMoney,
  type AppSettings,
  type AuctionLotView,
  type AuctionState,
  type Donation,
  type RouletteState,
} from '@obs-widgets/core';
import { api, type WidgetDetail, type WidgetSummary } from '../api';
import { Sheet } from '../components/Sheet';
import { useConfirm } from '../components/Confirm';
import {
  Button,
  Card,
  ColorField,
  EmptyState,
  Field,
  PageHead,
  RangeField,
  Select,
  StatusChip,
  Switch,
  TextInput,
  useToast,
} from '../components/ui';

function formatClock(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(rest).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

function svgCenter(text: string, from: string, to: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="200" height="200" rx="100" fill="url(#g)"/><text x="100" y="128" font-size="92" text-anchor="middle" font-family="Segoe UI Emoji, Arial">${text}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const CENTER_PRESETS = [
  { label: 'Звезда', url: svgCenter('★', '#7c5cfc', '#2b2340') },
  { label: 'Подарок', url: svgCenter('🎁', '#ff5d8f', '#7c5cfc') },
  { label: 'Кубок', url: svgCenter('🏆', '#f2c879', '#9a6200') },
  { label: 'Огонь', url: svgCenter('🔥', '#ff7b54', '#8f2d56') },
];

export default function AuctionPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [searchParams, setSearchParams] = useSearchParams();
  const [auction, setAuction] = useState<AuctionState | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [error, setError] = useState('');
  const [view, setView] = useState<'auction' | 'wheel'>(
    searchParams.get('view') === 'wheel' ? 'wheel' : 'auction',
  );
  const [filter, setFilter] = useState<'free' | 'all'>('free');
  const [nameDraft, setNameDraft] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('10');
  const [extendSeconds, setExtendSeconds] = useState('60');
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [focusLotId, setFocusLotId] = useState<string | null>(null);

  const [wheel, setWheel] = useState<WidgetSummary | null>(null);
  const [wheelDetail, setWheelDetail] = useState<WidgetDetail | null>(null);
  const [wheelState, setWheelState] = useState<RouletteState | null>(null);
  const [wheelKey, setWheelKey] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [centerUrl, setCenterUrl] = useState('');
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const wheelCreating = useRef(false);

  const loadAuction = async () => {
    try {
      const [state, feed, appSettings] = await Promise.all([
        api.auction(),
        api.historyDonations(new URLSearchParams({ limit: '200', sort: 'date_desc' })),
        api.settings(),
      ]);
      setAuction(state);
      setDonations(feed.items);
      setSettings(appSettings);
      setNameDraft((current) => current || state.name);
      setError('');
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const loadWheel = async (widgetId?: string) => {
    const id = widgetId ?? wheel?.id;
    if (!id) return;
    try {
      const detail = await api.widget(id);
      setWheelDetail(detail);
      setWheelState(detail.state as RouletteState | null);
      setCenterUrl(String((detail.config.wheel as { centerImage?: string } | undefined)?.centerImage ?? ''));
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const ensureWheel = async () => {
    if (wheelCreating.current) return;
    wheelCreating.current = true;
    try {
      const list = await api.widgets();
      let summary = list.find((item) => item.type === 'auction-wheel') ?? null;
      if (!summary) {
        summary = await api.createWidget('auction-wheel', 'Колесо удачи');
        toast('Колесо удачи создано');
      }
      setWheel(summary);
      await loadWheel(summary.id);
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      wheelCreating.current = false;
    }
  };

  useEffect(() => {
    void loadAuction();
    const timer = window.setInterval(() => void loadAuction(), 4000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!auction) return;
    setDurationMinutes(String(Math.max(1, Math.round(auction.timer.duration / 60))));
    setExtendSeconds(String(auction.timer.extendSeconds));
  }, [auction?.timer.duration, auction?.timer.extendSeconds]);

  useEffect(() => {
    if (view !== 'wheel') return;
    if (!wheel) {
      void ensureWheel();
      return;
    }
    void loadWheel();
    const timer = window.setInterval(() => void loadWheel(), 2000);
    return () => window.clearInterval(timer);
  }, [view, wheel?.id]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string };
      if (data?.type === 'wheel-center-click') setGalleryOpen(true);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const assignedByDonation = useMemo(() => {
    const map = new Map<string, string>();
    for (const contribution of auction?.contributions ?? []) {
      map.set(contribution.donationId, contribution.lotId);
    }
    return map;
  }, [auction]);

  const lotsById = useMemo(() => {
    const map = new Map<string, AuctionLotView>();
    for (const lot of auction?.lots ?? []) map.set(lot.id, lot);
    return map;
  }, [auction]);

  const visibleDonations = donations.filter((donation) => {
    if (filter === 'all') return true;
    return !assignedByDonation.has(donation.id);
  });

  const lots = auction?.lots ?? [];
  const topChance = Math.max(0, ...lots.map((lot) => lot.chance));
  const participants = new Set(lots.flatMap((lot) => lot.contributors.map((item) => item.name))).size;
  const hideAmounts = settings?.auction.hideAmounts ?? false;
  const showChances = settings?.auction.showChances ?? true;
  const showContributors = settings?.auction.showContributors ?? true;

  const timer = auction?.timer;
  const remaining =
    timer?.running && timer.endsAt
      ? Math.max(0, (Date.parse(timer.endsAt) - now) / 1000)
      : (timer?.remaining ?? 0);
  const timerRunning = Boolean(timer?.running && remaining > 0);

  const setMode = (next: 'auction' | 'wheel') => {
    setView(next);
    const params = new URLSearchParams(searchParams);
    if (next === 'wheel') params.set('view', 'wheel');
    else params.delete('view');
    setSearchParams(params, { replace: true });
  };

  const saveName = async () => {
    if (!auction || !nameDraft.trim() || nameDraft.trim() === auction.name) return;
    try {
      setAuction(await api.setAuctionName(nameDraft.trim()));
      toast('Название аукциона сохранено');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const timerAction = async (
    action: 'start' | 'pause' | 'reset' | 'set' | 'add' | 'config',
    payload: Record<string, unknown> = {},
  ) => {
    try {
      const state = await api.auctionTimer(action, payload);
      setAuction(state);
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const patchLot = async (lot: AuctionLotView, patch: Parameters<typeof api.updateAuctionLot>[1]) => {
    try {
      setAuction(await api.updateAuctionLot(lot.id, patch));
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const addEmptyLot = async () => {
    setBusy('add-lot');
    try {
      const before = new Set((auction?.lots ?? []).map((lot) => lot.id));
      const state = await api.createAuctionLot('Новый лот', '', 0);
      setAuction(state);
      const created = state.lots.find((lot) => !before.has(lot.id));
      if (created) setFocusLotId(created.id);
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    if (!focusLotId) return;
    const input = document.getElementById(`lot-title-${focusLotId}`) as HTMLInputElement | null;
    input?.focus();
    input?.select();
    setFocusLotId(null);
  }, [focusLotId, lots.length]);

  const createLotFromDonation = async (donation: Donation) => {
    try {
      setAuction(await api.createAuctionLotFromDonation(donation.id));
      toast('Лот создан из доната');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const deleteLot = async (lot: AuctionLotView) => {
    if (
      !(await confirm({
        title: 'Удалить лот',
        message: `Удалить лот «${lot.title}»? Донаты останутся в истории.`,
        confirmLabel: 'Удалить',
        danger: true,
      }))
    ) {
      return;
    }
    try {
      setAuction(await api.deleteAuctionLot(lot.id));
      toast('Лот удалён');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const assign = async (lotId: string, donationId: string) => {
    try {
      setAuction(await api.assignAuctionDonation(lotId, donationId));
      toast('Донат добавлен в лот');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const unassign = async (lotId: string, donationId: string) => {
    try {
      setAuction(await api.removeAuctionContribution(lotId, donationId));
      toast('Донат убран из лота');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const drop = (lot: AuctionLotView, event: React.DragEvent) => {
    event.preventDefault();
    setDragOver(null);
    if (lot.status === 'closed') {
      toast('Лот закрыт', 'error');
      return;
    }
    const donationId = event.dataTransfer.getData('text/donation');
    if (donationId) void assign(lot.id, donationId);
  };

  const finishAuction = async () => {
    if (!auction || auction.lots.length === 0) return;
    if (
      !(await confirm({
        title: 'Завершить аукцион',
        message: 'Завершить аукцион и записать победителя в историю?',
        confirmLabel: 'Завершить',
      }))
    ) {
      return;
    }
    setBusy('finish');
    try {
      const winnerLot = wheelState?.winner
        ? auction.lots.find((lot) => lot.title === wheelState.winner)
        : undefined;
      const state = await api.finishAuction(winnerLot ? 'wheel' : 'direct', winnerLot?.id);
      setAuction(state);
      toast('Аукцион завершён и сохранён в истории');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const startNewAuction = async () => {
    if (
      !(await confirm({
        title: 'Новый аукцион',
        message: 'Начать новый аукцион? Текущие лоты будут очищены, завершённые останутся в истории.',
        confirmLabel: 'Новый аукцион',
      }))
    ) {
      return;
    }
    try {
      const state = await api.newAuction('Аукцион');
      setAuction(state);
      setNameDraft(state.name);
      toast('Новый аукцион создан');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const wheelAction = async (action: 'spin' | 'reset') => {
    if (!wheel) return;
    setBusy(action);
    try {
      const result = await api.action(wheel.id, action);
      if (result.state) setWheelState(result.state as RouletteState);
      toast(action === 'spin' ? 'Колесо запущено' : 'Колесо сброшено');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const updateWheelConfig = async (patch: Record<string, unknown>) => {
    if (!wheel) return;
    try {
      await api.updateWidget(wheel.id, { config: patch });
      await loadWheel(wheel.id);
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const highlightLot = (id: string | null) => {
    iframeRef.current?.contentWindow?.postMessage({ type: 'wheel-highlight', id }, '*');
  };

  const setCenter = async (url: string) => {
    await updateWheelConfig({ wheel: { centerImage: url } });
    setGalleryOpen(false);
    toast('Изображение в центре обновлено');
  };

  const wheelPalette = String((wheelDetail?.config.wheel as { palette?: string } | undefined)?.palette ?? 'violet');
  const wheelFormat = String(wheelDetail?.config.format ?? 'normal');
  const lightsEnabled = Boolean((wheelDetail?.config.wheel as { lightsEnabled?: boolean } | undefined)?.lightsEnabled ?? true);
  const lightSymbol = String((wheelDetail?.config.wheel as { lightSymbol?: string } | undefined)?.lightSymbol ?? '★');
  const lightCount = Number((wheelDetail?.config.wheel as { lightCount?: number } | undefined)?.lightCount ?? 18);
  const lightSize = Number((wheelDetail?.config.wheel as { lightSize?: number } | undefined)?.lightSize ?? 10);
  const lightOffset = Number((wheelDetail?.config.wheel as { lightOffset?: number } | undefined)?.lightOffset ?? 0);
  const lightColor = String((wheelDetail?.config.wheel as { lightColor?: string } | undefined)?.lightColor ?? '#FFD166');

  return (
    <>
      <PageHead
        title="Аукцион"
        subtitle="Лоты, донаты, таймер и колесо удачи в одной активности."
        actions={
          <>
            <Button
              icon={view === 'wheel' ? <Gavel size={18} /> : <Trophy size={18} />}
              onClick={() => setMode(view === 'wheel' ? 'auction' : 'wheel')}
            >
              {view === 'wheel' ? 'Вернуться к аукциону' : 'Колесо удачи'}
            </Button>
            <Button
              icon={<Trophy size={18} />}
              loading={busy === 'finish'}
              disabled={!auction || auction.lots.length === 0}
              onClick={() => void finishAuction()}
            >
              Завершить аукцион
            </Button>
          </>
        }
      />

      {error ? <Card className="danger-card">{error}</Card> : null}

      {view === 'auction' ? (
        <div className="auction-work">
          <Card className="auction-lots-panel">
            <div className="auction-toolbar">
              <div>
                <h2 className="card-title">Лоты</h2>
                <p className="muted">Название и сумму можно менять прямо в строке.</p>
              </div>
              <Button size="sm" variant="ghost" icon={<Plus size={14} />} loading={busy === 'add-lot'} onClick={() => void addEmptyLot()}>
                Лот
              </Button>
            </div>

            {auction && auction.lots.length === 0 ? (
              <EmptyState
                icon={<Gavel size={26} />}
                title="Лотов пока нет"
                text="Нажмите «+ Лот» или создайте лот из свободного доната справа."
              />
            ) : null}

            <div className="lot-list">
              {lots.map((lot, index) => (
                <div
                  key={lot.id}
                  className={`lot-row ${dragOver === lot.id ? 'drop-target' : ''} ${
                    lot.status === 'closed' ? 'lot-closed' : ''
                  } ${lot.favorite ? 'favorite' : ''}`}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragOver(lot.id);
                  }}
                  onDragLeave={() => setDragOver((current) => (current === lot.id ? null : current))}
                  onDrop={(event) => drop(lot, event)}
                >
                  <span className="lot-index">{index + 1}</span>
                  <button
                    type="button"
                    className={`lot-star ${lot.favorite ? 'on' : ''}`}
                    aria-label={lot.favorite ? 'Убрать из избранного' : 'В избранное'}
                    onClick={() => void patchLot(lot, { favorite: !lot.favorite })}
                  >
                    <Star size={16} />
                  </button>

                  <div className="lot-main">
                    <input
                      id={`lot-title-${lot.id}`}
                      className="lot-title-input"
                      defaultValue={lot.title}
                      onBlur={(event) => {
                        const title = event.target.value.trim();
                        if (!title) {
                          event.target.value = lot.title;
                          return;
                        }
                        if (title !== lot.title) void patchLot(lot, { title });
                      }}
                      aria-label="Название лота"
                    />
                    <span className="lot-sub">
                      {lot.count} донатов
                      {showContributors && lot.contributors.length > 0
                        ? ` · ${lot.contributors.slice(0, 3).map((item) => item.name).join(', ')}`
                        : ''}
                    </span>
                  </div>

                  <div className="lot-money">
                    <input
                      type="number"
                      min="0"
                      defaultValue={lot.total}
                      onBlur={(event) => {
                        const total = Number(event.target.value) || 0;
                        if (total !== lot.total) {
                          void api
                            .setAuctionLotTotal(lot.id, total)
                            .then(setAuction)
                            .catch((reason: Error) => toast(reason.message, 'error'));
                        }
                      }}
                      aria-label="Сумма лота"
                    />
                    <span>сумма</span>
                  </div>

                  {showChances ? (
                    <div className="lot-chance">
                      <strong>{lot.chance.toFixed(1)}%</strong>
                      <span>шанс</span>
                    </div>
                  ) : (
                    <div className="lot-chance" />
                  )}

                  <div className="lot-row-actions">
                    <button
                      type="button"
                      className="lot-action-btn"
                      aria-label="Редактировать название"
                      onClick={() => {
                        const input = document.getElementById(`lot-title-${lot.id}`) as HTMLInputElement | null;
                        input?.focus();
                        input?.select();
                      }}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="lot-action-btn danger"
                      aria-label="Удалить лот"
                      onClick={() => void deleteLot(lot)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <div className="auction-side">
            <Card className="auction-summary">
              <div className="auction-summary-head">
                <input
                  className="auction-name"
                  value={nameDraft}
                  onChange={(event) => setNameDraft(event.target.value)}
                  onBlur={() => void saveName()}
                  aria-label="Название аукциона"
                />
                <StatusChip tone={auction?.active ? 'ok' : 'muted'}>
                  {auction?.active ? 'приём' : 'пауза'}
                </StatusChip>
              </div>

              <div className="auction-mini-stats">
                <div>
                  <span>Банк</span>
                  <strong>{hideAmounts ? '•••' : formatMoney(auction?.total ?? 0, 'RUB')}</strong>
                </div>
                <div>
                  <span>Лоты</span>
                  <strong>{lots.length}</strong>
                </div>
                <div>
                  <span>Люди</span>
                  <strong>{participants}</strong>
                </div>
                <div>
                  <span>Лидер</span>
                  <strong>{topChance ? `${Math.round(topChance)}%` : '—'}</strong>
                </div>
              </div>

              <div className="auction-timer">
                <div className="auction-timer-head">
                  <span>До конца аукциона</span>
                  <strong className={timerRunning ? 'running' : ''}>{formatClock(remaining)}</strong>
                </div>
                <div className="auction-timer-actions">
                  <Button
                    size="sm"
                    variant={timerRunning ? 'secondary' : 'primary'}
                    icon={timerRunning ? <Pause size={14} /> : <Play size={14} />}
                    onClick={() => void timerAction(timerRunning ? 'pause' : 'start')}
                  >
                    {timerRunning ? 'Пауза' : 'Старт'}
                  </Button>
                  <Button size="sm" variant="ghost" icon={<RotateCcw size={14} />} onClick={() => void timerAction('reset')}>
                    Сброс
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void timerAction('add', { seconds: 60 })}>
                    +1 мин
                  </Button>
                </div>
                <div className="auction-timer-settings">
                  <label>
                    Длительность
                    <input
                      type="number"
                      min="1"
                      value={durationMinutes}
                      onChange={(event) => setDurationMinutes(event.target.value)}
                    />
                    мин
                  </label>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void timerAction('set', { duration: (Number(durationMinutes) || 1) * 60 })}
                  >
                    Задать
                  </Button>
                </div>
                <div className="auction-timer-settings">
                  <label>
                    Автопродление
                    <Switch
                      checked={Boolean(timer?.autoExtend)}
                      label="Автопродление"
                      onChange={(value) => void timerAction('config', { autoExtend: value })}
                    />
                  </label>
                  <label>
                    + сек
                    <input
                      type="number"
                      min="0"
                      value={extendSeconds}
                      onChange={(event) => setExtendSeconds(event.target.value)}
                      onBlur={() => void timerAction('config', { extendSeconds: Number(extendSeconds) || 0 })}
                    />
                  </label>
                </div>
              </div>

              <div className="auction-summary-actions">
                <Switch checked={Boolean(auction?.active)} onChange={() => void api.setAuctionActive(!auction?.active).then(setAuction)} label="Приём донатов" />
                <Button size="sm" variant="ghost" onClick={() => void startNewAuction()}>
                  Новый аукцион
                </Button>
              </div>
            </Card>

            <Card className="auction-feed">
              <div className="card-head">
                <h2 className="card-title">Донаты</h2>
                <Select value={filter} aria-label="Фильтр донатов" onChange={(event) => setFilter(event.target.value as typeof filter)}>
                  <option value="free">Свободные</option>
                  <option value="all">Все</option>
                </Select>
              </div>

              {visibleDonations.length === 0 ? (
                <EmptyState
                  icon={<Gavel size={22} />}
                  title="Свободных донатов нет"
                  text="Новые донаты появятся здесь и их можно превратить в лот."
                />
              ) : null}

              <div className="auction-feed-list">
                {visibleDonations.map((donation) => {
                  const lotId = assignedByDonation.get(donation.id);
                  const lot = lotId ? lotsById.get(lotId) : undefined;
                  return (
                    <article
                      key={donation.id}
                      className={`donation-card ${lot ? 'assigned' : ''}`}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData('text/donation', donation.id);
                        event.dataTransfer.effectAllowed = 'move';
                      }}
                    >
                      <div className="donation-card-top">
                        <strong>{donation.donorName}</strong>
                        <span>{hideAmounts ? '•••' : formatMoney(donation.amount, donation.currency)}</span>
                      </div>
                      <p className="donation-message">{donation.message || 'Без сообщения'}</p>
                      <div className="donation-meta">
                        <span>{donation.provider}</span>
                        <span>
                          {new Date(donation.occurredAt).toLocaleString('ru-RU', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="donation-actions">
                        {lot ? (
                          <span className="assigned-chip">
                            <CheckCircle2 size={14} />
                            {lot.title}
                            <button type="button" aria-label="Убрать из лота" onClick={() => void unassign(lot.id, donation.id)}>
                              <X size={13} />
                            </button>
                          </span>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              variant="primary"
                              icon={<Plus size={14} />}
                              aria-label="Создать лот из доната"
                              onClick={() => void createLotFromDonation(donation)}
                            />
                            <Select
                              value=""
                              aria-label="Добавить в существующий лот"
                              onChange={(event) => {
                                if (event.target.value) void assign(event.target.value, donation.id);
                              }}
                            >
                              <option value="">В лот…</option>
                              {lots.map((item) => (
                                <option key={item.id} value={item.id} disabled={item.status === 'closed'}>
                                  {item.title}
                                </option>
                              ))}
                            </Select>
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </Card>
          </div>
        </div>
      ) : (
        <div className="auction-wheel-layout">
          <Card className="auction-wheel-stage" padded={false}>
            <div className="auction-wheel-top">
              <span>Колесо удачи</span>
              <div className="auction-wheel-format">
                <Select
                  value={wheelFormat}
                  aria-label="Формат колеса"
                  onChange={(event) => void updateWheelConfig({ format: event.target.value })}
                >
                  <option value="normal">Обычный</option>
                  <option value="dropout">Выбывание</option>
                </Select>
              </div>
            </div>
            {wheelDetail ? (
              <iframe
                key={wheelKey}
                ref={iframeRef}
                title="Колесо удачи"
                src={`${wheelDetail.url}?scene=1&always=1&v=${wheelKey}`}
              />
            ) : (
              <div className="wheel-loading">Создаём колесо…</div>
            )}
            <div className="auction-wheel-actions">
              <Button variant="primary" icon={<Trophy size={16} />} loading={busy === 'spin'} onClick={() => void wheelAction('spin')}>
                Крутить
              </Button>
              <Button icon={<RotateCcw size={16} />} loading={busy === 'reset'} onClick={() => void wheelAction('reset')}>
                Сбросить
              </Button>
              <Button icon={<RotateCcw size={14} />} onClick={() => setWheelKey((key) => key + 1)}>
                Обновить
              </Button>
            </div>
          </Card>

          <div className="auction-wheel-side">
            <Card className="auction-participants">
              <div className="card-head">
                <h2 className="card-title">Участники</h2>
                <span className="chip chip-muted">{lots.length}</span>
              </div>
              <div className="participant-list">
                {lots.map((lot) => {
                  const eliminated = Boolean(wheelState?.eliminatedIds?.includes(lot.id));
                  return (
                    <div
                      key={lot.id}
                      className={`participant-row ${eliminated ? 'eliminated' : ''}`}
                      onMouseEnter={() => highlightLot(lot.id)}
                      onMouseLeave={() => highlightLot(null)}
                    >
                      <span className="participant-index" style={{ background: lot.color || 'var(--primary)' }}>
                        {eliminated ? '×' : ''}
                      </span>
                      <span className="participant-name">{lot.title}</span>
                      <span className="participant-amount">
                        {hideAmounts ? '•••' : formatMoney(lot.total, 'RUB')}
                      </span>
                      <span className="participant-chance">{lot.chance.toFixed(1)}%</span>
                    </div>
                  );
                })}
              </div>
              {wheelState?.winner ? (
                <div className="auction-wheel-winner">
                  <Trophy size={16} />
                  <span>Победитель</span>
                  <strong>{wheelState.winner}</strong>
                </div>
              ) : null}
            </Card>

            <Card className="auction-wheel-settings">
              <button type="button" className="settings-toggle" onClick={() => setSettingsOpen((open) => !open)}>
                <span>
                  <Settings2 size={16} /> Настройки колеса
                </span>
                <ChevronDown size={16} className={settingsOpen ? 'open' : ''} />
              </button>
              {settingsOpen ? (
                <div className="form-grid wheel-settings-grid">
                  <Field label="Палитра" htmlFor="wheel-palette">
                    <Select
                      id="wheel-palette"
                      value={wheelPalette}
                      onChange={(event) => void updateWheelConfig({ wheel: { palette: event.target.value } })}
                    >
                      <option value="violet">Фиолетовая</option>
                      <option value="pastel">Пастель</option>
                      <option value="carnival">Ярмарка</option>
                      <option value="ocean">Океан</option>
                      <option value="sunset">Закат</option>
                    </Select>
                  </Field>
                  <div className="field field-wide">
                    <Switch
                      label="Огоньки по кругу"
                      checked={lightsEnabled}
                      onChange={(value) => void updateWheelConfig({ wheel: { lightsEnabled: value } })}
                    />
                  </div>
                  <Field label="Символ огонька" htmlFor="wheel-light-symbol">
                    <Select
                      id="wheel-light-symbol"
                      value={lightSymbol}
                      onChange={(event) => void updateWheelConfig({ wheel: { lightSymbol: event.target.value } })}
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
                    value={lightCount}
                    onChange={(value) => void updateWheelConfig({ wheel: { lightCount: value } })}
                  />
                  <RangeField
                    label="Размер огоньков"
                    min={4}
                    max={24}
                    step={1}
                    value={lightSize}
                    onChange={(value) => void updateWheelConfig({ wheel: { lightSize: value } })}
                  />
                  <RangeField
                    label="Отступ от колеса"
                    min={0}
                    max={60}
                    step={1}
                    value={lightOffset}
                    onChange={(value) => void updateWheelConfig({ wheel: { lightOffset: value } })}
                  />
                  <ColorField
                    label="Цвет огоньков"
                    value={lightColor}
                    onChange={(value) => void updateWheelConfig({ wheel: { lightColor: value } })}
                  />
                </div>
              ) : null}
            </Card>
          </div>
        </div>
      )}

      <Sheet open={galleryOpen} onClose={() => setGalleryOpen(false)} title="Изображение в центре колеса">
        <div className="center-gallery">
          {CENTER_PRESETS.map((preset) => (
            <button key={preset.label} type="button" className="center-preset" onClick={() => void setCenter(preset.url)}>
              <img src={preset.url} alt="" />
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
        <Field label="Ссылка на своё изображение" htmlFor="center-url">
          <TextInput
            id="center-url"
            value={centerUrl}
            onChange={(event) => setCenterUrl(event.target.value)}
            placeholder="https://…"
          />
        </Field>
        <div className="sheet-actions">
          <Button type="button" variant="ghost" onClick={() => void setCenter('')}>
            Убрать
          </Button>
          <Button type="button" variant="primary" icon={<ImagePlus size={16} />} onClick={() => void setCenter(centerUrl.trim())}>
            Применить
          </Button>
        </div>
      </Sheet>
    </>
  );
}
