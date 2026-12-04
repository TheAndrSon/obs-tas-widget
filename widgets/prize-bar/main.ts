type Appearance = { accent: string; text: string; glass: number; tint: string; tinted: boolean };

type State = {
  raised: number;
  interval: number;
  max: number;
  passed: number;
  segmentPct: number;
  fillDuration: number;
  symbol: string;
  imageUrl: string;
  active: boolean;
  currency: string;
  panelBackground: boolean;
  appearance: Appearance;
};

const SYMBOLS: Record<string, string> = {
  RUB: '₽',
  USD: '$',
  EUR: '€',
  UAH: '₴',
  KZT: '₸',
  BYN: 'Br',
};

const isPreview = location.pathname.startsWith('/preview/');
const sceneBackdrop = isPreview || new URLSearchParams(location.search).get('scene') === '1';
const token = location.pathname.split('/').filter(Boolean)[1] ?? '';

const card = document.getElementById('card')!;
const value = document.getElementById('value')!;
const ghost = document.getElementById('ghost')!;
const fill = document.getElementById('fill')!;
const marksEl = document.getElementById('marks')!;

if (sceneBackdrop) document.body.classList.add('preview-scene');

let state: State | null = null;
let marksKey = '';
let firstPaint = true;

function symbol(code: string): string {
  return SYMBOLS[code.toUpperCase()] ?? code.toUpperCase();
}

function formatAmount(amount: number): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(amount);
}

function applyAppearance(appearance: Appearance): void {
  const root = document.documentElement.style;
  const glass = Math.min(1, Math.max(0, appearance.glass ?? 0.55));
  const tinted = appearance.tinted !== false;
  root.setProperty('--accent', appearance.accent || '#A78BFA');
  root.setProperty('--text', appearance.text || '#F2EDE7');
  root.setProperty('--glass-alpha', String(tinted ? 0.1 + glass * 0.74 : 0.025 + glass * 0.16));
  root.setProperty('--glass-blur', `${Math.round(2 + glass * 36)}px`);
  root.setProperty('--glass-tint', tinted ? appearance.tint || '#17121F' : '#ffffff');
}

function buildMarks(next: State): void {
  const count = Math.max(1, Math.min(40, Math.floor(next.max / next.interval)));
  const key = `${count}:${next.symbol}:${next.imageUrl}:${next.passed}`;
  if (key === marksKey) {
    for (const mark of marksEl.children) {
      const index = Number((mark as HTMLElement).dataset.index);
      mark.classList.toggle('done', index <= next.passed);
    }
    return;
  }
  marksKey = key;
  marksEl.innerHTML = '';
  for (let index = 1; index <= count; index += 1) {
    const mark = document.createElement('span');
    mark.className = 'mark';
    mark.dataset.index = String(index);
    mark.style.left = `${Math.min(100, (index * next.interval * 100) / next.max)}%`;
    if (next.imageUrl) {
      const img = document.createElement('img');
      img.src = next.imageUrl;
      img.alt = '';
      mark.appendChild(img);
    } else {
      mark.textContent = next.symbol;
    }
    mark.classList.toggle('done', index <= next.passed);
    marksEl.appendChild(mark);
  }
}

function render(next: State): void {
  state = next;
  applyAppearance(next.appearance);
  const pct = Math.min(100, (next.raised / next.max) * 100);
  value.textContent = `${formatAmount(next.raised)} / ${formatAmount(next.max)} ${symbol(next.currency)}`;
  ghost.style.width = `${pct}%`;
  fill.style.transitionDuration = firstPaint ? '0ms' : `${next.fillDuration}s`;
  fill.style.width = `${pct}%`;
  firstPaint = false;
  buildMarks(next);
  card.classList.toggle('no-bg', !next.panelBackground);
}

function fit(): void {
  const scale = Math.min(window.innerWidth / 960, window.innerHeight / 220);
  document.documentElement.style.setProperty('--scale', String(scale));
}
window.addEventListener('resize', fit);
fit();

const PREVIEW_STATE: State = {
  raised: 3250,
  interval: 1000,
  max: 10000,
  passed: 3,
  segmentPct: 25,
  fillDuration: 3,
  symbol: '⭐',
  imageUrl: '',
  active: true,
  currency: 'RUB',
  panelBackground: true,
  appearance: { accent: '#A78BFA', text: '#F2EDE7', glass: 0.55, tint: '#17121F', tinted: true },
};

let socket: WebSocket | null = null;
let retry = 1000;

function connect(): void {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  socket = new WebSocket(`${protocol}://${location.host}/w/${token}/ws`);
  socket.onopen = () => {
    retry = 1000;
  };
  socket.onmessage = (event) => {
    try {
      const message = JSON.parse(event.data as string) as { type: string; payload: unknown };
      if (message.type === 'hello') {
        render((message.payload as { state: State }).state);
      } else if (message.type === 'state') {
        render(message.payload as State);
      }
    } catch {
      // игнорируем
    }
  };
  socket.onclose = () => {
    window.setTimeout(connect, retry);
    retry = Math.min(10000, retry * 2);
  };
  socket.onerror = () => socket?.close();
}

if (isPreview) {
  render(PREVIEW_STATE);
  let demo = { ...PREVIEW_STATE };
  window.setInterval(() => {
    const nextRaised =
      demo.raised + demo.interval > demo.max ? 0 : demo.raised + demo.interval;
    demo = {
      ...demo,
      raised: nextRaised,
      passed: Math.floor(nextRaised / demo.interval),
    };
    render(demo);
  }, 7000);
} else if (token) {
  connect();
}

window.addEventListener('message', (event) => {
  const data = event.data as {
    type?: string;
    config?: {
      prize?: { interval?: number; max?: number; symbol?: string; imageUrl?: string; fillDuration?: number };
      appearance?: Appearance & { background?: boolean };
    };
  };
  if (data?.type !== 'preview-config' || !data.config) return;
  const base = state ?? PREVIEW_STATE;
  const interval = Number(data.config.prize?.interval ?? base.interval) || base.interval;
  const max = Number(data.config.prize?.max ?? base.max) || base.max;
  const raised = base.raised;
  render({
    ...base,
    interval,
    max,
    passed: Math.floor(raised / interval),
    symbol: data.config.prize?.symbol ?? base.symbol,
    imageUrl: data.config.prize?.imageUrl ?? base.imageUrl,
    fillDuration: Number(data.config.prize?.fillDuration ?? base.fillDuration) || base.fillDuration,
    panelBackground: data.config.appearance?.background !== false,
    appearance: data.config.appearance ?? base.appearance,
  });
});
