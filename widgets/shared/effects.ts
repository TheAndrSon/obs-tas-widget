import type { PanelAppearance, ParticleSettings } from './appearance';

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  phase: number;
  rotation: number;
  spin: number;
  foreground: boolean;
};

type Engine = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  particles: Particle[];
  settings: ParticleSettings;
  key: string;
  raf: number;
  last: number;
  width: number;
  height: number;
};

const engines = new WeakMap<HTMLElement, Engine>();
const videoNodes = new WeakMap<HTMLElement, HTMLVideoElement>();

const PALETTES: Record<string, string[]> = {
  snow: ['#FFFFFF', '#DBEAFE', '#BFDBFE', '#F8FAFC'],
  fire: ['#FF7B54', '#FFD166', '#E84A5F', '#FFF1B8'],
  neon: ['#A78BFA', '#22D3EE', '#F472B6', '#FFFFFF'],
  pastel: ['#F6C6D8', '#C8E7FF', '#D8F3DC', '#FFF1B8'],
  gold: ['#FFD166', '#F2C879', '#FFF1B8', '#E0A84C'],
};

function colorsFor(settings: ParticleSettings): string[] {
  if (settings.palette && settings.palette !== 'custom' && PALETTES[settings.palette]) {
    return PALETTES[settings.palette]!;
  }
  return [settings.color1, settings.color2, settings.color3].filter((value) => value && value.trim());
}

function random(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function particle(settings: ParticleSettings, width: number, height: number, index: number): Particle {
  const colors = colorsFor(settings);
  const size = random(settings.sizeMin, Math.max(settings.sizeMin + 0.1, settings.sizeMax));
  const type = settings.type;
  const speed = Math.max(0.05, settings.speed);
  const base = {
    x: random(0, width),
    y: random(0, height),
    vx: random(-8, 8) * settings.drift,
    vy: 0,
    size,
    color: colors[index % Math.max(1, colors.length)] ?? '#FFFFFF',
    alpha: 1,
    phase: random(0, Math.PI * 2),
    rotation: random(0, Math.PI * 2),
    spin: random(-1.2, 1.2),
    foreground: false,
  } satisfies Particle;

  if (type === 'snow') {
    base.foreground = index % 4 === 0;
    base.size = base.foreground ? size * 1.9 : size * 0.65;
    base.vy = base.foreground ? random(12, 30) * speed : random(35, 75) * speed;
    base.vx = random(-6, 6) * settings.drift;
    return base;
  }
  if (type === 'rise' || type === 'bubbles') {
    base.y = random(height * 0.25, height + 20);
    base.vy = -random(16, 48) * speed;
    base.vx = random(-5, 5) * settings.drift;
    return base;
  }
  if (type === 'fall' || type === 'confetti') {
    base.y = random(-height * 0.2, height);
    base.vy = random(20, 65) * speed;
    base.vx = random(-10, 10) * settings.drift;
    return base;
  }
  if (type === 'sparkle') {
    base.vx = 0;
    base.vy = 0;
    base.size = size * 0.8;
    return base;
  }
  base.vy = random(10, 35) * speed;
  return base;
}

function rebuild(engine: Engine, panel: HTMLElement): void {
  const width = Math.max(1, panel.clientWidth);
  const height = Math.max(1, panel.clientHeight);
  engine.width = width;
  engine.height = height;
  engine.canvas.width = width;
  engine.canvas.height = height;
  const count = Math.max(0, Math.min(160, Math.round(engine.settings.count)));
  engine.particles = Array.from({ length: count }, (_, index) =>
    particle(engine.settings, width, height, index),
  );
}

function ensureEngine(panel: HTMLElement, settings: ParticleSettings): Engine {
  let engine = engines.get(panel);
  if (!engine) {
    const canvas = document.createElement('canvas');
    canvas.className = 'panel-particles';
    canvas.setAttribute('aria-hidden', 'true');
    panel.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    engine = {
      canvas,
      ctx,
      particles: [],
      settings,
      key: '',
      raf: 0,
      last: 0,
      width: 1,
      height: 1,
    };
    engines.set(panel, engine);
  }
  return engine;
}

function draw(engine: Engine, dt: number): void {
  const { ctx, canvas, settings } = engine;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const colors = colorsFor(settings);
  const glow = Math.max(0, settings.glow);
  for (const item of engine.particles) {
    const speed = Math.max(0.05, settings.speed);
    if (settings.direction === 'up') item.vy = -Math.abs(item.vy);
    else if (settings.direction === 'down') item.vy = Math.abs(item.vy);
    else if (settings.direction === 'left') item.vx = -Math.abs(item.vx || 10);
    else if (settings.direction === 'right') item.vx = Math.abs(item.vx || 10);

    item.x += item.vx * dt;
    item.y += item.vy * dt;
    item.phase += dt * 2.2;
    item.rotation += item.spin * dt;
    if (settings.type !== 'sparkle' && settings.drift > 0) {
      item.x += Math.sin(item.phase) * settings.drift * 6 * dt;
    }

    if (item.y > engine.height + 40) item.y = -30;
    if (item.y < -40) item.y = engine.height + 30;
    if (item.x > engine.width + 40) item.x = -30;
    if (item.x < -40) item.x = engine.width + 30;

    const twinkle =
      settings.twinkle > 0
        ? 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(item.phase * (1 + settings.twinkle * 2)))
        : 1;
    const alpha = Math.max(0, Math.min(1, settings.opacity * item.alpha * twinkle));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = item.color;
    if (glow > 0) {
      ctx.shadowBlur = glow * 2;
      ctx.shadowColor = item.color;
    }
    if (settings.type === 'snow' && item.foreground) {
      ctx.filter = 'blur(2.5px)';
    }

    if (settings.type === 'confetti') {
      ctx.translate(item.x, item.y);
      ctx.rotate(item.rotation);
      ctx.fillRect(-item.size / 2, -item.size / 4, item.size, Math.max(2, item.size / 2));
    } else if (settings.type === 'sparkle') {
      ctx.translate(item.x, item.y);
      ctx.rotate(item.rotation);
      const size = item.size * 0.72;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.25, -size * 0.25);
      ctx.lineTo(size, 0);
      ctx.lineTo(size * 0.25, size * 0.25);
      ctx.lineTo(0, size);
      ctx.lineTo(-size * 0.25, size * 0.25);
      ctx.lineTo(-size, 0);
      ctx.lineTo(-size * 0.25, -size * 0.25);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  if (glow > 0) {
    ctx.shadowBlur = 0;
  }
  if (colors.length === 0) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

function tick(engine: Engine, time: number): void {
  const dt = Math.min(0.05, Math.max(0, (time - engine.last) / 1000));
  engine.last = time;
  draw(engine, dt || 0.016);
  engine.raf = requestAnimationFrame((next) => tick(engine, next));
}

function applyVideo(panel: HTMLElement, appearance: PanelAppearance): void {
  const url = appearance.backgroundVideoEnabled === false ? '' : appearance.backgroundVideo?.trim() ?? '';
  const isVideo = /\.(mp4|webm|mov)(?:[?#].*)?$/i.test(url) || url.startsWith('data:video/');
  if (!url || !isVideo) {
    if (videoNodes.has(panel)) {
      const existing = videoNodes.get(panel)!;
      existing.pause();
      existing.remove();
      videoNodes.delete(panel);
    }
    panel.classList.remove('video-alpha');
    return;
  }
  let video = videoNodes.get(panel);
  if (!video) {
    video = document.createElement('video');
    video.className = 'panel-video';
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.setAttribute('aria-hidden', 'true');
    panel.insertBefore(video, panel.firstChild);
    videoNodes.set(panel, video);
  }
  if (video.src !== url) video.src = url;
  video.loop = appearance.backgroundVideoLoop !== false;
  video.style.opacity = String(Math.min(1, Math.max(0, appearance.backgroundVideoOpacity ?? 0.8)));
  video.style.filter = `brightness(${(1 - Math.min(1, Math.max(0, appearance.backgroundVideoDim ?? 0))).toFixed(2)})`;
  panel.classList.toggle('video-alpha', appearance.backgroundVideoAlpha === true);
  if (video.paused) void video.play().catch(() => undefined);
}

function applyParticles(panel: HTMLElement, appearance: PanelAppearance): void {
  const settings = appearance.particles;
  if (!settings || settings.type === 'none' || settings.count <= 0) {
    const engine = engines.get(panel);
    if (engine) {
      cancelAnimationFrame(engine.raf);
      engine.canvas.remove();
      engines.delete(panel);
    }
    return;
  }

  const engine = ensureEngine(panel, settings);
  engine.settings = settings;
  const key = [
    settings.type,
    settings.count,
    settings.sizeMin,
    settings.sizeMax,
    settings.palette,
    settings.color1,
    settings.color2,
    settings.color3,
    settings.direction,
  ].join('|');
  if (key !== engine.key) {
    engine.key = key;
    rebuild(engine, panel);
  } else if (
    engine.canvas.width !== Math.max(1, panel.clientWidth) ||
    engine.canvas.height !== Math.max(1, panel.clientHeight)
  ) {
    rebuild(engine, panel);
  }
  if (!engine.raf) {
    engine.last = performance.now();
    engine.raf = requestAnimationFrame((time) => tick(engine, time));
  }
}

export function applyPanelLayers(appearance: PanelAppearance): void {
  for (const panel of document.querySelectorAll<HTMLElement>('.glass:not(.price)')) {
    applyVideo(panel, appearance);
    applyParticles(panel, appearance);
  }
}
