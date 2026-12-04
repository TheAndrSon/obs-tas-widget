type Appearance = { accent: string; text: string; glass: number; tint: string; tinted: boolean };

type SpinTask = { id: string; label: string; weight: number };

type State = {
  tasks: SpinTask[];
  pending: number;
  spinning: boolean;
  lastWinner: string | null;
  panelBackground: boolean;
  appearance: Appearance;
};

const isPreview = location.pathname.startsWith('/preview/');
const sceneBackdrop = isPreview || new URLSearchParams(location.search).get('scene') === '1';
const demoMode = isPreview || new URLSearchParams(location.search).get('demo') === '1';
const token = location.pathname.split('/').filter(Boolean)[1] ?? '';

const stage = document.getElementById('stage')!;
const card = document.getElementById('card')!;
const wheel = document.getElementById('wheel')!;
const svg = document.getElementById('wheelSvg') as unknown as SVGSVGElement;
const result = document.getElementById('result')!;
const resultText = document.getElementById('resultText')!;

if (sceneBackdrop) document.body.classList.add('preview-scene');

let state: State | null = null;
let rotation = 0;
let tasksKey = '';
let resultTimer: number | null = null;
let hideTimer: number | null = null;
let demoStarted = false;

const COLORS = ['#7c5cfc', '#2b2340', '#9a7cff', '#1d1926', '#5b3fd1', '#3a3150', '#b9a4ff', '#221d2c'];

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

function point(angle: number, radius: number): { x: number; y: number } {
  const radians = (angle * Math.PI) / 180;
  return { x: 200 + radius * Math.cos(radians), y: 200 + radius * Math.sin(radians) };
}

function buildWheel(tasks: SpinTask[], appearance: Appearance): void {
  const key = tasks.map((task) => `${task.id}:${task.label}`).join('|');
  if (key === tasksKey) return;
  tasksKey = key;
  svg.innerHTML = '';
  const count = tasks.length;

  if (count === 0) {
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '200');
    circle.setAttribute('cy', '200');
    circle.setAttribute('r', '190');
    circle.setAttribute('fill', '#221d2c');
    svg.appendChild(circle);
    return;
  }

  const slice = 360 / count;
  const radius = 190;
  for (let index = 0; index < count; index += 1) {
    const start = -90 + index * slice;
    const end = start + slice;
    const mid = start + slice / 2;
    const p1 = point(start, radius);
    const p2 = point(end, radius);

    let fill: string;
    if (count === 1) {
      fill = COLORS[0]!;
    } else {
      const paletteIndex = Math.floor(index / 2);
      fill =
        index % 2 === 0
          ? COLORS[paletteIndex % COLORS.length]!
          : COLORS[(4 + paletteIndex) % COLORS.length]!;
    }

    if (count === 1) {
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', '200');
      circle.setAttribute('cy', '200');
      circle.setAttribute('r', String(radius));
      circle.setAttribute('fill', fill);
      circle.setAttribute('stroke', 'rgba(255,255,255,.08)');
      svg.appendChild(circle);
    } else {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute(
        'd',
        `M200,200 L${p1.x},${p1.y} A${radius},${radius} 0 0,1 ${p2.x},${p2.y} Z`,
      );
      path.setAttribute('fill', fill);
      path.setAttribute('stroke', 'rgba(255,255,255,.08)');
      path.setAttribute('stroke-width', '1');
      svg.appendChild(path);
    }

    const labelPoint = point(mid, 122);
    let labelRotation = mid;
    if (mid > 90 && mid < 270) labelRotation += 180;
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', String(labelPoint.x));
    text.setAttribute('y', String(labelPoint.y));
    text.setAttribute('fill', appearance.text || '#F2EDE7');
    text.setAttribute('font-size', count > 8 ? '11' : '13');
    text.setAttribute('font-weight', '600');
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'middle');
    text.setAttribute('transform', `rotate(${labelRotation}, ${labelPoint.x}, ${labelPoint.y})`);
    text.textContent = tasks[index]!.label.length > 18 ? `${tasks[index]!.label.slice(0, 17)}…` : tasks[index]!.label;
    svg.appendChild(text);
  }
}

function clearTimers(): void {
  if (resultTimer) window.clearTimeout(resultTimer);
  if (hideTimer) window.clearTimeout(hideTimer);
  resultTimer = null;
  hideTimer = null;
}

function spin(tasks: SpinTask[], winnerIndex: number, duration: number, hold: number, appearance: Appearance): void {
  if (tasks.length === 0) return;
  buildWheel(tasks, appearance);
  clearTimers();
  result.hidden = true;
  stage.classList.add('show');

  const slice = 360 / tasks.length;
  const current = ((rotation % 360) + 360) % 360;
  const target = (-(winnerIndex + 0.5) * slice) % 360;
  const delta = ((target - current) % 360 + 360) % 360;
  rotation += 360 * 6 + delta;
  wheel.style.transitionDuration = `${duration}ms`;
  wheel.style.transform = `rotate(${rotation}deg)`;

  resultTimer = window.setTimeout(() => {
    resultText.textContent = tasks[winnerIndex]?.label ?? '';
    result.hidden = false;
  }, duration);

  hideTimer = window.setTimeout(() => {
    stage.classList.remove('show');
    result.hidden = true;
  }, duration + Math.max(800, hold));
}

function startDemo(): void {
  if (demoStarted || !state || state.tasks.length === 0) return;
  demoStarted = true;
  stage.classList.add('show');
  window.setTimeout(() => {
    if (!state) return;
    spin(state.tasks, 0, 5000, 3000, state.appearance);
  }, 1200);
  window.setInterval(() => {
    if (!state || state.tasks.length === 0) return;
    spin(
      state.tasks,
      Math.floor(Math.random() * state.tasks.length),
      5000,
      3000,
      state.appearance,
    );
  }, 11000);
}

function render(next: State): void {
  state = next;
  applyAppearance(next.appearance);
  card.classList.toggle('no-bg', !next.panelBackground);
  buildWheel(next.tasks, next.appearance);
  if (demoMode) startDemo();
}

function fit(): void {
  const scale = Math.min(window.innerWidth / 800, window.innerHeight / 800);
  document.documentElement.style.setProperty('--scale', String(scale));
}
window.addEventListener('resize', fit);
fit();

const PREVIEW_TASKS: SpinTask[] = [
  { id: '1', label: '+10 минут к таймеру', weight: 3 },
  { id: '2', label: 'Сыграть трек донатера', weight: 2 },
  { id: '3', label: 'Сменить сцену на 5 минут', weight: 1 },
  { id: '4', label: 'Комплимент чату', weight: 2 },
  { id: '5', label: 'Отжаться 10 раз', weight: 1 },
  { id: '6', label: 'Скип трека', weight: 2 },
];

const PREVIEW_STATE: State = {
  tasks: PREVIEW_TASKS,
  pending: 0,
  spinning: false,
  lastWinner: null,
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
        render(payload.state);
      } else if (message.type === 'state') {
        render(message.payload as State);
      } else if (message.type === 'event') {
        const payload = message.payload as {
          kind: string;
          data?: { tasks: SpinTask[]; winnerIndex: number; duration: number; hold: number };
        };
        if (payload.kind === 'spin' && payload.data) {
          spin(
            payload.data.tasks,
            payload.data.winnerIndex,
            payload.data.duration,
            payload.data.hold,
            state?.appearance ?? PREVIEW_STATE.appearance,
          );
        }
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
    config?: {
      tasks?: SpinTask[];
      appearance?: Appearance & { background?: boolean };
    };
  };
  if (data?.type !== 'preview-config' || !data.config) return;
  const base = state ?? PREVIEW_STATE;
  const tasks = Array.isArray(data.config.tasks) ? data.config.tasks : base.tasks;
  tasksKey = '';
  render({
    ...base,
    tasks,
    panelBackground: data.config.appearance?.background !== false,
    appearance: data.config.appearance ?? base.appearance,
  });
});
