import '../shared/appearance.css';
import { applyPanelAppearance, type PanelAppearance } from '../shared/appearance';
import { shouldApplyLiveState } from '../shared/design';

type State = {
  name: string;
  remaining: number;
  duration: number;
  running: boolean;
  active: boolean;
  finished: boolean;
  label: string;
  endedText: string;
  panelBackground: boolean;
  appearance: PanelAppearance;
};

const isPreview = location.pathname.startsWith('/preview/');
const sceneBackdrop = isPreview || new URLSearchParams(location.search).get('scene') === '1';
const token = location.pathname.split('/').filter(Boolean)[1] ?? '';

const card = document.getElementById('card')!;
const caption = document.getElementById('caption')!;
const time = document.getElementById('time')!;
const ended = document.getElementById('ended')!;

if (sceneBackdrop) document.body.classList.add('preview-scene');

function clock(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function render(state: State): void {
  applyPanelAppearance(state.appearance, { radius: 32 });
  card.classList.toggle('no-bg', !state.panelBackground);
  card.classList.toggle('finished', state.finished);
  caption.textContent = state.label;
  time.textContent = clock(state.remaining);
  ended.textContent = state.endedText;
  ended.hidden = !state.finished;
  time.hidden = state.finished;
}

function fit(): void {
  const scale = Math.min(window.innerWidth / 640, window.innerHeight / 220);
  document.documentElement.style.setProperty('--scale', String(scale));
}
window.addEventListener('resize', fit);
fit();

const PREVIEW_STATE: State = {
  name: 'Аукцион',
  remaining: 600,
  duration: 600,
  running: true,
  active: true,
  finished: false,
  label: 'До конца аукциона',
  endedText: 'Аукцион завершён',
  panelBackground: true,
  appearance: { accent: '#A78BFA', text: '#F2EDE7', glass: 0.55, tint: '#17121F', tinted: true, material: 'none' },
};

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
        state = (message.payload as { state: State }).state;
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
  const data = event.data as {
    type?: string;
    config?: {
      appearance?: PanelAppearance & { background?: boolean };
      messages?: { label?: string; ended?: string };
    };
  };
  if (data?.type !== 'preview-config' || !data.config) return;
  const base = state ?? PREVIEW_STATE;
  render({
    ...base,
    label: data.config.messages?.label ?? base.label,
    endedText: data.config.messages?.ended ?? base.endedText,
    panelBackground: data.config.appearance?.background !== false,
    appearance: { ...base.appearance, ...(data.config.appearance ?? {}) },
  });
});
