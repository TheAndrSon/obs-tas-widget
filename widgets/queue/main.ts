type Appearance = { accent: string; text: string; glass: number; tint: string; tinted: boolean };

type QueueItem = { id: string; rouletteWidgetId: string; text: string; createdAt: string };

type State = {
  items: QueueItem[];
  title: string;
  panelBackground: boolean;
  appearance: Appearance;
};

const isPreview = location.pathname.startsWith('/preview/');
const sceneBackdrop = isPreview || new URLSearchParams(location.search).get('scene') === '1';
const token = location.pathname.split('/').filter(Boolean)[1] ?? '';

const card = document.getElementById('card')!;
const title = document.getElementById('title')!;
const count = document.getElementById('count')!;
const list = document.getElementById('list')!;

if (sceneBackdrop) document.body.classList.add('preview-scene');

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

function render(state: State): void {
  applyAppearance(state.appearance);
  card.classList.toggle('no-bg', !state.panelBackground);
  title.textContent = state.title || 'Очередь';
  count.textContent = String(state.items.length);
  list.innerHTML = '';

  if (state.items.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'queue-empty';
    empty.textContent = 'Пока пусто';
    list.appendChild(empty);
    return;
  }

  state.items.forEach((item, index) => {
    const row = document.createElement('li');
    row.className = 'queue-item';
    const indexEl = document.createElement('span');
    indexEl.className = 'queue-index';
    indexEl.textContent = String(index + 1);
    const text = document.createElement('span');
    text.className = 'queue-text';
    text.textContent = item.text;
    row.appendChild(indexEl);
    row.appendChild(text);
    list.appendChild(row);
  });
}

const PREVIEW_STATE: State = {
  items: [
    { id: '1', rouletteWidgetId: 'demo', text: '+10 минут к таймеру', createdAt: '' },
    { id: '2', rouletteWidgetId: 'demo', text: 'Сыграть трек донатера', createdAt: '' },
    { id: '3', rouletteWidgetId: 'demo', text: 'Сменить сцену на 5 минут', createdAt: '' },
  ],
  title: 'Очередь',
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
} else if (token) {
  connect();
}

window.addEventListener('message', (event) => {
  const data = event.data as {
    type?: string;
    config?: { queue?: { title?: string }; appearance?: Appearance & { background?: boolean } };
  };
  if (data?.type !== 'preview-config' || !data.config) return;
  const base = PREVIEW_STATE;
  render({
    ...base,
    title: data.config.queue?.title ?? base.title,
    panelBackground: data.config.appearance?.background !== false,
    appearance: data.config.appearance ?? base.appearance,
  });
});
