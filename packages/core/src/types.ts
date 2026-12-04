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
  | (BaseSetting & { type: 'widget'; default: string; accepts?: string[] })
  | (BaseSetting & { type: 'tasks'; default: SpinTask[] });

export type PriceRuleOp = 'add' | 'percent' | 'set';
export type PriceRuleKind = 'once' | 'daily' | 'weekly';

export type SpinTask = {
  id: string;
  label: string;
  weight: number;
};

export type QueueItem = {
  id: string;
  rouletteWidgetId: string;
  text: string;
  createdAt: string;
};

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
  widgetName: string;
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

export type WidgetAppearance = {
  accent: string;
  text: string;
  glass: number;
  tint: string;
  tinted: boolean;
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
  timerBarMax: number;
  timerBarPct: number;
  goalPct: number;
  totalDonated: number;
  timeFormat: 'hhmmss' | 'ddhhmmss';
  showTimerBar: boolean;
  showPrice: boolean;
  priceX: number;
  priceY: number;
  panelBackground: boolean;
  donationOverlay: boolean;
  donationHold: number;
  donationSpeed: number;
  endedMessage: string;
  appearance: WidgetAppearance;
};

export type PriceTagState = {
  price: number;
  currency: string;
  label: string;
  panelBackground: boolean;
  appearance: WidgetAppearance;
};

export type GoalBarState = {
  raised: number;
  goalMax: number;
  goalPct: number;
  label: string;
  currency: string;
  panelBackground: boolean;
  appearance: WidgetAppearance;
};

export type PrizeBarState = {
  raised: number;
  interval: number;
  max: number;
  passed: number;
  segmentPct: number;
  fillDuration: number;
  symbol: string;
  imageUrl: string;
  active: boolean;
  currency: string;
  panelBackground: boolean;
  appearance: WidgetAppearance;
};

export type RouletteState = {
  tasks: SpinTask[];
  pending: number;
  spinning: boolean;
  lastWinner: string | null;
  panelBackground: boolean;
  appearance: WidgetAppearance;
};

export type QueueState = {
  items: QueueItem[];
  title: string;
  panelBackground: boolean;
  appearance: WidgetAppearance;
};

export type WidgetPublicState =
  | TimerPublicState
  | PriceTagState
  | GoalBarState
  | PrizeBarState
  | RouletteState
  | QueueState;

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
  provider?: string;
  widgetId?: string;
  sort?: 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc' | 'name_asc';
  limit?: number;
  offset?: number;
};

export type DonationStatsPeriod = 'week' | 'month' | 'year';

export type DonationStatBucket = { label: string; value: number; count: number };

export type DonationStats = {
  period: DonationStatsPeriod;
  total: number;
  count: number;
  buckets: DonationStatBucket[];
};

export type AuctionLotStatus = 'active' | 'closed';

export type AuctionLot = {
  id: string;
  title: string;
  description: string;
  status: AuctionLotStatus;
  createdAt: string;
};

export type AuctionContribution = {
  id: string;
  lotId: string;
  donationId: string;
  amount: number;
  createdAt: string;
};

export type AuctionLotView = AuctionLot & {
  total: number;
  count: number;
};

export type AuctionState = {
  active: boolean;
  lots: AuctionLotView[];
  contributions: AuctionContribution[];
};
