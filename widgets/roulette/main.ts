import '../shared/appearance.css';
import { applyPanelAppearance, type PanelAppearance } from '../shared/appearance';
import { shouldApplyLiveState } from '../shared/design';

type Appearance = PanelAppearance;

type SpinTask = { id: string; label: string; weight: number; imageUrl?: string };
type Lights = { enabled: boolean; symbol: string; count: number; size: number; color: string; offset: number };
type Segment = { task: SpinTask; start: number; end: number; color: string };

type State = {
  tasks: SpinTask[];
  colors: string[];
  pending: number;
  spinning: boolean;
  lastWinner: string | null;
  winner: string | null;
  winnerImage: string | null;
  eliminated: string | null;
  eliminatedIds: string[];
  centerImage: string;
  palette: string;
  lights: Lights;
  panelBackground: boolean;
  appearance: Appearance;
};

const isPreview = location.pathname.startsWith('/preview/');
const sceneBackdrop = isPreview || new URLSearchParams(location.search).get('scene') === '1';
const alwaysVisible = new URLSearchParams(location.search).get('always') === '1';
const demoMode = isPreview || new URLSearchParams(location.search).get('demo') === '1';
const token = location.pathname.split('/').filter(Boolean)[1] ?? '';

const stage = document.getElementById('stage')!;
const card = document.getElementById('card')!;
const wheel = document.getElementById('wheel')!;
const svg = document.getElementById('wheelSvg') as unknown as SVGSVGElement;
const result = document.getElementById('result')!;
const resultLabel = document.getElementById('resultLabel')!;
const resultImage = document.getElementById('resultImage') as HTMLImageElement;
const resultText = document.getElementById('resultText')!;
const lightsEl = document.getElementById('lights')!;
const hubMark = document.getElementById('hubMark')!;
const hubImage = document.getElementById('hubImage') as HTMLImageElement;

if (sceneBackdrop) document.body.classList.add('preview-scene');
if (alwaysVisible) stage.classList.add('show');

let state: State | null = null;
let rotation = 0;
let tasksKey = '';
let segments: Segment[] = [];
let resultTimer: number | null = null;
let hideTimer: number | null = null;
let demoStarted = false;
let lastRemaining = 0;

const COLORS = ['#7c5cfc', '#2b2340', '#9a7cff', '#1d1926', '#5b3fd1', '#3a3150', '#b9a4ff', '#221d2c'];

function randomFloat(): number {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return (buffer[0] ?? 0) / 2 ** 32;
}

function applyAppearance(appearance: Appearance): void {
  applyPanelAppearance(appearance);
}

function point(angle: number, radius: number): { x: number; y: number } {
  const radians = (angle * Math.PI) / 180;
  return { x: 200 + radius * Math.cos(radians), y: 200 + radius * Math.sin(radians) };
}

function buildWheel(tasks: SpinTask[], colors: string[], appearance: Appearance): void {
  const key = tasks.map((task, index) => `${task.id}:${task.label}:${task.weight}:${colors[index] ?? ''}`).join('|');
  if (key === tasksKey) return;
  tasksKey = key;
  svg.innerHTML = '';
  segments = [];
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

  const total = tasks.reduce((sum, task) => sum + Math.max(0, task.weight), 0) || 1;
  const radius = 190;
  let cursor = -90;
  for (let index = 0; index < count; index += 1) {
    const task = tasks[index]!;
    const span = (Math.max(0, task.weight) / total) * 360;
    const start = cursor;
    const end = cursor + span;
    cursor = end;
    const mid = start + span / 2;
    const p1 = point(start, radius);
    const p2 = point(end, radius);
    const fill = colors[index] ?? COLORS[index % COLORS.length]!;

    if (count === 1 || span >= 359.999) {
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', '200');
      circle.setAttribute('cy', '200');
      circle.setAttribute('r', String(radius));
      circle.setAttribute('fill', fill);
      circle.setAttribute('stroke', 'rgba(255,255,255,.08)');
      svg.appendChild(circle);
    } else if (span > 0.001) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const large = span > 180 ? 1 : 0;
      path.setAttribute(
        'd',
        `M200,200 L${p1.x},${p1.y} A${radius},${radius} 0 ${large},1 ${p2.x},${p2.y} Z`,
      );
      path.setAttribute('fill', fill);
      path.setAttribute('stroke', 'rgba(255,255,255,.08)');
      path.setAttribute('stroke-width', '1');
      svg.appendChild(path);
    }
    segments.push({ task, start, end, color: fill });

    if (span > 0.001) {
      const fontSize = count > 10 ? 9 : count > 6 ? 11 : 13;
      const arcSpace = (span * Math.PI * 118) / 180;
      const maxWidth = 132;
      const charWidth = fontSize * 0.56;
      const maxChars = Math.floor(maxWidth / charWidth);
      const percentText = ` · ${Math.round((Math.max(0, task.weight) / total) * 100)}%`;
      let textValue = '';
      if (arcSpace >= fontSize * 1.5 && maxChars >= 4) {
        if (task.label.length + percentText.length <= maxChars) {
          textValue = `${task.label}${percentText}`;
        } else if (maxChars - percentText.length >= 5) {
          const labelChars = maxChars - percentText.length;
          textValue = `${task.label.slice(0, labelChars - 1).trimEnd()}…${percentText}`;
        } else {
          textValue = `${task.label.slice(0, maxChars - 1).trimEnd()}…`;
        }
      }
      if (textValue) {
        const labelPoint = point(mid, 118);
        let labelRotation = mid;
        if (mid > 90 && mid < 270) labelRotation += 180;
        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('x', String(labelPoint.x));
        text.setAttribute('y', String(labelPoint.y));
        text.setAttribute('fill', appearance.text || '#F2EDE7');
        text.setAttribute('font-size', String(fontSize));
        text.setAttribute('font-weight', '600');
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('dominant-baseline', 'middle');
        text.setAttribute('transform', `rotate(${labelRotation}, ${labelPoint.x}, ${labelPoint.y})`);
        text.textContent = textValue;
        svg.appendChild(text);
      }
    }
  }
}

function buildLights(lights: Lights): void {
  lightsEl.innerHTML = '';
  lightsEl.style.setProperty('--light-color', lights.color);
  lightsEl.style.setProperty('--light-size', `${lights.size}px`);
  if (!lights.enabled) return;
  const count = Math.max(0, Math.min(48, Math.round(lights.count)));
  const radius = 320 + Math.max(0, lights.offset ?? 0);
  for (let index = 0; index < count; index += 1) {
    const angle = (index * 360) / count - 90;
    const radians = (angle * Math.PI) / 180;
    const light = document.createElement('span');
    light.className = `light ${lights.symbol === 'bulb' ? 'bulb' : ''}`;
    light.style.left = `calc(50% + ${Math.cos(radians) * radius}px)`;
    light.style.top = `calc(50% + ${Math.sin(radians) * radius}px)`;
    light.style.transform = 'translate(-50%, -50%)';
    light.style.animationDelay = `${(index % 6) * 0.12}s`;
    light.textContent = lights.symbol === 'bulb' ? '' : lights.symbol;
    lightsEl.appendChild(light);
  }
}

function updateHub(centerImage: string): void {
  if (centerImage) {
    hubImage.src = centerImage;
    hubImage.hidden = false;
    hubMark.hidden = true;
  } else {
    hubImage.hidden = true;
    hubImage.removeAttribute('src');
    hubMark.hidden = false;
  }
}

function clearTimers(): void {
  if (resultTimer) window.clearTimeout(resultTimer);
  if (hideTimer) window.clearTimeout(hideTimer);
  resultTimer = null;
  hideTimer = null;
}

function spin(
  tasks: SpinTask[],
  colors: string[],
  winnerIndex: number,
  duration: number,
  hold: number,
  appearance: Appearance,
  remaining: number,
  format: 'normal' | 'dropout',
  eliminated: string | null,
  finalWinner: string | null,
): void {
  if (tasks.length === 0) return;
  buildWheel(tasks, colors, appearance);
  clearTimers();
  lastRemaining = remaining;
  result.hidden = true;
  stage.classList.add('show');

  const segment = segments[winnerIndex] ?? segments[0];
  const current = ((rotation % 360) + 360) % 360;
  const jitter = 0.12 + randomFloat() * 0.76;
  const targetAngle = segment ? segment.start + (segment.end - segment.start) * jitter : -90;
  const target = (-90 - targetAngle) % 360;
  const delta = ((target - current) % 360 + 360) % 360;
  rotation += 360 * 6 + delta;
  wheel.style.transitionDuration = `${duration}ms`;
  wheel.style.transform = `rotate(${rotation}deg)`;

  resultTimer = window.setTimeout(() => {
    if (format === 'dropout') {
      resultLabel.textContent = finalWinner ? 'Победитель' : 'Выбыл';
      resultText.textContent = finalWinner ?? eliminated ?? tasks[winnerIndex]?.label ?? '';
    } else {
      resultLabel.textContent = 'Выпало';
      resultText.textContent = tasks[winnerIndex]?.label ?? '';
    }
    const image = tasks[winnerIndex]?.imageUrl;
    if (image) {
      resultImage.src = image;
      resultImage.hidden = false;
    } else {
      resultImage.hidden = true;
      resultImage.removeAttribute('src');
    }
    result.hidden = false;
  }, duration);

  hideTimer = window.setTimeout(() => {
    result.hidden = true;
    const more = lastRemaining > 0 || (state?.pending ?? 0) > 0;
    if (!more && !alwaysVisible) stage.classList.remove('show');
  }, duration + Math.max(800, hold));
}

function startDemo(): void {
  if (demoStarted || !state || state.tasks.length === 0) return;
  demoStarted = true;
  stage.classList.add('show');
  window.setTimeout(() => {
    if (!state) return;
    spin(state.tasks, state.colors, 0, 5000, 3000, state.appearance, 0, 'normal', null, null);
  }, 1200);
  window.setInterval(() => {
    if (!state || state.tasks.length === 0) return;
    spin(
      state.tasks,
      state.colors,
      Math.floor(randomFloat() * state.tasks.length),
      5000,
      3000,
      state.appearance,
      0,
      'normal',
      null,
      null,
    );
  }, 11000);
}

function render(next: State): void {
  const previousTasks = state?.tasks.map((task) => task.id).join('|') ?? '';
  state = next;
  applyAppearance(next.appearance);
  card.classList.toggle('no-bg', !next.panelBackground);
  buildWheel(next.tasks, next.colors, next.appearance);
  buildLights(next.lights);
  updateHub(next.centerImage);
  if (alwaysVisible) stage.classList.add('show');
  if (demoMode) startDemo();
  const nextTasks = next.tasks.map((task) => task.id).join('|');
  if (previousTasks && previousTasks !== nextTasks) tasksKey = '';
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
  colors: COLORS.slice(0, PREVIEW_TASKS.length),
  pending: 0,
  spinning: false,
  lastWinner: null,
  winner: null,
  winnerImage: null,
  eliminated: null,
  eliminatedIds: [],
  centerImage: '',
  palette: 'violet',
  lights: { enabled: true, symbol: '★', count: 18, size: 10, color: '#FFD166', offset: 0 },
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
        const payload = message.payload as { state: State };
        render(payload.state);
      } else if (message.type === 'state') {
        render(message.payload as State);
      } else if (message.type === 'event') {
        const payload = message.payload as {
          kind: string;
          data?: {
            tasks: SpinTask[];
            colors?: string[];
            winnerIndex: number;
            duration: number;
            hold: number;
            remaining?: number;
            format?: 'normal' | 'dropout';
            eliminated?: string | null;
            finalWinner?: string | null;
          };
        };
        if (payload.kind === 'spin' && payload.data) {
          spin(
            payload.data.tasks,
            payload.data.colors ?? COLORS.slice(0, payload.data.tasks.length),
            payload.data.winnerIndex,
            payload.data.duration,
            payload.data.hold,
            state?.appearance ?? PREVIEW_STATE.appearance,
            payload.data.remaining ?? 0,
            payload.data.format ?? 'normal',
            payload.data.eliminated ?? null,
            payload.data.finalWinner ?? null,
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
      mode?: State['mode'];
      format?: State['format'];
      wheel?: {
        palette?: string;
        centerImage?: string;
        lightsEnabled?: boolean;
        lightSymbol?: string;
        lightCount?: number;
        lightSize?: number;
        lightColor?: string;
        lightOffset?: number;
      };
      appearance?: Appearance & { background?: boolean };
    };
  };
  if (data?.type !== 'preview-config' || !data.config) return;
  const base = state ?? PREVIEW_STATE;
  const tasks = Array.isArray(data.config.tasks) ? data.config.tasks : base.tasks;
  const palette = data.config.wheel?.palette ?? base.palette;
  tasksKey = '';
  render({
    ...base,
    tasks,
    mode: data.config.mode ?? base.mode,
    format: data.config.format ?? base.format,
    centerImage: data.config.wheel?.centerImage ?? base.centerImage,
    palette,
    lights: {
      enabled: data.config.wheel?.lightsEnabled ?? base.lights.enabled,
      symbol: data.config.wheel?.lightSymbol ?? base.lights.symbol,
      count: Number(data.config.wheel?.lightCount ?? base.lights.count),
      size: Number(data.config.wheel?.lightSize ?? base.lights.size),
      color: data.config.wheel?.lightColor ?? base.lights.color,
      offset: Number(data.config.wheel?.lightOffset ?? base.lights.offset),
    },
    colors: base.colors,
    panelBackground: data.config.appearance?.background !== false,
    appearance: { ...base.appearance, ...(data.config.appearance ?? {}) },
  });
});
