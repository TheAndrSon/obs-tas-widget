import '../shared/appearance.css';
import { applyPanelAppearance, type PanelAppearance } from '../shared/appearance';
import { shouldApplyLiveState } from '../shared/design';

type State = {
  title: string;
  text: string;
  ordered: boolean;
  fontSize: number;
  panelBackground: boolean;
  appearance: PanelAppearance;
};

const isPreview = location.pathname.startsWith('/preview/');
const sceneBackdrop = isPreview || new URLSearchParams(location.search).get('scene') === '1';
const token = location.pathname.split('/').filter(Boolean)[1] ?? '';

const card = document.getElementById('card')!;
const title = document.getElementById('title')!;
const content = document.getElementById('content')!;

if (sceneBackdrop) document.body.classList.add('preview-scene');

function render(state: State): void {
  applyPanelAppearance(state.appearance, { radius: 28 });
  card.classList.toggle('no-bg', !state.panelBackground);
  title.textContent = state.title || 'Правила аукциона';
  content.style.fontSize = `${Math.max(11, Math.min(32, state.fontSize))}px`;
  content.innerHTML = '';
  if (!state.text.trim()) {
    const empty = document.createElement('div');
    empty.className = 'rules-empty';
    empty.textContent = 'Правила пока не заполнены';
    content.appendChild(empty);
    return;
  }
  if (state.ordered) {
    const list = document.createElement('ol');
    for (const line of state.text
      .split('\n')
      .map((item) => item.replace(/^\s*\d+[.)]\s*/, '').trim())
      .filter(Boolean)) {
      const item = document.createElement('li');
      item.textContent = line;
      list.appendChild(item);
    }
    content.appendChild(list);
  } else {
    const text = document.createElement('div');
    text.className = 'rules-text';
    text.textContent = state.text;
    content.appendChild(text);
  }
}

function fit(): void {
  const scale = Math.min(window.innerWidth / 640, window.innerHeight / 520);
  document.documentElement.style.setProperty('--scale', String(scale));
}
window.addEventListener('resize', fit);
fit();

const PREVIEW_STATE: State = {
  title: 'Правила аукциона',
  text: '1. Ставки принимаются до конца таймера.\n2. Победитель определяется по сумме вклада.\n3. Результат фиксируется в истории.',
  ordered: true,
  fontSize: 16,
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
      messages?: { title?: string };
    };
  };
  if (data?.type !== 'preview-config' || !data.config) return;
  const base = state ?? PREVIEW_STATE;
  render({
    ...base,
    title: data.config.messages?.title ?? base.title,
    panelBackground: data.config.appearance?.background !== false,
    appearance: { ...base.appearance, ...(data.config.appearance ?? {}) },
  });
});
