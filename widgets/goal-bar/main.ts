import '../shared/appearance.css';
import { applyPanelAppearance, type PanelAppearance } from '../shared/appearance';
import { shouldApplyLiveState } from '../shared/design';
import { applyTextPositions, enableTextMove } from '../shared/text-move';

type Appearance = PanelAppearance;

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
const label = document.getElementById('label')!;
const value = document.getElementById('value')!;
const fill = document.getElementById('fill')!;

if (sceneBackdrop) document.body.classList.add('preview-scene');

function symbol(code: string): string {
  return SYMBOLS[code.toUpperCase()] ?? code.toUpperCase();
}

function formatAmount(amount: number): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(amount);
}

function applyAppearance(appearance: Appearance): void {
  applyPanelAppearance(appearance, { radius: 28 });
}

let lastState: State | null = null;

function render(state: State): void {
  lastState = state;
  applyAppearance(state.appearance);
  applyTextPositions(
    card,
    [
      { key: 'label', element: label },
      { key: 'value', element: value },
    ],
    state.appearance,
  );
  label.textContent = state.label || 'Цель';
  value.textContent = `${formatAmount(state.raised)} / ${formatAmount(state.goalMax)} ${symbol(state.currency)}`;
  fill.style.width = `${Math.min(100, Math.max(0, state.goalPct))}%`;
  card.classList.toggle('no-bg', !state.panelBackground);
}

function fit(): void {
  const scale = Math.min(window.innerWidth / 960, window.innerHeight / 260);
  document.documentElement.style.setProperty('--scale', String(scale));
}
window.addEventListener('resize', fit);
fit();

const PREVIEW_STATE: State = {
  raised: 3250,
  goalMax: 10000,
  goalPct: 32.5,
  label: 'Цель',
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
      if (!shouldApplyLiveState(message.type)) return;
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
} else if (token) {
  connect();
}

let stopTextMove: (() => void) | null = null;
function setTextMoveMode(enabled: boolean): void {
  if (enabled) {
    stopTextMove?.();
    stopTextMove = enableTextMove(card, [
      { key: 'label', element: label },
      { key: 'value', element: value },
    ]);
  } else {
    stopTextMove?.();
    stopTextMove = null;
  }
}

window.addEventListener('message', (event) => {
  const data = event.data as {
    type?: string;
    enabled?: boolean;
    config?: {
      goal?: { max?: number; label?: string };
      appearance?: Appearance & { background?: boolean };
    };
  };
  if (data?.type === 'text-reset') {
    label.style.translate = '';
    value.style.translate = '';
    return;
  }
  if (data?.type === 'text-move') {
    setTextMoveMode(Boolean(data.enabled));
    return;
  }
  if (data?.type === 'preview-progress') {
    const ratio = Math.min(1, Math.max(0, Number((data as { ratio?: number }).ratio ?? 0)));
    const base = lastState ?? PREVIEW_STATE;
    render({
      ...base,
      raised: Math.round(base.goalMax * ratio * 100) / 100,
      goalPct: ratio * 100,
    });
    return;
  }
  if (data?.type !== 'preview-config' || !data.config) return;
  const base = lastState ?? PREVIEW_STATE;
  const max = Number(data.config.goal?.max ?? base.goalMax) || base.goalMax;
  render({
    ...base,
    goalMax: max,
    goalPct: (base.raised / max) * 100,
    label: data.config.goal?.label ?? base.label,
    panelBackground: data.config.appearance?.background !== false,
    appearance: { ...base.appearance, ...(data.config.appearance ?? {}) },
  });
});
