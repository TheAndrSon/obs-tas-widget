# OBS Widgets — карта для агента

## Что это
Платформа виджетов для OBS: оверлеи для стрима + панель управления, с прицелом на хостинг и личные кабинеты стримеров.
Стек: Node 24 + TypeScript (ESM), Fastify 5, Vite 7, React, zod, Vitest. Локальный режим без авторизации, архитектура сразу мультитенантная.

## Среда (проверено на машине)
- Windows, Node 24.19.0, npm 11.17.0.
- OBS 33.0.1 из Steam: `C:\Program Files (x86)\Steam\steamapps\common\OBS Studio`.
- `obs-websocket` встроен: `core\obs-websocket\obs-websocket.dll`, порт по умолчанию 4455 (Tools → WebSocket Server Settings).

## Статус
Фаза 0 — только документы. Кода ещё нет, команды появятся в фазе 1.

## Команды
- install: `npm install`
- dev: `npm run dev` — сервер `:4780`, панель `:5173`
- build: `npm run build`
- test: `npm run test`
- typecheck: `npm run typecheck`

## Структура
- `apps/server/` — Fastify: API, WS, статика виджетов, интеграции
- `apps/panel/` — React-панель (личный кабинет)
- `packages/core/` — общие схемы (zod), события, манифест, ws-клиент
- `widgets/<id>/` — оверлеи: `widget.json` + `index.html` + `main.ts`
- `data/` — локальные конфиги, не в git
- `docs/` — продукт, гайд, дизайн, модель данных, роадмап

## Правила
- Стек и структура зафиксированы в `docs/PROJECT_GUIDE.md` — не менять без обсуждения.
- Новый виджет = новая папка с `widget.json`. Панель и сервер при этом не трогаем.
- Секреты только на сервере. В бандл виджета и в панель они не попадают.
- Никакого захардкоженного `localhost` в коде — только `BASE_URL` или относительные пути.
- Настройки живут только на сервере, не в `localStorage`.
- Стиль: TypeScript strict, ESM, именованные экспорты, без `any` без причины.
- Проверка перед сдачей: `npm run typecheck && npm run test` для затронутого.
- Не читать: `node_modules`, `dist`, `release`, `data`, `*.lock`.
- Не менять: lock-файл и сгенерированные ассеты.

## Грабли
- OBS кэширует Browser Source → версионировать URL через `?v=<build>`, а не просить обновлять вручную.
- Прозрачность оверлея → `html, body { background: transparent }`, фон только элементами.
- Звук в OBS идёт через микшер источника → не глушить аудио глобально.
- WS без heartbeat рвётся при спящем OBS → ping/pong каждые 20 с.
- Шрифты оверлея только локальные `.woff2` — OBS не должен ждать сеть.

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
