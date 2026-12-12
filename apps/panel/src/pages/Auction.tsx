import { useEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  Gavel,
  ImagePlus,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Rows3,
  ScrollText,
  Settings2,
  Star,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  formatAmount,
  formatMoney,
  type AppSettings,
  type AuctionLotView,
  type AuctionState,
  type Donation,
  type RouletteState,
} from '@obs-widgets/core';
import { api, type WidgetDetail, type WidgetSummary } from '../api';
import { Sheet } from '../components/Sheet';
import { MediaPicker } from '../components/MediaPicker';
import { useConfirm } from '../components/Confirm';
import {
  Button,
  Card,
  ColorField,
  EmptyState,
  Field,
  NumberInput,
  RangeField,
  Select,
  StatusChip,
  Switch,
  TextArea,
  useToast,
} from '../components/ui';

function formatClock(seconds: number): string {
  const total = Math.max(0, Math.min(99 * 3600 + 59 * 60 + 59, Math.ceil(seconds)));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

function parseAmount(value: string): number {
  const parsed = Number(value.replace(/\s/g, '').replace(/[₽₽]/g, '').replace(',', '.'));
  return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed * 100) / 100) : 0;
}

function parseClock(value: string): number {
  const trimmed = value.trim().replace(',', '.');
  if (!trimmed) return 0;
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map((part) => Number(part) || 0);
    if (parts.length === 3) return Math.max(0, Math.round(parts[0]! * 3600 + parts[1]! * 60 + parts[2]!));
    if (parts.length === 2) return Math.max(0, Math.round(parts[0]! * 60 + parts[1]!));
  }
  const seconds = Number(trimmed);
  return Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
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
  const [filter, setFilter] = useState<'free' | 'added'>('free');
  const [nameDraft, setNameDraft] = useState('');
  const [nameEditing, setNameEditing] = useState(false);
  const [extendSeconds, setExtendSeconds] = useState(60);
  const [timerEditing, setTimerEditing] = useState(false);
  const [timerDraft, setTimerDraft] = useState('00:10:00');
  const [timerSettingsOpen, setTimerSettingsOpen] = useState(false);
  const [compactLots, setCompactLots] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [rulesText, setRulesText] = useState('');
  const [rulesOrdered, setRulesOrdered] = useState(false);
  const [rulesFontSize, setRulesFontSize] = useState(15);
  const [rulesSaving, setRulesSaving] = useState(false);
  const [lotDetailsId, setLotDetailsId] = useState<string | null>(null);
  const [spinSeconds, setSpinSeconds] = useState('6');
  const [spinSecondsEditing, setSpinSecondsEditing] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [focusLotId, setFocusLotId] = useState<string | null>(null);
  const repeatTimer = useRef<{ delay: number | null; interval: number | null } | null>(null);
  const timerFocusDraft = useRef('');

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
        api.historyDonations(new URLSearchParams({ limit: '1000', sort: 'date_desc' })),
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
    setExtendSeconds(auction.timer.extendSeconds);
  }, [auction?.timer.extendSeconds]);

  useEffect(() => {
    if (spinSecondsEditing) return;
    const duration = Number((wheelDetail?.config.spin as { duration?: number } | undefined)?.duration ?? 6);
    setSpinSeconds(String(Math.max(1, Math.round(duration))));
  }, [wheelDetail?.config.spin, spinSecondsEditing]);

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

  const acceptedDonationIds = useMemo(() => new Set(auction?.donationIds ?? []), [auction]);
  const donationsById = useMemo(
    () => new Map(donations.map((donation) => [donation.id, donation])),
    [donations],
  );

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

  const auctionDonations = useMemo(
    () => donations.filter((donation) => acceptedDonationIds.has(donation.id)),
    [donations, acceptedDonationIds],
  );

  const visibleDonations = useMemo(() => {
    const list = auctionDonations.filter((donation) => {
      const assigned = assignedByDonation.has(donation.id);
      return filter === 'added' ? assigned : !assigned;
    });
    return [...list].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  }, [auctionDonations, assignedByDonation, filter]);

  const lots = auction?.lots ?? [];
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
  const timerLow = remaining > 0 && remaining <= 120;
  const timerFinished = Boolean(timer) && !timerRunning && remaining <= 0;
  const previousTimerRunning = useRef(false);

  useEffect(() => {
    if (!timerEditing) setTimerDraft(formatClock(remaining));
  }, [remaining, timerEditing]);

  useEffect(() => {
    if (timerRunning) {
      previousTimerRunning.current = true;
      return;
    }
    if (previousTimerRunning.current && timerFinished) {
      previousTimerRunning.current = false;
      toast('Аукцион завершён');
    }
  }, [timerRunning, timerFinished]);

  useEffect(() => () => {
    if (!repeatTimer.current) return;
    if (repeatTimer.current.delay) window.clearTimeout(repeatTimer.current.delay);
    if (repeatTimer.current.interval) window.clearInterval(repeatTimer.current.interval);
    repeatTimer.current = null;
  }, []);

  function stopRepeat() {
    if (!repeatTimer.current) return;
    if (repeatTimer.current.delay) window.clearTimeout(repeatTimer.current.delay);
    if (repeatTimer.current.interval) window.clearInterval(repeatTimer.current.interval);
    repeatTimer.current = null;
  }

  function startRepeat(delta: number) {
    stopRepeat();
    void timerAction('add', { seconds: delta });
    const delay = window.setTimeout(() => {
      const interval = window.setInterval(() => void timerAction('add', { seconds: delta }), 200);
      repeatTimer.current = { delay: null, interval };
    }, 450);
    repeatTimer.current = { delay, interval: null };
  }

  const commitTimer = () => {
    setTimerEditing(false);
    if (timerDraft === timerFocusDraft.current) {
      setTimerDraft(formatClock(remaining));
      return;
    }
    const seconds = parseClock(timerDraft);
    setTimerDraft(formatClock(seconds));
    void timerAction('set', { duration: seconds });
  };

  const focusTimer = () => {
    if (timerEditing) return;
    const draft = formatClock(remaining);
    setTimerEditing(true);
    setTimerDraft(draft);
    timerFocusDraft.current = draft;
  };

  const blurTimer = (event: FocusEvent<HTMLDivElement>) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    commitTimer();
  };

  const updateTimerPart = (index: number, raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    const limit = index === 0 ? 99 : 59;
    const value = digits === '' ? '' : String(Math.min(limit, Number(digits)));
    const parts = timerDraft.split(':');
    while (parts.length < 3) parts.push('00');
    parts[index] = value;
    setTimerDraft(parts.join(':'));
  };

  const setMode = (next: 'auction' | 'wheel') => {
    setView(next);
    const params = new URLSearchParams(searchParams);
    if (next === 'wheel') params.set('view', 'wheel');
    else params.delete('view');
    setSearchParams(params, { replace: true });
  };

  const openRules = () => {
    if (auction) {
      setRulesText(auction.rules.text);
      setRulesOrdered(auction.rules.ordered);
      setRulesFontSize(auction.rules.fontSize);
    }
    setRulesOpen((open) => !open);
  };

  const saveRules = async () => {
    setRulesSaving(true);
    try {
      const state = await api.setAuctionRules({
        text: rulesText,
        ordered: rulesOrdered,
        fontSize: rulesFontSize,
      });
      setAuction(state);
      toast('Правила аукциона сохранены');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setRulesSaving(false);
    }
  };

  const insertRuleLine = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || !rulesOrdered) return;
    event.preventDefault();
    const lines = rulesText.split('\n');
    const last = lines[lines.length - 1] ?? '';
    const match = /^(\d+)\./.exec(last.trim());
    const next = match ? Number(match[1]) + 1 : lines.filter((line) => line.trim()).length + 1;
    setRulesText(`${rulesText}${rulesText.endsWith('\n') || rulesText === '' ? '' : '\n'}${next}. `);
  };

  const saveName = async () => {
    if (!auction) return;
    const name = nameDraft.trim() || 'Аукцион';
    setNameEditing(false);
    if (name === auction.name) {
      setNameDraft(name);
      return;
    }
    try {
      const state = await api.setAuctionName(name);
      setAuction(state);
      setNameDraft(state.name);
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
      const moved = assignedByDonation.has(donationId);
      setAuction(await api.assignAuctionDonation(lotId, donationId));
      toast(moved ? 'Донат перемещён в другой лот' : 'Донат добавлен в лот');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const unassign = async (lotId: string, donationId: string) => {
    try {
      setAuction(await api.removeAuctionContribution(lotId, donationId));
      toast('Донат возвращён в свободные');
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
      const winnerLot = wheelState?.winnerId
        ? auction.lots.find((lot) => lot.id === wheelState.winnerId)
        : wheelState?.winner
          ? auction.lots.find((lot) => lot.title === wheelState.winner)
          : undefined;
      const state = await api.finishAuction(winnerLot ? 'wheel' : 'direct', winnerLot?.id);
      setAuction(state);
      if (wheel) {
        try {
          const result = await api.action(wheel.id, 'reset');
          if (result.state) setWheelState(result.state as RouletteState);
        } catch {
          // колесо можно сбросить вручную
        }
      }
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
      if (wheel) {
        try {
          const result = await api.action(wheel.id, 'reset');
          if (result.state) setWheelState(result.state as RouletteState);
        } catch {
          // колесо можно сбросить вручную
        }
      }
      toast('Новый аукцион создан');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    }
  };

  const wheelAction = async (action: 'spin' | 'pause' | 'reset') => {
    if (!wheel) return;
    setBusy(action);
    try {
      const result = await api.action(wheel.id, action);
      if (result.state) setWheelState(result.state as RouletteState);
      if (action === 'spin') toast('Колесо запущено');
      else if (action === 'pause') toast('Прокрут остановлен');
      else toast('Рерол выполнен');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const refreshWheel = async () => {
    if (!wheel) return;
    setBusy('refresh');
    try {
      const result = await api.action(wheel.id, 'reset');
      if (result.state) setWheelState(result.state as RouletteState);
      setWheelKey((key) => key + 1);
      toast('Колесо обновлено');
    } catch (reason) {
      toast((reason as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const commitSpinSeconds = () => {
    const seconds = Math.max(1, Math.min(60, Math.round(Number(spinSeconds) || 6)));
    setSpinSeconds(String(seconds));
    if (wheel) void updateWheelConfig({ spin: { duration: seconds } });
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
  const autoSpin = Boolean((wheelDetail?.config as { autoSpin?: boolean } | undefined)?.autoSpin ?? true);
  const wheelSpinning = Boolean(wheelState?.spinning);
  const wheelPending = wheelState?.pending ?? 0;
  const wheelWinner = wheelState?.winner ?? null;
  const wheelRoundActive = Boolean(wheelState?.roundActive) || wheelSpinning || wheelPending > 0;
  const wheelLocked = wheelRoundActive || Boolean(wheelWinner);
  const lightsEnabled = Boolean((wheelDetail?.config.wheel as { lightsEnabled?: boolean } | undefined)?.lightsEnabled ?? true);
  const lightSymbol = String((wheelDetail?.config.wheel as { lightSymbol?: string } | undefined)?.lightSymbol ?? '★');
  const lightCount = Number((wheelDetail?.config.wheel as { lightCount?: number } | undefined)?.lightCount ?? 18);
  const lightSize = Number((wheelDetail?.config.wheel as { lightSize?: number } | undefined)?.lightSize ?? 10);
  const lightOffset = Number((wheelDetail?.config.wheel as { lightOffset?: number } | undefined)?.lightOffset ?? 0);
  const lightColor = String((wheelDetail?.config.wheel as { lightColor?: string } | undefined)?.lightColor ?? '#FFD166');
  const timerParts = timerDraft.split(':');
  while (timerParts.length < 3) timerParts.push('00');
  const detailsLot = lotDetailsId ? lots.find((lot) => lot.id === lotDetailsId) ?? null : null;
  const detailsContributions = detailsLot
    ? (auction?.contributions ?? [])
        .filter((contribution) => contribution.lotId === detailsLot.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    : [];

  return (
    <>
      <header className="page-head auction-head">
        <div className="auction-head-main">
          <div className="auction-head-title">
            <span className="auction-number">#{auction?.number ?? 1}</span>
            {nameEditing ? (
              <input
                className="auction-title-input"
                autoFocus
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                onFocus={(event) => event.currentTarget.select()}
                onBlur={() => void saveName()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur();
                }}
                aria-label="Название аукциона"
              />
            ) : (
              <button
                type="button"
                className="auction-title-button"
                onClick={() => {
                  setNameDraft(auction?.name ?? 'Аукцион');
                  setNameEditing(true);
                }}
              >
                {auction?.name || 'Аукцион'}
                <Pencil size={14} />
              </button>
            )}
            <StatusChip tone={auction?.active ? 'ok' : 'muted'}>
              {auction?.active ? 'приём' : 'пауза'}
            </StatusChip>
          </div>
          <div className="auction-head-stats">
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
          </div>
          <div className="auction-head-donations">
            <Switch
              checked={Boolean(auction?.active)}
              onChange={() => void api.setAuctionActive(!auction?.active).then(setAuction)}
              label="Приём донатов"
            />
          </div>
        </div>
        <div className="page-actions">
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
        </div>
      </header>

      {error ? <Card className="danger-card">{error}</Card> : null}

      {view === 'auction' ? (
        <div
          className={`auction-work ${settings?.auction.backgroundImage ? 'has-bg' : ''} ${rulesOpen ? 'has-rules' : ''}`.trim()}
          style={{
            '--auction-background-image': settings?.auction.backgroundImage
              ? `url("${settings.auction.backgroundImage.replace(/"/g, '\\"')}")`
              : 'none',
            '--auction-background-opacity': String(settings?.auction.backgroundOpacity ?? 0.35),
            '--auction-background-blur': `${settings?.auction.backgroundBlur ?? 18}px`,
          } as React.CSSProperties}
        >
          {rulesOpen ? (
            <Card className="auction-rules-panel">
              <section className="auction-rules" aria-label="Правила аукциона">
                <div className="auction-rules-head">
                  <strong>Правила аукциона</strong>
                  <span>{rulesText.length} / 8000</span>
                </div>
                <TextArea
                  rows={7}
                  value={rulesText}
                  maxLength={8000}
                  placeholder="Напишите правила аукциона. Можно включить нумерацию."
                  onChange={(event) => setRulesText(event.target.value)}
                  onKeyDown={insertRuleLine}
                  aria-label="Текст правил аукциона"
                />
                <div className="auction-rules-controls">
                  <Switch
                    checked={rulesOrdered}
                    onChange={setRulesOrdered}
                    label="Нумерация"
                  />
                  <label className="auction-rules-size">
                    Размер текста
                    <NumberInput
                      min={11}
                      max={32}
                      value={rulesFontSize}
                      onChange={setRulesFontSize}
                      aria-label="Размер текста правил"
                    />
                  </label>
                  <Button size="sm" variant="primary" loading={rulesSaving} onClick={() => void saveRules()}>
                    Сохранить
                  </Button>
                </div>
                {rulesText.trim() ? (
                  <div className="auction-rules-preview" style={{ fontSize: `${rulesFontSize}px` }}>
                    {rulesOrdered ? (
                      <ol>
                        {rulesText
                          .split('\n')
                          .map((line) => line.replace(/^\s*\d+[.)]\s*/, '').trim())
                          .filter(Boolean)
                          .map((line, index) => (
                            <li key={`${index}-${line}`}>{line}</li>
                          ))}
                      </ol>
                    ) : (
                      rulesText
                    )}
                  </div>
                ) : null}
              </section>
            </Card>
          ) : null}

          <Card className="auction-lots-panel">
            <div className="auction-toolbar">
              <div>
                <h2 className="card-title">Лоты</h2>
              </div>
              <div className="auction-toolbar-actions">
                <Button
                  size="sm"
                  variant={rulesOpen ? 'secondary' : 'ghost'}
                  icon={<ScrollText size={14} />}
                  aria-expanded={rulesOpen}
                  onClick={openRules}
                >
                  Правила
                </Button>
                <Button
                  size="sm"
                  variant={compactLots ? 'secondary' : 'ghost'}
                  icon={<Rows3 size={14} />}
                  aria-pressed={compactLots}
                  onClick={() => setCompactLots((value) => !value)}
                >
                  Компактно
                </Button>
                <Button size="sm" variant="ghost" icon={<Plus size={14} />} loading={busy === 'add-lot'} onClick={() => void addEmptyLot()}>
                  Лот
                </Button>
              </div>
            </div>

            {auction && auction.lots.length === 0 ? (
              <EmptyState
                icon={<Gavel size={26} />}
                title="Лотов пока нет"
                text="Нажмите «+ Лот» или создайте лот из свободного доната справа."
              />
            ) : null}

            <div className={`lot-list ${compactLots ? 'compact' : ''}`.trim()}>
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
                      key={`${lot.id}:${lot.total}`}
                      className="lot-sum-input"
                      inputMode="decimal"
                      maxLength={14}
                      defaultValue={formatAmount(lot.total, Number.isInteger(lot.total) ? 0 : 2)}
                      onFocus={(event) => {
                        event.currentTarget.value = '';
                      }}
                      onInput={(event) => {
                        const input = event.currentTarget;
                        const cleaned = input.value.replace(/[^\d.,]/g, '');
                        if (input.value !== cleaned) input.value = cleaned;
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur();
                      }}
                      onBlur={(event) => {
                        const raw = event.target.value.trim();
                        if (!raw) {
                          event.target.value = formatAmount(lot.total, Number.isInteger(lot.total) ? 0 : 2);
                          return;
                        }
                        const total = parseAmount(raw);
                        event.target.value = formatAmount(total, Number.isInteger(total) ? 0 : 2);
                        if (total !== lot.total) {
                          void api
                            .setAuctionLotTotal(lot.id, total)
                            .then(setAuction)
                            .catch((reason: Error) => toast(reason.message, 'error'));
                        }
                      }}
                      aria-label="Сумма лота"
                    />
                    <span className="lot-currency">₽</span>
                  </div>

                  {showChances ? (
                    <div className="lot-chance">
                      <strong>{lot.chance.toFixed(1).replace('.', ',')}%</strong>
                    </div>
                  ) : (
                    <div className="lot-chance" />
                  )}

                  <div className="lot-row-actions">
                    <button
                      type="button"
                      className="lot-action-btn"
                      aria-label="Донаты лота"
                      onClick={() => setLotDetailsId(lot.id)}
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
              <div className={`auction-timer ${timerLow ? 'low' : ''}`}>
                <div className="auction-timer-head">
                  <span>До конца аукциона</span>
                </div>
                {timerFinished ? (
                  <div className="auction-finished">Аукцион завершён</div>
                ) : (
                  <div className="auction-timer-clock" onFocus={focusTimer} onBlur={blurTimer}>
                    <input
                      className="auction-clock-part"
                      inputMode="numeric"
                      maxLength={2}
                      value={timerParts[0] ?? '00'}
                      onChange={(event) => updateTimerPart(0, event.target.value)}
                      onFocus={(event) => event.currentTarget.select()}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur();
                      }}
                      aria-label="Часы"
                    />
                    <span className="auction-clock-sep">:</span>
                    <input
                      className="auction-clock-part"
                      inputMode="numeric"
                      maxLength={2}
                      value={timerParts[1] ?? '00'}
                      onChange={(event) => updateTimerPart(1, event.target.value)}
                      onFocus={(event) => event.currentTarget.select()}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur();
                      }}
                      aria-label="Минуты"
                    />
                    <span className="auction-clock-sep">:</span>
                    <input
                      className="auction-clock-part"
                      inputMode="numeric"
                      maxLength={2}
                      value={timerParts[2] ?? '00'}
                      onChange={(event) => updateTimerPart(2, event.target.value)}
                      onFocus={(event) => event.currentTarget.select()}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur();
                      }}
                      aria-label="Секунды"
                    />
                  </div>
                )}

                <div className="auction-timer-main-actions">
                  <Button
                    variant={timerRunning ? 'secondary' : 'primary'}
                    icon={timerRunning ? <Pause size={16} /> : <Play size={16} />}
                    onClick={() => void timerAction(timerRunning ? 'pause' : 'start')}
                  >
                    {timerRunning ? 'Пауза' : 'Старт'}
                  </Button>
                  <Button variant="ghost" icon={<RotateCcw size={16} />} onClick={() => void timerAction('reset')}>
                    Сброс
                  </Button>
                </div>

                <div className="auction-timer-step-actions">
                  <Button
                    variant="ghost"
                    icon={<Minus size={14} />}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      startRepeat(-600);
                    }}
                    onPointerUp={stopRepeat}
                    onPointerLeave={stopRepeat}
                    onPointerCancel={stopRepeat}
                  >
                    10 мин
                  </Button>
                  <Button
                    variant="ghost"
                    icon={<Plus size={14} />}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      startRepeat(600);
                    }}
                    onPointerUp={stopRepeat}
                    onPointerLeave={stopRepeat}
                    onPointerCancel={stopRepeat}
                  >
                    10 мин
                  </Button>
                </div>

                <div className="auction-timer-step-actions">
                  <Button
                    variant="ghost"
                    icon={<Minus size={14} />}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      startRepeat(-60);
                    }}
                    onPointerUp={stopRepeat}
                    onPointerLeave={stopRepeat}
                    onPointerCancel={stopRepeat}
                  >
                    1 мин
                  </Button>
                  <Button
                    variant="ghost"
                    icon={<Plus size={14} />}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      startRepeat(60);
                    }}
                    onPointerUp={stopRepeat}
                    onPointerLeave={stopRepeat}
                    onPointerCancel={stopRepeat}
                  >
                    1 мин
                  </Button>
                </div>

                <button
                  type="button"
                  className={`auction-timer-extra-toggle ${timerSettingsOpen ? 'open' : ''}`}
                  onClick={() => setTimerSettingsOpen((open) => !open)}
                >
                  <span>
                    <Settings2 size={14} />
                    Автопродление {timer?.autoExtend ? `· +${extendSeconds} с` : '· выкл'}
                  </span>
                  <ChevronDown size={14} className={timerSettingsOpen ? 'open' : ''} />
                </button>
                {timerSettingsOpen ? (
                  <div className="auction-timer-settings">
                    <Switch
                      checked={Boolean(timer?.autoExtend)}
                      label="Автопродление"
                      onChange={(value) => void timerAction('config', { autoExtend: value })}
                    />
                    <label>
                      + сек
                      <NumberInput
                        min={0}
                        max={600}
                        value={extendSeconds}
                        onChange={setExtendSeconds}
                        onCommit={(value) => void timerAction('config', { extendSeconds: value })}
                        aria-label="Секунды автопродления"
                      />
                    </label>
                  </div>
                ) : null}
              </div>

              <div className="auction-summary-actions">
                <Button size="sm" variant="ghost" onClick={() => void startNewAuction()}>
                  Новый аукцион
                </Button>
              </div>
            </Card>

            <Card className="auction-feed">
              <div className="auction-feed-head">
                <h2 className="card-title">Донаты</h2>
                <div className="segmented segmented-accent auction-feed-tabs" role="group" aria-label="Донаты">
                  <button
                    type="button"
                    className={filter === 'free' ? 'on' : ''}
                    onClick={() => setFilter('free')}
                  >
                    Новые
                  </button>
                  <button
                    type="button"
                    className={filter === 'added' ? 'on' : ''}
                    onClick={() => setFilter('added')}
                  >
                    Записанные
                  </button>
                </div>
              </div>

              {visibleDonations.length === 0 ? (
                <EmptyState
                  icon={<Gavel size={22} />}
                  title={filter === 'added' ? 'Записанных донатов нет' : 'Новых донатов нет'}
                  text={
                    filter === 'added'
                      ? 'Донаты, добавленные в лоты, появятся здесь.'
                      : 'Новые донаты появятся здесь, когда приём включён.'
                  }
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
                          <>
                            <span className="assigned-chip">
                              <CheckCircle2 size={14} />
                              {lot.title}
                              <button type="button" aria-label="Убрать из лота" onClick={() => void unassign(lot.id, donation.id)}>
                                <X size={13} />
                              </button>
                            </span>
                            {lots.some((item) => item.id !== lot.id && item.status === 'active') ? (
                              <Select
                                value=""
                                aria-label="Переместить донат в другой лот"
                                onChange={(event) => {
                                  if (event.target.value) void assign(event.target.value, donation.id);
                                }}
                              >
                                <option value="">Переместить…</option>
                                {lots
                                  .filter((item) => item.id !== lot.id && item.status === 'active')
                                  .map((item) => (
                                    <option key={item.id} value={item.id}>
                                      {item.title}
                                    </option>
                                  ))}
                              </Select>
                            ) : null}
                          </>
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
          <div className="auction-wheel-stage">
            {wheelDetail ? (
              <iframe
                key={wheelKey}
                ref={iframeRef}
                title="Колесо удачи"
                src={`${wheelDetail.url}?embed=1&always=1&v=${wheelKey}`}
              />
            ) : (
              <div className="wheel-loading">Создаём колесо…</div>
            )}
          </div>

          <div className="auction-wheel-side">
            <div className="auction-wheel-controls">
              <div className="auction-wheel-actions">
                {wheelSpinning ? (
                  <Button
                    variant="secondary"
                    icon={<Pause size={16} />}
                    loading={busy === 'pause'}
                    onClick={() => void wheelAction('pause')}
                  >
                    Пауза
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    icon={<Trophy size={16} />}
                    loading={busy === 'spin'}
                    disabled={lots.length === 0 || Boolean(wheelWinner)}
                    onClick={() => void wheelAction('spin')}
                  >
                    Крутить
                  </Button>
                )}
                <Button icon={<RotateCcw size={16} />} loading={busy === 'reset'} onClick={() => void wheelAction('reset')}>
                  Рерол
                </Button>
                <Button icon={<RotateCcw size={14} />} loading={busy === 'refresh'} onClick={() => void refreshWheel()}>
                  Обновить
                </Button>
              </div>
              <div className="segmented segmented-accent auction-wheel-format" role="group" aria-label="Формат колеса">
                <button
                  type="button"
                  className={wheelFormat === 'normal' ? 'on' : ''}
                  disabled={wheelLocked}
                  onClick={() => void updateWheelConfig({ format: 'normal' })}
                >
                  Обычный
                </button>
                <button
                  type="button"
                  className={wheelFormat === 'dropout' ? 'on' : ''}
                  disabled={wheelLocked}
                  onClick={() => void updateWheelConfig({ format: 'dropout' })}
                >
                  Выбывание
                </button>
              </div>
              <div className="auction-wheel-auto">
                <div className="segmented segmented-accent auction-auto-toggle" role="group" aria-label="Автопрокрутка">
                  <button
                    type="button"
                    className={autoSpin ? 'on' : ''}
                    onClick={() => void updateWheelConfig({ autoSpin: !autoSpin })}
                  >
                    Авто
                  </button>
                </div>
                <label className="auction-spin-seconds">
                  <span>Секунд</span>
                  <input
                    inputMode="numeric"
                    value={spinSeconds}
                    onFocus={(event) => {
                      setSpinSecondsEditing(true);
                      event.currentTarget.select();
                    }}
                    onChange={(event) => setSpinSeconds(event.target.value.replace(/\D/g, '').slice(0, 2))}
                    onBlur={() => {
                      setSpinSecondsEditing(false);
                      commitSpinSeconds();
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur();
                    }}
                    aria-label="Секунды прокрута"
                  />
                </label>
              </div>
            </div>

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
                      <span className="participant-chance">{lot.chance.toFixed(1).replace('.', ',')}%</span>
                    </div>
                  );
                })}
              </div>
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

      <Sheet
        open={Boolean(detailsLot)}
        onClose={() => setLotDetailsId(null)}
        title={detailsLot ? `Донаты лота «${detailsLot.title}»` : 'Донаты лота'}
      >
        {detailsContributions.length === 0 ? (
          <p className="muted">В этом лоте пока нет донатов.</p>
        ) : (
          <>
            <div className="lot-donations-summary">
              <span>{detailsContributions.length} донатов</span>
              <strong>{formatMoney(detailsLot?.total ?? 0, 'RUB')}</strong>
            </div>
            <div className="lot-donations-list">
              {detailsContributions.map((contribution) => {
                const donation = donationsById.get(contribution.donationId);
                return (
                  <article className="lot-donation-row" key={contribution.id}>
                    <div className="lot-donation-main">
                      <strong>{donation?.donorName ?? 'Донат'}</strong>
                      <p>{donation?.message?.trim() || 'Без сообщения'}</p>
                    </div>
                    <div className="lot-donation-meta">
                      <strong>{formatMoney(contribution.amount, 'RUB')}</strong>
                      <span>
                        {new Date(donation?.occurredAt ?? contribution.createdAt).toLocaleString('ru-RU', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </Sheet>

      <Sheet open={galleryOpen} onClose={() => setGalleryOpen(false)} title="Изображение в центре колеса">
        <div className="center-gallery">
          {CENTER_PRESETS.map((preset) => (
            <button key={preset.label} type="button" className="center-preset" onClick={() => void setCenter(preset.url)}>
              <img src={preset.url} alt="" />
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
        <MediaPicker
          label="Изображение в центре"
          value={centerUrl}
          onChange={(url) => {
            setCenterUrl(url);
            void setCenter(url);
          }}
        />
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
