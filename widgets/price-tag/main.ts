type Appearance = { accent: string; text: string; glass: number; tint: string; tinted: boolean };

type State = {
  price: number;
  currency: string;
  label: string;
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
const currency = document.getElementById('currency')!;
const label = document.getElementById('label')!;

if (sceneBackdrop) document.body.classList.add('preview-scene');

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

let lastState: State | null = null;

function applyState(state: State): void {
  lastState = state;
  applyAppearance(state.appearance);
  value.textContent = formatAmount(state.price);
  currency.textContent = symbol(state.currency);
  label.textContent = state.label || '/ мин';
  card.classList.toggle('no-bg', !state.panelBackground);
}

function fit(): void {
  const scale = Math.min(window.innerWidth / 640, window.innerHeight / 220);
  document.documentElement.style.setProperty('--scale', String(scale));
}
window.addEventListener('resize', fit);
fit();

const PREVIEW_STATE: State = {
  price: 50,
  currency: 'RUB',
  label: '/ мин',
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
        const payload = message.payload as { state: State };
        applyState(payload.state);
      } else if (message.type === 'state') {
        applyState(message.payload as State);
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
  applyState(PREVIEW_STATE);
} else if (token) {
  connect();
}

window.addEventListener('message', (event) => {
  const data = event.data as {
    type?: string;
    config?: {
      label?: string;
      appearance?: Appearance & { background?: boolean };
    };
  };
  if (data?.type !== 'preview-config' || !data.config) return;
  const base = lastState ?? PREVIEW_STATE;
  applyState({
    ...base,
    label: data.config.label ?? base.label,
    panelBackground: data.config.appearance?.background !== false,
    appearance: data.config.appearance ?? base.appearance,
  });
});
