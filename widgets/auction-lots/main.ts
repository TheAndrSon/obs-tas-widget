import '../shared/appearance.css';
import { applyPanelAppearance, type PanelAppearance } from '../shared/appearance';
import { shouldApplyLiveState } from '../shared/design';

type Lot = {
  id: string;
  title: string;
  total: number;
  chance: number;
  color?: string;
};

type State = {
  name: string;
  number: number;
  active: boolean;
  lots: Lot[];
  total: number;
  rowOpacity: number;
  panelBackground: boolean;
  appearance: PanelAppearance;
};

const isPreview = location.pathname.startsWith('/preview/');
const sceneBackdrop = isPreview || new URLSearchParams(location.search).get('scene') === '1';
const token = location.pathname.split('/').filter(Boolean)[1] ?? '';

const card = document.getElementById('card')!;
const title = document.getElementById('title')!;
const list = document.getElementById('list')!;

if (sceneBackdrop) document.body.classList.add('preview-scene');

function money(value: number): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(Math.round(value));
}

function render(state: State): void {
  applyPanelAppearance(state.appearance, { radius: 28 });
  title.textContent = state.name || 'Аукцион';
  card.style.setProperty('--row-alpha', String(state.rowOpacity));
  card.classList.toggle('no-bg', !state.panelBackground);
  list.innerHTML = '';
  if (state.lots.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'lots-empty';
    empty.textContent = 'Лотов пока нет';
    list.appendChild(empty);
    return;
  }
  for (const [index, lot] of state.lots.entries()) {
    const row = document.createElement('div');
    row.className = 'lot-row';
    const number = document.createElement('span');
    number.className = 'lot-index';
    number.textContent = String(index + 1);
    number.style.background = lot.color || 'var(--accent)';
    const name = document.createElement('span');
    name.className = 'lot-name';
    name.textContent = lot.title;
    const sum = document.createElement('span');
    sum.className = 'lot-sum';
    sum.textContent = `${money(lot.total)} ₽`;
    const chance = document.createElement('span');
    chance.className = 'lot-chance';
    chance.textContent = `${lot.chance.toFixed(1).replace('.', ',')}%`;
    row.append(number, name, sum, chance);
    list.appendChild(row);
  }
}

function fit(): void {
  const scale = Math.min(window.innerWidth / 640, window.innerHeight / 420);
  document.documentElement.style.setProperty('--scale', String(scale));
}
window.addEventListener('resize', fit);
fit();

const PREVIEW_STATE: State = {
  name: 'Аукцион',
  number: 1,
  active: true,
  lots: [
    { id: '1', title: 'Новый лот', total: 5000, chance: 62.5, color: '#A78BFA' },
    { id: '2', title: 'Второй лот', total: 3000, chance: 37.5, color: '#22D3EE' },
  ],
  total: 8000,
  rowOpacity: 0.65,
  panelBackground: true,
  appearance: { accent: '#A78BFA', text: '#F2EDE7', glass: 0.55, tint: '#17121F', tinted: true, material: 'none' },
};

function applyPreviewConfig(config: Record<string, unknown>): void {
  const base = state ?? PREVIEW_STATE;
  const appearance = (config.appearance ?? {}) as PanelAppearance;
  const rows = (config.rows ?? {}) as { opacity?: number };
  render({
    ...base,
    rowOpacity: typeof rows.opacity === 'number' ? rows.opacity : base.rowOpacity,
    panelBackground: appearance.background !== false,
    appearance: { ...base.appearance, ...appearance },
  });
}

let state: State | null = null;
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
        const payload = message.payload as { state: State };
        state = payload.state;
        render(state);
      } else if (message.type === 'state') {
        state = message.payload as State;
        render(state);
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
  state = PREVIEW_STATE;
  render(PREVIEW_STATE);
} else if (token) {
  connect();
}

window.addEventListener('message', (event) => {
  const data = event.data as { type?: string; config?: Record<string, unknown> };
  if (data?.type !== 'preview-config' || !data.config) return;
  state = state ?? PREVIEW_STATE;
  applyPreviewConfig(data.config);
});
