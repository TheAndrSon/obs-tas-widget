import type { PrizeBarState, QueueState, RouletteState, SpinTask } from '@obs-widgets/core';
import { LinkedRuntime, readAppearance } from './linked.js';
import type { ActionResult, SpinReceiver } from './types.js';

function tasksFrom(config: Record<string, unknown>): SpinTask[] {
  const raw = config.tasks;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const task = item as Record<string, unknown>;
      const label = typeof task.label === 'string' ? task.label.trim() : '';
      const weight = Number(task.weight);
      if (!label || !Number.isFinite(weight) || weight <= 0) return null;
      return {
        id: typeof task.id === 'string' ? task.id : label,
        label,
        weight,
      };
    })
    .filter((task): task is SpinTask => task !== null);
}

function pickWeighted(tasks: SpinTask[]): number {
  const total = tasks.reduce((sum, task) => sum + task.weight, 0);
  let roll = Math.random() * total;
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
    this.lastRaised = this.currentRaised();
    this.lastPassed = Math.floor(this.lastRaised / this.interval);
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

  private currentRaised(): number {
    const source = this.sourceState();
    if (source) return Number(source.goalRaised ?? 0) || 0;
    const sourceId = this.string('source.widgetId', '');
    const stored = sourceId ? this.store.getWidget(sourceId) : undefined;
    return Number(stored?.state?.goalRaised ?? 0) || 0;
  }

  async updateConfig(patch: Record<string, unknown>) {
    this.suppressSpins = true;
    const result = await super.updateConfig(patch);
    this.lastRaised = this.currentRaised();
    this.lastPassed = Math.floor(this.lastRaised / this.interval);
    this.suppressSpins = false;
    this.broadcast(true);
    return result;
  }

  publicState(): PrizeBarState {
    const raised = this.currentRaised();    const interval = this.interval;
    const max = Math.max(interval, this.number('prize.max', 10_000));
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
      symbol: this.string('prize.symbol', '⭐'),
      imageUrl: this.string('prize.imageUrl', ''),
      active,
      currency: typeof this.sourceState()?.currency === 'string'
        ? String(this.sourceState()!.currency)
        : 'RUB',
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
  private spinTimer: NodeJS.Timeout | null = null;
  private nextTimer: NodeJS.Timeout | null = null;

  stop(): void {
    if (this.spinTimer) clearTimeout(this.spinTimer);
    if (this.nextTimer) clearTimeout(this.nextTimer);
    this.spinTimer = null;
    this.nextTimer = null;
    super.stop();
  }

  enqueueSpins(count: number): void {
    const value = Math.max(0, Math.floor(count));
    if (value === 0) return;
    this.pending += value;
    this.broadcast(true);
    this.startNext();
  }

  private tasks(): SpinTask[] {
    return tasksFrom(this.widget.config);
  }

  private startNext(): void {
    if (this.spinning || this.pending <= 0) return;
    const tasks = this.tasks();
    if (tasks.length === 0) return;

    const winnerIndex = pickWeighted(tasks);
    const winner = tasks[winnerIndex]!;
    const duration = Math.max(1, this.number('spin.duration', 6)) * 1000;
    const hold = Math.max(0.5, this.number('spin.resultHold', 4)) * 1000;

    this.pending -= 1;
    this.spinning = true;
    this.broadcast(true);
    this.hub.broadcast(this.widget.id, 'event', {
      kind: 'spin',
      data: { tasks, winnerIndex, duration, hold },
    });

    this.spinTimer = setTimeout(() => {
      void this.finishSpin(winner, hold);
    }, duration + hold);
    this.spinTimer.unref();
  }

  private async finishSpin(winner: SpinTask, hold: number): Promise<void> {
    this.store.addQueueItem({ rouletteWidgetId: this.widget.id, text: winner.label });
    this.store.addEvent(this.widget.id, 'system', {
      action: 'roulette',
      message: `Рулетка: ${winner.label}`,
    });
    await this.store.persist();

    this.spinning = false;
    this.lastWinner = winner.label;
    this.broadcast(true);

    this.nextTimer = setTimeout(() => {
      this.startNext();
    }, Math.max(600, hold / 2));
    this.nextTimer.unref();
  }

  publicState(): RouletteState {
    return {
      tasks: this.tasks(),
      pending: this.pending,
      spinning: this.spinning,
      lastWinner: this.lastWinner,
      panelBackground: this.bool('appearance.background', true),
      appearance: readAppearance(this.widget.config),
    };
  }

  async applyAction(action: string): Promise<ActionResult> {
    if (action === 'test-spin') {
      this.enqueueSpins(1);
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
      panelBackground: this.bool('appearance.background', true),
      appearance: readAppearance(this.widget.config),
    };
  }
}
