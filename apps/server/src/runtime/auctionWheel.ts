import { randomInt } from 'node:crypto';
import type { RouletteState, SpinTask } from '@obs-widgets/core';
import { LinkedRuntime, readAppearance } from './linked.js';
import type { ActionResult } from './types.js';

const PALETTES: Record<string, string[]> = {
  violet: ['#7c5cfc', '#2b2340', '#9a7cff', '#1d1926', '#5b3fd1', '#3a3150', '#b9a4ff', '#221d2c'],
  pastel: ['#f6c6d8', '#c8e7ff', '#d8f3dc', '#fff1b8', '#e5d4ff', '#ffd8c2'],
  carnival: ['#ff5d8f', '#ffd166', '#06d6a0', '#118ab2', '#9b5de5', '#f15bb5'],
  ocean: ['#0b3d5c', '#1b6ca8', '#2a9d8f', '#48cae4', '#023e8a', '#90e0ef'],
  sunset: ['#ff7b54', '#ffb26b', '#ffd56b', '#e84a5f', '#8f2d56', '#f9c74f'],
};

function secureFraction(): number {
  return randomInt(0, 2 ** 32) / 2 ** 32;
}

function pickWeighted(tasks: SpinTask[]): number {
  const total = tasks.reduce((sum, task) => sum + Math.max(0, task.weight), 0);
  if (total <= 0) return 0;
  let roll = secureFraction() * total;
  for (let index = 0; index < tasks.length; index += 1) {
    roll -= Math.max(0, tasks[index]!.weight);
    if (roll <= 0) return index;
  }
  return tasks.length - 1;
}

type SpinContext = {
  tasks: SpinTask[];
  colors: string[];
  winnerIndex: number;
  winner: SpinTask;
  duration: number;
  hold: number;
  format: 'normal' | 'dropout';
  eliminated: string | null;
  finalWinner: string | null;
};

export class AuctionWheelRuntime extends LinkedRuntime {
  private pending = 0;
  private spinning = false;
  private roundActive = false;
  private lastWinner: string | null = null;
  private winner: string | null = null;
  private winnerId: string | null = null;
  private eliminated: string | null = null;
  private eliminatedIds: string[] = [];
  private spinTimer: NodeJS.Timeout | null = null;
  private nextTimer: NodeJS.Timeout | null = null;
  private liveItems: SpinTask[] | null = null;
  private dropoutOrder: SpinTask[] = [];
  private flowWinner: SpinTask | null = null;
  private currentSpin: SpinContext | null = null;

  private get format(): 'normal' | 'dropout' {
    return this.string('format', 'normal') === 'dropout' ? 'dropout' : 'normal';
  }

  private get autoSpin(): boolean {
    return this.bool('autoSpin', true);
  }

  private auctionTasks(): SpinTask[] {
    return this.store
      .getAuction()
      .lots.filter((lot) => lot.total > 0)
      .map((lot) => ({ id: lot.id, label: lot.title, weight: lot.total }))
      .sort((a, b) => b.weight - a.weight);
  }

  private currentTasks(): SpinTask[] {
    if (!this.liveItems) return this.auctionTasks();
    const base = this.auctionTasks();
    const byId = new Map(base.map((task) => [task.id, task]));
    const merged: SpinTask[] = [];
    for (const item of this.liveItems) {
      const fresh = byId.get(item.id);
      if (fresh) merged.push(fresh);
    }
    const known = new Set(merged.map((task) => task.id));
    for (const task of base) {
      if (known.has(task.id) || this.eliminatedIds.includes(task.id)) continue;
      merged.push(task);
    }
    this.liveItems = merged;
    return merged;
  }

  private colorsFor(tasks: SpinTask[]): string[] {
    const palette = this.string('wheel.palette', 'violet');
    const colors = PALETTES[palette] ?? PALETTES.violet!;
    const lots = this.store.getAuction().lots;
    return tasks.map((task, index) => lots.find((lot) => lot.id === task.id)?.color || colors[index % colors.length]!);
  }

  private displayTasks(tasks: SpinTask[]): SpinTask[] {
    if (this.format !== 'dropout') {
      return tasks.map((task) => {
        const copy = { ...task };
        delete copy.displayWeight;
        return copy;
      });
    }
    const total = tasks.reduce((sum, task) => sum + Math.max(0, task.weight), 0) || 1;
    const chances = tasks.map((task) => (Math.max(0, task.weight) / total) * 100);
    const maxChance = Math.max(...chances, 0);
    return tasks.map((task, index) => ({
      ...task,
      displayWeight: Math.max(0.1, Math.round((maxChance - chances[index]! + 1) * 100) / 100),
    }));
  }

  private prepareDropout(): void {
    if (this.liveItems && this.liveItems.length > 1) return;
    const base = this.auctionTasks();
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
    this.eliminatedIds = [];
    this.winner = null;
    this.winnerId = null;
    this.eliminated = null;
  }

  private startNext(): void {
    if (this.spinning || this.pending <= 0) return;
    const tasks = this.currentTasks();
    if (tasks.length === 0) {
      this.pending = 0;
      return;
    }

    let winnerIndex: number;
    let finalWinner: string | null = null;
    if (this.format === 'dropout') {
      this.prepareDropout();
      const next = this.dropoutOrder.shift();
      if (!next || tasks.length <= 1) {
        this.pending = 0;
        this.spinning = false;
        this.currentSpin = null;
        this.winner = this.liveItems?.[0]?.label ?? this.flowWinner?.label ?? null;
        this.winnerId = this.liveItems?.[0]?.id ?? this.flowWinner?.id ?? null;
        this.lastWinner = this.winner;
        this.broadcast(true);
        return;
      }
      winnerIndex = Math.max(0, tasks.findIndex((task) => task.id === next.id));
      if (tasks.length === 2) finalWinner = this.flowWinner?.label ?? null;
    } else {
      winnerIndex = pickWeighted(tasks);
    }

    const winner = tasks[winnerIndex]!;
    const display = this.displayTasks(tasks);
    const duration = Math.max(1, this.number('spin.duration', 6)) * 1000;
    const hold = Math.max(0.5, this.number('spin.resultHold', 4)) * 1000;
    const context: SpinContext = {
      tasks: display,
      colors: this.colorsFor(display),
      winnerIndex,
      winner,
      duration,
      hold,
      format: this.format,
      eliminated: this.format === 'dropout' ? winner.label : null,
      finalWinner,
    };
    this.currentSpin = context;
    this.pending -= 1;
    this.spinning = true;
    this.broadcast(true);
    this.hub.broadcast(this.widget.id, 'event', {
      kind: 'spin',
      data: {
        tasks: context.tasks,
        colors: context.colors,
        format: context.format,
        winnerIndex,
        duration,
        hold,
        remaining: this.pending,
        eliminated: context.eliminated,
        finalWinner,
      },
    });
    this.spinTimer = setTimeout(() => void this.finishSpin(winner, hold), duration + hold);
    this.spinTimer.unref();
  }

  private async finishSpin(winner: SpinTask, hold: number): Promise<void> {
    this.currentSpin = null;
    if (this.format === 'dropout') {
      this.liveItems = (this.liveItems ?? []).filter((task) => task.id !== winner.id);
      this.eliminated = winner.label;
      this.eliminatedIds = [...this.eliminatedIds, winner.id];
      if (this.liveItems.length === 1) {
        this.winner = this.liveItems[0]!.label;
        this.winnerId = this.liveItems[0]!.id;
        this.lastWinner = this.winner;
      }
    } else {
      this.winner = winner.label;
      this.winnerId = winner.id;
      this.lastWinner = winner.label;
    }
    this.store.addEvent(this.widget.id, 'system', {
      action: this.format === 'dropout' ? 'wheel-dropout' : 'wheel',
      message: `${this.format === 'dropout' ? 'Выбыл' : 'Победитель'}: ${winner.label}`,
    });
    await this.store.persist();
    this.spinning = false;
    this.broadcast(true);
    if (this.autoSpin && this.pending > 0 && !this.winner) {
      this.nextTimer = setTimeout(() => this.startNext(), Math.max(600, hold / 2));
      this.nextTimer.unref();
    }
  }

  private resetFlow(): void {
    if (this.spinTimer) clearTimeout(this.spinTimer);
    if (this.nextTimer) clearTimeout(this.nextTimer);
    this.spinTimer = null;
    this.nextTimer = null;
    this.pending = 0;
    this.spinning = false;
    this.roundActive = false;
    this.currentSpin = null;
    this.liveItems = null;
    this.dropoutOrder = [];
    this.flowWinner = null;
    this.winner = null;
    this.winnerId = null;
    this.eliminated = null;
    this.eliminatedIds = [];
    this.lastWinner = null;
    this.broadcast(true);
  }

  enqueueSpins(count: number): void {
    if (this.winner) return;
    if (this.format === 'dropout') {
      this.prepareDropout();
      if (!this.liveItems || this.liveItems.length <= 1) return;
      this.roundActive = true;
      this.pending = this.autoSpin
        ? Math.max(this.pending, this.liveItems.length - 1)
        : Math.max(this.pending, 1);
    } else {
      const amount = Math.max(0, Math.floor(count));
      if (amount === 0) return;
      this.roundActive = true;
      this.pending += amount;
    }
    this.broadcast(true);
    this.startNext();
  }

  private pauseSpin(): void {
    if (!this.spinning) {
      if (this.nextTimer) clearTimeout(this.nextTimer);
      if (this.spinTimer) clearTimeout(this.spinTimer);
      this.spinTimer = null;
      this.nextTimer = null;
      this.pending = 0;
      this.broadcast(true);
      return;
    }
    const context = this.currentSpin;
    if (!context) return;
    if (this.spinTimer) clearTimeout(this.spinTimer);
    if (this.nextTimer) clearTimeout(this.nextTimer);
    this.spinTimer = null;
    this.nextTimer = null;
    this.pending = 0;
    this.hub.broadcast(this.widget.id, 'event', {
      kind: 'spin-stop',
      data: {
        tasks: context.tasks,
        colors: context.colors,
        format: context.format,
        winnerIndex: context.winnerIndex,
        duration: context.duration,
        hold: context.hold,
        remaining: 0,
        eliminated: context.eliminated,
        finalWinner: context.finalWinner,
      },
    });
    void this.finishSpin(context.winner, 0);
  }

  publicState(): RouletteState {
    const tasks = this.displayTasks(this.currentTasks());
    const palette = this.string('wheel.palette', 'violet');
    return {
      tasks,
      colors: this.colorsFor(tasks),
      mode: 'auction',
      format: this.format,
      pending: this.pending,
      spinning: this.spinning,
      roundActive: this.roundActive,
      autoSpin: this.autoSpin,
      auctionName: this.store.getAuction().name,
      lastWinner: this.lastWinner,
      winner: this.winner,
      winnerId: this.winnerId,
      winnerImage: null,
      eliminated: this.eliminated,
      eliminatedIds: this.eliminatedIds,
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
    if ('format' in patch) this.resetFlow();
    return result;
  }

  async applyAction(action: string): Promise<ActionResult> {
    if (action === 'spin' || action === 'test-spin') {
      this.enqueueSpins(1);
      return { ok: true, state: this.publicState() };
    }
    if (action === 'pause') {
      this.pauseSpin();
      return { ok: true, state: this.publicState() };
    }
    if (action === 'reset') {
      this.resetFlow();
      return { ok: true, state: this.publicState() };
    }
    return super.applyAction(action);
  }
}
