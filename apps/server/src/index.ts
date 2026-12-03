import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import Fastify from 'fastify';
import { BASE_URL, DATA_DIR, HOST, LOCAL_USER_ID, PANEL_DIST, PORT, PUBLIC_DIR, WIDGETS_DIR } from './config.js';
import { loadManifests } from './manifests.js';
import { RealtimeHub } from './realtime.js';
import { RuntimeRegistry } from './runtime/registry.js';
import { defaultsConfig, initialState, registerRoutes } from './routes.js';
import { JsonStore } from './store.js';

await mkdir(PUBLIC_DIR, { recursive: true });

const store = await JsonStore.open(DATA_DIR);
const manifests = await loadManifests(WIDGETS_DIR);
const hub = new RealtimeHub();
const runtimes = new RuntimeRegistry(store, hub, manifests);

if (store.listWidgets(LOCAL_USER_ID).length === 0) {
  const manifest = manifests.get('donate-timer');
  if (manifest) {
    const config = defaultsConfig(manifest);
    const widget = store.createWidget({
      userId: LOCAL_USER_ID,
      type: manifest.id,
      name: manifest.name,
      config,
      state: initialState(config),
    });
    await store.persist();
    console.log(`[seed] создан виджет «${widget.name}» (${widget.type})`);
  }
}

for (const widget of store.listWidgets(LOCAL_USER_ID)) {
  runtimes.ensure(widget);
}

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? 'info',
  },
});

await app.register(fastifyWebsocket, {
  options: { maxPayload: 64 * 1024 },
});

await app.register(fastifyStatic, {
  root: PUBLIC_DIR,
  prefix: '/',
});

if (existsSync(path.join(PANEL_DIST, 'index.html'))) {
  await app.register(fastifyStatic, {
    root: PANEL_DIST,
    prefix: '/app/',
    decorateReply: false,
  });
  app.get('/', async (_request, reply) => reply.redirect('/app/'));
  app.get('/app', async (_request, reply) => reply.redirect('/app/'));
  app.setNotFoundHandler(async (request, reply) => {
    if (request.url.startsWith('/app/')) {
      const html = await readFile(path.join(PANEL_DIST, 'index.html'), 'utf8');
      return reply.type('text/html').send(html);
    }
    return reply.code(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Не найдено' } });
  });
} else {
  app.get('/', async (_request, reply) =>
    reply.type('text/html').send(
      '<html><body style="background:#0B0A0C;color:#F2EDE7;font-family:system-ui;padding:40px">' +
        '<h1>OBS Widgets</h1><p>Сервер работает. Панель в разработке: <a style="color:#A78BFA" href="' +
        BASE_URL +
        '/api/widgets">API</a></p><p>Соберите панель или запустите <code>npm run dev</code>.</p></body></html>',
    ),
  );
}

await registerRoutes(app, { store, manifests, runtimes, hub });

const shutdown = async (signal: string) => {
  app.log.info(`получен ${signal}, останавливаемся`);
  runtimes.stopAll();
  await store.flush();
  await app.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ port: PORT, host: HOST });
  const widgets = store.listWidgets(LOCAL_USER_ID);
  console.log('');
  console.log(`  Сервер:  ${BASE_URL}`);
  console.log(`  Панель:  ${existsSync(path.join(PANEL_DIST, 'index.html')) ? `${BASE_URL}/app/` : 'http://127.0.0.1:5173 (vite dev)'}`);
  for (const widget of widgets) {
    console.log(`  Виджет:  ${widget.name} → ${BASE_URL}/w/${widget.publicToken}`);
  }
  console.log('');
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
