import '../shared/appearance.css';
import { applyPanelAppearance, type PanelAppearance } from '../shared/appearance';
import { shouldApplyLiveState } from '../shared/design';
import { applyTextPositions, enableTextMove } from '../shared/text-move';

type Appearance = PanelAppearance;

type State = {
  raised: number;
  interval: number;
  max: number;
  passed: number;
  segmentPct: number;
  fillDuration: number;
  symbol: string;
  imageUrl: string;
  symbolScale: number;
  showTicks: boolean;
  tickColor: string;
  tickOpacity: number;
  markStyle: 'glass' | 'accent' | 'custom';
  markColor: string;
  markBorderColor: string;
  markOpacity: number;
  markDoneFill: boolean;
  markBackground: boolean;
  markBorder: boolean;
  symbolOutlineWidth: number;
  symbolOutlineColor: string;
  dimMode: 'unpassed' | 'passed' | 'none';
  rewardEffect: boolean;
  rewardDuration: number;
  rewardFly: boolean;
  combo: boolean;
  flashBar: boolean;
  pulseMarks: boolean;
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
const label = document.querySelector<HTMLElement>('.prize-head .label')!;
const ghost = document.getElementById('ghost')!;
const fill = document.getElementById('fill')!;
const marksEl = document.getElementById('marks')!;
const comboEl = document.getElementById('combo')!;
const comboSymbol = document.getElementById('comboSymbol')!;
const comboCount = document.getElementById('comboCount')!;

if (sceneBackdrop) document.body.classList.add('preview-scene');

let state: State | null = null;
let marksKey = '';
let firstPaint = true;
let displayedPassed = 0;
const activationTimers: number[] = [];
let comboTimer: number | null = null;
let comboValue = 0;
let flashTimer: number | null = null;

function symbol(code: string): string {
  return SYMBOLS[code.toUpperCase()] ?? code.toUpperCase();
}

function formatAmount(amount: number): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(amount);
}

function applyAppearance(next: State): void {
  applyPanelAppearance(next.appearance, { radius: 36 });
  const root = document.documentElement.style;
  root.setProperty('--symbol-scale', String(next.symbolScale));
  root.setProperty('--tick-color', next.tickColor);
  root.setProperty('--tick-opacity', String(next.tickOpacity));
  root.setProperty(
    '--mark-idle-opacity',
    next.dimMode === 'unpassed' ? String(next.markOpacity) : '1',
  );
  root.setProperty(
    '--mark-done-opacity',
    next.dimMode === 'passed' ? String(next.markOpacity) : '1',
  );
  root.setProperty('--mark-symbol-outline-width', `${next.symbolOutlineWidth ?? 0}px`);
  root.setProperty('--mark-symbol-outline-color', next.symbolOutlineColor ?? '#FFFFFF');
  marksEl.classList.toggle('no-mark-bg', next.markBackground === false);
  marksEl.classList.toggle('no-mark-border', next.markBorder === false);

  if (next.markStyle === 'accent') {
    root.setProperty('--mark-bg', 'color-mix(in srgb, var(--accent) 24%, transparent)');
    root.setProperty('--mark-border', 'color-mix(in srgb, var(--accent) 65%, transparent)');
    root.setProperty('--mark-done-bg', next.markDoneFill ? 'color-mix(in srgb, var(--accent) 42%, transparent)' : 'var(--mark-bg)');
  } else if (next.markStyle === 'custom') {
    root.setProperty('--mark-bg', `color-mix(in srgb, ${next.markColor} 24%, transparent)`);
    root.setProperty('--mark-border', `color-mix(in srgb, ${next.markBorderColor} 65%, transparent)`);
    root.setProperty(
      '--mark-done-bg',
      next.markDoneFill ? `color-mix(in srgb, ${next.markColor} 42%, transparent)` : 'var(--mark-bg)',
    );
  } else {
    root.setProperty('--mark-bg', 'color-mix(in srgb, var(--glass-tint) 90%, black)');
    root.setProperty('--mark-border', 'rgba(255, 255, 255, 0.12)');
    root.setProperty(
      '--mark-done-bg',
      next.markDoneFill ? 'color-mix(in srgb, var(--accent) 38%, transparent)' : 'var(--mark-bg)',
    );
  }
}

function buildMarks(next: State): void {
  const count = Math.max(1, Math.min(40, Math.floor(next.max / next.interval)));
  const key = `${count}:${next.symbol}:${next.imageUrl}:${next.symbolScale}`;
  if (key === marksKey) {
    for (const mark of marksEl.children) {
      const index = Number((mark as HTMLElement).dataset.index);
      mark.classList.toggle('done', index <= displayedPassed);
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
    mark.title = `Сегмент ${index}: ${formatAmount(index * next.interval)} ${symbol(next.currency)}`;
    mark.setAttribute('aria-label', mark.title);
    if (next.imageUrl) {
      const img = document.createElement('img');
      img.src = next.imageUrl;
      img.alt = '';
      mark.appendChild(img);
    } else {
      mark.textContent = next.symbol;
    }
    mark.classList.toggle('done', index <= displayedPassed);
    marksEl.appendChild(mark);
  }
}

function spawnReward(index: number, next: State, delay: number): void {
  const mark = marksEl.querySelector<HTMLElement>(`[data-index="${index}"]`);
  if (!mark) return;
  const cardRect = card.getBoundingClientRect();
  const markRect = mark.getBoundingClientRect();
  const reward = document.createElement('span');
  reward.className = `reward ${next.rewardFly ? 'fly' : 'pop'}`;
  reward.style.left = `${markRect.left - cardRect.left + markRect.width / 2}px`;
  reward.style.top = `${markRect.top - cardRect.top + markRect.height / 2}px`;
  reward.style.setProperty('--reward-duration', `${next.rewardDuration}s`);
  reward.style.setProperty('--reward-delay', `${delay}s`);
  if (next.imageUrl) {
    const img = document.createElement('img');
    img.src = next.imageUrl;
    img.alt = '';
    reward.appendChild(img);
  } else {
    reward.textContent = next.symbol;
  }
  card.appendChild(reward);
  window.setTimeout(() => reward.remove(), (next.rewardDuration + delay) * 1000 + 300);
}

function showCombo(next: State, delta: number): void {
  if (!next.combo || delta <= 0) return;
  if (comboEl.hidden) comboValue = 0;
  comboValue += delta;
  comboSymbol.textContent = next.symbol;
  comboCount.textContent = `x${comboValue}`;
  comboEl.hidden = false;
  comboEl.classList.remove('pulse');
  void comboEl.offsetWidth;
  comboEl.classList.add('pulse');
  if (comboTimer) window.clearTimeout(comboTimer);
  comboTimer = window.setTimeout(
    () => {
      comboEl.hidden = true;
      comboValue = 0;
    },
    (next.fillDuration + next.rewardDuration) * 1000,
  );
}

function clearActivationTimers(): void {
  for (const timer of activationTimers) window.clearTimeout(timer);
  activationTimers.length = 0;
  if (comboTimer) window.clearTimeout(comboTimer);
  if (flashTimer) window.clearTimeout(flashTimer);
  comboTimer = null;
  flashTimer = null;
  comboEl.hidden = true;
  comboValue = 0;
}

function activateSegment(index: number, next: State): void {
  if (index <= displayedPassed) return;
  displayedPassed = index;
  const mark = marksEl.querySelector<HTMLElement>(`[data-index="${index}"]`);
  if (mark) {
    mark.classList.add('done');
    if (next.pulseMarks) {
      mark.classList.remove('burst');
      void mark.offsetWidth;
      mark.classList.add('burst');
      window.setTimeout(() => mark.classList.remove('burst'), next.rewardDuration * 1000);
    }
  }
  if (next.rewardEffect) spawnReward(index, next, 0);
  if (next.flashBar) {
    card.classList.add('flash');
    if (flashTimer) window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => card.classList.remove('flash'), next.rewardDuration * 1000);
  }
  showCombo(next, 1);
}

function render(next: State): void {
  const previousRaised = state?.raised ?? next.raised;
  const previousInterval = state?.interval ?? next.interval;
  state = next;
  applyAppearance(next);
  applyTextPositions(
    card,
    [
      { key: 'label', element: label },
      { key: 'value', element: value },
    ],
    next.appearance,
  );
  const pct = Math.min(100, (next.raised / next.max) * 100);
  value.textContent = `${formatAmount(next.raised)} / ${formatAmount(next.max)} ${symbol(next.currency)}`;
  ghost.style.width = `${pct}%`;
  fill.style.transitionDuration = firstPaint ? '0ms' : `${next.fillDuration}s`;
  fill.style.width = `${pct}%`;
  card.classList.toggle('no-bg', !next.panelBackground);
  card.classList.toggle('no-ticks', !next.showTicks);

  if (firstPaint) {
    displayedPassed = next.passed;
    buildMarks(next);
  } else if (next.raised < previousRaised || next.passed < displayedPassed) {
    clearActivationTimers();
    displayedPassed = next.passed;
    buildMarks(next);
  } else if (next.interval !== previousInterval) {
    clearActivationTimers();
    displayedPassed = next.passed;
    buildMarks(next);
  } else {
    buildMarks(next);
    if (next.raised > previousRaised) {
      const from = Math.max(displayedPassed, Math.floor(previousRaised / next.interval));
      const delta = next.raised - previousRaised;
      for (let index = from + 1; index <= next.passed; index += 1) {
        const target = index * next.interval;
        const progress = Math.max(0, Math.min(1, (target - previousRaised) / delta));
        const delay = progress * next.fillDuration * 1000;
        const timer = window.setTimeout(() => activateSegment(index, next), delay);
        activationTimers.push(timer);
      }
    }
  }
  firstPaint = false;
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
  symbolScale: 1,
  showTicks: true,
  tickColor: '#FFFFFF',
  tickOpacity: 0.18,
  markStyle: 'glass',
  markColor: '#A78BFA',
  markBorderColor: '#A78BFA',
  markOpacity: 0.32,
  markDoneFill: true,
  markBackground: true,
  markBorder: true,
  symbolOutlineWidth: 0,
  symbolOutlineColor: '#FFFFFF',
  dimMode: 'unpassed',
  rewardEffect: true,
  rewardDuration: 1,
  rewardFly: true,
  combo: true,
  flashBar: true,
  pulseMarks: true,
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
  let demo = { ...PREVIEW_STATE };
  window.setInterval(() => {
    const nextRaised = demo.raised + demo.interval > demo.max ? 0 : demo.raised + demo.interval;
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
      prize?: { interval?: number; max?: number; fillDuration?: number };
      appearance?: Appearance & {
        background?: boolean;
        symbol?: string;
        imageUrl?: string;
        symbolScale?: number;
        showTicks?: boolean;
        tickColor?: string;
        tickOpacity?: number;
        markStyle?: State['markStyle'];
        markColor?: string;
        markBorderColor?: string;
        markOpacity?: number;
        markDoneFill?: boolean;
        markBackground?: boolean;
        markBorder?: boolean;
        symbolOutlineWidth?: number;
        symbolOutlineColor?: string;
        dimMode?: State['dimMode'];
        rewardEffect?: boolean;
        rewardDuration?: number;
        rewardFly?: boolean;
        combo?: boolean;
        flashBar?: boolean;
        pulseMarks?: boolean;
      };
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
    const base = state ?? PREVIEW_STATE;
    const raised = Math.round(base.max * ratio * 100) / 100;
    render({
      ...base,
      raised,
      passed: Math.floor(raised / base.interval),
      segmentPct: ratio === 1 ? 100 : ((raised % base.interval) / base.interval) * 100,
    });
    return;
  }
  if (data?.type !== 'preview-config' || !data.config) return;
  const base = state ?? PREVIEW_STATE;
  const interval = Number(data.config.prize?.interval ?? base.interval) || base.interval;
  const max = Math.max(interval, Number(data.config.prize?.max ?? base.max) || base.max);
  const raised = base.raised;
  const appearance = data.config.appearance ?? {};
  render({
    ...base,
    interval,
    max,
    passed: Math.floor(raised / interval),
    fillDuration: Number(data.config.prize?.fillDuration ?? base.fillDuration) || base.fillDuration,
    symbol: appearance.symbol ?? base.symbol,
    imageUrl: appearance.imageUrl ?? base.imageUrl,
    symbolScale: Number(appearance.symbolScale ?? base.symbolScale),
    showTicks: appearance.showTicks ?? base.showTicks,
    tickColor: appearance.tickColor ?? base.tickColor,
    tickOpacity: Number(appearance.tickOpacity ?? base.tickOpacity),
    markStyle: appearance.markStyle ?? base.markStyle,
    markColor: appearance.markColor ?? base.markColor,
    markBorderColor: appearance.markBorderColor ?? base.markBorderColor,
    markOpacity: Number(appearance.markOpacity ?? base.markOpacity),
    markDoneFill: appearance.markDoneFill ?? base.markDoneFill,
    markBackground: appearance.markBackground ?? base.markBackground,
    markBorder: appearance.markBorder ?? base.markBorder,
    symbolOutlineWidth: Number(appearance.symbolOutlineWidth ?? base.symbolOutlineWidth),
    symbolOutlineColor: appearance.symbolOutlineColor ?? base.symbolOutlineColor,
    dimMode: appearance.dimMode ?? base.dimMode,
    rewardEffect: appearance.rewardEffect ?? base.rewardEffect,
    rewardDuration: Number(appearance.rewardDuration ?? base.rewardDuration),
    rewardFly: appearance.rewardFly ?? base.rewardFly,
    combo: appearance.combo ?? base.combo,
    flashBar: appearance.flashBar ?? base.flashBar,
    pulseMarks: appearance.pulseMarks ?? base.pulseMarks,
    panelBackground: appearance.background !== false,
    appearance: { ...base.appearance, ...appearance },
  });
});
