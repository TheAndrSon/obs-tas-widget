import type {
  AuctionLotsState,
  AuctionRulesWidgetState,
  AuctionTimerWidgetState,
} from '@obs-widgets/core';
import { LinkedRuntime, readAppearance } from './linked.js';

export class AuctionLotsRuntime extends LinkedRuntime {
  publicState(): AuctionLotsState {
    const auction = this.store.getAuction();
    return {
      name: auction.name,
      number: auction.number,
      active: auction.active,
      lots: auction.lots.map((lot) => ({ ...lot })),
      total: auction.total,
      rowOpacity: Math.min(1, Math.max(0, this.number('rows.opacity', 0.65))),
      panelBackground: this.bool('appearance.background', true),
      appearance: readAppearance(this.widget.config),
    };
  }
}

export class AuctionTimerWidgetRuntime extends LinkedRuntime {
  publicState(): AuctionTimerWidgetState {
    const auction = this.store.getAuction();
    const timer = auction.timer;
    return {
      name: auction.name,
      remaining: timer.remaining,
      duration: timer.duration,
      running: timer.running,
      active: auction.active,
      finished: !timer.running && timer.remaining <= 0,
      label: this.string('messages.label', 'До конца аукциона'),
      endedText: this.string('messages.ended', 'Аукцион завершён'),
      panelBackground: this.bool('appearance.background', true),
      appearance: readAppearance(this.widget.config),
    };
  }
}

export class AuctionRulesWidgetRuntime extends LinkedRuntime {
  publicState(): AuctionRulesWidgetState {
    const auction = this.store.getAuction();
    return {
      title: this.string('messages.title', 'Правила аукциона'),
      text: auction.rules.text,
      ordered: auction.rules.ordered,
      fontSize: auction.rules.fontSize,
      panelBackground: this.bool('appearance.background', true),
      appearance: readAppearance(this.widget.config),
    };
  }
}
