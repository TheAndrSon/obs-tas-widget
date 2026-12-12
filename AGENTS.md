# OBS Widgets — карта для агента

## Что это
Платформа виджетов для OBS: прозрачные оверлеи для стрима + панель управления, с прицелом на хостинг и личные кабинеты стримеров.
Стек: Node 24 + TypeScript (ESM), Fastify 5, Vite 6, React 19, zod, Vitest. Локальный режим без авторизации, архитектура сразу мультитенантная.

## Среда (проверено на машине)
- Windows, Node 24.19.0, npm 11.17.0.
- OBS 33.0.1 из Steam: `C:\Program Files (x86)\Steam\steamapps\common\OBS Studio`.
- `obs-websocket` встроен: `core\obs-websocket\obs-websocket.dll`, порт 4455 (Tools → WebSocket Server Settings).

## Статус
Итерация 8: 7 виджетов (таймер, цена, полоска, призовая полоска, призовая рулетка, колесо удачи, очередь), аукцион с лотами/таймером/шансами и порядковым номером, отдельное колесо аукциона «обычный/выбывание» с авто-прокруткой и паузой, история, локальные темы/медиатека, настройки дизайна и живое превью. Добавлены беты «Эквалайзер» и «Сейчас играет». Очередь: стандартный/узкий размер. Проверено в OBS 33.

## Команды
- install: `npm install`
- dev: `npm run dev` — сервер `:4780`, панель `:5173/app/`, watch-сборка виджетов
- build: `npm run build` — виджеты + панель
- test: `npm test` — Vitest
- typecheck: `npm run typecheck`
- start: `npm start` — сервер без watch
- OBS-тест: `node scripts/obs-scene.mjs "<timer-url>" "<price-url>" "<goal-url>" "OBS Widgets Final"`
- OBS-призы: `node scripts/obs-prize.mjs "<prize-url>" "<roulette-url>" "<queue-url>" "OBS Prize"`
- OBS-скриншот: `node scripts/obs-shot.mjs "Timer" "%TEMP%\shot.png" 1000`
- Пересборка всех сцен активной коллекции OBS (только после явного подтверждения): `node scripts/obs-rebuild-scenes.mjs --confirm "<timer>" "<price>" "<goal>" "<prize-bar>" "<prize-roulette>" "<queue>" "<auction-wheel>"`; перед очисткой пишет JSON-бэкап в `%TEMP%\opencode`.
- Одна общая тестовая сцена со всеми виджетами: `node scripts/obs-test-scene.mjs --confirm "<timer>" "<price>" "<goal>" "<prize-bar>" "<prize-roulette>" "<queue>" "<auction-wheel>" --scene="OBS TEST"`.

## Структура
- `apps/server/` — Fastify: API, WS, статика виджетов, интеграции
- `apps/server/src/runtime/` — движок донат-тикера (тик, донаты, цена, действия)
- `apps/server/public/` — собранные виджеты, генерируется, не в git
- `apps/panel/` — React-панель (Дашборд, Каталог, История, Аукцион, Колесо удачи, Словотрон, Интеграции, Меню виджета, Настройки)
- `widgets/shared/` — общий код оформления виджетов (материал, градиент, фон)
- `packages/core/` — схемы, типы, форматтеры, расписание цены
- `widgets/donate-timer/` — «Таймер»
- `widgets/price-tag/` — «Цена за минуту»
- `widgets/goal-bar/` — «Полоска доната»
- `widgets/prize-bar/` — «Призовая полоска»
- `widgets/roulette/` — «Призовая рулетка» (только задания)
- `widgets/auction-wheel/` — «Колесо удачи» (только лоты аукциона)
- `widgets/queue/` — «Очередь заданий»
- `scripts/obs-prize.mjs` — призовая сцена и скриншоты
- `scripts/obs-scene.mjs` — таймер/цена/полоска
- `scripts/obs-shot.mjs` — одиночный скриншот источника
- `data/` — локальная база `db.json` и медиатека изображений, не в git
- `docs/` — продукт, дизайн, данные, роадмап

## Правила
- Стек и структура зафиксированы в `docs/PROJECT_GUIDE.md` — не менять без обсуждения.
- Новый виджет = новая папка с `widget.json` и `index.html`; Vite подхватывает её сам.
- Секреты только на сервере. В бандл виджета и в панель они не попадают.
- Никакого захардкоженного `localhost` в коде — только `BASE_URL` или относительные пути.
- Настройки живут только на сервере, не в `localStorage`.
- Стиль: TypeScript strict, ESM, именованные экспорты, без `any` без причины.
- Проверка перед сдачей: `npm run typecheck && npm test` для затронутого.
- Не читать: `node_modules`, `dist`, `apps/server/public`, `data`, `*.lock`.
- Не менять: lock-файл и сгенерированные ассеты.

## Грабли
- OBS кэширует Browser Source → версионировать URL через `?v=<build>`.
- Прозрачность оверлея → `html, body { background: transparent }` и никакого фона у контейнеров.
- Числовые поля манифеста: `step` должен делить `default` и `min`, иначе нативная валидация браузера блокирует сохранение всей формы.
- JSON и docs писать в UTF-8 **без BOM**, иначе `JSON.parse` падает на первом символе.
- `data/db.json` не редактировать руками при работающем сервере — он перезаписывается.
- Звук в OBS идёт через микшер источника; WS без heartbeat рвётся при спящем OBS (ping каждые 20 с).
- Шрифты оверлея только локальные; сейчас используется системный стек.

## Модели
| Роль | Модель |
|---|---|
| Планирование, архитектура, документы | Kimi K3.1 Pro (`#max`) |
| Дизайн-система и UX-ревью | Gemini 4 Argon (`#high`) |
| Основной код | GPT-6 Luna (`#xhigh`) |
| Независимое ревью, баги | Grok 4.7 (`#high`) |
| Рутина, субагенты, массовые правки | DeepSeek V4.1 Flash / Hy4 flash |

## Текущая задача
`.opencode/HANDOFF.md`
