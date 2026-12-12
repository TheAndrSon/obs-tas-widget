import type { Donation, PrizeBarState, QueueState, RouletteState, SpinTask } from '@obs-widgets/core';
import { randomInt } from 'node:crypto';
import { LinkedRuntime, readAppearance } from './linked.js';
import type { ActionResult, SpinReceiver } from './types.js';

const WHEEL_PALETTES: Record<string, string[]> = {
  violet: ['#7c5cfc', '#2b2340', '#9a7cff', '#1d1926', '#5b3fd1', '#3a3150', '#b9a4ff', '#221d2c'],
  pastel: ['#f6c6d8', '#c8e7ff', '#d8f3dc', '#fff1b8', '#e5d4ff', '#ffd8c2'],
  mono: ['#5b3fd1', '#3a2a8a', '#8b6cf0', '#241a4d', '#6f55d8', '#2f216b'],
  carnival: ['#ff5d8f', '#ffd166', '#06d6a0', '#118ab2', '#9b5de5', '#f15bb5'],
  ocean: ['#0b3d5c', '#1b6ca8', '#2a9d8f', '#48cae4', '#023e8a', '#90e0ef'],
  sunset: ['#ff7b54', '#ffb26b', '#ffd56b', '#e84a5f', '#8f2d56', '#f9c74f'],
};

function wheelColors(palette: string, count: number): string[] {
  const colors = WHEEL_PALETTES[palette] ?? WHEEL_PALETTES.violet!;
  return Array.from({ length: count }, (_, index) => colors[index % colors.length]!);
}

function secureFraction(): number {
  return randomInt(0, 2 ** 32) / 2 ** 32;
}


function tasksFrom(config: Record<string, unknown>): SpinTask[] {
  const raw = config.tasks;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item): SpinTask | null => {
      if (!item || typeof item !== 'object') return null;
      const task = item as Record<string, unknown>;
      const label = typeof task.label === 'string' ? task.label.trim() : '';
      const weight = Number(task.weight);
      if (!label || !Number.isFinite(weight) || weight <= 0) return null;
      return {
        id: typeof task.id === 'string' ? task.id : label,
        label,
        weight,
        imageUrl: typeof task.imageUrl === 'string' ? task.imageUrl : undefined,
      };
    })
    .filter((task): task is SpinTask => task !== null);
}

function pickWeighted(tasks: SpinTask[]): number {
  const total = tasks.reduce((sum, task) => sum + task.weight, 0);
  let roll = secureFraction() * total;
  for (let index = 0; index < tasks.length; index += 1) {
    roll -= tasks[index]!.weight;
    if (roll <= 0) return index;
  }
  return tasks.length - 1;
}

export class PrizeBarRuntime extends LinkedRuntime {
  private lastRaised = 0;
  private lastPassed = 0;
  private timers: NodeJS.Timeout[] = [];
  private suppressSpins = false;

  start(): void {
    if (typeof this.widget.state.raised !== 'number') {
      const source = this.sourceState();
      const legacy = Number(source?.goalRaised ?? 0) || 0;
      this.widget.state = {
        ...this.widget.state,
        raised: Math.round(legacy * 100) / 100,
        currency: typeof source?.currency === 'string' ? source.currency : 'RUB',
      };
      this.store.updateWidget(this.widget.id, { state: this.widget.state });
    }
    this.lastRaised = this.currentRaised();
    this.lastPassed = Math.floor(this.lastRaised / this.safeInterval);
    super.start();
  }

  stop(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
    super.stop();
  }

  private get interval(): number {
    return Math.max(1, this.number('prize.interval', 1000));
  }

  private get scale(): number {
    return Math.max(1, this.number('prize.max', 10_000));
  }

  private get safeInterval(): number {
    return Math.min(this.scale, this.interval);
  }

  private currentRaised(): number {
    const value = Number(this.widget.state.raised ?? 0);
    return Number.isFinite(value) ? Math.max(0, Math.round(value * 100) / 100) : 0;
  }

  creditDonation(donation: Donation, currency: string): boolean {
    if (!this.bool('donations.enabled', true)) return false;
    const raised = Math.round((this.currentRaised() + donation.amountBase) * 100) / 100;
    this.widget.state = {
      ...this.widget.state,
      raised,
      currency: (this.widget.state.currency as string | undefined) ?? currency,
    };
    this.store.updateWidget(this.widget.id, { state: this.widget.state });
    this.broadcast(true);
    return true;
  }

  async updateConfig(patch: Record<string, unknown>) {
    this.suppressSpins = true;
    const result = await super.updateConfig(patch);
    this.lastRaised = this.currentRaised();
    this.lastPassed = Math.floor(this.lastRaised / this.safeInterval);
    this.suppressSpins = false;
    this.broadcast(true);
    return result;
  }

  async applyAction(action: string): Promise<ActionResult> {
    if (action === 'reset-goal') {
      this.lastRaised = 0;
      this.lastPassed = 0;
      this.widget.state = { ...this.widget.state, raised: 0 };
      this.store.updateWidget(this.widget.id, { state: this.widget.state });
      this.broadcast(true);
      await this.store.persist();
      return { ok: true, state: this.publicState() };
    }
    return super.applyAction(action);
  }

  publicState(): PrizeBarState {
    const raised = this.currentRaised();
    const interval = this.safeInterval;
    const max = this.scale;
    const passed = Math.floor(raised / interval);
    const active = this.bool('prize.active', true);

    if (!this.suppressSpins && active && raised > this.lastRaised && passed > this.lastPassed) {
      const delta = passed - this.lastPassed;
      this.lastPassed = passed;
      this.lastRaised = raised;
      this.scheduleSpins(delta);
    } else if (raised < this.lastRaised || !active || this.suppressSpins) {
      this.lastPassed = passed;
      this.lastRaised = raised;
    } else {
      this.lastRaised = raised;
    }

    const remainder = raised % interval;
    const segmentPct = raised > 0 && remainder === 0 ? 100 : (remainder / interval) * 100;

    return {
      raised,
      interval,
      max,
      passed,
      segmentPct,
      fillDuration: Math.max(1, this.number('prize.fillDuration', 3)),
      symbol: this.string('appearance.symbol', this.string('prize.symbol', '⭐')),
      imageUrl: this.string('appearance.imageUrl', this.string('prize.imageUrl', '')),
      symbolScale: Math.max(0.4, this.number('appearance.symbolScale', 1)),
      showTicks: this.bool('appearance.showTicks', true),
      tickColor: this.string('appearance.tickColor', '#FFFFFF'),
      tickOpacity: Math.min(1, Math.max(0, this.number('appearance.tickOpacity', 0.18))),
      markStyle: (this.string('appearance.markStyle', 'glass') as 'glass' | 'accent' | 'custom'),
      markColor: this.string('appearance.markColor', '#A78BFA'),
      markBorderColor: this.string('appearance.markBorderColor', '#A78BFA'),
      markOpacity: Math.min(1, Math.max(0.05, this.number('appearance.markOpacity', 0.32))),
      markDoneFill: this.bool('appearance.markDoneFill', true),
      markBackground: this.bool('appearance.markBackground', true),
      markBorder: this.bool('appearance.markBorder', true),
      symbolOutlineWidth: Math.max(0, this.number('appearance.symbolOutlineWidth', 0)),
      symbolOutlineColor: this.string('appearance.symbolOutlineColor', '#FFFFFF'),
      dimMode: (this.string('appearance.dimMode', 'unpassed') as 'unpassed' | 'passed' | 'none'),
      rewardEffect: this.bool('appearance.rewardEffect', true),
      rewardDuration: Math.max(0.3, this.number('appearance.rewardDuration', 1)),
      rewardFly: this.bool('appearance.rewardFly', true),
      combo: this.bool('appearance.combo', true),
      flashBar: this.bool('appearance.flashBar', true),
      pulseMarks: this.bool('appearance.pulseMarks', true),
      active,
      currency: typeof this.widget.state.currency === 'string' ? this.widget.state.currency : 'RUB',
      panelBackground: this.bool('appearance.background', true),
      appearance: readAppearance(this.widget.config),
    };
  }

  private scheduleSpins(count: number): void {
    const rouletteId = this.string('roulette.widgetId', '');
    if (!rouletteId || count <= 0) return;
    const target = this.lookup(rouletteId) as unknown as SpinReceiver | undefined;
    if (!target || typeof target.enqueueSpins !== 'function') return;

    const delay =
      (Math.max(0, this.number('prize.fillDuration', 3)) +
        Math.max(0, this.number('prize.rouletteDelay', 2))) *
      1000;

    const timer = setTimeout(() => {
      target.enqueueSpins(count);
    }, delay);
    timer.unref();
    this.timers.push(timer);
  }
}

export class RouletteRuntime extends LinkedRuntime {
  private pending = 0;
  private spinning = false;
  private lastWinner: string | null = null;
  private winner: string | null = null;
  private winnerImage: string | null = null;
  private eliminated: string | null = null;
  private spinTimer: NodeJS.Timeout | null = null;
  private nextTimer: NodeJS.Timeout | null = null;
  private liveItems: SpinTask[] | null = null;
  private dropoutOrder: SpinTask[] = [];
  private flowWinner: SpinTask | null = null;
  private pendingEliminated: SpinTask | null = null;

  stop(): void {
    if (this.spinTimer) clearTimeout(this.spinTimer);
    if (this.nextTimer) clearTimeout(this.nextTimer);
    this.spinTimer = null;
    this.nextTimer = null;
    super.stop();
  }

  private get mode(): 'tasks' | 'auction' {
    return 'tasks';
  }

  private get format(): 'normal' | 'dropout' {
    return 'normal';
  }

  private auctionTasks(): SpinTask[] {
    return [];
  }

  private baseTasks(): SpinTask[] {
    return this.mode === 'auction' ? this.auctionTasks() : tasksFrom(this.widget.config);
  }

  private currentTasks(): SpinTask[] {
    return this.liveItems ?? this.baseTasks();
  }

  private colorsFor(tasks: SpinTask[]): string[] {
    const palette = this.string('wheel.palette', 'violet');
    const colors = wheelColors(palette, tasks.length);
    if (this.mode !== 'auction') return colors;
    const lots = this.store.getAuction().lots;
    return tasks.map((task, index) => lots.find((lot) => lot.id === task.id)?.color || colors[index]!);
  }

  private prepareDropout(): void {
    if (this.liveItems && this.liveItems.length > 1) return;
    const base = this.baseTasks();
    if (base.length < 2) {
      this.liveItems = base;
      this.dropoutOrder = [];
      this.flowWinner = base[0] ?? null;
      return;
    }
    const finalWinner = base[pickWeighted(base)]!;
    const remaining = base.filter((task) => task.id !== finalWinner.id);
    const order: SpinTask[] = [];
    while (remaining.length > 0) {
      const index = Math.min(remaining.length - 1, Math.floor(secureFraction() * remaining.length));
      order.push(remaining.splice(index, 1)[0]!);
    }
    this.liveItems = [...base];
    this.dropoutOrder = order;
    this.flowWinner = finalWinner;
  }

  enqueueSpins(count: number): void {
    if (this.format === 'dropout') {
      this.prepareDropout();
      if (!this.liveItems || this.liveItems.length <= 1) return;
      if (!this.spinning) this.pending = Math.max(this.pending, this.liveItems.length - 1);
    } else {
      const value = Math.max(0, Math.floor(count));
      if (value === 0) return;
      this.pending += value;
    }
    this.broadcast(true);
    this.startNext();
  }

  private startNext(): void {
    if (this.spinning || this.pending <= 0) return;
    const tasks = this.currentTasks();
    if (tasks.length === 0) return;

    let winnerIndex: number;
    if (this.format === 'dropout') {
      this.prepareDropout();
      const next = this.dropoutOrder.shift();
      if (!next || tasks.length <= 1) {
        this.pending = 0;
        this.spinning = false;
        this.winner = this.liveItems?.[0]?.label ?? this.flowWinner?.label ?? null;
        this.lastWinner = this.winner;
        this.broadcast(true);
        return;
      }
      this.pendingEliminated = next;
      winnerIndex = Math.max(0, tasks.findIndex((task) => task.id === next.id));
    } else {
      this.pendingEliminated = null;
      winnerIndex = pickWeighted(tasks);
    }

    const winner = tasks[winnerIndex]!;
    const duration = Math.max(1, this.number('spin.duration', 6)) * 1000;
    const hold = Math.max(0.5, this.number('spin.resultHold', 4)) * 1000;

    this.pending -= 1;
    this.spinning = true;
    this.broadcast(true);
    this.hub.broadcast(this.widget.id, 'event', {
      kind: 'spin',
      data: {
        tasks,
        colors: this.colorsFor(tasks),
        mode: this.mode,
        format: this.format,
        winnerIndex,
        duration,
        hold,
        remaining: this.pending,
        eliminated: this.format === 'dropout' ? (this.pendingEliminated?.label ?? null) : null,
        finalWinner:
          this.format === 'dropout' && tasks.length === 2 ? (this.flowWinner?.label ?? null) : null,
      },
    });

    this.spinTimer = setTimeout(() => {
      void this.finishSpin(winner, hold);
    }, duration + hold);
    this.spinTimer.unref();
  }

  private async finishSpin(winner: SpinTask, hold: number): Promise<void> {
    if (this.format === 'dropout') {
      if (this.liveItems) {
        this.liveItems = this.liveItems.filter((task) => task.id !== winner.id);
      }
      this.eliminated = winner.label;
      if (this.liveItems && this.liveItems.length === 1) {
        this.winner = this.liveItems[0]!.label;
        this.lastWinner = this.winner;
      }
      this.store.addEvent(this.widget.id, 'system', {
        action: 'roulette-dropout',
        message: `Выбыл: ${winner.label}`,
      });
    } else {
      if (this.mode === 'tasks') {
        this.store.addQueueItem({ rouletteWidgetId: this.widget.id, text: winner.label });
      }
      this.winner = winner.label;
      this.winnerImage = winner.imageUrl ?? null;
      this.lastWinner = winner.label;
      this.store.addEvent(this.widget.id, 'system', {
        action: 'roulette',
        message: `Рулетка: ${winner.label}`,
      });
    }
    await this.store.persist();

    this.spinning = false;
    this.broadcast(true);

    this.nextTimer = setTimeout(() => {
      this.startNext();
    }, Math.max(600, hold / 2));
    this.nextTimer.unref();
  }

  private resetFlow(): void {
    if (this.spinTimer) clearTimeout(this.spinTimer);
    if (this.nextTimer) clearTimeout(this.nextTimer);
    this.spinTimer = null;
    this.nextTimer = null;
    this.pending = 0;
    this.spinning = false;
    this.liveItems = null;
    this.dropoutOrder = [];
    this.flowWinner = null;
    this.pendingEliminated = null;
    this.winner = null;
    this.winnerImage = null;
    this.eliminated = null;
    this.lastWinner = null;
    this.broadcast(true);
  }

  publicState(): RouletteState {
    const tasks = this.currentTasks();
    const palette = this.string('wheel.palette', 'violet');
    return {
      tasks,
      colors: this.colorsFor(tasks),
      mode: this.mode,
      format: this.format,
      pending: this.pending,
      spinning: this.spinning,
      lastWinner: this.lastWinner,
      winner: this.winner,
      winnerImage: this.winnerImage,
      eliminated: this.eliminated,
      eliminatedIds: [],
      centerImage: this.string('wheel.centerImage', ''),
      palette,
      lights: {
        enabled: this.bool('wheel.lightsEnabled', true),
        symbol: this.string('wheel.lightSymbol', '★'),
        count: Math.max(0, Math.min(48, this.number('wheel.lightCount', 18))),
        size: Math.max(4, Math.min(24, this.number('wheel.lightSize', 10))),
        color: this.string('wheel.lightColor', '#FFD166'),
        offset: Math.max(0, Math.min(80, this.number('wheel.lightOffset', 0))),
      },
      panelBackground: this.bool('appearance.background', true),
      appearance: readAppearance(this.widget.config),
    };
  }

  async updateConfig(patch: Record<string, unknown>) {
    const result = await super.updateConfig(patch);
    if ('mode' in patch || 'format' in patch || 'tasks' in patch) this.resetFlow();
    return result;
  }

  async applyAction(action: string): Promise<ActionResult> {
    if (action === 'test-spin' || action === 'spin') {
      this.enqueueSpins(1);
      return { ok: true, state: this.publicState() };
    }
    if (action === 'reset') {
      this.resetFlow();
      return { ok: true, state: this.publicState() };
    }
    return super.applyAction(action);
  }
}

export class QueueRuntime extends LinkedRuntime {
  publicState(): QueueState {
    const rouletteId = this.string('roulette.widgetId', '');
    const items = rouletteId ? this.store.listQueueItems(rouletteId) : [];
    return {
      items,
      title: this.string('queue.title', 'Очередь'),
      size: this.string('queue.size', 'standard') === 'narrow' ? 'narrow' : 'standard',
      panelBackground: this.bool('appearance.background', true),
      appearance: readAppearance(this.widget.config),
    };
  }
}
