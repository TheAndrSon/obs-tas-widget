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
  return {
    accent: string('appearance.accent', '#A78BFA'),
    text: string('appearance.text', '#F2EDE7'),
    glass: number('appearance.glass', 0.55),
    tint: string('appearance.tint', '#17121F'),
    tinted: bool('appearance.tinted', true),
    opaque: bool('appearance.opaque', false),
    gradient: bool('appearance.gradient', false),
    gradientTo: string('appearance.gradientTo', '#2B2340'),
    backgroundImage: string('appearance.backgroundImage', ''),
    backgroundImageEnabled: bool('appearance.backgroundImageEnabled', true),
    backgroundImageOpacity: number('appearance.backgroundImageOpacity', 0.35),
    backgroundImageDim: number('appearance.backgroundImageDim', 0),
    backgroundImageX: number('appearance.backgroundImageX', 50),
    backgroundImageY: number('appearance.backgroundImageY', 50),
    radius: (() => {
      const value = getPath(config, 'appearance.radius');
      return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    })(),
    borderWidth: number('appearance.borderWidth', 1),
    borderColor: string('appearance.borderColor', '#FFFFFF'),
    borderStyle: string('appearance.borderStyle', 'solid') === 'neon' ? 'neon' : 'solid',
    borderFlicker: bool('appearance.borderFlicker', false),
    shadow: bool('appearance.shadow', false),
    shadowStrength: number('appearance.shadowStrength', 0.45),
    contentTransparency: number('appearance.contentTransparency', 0),
    barOutlineWidth: number('appearance.barOutlineWidth', 0),
    barOutlineColor: string('appearance.barOutlineColor', 'rgba(255, 255, 255, 0.28)'),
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
