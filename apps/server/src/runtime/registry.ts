import type { WidgetManifest, WidgetRecord } from '@obs-widgets/core';
import { DonateTimerRuntime } from './donateTimer.js';
import type { RealtimeHub } from '../realtime.js';
import type { JsonStore } from '../store.js';

export class RuntimeRegistry {
  private readonly runtimes = new Map<string, DonateTimerRuntime>();

  constructor(
    private readonly store: JsonStore,
    private readonly hub: RealtimeHub,
    private readonly manifests: Map<string, WidgetManifest>,
  ) {}

  ensure(widget: WidgetRecord): DonateTimerRuntime | null {
    if (widget.type !== 'donate-timer') return null;
    const manifest = this.manifests.get(widget.type);
    if (!manifest) return null;
    let runtime = this.runtimes.get(widget.id);
    if (!runtime) {
      runtime = new DonateTimerRuntime(widget, this.store, this.hub, manifest);
      this.runtimes.set(widget.id, runtime);
      runtime.start();
    }
    return runtime;
  }

  get(id: string): DonateTimerRuntime | undefined {
    return this.runtimes.get(id);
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
