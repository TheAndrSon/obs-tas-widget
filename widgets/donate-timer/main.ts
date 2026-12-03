type WidgetState = {
  remaining: number;
  paused: boolean;
  running: boolean;
  price: number;
  currency: string;
  goalRaised: number;
  goalMax: number;
  timerBarMax: number;
  goalEnabled: boolean;
  goalLabel: string;
  goalPct: number;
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

const stage = document.querySelector<HTMLElement>('.stage')!;
const panel = document.querySelector<HTMLElement>('.panel')!;
const timerEl = document.getElementById('timer')!;
const endedEl = document.getElementById('ended')!;
const priceValue = document.getElementById('priceValue')!;
const priceCurrency = document.getElementById('priceCurrency')!;
const timerFill = document.getElementById('timerFill')!;
const goalEl = document.getElementById('goal')!;
const goalLabel = document.getElementById('goalLabel')!;
const goalValue = document.getElementById('goalValue')!;
const goalFill = document.getElementById('goalFill')!;
const toast = document.getElementById('toast')!;
const toastName = document.getElementById('toastName')!;
const toastTime = document.getElementById('toastTime')!;
const toastAmount = document.getElementById('toastAmount')!;
const statusEl = document.getElementById('status')!;

let state: WidgetState | null = null;
let baseRemaining = 0;
let baseTimestamp = performance.now();
let running = false;

const token = location.pathname.split('/').filter(Boolean)[1] ?? '';
const isPreview = location.pathname.startsWith('/preview/');
const queue: DonationPayload[] = [];
let toastBusy = false;

const PREVIEW_STATE: WidgetState = {
  remaining: 1830,
  paused: false,
  running: true,
  price: 50,
  currency: 'RUB',
  goalRaised: 3250,
  goalMax: 10000,
  timerBarMax: 3600,
  goalEnabled: true,
  goalLabel: 'Цель',
  goalPct: 32.5,
  endedMessage: 'время вышло!',
  appearance: { accent: '#A78BFA', text: '#F2EDE7', glass: 0.55 },
};

function formatSeconds(total: number): string {
  const seconds = Math.max(0, Math.ceil(total));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(rest)}`;
  return `${pad(minutes)}:${pad(rest)}`;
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

function applyState(next: WidgetState): void {
  state = next;
  baseRemaining = next.remaining;
  baseTimestamp = performance.now();
  running = next.running;
  applyAppearance(next.appearance);

  priceValue.textContent = formatAmount(next.price);
  priceCurrency.textContent = symbol(next.currency);

  goalEl.hidden = !next.goalEnabled;
  goalLabel.textContent = next.goalLabel;
  goalValue.textContent = `${formatAmount(next.goalRaised)} / ${formatAmount(next.goalMax)} ${symbol(next.currency)}`;
  goalFill.style.width = `${next.goalPct}%`;

  endedEl.textContent = next.endedMessage;
  endedEl.hidden = next.remaining > 0;
  panel.classList.toggle('ended', next.remaining <= 0);
  document.body.dataset.connected = '1';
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
    timerEl.textContent = formatSeconds(left);
    timerEl.classList.toggle('long', left >= 3600);
    panel.classList.toggle('low', left > 0 && left <= 60);
    panel.classList.toggle('ended', left <= 0);
    endedEl.hidden = left > 0;
    timerFill.style.width = `${percent(left, state?.timerBarMax ?? 3600)}%`;
  }
  requestAnimationFrame(paint);
}
requestAnimationFrame(paint);

function fit(): void {
  const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  document.documentElement.style.setProperty('--scale', String(scale));
}
window.addEventListener('resize', fit);
fit();

function nextToast(): void {
  const item = queue.shift();
  if (!item) {
    toastBusy = false;
    return;
  }
  toastBusy = true;

  toast.querySelector('.toast-badge')?.remove();
  if (!item.counted) {
    const badge = document.createElement('span');
    badge.className = 'toast-badge';
    badge.textContent = 'повтор';
    toast.insertBefore(badge, toastName);
  }

  toastName.textContent = item.name;
  toastTime.textContent = `+${formatSeconds(item.seconds)}`;
  toastAmount.textContent = `${formatAmount(item.amount)} ${symbol(item.currency)}`;

  toast.hidden = false;
  toast.classList.remove('out');
  window.setTimeout(() => {
    toast.classList.add('out');
    window.setTimeout(() => {
      toast.hidden = true;
      toast.classList.remove('out');
      nextToast();
    }, 340);
  }, 4600);
}

function enqueueToast(payload: DonationPayload): void {
  queue.push(payload);
  if (!toastBusy) nextToast();
}

function handleEvent(payload: { kind: string; data: unknown }): void {
  if (payload.kind === 'donation' || payload.kind === 'donation-replay') {
    const data = payload.data as DonationPayload;
    enqueueToast(data);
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
  document.body.classList.add('preview-scene');
  setStatus('online');
  applyState(PREVIEW_STATE);
  window.setTimeout(() => {
    enqueueToast({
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

// небольшая подсказка в консоли для отладки в OBS
console.info('[donate-timer] token:', token, 'stage:', stage ? 'ok' : 'missing');
