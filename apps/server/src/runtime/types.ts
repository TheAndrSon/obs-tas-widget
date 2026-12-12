import type { Donation, WidgetManifest } from '@obs-widgets/core';

export type ActionResult =
  | { ok: true; state: unknown }
  | { ok: false; error: { code: string; message: string } };

export type RuntimeState = unknown;

export type RuntimeLookup = (id: string) => WidgetRuntime | undefined;

export type SpinReceiver = {
  enqueueSpins(count: number): void;
};

export interface WidgetRuntime {
  readonly id: string;
  readonly type: string;
  readonly token: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly manifestInfo: WidgetManifest;
  start(): void;
  stop(): void;
  publicState(): RuntimeState;
  safeConfig(): Record<string, unknown>;
  applyAction(action: string, payload: Record<string, unknown>): Promise<ActionResult>;
  updateConfig(patch: Record<string, unknown>): Promise<RuntimeState>;
  creditDonation?(donation: Donation, currency: string): boolean;
}
