import { percent, type GoalBarState, type PriceTagState } from '@obs-widgets/core';
import { LinkedRuntime, readAppearance } from './linked.js';

export class PriceTagRuntime extends LinkedRuntime {
  publicState(): PriceTagState {
    const source = this.sourceState();
    return {
      price: Number(source?.price ?? 0) || 0,
      currency: typeof source?.currency === 'string' ? source.currency : 'RUB',
      label: this.string('label', '/ мин'),
      panelBackground: this.bool('appearance.background', true),
      appearance: readAppearance(this.widget.config),
    };
  }
}

export class GoalBarRuntime extends LinkedRuntime {
  publicState(): GoalBarState {
    const source = this.sourceState();
    const raised = Number(source?.goalRaised ?? 0) || 0;
    const goalMax = Math.max(0, this.number('goal.max', 10_000));
    return {
      raised: Math.round(raised * 100) / 100,
      goalMax,
      goalPct: percent(raised, goalMax),
      label: this.string('goal.label', 'Цель'),
      currency: typeof source?.currency === 'string' ? source.currency : 'RUB',
      panelBackground: this.bool('appearance.background', true),
      appearance: readAppearance(this.widget.config),
    };
  }
}
