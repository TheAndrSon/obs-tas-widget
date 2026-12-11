import { deepMerge, getPath, type WidgetAppearance, type WidgetManifest, type WidgetRecord } from '@obs-widgets/core';
import type { RealtimeHub } from '../realtime.js';
import type { JsonStore } from '../store.js';
import type { ActionResult, RuntimeLookup, RuntimeState, WidgetRuntime } from './types.js';

export function readAppearance(config: Record<string, unknown>): WidgetAppearance {
  const string = (path: string, fallback: string) => {
    const value = getPath(config, path);
    return typeof value === 'string' ? value : fallback;
  };
  const bool = (path: string, fallback: boolean) => {
    const value = getPath(config, path);
    return typeof value === 'boolean' ? value : fallback;
  };
  const number = (path: string, fallback: number) => {
    const value = getPath(config, path);
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  };
  const borderStyleRaw = string('appearance.borderStyle', 'solid');
  const borderStyle: WidgetAppearance['borderStyle'] =
    borderStyleRaw === 'neon' ||
    borderStyleRaw === 'flicker' ||
    borderStyleRaw === 'pulse' ||
    borderStyleRaw === 'halo' ||
    borderStyleRaw === 'shimmer'
      ? borderStyleRaw
      : bool('appearance.borderFlicker', false)
        ? 'flicker'
        : 'solid';
  const materialRaw = string('appearance.material', 'none');
  const material: NonNullable<WidgetAppearance['material']> =
    materialRaw === 'glass' ||
    materialRaw === 'solid' ||
    materialRaw === 'gradient' ||
    materialRaw === 'frosted' ||
    materialRaw === 'neon' ||
    materialRaw === 'metal'
      ? materialRaw
      : 'none';

  const particlesTypeRaw = string('appearance.particles.type', 'none');
  const particlesType: NonNullable<NonNullable<WidgetAppearance['particles']>['type']> =
    particlesTypeRaw === 'snow' ||
    particlesTypeRaw === 'rise' ||
    particlesTypeRaw === 'fall' ||
    particlesTypeRaw === 'sparkle' ||
    particlesTypeRaw === 'bubbles' ||
    particlesTypeRaw === 'confetti'
      ? particlesTypeRaw
      : 'none';
  const directionRaw = string('appearance.particles.direction', 'auto');
  const direction: NonNullable<NonNullable<WidgetAppearance['particles']>['direction']> =
    directionRaw === 'left' || directionRaw === 'right' || directionRaw === 'up' || directionRaw === 'down'
      ? directionRaw
      : 'auto';

  const barFillRaw = string('appearance.bar.fill', 'gradient');
  const barFill: NonNullable<NonNullable<WidgetAppearance['bar']>['fill']> =
    barFillRaw === 'solid' || barFillRaw === 'image' ? barFillRaw : 'gradient';
  const barAnimationRaw = string('appearance.bar.animation', 'none');
  const barAnimation: NonNullable<NonNullable<WidgetAppearance['bar']>['animation']> =
    barAnimationRaw === 'pulse' || barAnimationRaw === 'shimmer' ? barAnimationRaw : 'none';

  return {
    accent: string('appearance.accent', '#A78BFA'),
    text: string('appearance.text', '#F2EDE7'),
    glass: number('appearance.glass', 0.55),
    tint: string('appearance.tint', '#17121F'),
    tinted: bool('appearance.tinted', true),
    material,
    opaque: bool('appearance.opaque', false),
    gradient: bool('appearance.gradient', false),
    gradientTo: string('appearance.gradientTo', '#2B2340'),
    backgroundImage: string('appearance.backgroundImage', ''),
    backgroundImageEnabled: bool('appearance.backgroundImageEnabled', true),
    backgroundImageOpacity: number('appearance.backgroundImageOpacity', 0.35),
    backgroundImageDim: number('appearance.backgroundImageDim', 0),
    backgroundImageX: number('appearance.backgroundImageX', 50),
    backgroundImageY: number('appearance.backgroundImageY', 50),
    backgroundVideo: string('appearance.backgroundVideo', ''),
    backgroundVideoEnabled: bool('appearance.backgroundVideoEnabled', true),
    backgroundVideoOpacity: number('appearance.backgroundVideoOpacity', 0.8),
    backgroundVideoDim: number('appearance.backgroundVideoDim', 0),
    backgroundVideoAlpha: bool('appearance.backgroundVideoAlpha', false),
    backgroundVideoLoop: bool('appearance.backgroundVideoLoop', true),
    radius: (() => {
      const value = getPath(config, 'appearance.radius');
      return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    })(),
    borderWidth: number('appearance.borderWidth', 1),
    borderColor: string('appearance.borderColor', '#FFFFFF'),
    borderStyle,
    borderFlicker: bool('appearance.borderFlicker', false),
    borderInterval: number('appearance.borderInterval', 6),
    shadow: bool('appearance.shadow', false),
    shadowStrength: number('appearance.shadowStrength', 0.45),
    contentTransparency: number('appearance.contentTransparency', 0),
    barOutlineWidth: number('appearance.barOutlineWidth', 0),
    barOutlineColor: string('appearance.barOutlineColor', 'rgba(255, 255, 255, 0.28)'),
    barOutlineEffect: (() => {
      const raw = string('appearance.barOutlineEffect', 'solid');
      return raw === 'neon' || raw === 'pulse' ? raw : 'solid';
    })(),
    textFont: string('appearance.textFont', "'Manrope', 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif"),
    textShadow: bool('appearance.textShadow', false),
    textShadowColor: string('appearance.textShadowColor', 'rgba(0,0,0,0.55)'),
    textShadowBlur: number('appearance.textShadowBlur', 8),
    textShadowX: number('appearance.textShadowX', 0),
    textShadowY: number('appearance.textShadowY', 2),
    particles: {
      type: particlesType,
      count: Math.max(0, Math.min(160, number('appearance.particles.count', 50))),
      speed: Math.max(0.05, Math.min(4, number('appearance.particles.speed', 1))),
      sizeMin: Math.max(0.5, Math.min(40, number('appearance.particles.sizeMin', 2))),
      sizeMax: Math.max(1, Math.min(50, number('appearance.particles.sizeMax', 6))),
      opacity: Math.max(0, Math.min(1, number('appearance.particles.opacity', 0.6))),
      glow: Math.max(0, Math.min(40, number('appearance.particles.glow', 0))),
      twinkle: Math.max(0, Math.min(1, number('appearance.particles.twinkle', 0))),
      drift: Math.max(0, Math.min(2, number('appearance.particles.drift', 0.3))),
      direction,
      palette: string('appearance.particles.palette', 'custom'),
      color1: string('appearance.particles.color1', '#FFFFFF'),
      color2: string('appearance.particles.color2', '#DBEAFE'),
      color3: string('appearance.particles.color3', '#A78BFA'),
    },
    bar: {
      fill: barFill,
      color1: string('appearance.bar.color1', '#A78BFA'),
      color2: string('appearance.bar.color2', '#FFFFFF'),
      image: string('appearance.bar.image', ''),
      imageX: number('appearance.bar.imageX', 50),
      imageY: number('appearance.bar.imageY', 50),
      imageOpacity: number('appearance.bar.imageOpacity', 0.8),
      glow: number('appearance.bar.glow', 26),
      glowColor: string('appearance.bar.glowColor', '#A78BFA'),
      animation: barAnimation,
      trackColor: string('appearance.bar.trackColor', '#F2EDE7'),
      trackOpacity: number('appearance.bar.trackOpacity', 0.12),
    },
    timerText: {
      size: number('appearance.timerText.size', 176),
      captionSize: number('appearance.timerText.captionSize', 15),
      priceSize: number('appearance.timerText.priceSize', 44),
      colonColor: string('appearance.timerText.colonColor', '#FFFFFF'),
      colonSize: number('appearance.timerText.colonSize', 176),
      color: string('appearance.timerText.color', '#F2EDE7'),
      captionColor: string('appearance.timerText.captionColor', '#F2EDE7'),
      priceColor: string('appearance.timerText.priceColor', '#A78BFA'),
    },
    textPositions: (() => {
      const value = getPath(config, 'appearance.textPositions');
      return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, { x: number; y: number }>)
        : {};
    })(),
    priceBorderWidth: number('appearance.priceBorderWidth', 1),
    priceBorderColor: string('appearance.priceBorderColor', '#FFFFFF'),
    priceBorderEffect: (() => {
      const raw = string('appearance.priceBorderEffect', 'solid');
      return raw === 'neon' || raw === 'flicker' || raw === 'pulse' || raw === 'halo' || raw === 'shimmer'
        ? (raw as WidgetAppearance['priceBorderEffect'])
        : 'solid';
    })(),
    priceBorderInterval: number('appearance.priceBorderInterval', 6),
  };
}

export abstract class LinkedRuntime implements WidgetRuntime {
  private tick: NodeJS.Timeout | null = null;
  private last = '';

  constructor(
    protected readonly widget: WidgetRecord,
    protected readonly store: JsonStore,
    protected readonly hub: RealtimeHub,
    protected readonly manifest: WidgetManifest,
    protected readonly lookup: RuntimeLookup,
  ) {}

  abstract publicState(): RuntimeState;

  start(): void {
    this.broadcast(true);
    this.tick = setInterval(() => this.broadcast(), 1000);
    this.tick.unref();
  }

  stop(): void {
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
  }

  safeConfig(): Record<string, unknown> {
    return structuredClone(this.widget.config);
  }

  async applyAction(action: string): Promise<ActionResult> {
    if (action === 'refresh') {
      this.broadcast(true);
      return { ok: true, state: this.publicState() };
    }
    return { ok: false, error: { code: 'NOT_FOUND', message: `Неизвестное действие: ${action}` } };
  }

  async updateConfig(patch: Record<string, unknown>): Promise<RuntimeState> {
    this.widget.config = deepMerge(this.widget.config, patch);
    this.store.updateWidget(this.widget.id, { config: this.widget.config });
    this.broadcast(true);
    await this.store.persist();
    return this.publicState();
  }

  protected broadcast(force = false): void {
    const state = this.publicState();
    const json = JSON.stringify(state);
    if (!force && json === this.last) return;
    this.last = json;
    this.hub.broadcast(this.widget.id, 'state', state);
  }

  protected number(path: string, fallback: number): number {
    const value = getPath(this.widget.config, path);
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  }

  protected string(path: string, fallback: string): string {
    const value = getPath(this.widget.config, path);
    return typeof value === 'string' ? value : fallback;
  }

  protected bool(path: string, fallback: boolean): boolean {
    const value = getPath(this.widget.config, path);
    return typeof value === 'boolean' ? value : fallback;
  }

  protected sourceState(): Record<string, unknown> | null {
    const sourceId = this.string('source.widgetId', '');
    if (!sourceId) return null;
    const runtime = this.lookup(sourceId);
    if (!runtime) return null;
    const state = runtime.publicState();
    return state && typeof state === 'object' ? (state as Record<string, unknown>) : null;
  }

  get id(): string {
    return this.widget.id;
  }

  get type(): string {
    return this.widget.type;
  }

  get token(): string {
    return this.widget.publicToken;
  }

  get name(): string {
    return this.widget.name;
  }

  get enabled(): boolean {
    return this.widget.enabled;
  }

  get manifestInfo(): WidgetManifest {
    return this.manifest;
  }
}
