import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  AppSettings,
  AuctionContribution,
  AuctionHistoryEntry,
  AuctionLot,
  AuctionLotStatus,
  AuctionState,
  AuctionWinner,
  DesignPreset,
  Donation,
  DonationFilters,
  DonationStats,
  DonationStatsPeriod,
  QueueItem,
  WidgetRecord,
} from '@obs-widgets/core';

type StoredEvent = {
  id: string;
  widgetId: string;
  widgetName: string;
  type: string;
  payload: unknown;
  createdAt: string;
};

type Database = {
  version: number;
  users: Array<{ id: string; displayName: string; role: string; plan: string }>;
  widgets: WidgetRecord[];
  integrations: unknown[];
  donations: Donation[];
  queue: QueueItem[];
  auction: {
    active: boolean;
    name: string;
    number: number;
    startedAt: string;
    lots: AuctionLot[];
    contributions: AuctionContribution[];
    donationIds: string[];
    winner: AuctionWinner | null;
    timer: AuctionState['timer'];
    rules: AuctionState['rules'];
    updatedAt: string;
  };
  auctionHistory: AuctionHistoryEntry[];
  presets: DesignPreset[];
  settings: AppSettings;
  events: StoredEvent[];
};

const MAX_AUCTION_TIMER = 99 * 3600 + 59 * 60 + 59;

function defaultAuction(): Database['auction'] {
  return {
    active: false,
    name: 'Аукцион',
    number: 1,
    startedAt: new Date().toISOString(),
    lots: [],
    contributions: [],
    donationIds: [],
    winner: null,
    timer: {
      duration: 600,
      remaining: 600,
      running: false,
      endsAt: null,
      autoExtend: false,
      extendSeconds: 60,
    },
    rules: {
      text: '',
      ordered: false,
      fontSize: 15,
    },
    updatedAt: new Date().toISOString(),
  };
}

function defaultSettings(): AppSettings {
  return {
    theme: {
      preset: 'graphite',
      custom: {
        background: '#0B0A0C',
        surface: '#141215',
        accent: '#A78BFA',
        text: '#F2EDE7',
      },
    },
    auction: {
      showChances: true,
      showContributors: true,
      hideAmounts: false,
      showTotal: true,
      defaultLotAmount: 0,
      backgroundImage: '',
      backgroundOpacity: 0.35,
      backgroundBlur: 18,
    },
  };
}

function defaultDb(): Database {
  return {
    version: 1,
    users: [{ id: 'local', displayName: 'Локальный', role: 'admin', plan: 'invite' }],
    widgets: [],
    integrations: [],
    donations: [],
    queue: [],
    auction: defaultAuction(),
    auctionHistory: [],
    presets: [],
    settings: defaultSettings(),
    events: [],
  };
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function periodRange(period?: DonationFilters['period']): { from?: number; to?: number } {
  if (!period) return {};
  const now = new Date();
  switch (period) {
    case 'today':
      return { from: startOfDay(now), to: now.getTime() };
    case 'yesterday': {
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      return { from: startOfDay(yesterday), to: startOfDay(now) };
    }
    case '7d':
      return { from: now.getTime() - 7 * 86_400_000, to: now.getTime() };
    case '30d':
      return { from: now.getTime() - 30 * 86_400_000, to: now.getTime() };
    case 'month':
      return { from: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), to: now.getTime() };
    default:
      return {};
  }
}

export class JsonStore {
  private db: Database;
  private readonly file: string;
  private saveTimer: NodeJS.Timeout | null = null;
  private writeChain: Promise<void> = Promise.resolve();

  private constructor(file: string, db: Database) {
    this.file = file;
    this.db = db;
  }

  static async open(dataDir: string): Promise<JsonStore> {
    await mkdir(dataDir, { recursive: true });
    const file = path.join(dataDir, 'db.json');
    const db = defaultDb();
    try {
      const raw = JSON.parse(await readFile(file, 'utf8')) as Partial<Database>;
      Object.assign(db, raw);
      db.widgets ??= [];
      db.widgets = db.widgets.map((widget) => {
        if (
          widget.type === 'roulette' &&
          widget.name.trim().toLowerCase() === 'колесо удачи' &&
          (widget.config as { mode?: string } | undefined)?.mode === 'auction'
        ) {
          const config = { ...(widget.config as Record<string, unknown>) };
          delete config.mode;
          return { ...widget, type: 'auction-wheel', config };
        }
        return widget;
      });
      db.donations ??= [];
      db.queue ??= [];
      db.auction ??= defaultAuction();
      db.auctionHistory ??= [];
      db.presets ??= [];
      db.auction.lots ??= [];
      db.auction.contributions ??= [];
      db.auction.name ??= 'Аукцион';
      db.auction.number ??= db.auctionHistory.length + 1;
      db.auction.donationIds ??= db.donations.map((donation) => donation.id);
      db.auction.startedAt ??= new Date().toISOString();
      db.auction.winner ??= null;
      db.auction.timer ??= {
        duration: 600,
        remaining: 600,
        running: false,
        endsAt: null,
        autoExtend: false,
        extendSeconds: 60,
      };
      db.auction.rules ??= { text: '', ordered: false, fontSize: 15 };
      db.auction.updatedAt ??= new Date().toISOString();
      db.auction.lots = db.auction.lots.map((lot) => ({
        ...lot,
        amount: Number(lot.amount) || 0,
        favorite: Boolean(lot.favorite),
        lockedPercentage: lot.lockedPercentage ?? null,
      }));
      db.auctionHistory = db.auctionHistory.map((entry) => ({
        ...entry,
        number: Number(entry.number) || 1,
      }));
      db.settings ??= defaultSettings();
      db.settings.auction ??= defaultSettings().auction;
      db.settings.theme ??= defaultSettings().theme;
      db.settings.theme.custom = {
        ...defaultSettings().theme.custom,
        ...(db.settings.theme.custom ?? {}),
      };
      if (
        !['graphite', 'paper', 'ocean', 'forest', 'custom', 'system'].includes(
          db.settings.theme.preset,
        )
      ) {
        db.settings.theme.preset = 'graphite';
      }
      db.events ??= [];
      db.integrations ??= [];
      db.users ??= defaultDb().users;
      db.donations = db.donations.map((donation) => ({
        ...donation,
        widgetName:
          donation.widgetName ??
          db.widgets.find((widget) => widget.id === donation.widgetId)?.name ??
          'Удалённый виджет',
      }));
      db.events = db.events.map((event) => ({
        ...event,
        widgetName:
          event.widgetName ??
          db.widgets.find((widget) => widget.id === event.widgetId)?.name ??
          'Удалённый виджет',
      }));
    } catch {
      // первый запуск — работаем с пустой базой
    }
    return new JsonStore(file, db);
  }

  get data(): Database {
    return this.db;
  }

  private saveSoon(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.persist();
    }, 150);
    this.saveTimer.unref();
  }

  async persist(): Promise<void> {
    const payload = JSON.stringify(this.db, null, 2);
    this.writeChain = this.writeChain.then(async () => {
      const tmp = `${this.file}.tmp`;
      await writeFile(tmp, payload, 'utf8');
      await rename(tmp, this.file);
    });
    await this.writeChain;
  }

  async flush(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    await this.persist();
  }

  listWidgets(userId: string): WidgetRecord[] {
    return this.db.widgets.filter((widget) => widget.userId === userId);
  }

  getWidget(id: string): WidgetRecord | undefined {
    return this.db.widgets.find((widget) => widget.id === id);
  }

  findWidgetByToken(token: string): WidgetRecord | undefined {
    return this.db.widgets.find((widget) => widget.publicToken === token);
  }

  createWidget(input: {
    userId: string;
    type: string;
    name: string;
    config: Record<string, unknown>;
    state: Record<string, unknown>;
  }): WidgetRecord {
    const now = new Date().toISOString();
    const widget: WidgetRecord = {
      id: randomUUID(),
      userId: input.userId,
      type: input.type,
      name: input.name,
      config: input.config,
      state: input.state,
      publicToken: randomBytes(32).toString('base64url'),
      enabled: true,
      createdAt: now,
      updatedAt: now,
    };
    this.db.widgets.push(widget);
    this.saveSoon();
    return widget;
  }

  updateWidget(
    id: string,
    patch: Partial<Pick<WidgetRecord, 'name' | 'config' | 'state' | 'enabled' | 'publicToken'>>,
  ): WidgetRecord | undefined {
    const widget = this.getWidget(id);
    if (!widget) return undefined;
    Object.assign(widget, patch, { updatedAt: new Date().toISOString() });
    this.saveSoon();
    return widget;
  }

  deleteWidget(id: string): boolean {
    const before = this.db.widgets.length;
    this.db.widgets = this.db.widgets.filter((widget) => widget.id !== id);
    const removed = this.db.widgets.length !== before;
    if (removed) this.saveSoon();
    return removed;
  }

  addDonation(input: Omit<Donation, 'id' | 'createdAt'>): Donation {
    const donation: Donation = {
      ...input,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.db.donations.push(donation);
    if (this.db.auction.active) {
      this.db.auction.donationIds.push(donation.id);
      this.db.auction.updatedAt = new Date().toISOString();
    }
    this.saveSoon();
    return donation;
  }

  findDonation(widgetId: string, provider: string, externalId: string): Donation | undefined {
    return this.db.donations.find(
      (donation) =>
        donation.widgetId === widgetId &&
        donation.provider === provider &&
        donation.externalId === externalId,
    );
  }

  getDonation(id: string): Donation | undefined {
    return this.db.donations.find((donation) => donation.id === id);
  }

  incrementReplay(id: string): Donation | undefined {
    const donation = this.getDonation(id);
    if (!donation) return undefined;
    donation.replayCount += 1;
    this.saveSoon();
    return donation;
  }

  private filterDonations(items: Donation[], filters: DonationFilters): Donation[] {
    const period = periodRange(filters.period);
    const from = filters.from ? new Date(filters.from).getTime() : period.from;
    const to = filters.to ? new Date(filters.to).getTime() : period.to;

    if (from !== undefined) {
      items = items.filter((donation) => new Date(donation.occurredAt).getTime() >= from);
    }
    if (to !== undefined) {
      items = items.filter((donation) => new Date(donation.occurredAt).getTime() <= to);
    }
    if (filters.provider) {
      items = items.filter((donation) => donation.provider === filters.provider);
    }
    if (filters.widgetId) {
      items = items.filter((donation) => donation.widgetId === filters.widgetId);
    }

    const query = filters.q?.trim().toLowerCase();
    if (query) {
      items = items.filter(
        (donation) =>
          donation.donorKey.includes(query) || donation.widgetName.toLowerCase().includes(query),
      );
    }
    if (filters.weekday !== undefined) {
      items = items.filter((donation) => new Date(donation.occurredAt).getDay() === filters.weekday);
    }
    if (filters.month !== undefined) {
      items = items.filter((donation) => new Date(donation.occurredAt).getMonth() + 1 === filters.month);
    }
    if (filters.min !== undefined) {
      items = items.filter((donation) => donation.amountBase >= filters.min!);
    }
    if (filters.max !== undefined) {
      items = items.filter((donation) => donation.amountBase <= filters.max!);
    }

    const sort = filters.sort ?? 'date_desc';
    return [...items].sort((a, b) => {
      switch (sort) {
        case 'date_asc':
          return a.occurredAt.localeCompare(b.occurredAt);
        case 'amount_desc':
          return b.amountBase - a.amountBase;
        case 'amount_asc':
          return a.amountBase - b.amountBase;
        case 'name_asc':
          return a.donorName.localeCompare(b.donorName, 'ru');
        case 'date_desc':
        default:
          return b.occurredAt.localeCompare(a.occurredAt);
      }
    });
  }

  private paginate(items: Donation[], filters: DonationFilters): { items: Donation[]; total: number } {
    const total = items.length;
    const offset = Math.max(0, filters.offset ?? 0);
    const limit = Math.min(200, Math.max(1, filters.limit ?? 50));
    return { items: items.slice(offset, offset + limit), total };
  }

  listDonations(widgetId: string, filters: DonationFilters): { items: Donation[]; total: number } {
    return this.paginate(
      this.filterDonations(
        this.db.donations.filter((donation) => donation.widgetId === widgetId),
        filters,
      ),
      filters,
    );
  }

  listAllDonations(filters: DonationFilters): { items: Donation[]; total: number } {
    return this.paginate(this.filterDonations(this.db.donations, filters), filters);
  }

  donationStats(
    period: DonationStatsPeriod,
    filters: { provider?: string; widgetId?: string } = {},
  ): DonationStats {
    const now = new Date();
    const buckets: Array<{ key: string; label: string }> = [];
    const pad = (value: number) => String(value).padStart(2, '0');

    if (period === 'year') {
      for (let index = 11; index >= 0; index -= 1) {
        const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
        buckets.push({
          key: `${date.getFullYear()}-${pad(date.getMonth() + 1)}`,
          label: date.toLocaleDateString('ru-RU', { month: 'short' }),
        });
      }
    } else {
      const days = period === 'week' ? 7 : 30;
      for (let index = days - 1; index >= 0; index -= 1) {
        const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - index);
        buckets.push({
          key: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
          label: `${pad(date.getDate())}.${pad(date.getMonth() + 1)}`,
        });
      }
    }

    const values = new Map(buckets.map((bucket) => [bucket.key, { value: 0, count: 0 }]));
    let total = 0;
    let count = 0;

    for (const donation of this.db.donations) {
      if (filters.provider && donation.provider !== filters.provider) continue;
      if (filters.widgetId && donation.widgetId !== filters.widgetId) continue;
      const date = new Date(donation.occurredAt);
      const key =
        period === 'year'
          ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
          : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
      const bucket = values.get(key);
      if (!bucket) continue;
      bucket.value += donation.amountBase;
      bucket.count += 1;
      total += donation.amountBase;
      count += 1;
    }

    return {
      period,
      total: Math.round(total * 100) / 100,
      count,
      buckets: buckets.map((bucket) => ({
        label: bucket.label,
        value: Math.round((values.get(bucket.key)?.value ?? 0) * 100) / 100,
        count: values.get(bucket.key)?.count ?? 0,
      })),
    };
  }

  addQueueItem(input: Omit<QueueItem, 'id' | 'createdAt'>): QueueItem {
    const item: QueueItem = {
      ...input,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.db.queue.push(item);
    this.saveSoon();
    return item;
  }

  listQueueItems(rouletteWidgetId: string): QueueItem[] {
    return this.db.queue
      .filter((item) => item.rouletteWidgetId === rouletteWidgetId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  deleteQueueItem(id: string): QueueItem | undefined {
    const item = this.db.queue.find((entry) => entry.id === id);
    if (!item) return undefined;
    this.db.queue = this.db.queue.filter((entry) => entry.id !== id);
    this.saveSoon();
    return item;
  }

  private auctionLotViews(): { lots: AuctionState['lots']; total: number } {
    const contributions = this.db.auction.contributions;
    const lots = this.db.auction.lots.map((lot) => {
      const own = contributions.filter((item) => item.lotId === lot.id);
      const donationTotal = own.reduce((sum, item) => sum + item.amount, 0);
      const total = Math.round(((Number(lot.amount) || 0) + donationTotal) * 100) / 100;
      const byDonor = new Map<string, number>();
      for (const contribution of own) {
        const donation = this.getDonation(contribution.donationId);
        const name = donation?.donorName ?? 'Донат';
        byDonor.set(name, (byDonor.get(name) ?? 0) + contribution.amount);
      }
      return {
        ...lot,
        total,
        count: own.length,
        contributors: [...byDonor.entries()]
          .map(([name, amount]) => ({ name, amount: Math.round(amount * 100) / 100 }))
          .sort((a, b) => b.amount - a.amount),
        chance: 0,
      };
    });
    const total = Math.round(lots.reduce((sum, lot) => sum + lot.total, 0) * 100) / 100;
    for (const lot of lots) lot.chance = total > 0 ? (lot.total / total) * 100 : 0;
    lots.sort((a, b) => b.total - a.total || b.chance - a.chance || a.title.localeCompare(b.title));
    return { lots, total };
  }

  private auctionTimerView(): AuctionState['timer'] {
    this.clampAuctionTimer();
    const timer = this.db.auction.timer;
    if (timer.running && timer.endsAt) {
      const remaining = Math.max(0, (Date.parse(timer.endsAt) - Date.now()) / 1000);
      return { ...timer, remaining: Math.round(Math.min(MAX_AUCTION_TIMER, remaining) * 10) / 10, running: remaining > 0 };
    }
    return { ...timer, remaining: Math.max(0, Math.min(MAX_AUCTION_TIMER, timer.remaining)), running: false };
  }

  private clampAuctionTimer(): void {
    const timer = this.db.auction.timer;
    let changed = false;
    if (timer.duration > MAX_AUCTION_TIMER) {
      timer.duration = MAX_AUCTION_TIMER;
      changed = true;
    }
    if (timer.remaining > MAX_AUCTION_TIMER) {
      timer.remaining = MAX_AUCTION_TIMER;
      changed = true;
    }
    if (timer.endsAt && Date.parse(timer.endsAt) - Date.now() > MAX_AUCTION_TIMER * 1000) {
      timer.endsAt = new Date(Date.now() + MAX_AUCTION_TIMER * 1000).toISOString();
      changed = true;
    }
    if (changed) {
      this.db.auction.updatedAt = new Date().toISOString();
      this.saveSoon();
    }
  }

  getAuction(): AuctionState {
    this.expireAuctionTimer();
    const { lots, total } = this.auctionLotViews();
    const knownDonations = new Set(this.db.donations.map((donation) => donation.id));
    return {
      active: this.db.auction.active,
      name: this.db.auction.name,
      number: this.db.auction.number,
      startedAt: this.db.auction.startedAt,
      lots,
      contributions: this.db.auction.contributions.map((item) => ({ ...item })),
      donationIds: this.db.auction.donationIds.filter((id) => knownDonations.has(id)),
      total,
      winner: this.db.auction.winner,
      timer: this.auctionTimerView(),
      rules: { ...this.db.auction.rules },
      updatedAt: this.db.auction.updatedAt,
    };
  }

  private expireAuctionTimer(): void {
    const timer = this.db.auction.timer;
    if (!timer.running || !timer.endsAt) return;
    if (Date.parse(timer.endsAt) > Date.now()) return;
    timer.remaining = 0;
    timer.running = false;
    timer.endsAt = null;
    this.db.auction.active = false;
    this.db.auction.updatedAt = new Date().toISOString();
    this.saveSoon();
  }

  auctionTimerAction(
    action: 'start' | 'pause' | 'reset' | 'set' | 'add' | 'config',
    payload: { seconds?: number; duration?: number; autoExtend?: boolean; extendSeconds?: number },
  ): AuctionState['timer'] {
    const timer = this.db.auction.timer;
    const current = this.auctionTimerView();
    if (typeof payload.autoExtend === 'boolean') timer.autoExtend = payload.autoExtend;
    if (typeof payload.extendSeconds === 'number' && Number.isFinite(payload.extendSeconds)) {
      timer.extendSeconds = Math.max(0, Math.round(payload.extendSeconds));
    }
    if (action === 'set') {
      const seconds = Math.min(
        MAX_AUCTION_TIMER,
        Math.max(0, Math.round(Number(payload.duration ?? payload.seconds ?? timer.duration))),
      );
      timer.duration = seconds;
      timer.remaining = seconds;
      timer.running = false;
      timer.endsAt = null;
    } else if (action === 'start') {
      const seconds = Math.min(MAX_AUCTION_TIMER, current.remaining > 0 ? current.remaining : timer.duration);
      timer.remaining = seconds;
      timer.endsAt = new Date(Date.now() + seconds * 1000).toISOString();
      timer.running = seconds > 0;
      if (seconds > 0) this.db.auction.active = true;
    } else if (action === 'pause') {
      timer.remaining = current.remaining;
      timer.running = false;
      timer.endsAt = null;
    } else if (action === 'reset') {
      timer.remaining = timer.duration;
      timer.running = false;
      timer.endsAt = null;
    } else if (action === 'add') {
      const seconds = Number(payload.seconds);
      if (Number.isFinite(seconds)) {
        const next = Math.max(0, Math.min(MAX_AUCTION_TIMER, current.remaining + seconds));
        timer.remaining = next;
        if (timer.running) timer.endsAt = new Date(Date.now() + next * 1000).toISOString();
      }
    }
    this.db.auction.updatedAt = new Date().toISOString();
    this.saveSoon();
    return this.auctionTimerView();
  }

  setAuctionActive(active: boolean): void {
    this.db.auction.active = active;
    this.db.auction.updatedAt = new Date().toISOString();
    this.saveSoon();
  }

  setAuctionName(name: string): void {
    this.db.auction.name = name.trim() || 'Аукцион';
    this.db.auction.updatedAt = new Date().toISOString();
    this.saveSoon();
  }

  updateAuctionRules(patch: Partial<AuctionState['rules']>): AuctionState['rules'] {
    const rules = this.db.auction.rules;
    if (typeof patch.text === 'string') rules.text = patch.text.slice(0, 8000);
    if (typeof patch.ordered === 'boolean') rules.ordered = patch.ordered;
    if (typeof patch.fontSize === 'number' && Number.isFinite(patch.fontSize)) {
      rules.fontSize = Math.max(11, Math.min(32, Math.round(patch.fontSize)));
    }
    this.db.auction.updatedAt = new Date().toISOString();
    this.saveSoon();
    return { ...rules };
  }

  createAuctionLot(input: { title: string; description?: string; amount?: number; color?: string }): AuctionLot {
    const lot: AuctionLot = {
      id: randomUUID(),
      title: input.title,
      description: input.description ?? '',
      status: 'active',
      createdAt: new Date().toISOString(),
      amount: Number(input.amount) || 0,
      favorite: false,
      lockedPercentage: null,
      color: input.color,
    };
    this.db.auction.lots.push(lot);
    this.db.auction.updatedAt = new Date().toISOString();
    this.saveSoon();
    return lot;
  }

  createAuctionLotFromDonation(donationId: string): AuctionLot | undefined {
    const donation = this.getDonation(donationId);
    if (!donation || !this.db.auction.donationIds.includes(donationId)) return undefined;
    const assigned = this.db.auction.contributions.find((item) => item.donationId === donationId);
    if (assigned) return this.db.auction.lots.find((lot) => lot.id === assigned.lotId);
    const title = donation.message.trim() || donation.donorName || 'Лот';
    const lot = this.createAuctionLot({ title, amount: 0 });
    this.assignAuctionDonation(lot.id, donationId);
    return lot;
  }

  setAuctionLotTotal(id: string, total: number): AuctionLot | undefined {
    const lot = this.db.auction.lots.find((item) => item.id === id);
    if (!lot || !Number.isFinite(total)) return undefined;
    const donations = this.db.auction.contributions
      .filter((item) => item.lotId === id)
      .reduce((sum, item) => sum + item.amount, 0);
    lot.amount = Math.max(0, Math.round((total - donations) * 100) / 100);
    this.db.auction.updatedAt = new Date().toISOString();
    this.saveSoon();
    return lot;
  }

  updateAuctionLot(
    id: string,
    patch: {
      title?: string;
      description?: string;
      status?: AuctionLotStatus;
      amount?: number;
      favorite?: boolean;
      lockedPercentage?: number | null;
      color?: string;
    },
  ): AuctionLot | undefined {
    const lot = this.db.auction.lots.find((item) => item.id === id);
    if (!lot) return undefined;
    if (typeof patch.title === 'string') lot.title = patch.title;
    if (typeof patch.description === 'string') lot.description = patch.description;
    if (patch.status === 'active' || patch.status === 'closed') lot.status = patch.status;
    if (typeof patch.amount === 'number' && Number.isFinite(patch.amount)) {
      lot.amount = Math.max(0, Math.round(patch.amount * 100) / 100);
    }
    if (typeof patch.favorite === 'boolean') lot.favorite = patch.favorite;
    if (patch.lockedPercentage === null || typeof patch.lockedPercentage === 'number') {
      lot.lockedPercentage = patch.lockedPercentage;
    }
    if (typeof patch.color === 'string') lot.color = patch.color;
    this.db.auction.updatedAt = new Date().toISOString();
    this.saveSoon();
    return lot;
  }

  addAuctionLotAmount(id: string, amount: number): AuctionLot | undefined {
    const lot = this.db.auction.lots.find((item) => item.id === id);
    if (!lot || !Number.isFinite(amount)) return undefined;
    lot.amount = Math.max(0, Math.round(((Number(lot.amount) || 0) + amount) * 100) / 100);
    this.db.auction.updatedAt = new Date().toISOString();
    this.saveSoon();
    return lot;
  }

  deleteAuctionLot(id: string): boolean {
    const before = this.db.auction.lots.length;
    this.db.auction.lots = this.db.auction.lots.filter((lot) => lot.id !== id);
    this.db.auction.contributions = this.db.auction.contributions.filter((item) => item.lotId !== id);
    const removed = this.db.auction.lots.length !== before;
    if (removed) {
      this.db.auction.updatedAt = new Date().toISOString();
      this.saveSoon();
    }
    return removed;
  }

  private extendAuctionTimer(): void {
    const timer = this.db.auction.timer;
    if (!timer.running || !timer.autoExtend) return;
    const current = this.auctionTimerView().remaining;
    const next = current + Math.max(0, timer.extendSeconds);
    timer.remaining = next;
    timer.endsAt = new Date(Date.now() + next * 1000).toISOString();
  }

  private cleanupAuctionLot(lotId: string): void {
    const lot = this.db.auction.lots.find((item) => item.id === lotId);
    if (!lot) return;
    const count = this.db.auction.contributions.filter((item) => item.lotId === lotId).length;
    if (count === 0 && (Number(lot.amount) || 0) === 0) {
      this.db.auction.lots = this.db.auction.lots.filter((item) => item.id !== lotId);
    }
  }

  assignAuctionDonation(lotId: string, donationId: string): AuctionContribution | undefined {
    const lot = this.db.auction.lots.find((item) => item.id === lotId);
    const donation = this.getDonation(donationId);
    if (!lot || lot.status !== 'active' || !donation) return undefined;
    if (!this.db.auction.donationIds.includes(donationId)) return undefined;

    const existing = this.db.auction.contributions.find((item) => item.donationId === donationId);
    if (existing) {
      if (existing.lotId !== lotId) {
        const previousLotId = existing.lotId;
        existing.lotId = lotId;
        existing.amount = donation.amountBase;
        this.cleanupAuctionLot(previousLotId);
      }
      this.extendAuctionTimer();
      this.db.auction.updatedAt = new Date().toISOString();
      this.saveSoon();
      return existing;
    }

    const contribution: AuctionContribution = {
      id: randomUUID(),
      lotId,
      donationId,
      amount: donation.amountBase,
      createdAt: new Date().toISOString(),
    };
    this.db.auction.contributions.push(contribution);
    this.extendAuctionTimer();
    this.db.auction.updatedAt = new Date().toISOString();
    this.saveSoon();
    return contribution;
  }

  removeAuctionContribution(lotId: string, donationId: string): boolean {
    const before = this.db.auction.contributions.length;
    this.db.auction.contributions = this.db.auction.contributions.filter(
      (item) => !(item.lotId === lotId && item.donationId === donationId),
    );
    const removed = this.db.auction.contributions.length !== before;
    if (removed) {
      this.cleanupAuctionLot(lotId);
      this.db.auction.updatedAt = new Date().toISOString();
      this.saveSoon();
    }
    return removed;
  }

  finishAuction(method: 'direct' | 'wheel', winnerLotId?: string): AuctionHistoryEntry {
    const { lots, total } = this.auctionLotViews();
    const winnerLot =
      lots.find((lot) => lot.id === winnerLotId) ??
      [...lots].sort((a, b) => b.total - a.total)[0] ??
      null;
    const winner: AuctionWinner | null = winnerLot
      ? {
          lotId: winnerLot.id,
          title: winnerLot.title,
          amount: winnerLot.total,
          chance: winnerLot.chance,
          contributors: winnerLot.contributors,
        }
      : null;
    const donationCount = this.db.auction.contributions.length;
    const participants = new Set(
      lots.flatMap((lot) => lot.contributors.map((contributor) => contributor.name)),
    ).size;
    const entry: AuctionHistoryEntry = {
      id: randomUUID(),
      name: this.db.auction.name,
      number: this.db.auction.number,
      startedAt: this.db.auction.startedAt,
      endedAt: new Date().toISOString(),
      method,
      total,
      lotCount: lots.length,
      donationCount,
      participantCount: participants,
      winner,
      lots,
    };
    this.db.auctionHistory.unshift(entry);
    this.db.auction = {
      ...defaultAuction(),
      name: this.db.auction.name,
      number: this.db.auction.number + 1,
    };
    this.saveSoon();
    return entry;
  }

  startNewAuction(name?: string): AuctionState {
    this.db.auction = {
      ...defaultAuction(),
      name: name?.trim() || 'Аукцион',
      number: this.db.auction.number + 1,
    };
    this.saveSoon();
    return this.getAuction();
  }

  listAuctionHistory(): AuctionHistoryEntry[] {
    return this.db.auctionHistory.map((entry) => structuredClone(entry));
  }

  listPresets(widgetType?: string): DesignPreset[] {
    const items = widgetType
      ? this.db.presets.filter((preset) => preset.widgetType === widgetType)
      : this.db.presets;
    return items.map((preset) => structuredClone(preset));
  }

  createPreset(input: { name: string; widgetType: string; config: DesignPreset['config'] }): DesignPreset {
    const preset: DesignPreset = {
      id: randomUUID(),
      name: input.name.trim().slice(0, 64) || 'Пресет',
      widgetType: input.widgetType,
      config: structuredClone(input.config),
      createdAt: new Date().toISOString(),
    };
    this.db.presets.unshift(preset);
    this.saveSoon();
    return structuredClone(preset);
  }

  deletePreset(id: string): boolean {
    const before = this.db.presets.length;
    this.db.presets = this.db.presets.filter((preset) => preset.id !== id);
    const removed = this.db.presets.length !== before;
    if (removed) this.saveSoon();
    return removed;
  }

  deleteAuctionHistory(id: string): boolean {
    const before = this.db.auctionHistory.length;
    this.db.auctionHistory = this.db.auctionHistory.filter((entry) => entry.id !== id);
    const removed = this.db.auctionHistory.length !== before;
    if (removed) this.saveSoon();
    return removed;
  }

  restoreAuctionHistory(id: string): AuctionState | undefined {
    const entry = this.db.auctionHistory.find((item) => item.id === id);
    if (!entry) return undefined;
    this.db.auction = {
      ...defaultAuction(),
      name: `${entry.name} · копия`,
      number: this.db.auction.number + 1,
      lots: entry.lots.map((lot) => ({
        id: randomUUID(),
        title: lot.title,
        description: lot.description,
        status: 'active',
        createdAt: new Date().toISOString(),
        amount: lot.total,
        favorite: false,
        lockedPercentage: null,
        color: lot.color,
      })),
    };
    this.saveSoon();
    return this.getAuction();
  }

  getSettings(): AppSettings {
    return structuredClone(this.db.settings);
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const themePatch: Partial<AppSettings['theme']> = patch.theme ?? {};
    const customPatch: Partial<AppSettings['theme']['custom']> = themePatch.custom ?? {};
    const color = (value: string | undefined, fallback: string) =>
      typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
    const customTheme = {
      background: color(customPatch.background, this.db.settings.theme.custom.background),
      surface: color(customPatch.surface, this.db.settings.theme.custom.surface),
      accent: color(customPatch.accent, this.db.settings.theme.custom.accent),
      text: color(customPatch.text, this.db.settings.theme.custom.text),
    };
    const requestedPreset = themePatch.preset;
    const themePreset = [
      'graphite',
      'paper',
      'ocean',
      'forest',
      'custom',
      'system',
    ].includes(requestedPreset ?? '')
      ? requestedPreset!
      : this.db.settings.theme.preset;
    this.db.settings = {
      ...this.db.settings,
      ...patch,
      theme: {
        ...this.db.settings.theme,
        ...themePatch,
        preset: themePreset,
        custom: customTheme,
      },
      auction: { ...this.db.settings.auction, ...(patch.auction ?? {}) },
    };
    this.saveSoon();
    return this.getSettings();
  }

  addEvent(widgetId: string, type: string, payload: unknown, widgetName?: string): void {
    this.db.events.push({
      id: randomUUID(),
      widgetId,
      widgetName: widgetName ?? this.getWidget(widgetId)?.name ?? 'Удалённый виджет',
      type,
      payload,
      createdAt: new Date().toISOString(),
    });
    if (this.db.events.length > 20_000) {
      this.db.events = this.db.events.slice(-10_000);
    }
    this.saveSoon();
  }

  listEvents(widgetId: string, limit = 50): StoredEvent[] {
    return this.db.events
      .filter((event) => event.widgetId === widgetId)
      .slice(-Math.min(200, Math.max(1, limit)))
      .reverse();
  }

  listSystemEvents(limit = 100): StoredEvent[] {
    return this.db.events
      .filter((event) => event.type === 'system')
      .slice(-Math.min(500, Math.max(1, limit)))
      .reverse();
  }
}
