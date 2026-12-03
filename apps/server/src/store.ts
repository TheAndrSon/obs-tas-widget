import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Donation, DonationFilters, WidgetRecord } from '@obs-widgets/core';

type StoredEvent = {
  id: string;
  widgetId: string;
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
  events: StoredEvent[];
};

function defaultDb(): Database {
  return {
    version: 1,
    users: [{ id: 'local', displayName: 'Локальный', role: 'admin', plan: 'invite' }],
    widgets: [],
    integrations: [],
    donations: [],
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
      db.donations ??= [];
      db.events ??= [];
      db.integrations ??= [];
      db.users ??= defaultDb().users;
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
    this.db.donations = this.db.donations.filter((donation) => donation.widgetId !== id);
    this.db.events = this.db.events.filter((event) => event.widgetId !== id);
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

  listDonations(widgetId: string, filters: DonationFilters): { items: Donation[]; total: number } {
    let items = this.db.donations.filter((donation) => donation.widgetId === widgetId);

    const period = periodRange(filters.period);
    const from = filters.from ? new Date(filters.from).getTime() : period.from;
    const to = filters.to ? new Date(filters.to).getTime() : period.to;

    if (from !== undefined) {
      items = items.filter((donation) => new Date(donation.occurredAt).getTime() >= from);
    }
    if (to !== undefined) {
      items = items.filter((donation) => new Date(donation.occurredAt).getTime() <= to);
    }

    const query = filters.q?.trim().toLowerCase();
    if (query) {
      items = items.filter((donation) => donation.donorKey.includes(query));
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
    items = [...items].sort((a, b) => {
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

    const total = items.length;
    const offset = Math.max(0, filters.offset ?? 0);
    const limit = Math.min(200, Math.max(1, filters.limit ?? 50));
    return { items: items.slice(offset, offset + limit), total };
  }

  addEvent(widgetId: string, type: string, payload: unknown): void {
    this.db.events.push({
      id: randomUUID(),
      widgetId,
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
}
