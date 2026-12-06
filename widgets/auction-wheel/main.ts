import '../shared/appearance.css';
import { applyPanelAppearance, type PanelAppearance } from '../shared/appearance';
import { shouldApplyLiveState } from '../shared/design';

type SpinTask = { id: string; label: string; weight: number; imageUrl?: string };

type Lights = { enabled: boolean; symbol: string; count: number; size: number; color: string; offset: number };

type State = {
  tasks: SpinTask[];
  colors: string[];
  format: 'normal' | 'dropout';
  pending: number;
  spinning: boolean;
  roundActive?: boolean;
  autoSpin?: boolean;
  auctionName?: string;
  lastWinner: string | null;
  winner: string | null;
  winnerImage: string | null;
  eliminated: string | null;
  eliminatedIds: string[];
  centerImage: string;
  palette: string;
  lights: Lights;
  panelBackground: boolean;
  appearance: PanelAppearance;
};

type Segment = { task: SpinTask; start: number; end: number; color: string; path: SVGPathElement };

type SpinSnapshot = {
  tasks: SpinTask[];
  colors: string[];
  format: 'normal' | 'dropout';
  winnerIndex: number;
  duration: number;
  hold: number;
  eliminated: string | null;
  finalWinner: string | null;
  targetRotation: number;
};

const isPreview = location.pathname.startsWith('/preview/');
const query = new URLSearchParams(location.search);
const sceneBackdrop = isPreview || query.get('scene') === '1';
const alwaysVisible = query.get('always') === '1';
const embedded = query.get('embed') === '1';
const token = location.pathname.split('/').filter(Boolean)[1] ?? '';

const stage = document.getElementById('stage')!;
const card = document.getElementById('card')!;
const wheel = document.getElementById('wheel')!;
const svg = document.getElementById('wheelSvg') as unknown as SVGSVGElement;
const result = document.getElementById('result')!;
const resultLabel = document.getElementById('resultLabel')!;
const resultImage = document.getElementById('resultImage') as HTMLImageElement;
const resultText = document.getElementById('resultText')!;
const topLabel = document.getElementById('topLabel')!;
const auctionNameLabel = document.getElementById('auctionName')!;
const lightsEl = document.getElementById('lights')!;
const hub = document.getElementById('hub')!;
const hubMark = document.getElementById('hubMark')!;
const hubImage = document.getElementById('hubImage') as HTMLImageElement;

if (sceneBackdrop) document.body.classList.add('preview-scene');
if (embedded) document.body.classList.add('embed');
if (alwaysVisible || isPreview) stage.classList.add('show');

let state: State | null = null;
let segments: Segment[] = [];
let rotation = 0;
let wheelKey = '';
let resultTimer: number | null = null;
let hideTimer: number | null = null;
let labelFrame: number | null = null;
let lastRemaining = 0;
let highlightedId: string | null = null;
let activeSpin: SpinSnapshot | null = null;

const COLORS = ['#7c5cfc', '#2b2340', '#9a7cff', '#1d1926', '#5b3fd1', '#3a3150', '#b9a4ff', '#221d2c'];

function randomFloat(): number {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return (buffer[0] ?? 0) / 2 ** 32;
}

function normalize(angle: number): number {
  return ((angle % 360) + 360) % 360;
}

function point(angle: number, radius: number): { x: number; y: number } {
  const radians = (angle * Math.PI) / 180;
  return { x: 200 + radius * Math.cos(radians), y: 200 + radius * Math.sin(radians) };
}

function buildWheel(tasks: SpinTask[], colors: string[]): void {
  const key = tasks
    .map((task, index) => `${task.id}:${task.label}:${task.displayWeight ?? task.weight}:${colors[index] ?? ''}`)
    .join('|');
  if (key === wheelKey) return;
  wheelKey = key;
  svg.innerHTML = '';
  segments = [];
  const total =
    tasks.reduce((sum, task) => sum + Math.max(0, task.displayWeight ?? task.weight), 0) || 1;
  if (tasks.length === 0) {
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '200');
    circle.setAttribute('cy', '200');
    circle.setAttribute('r', '190');
    circle.setAttribute('fill', '#221d2c');
    svg.appendChild(circle);
    topLabel.textContent = state?.auctionName || 'Колесо удачи';
    return;
  }
  let cursor = -90;
  for (let index = 0; index < tasks.length; index += 1) {
    const task = tasks[index]!;
    const span = (Math.max(0, task.displayWeight ?? task.weight) / total) * 360;
    const start = cursor;
    const end = cursor + span;
    cursor = end;
    const color = colors[index] ?? COLORS[index % COLORS.length]!;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    if (span >= 359.999) {
      path.setAttribute('d', 'M200,10 A190,190 0 1,1 199.99,10 Z');
    } else if (span > 0.001) {
      const p1 = point(start, 190);
      const p2 = point(end, 190);
      const large = span > 180 ? 1 : 0;
      path.setAttribute('d', `M200,200 L${p1.x},${p1.y} A190,190 0 ${large},1 ${p2.x},${p2.y} Z`);
    } else {
      path.setAttribute('d', 'M200,200 Z');
    }
    path.setAttribute('fill', color);
    path.setAttribute('stroke', 'rgba(255,255,255,.08)');
    path.setAttribute('stroke-width', '1');
    path.dataset.index = String(index);
    path.dataset.id = task.id;
    path.classList.add('sector');
    svg.appendChild(path);
    segments.push({ task, start, end, color, path });
  }
  applyHighlight();
}

function sectorAtPointer(angle: number): Segment | undefined {
  const local = normalize(-90 - angle);
  return segments.find((segment) => {
    const start = normalize(segment.start);
    const end = normalize(segment.end);
    if (start <= end) return local >= start && local < end;
    return local >= start || local < end;
  });
}

function currentSector(): Segment | undefined {
  let angle = rotation;
  const transform = getComputedStyle(wheel).transform;
  if (transform && transform !== 'none') {
    try {
      const matrix = new DOMMatrixReadOnly(transform);
      angle = (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI;
    } catch {
      // ignore
    }
  }
  return sectorAtPointer(angle);
}

function setTopLabel(text: string): void {
  topLabel.textContent = text;
}

function applyHighlight(): void {
  for (const segment of segments) {
    segment.path.classList.toggle('dim', Boolean(highlightedId) && segment.task.id !== highlightedId);
  }
}

function highlight(id: string | null): void {
  highlightedId = id;
  applyHighlight();
  if (id) {
    const segment = segments.find((item) => item.task.id === id);
    if (segment) setTopLabel(segment.task.label);
  } else {
    const segment = currentSector();
    setTopLabel(segment?.task.label ?? 'Колесо удачи');
  }
}

function buildLights(lights: Lights): void {
  lightsEl.innerHTML = '';
  lightsEl.style.setProperty('--light-color', lights.color);
  lightsEl.style.setProperty('--light-size', `${lights.size}px`);
  if (!lights.enabled) return;
  const count = Math.max(0, Math.min(48, Math.round(lights.count)));
  const radius = 315 + Math.max(0, lights.offset);
  for (let index = 0; index < count; index += 1) {
    const angle = (index * 360) / count - 90;
    const radians = (angle * Math.PI) / 180;
    const light = document.createElement('span');
    light.className = `light ${lights.symbol === 'bulb' ? 'bulb' : ''}`;
    light.style.left = `calc(50% + ${Math.cos(radians) * radius}px)`;
    light.style.top = `calc(50% + ${Math.sin(radians) * radius}px)`;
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
  if (labelFrame) cancelAnimationFrame(labelFrame);
  resultTimer = null;
  hideTimer = null;
  labelFrame = null;
}

function startLabelLoop(): void {
  const tick = () => {
    const segment = currentSector();
    if (segment) setTopLabel(segment.task.label);
    if (state?.spinning || lastRemaining > 0) {
      labelFrame = requestAnimationFrame(tick);
    }
  };
  labelFrame = requestAnimationFrame(tick);
}

function showResult(label: string, text: string, image: string | null): void {
  resultLabel.textContent = label;
  resultText.textContent = text;
  if (image) {
    resultImage.src = image;
    resultImage.hidden = false;
  } else {
    resultImage.hidden = true;
    resultImage.removeAttribute('src');
  }
  result.hidden = false;
}

function spin(
  tasks: SpinTask[],
  colors: string[],
  winnerIndex: number,
  duration: number,
  hold: number,
  appearance: PanelAppearance,
  remaining: number,
  format: 'normal' | 'dropout',
  eliminated: string | null,
  finalWinner: string | null,
): void {
  if (tasks.length === 0) return;
  buildWheel(tasks, colors);
  applyPanelAppearance(appearance);
  clearTimers();
  lastRemaining = remaining;
  result.hidden = true;
  stage.classList.add('show');

  const winner = segments[winnerIndex] ?? segments[0];
  if (!winner) return;
  const span = winner.end - winner.start;
  const nearEdge = randomFloat() < 0.38;
  const jitter = nearEdge
    ? randomFloat() < 0.5
      ? 0.015 + randomFloat() * 0.055
      : 0.93 + randomFloat() * 0.055
    : 0.28 + randomFloat() * 0.44;
  const targetAngle = winner.start + span * jitter;
  const target = -90 - targetAngle;
  const current = normalize(rotation);
  const delta = normalize(target - current);
  rotation += 360 * (5 + Math.floor(randomFloat() * 4)) + delta;
  activeSpin = {
    tasks,
    colors,
    format,
    winnerIndex,
    duration,
    hold,
    eliminated,
    finalWinner,
    targetRotation: rotation,
  };
  wheel.style.transitionDuration = `${duration}ms`;
  wheel.style.transform = `rotate(${rotation}deg)`;
  startLabelLoop();

  resultTimer = window.setTimeout(() => {
    if (format === 'dropout') {
      const winnerText = finalWinner ?? eliminated ?? winner.task.label;
      showResult(finalWinner ? 'Победитель' : 'Выбыл', winnerText, null);
    } else {
      showResult('Победитель', winner.task.label, winner.task.imageUrl ?? null);
    }
  }, duration);

  if (format === 'dropout' && !finalWinner) {
    hideTimer = window.setTimeout(() => {
      result.hidden = true;
      const more = lastRemaining > 0 || (state?.pending ?? 0) > 0;
      if (!more && !alwaysVisible) stage.classList.remove('show');
      if (!more) {
        const segment = currentSector();
        setTopLabel(segment?.task.label ?? state?.auctionName ?? 'Колесо удачи');
      }
    }, duration + Math.max(800, hold));
  }
}

function stopSpin(): void {
  if (!activeSpin) return;
  const spin = activeSpin;
  activeSpin = null;
  clearTimers();
  rotation = spin.targetRotation;
  wheel.style.transitionDuration = '0ms';
  wheel.style.transform = `rotate(${rotation}deg)`;
  const winner = spin.tasks[spin.winnerIndex];
  if (spin.format === 'dropout') {
    const winnerText = spin.finalWinner ?? spin.eliminated ?? winner?.label ?? '';
    showResult(spin.finalWinner ? 'Победитель' : 'Выбыл', winnerText, null);
  } else {
    showResult('Победитель', winner?.label ?? '', winner?.imageUrl ?? null);
  }
  stage.classList.add('show');
  const segment = currentSector();
  setTopLabel(winner?.label ?? segment?.task.label ?? state?.auctionName ?? 'Колесо удачи');
}

function resetVisual(): void {
  clearTimers();
  activeSpin = null;
  rotation = 0;
  wheel.style.transitionDuration = '0ms';
  wheel.style.transform = 'rotate(0deg)';
  result.hidden = true;
  highlightedId = null;
  applyHighlight();
  if (!alwaysVisible && !isPreview) stage.classList.remove('show');
  const segment = currentSector();
  setTopLabel(segment?.task.label ?? state?.auctionName ?? 'Колесо удачи');
}

function render(next: State): void {
  const previous = state;
  const previousWinner = previous?.winner ?? null;
  const hadFlow =
    Boolean(previous?.spinning) ||
    Boolean(previous?.winner) ||
    (previous?.eliminatedIds?.length ?? 0) > 0 ||
    (previous?.pending ?? 0) > 0;
  state = next;
  applyPanelAppearance(next.appearance);
  card.classList.toggle('no-bg', !next.panelBackground);
  auctionNameLabel.textContent = next.auctionName || 'Аукцион';
  buildWheel(next.tasks, next.colors);
  buildLights(next.lights);
  updateHub(next.centerImage);
  if (alwaysVisible || isPreview) stage.classList.add('show');
  if (!next.spinning && !next.winner && next.pending === 0 && next.eliminatedIds.length === 0 && hadFlow) {
    resetVisual();
    return;
  }
  if (!next.spinning && next.winner && next.winner !== previousWinner) {
    showResult('Победитель', next.winner, next.winnerImage ?? null);
    stage.classList.add('show');
  }
  if (!next.spinning && !highlightedId) {
    const segment = currentSector();
    setTopLabel(next.winner ?? segment?.task.label ?? next.auctionName ?? 'Колесо удачи');
  }
}

function fit(): void {
  const scale = Math.min(window.innerWidth / 800, window.innerHeight / 800);
  document.documentElement.style.setProperty('--scale', String(scale));
}
window.addEventListener('resize', fit);
fit();

const PREVIEW_STATE: State = {
  tasks: [
    { id: '1', label: 'Скип очереди', weight: 4 },
    { id: '2', label: 'Сменить сцену', weight: 2 },
    { id: '3', label: 'Комплимент чату', weight: 1 },
  ],
  colors: COLORS.slice(0, 3),
  format: 'normal',
  pending: 0,
  spinning: false,
  roundActive: false,
  autoSpin: true,
  auctionName: 'Аукцион',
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
        render((message.payload as { state: State }).state);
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
        } else if (payload.kind === 'spin-stop') {
          stopSpin();
        }
      }
    } catch {
      // ignore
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

hub.addEventListener('click', () => {
  if (alwaysVisible) window.parent.postMessage({ type: 'wheel-center-click' }, '*');
});

window.addEventListener('message', (event) => {
  const data = event.data as {
    type?: string;
    id?: string | null;
    config?: {
      format?: State['format'];
      wheel?: {
        palette?: string;
        lightsEnabled?: boolean;
        lightSymbol?: string;
        lightCount?: number;
        lightSize?: number;
        lightOffset?: number;
        lightColor?: string;
      };
      appearance?: PanelAppearance & { background?: boolean };
    };
  };
  if (data?.type === 'wheel-highlight') {
    highlight(data.id ?? null);
    return;
  }
  if (data?.type !== 'preview-config' || !data.config) return;
  const base = state ?? PREVIEW_STATE;
  const wheelConfig = data.config.wheel ?? {};
  wheelKey = '';
  render({
    ...base,
    format: data.config.format ?? base.format,
    palette: wheelConfig.palette ?? base.palette,
    lights: {
      enabled: wheelConfig.lightsEnabled ?? base.lights.enabled,
      symbol: wheelConfig.lightSymbol ?? base.lights.symbol,
      count: Number(wheelConfig.lightCount ?? base.lights.count),
      size: Number(wheelConfig.lightSize ?? base.lights.size),
      color: wheelConfig.lightColor ?? base.lights.color,
      offset: Number(wheelConfig.lightOffset ?? base.lights.offset),
    },
    panelBackground: data.config.appearance?.background !== false,
    appearance: { ...base.appearance, ...(data.config.appearance ?? {}) },
  });
});
