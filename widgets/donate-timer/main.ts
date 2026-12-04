type TimeFormat = 'hhmmss' | 'ddhhmmss';
type ViewMode = 'full' | 'price' | 'goal';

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
  goalStart: number;
  goalEnd: number;
  goalStageIndex: number;
  goalStagesTotal: number;
  goalPassed: number;
  goalOverLimit: boolean;
  goalShowStages: boolean;
  timerBarMax: number;
  goalPct: number;
  timeFormat: TimeFormat;
  showTimerBar: boolean;
  showPrice: boolean;
  panelBackground: boolean;
  donationOverlay: boolean;
  endedMessage: string;
  appearance: { accent: string; text: string; glass: number };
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
const sceneBackdrop = location.pathname.startsWith('/preview/') || search.get('scene') === '1';

const panel = document.querySelector<HTMLElement>('.panel')!;
const priceEl = document.getElementById('price')!;
const timerEl = document.getElementById('timer')!;
const timerBar = document.getElementById('timerBar')!;
const endedEl = document.getElementById('ended')!;
const priceValue = document.getElementById('priceValue')!;
const priceCurrency = document.getElementById('priceCurrency')!;
const timerFill = document.getElementById('timerFill')!;
const goalEl = document.getElementById('goal')!;
const goalLabel = document.getElementById('goalLabel')!;
const goalStage = document.getElementById('goalStage')!;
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

const token = location.pathname.split('/').filter(Boolean)[1] ?? '';
const isPreview = location.pathname.startsWith('/preview/');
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
  goalStart: 0,
  goalEnd: 10000,
  goalStageIndex: 0,
  goalStagesTotal: 0,
  goalPassed: 0,
  goalOverLimit: false,
  goalShowStages: false,
  timerBarMax: 86400,
  goalPct: 32.5,
  timeFormat: 'hhmmss',
  showTimerBar: true,
  showPrice: false,
  panelBackground: true,
  donationOverlay: true,
  endedMessage: 'время вышло!',
  appearance: { accent: '#A78BFA', text: '#F2EDE7', glass: 0.55 },
};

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

function applyAppearance(appearance: WidgetState['appearance']): void {
  const root = document.documentElement.style;
  if (appearance.accent) root.setProperty('--accent', appearance.accent);
  if (appearance.text) root.setProperty('--text', appearance.text);
  if (typeof appearance.glass === 'number') root.setProperty('--glass', String(appearance.glass));
}

function stageText(next: WidgetState): string {
  if (!next.goalShowStages || next.goalStagesTotal === 0) return '';
  const index = Math.min(next.goalStageIndex, next.goalStagesTotal);
  let text = `Этап ${index} из ${next.goalStagesTotal}`;
  if (next.goalPassed > 0) text += ` · пройдено ${next.goalPassed}`;
  if (next.goalOverLimit) text += ' · сверх';
  return text;
}

function applyState(next: WidgetState): void {
  state = next;
  baseRemaining = next.remaining;
  baseTimestamp = performance.now();
  running = next.running;
  applyAppearance(next.appearance);

  priceValue.textContent = formatAmount(next.price);
  priceCurrency.textContent = symbol(next.currency);

  const money = symbol(next.currency);
  goalLabel.textContent = next.goalLabel;
  goalValue.textContent = `${formatAmount(next.goalRaised)} / ${formatAmount(next.goalEnd)} ${money}`;
  goalStage.textContent = stageText(next);
  goalFill.style.width = `${next.goalPct}%`;

  priceEl.hidden = viewMode === 'price' ? false : viewMode === 'full' ? !next.showPrice : true;
  goalEl.hidden = viewMode === 'goal' ? false : !next.goalEnabled;
  timerBar.hidden = !next.showTimerBar;

  panel.classList.toggle('no-bg', !next.panelBackground);
  priceEl.classList.toggle('no-bg', !next.panelBackground);

  endedEl.textContent = next.endedMessage;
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

    timerEl.textContent = formatTimer(left, mode);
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

  window.setTimeout(() => {
    panel.classList.remove('eventing');
    timerEvent.hidden = true;
    window.setTimeout(nextEvent, 180);
  }, 2700);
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
    if (message.type === 'hello') {
      const payload = message.payload as {
        config: { appearance?: WidgetState['appearance'] };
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

if (isPreview) {
  setStatus('online');
  applyState(PREVIEW_STATE);
  window.setTimeout(() => {
    enqueueEvent({
      donationId: 'preview-1',
      name: 'Nikita',
      amount: 100,
      currency: 'RUB',
      seconds: 120,
      counted: true,
    });
  }, 1200);
} else if (!token) {
  setStatus('offline');
} else {
  connect();
}

console.info('[donate-timer] token:', token, 'view:', viewMode);
