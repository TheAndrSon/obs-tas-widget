import { percent, type Donation, type GoalBarState, type PriceTagState } from '@obs-widgets/core';
import { LinkedRuntime, readAppearance } from './linked.js';
import type { ActionResult, RuntimeState } from './types.js';

function raisedOf(state: Record<string, unknown>): number {
  const value = Number(state.raised ?? 0);
  return Number.isFinite(value) ? Math.max(0, Math.round(value * 100) / 100) : 0;
}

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
    super.start();
  }

  private get raised(): number {
    return raisedOf(this.widget.state);
  }

  creditDonation(donation: Donation, currency: string): boolean {
    if (!this.bool('donations.enabled', true)) return false;
    const next = Math.round((this.raised + donation.amountBase) * 100) / 100;
    this.widget.state = {
      ...this.widget.state,
      raised: next,
      currency: (this.widget.state.currency as string | undefined) ?? currency,
    };
    this.store.updateWidget(this.widget.id, { state: this.widget.state });
    this.broadcast(true);
    return true;
  }

  async applyAction(action: string): Promise<ActionResult> {
    if (action === 'reset-goal') {
      const state: Record<string, unknown> = { ...this.widget.state, raised: 0 };
      delete state.frozenRaised;
      this.widget.state = state;
      this.store.updateWidget(this.widget.id, { state: this.widget.state });
      this.broadcast(true);
      await this.store.persist();
      return { ok: true, state: this.publicState() };
    }
    return super.applyAction(action);
  }

  publicState(): GoalBarState {
    const raised = this.bool('donations.enabled', true)
      ? this.raised
      : Number(this.widget.state.frozenRaised ?? this.raised) || 0;
    const goalMax = Math.max(0, this.number('goal.max', 10_000));
    return {
      raised: Math.round(raised * 100) / 100,
      goalMax,
      goalPct: percent(raised, goalMax),
      label: this.string('goal.label', 'Цель'),
      currency: typeof this.widget.state.currency === 'string' ? this.widget.state.currency : 'RUB',
      panelBackground: this.bool('appearance.background', true),
      appearance: readAppearance(this.widget.config),
    };
  }

  async updateConfig(patch: Record<string, unknown>): Promise<RuntimeState> {
    const wasEnabled = this.bool('donations.enabled', true);
    const result = await super.updateConfig(patch);
    const nowEnabled = this.bool('donations.enabled', true);
    if (wasEnabled && !nowEnabled) {
      this.widget.state = { ...this.widget.state, frozenRaised: this.raised };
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
}
