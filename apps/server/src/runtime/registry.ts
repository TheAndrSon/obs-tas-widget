import type { Donation, WidgetManifest, WidgetRecord } from '@obs-widgets/core';
import { DonateTimerRuntime } from './donateTimer.js';
import type { RealtimeHub } from '../realtime.js';
import type { JsonStore } from '../store.js';
import type { WidgetRuntime } from './types.js';
import { GoalBarRuntime, PriceTagRuntime } from './linkedWidgets.js';
import { PrizeBarRuntime, QueueRuntime, RouletteRuntime } from './prize.js';
import { AuctionWheelRuntime } from './auctionWheel.js';
import {
  AuctionLotsRuntime,
  AuctionRulesWidgetRuntime,
  AuctionTimerWidgetRuntime,
} from './auctionWidgets.js';

export class RuntimeRegistry {
  private readonly runtimes = new Map<string, WidgetRuntime>();

  constructor(
    private readonly store: JsonStore,
    private readonly hub: RealtimeHub,
    private readonly manifests: Map<string, WidgetManifest>,
  ) {}

  ensure(widget: WidgetRecord): WidgetRuntime | null {
    const existing = this.runtimes.get(widget.id);
    if (existing) return existing;

    const manifest = this.manifests.get(widget.type);
    if (!manifest) return null;

    let runtime: WidgetRuntime;
    const lookup = (id: string) => this.get(id);

    if (widget.type === 'donate-timer') {
      runtime = new DonateTimerRuntime(widget, this.store, this.hub, manifest, (donation) =>
        this.creditDonation(donation, widget.id),
      );
    } else if (widget.type === 'price-tag') {
      runtime = new PriceTagRuntime(widget, this.store, this.hub, manifest, lookup);
    } else if (widget.type === 'goal-bar') {
      runtime = new GoalBarRuntime(widget, this.store, this.hub, manifest, lookup);
    } else if (widget.type === 'prize-bar') {
      runtime = new PrizeBarRuntime(widget, this.store, this.hub, manifest, lookup);
    } else if (widget.type === 'roulette') {
      runtime = new RouletteRuntime(widget, this.store, this.hub, manifest, lookup);
    } else if (widget.type === 'auction-wheel') {
      runtime = new AuctionWheelRuntime(widget, this.store, this.hub, manifest, lookup);
    } else if (widget.type === 'auction-lots') {
      runtime = new AuctionLotsRuntime(widget, this.store, this.hub, manifest, lookup);
    } else if (widget.type === 'auction-timer') {
      runtime = new AuctionTimerWidgetRuntime(widget, this.store, this.hub, manifest, lookup);
    } else if (widget.type === 'auction-rules') {
      runtime = new AuctionRulesWidgetRuntime(widget, this.store, this.hub, manifest, lookup);
    } else if (widget.type === 'queue') {
      runtime = new QueueRuntime(widget, this.store, this.hub, manifest, lookup);
    } else {
      return null;
    }

    this.runtimes.set(widget.id, runtime);
    runtime.start();
    return runtime;
  }

  get(id: string): WidgetRuntime | undefined {
    return this.runtimes.get(id);
  }

  creditDonation(donation: Donation, originId: string): number {
    const origin = this.store.getWidget(originId);
    if (!origin) return 0;
    const originRuntime = this.get(originId);
    const originState = originRuntime?.publicState() as { currency?: string } | undefined;
    const currency = typeof originState?.currency === 'string' ? originState.currency : 'RUB';
    let credited = 0;
    for (const widget of this.store.listWidgets(origin.userId)) {
      if (widget.id === originId) continue;
      const runtime = this.get(widget.id) ?? this.ensure(widget);
      if (!runtime || typeof runtime.creditDonation !== 'function') continue;
      if (runtime.creditDonation(donation, currency)) credited += 1;
    }
    return credited;
  }

  remove(id: string): void {
    const runtime = this.runtimes.get(id);
    runtime?.stop();
    this.runtimes.delete(id);
  }

  stopAll(): void {
    for (const runtime of this.runtimes.values()) runtime.stop();
    this.runtimes.clear();
  }
}
