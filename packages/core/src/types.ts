export type SettingOption = { value: string; label: string };

type BaseSetting = { key: string; label: string; help?: string };

export type SettingField =
  | (BaseSetting & { type: 'text'; default: string; placeholder?: string })
  | (BaseSetting & { type: 'textarea'; default: string; placeholder?: string; rows?: number })
  | (BaseSetting & { type: 'number'; default: number; min?: number; max?: number; step?: number })
  | (BaseSetting & { type: 'toggle'; default: boolean })
  | (BaseSetting & { type: 'select'; default: string; options: SettingOption[] })
  | (BaseSetting & { type: 'range'; default: number; min: number; max: number; step: number })
  | (BaseSetting & { type: 'color'; default: string })
  | (BaseSetting & { type: 'schedule'; default: PriceRule[] })
  | (BaseSetting & { type: 'stages'; default: number[] });

export type PriceRuleOp = 'add' | 'percent' | 'set';
export type PriceRuleKind = 'once' | 'daily' | 'weekly';

export type PriceRule = {
  id: string;
  kind: PriceRuleKind;
  /** Локальная дата-время для разового правила, формат `YYYY-MM-DDTHH:mm`. */
  when?: string;
  /** Время срабатывания `HH:mm` для регулярных правил. */
  at?: string;
  /** Дни недели 0–6 (0 — воскресенье) для weekly. */
  days?: number[];
  op: PriceRuleOp;
  value: number;
};

export type WidgetManifest = {
  id: string;
  name: string;
  description?: string;
  version: number;
  size: { w: number; h: number };
  settings: SettingField[];
  actions: string[];
  obs?: { shutdownWhenNotVisible?: boolean; refreshOnScene?: boolean };
};

export type Donation = {
  id: string;
  widgetId: string;
  userId: string;
  provider: string;
  externalId: string;
  donorName: string;
  donorKey: string;
  amount: number;
  currency: string;
  amountBase: number;
  message: string;
  pricePerMinute: number;
  secondsAwarded: number;
  counted: boolean;
  replayCount: number;
  occurredAt: string;
  createdAt: string;
};

export type WidgetRecord = {
  id: string;
  userId: string;
  type: string;
  name: string;
  config: Record<string, unknown>;
  state: Record<string, unknown>;
  publicToken: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Envelope<T = unknown> = {
  v: 1;
  type: string;
  id: string;
  ts: number;
  payload: T;
};

export type TimerPublicState = {
  remaining: number;
  paused: boolean;
  running: boolean;
  price: number;
  currency: string;
  goalRaised: number;
  goalMax: number;
  goalEnabled: boolean;
  goalLabel: string;
  goalStart: number;
  goalEnd: number;
  goalStageIndex: number;
  goalStagesTotal: number;
  goalPassed: number;
  goalOverLimit: boolean;
  goalShowStages: boolean;
  timerBarMax: number;
  timerBarPct: number;
  goalPct: number;
  totalDonated: number;
  timeFormat: 'hhmmss' | 'ddhhmmss';
  showTimerBar: boolean;
  showPrice: boolean;
  panelBackground: boolean;
  donationOverlay: boolean;
  endedMessage: string;
  appearance: { accent: string; text: string; glass: number };
};

export type DonationEventPayload = {
  donationId: string;
  source: string;
  sourceId: string;
  name: string;
  amount: number;
  currency: string;
  amountBase: number;
  message: string;
  seconds: number;
  counted: boolean;
  occurredAt: string;
};

export type DonationFilters = {
  q?: string;
  from?: string;
  to?: string;
  period?: 'today' | 'yesterday' | '7d' | '30d' | 'month';
  weekday?: number;
  month?: number;
  min?: number;
  max?: number;
  sort?: 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc' | 'name_asc';
  limit?: number;
  offset?: number;
};
