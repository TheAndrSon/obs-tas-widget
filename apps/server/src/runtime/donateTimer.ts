import { randomUUID } from 'node:crypto';
import {
  applySchedule,
  deepMerge,
  getPath,
  percent,
  type Donation,
  type DonationEventPayload,
  type PriceRule,
  type TimerPublicState,
  type WidgetManifest,
  type WidgetRecord,
} from '@obs-widgets/core';
import type { RealtimeHub } from '../realtime.js';
import type { JsonStore } from '../store.js';
import { readAppearance } from './linked.js';
import type { ActionResult, RuntimeState, WidgetRuntime } from './types.js';

type TimerState = {
  remaining: number;
  paused: boolean;
  currentPrice: number;
  goalRaised: number;
  lastRuleRuns: Record<string, string>;
  updatedAt: string;
};

export type IncomingDonation = {
  provider: string;
  externalId: string;
  name: string;
  amount: number;
  currency: string;
  message?: string;
  occurredAt?: string;
};

export class DonateTimerRuntime implements WidgetRuntime {
  private readonly widget: WidgetRecord;
  private readonly store: JsonStore;
  private readonly hub: RealtimeHub;
  private readonly manifest: WidgetManifest;
  private readonly onDonation?: (donation: Donation) => number;
  private state: TimerState;

  private tickTimer: NodeJS.Timeout | null = null;
  private saveTimer: NodeJS.Timeout | null = null;
  private scheduleTimer: NodeJS.Timeout | null = null;
  private lastTick = Date.now();
  private lastBroadcast = 0;
  private dirty = false;

  constructor(
    widget: WidgetRecord,
    store: JsonStore,
    hub: RealtimeHub,
    manifest: WidgetManifest,
    onDonation?: (donation: Donation) => number,
  ) {
    this.widget = widget;
    this.store = store;
    this.hub = hub;
    this.manifest = manifest;
    this.onDonation = onDonation;

    const raw = (widget.state ?? {}) as Partial<TimerState>;
    this.state = {
      remaining:
        typeof raw.remaining === 'number' && Number.isFinite(raw.remaining)
          ? raw.remaining
          : this.number('timer.initialSeconds', 3600),
      paused: Boolean(raw.paused),
      currentPrice:
        typeof raw.currentPrice === 'number' && Number.isFinite(raw.currentPrice)
          ? raw.currentPrice
          : this.number('price.base', 50),
      goalRaised:
        typeof raw.goalRaised === 'number' && Number.isFinite(raw.goalRaised) ? raw.goalRaised : 0,
      lastRuleRuns:
        raw.lastRuleRuns && typeof raw.lastRuleRuns === 'object' ? { ...raw.lastRuleRuns } : {},
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    };
  }

  // ---------------------------------------------------------------- config

  private number(path: string, fallback: number): number {
    const value = getPath(this.widget.config, path);
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  }

  private string(path: string, fallback: string): string {
    const value = getPath(this.widget.config, path);
    return typeof value === 'string' ? value : fallback;
  }

  private bool(path: string, fallback: boolean): boolean {
    const value = getPath(this.widget.config, path);
    return typeof value === 'boolean' ? value : fallback;
  }

  private get currency(): string {
    return this.string('price.currency', 'RUB');
  }

  private get initialSeconds(): number {
    return Math.max(0, this.number('timer.initialSeconds', 3600));
  }

  private get maxSeconds(): number {
    return Math.max(0, this.number('timer.maxSeconds', 0));
  }

  private get rates(): Record<string, number> {
    const value = getPath(this.widget.config, 'price.rates');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const result: Record<string, number> = {};
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
      if (typeof raw === 'number' && Number.isFinite(raw)) result[key.toUpperCase()] = raw;
    }
    return result;
  }

  private get scheduleRules(): PriceRule[] {
    const value = getPath(this.widget.config, 'price.schedule.rules');
    return Array.isArray(value) ? (value as PriceRule[]) : [];
  }

  safeConfig(): Record<string, unknown> {
    const copy = structuredClone(this.widget.config);
    if (copy.sources && typeof copy.sources === 'object') {
      delete (copy.sources as Record<string, unknown>).webhookSecret;
    }
    return copy;
  }

  publicState(): TimerPublicState {
    const remaining = Math.max(0, Math.round(this.state.remaining * 100) / 100);
    const goalRaised = Math.round(this.state.goalRaised * 100) / 100;
    const goalMax = Math.max(0, this.number('goal.max', 10_000));
    const timerBarMax = Math.max(0, this.number('timer.timerBarMax', 86_400));
    const timeFormat = this.string('timer.timeFormat', 'hhmmss') === 'ddhhmmss' ? 'ddhhmmss' : 'hhmmss';

    return {
      remaining,
      paused: this.state.paused,
      running: remaining > 0 && !this.state.paused,
      price: this.state.currentPrice,
      currency: this.currency,
      goalRaised,
      goalMax,
      goalEnabled: getPath(this.widget.config, 'goal.enabled') !== false,
      goalLabel: this.string('goal.label', 'Цель'),
      timerBarMax,
      timerBarPct: percent(remaining, timerBarMax),
      goalPct: percent(goalRaised, goalMax),
      totalDonated: goalRaised,
      timeFormat,
      showTimerBar: this.bool('timer.showBar', true),
      showPrice: this.bool('appearance.showPrice', this.bool('timer.showPrice', false)),
      priceX: this.number('appearance.priceX', 50),
      priceY: this.number('appearance.priceY', 50),
      priceBackground: this.bool('appearance.priceBackground', true),
      priceOpacity: this.number('appearance.priceOpacity', 0.35),
      priceTint: this.string('appearance.priceTint', '#17121F'),
      captionSize: Math.min(
        26,
        Math.max(
          8,
          this.number(
            'appearance.timerText.captionSize',
            this.number('appearance.captionSize', 15),
          ),
        ),
      ),
      panelBackground: this.bool('appearance.background', true),
      donationOverlay: this.bool('appearance.donationOverlay', true),
      donationHold: this.number('appearance.donationHold', 2.7),
      donationSpeed: this.number('appearance.donationSpeed', 320),
      endedMessage: this.string('messages.ended', 'время вышло!'),
      caption: this.string('messages.caption', 'До конца эфира'),
      appearance: readAppearance(this.widget.config),
    };
  }

  // ---------------------------------------------------------------- lifecycle

  start(): void {
    this.checkSchedule();
    this.lastTick = Date.now();
    this.tickTimer = setInterval(() => this.tick(), 250);
    this.saveTimer = setInterval(() => {
      if (this.dirty) void this.saveState();
    }, 5000);
    this.scheduleTimer = setInterval(() => this.checkSchedule(), 5000);
    for (const timer of [this.tickTimer, this.saveTimer, this.scheduleTimer]) {
      timer.unref();
    }
    this.broadcastState(true);
  }

  stop(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.saveTimer) clearInterval(this.saveTimer);
    if (this.scheduleTimer) clearInterval(this.scheduleTimer);
    this.tickTimer = null;
    this.saveTimer = null;
    this.scheduleTimer = null;
    void this.saveState();
  }

  private tick(): void {
    const now = Date.now();
    const delta = (now - this.lastTick) / 1000;
    this.lastTick = now;

    if (!this.state.paused && this.state.remaining > 0) {
      this.state.remaining = Math.max(0, this.state.remaining - delta);
      this.dirty = true;
      if (this.state.remaining === 0) {
        this.state.paused = true;
        void this.saveState();
      }
    }

    if (now - this.lastBroadcast >= 450 && !this.state.paused) {
      this.broadcastState();
    }
  }

  private broadcastState(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastBroadcast < 400) return;
    this.lastBroadcast = now;
    this.hub.broadcast(this.widget.id, 'state', this.publicState());
  }

  private emit(kind: string, data: unknown): void {
    this.hub.broadcast(this.widget.id, 'event', {
      kind,
      id: randomUUID(),
      data,
    });
  }

  private async saveState(): Promise<void> {
    this.dirty = false;
    this.state.updatedAt = new Date().toISOString();
    this.store.updateWidget(this.widget.id, { state: { ...this.state } });
    await this.store.persist();
  }

  private async saveConfig(): Promise<void> {
    this.store.updateWidget(this.widget.id, { config: this.widget.config });
    await this.store.persist();
  }

  // ---------------------------------------------------------------- schedule

  private checkSchedule(): void {
    const enabled = Boolean(getPath(this.widget.config, 'price.schedule.enabled'));
    if (!enabled) return;
    const rules = this.scheduleRules;
    if (rules.length === 0) return;

    const result = applySchedule({
      price: this.state.currentPrice,
      rules,
      lastRuns: this.state.lastRuleRuns,
      now: new Date(),
      timeZone: 'Europe/Moscow',
      catchUp: Boolean(getPath(this.widget.config, 'price.schedule.catchUp')),
      enabled,
    });

    const priceChanged = result.price !== this.state.currentPrice;
    const runsChanged = JSON.stringify(result.lastRuns) !== JSON.stringify(this.state.lastRuleRuns);
    if (!priceChanged && !runsChanged) return;

    this.state.currentPrice = result.price;
    this.state.lastRuleRuns = result.lastRuns;
    this.dirty = true;
    if (priceChanged) {
      this.emit('price-changed', { price: result.price, currency: this.currency });
    }
    this.broadcastState(true);
    void this.saveState();
  }

  // ---------------------------------------------------------------- donations

  async applyDonation(input: IncomingDonation): Promise<{
    ok: boolean;
    duplicate?: boolean;
    donation?: Donation;
    error?: string;
  }> {
    const enabled = this.bool('donations.enabled', true);
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: 'Сумма должна быть больше нуля' };
    }

    const existing = this.store.findDonation(this.widget.id, input.provider, input.externalId);
    if (existing) {
      return { ok: false, duplicate: true, donation: existing };
    }

    const currency = (input.currency || this.currency).toUpperCase();
    const rate = currency === this.currency ? 1 : (this.rates[currency] ?? 1);
    const amountBase = Math.round(amount * rate * 100) / 100;
    const price = this.state.currentPrice > 0 ? this.state.currentPrice : this.number('price.base', 50);
    const seconds = Math.round((amountBase / price) * 60);

    if (enabled && seconds <= 0) {
      return { ok: false, error: 'Донат не добавляет время при текущей цене' };
    }

    if (enabled) {
      const wasEnded = this.state.remaining <= 0;
      this.state.remaining += seconds;
      if (this.maxSeconds > 0) {
        this.state.remaining = Math.min(this.state.remaining, this.maxSeconds);
      }
      if (wasEnded) {
        this.state.paused = false;
      }
      this.state.goalRaised = Math.round((this.state.goalRaised + amountBase) * 100) / 100;
    }

    const donation = this.store.addDonation({
      widgetId: this.widget.id,
      widgetName: this.widget.name,
      userId: this.widget.userId,
      provider: input.provider,
      externalId: input.externalId,
      donorName: (input.name || 'Аноним').trim().slice(0, 48),
      donorKey: (input.name || 'Аноним').trim().toLowerCase().slice(0, 48),
      amount: Math.round(amount * 100) / 100,
      currency,
      amountBase,
      message: (input.message ?? '').trim().slice(0, 240),
      pricePerMinute: price,
      secondsAwarded: seconds,
      counted: true,
      replayCount: 0,
      occurredAt: input.occurredAt ?? new Date().toISOString(),
    });

    const credited = this.onDonation?.(donation) ?? 0;

    if (enabled) {
      const payload: DonationEventPayload = {
        donationId: donation.id,
        source: donation.provider,
        sourceId: donation.externalId,
        name: donation.donorName,
        amount: donation.amount,
        currency: donation.currency,
        amountBase: donation.amountBase,
        message: donation.message,
        seconds: donation.secondsAwarded,
        counted: true,
        occurredAt: donation.occurredAt,
      };

      this.store.addEvent(this.widget.id, 'donation', payload);
      this.emit('donation', payload);
      this.broadcastState(true);
      this.dirty = true;
      await this.saveState();
    }

    if (!enabled && credited === 0) {
      return { ok: false, donation, error: 'Приём донатов остановлен' };
    }

    return { ok: true, donation };
  }

  async replay(donationId: string): Promise<ActionResult> {
    const donation = this.store.getDonation(donationId);
    if (!donation || donation.widgetId !== this.widget.id) {
      return { ok: false, error: { code: 'NOT_FOUND', message: 'Донат не найден' } };
    }
    this.emit('donation-replay', {
      donationId: donation.id,
      source: donation.provider,
      sourceId: donation.externalId,
      name: donation.donorName,
      amount: donation.amount,
      currency: donation.currency,
      amountBase: donation.amountBase,
      message: donation.message,
      seconds: donation.secondsAwarded,
      counted: false,
      occurredAt: donation.occurredAt,
      replayOf: donation.id,
    });
    return { ok: true, state: this.publicState() };
  }

  async refresh(): Promise<ActionResult> {
    this.broadcastState(true);
    this.emit('refresh', { at: new Date().toISOString() });
    return { ok: true, state: this.publicState() };
  }

  // ---------------------------------------------------------------- actions

  async applyAction(action: string, payload: Record<string, unknown>): Promise<ActionResult> {
    switch (action) {
      case 'add-time': {
        const seconds = Number(payload.seconds);
        if (!Number.isFinite(seconds)) {
          return { ok: false, error: { code: 'VALIDATION', message: 'Укажите количество секунд' } };
        }
        this.state.remaining = Math.max(0, this.state.remaining + seconds);
        if (this.maxSeconds > 0) this.state.remaining = Math.min(this.state.remaining, this.maxSeconds);
        break;
      }
      case 'pause':
        this.state.paused = true;
        break;
      case 'resume':
        if (this.state.remaining > 0) this.state.paused = false;
        break;
      case 'reset': {
        const seconds = payload.seconds === undefined ? this.initialSeconds : Number(payload.seconds);
        this.state.remaining = Math.max(0, Number.isFinite(seconds) ? seconds : this.initialSeconds);
        break;
      }
      case 'reset-goal':
        this.state.goalRaised = 0;
        break;
      case 'set-price': {
        const price = Number(payload.price);
        if (!Number.isFinite(price) || price <= 0) {
          return { ok: false, error: { code: 'VALIDATION', message: 'Цена должна быть больше нуля' } };
        }
        this.state.currentPrice = price;
        const priceCfg = this.widget.config.price;
        if (priceCfg && typeof priceCfg === 'object') {
          (priceCfg as Record<string, unknown>).base = price;
        }
        await this.saveConfig();
        break;
      }
      case 'reset-price': {
        const base = this.number('price.base', 50);
        this.state.currentPrice = base;
        this.state.lastRuleRuns = {};
        break;
      }
      case 'test-donation': {
        const amount = Number(payload.amount ?? this.state.currentPrice);
        const result = await this.applyDonation({
          provider:
            typeof payload.provider === 'string' && payload.provider.trim()
              ? payload.provider.trim()
              : 'test',
          externalId: `test-${Date.now()}-${randomUUID()}`,
          name: typeof payload.name === 'string' ? payload.name : 'Тестер',
          amount,
          currency: this.currency,
          message: typeof payload.message === 'string' ? payload.message : '',
        });
        if (!result.ok) {
          return { ok: false, error: { code: 'VALIDATION', message: result.error ?? 'Не удалось' } };
        }
        return { ok: true, state: this.publicState() };
      }
      case 'replay-donation': {
        const donationId = typeof payload.donationId === 'string' ? payload.donationId : '';
        return this.replay(donationId);
      }
      case 'refresh':
        return this.refresh();
      default:
        return { ok: false, error: { code: 'NOT_FOUND', message: `Неизвестное действие: ${action}` } };
    }

    this.logSystem(action, payload);
    this.broadcastState(true);
    this.dirty = true;
    await this.saveState();
    return { ok: true, state: this.publicState() };
  }

  private logSystem(action: string, payload: Record<string, unknown>): void {
    let message = '';
    switch (action) {
      case 'add-time': {
        const seconds = Number(payload.seconds) || 0;
        message = seconds >= 0 ? `Добавлено ${seconds} сек` : `Убрано ${Math.abs(seconds)} сек`;
        break;
      }
      case 'pause':
        message = 'Таймер поставлен на паузу';
        break;
      case 'resume':
        message = 'Таймер запущен';
        break;
      case 'reset':
        message = `Время установлено: ${payload.seconds ?? this.initialSeconds} сек`;
        break;
      case 'reset-goal':
        message = 'Полоска донатов сброшена';
        break;
      case 'set-price':
        message = `Новая цена минуты: ${payload.price}`;
        break;
      case 'reset-price':
        message = 'Цена пересчитана от базовой';
        break;
      default:
        message = '';
    }
    if (message) {
      this.store.addEvent(this.widget.id, 'system', { action, message });
    }
  }

  async updateConfig(patch: Record<string, unknown>): Promise<TimerPublicState> {
    const pricePatch = patch.price;
    const baseChanged =
      !!pricePatch && typeof pricePatch === 'object' && 'base' in (pricePatch as Record<string, unknown>);
    this.widget.config = deepMerge(this.widget.config, patch);
    const base = this.number('price.base', 50);
    if (baseChanged || this.state.currentPrice <= 0) this.state.currentPrice = base;
    this.store.updateWidget(this.widget.id, { config: this.widget.config });
    this.broadcastState(true);
    await this.saveConfig();
    return this.publicState();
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
