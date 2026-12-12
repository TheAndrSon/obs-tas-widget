import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  getPath,
  type AppSettings,
  type AuctionState,
  type DesignPreset,
  type DonationFilters,
  type WidgetManifest,
  type WidgetRecord,
} from '@obs-widgets/core';
import { BASE_URL, LOCAL_USER_ID, MEDIA_DIR, PUBLIC_DIR } from './config.js';
import type { RealtimeHub } from './realtime.js';
import { DonateTimerRuntime } from './runtime/donateTimer.js';
import type { RuntimeRegistry } from './runtime/registry.js';
import type { JsonStore } from './store.js';

type Deps = {
  store: JsonStore;
  manifests: Map<string, WidgetManifest>;
  runtimes: RuntimeRegistry;
  hub: RealtimeHub;
};

function numberParam(value: unknown): number | undefined {
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

type MediaAsset = {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  kind: 'image' | 'video';
  size: number;
};

const IMAGE_TYPES = {
  'image/png': {
    ext: 'png',
    kind: 'image',
    matches: (data: Buffer) =>
      data.length >= 24 &&
      data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      data.toString('ascii', 12, 16) === 'IHDR',
  },
  'image/jpeg': {
    ext: 'jpg',
    kind: 'image',
    matches: (data: Buffer) =>
      data.length >= 4 &&
      data[0] === 0xff &&
      data[1] === 0xd8 &&
      data[2] === 0xff &&
      data[data.length - 2] === 0xff &&
      data[data.length - 1] === 0xd9,
  },
  'image/webp': {
    ext: 'webp',
    kind: 'image',
    matches: (data: Buffer) =>
      data.length >= 16 &&
      data.toString('ascii', 0, 4) === 'RIFF' &&
      data.toString('ascii', 8, 12) === 'WEBP',
  },
  'image/gif': {
    ext: 'gif',
    kind: 'image',
    matches: (data: Buffer) =>
      data.length >= 14 &&
      ['GIF87a', 'GIF89a'].includes(data.toString('ascii', 0, 6)) &&
      data[data.length - 1] === 0x3b,
  },
  'video/mp4': {
    ext: 'mp4',
    kind: 'video',
    matches: (data: Buffer) => data.length >= 12 && data.toString('ascii', 4, 8) === 'ftyp',
  },
  'video/quicktime': {
    ext: 'mov',
    kind: 'video',
    matches: (data: Buffer) => data.length >= 12 && data.toString('ascii', 4, 8) === 'ftyp',
  },
  'video/webm': {
    ext: 'webm',
    kind: 'video',
    matches: (data: Buffer) =>
      data.length >= 4 &&
      data[0] === 0x1a &&
      data[1] === 0x45 &&
      data[2] === 0xdf &&
      data[3] === 0xa3,
  },
} as const;

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const MEDIA_FILE_PATTERN = /^([a-f0-9-]{36})--([\p{L}\p{N}_-]{1,48})\.(png|jpg|webp|gif|mp4|webm|mov)$/iu;

function mediaRecord(fileName: string, size: number): MediaAsset | null {
  const match = MEDIA_FILE_PATTERN.exec(fileName);
  if (!match) return null;
  const [, id, slug, ext] = match;
  const mimeType =
    ext === 'jpg'
      ? 'image/jpeg'
      : ext === 'mov'
        ? 'video/quicktime'
        : ext === 'mp4' || ext === 'webm'
          ? `video/${ext}`
          : `image/${ext}`;
  return {
    id: id!,
    name: slug!.replace(/[-_]+/g, ' '),
    url: `${BASE_URL}/media/${encodeURIComponent(fileName)}`,
    mimeType,
    kind: mimeType.startsWith('video/') ? 'video' : 'image',
    size,
  };
}

async function listMediaAssets(): Promise<MediaAsset[]> {
  await mkdir(MEDIA_DIR, { recursive: true });
  const entries = await readdir(MEDIA_DIR, { withFileTypes: true });
  const assets = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && MEDIA_FILE_PATTERN.test(entry.name))
      .map(async (entry) => {
        const info = await stat(path.join(MEDIA_DIR, entry.name));
        return mediaRecord(entry.name, info.size);
      }),
  );
  return assets.filter((asset): asset is MediaAsset => asset !== null).sort((a, b) => a.name.localeCompare(b.name));
}

function widgetView(widget: WidgetRecord, deps: Deps) {
  const runtime = deps.runtimes.get(widget.id);
  return {
    id: widget.id,
    type: widget.type,
    name: widget.name,
    enabled: widget.enabled,
    publicToken: widget.publicToken,
    url: `${BASE_URL}/w/${widget.publicToken}`,
    createdAt: widget.createdAt,
    updatedAt: widget.updatedAt,
    state: runtime?.publicState() ?? null,
  };
}

export async function registerRoutes(app: FastifyInstance, deps: Deps): Promise<void> {
  const { store, manifests, runtimes, hub } = deps;

  app.get('/api/health', async () => ({ ok: true, ts: new Date().toISOString() }));

  app.get('/api/media', async () => listMediaAssets());

  app.post(
    '/api/media',
    { bodyLimit: 36 * 1024 * 1024 },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const body = (request.body ?? {}) as { name?: string; mimeType?: string; dataBase64?: string };
      const mediaType = body.mimeType && Object.hasOwn(IMAGE_TYPES, body.mimeType)
        ? IMAGE_TYPES[body.mimeType as keyof typeof IMAGE_TYPES]
        : undefined;
      if (!mediaType || typeof body.dataBase64 !== 'string' || body.dataBase64.length > 34_000_000) {
        return reply.code(400).send({
          ok: false,
          error: { code: 'VALIDATION', message: 'Поддерживаются PNG, JPEG, WebP, GIF, MP4, WebM и MOV. Видео — до 25 МБ, изображения — до 8 МБ.' },
        });
      }

      const encoded = body.dataBase64.replace(/^data:[^;]+;base64,/, '');
      if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
        return reply.code(400).send({
          ok: false,
          error: { code: 'VALIDATION', message: 'Файл имеет неверный формат.' },
        });
      }
      const content = Buffer.from(encoded, 'base64');
      const limit = mediaType.kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
      if (content.length === 0 || content.length > limit || !mediaType.matches(content)) {
        return reply.code(400).send({
          ok: false,
          error: {
            code: 'VALIDATION',
            message:
              mediaType.kind === 'video'
                ? 'Видео не прошло проверку или превышает 25 МБ.'
                : 'Изображение не прошло проверку или превышает 8 МБ.',
          },
        });
      }

      const rawName = typeof body.name === 'string' ? body.name : mediaType.kind;
      const slug =
        path
          .basename(rawName, path.extname(rawName))
          .normalize('NFC')
          .replace(/[^\p{L}\p{N}_-]+/gu, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 48) || mediaType.kind;
      const id = randomUUID();
      const fileName = `${id}--${slug}.${mediaType.ext}`;
      await mkdir(MEDIA_DIR, { recursive: true });
      await writeFile(path.join(MEDIA_DIR, fileName), content, { flag: 'wx' });
      return reply.code(201).send(mediaRecord(fileName, content.length));
    },
  );

  app.delete('/api/media/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    if (!/^[a-f0-9-]{36}$/i.test(id)) {
      return reply.code(400).send({ ok: false, error: { code: 'VALIDATION', message: 'Некорректный ID изображения.' } });
    }
    const assets = await listMediaAssets();
    const asset = assets.find((item) => item.id === id);
    if (!asset) {
      return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Изображение не найдено.' } });
    }
    const fileName = decodeURIComponent(new URL(asset.url).pathname.split('/').pop() ?? '');
    const references = [`/media/${fileName}`, `/media/${encodeURIComponent(fileName)}`];
    const usedByWidget = store
      .listWidgets(LOCAL_USER_ID)
      .some((widget) => references.some((reference) => JSON.stringify(widget.config).includes(reference)));
    const usedBySettings = references.some((reference) => JSON.stringify(store.getSettings()).includes(reference));
    if (usedByWidget || usedBySettings) {
      return reply.code(409).send({
        ok: false,
        error: { code: 'IN_USE', message: 'Сначала уберите изображение из настроек виджетов.' },
      });
    }
    await unlink(path.join(MEDIA_DIR, fileName));
    return { ok: true };
  });

  app.get('/api/me', async () => ({
    id: LOCAL_USER_ID,
    displayName: 'Локальный',
    role: 'admin',
    plan: 'invite',
    mode: 'local',
    baseUrl: BASE_URL,
  }));

  app.get('/api/catalog', async () => [...manifests.values()]);

  app.get('/api/widgets', async () =>
    store.listWidgets(LOCAL_USER_ID).map((widget) => widgetView(widget, deps)),
  );

  app.post('/api/widgets', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = (request.body ?? {}) as { type?: string; name?: string };
    const type = body.type;
    if (!type || !manifests.has(type)) {
      return reply.code(400).send({ ok: false, error: { code: 'VALIDATION', message: 'Неизвестный тип виджета' } });
    }
    const manifest = manifests.get(type)!;
    const config = defaultsConfig(manifest);
    const needsTimer = type === 'price-tag';
    if (needsTimer) {
      const timer = store
        .listWidgets(LOCAL_USER_ID)
        .find((widget) => widget.type === 'donate-timer');
      if (!timer) {
        return reply.code(400).send({
          ok: false,
          error: { code: 'VALIDATION', message: 'Сначала добавьте таймер, потом этот виджет' },
        });
      }
      const source = (config.source as Record<string, unknown> | undefined) ?? {};
      source.widgetId = timer.id;
      config.source = source;
    }

    if (type === 'prize-bar' || type === 'queue') {
      const roulette = store
        .listWidgets(LOCAL_USER_ID)
        .find((widget) => widget.type === 'roulette');
      if (roulette) {
        config.roulette = { widgetId: roulette.id };
      }
    }

    const widget = store.createWidget({
      userId: LOCAL_USER_ID,
      type,
      name: body.name?.trim() || manifest.name,
      config,
      state: initialState(config),
    });
    runtimes.ensure(widget);
    store.addEvent(widget.id, 'system', {
      action: 'create',
      message: `Создан виджет «${widget.name}»`,
    });
    await store.persist();
    return reply.code(201).send(widgetView(widget, deps));
  });

  app.get('/api/widgets/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const widget = store.getWidget(id);
    if (!widget) return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Виджет не найден' } });
    const runtime = runtimes.ensure(widget);
    return {
      ...widgetView(widget, deps),
      manifest: manifests.get(widget.type),
      config: runtime?.safeConfig() ?? widget.config,
    };
  });

  app.patch('/api/widgets/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const widget = store.getWidget(id);
    if (!widget) return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Виджет не найден' } });
    const body = (request.body ?? {}) as {
      name?: string;
      enabled?: boolean;
      config?: Record<string, unknown>;
    };
    if (typeof body.name === 'string' && body.name.trim()) {
      const nextName = body.name.trim();
      if (nextName !== widget.name) {
        store.addEvent(id, 'system', {
          action: 'rename',
          message: `Название изменено: «${widget.name}» → «${nextName}»`,
        });
      }
      store.updateWidget(id, { name: nextName });
    }
    if (typeof body.enabled === 'boolean') {
      store.updateWidget(id, { enabled: body.enabled });
    }
    if (body.config && typeof body.config === 'object') {
      const runtime = runtimes.ensure(widget);
      if (runtime) {
        const state = await runtime.updateConfig(body.config);
        return { ...widgetView(store.getWidget(id)!, deps), state };
      }
      store.updateWidget(id, { config: body.config });
    }
    return widgetView(store.getWidget(id)!, deps);
  });

  app.delete('/api/widgets/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const widget = store.getWidget(id);
    if (!widget) {
      return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Виджет не найден' } });
    }
    store.addEvent(id, 'system', {
      action: 'delete',
      message: `Виджет «${widget.name}» удалён`,
    });
    runtimes.remove(id);
    store.deleteWidget(id);
    await store.persist();
    return { ok: true };
  });

  app.post('/api/widgets/:id/rotate-token', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const widget = store.updateWidget(id, { publicToken: randomBytes(32).toString('base64url') });
    if (!widget) return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Виджет не найден' } });
    await store.persist();
    return widgetView(widget, deps);
  });

  app.post('/api/widgets/:id/actions/:action', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id, action } = request.params as { id: string; action: string };
    const widget = store.getWidget(id);
    if (!widget) return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Виджет не найден' } });
    const runtime = runtimes.ensure(widget);
    if (!runtime) return reply.code(409).send({ ok: false, error: { code: 'CONFLICT', message: 'Виджет не поддерживается' } });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const result = await runtime.applyAction(action, body);
    return reply.code(result.ok ? 200 : 400).send(result);
  });

  app.get('/api/widgets/:id/donations', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    if (!store.getWidget(id)) {
      return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Виджет не найден' } });
    }
    const query = request.query as Record<string, string | undefined>;
    const filters: DonationFilters = {
      q: query.q,
      from: query.from,
      to: query.to,
      period: query.period as DonationFilters['period'],
      weekday: numberParam(query.weekday),
      month: numberParam(query.month),
      min: numberParam(query.min),
      max: numberParam(query.max),
      sort: query.sort as DonationFilters['sort'],
      limit: numberParam(query.limit),
      offset: numberParam(query.offset),
    };
    return store.listDonations(id, filters);
  });

  app.post('/api/widgets/:id/donations/:donationId/replay', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id, donationId } = request.params as { id: string; donationId: string };
    const widget = store.getWidget(id);
    if (!widget) return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Виджет не найден' } });
    const runtime = runtimes.ensure(widget);
    if (!runtime) return reply.code(409).send({ ok: false, error: { code: 'CONFLICT', message: 'Виджет не поддерживается' } });
    const result = await runtime.applyAction('replay-donation', { donationId });
    return reply.code(result.ok ? 200 : 404).send(result);
  });

  app.get('/api/widgets/:id/events', async (request: FastifyRequest) => {
    const { id } = request.params as { id: string };
    const query = request.query as { limit?: string };
    return store.listEvents(id, numberParam(query.limit) ?? 50);
  });

  app.get('/api/widgets/:id/queue', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const widget = store.getWidget(id);
    if (!widget) return reply.code(404).send({ ok: false });
    const rouletteId = String(getPath(widget.config, 'roulette.widgetId') ?? '');
    return { items: rouletteId ? store.listQueueItems(rouletteId) : [] };
  });

  app.delete('/api/widgets/:id/queue/:itemId', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id, itemId } = request.params as { id: string; itemId: string };
    const widget = store.getWidget(id);
    if (!widget) return reply.code(404).send({ ok: false });
    const rouletteId = String(getPath(widget.config, 'roulette.widgetId') ?? '');
    const item = rouletteId
      ? store.listQueueItems(rouletteId).find((entry) => entry.id === itemId)
      : undefined;
    if (!item) {
      return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Задание не найдено' } });
    }
    store.deleteQueueItem(itemId);
    await store.persist();
    return { ok: true };
  });

  app.get('/api/history/donations', async (request: FastifyRequest) => {
    const query = request.query as Record<string, string | undefined>;
    return store.listAllDonations({
      q: query.q,
      from: query.from,
      to: query.to,
      period: query.period as DonationFilters['period'],
      weekday: numberParam(query.weekday),
      month: numberParam(query.month),
      min: numberParam(query.min),
      max: numberParam(query.max),
      provider: query.provider,
      widgetId: query.widgetId,
      sort: query.sort as DonationFilters['sort'],
      limit: numberParam(query.limit),
      offset: numberParam(query.offset),
    });
  });

  app.get('/api/history/system', async (request: FastifyRequest) => {
    const query = request.query as { limit?: string };
    return store.listSystemEvents(numberParam(query.limit) ?? 100);
  });

  app.get('/api/history/stats', async (request: FastifyRequest) => {
    const query = request.query as Record<string, string | undefined>;
    const period =
      query.period === 'month' || query.period === 'year' ? query.period : 'week';
    return store.donationStats(period, {
      provider: query.provider,
      widgetId: query.widgetId,
    });
  });

  app.get('/api/auction', async () => store.getAuction());

  app.patch('/api/auction', async (request: FastifyRequest) => {
    const body = (request.body ?? {}) as {
      active?: boolean;
      name?: string;
      rules?: Partial<AuctionState['rules']>;
    };
    if (typeof body.active === 'boolean') store.setAuctionActive(body.active);
    if (typeof body.name === 'string') store.setAuctionName(body.name);
    if (body.rules && typeof body.rules === 'object') store.updateAuctionRules(body.rules);
    return store.getAuction();
  });

  app.post('/api/auction/timer', async (request: FastifyRequest) => {
    const body = (request.body ?? {}) as {
      action?: 'start' | 'pause' | 'reset' | 'set' | 'add' | 'config';
      seconds?: number;
      duration?: number;
      autoExtend?: boolean;
      extendSeconds?: number;
    };
    const action = body.action ?? 'pause';
    store.auctionTimerAction(action, body);
    return store.getAuction();
  });

  app.get('/api/auction/history', async () => store.listAuctionHistory());

  app.delete('/api/auction/history/:id', async (request: FastifyRequest) => {
    const { id } = request.params as { id: string };
    store.deleteAuctionHistory(id);
    return store.listAuctionHistory();
  });

  app.post('/api/auction/history/:id/restore', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const state = store.restoreAuctionHistory(id);
    if (!state) return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Аукцион не найден' } });
    return state;
  });

  app.post('/api/auction/finish', async (request: FastifyRequest) => {
    const body = (request.body ?? {}) as { method?: 'direct' | 'wheel'; winnerLotId?: string };
    const method = body.method === 'wheel' ? 'wheel' : 'direct';
    store.finishAuction(method, body.winnerLotId);
    await store.persist();
    return store.getAuction();
  });

  app.post('/api/auction/new', async (request: FastifyRequest) => {
    const body = (request.body ?? {}) as { name?: string };
    store.startNewAuction(body.name);
    await store.persist();
    return store.getAuction();
  });

  app.get('/api/settings', async () => store.getSettings());

  app.get('/api/presets', async (request: FastifyRequest) => {
    const query = request.query as { type?: string };
    return store.listPresets(query.type);
  });

  app.post('/api/presets', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = (request.body ?? {}) as {
      name?: string;
      widgetType?: string;
      config?: Record<string, unknown>;
    };
    const widgetType = body.widgetType?.trim() ?? '';
    if (!widgetType || !manifests.has(widgetType)) {
      return reply.code(400).send({ ok: false, error: { code: 'VALIDATION', message: 'Неизвестный тип виджета' } });
    }
    if (!body.config || typeof body.config !== 'object' || Array.isArray(body.config)) {
      return reply.code(400).send({ ok: false, error: { code: 'VALIDATION', message: 'Некорректный пресет' } });
    }
    const preset = store.createPreset({
      name: body.name ?? 'Пресет',
      widgetType,
      config: body.config as DesignPreset['config'],
    });
    await store.persist();
    return reply.code(201).send(preset);
  });

  app.delete('/api/presets/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    if (!store.deletePreset(id)) {
      return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Пресет не найден' } });
    }
    await store.persist();
    return { ok: true };
  });

  app.patch('/api/settings', async (request: FastifyRequest) => {
    const body = (request.body ?? {}) as Partial<AppSettings>;
    return store.updateSettings(body);
  });

  app.post('/api/auction/lots', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = (request.body ?? {}) as { title?: string; description?: string; amount?: number; color?: string };
    const title = body.title?.trim();
    if (!title) {
      return reply.code(400).send({ ok: false, error: { code: 'VALIDATION', message: 'Укажите название лота' } });
    }
    store.createAuctionLot({
      title,
      description: body.description?.trim() ?? '',
      amount: Number(body.amount) || 0,
      color: typeof body.color === 'string' ? body.color : undefined,
    });
    return reply.code(201).send(store.getAuction());
  });

  app.post('/api/auction/lots/from-donation', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = (request.body ?? {}) as { donationId?: string };
    if (!body.donationId) {
      return reply.code(400).send({ ok: false, error: { code: 'VALIDATION', message: 'Укажите донат' } });
    }
    const lot = store.createAuctionLotFromDonation(body.donationId);
    if (!lot) return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Донат не найден' } });
    await store.persist();
    return reply.code(201).send(store.getAuction());
  });

  app.patch('/api/auction/lots/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const body = (request.body ?? {}) as Record<string, unknown>;
    if (typeof body.title === 'string' && !body.title.trim()) {
      return reply.code(400).send({ ok: false, error: { code: 'VALIDATION', message: 'Название лота не может быть пустым' } });
    }
    const lot = store.updateAuctionLot(id, {
      title: typeof body.title === 'string' ? body.title.trim() : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      status: body.status === 'active' || body.status === 'closed' ? body.status : undefined,
      amount: typeof body.amount === 'number' ? body.amount : undefined,
      favorite: typeof body.favorite === 'boolean' ? body.favorite : undefined,
      lockedPercentage:
        body.lockedPercentage === null || typeof body.lockedPercentage === 'number'
          ? (body.lockedPercentage as number | null)
          : undefined,
      color: typeof body.color === 'string' ? body.color : undefined,
    });
    if (!lot) return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Лот не найден' } });
    return store.getAuction();
  });

  app.post('/api/auction/lots/:id/amount', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const body = (request.body ?? {}) as { amount?: number; mode?: 'add' | 'set' | 'total' };
    const amount = Number(body.amount);
    if (!Number.isFinite(amount)) {
      return reply.code(400).send({ ok: false, error: { code: 'VALIDATION', message: 'Укажите сумму' } });
    }
    if (body.mode === 'set') {
      const lot = store.updateAuctionLot(id, { amount });
      if (!lot) return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Лот не найден' } });
    } else if (body.mode === 'total') {
      const lot = store.setAuctionLotTotal(id, amount);
      if (!lot) return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Лот не найден' } });
    } else {
      const lot = store.addAuctionLotAmount(id, amount);
      if (!lot) return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Лот не найден' } });
    }
    return store.getAuction();
  });

  app.delete('/api/auction/lots/:id', async (request: FastifyRequest) => {
    const { id } = request.params as { id: string };
    store.deleteAuctionLot(id);
    return store.getAuction();
  });

  app.post('/api/auction/lots/:id/donations', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const body = (request.body ?? {}) as { donationId?: string };
    if (!body.donationId) {
      return reply.code(400).send({ ok: false, error: { code: 'VALIDATION', message: 'Укажите донат' } });
    }
    const contribution = store.assignAuctionDonation(id, body.donationId);
    if (!contribution) {
      return reply
        .code(404)
        .send({ ok: false, error: { code: 'NOT_FOUND', message: 'Лот закрыт, не найден или донат не найден' } });
    }
    await store.persist();
    return store.getAuction();
  });

  app.delete('/api/auction/lots/:id/donations/:donationId', async (request: FastifyRequest) => {
    const { id, donationId } = request.params as { id: string; donationId: string };
    store.removeAuctionContribution(id, donationId);
    await store.persist();
    return store.getAuction();
  });

  // ------------------------------------------------------------- widget public

  app.get('/preview/:type', async (request: FastifyRequest, reply: FastifyReply) => {
    const { type } = request.params as { type: string };
    if (!manifests.has(type)) return reply.code(404).type('text/plain').send('Виджет не найден');
    try {
      const html = await readFile(path.join(PUBLIC_DIR, 'widgets', type, 'index.html'), 'utf8');
      return reply.type('text/html').send(html);
    } catch {
      return reply
        .code(503)
        .type('text/plain')
        .send('Виджет ещё не собран. Запустите npm run build:widgets.');
    }
  });

  app.get('/w/:token', async (request: FastifyRequest, reply: FastifyReply) => {
    const { token } = request.params as { token: string };
    const widget = store.findWidgetByToken(token);
    if (!widget) return reply.code(404).type('text/plain').send('Виджет не найден');
    try {
      const html = await readFile(path.join(PUBLIC_DIR, 'widgets', widget.type, 'index.html'), 'utf8');
      return reply.type('text/html').send(html);
    } catch {
      return reply
        .code(503)
        .type('text/plain')
        .send('Виджет ещё не собран. Запустите npm run build:widgets или npm run dev.');
    }
  });

  app.get('/w/:token/config', async (request: FastifyRequest, reply: FastifyReply) => {
    const { token } = request.params as { token: string };
    const widget = store.findWidgetByToken(token);
    if (!widget) return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Виджет не найден' } });
    const runtime = runtimes.ensure(widget);
    return {
      manifest: manifests.get(widget.type),
      config: runtime?.safeConfig() ?? widget.config,
      state: runtime?.publicState() ?? null,
    };
  });

  app.get('/w/:token/ws', { websocket: true }, (socket, request) => {
    const { token } = request.params as { token: string };
    const widget = store.findWidgetByToken(token);
    if (!widget) {
      socket.close(1008, 'not found');
      return;
    }
    const runtime = runtimes.ensure(widget);
    if (!runtime) {
      socket.close(1011, 'unsupported');
      return;
    }
    hub.add(widget.id, socket);
    hub.send(socket, 'hello', {
      manifest: runtime.manifestInfo,
      config: runtime.safeConfig(),
      state: runtime.publicState(),
    });

    socket.on('message', (raw) => {
      try {
        const message = JSON.parse(raw.toString()) as { type?: string };
        if (message.type === 'ping') hub.send(socket, 'pong', {});
      } catch {
        // игнорируем мусор
      }
    });
    socket.on('close', () => hub.remove(widget.id, socket));
  });

  // ------------------------------------------------------------- generic webhook

  app.post('/webhook/:secret', async (request: FastifyRequest, reply: FastifyReply) => {
    const { secret } = request.params as { secret: string };
    const widget = store
      .listWidgets(LOCAL_USER_ID)
      .find((item) => getPath(item.config, 'sources.webhookSecret') === secret);
    if (!widget) return reply.code(403).send({ ok: false, error: { code: 'FORBIDDEN', message: 'Неверный секрет' } });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const amount = Number(body.amount ?? body.sum ?? body.price ?? 0);
    const externalId = String(body.id ?? body.donation_id ?? `wh-${Date.now()}-${randomBytes(4).toString('hex')}`);
    const runtime = runtimes.ensure(widget);
    if (!(runtime instanceof DonateTimerRuntime)) return reply.code(409).send({ ok: false });

    const result = await runtime.applyDonation({
      provider: 'webhook',
      externalId,
      name: String(body.name ?? body.username ?? 'Аноним'),
      amount,
      currency: String(body.currency ?? 'RUB'),
      message: String(body.message ?? body.comment ?? ''),
    });
    return reply.code(result.ok ? 200 : 400).send(result);
  });
}

export function defaultsConfig(manifest: WidgetManifest): Record<string, unknown> {
  const config: Record<string, unknown> = {};
  for (const field of manifest.settings) {
    setPathLocal(config, field.key, structuredClone(field.default));
  }
  if (manifest.id === 'donate-timer') {
    const sources = (config.sources as Record<string, unknown> | undefined) ?? {};
    sources.webhookSecret = randomBytes(16).toString('hex');
    config.sources = sources;
  }
  return config;
}

export function initialState(config: Record<string, unknown>): Record<string, unknown> {
  const timer = config.timer as { initialSeconds?: number } | undefined;
  const price = config.price as { base?: number } | undefined;
  return {
    remaining: timer?.initialSeconds ?? 3600,
    paused: true,
    currentPrice: price?.base ?? 50,
    goalRaised: 0,
    raised: 0,
    currency: 'RUB',
    lastRuleRuns: {},
    updatedAt: new Date().toISOString(),
  };
}

function setPathLocal(target: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.');
  let cursor = target;
  keys.forEach((key, index) => {
    if (index === keys.length - 1) {
      cursor[key] = value;
      return;
    }
    if (!cursor[key] || typeof cursor[key] !== 'object') cursor[key] = {};
    cursor = cursor[key] as Record<string, unknown>;
  });
}
