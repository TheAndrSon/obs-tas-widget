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
  async updateConfig(patch: Record<string, unknown>) {
    const wasEnabled = this.bool('donations.enabled', true);
    const result = await super.updateConfig(patch);
    const nowEnabled = this.bool('donations.enabled', true);
    if (wasEnabled && !nowEnabled) {
      const raised = Number(this.sourceState()?.goalRaised ?? 0) || 0;
      this.widget.state = { ...this.widget.state, frozenRaised: raised };
      this.store.updateWidget(this.widget.id, { state: this.widget.state });
      this.broadcast(true);
    } else if (!wasEnabled && nowEnabled) {
      const state = { ...this.widget.state };
      delete state.frozenRaised;
      this.widget.state = state;
      this.store.updateWidget(this.widget.id, { state });
      this.broadcast(true);
    }
    return result;
  }

  publicState(): GoalBarState {
    const source = this.sourceState();
    const live = Number(source?.goalRaised ?? 0) || 0;
    const enabled = this.bool('donations.enabled', true);
    const raised = enabled || live === 0 ? live : Number(this.widget.state.frozenRaised ?? live) || 0;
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
