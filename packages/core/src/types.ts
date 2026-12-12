export type SettingOption = { value: string; label: string };

type BaseSetting = { key: string; label: string; help?: string };

export type SettingField =
  | (BaseSetting & { type: 'text'; default: string; placeholder?: string })
  | (BaseSetting & { type: 'textarea'; default: string; placeholder?: string; rows?: number })
  | (BaseSetting & { type: 'number'; default: number; min?: number; max?: number; step?: number })
  | (BaseSetting & { type: 'toggle'; default: boolean })
  | (BaseSetting & { type: 'image'; default: string })
  | (BaseSetting & { type: 'media'; default: string })
  | (BaseSetting & { type: 'select'; default: string; options: SettingOption[] })
  | (BaseSetting & { type: 'segmented'; default: string; options: SettingOption[] })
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
  displayWeight?: number;
  imageUrl?: string;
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

export type MaterialKind = 'none' | 'glass' | 'stripes' | 'dots';
export type BorderEffect = 'solid' | 'neon' | 'pulse';
export type ParticleEffectType = 'none' | 'snow' | 'rise' | 'fall' | 'sparkle' | 'bubbles' | 'confetti';
export type ParticleDirection = 'auto' | 'left' | 'right' | 'up' | 'down';

export type ParticleSettings = {
  type: ParticleEffectType;
  count: number;
  speed: number;
  sizeMin: number;
  sizeMax: number;
  opacity: number;
  glow: number;
  twinkle: number;
  drift: number;
  direction: ParticleDirection;
  palette: string;
  color1: string;
  color2: string;
  color3: string;
};

export type BarAppearance = {
  fill: 'solid' | 'gradient' | 'image';
  color1: string;
  color2: string;
  image: string;
  imageX: number;
  imageY: number;
  imageOpacity: number;
  glow: number;
  glowColor: string;
  animation: 'none' | 'pulse' | 'shimmer';
  trackColor: string;
  trackOpacity: number;
};

export type TimerTextAppearance = {
  size: number;
  captionSize: number;
  priceSize: number;
  colonColor: string;
  colonSize: number;
  color: string;
  captionColor: string;
  priceColor: string;
};

export type WidgetAppearance = {
  accent: string;
  text: string;
  glass: number;
  tint: string;
  tinted: boolean;
  material?: MaterialKind;
  opaque?: boolean;
  gradient?: boolean;
  gradientTo?: string;
  backgroundImage?: string;
  backgroundImageEnabled?: boolean;
  backgroundImageOpacity?: number;
  backgroundImageDim?: number;
  backgroundImageX?: number;
  backgroundImageY?: number;
  backgroundVideo?: string;
  backgroundVideoEnabled?: boolean;
  backgroundVideoOpacity?: number;
  backgroundVideoDim?: number;
  backgroundVideoAlpha?: boolean;
  backgroundVideoLoop?: boolean;
  radius?: number;
  borderWidth?: number;
  borderColor?: string;
  borderStyle?: BorderEffect;
  borderFlicker?: boolean;
  borderInterval?: number;
  borderGlow?: number;
  borderGlowColor?: string;
  shadow?: boolean;
  shadowStrength?: number;
  contentTransparency?: number;
  barOutlineWidth?: number;
  barOutlineColor?: string;
  barOutlineEffect?: 'solid' | 'neon' | 'pulse';
  textFont?: string;
  textShadow?: boolean;
  textShadowColor?: string;
  textShadowBlur?: number;
  textShadowX?: number;
  textShadowY?: number;
  particles?: ParticleSettings;
  bar?: BarAppearance;
  timerText?: TimerTextAppearance;
  textPositions?: Record<string, { x: number; y: number }>;
  priceBorderWidth?: number;
  priceBorderColor?: string;
  priceBorderEffect?: BorderEffect;
  priceBorderInterval?: number;
};

export type DesignPreset = {
  id: string;
  name: string;
  widgetType: string;
  config: WidgetAppearance;
  createdAt: string;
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
  priceBackground: boolean;
  priceOpacity: number;
  priceTint: string;
  captionSize: number;
  panelBackground: boolean;
  donationOverlay: boolean;
  donationHold: number;
  donationSpeed: number;
  endedMessage: string;
  caption: string;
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
  symbolScale: number;
  showTicks: boolean;
  tickColor: string;
  tickOpacity: number;
  markStyle: 'glass' | 'accent' | 'custom';
  markColor: string;
  markBorderColor: string;
  markOpacity: number;
  markDoneFill: boolean;
  markBackground: boolean;
  markBorder: boolean;
  symbolOutlineWidth: number;
  symbolOutlineColor: string;
  dimMode: 'unpassed' | 'passed' | 'none';
  rewardEffect: boolean;
  rewardDuration: number;
  rewardFly: boolean;
  combo: boolean;
  flashBar: boolean;
  pulseMarks: boolean;
  active: boolean;
  currency: string;
  panelBackground: boolean;
  appearance: WidgetAppearance;
};

export type RouletteState = {
  tasks: SpinTask[];
  colors: string[];
  mode: 'tasks' | 'auction';
  format: 'normal' | 'dropout';
  pending: number;
  spinning: boolean;
  roundActive?: boolean;
  autoSpin?: boolean;
  auctionName?: string;
  lastWinner: string | null;
  winner: string | null;
  winnerId?: string | null;
  winnerImage: string | null;
  eliminated: string | null;
  eliminatedIds: string[];
  centerImage: string;
  palette: string;
  lights: {
    enabled: boolean;
    symbol: string;
    count: number;
    size: number;
    color: string;
    offset: number;
  };
  panelBackground: boolean;
  appearance: WidgetAppearance;
};

export type QueueState = {
  items: QueueItem[];
  title: string;
  size: 'standard' | 'narrow';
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
  amount?: number;
  favorite?: boolean;
  lockedPercentage?: number | null;
  color?: string;
};

export type AuctionContribution = {
  id: string;
  lotId: string;
  donationId: string;
  amount: number;
  createdAt: string;
};

export type AuctionContributor = {
  name: string;
  amount: number;
};

export type AuctionLotView = AuctionLot & {
  total: number;
  count: number;
  contributors: AuctionContributor[];
  chance: number;
};

export type AuctionLotsState = {
  name: string;
  number: number;
  active: boolean;
  lots: AuctionLotView[];
  total: number;
  rowOpacity: number;
  panelBackground: boolean;
  appearance: WidgetAppearance;
};

export type AuctionTimerWidgetState = {
  name: string;
  remaining: number;
  duration: number;
  running: boolean;
  active: boolean;
  finished: boolean;
  label: string;
  endedText: string;
  panelBackground: boolean;
  appearance: WidgetAppearance;
};

export type AuctionRulesWidgetState = {
  title: string;
  text: string;
  ordered: boolean;
  fontSize: number;
  panelBackground: boolean;
  appearance: WidgetAppearance;
};

export type AuctionWinner = {
  lotId: string;
  title: string;
  amount: number;
  chance: number;
  contributors: AuctionContributor[];
};

export type AuctionTimer = {
  duration: number;
  remaining: number;
  running: boolean;
  endsAt: string | null;
  autoExtend: boolean;
  extendSeconds: number;
};

export type AuctionRules = {
  text: string;
  ordered: boolean;
  fontSize: number;
};

export type AuctionState = {
  active: boolean;
  name: string;
  number: number;
  startedAt: string;
  lots: AuctionLotView[];
  contributions: AuctionContribution[];
  donationIds: string[];
  total: number;
  winner: AuctionWinner | null;
  timer: AuctionTimer;
  rules: AuctionRules;
  updatedAt: string;
};

export type AuctionHistoryEntry = {
  id: string;
  name: string;
  number: number;
  startedAt: string;
  endedAt: string;
  method: 'direct' | 'wheel';
  total: number;
  lotCount: number;
  donationCount: number;
  participantCount: number;
  winner: AuctionWinner | null;
  lots: AuctionLotView[];
};

export type ThemePreset = 'graphite' | 'paper' | 'ocean' | 'forest' | 'custom' | 'system';

export type CustomTheme = {
  background: string;
  surface: string;
  accent: string;
  text: string;
};

export type AppSettings = {
  theme: {
    preset: ThemePreset;
    custom: CustomTheme;
  };
  auction: {
    showChances: boolean;
    showContributors: boolean;
    hideAmounts: boolean;
    showTotal: boolean;
    defaultLotAmount: number;
    backgroundImage: string;
    backgroundOpacity: number;
    backgroundBlur: number;
  };
};
