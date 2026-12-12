import '../shared/appearance.css';
import { applyPanelAppearance, type PanelAppearance } from '../shared/appearance';
import { designPreview, shouldApplyLiveState } from '../shared/design';
import { applyTextPositions, enableTextMove } from '../shared/text-move';

type TimeFormat = 'hhmmss' | 'ddhhmmss';
type ViewMode = 'full' | 'price' | 'goal';

type WidgetAppearance = PanelAppearance;

type WidgetState = {
  remaining: number;
  paused: boolean;
  running: boolean;
  price: number;
  currency: string;
  goalRaised: number;
  goalMax: number;
  goalEnabled: boolean;
  goalLabel: string;
  timerBarMax: number;
  goalPct: number;
  timeFormat: TimeFormat;
  showTimerBar: boolean;
  showPrice: boolean;
  priceX: number;
  priceY: number;
  priceBackground: boolean;
  priceOpacity: number;
  priceTint: string;
  captionSize: number;
  panelBackground: boolean;
  donationOverlay: boolean;
  donationHold: number;
  donationSpeed: number;
  endedMessage: string;
  caption: string;
  appearance: WidgetAppearance;
};

type DonationPayload = {
  donationId: string;
  name: string;
  amount: number;
  currency: string;
  seconds: number;
  counted: boolean;
};

const SYMBOLS: Record<string, string> = {
  RUB: '₽',
  USD: '$',
  EUR: '€',
  UAH: '₴',
  KZT: '₸',
  BYN: 'Br',
};

const search = new URLSearchParams(location.search);
const viewParam = search.get('view');
const viewMode: ViewMode =
  viewParam === 'price' || viewParam === 'goal' ? viewParam : 'full';
const isPreview = location.pathname.startsWith('/preview/');
const sceneBackdrop = isPreview || search.get('scene') === '1';
const demoMode = isPreview || search.get('demo') === '1';
const designMode = designPreview;

const panel = document.querySelector<HTMLElement>('.panel')!;
const stage = document.querySelector<HTMLElement>('.stage')!;
const priceEl = document.getElementById('price')!;
const timerEl = document.getElementById('timer')!;
const timerBar = document.getElementById('timerBar')!;
const endedEl = document.getElementById('ended')!;
const captionEl = document.getElementById('caption')!;
const priceValue = document.getElementById('priceValue')!;
const priceCurrency = document.getElementById('priceCurrency')!;
const timerFill = document.getElementById('timerFill')!;
const goalEl = document.getElementById('goal')!;
const goalLabel = document.getElementById('goalLabel')!;
const goalValue = document.getElementById('goalValue')!;
const goalFill = document.getElementById('goalFill')!;
const timerEvent = document.getElementById('timerEvent')!;
const eventBadge = document.getElementById('eventBadge')!;
const eventName = document.getElementById('eventName')!;
const eventTime = document.getElementById('eventTime')!;
const eventAmount = document.getElementById('eventAmount')!;
const statusEl = document.getElementById('status')!;

document.body.classList.add(`view-${viewMode}`);
if (sceneBackdrop) document.body.classList.add('preview-scene');

let state: WidgetState | null = null;
let baseRemaining = 0;
let baseTimestamp = performance.now();
let running = false;
let priceDragging = false;
let priceFlickerTimer: number | null = null;
let priceFlickerEnabled = false;
let priceFlickerInterval = 6;
let lastTimerText = '';

function setPriceFlicker(enabled: boolean, interval: number): void {
  priceFlickerInterval = interval;
  if (enabled === priceFlickerEnabled) {
    if (enabled && priceFlickerTimer === null) schedulePriceFlicker();
    return;
  }
  priceFlickerEnabled = enabled;
  if (!enabled) {
    if (priceFlickerTimer !== null) window.clearTimeout(priceFlickerTimer);
    priceFlickerTimer = null;
    priceEl.classList.remove('price-flicker');
    return;
  }
  schedulePriceFlicker();
}

function schedulePriceFlicker(): void {
  if (!priceFlickerEnabled || priceFlickerTimer !== null) return;
  const delay = designMode
    ? 5000 + Math.random() * 5000
    : Math.max(3, priceFlickerInterval) * 60_000 * (0.7 + Math.random() * 0.6);
  priceFlickerTimer = window.setTimeout(() => {
    priceFlickerTimer = null;
    priceEl.classList.add('price-flicker');
    window.setTimeout(() => {
      priceEl.classList.remove('price-flicker');
      schedulePriceFlicker();
    }, 1800);
  }, delay);
}

function updateTimerText(value: number): void {
  const text = formatTimer(value, state?.timeFormat ?? 'hhmmss');
  if (text === lastTimerText) return;
  lastTimerText = text;
  timerEl.innerHTML = [...text]
    .map((char) => (char === ':' ? '<span class="colon">:</span>' : char))
    .join('');
}

const token = location.pathname.split('/').filter(Boolean)[1] ?? '';
const eventQueue: DonationPayload[] = [];
let eventBusy = false;

const PREVIEW_STATE: WidgetState = {
  remaining: 1830,
  paused: false,
  running: true,
  price: 50,
  currency: 'RUB',
  goalRaised: 3250,
  goalMax: 10000,
  goalEnabled: true,
  goalLabel: 'Цель',
  timerBarMax: 86400,
  goalPct: 32.5,
  timeFormat: 'hhmmss',
  showTimerBar: true,
  showPrice: false,
  priceX: 50,
  priceY: 50,
  priceBackground: true,
  priceOpacity: 0.35,
  priceTint: '#17121F',
  captionSize: 15,
  panelBackground: true,
  donationOverlay: true,
  donationHold: 2.7,
  donationSpeed: 320,
  endedMessage: 'время вышло!',
  caption: 'до конца эфира',
  appearance: { accent: '#A78BFA', text: '#F2EDE7', glass: 0.55, tint: '#17121F', tinted: true },
};

const DEMO_DONATIONS: DonationPayload[] = [
  { donationId: 'demo-1', name: 'Nikita', amount: 500, currency: 'RUB', seconds: 600, counted: true },
  { donationId: 'demo-2', name: 'Mira', amount: 150, currency: 'RUB', seconds: 180, counted: true },
];

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function formatTimer(total: number, mode: TimeFormat): string {
  const seconds = Math.max(0, Math.ceil(total));
  if (mode === 'ddhhmmss') {
    const days = Math.floor(seconds / 86_400);
    const hours = Math.floor((seconds % 86_400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = seconds % 60;
    return `${pad(days)}:${pad(hours)}:${pad(minutes)}:${pad(rest)}`;
  }
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return `${pad(hours)}:${pad(minutes)}:${pad(rest)}`;
}

function formatAmount(value: number): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(value);
}

function symbol(currency: string): string {
  return SYMBOLS[currency.toUpperCase()] ?? currency.toUpperCase();
}

function percent(value: number, max: number): number {
  if (!Number.isFinite(max) || max <= 0) return 0;
  return Math.min(100, Math.max(0, (value / max) * 100));
}

function applyAppearance(appearance: WidgetAppearance): void {
  applyPanelAppearance(appearance, { radius: 36 });
}

function applyState(next: WidgetState): void {
  state = next;
  baseRemaining = next.remaining;
  baseTimestamp = performance.now();
  running = next.running;
  applyAppearance(next.appearance);

  const root = document.documentElement.style;
  if (!priceDragging) {
    root.setProperty('--price-x', String(next.priceX ?? 50));
    root.setProperty('--price-y', String(next.priceY ?? 50));
  }
  root.setProperty('--price-alpha', String(next.priceOpacity ?? 0.35));
  root.setProperty('--price-tint', next.priceTint ?? '#17121F');
  root.setProperty('--caption-size', `${next.captionSize ?? 15}px`);
  const border = next.appearance?.priceBorderEffect ?? 'solid';
  root.setProperty('--price-outline-width', `${next.appearance?.priceBorderWidth ?? 1}px`);
  root.setProperty(
    '--price-outline-color',
    next.appearance?.priceBorderColor ?? 'rgba(255,255,255,0.28)',
  );
  priceEl.dataset.effect = border;
  setPriceFlicker(border === 'flicker', next.appearance?.priceBorderInterval ?? 6);
  root.setProperty('--event-speed', `${next.donationSpeed ?? 320}ms`);

  priceValue.textContent = formatAmount(next.price);
  priceCurrency.textContent = symbol(next.currency);

  const money = symbol(next.currency);
  goalLabel.textContent = next.goalLabel;
  goalValue.textContent = `${formatAmount(next.goalRaised)} / ${formatAmount(next.goalMax)} ${money}`;
  goalFill.style.width = `${next.goalPct}%`;

  priceEl.hidden = viewMode === 'price' ? false : viewMode === 'full' ? !next.showPrice : true;
  goalEl.hidden = viewMode === 'goal' ? false : !next.goalEnabled;
  timerBar.hidden = !next.showTimerBar;

  panel.classList.toggle('no-bg', !next.panelBackground);
  panel.classList.toggle('no-image', !next.appearance.backgroundImage?.trim());
  priceEl.classList.toggle('no-bg', !next.priceBackground);

  endedEl.textContent = next.endedMessage;
  captionEl.textContent = next.caption;
  captionEl.hidden = !next.caption.trim();
  applyTextPositions(
    panel,
    [
      { key: 'caption', element: captionEl },
      { key: 'timer', element: timerEl },
    ],
    next.appearance,
  );
  endedEl.hidden = next.remaining > 0;
  panel.classList.toggle('ended', next.remaining <= 0);
}

function currentLeft(): number {
  if (!state) return 0;
  if (!running) return Math.max(0, baseRemaining);
  return Math.max(0, baseRemaining - (performance.now() - baseTimestamp) / 1000);
}

let lastPaint = 0;
function paint(now: number): void {
  if (now - lastPaint > 90) {
    lastPaint = now;
    if (isPreview && currentLeft() <= 0) {
      baseRemaining = PREVIEW_STATE.remaining;
      baseTimestamp = performance.now();
    }
    const left = currentLeft();
    const mode = state?.timeFormat ?? 'hhmmss';

    updateTimerText(left);
    timerEl.classList.toggle('long', left >= 3600);
    timerEl.classList.toggle('dd', mode === 'ddhhmmss');
    panel.classList.toggle('low', left > 0 && left <= 60);
    panel.classList.toggle('ended', left <= 0);
    endedEl.hidden = left > 0;
    timerFill.style.width = `${percent(left, state?.timerBarMax ?? 86_400)}%`;
  }
  requestAnimationFrame(paint);
}
requestAnimationFrame(paint);

const stageSize =
  viewMode === 'price'
    ? { w: 640, h: 220 }
    : viewMode === 'goal'
      ? { w: 960, h: 260 }
      : { w: 1920, h: 1080 };

function fit(): void {
  const scale = Math.min(window.innerWidth / stageSize.w, window.innerHeight / stageSize.h);
  const root = document.documentElement.style;
  root.setProperty('--scale', String(scale));
  root.setProperty('--stage-w', `${stageSize.w}px`);
  root.setProperty('--stage-h', `${stageSize.h}px`);
}
window.addEventListener('resize', fit);
fit();

// Перетаскивание цены прямо на превью в панели.
if (designMode) {
  document.body.classList.add('price-draggable');
  let dragging = false;

  const movePrice = (clientX: number, clientY: number) => {
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((clientY - rect.top) / rect.height) * 100));
    document.documentElement.style.setProperty('--price-x', x.toFixed(2));
    document.documentElement.style.setProperty('--price-y', y.toFixed(2));
    window.parent.postMessage({ type: 'preview-price-position', x, y }, '*');
  };

  priceEl.addEventListener('pointerdown', (event) => {
    dragging = true;
    priceDragging = true;
    try {
      priceEl.setPointerCapture(event.pointerId);
    } catch {
      // синтетическое событие без реального указателя
    }
    event.preventDefault();
    movePrice(event.clientX, event.clientY);
  });
  priceEl.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    movePrice(event.clientX, event.clientY);
  });
  const stop = (event: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    try {
      if (priceEl.hasPointerCapture(event.pointerId)) priceEl.releasePointerCapture(event.pointerId);
    } catch {
      // синтетическое событие без реального указателя
    }
    window.setTimeout(() => {
      priceDragging = false;
    }, 400);
  };
  priceEl.addEventListener('pointerup', stop);
  priceEl.addEventListener('pointercancel', stop);
}

let stopTextMove: (() => void) | null = null;
function setTextMoveMode(enabled: boolean): void {
  if (enabled) {
    stopTextMove?.();
    stopTextMove = enableTextMove(panel, [
      { key: 'caption', element: captionEl },
      { key: 'timer', element: timerEl },
    ]);
  } else {
    stopTextMove?.();
    stopTextMove = null;
  }
}

function nextEvent(): void {
  const item = eventQueue.shift();
  if (!item) {
    eventBusy = false;
    return;
  }
  if (viewMode !== 'full' || !state?.donationOverlay) {
    eventBusy = false;
    return;
  }

  eventBusy = true;
  eventBadge.hidden = item.counted;
  eventName.textContent = item.name;
  const human =
    item.seconds >= 60
      ? `${Math.floor(item.seconds / 60)}:${pad(item.seconds % 60)}`
      : `${item.seconds} сек`;
  eventTime.textContent = `+${human}`;
  eventAmount.textContent = `${formatAmount(item.amount)} ${symbol(item.currency)}`;

  timerEvent.hidden = false;
  panel.classList.remove('eventing');
  void timerEvent.offsetWidth;
  panel.classList.add('eventing');

  const hold = Math.max(1000, (state?.donationHold ?? 2.7) * 1000);
  window.setTimeout(() => {
    panel.classList.remove('eventing');
    timerEvent.hidden = true;
    window.setTimeout(nextEvent, 200);
  }, hold);
}

function enqueueEvent(payload: DonationPayload): void {
  if (viewMode !== 'full' || !state?.donationOverlay) return;
  eventQueue.push(payload);
  if (!eventBusy) nextEvent();
}

function handleEvent(payload: { kind: string; data: unknown }): void {
  if (payload.kind === 'donation' || payload.kind === 'donation-replay') {
    enqueueEvent(payload.data as DonationPayload);
  }
  if (payload.kind === 'price-changed') {
    const data = payload.data as { price: number; currency: string };
    priceValue.textContent = formatAmount(data.price);
    priceCurrency.textContent = symbol(data.currency);
  }
  if (payload.kind === 'refresh') {
    window.location.reload();
  }
}

function getPath(source: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object' && !Array.isArray(acc)) {
      return (acc as Record<string, unknown>)[key];
    }
    return undefined;
  }, source);
}

function applyPreviewConfig(config: Record<string, unknown>): void {
  if (!state) return;
  const glass = getPath(config, 'appearance.glass');
  const tint = getPath(config, 'appearance.tint');
  const tinted = getPath(config, 'appearance.tinted');
  const accent = getPath(config, 'appearance.accent');
  const text = getPath(config, 'appearance.text');
  const background = getPath(config, 'appearance.background');
  const showPrice = getPath(config, 'appearance.showPrice') ?? getPath(config, 'timer.showPrice');
  const priceX = getPath(config, 'appearance.priceX');
  const priceY = getPath(config, 'appearance.priceY');
  const priceBackground = getPath(config, 'appearance.priceBackground');
  const priceOpacity = getPath(config, 'appearance.priceOpacity');
  const priceTint = getPath(config, 'appearance.priceTint');
  const captionSize =
    getPath(config, 'appearance.timerText.captionSize') ?? getPath(config, 'appearance.captionSize');
  const duration = getPath(config, 'appearance.donationHold');
  const speed = getPath(config, 'appearance.donationSpeed');
  const donationOverlay = getPath(config, 'appearance.donationOverlay');
  const format = getPath(config, 'timer.timeFormat');
  const showBar = getPath(config, 'timer.showBar');
  const caption = getPath(config, 'messages.caption');
  const appearanceConfig = (config.appearance ?? {}) as Partial<WidgetAppearance>;

  const next: WidgetState = {
    ...state,
    panelBackground: typeof background === 'boolean' ? background : state.panelBackground,
    showPrice: typeof showPrice === 'boolean' ? showPrice : state.showPrice,
    priceX: typeof priceX === 'number' ? priceX : state.priceX,
    priceY: typeof priceY === 'number' ? priceY : state.priceY,
    priceBackground:
      typeof priceBackground === 'boolean' ? priceBackground : state.priceBackground,
    priceOpacity: typeof priceOpacity === 'number' ? priceOpacity : state.priceOpacity,
    priceTint: typeof priceTint === 'string' ? priceTint : state.priceTint,
    captionSize: typeof captionSize === 'number' ? captionSize : state.captionSize,
    donationHold: typeof duration === 'number' ? duration : state.donationHold,
    donationSpeed: typeof speed === 'number' ? speed : state.donationSpeed,
    donationOverlay:
      typeof donationOverlay === 'boolean' ? donationOverlay : state.donationOverlay,
    timeFormat: format === 'ddhhmmss' ? 'ddhhmmss' : format === 'hhmmss' ? 'hhmmss' : state.timeFormat,
    showTimerBar: typeof showBar === 'boolean' ? showBar : state.showTimerBar,
    caption: typeof caption === 'string' ? caption : state.caption,
    appearance: {
      ...state.appearance,
      ...appearanceConfig,
      accent: typeof accent === 'string' ? accent : state.appearance.accent,
      text: typeof text === 'string' ? text : state.appearance.text,
      glass: typeof glass === 'number' ? glass : state.appearance.glass,
      tint: typeof tint === 'string' ? tint : state.appearance.tint,
      tinted: typeof tinted === 'boolean' ? tinted : state.appearance.tinted,
    },
  };
  applyState(next);
}

window.addEventListener('message', (event) => {
  const data = event.data as { type?: string; config?: Record<string, unknown>; payload?: DonationPayload };
  if (data?.type === 'text-move') {
    setTextMoveMode(Boolean((data as { enabled?: boolean }).enabled));
    return;
  }
  if (data?.type === 'preview-config' && data.config) applyPreviewConfig(data.config);
  if (data?.type === 'preview-donation' && data.payload) enqueueEvent(data.payload);
});

let socket: WebSocket | null = null;
let retry = 1000;
let pinger: number | null = null;

function setStatus(mode: 'connecting' | 'online' | 'offline'): void {
  statusEl.className = `status ${mode}`;
  statusEl.textContent = mode === 'offline' ? 'нет связи' : 'подключение…';
}

function connect(): void {
  setStatus('connecting');
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  socket = new WebSocket(`${protocol}://${location.host}/w/${token}/ws`);

  socket.onopen = () => {
    setStatus('online');
    retry = 1000;
    if (pinger) window.clearInterval(pinger);
    pinger = window.setInterval(() => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'ping' }));
      }
    }, 20000);
  };

  socket.onmessage = (event) => {
    let message: { type: string; payload: unknown };
    try {
      message = JSON.parse(event.data as string);
    } catch {
      return;
    }
    if (!shouldApplyLiveState(message.type)) return;
    if (message.type === 'hello') {
      const payload = message.payload as {
        config: { appearance?: WidgetAppearance };
        state: WidgetState;
      };
      if (payload.config?.appearance) applyAppearance(payload.config.appearance);
      applyState(payload.state);
    } else if (message.type === 'state') {
      applyState(message.payload as WidgetState);
    } else if (message.type === 'event') {
      handleEvent(message.payload as { kind: string; data: unknown });
    }
  };

  socket.onclose = () => {
    setStatus('offline');
    if (pinger) window.clearInterval(pinger);
    pinger = null;
    window.setTimeout(connect, retry);
    retry = Math.min(10000, retry * 2);
  };

  socket.onerror = () => {
    socket?.close();
  };
}

function startDemo(): void {
  let index = 0;
  const fire = () => {
    enqueueEvent(DEMO_DONATIONS[index % DEMO_DONATIONS.length]!);
    index += 1;
    window.setTimeout(fire, 9500);
  };
  window.setTimeout(fire, 1500);
}

if (isPreview) {
  setStatus('online');
  applyState(PREVIEW_STATE);
  startDemo();
} else if (!token) {
  setStatus('offline');
} else {
  connect();
  if (demoMode) startDemo();
}

console.info('[donate-timer] token:', token, 'view:', viewMode, 'demo:', demoMode);
