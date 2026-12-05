# Модель данных и API

## 1. Принципы

- Один контракт для локального режима и хостинга: отличаются хранилище и auth, не форматы.
- `user_id` присутствует везде, даже когда пользователь один (`local`).
- Настройки виджета — `jsonb`/объект, схема полей — из манифеста. Внутреннее состояние (`state`) хранится отдельно от настроек.
- Секреты не покидают сервер и не попадают в публичный конфиг.
- Все внешние события идемпотентны, история донатов — отдельная бизнес-таблица.

## 2. Локальное хранилище

`data/db.json`, создаётся автоматически. Формат совпадает с реляционной моделью, чтобы переезд был механическим.

```json
{
  "version": 1,
  "users": [
    { "id": "local", "email": null, "displayName": "Локальный", "role": "admin", "plan": "invite" }
  ],
  "widgets": [
    {
      "id": "uuid",
      "userId": "local",
      "type": "donate-timer",
      "name": "Донат-тикер",
      "config": {},
      "state": { "remaining": 3600, "paused": false, "currentPrice": 50, "lastRuleRuns": {} },
      "publicToken": "43-символа-base64url",
      "enabled": true,
      "createdAt": "2026-12-04T00:00:00.000Z",
      "updatedAt": "2026-12-04T00:00:00.000Z"
    }
  ],
  "integrations": [],
  "donations": [],
  "events": []
}
```

Доступ — через интерфейс `Store` (`getWidgets`, `createWidget`, `patchWidget`, `deleteWidget`, `appendDonation`, `listDonations`, `appendEvent`, `listEvents`). Реализации: `JsonStore` (сейчас), `PgStore` (хостинг).

## 3. Postgres

```sql
create extension if not exists citext;

create table users (
  id uuid primary key default gen_random_uuid(),
  email citext unique,
  password_hash text,
  twitch_id text unique,
  display_name text not null,
  role text not null default 'user' check (role in ('user','admin')),
  plan text not null default 'invite',
  created_at timestamptz not null default now()
);

create table channels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  provider text not null check (provider in ('twitch','youtube')),
  provider_id text not null,
  display_name text,
  avatar_url text,
  unique (provider, provider_id)
);

create table invites (
  code text primary key,
  created_by uuid references users(id) on delete set null,
  max_uses int not null default 1,
  uses int not null default 0,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table widgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type text not null,
  name text not null,
  config jsonb not null default '{}',
  state jsonb not null default '{}',
  public_token text not null unique,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index widgets_user_idx on widgets (user_id, created_at desc);

create table integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  provider text not null,
  credentials_enc bytea not null,
  status text not null default 'ok' check (status in ('ok','error','disabled')),
  last_error text,
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

create table donations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  widget_id uuid not null references widgets(id) on delete cascade,
  provider text not null,              -- donationalerts | donatepay | donatex | donli | manual | test
  external_id text not null,
  donor_name text not null,
  donor_key text not null,             -- lower(trim(name)) для фильтра по нику
  amount numeric(12,2) not null,
  currency text not null,
  amount_base numeric(12,2) not null,  -- в базовой валюте виджета
  message text,
  price_per_minute numeric(10,2) not null,
  seconds_awarded numeric(10,2) not null,
  counted boolean not null default true,
  replay_count int not null default 0,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (widget_id, provider, external_id)
);
create index donations_filter_idx on donations (widget_id, occurred_at desc);
create index donations_name_idx on donations (widget_id, donor_key, occurred_at desc);

create table events (
  id bigserial primary key,
  user_id uuid not null references users(id) on delete cascade,
  widget_id uuid references widgets(id) on delete cascade,
  type text not null,
  source_key text,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index events_widget_idx on events (widget_id, created_at desc);
create unique index events_source_idx on events (widget_id, source_key)
  where source_key is not null;

create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  user_agent text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table audit_log (
  id bigserial primary key,
  user_id uuid references users(id) on delete set null,
  action text not null,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
```

Ретеншн: события — 30 дней; донаты — 12 месяцев (настраивается); лимит 10 000 событий на виджет.

## 4. Токены и безопасность

- `public_token`: 32 случайных байта, base64url (~43 символа). Ротация = новый токен, старый URL отдаёт 404.
- Публичный URL: `/w/<token>` — без логина. OBS Referer не отправляет.
- Секреты интеграций: AES-256-GCM, ключ `APP_SECRET` из env, свой nonce на запись, AAD = `integration.id`.
- Пароли: argon2id.
- Сессия: httpOnly cookie, `SameSite=Lax`, `Secure` в cloud, CSRF-токен на изменяющие запросы.
- Rate limit: 120 req/min на токен виджета, 30 сообщений WS/min, 10 попыток входа / 10 мин.
- CSP: `default-src 'self'`, инлайн только для bootstrap темы (nonce/hash).
- Вебхуки: секрет в пути + подпись (HMAC) там, где сервис её даёт; сравнение constant-time, сырое тело до парсинга.
- DonateX требует **HTTPS** для регистрации вебхука. Локально — туннель (cloudflared/ngrok) или polling.
- Ограничения: 20 виджетов на пользователя, конфиг ≤ 64 KB, событие ≤ 16 KB.

## 5. REST API

### Публичное (OBS)

| Метод | Путь | Что делает |
|---|---|---|
| GET | `/preview/:type` | HTML виджета в демо-режиме для каталога |
| GET | `/w/:token` | HTML оверлея (статика + бутстрап-конфиг) |
| GET | `/w/:token/config` | Безопасный конфиг: только поля из манифеста, без `secret` |
| WS | `/w/:token/ws` | Состояние и события |

### Панель

| Метод | Путь | Что делает |
|---|---|---|
| GET | `/api/me` | Текущий пользователь, режим, роль |
| GET | `/api/catalog` | Типы виджетов из манифестов |
| GET | `/api/widgets` | Свои виджеты |
| POST | `/api/widgets` | `{ type, name? }` → создать |
| GET | `/api/widgets/:id` | Виджет + манифест + конфиг + состояние |
| PATCH | `/api/widgets/:id` | `{ name?, config?, enabled? }` |
| DELETE | `/api/widgets/:id` | Удалить |
| POST | `/api/widgets/:id/actions/:action` | Действие виджета |
| POST | `/api/widgets/:id/rotate-token` | Новый публичный токен |
| GET | `/api/widgets/:id/donations` | История донатов с фильтрами |
| POST | `/api/widgets/:id/donations/:donationId/replay` | Повторить донат на экране без начисления |
| GET | `/api/widgets/:id/events?limit=50` | Лог событий |
| GET | `/api/widgets/:id/queue` | Задания в очереди виджета |
| DELETE | `/api/widgets/:id/queue/:itemId` | Удалить задание из очереди |
| GET | `/api/integrations` | Статусы интеграций |
| PUT | `/api/integrations/:provider` | Сохранить секреты (шифруются) |
| DELETE | `/api/integrations/:provider` | Отключить |
| POST | `/api/integrations/:provider/test` | Проверить подключение |
| GET | `/api/events?limit=50` | Последние события по всем виджетам |
| GET | `/api/auction` | Лоты, связи с донатами, статус приёма |
| PATCH | `/api/auction` | `{ active }` — пауза приёма донатов в лоты |
| POST | `/api/auction/lots` | `{ title, description?, amount?, color? }` → создать лот |
| PATCH | `/api/auction/lots/:id` | `{ title?, description?, status?, amount?, favorite?, color? }` |
| POST | `/api/auction/lots/:id/amount` | `{ amount, mode: 'add' \| 'set' }` |
| DELETE | `/api/auction/lots/:id` | Удалить лот и его связи |
| POST | `/api/auction/lots/:id/donations` | `{ donationId }` → добавить или перенести донат |
| DELETE | `/api/auction/lots/:id/donations/:donationId` | Убрать донат из лота |
| POST | `/api/auction/finish` | `{ method, winnerLotId? }` → завершить и записать в историю |
| POST | `/api/auction/timer` | `{ action: start/pause/reset/set/add/config, seconds?, duration?, autoExtend?, extendSeconds? }` |
| POST | `/api/auction/new` | `{ name? }` → новый аукцион |
| GET | `/api/auction/history` | Завершённые аукционы |
| DELETE | `/api/auction/history/:id` | Удалить запись истории |
| POST | `/api/auction/history/:id/restore` | Восстановить лоты в текущий аукцион |
| GET / PATCH | `/api/settings` | Настройки панели: выбранная тема, своя палитра и конфигурация аукциона |
| GET | `/api/media` | Локальная библиотека PNG/JPEG/WebP/GIF |
| POST | `/api/media` | `{ name, mimeType, dataBase64 }` → сохранить локальный image asset (до 8 МБ) |
| DELETE | `/api/media/:id` | Удалить неиспользуемое изображение; assets, назначенные виджетам, защищены |

`settings.theme` хранит `preset` (`graphite`, `paper`, `ocean`, `forest`, `custom`, `system`) и четыре цвета пользовательской палитры (`background`, `surface`, `accent`, `text`). Изображения медиатеки хранятся в `data/media/`; URL `/media/...` можно использовать в дизайне нескольких виджетов.

### Параметры истории

`GET /api/widgets/:id/donations`

| Параметр | Значение |
|---|---|
| `from`, `to` | ISO-дата, границы диапазона |
| `period` | `today`, `yesterday`, `7d`, `30d`, `month` (готовые пресеты) |
| `q` | подстрока по нику донатера, case-insensitive. Клик по нику подставляет ник в это же поле и применяет фильтр |
| `weekday` | `0–6` |
| `month` | `1–12` |
| `min`, `max` | сумма |
| `sort` | `date_desc`, `date_asc`, `amount_desc`, `amount_asc`, `name_asc` |
| `limit`, `offset` | пагинация, по умолчанию 50 |

Ответ: `{ items: Donation[], total, limit, offset }`.

### Auth и админка (cloud)

| Метод | Путь |
|---|---|
| POST | `/api/auth/register` (`{ invite, email, password }`) |
| POST | `/api/auth/login` |
| POST | `/api/auth/logout` |
| GET | `/api/auth/twitch` → redirect |
| GET | `/api/auth/twitch/callback` |
| GET | `/api/admin/users` |
| POST | `/api/admin/invites` |
| GET | `/api/admin/invites` |

## 6. Действия виджетов

Действие объявляется в манифесте (`"actions": [...]`), валидируется zod-схемой на сервере.

| Действие | Payload | Виджет |
|---|---|---|
| `add-time` | `{ seconds: number }` | donate-timer, countdown |
| `pause` / `resume` | `{}` | donate-timer, countdown |
| `reset` | `{ seconds?: number }` | donate-timer, countdown |
| `test-donation` | `{ name?, amount, message?, provider? }` | donate-timer, goal |
| `replay-donation` | `{ donationId }` | donate-timer, goal |
| `set-price` | `{ price, applyTo?: 'base' }` | donate-timer |
| `reset-price` | `{}` — пересчитать от базы | donate-timer |
| `set-value` | `{ value: number }` | goal |
| `refresh` | `{}` — перезагрузить оверлей и заново отдать состояние | все |

Ответ: `{ ok: true, state }` или `{ ok: false, error: { code, message } }`.

Повтор (`replay-donation`) отправляет событие в оверлей, увеличивает `replay_count`, **не** меняет `remaining`, суммы и историю.

## 7. WebSocket

Конверт:

```ts
type Envelope<T> = { v: 1; type: string; id: string; ts: number; payload: T };
```

### Сервер → клиент

| type | payload |
|---|---|
| `hello` | `{ manifest, config, state }` |
| `state` | состояние конкретного виджета |
| `event` | `{ kind: 'donation' \| 'donation-replay' \| 'price-changed' \| 'scene' \| 'timer' \| 'custom', id, data }` |
| `error` | `{ code, message, retryable }` |

### Клиент → сервер

| type | payload |
|---|---|
| `ping` | `{}` (каждые 20 с) |
| `ack` | `{ eventId }` |

Сервер шлёт `pong` на `ping`. Нет `pong` 40 с — переподключение с backoff (1→2→5→10 с).

### Донат-событие (общий формат)

```json
{
  "kind": "donation",
  "id": "donationalerts:123456",
  "data": {
    "source": "donationalerts",
    "sourceId": "123456",
    "name": "Nick",
    "amount": 100,
    "currency": "RUB",
    "message": "го",
    "minutes": 2,
    "counted": true
  }
}
```

Повтор:

```json
{ "kind": "donation-replay", "id": "replay:uuid", "data": { "donationId": "uuid", "counted": false } }
```

Идемпотентность: `widget_id + provider + external_id` уникальны в `donations`. Повторная доставка возвращает уже обработанную запись и не начисляет второй раз.

## 8. Ошибки

```json
{ "ok": false, "error": { "code": "VALIDATION", "message": "Цена должна быть больше нуля", "fields": { "pricePerMinute": "..." } } }
```

Коды: `VALIDATION`, `NOT_FOUND`, `FORBIDDEN`, `CONFLICT`, `RATE_LIMIT`, `UPSTREAM`, `INTERNAL`. Панель показывает человеческий текст из `message`, код — для логов.

## 9. Миграции

- Локально: `version` в `db.json`, при старте — миграция в памяти и запись обратно.
- Postgres: SQL-миграции в `apps/server/migrations/`, прогон при деплое, без ORM-магии.

## 10. Лимиты

| Что | Значение |
|---|---|
| Виджетов на пользователя | 20 |
| Размер конфига | 64 KB |
| Размер события | 16 KB |
| Лог событий | 30 дней / 10 000 на виджет |
| История донатов | 12 месяцев |
| WS-клиентов на виджет | 5 |
| Частота `state` | не чаще 2 раз/с |

## 11. История донатов и расписание цен

### Расписание цены

Хранится в `config.price`, состояние — в `state.currentPrice` и `state.lastRuleRuns`.

```json
{
  "price": {
    "base": 50,
    "currency": "RUB",
    "schedule": {
      "enabled": true,
      "timezone": "Europe/Moscow",
      "catchUp": true,
      "rules": [
        { "id": "new-year", "when": "2027-01-01T00:00", "op": "add", "value": 20 },
        { "id": "daily-noon", "every": "day", "at": "12:00", "op": "add", "value": 10 },
        { "id": "weekend", "every": "week", "days": [6, 0], "at": "10:00", "op": "percent", "value": 20 }
      ]
    }
  }
}
```

- Тип правила: разовое — `when` с конкретной датой и временем; регулярное — `every` (`day` или `week`) + `at`. Время задаётся любое, не только из пресетов.
- `op`: `add` (+₽), `percent` (+%), `set` (фиксированная цена).
- Правило срабатывает один раз за occurrence; отметка — `lastRuleRuns[ruleId]` (timestamp).
- `catchUp: true` — после простоя сервера догоняем пропущенные срабатывания.
- Потолка цены нет: цена растёт по правилам, пока её не изменят вручную.
- `set-price` меняет базу; `reset-price` пересчитывает цену от базы на текущий момент.
- Смена цены публикует событие `price-changed`, оверлей и панель обновляются без перезагрузки.
- Донат считается по цене на момент `occurred_at`, а не на момент обработки.

### Правила истории

- Каждый принятый донат пишется в `donations` с ценой и начисленными секундами на тот момент.
- Повтор не создаёт запись и не меняет `seconds_awarded`, только `replay_count`.
- Поиск по нику (`q`) — подстрока по `donor_name`, case-insensitive; клик по нику подставляет его в поле поиска и применяет тот же фильтр.
- Периоды считаются в таймзоне виджета.
- Удаление виджета каскадно удаляет его донаты и события.

## 12. Конфиг donate-timer

Ключи, которые читает движок (`apps/server/src/runtime/donateTimer.ts`).

| Ключ | Тип | Дефолт | Смысл |
|---|---|---|---|
| `timer.initialSeconds` | number | `1800` | Время при сбросе |
| `timer.maxSeconds` | number | `0` | Потолок, `0` — без |
| `timer.timerBarMax` | number | `86400` | Шкала полосы таймера (сутки) |
| `timer.showBar` | boolean | `true` | Показывать полосу таймера |
| `timer.timeFormat` | string | `hhmmss` | `hhmmss` или `ddhhmmss` |
| `timer.showPrice` | boolean | `false` | Показывать цену в таймере |
| `price.base` | number | `50` | Цена минуты |
| `price.currency` | string | `RUB` | Базовая валюта |
| `price.rates.USD` | number | `90` | Курс к базовой |
| `price.rates.EUR` | number | `98` | Курс к базовой |
| `price.schedule.enabled` | boolean | `false` | Автосмена цены |
| `price.schedule.timezone` | string | `Europe/Moscow` | Таймзона правил |
| `price.schedule.catchUp` | boolean | `true` | Догон пропущенных |
| `price.schedule.rules` | `PriceRule[]` | `[]` | Правила |
| `goal.enabled` | boolean | `true` | Показывать полосу донатов |
| `goal.label` | string | `Цель` | Подпись полосы |
| `goal.max` | number | `10000` | Независимая шкала донатов |
| `appearance.accent` | color | `#A78BFA` | Акцент оверлея |
| `appearance.text` | color | `#F2EDE7` | Цвет текста |
| `appearance.glass` | `0–1` | `0.55` | Прозрачность → матовость стекла |
| `appearance.tinted` | boolean | `true` | Тонировать стекло |
| `appearance.tint` | color | `#17121F` | Цвет тонировки |
| `appearance.background` | boolean | `true` | Фон виджета |
| `appearance.priceX` | number | `4` | Позиция цены X, % |
| `appearance.priceY` | number | `6` | Позиция цены Y, % |
| `appearance.donationOverlay` | boolean | `true` | Донат на цифрах таймера |
| `appearance.donationHold` | number | `2.7` | Сколько секунд показывать донат |
| `appearance.donationSpeed` | number | `320` | Скорость анимации, мс |
| `messages.ended` | string | `время вышло!` | Текст при нуле |
| `sources.webhookSecret` | string | random | Секрет вебхука, скрыт из публичного конфига |

Состояние (`widgets.state`):

| Ключ | Смысл |
|---|---|
| `remaining` | Остаток времени, сек |
| `paused` | Пауза |
| `currentPrice` | Текущая цена минуты с учётом правил |
| `goalRaised` | Сумма донатов в базовой валюте |
| `lastRuleRuns` | Отметки срабатывания правил |
| `updatedAt` | Время сохранения состояния |

Публичный `TimerPublicState` дополнительно отдаёт вычисленные `running`, `timerBarPct`, `goalPct`, `goalEnabled`, `goalLabel`, `timeFormat`, `showTimerBar`, `showPrice`, `priceX`, `priceY`, `panelBackground`, `donationOverlay`, `donationHold`, `donationSpeed`.

## 13. Виджеты цены и полоски

`price-tag` и `goal-bar` связаны с таймером через `source.widgetId`.

| Ключ | Виджет | Смысл |
|---|---|---|
| `source.widgetId` | оба | ID таймера-источника |
| `label` | price-tag | Подпись, по умолчанию `/ мин` |
| `goal.label` | goal-bar | Подпись полоски |
| `goal.max` | goal-bar | Своя шкала |
| `appearance.*` | оба | Те же настройки стекла, цвета и фона |

Публичные состояния:

- `PriceTagState`: `price`, `currency`, `label`, `panelBackground`, `appearance`.
- `GoalBarState`: `raised`, `goalMax`, `goalPct`, `label`, `currency`, `panelBackground`, `appearance`.
- `PrizeBarState`: `raised`, `interval`, `max`, `passed`, `segmentPct`, `fillDuration`, `symbol`, `imageUrl`, `active`, `currency`, `panelBackground`, `appearance`.
- `RouletteState`: `tasks`, `pending`, `spinning`, `lastWinner`, `panelBackground`, `appearance`.
- `QueueState`: `items`, `title`, `panelBackground`, `appearance`.

### Призовая активность

| Ключ | Виджет | Смысл |
|---|---|---|
| `source.widgetId` | prize-bar | Таймер-источник донатов |
| `roulette.widgetId` | prize-bar, queue | Связанная рулетка |
| `prize.interval` | prize-bar | Сумма на сегмент |
| `prize.max` | prize-bar | Шкала полоски |
| `prize.active` | prize-bar | Принимать донаты в активность |
| `prize.symbol` / `prize.imageUrl` | prize-bar | Символ или изображение сегмента |
| `prize.fillDuration` | prize-bar | Скорость заполнения |
| `prize.rouletteDelay` | prize-bar | Пауза перед прокрутом |
| `tasks` | roulette | Список `{label, weight, imageUrl?}`; только призовая рулетка |
| `format` | auction-wheel | `normal` / `dropout` |
| `autoSpin` | auction-wheel | Авто-прокрутка до победителя; по умолчанию `true` |
| `wheel.palette` | roulette, auction-wheel | Палитра секторов |
| `wheel.centerImage` | roulette, auction-wheel | Картинка в центре (для аукциона задаётся кликом) |
| `wheel.lightsEnabled` / `lightSymbol` / `lightCount` / `lightSize` / `lightOffset` / `lightColor` | roulette, auction-wheel | Огоньки по кругу |
| `spin.duration` | roulette, auction-wheel | Длительность прокрута |
| `spin.resultHold` | roulette, auction-wheel | Показ результата |
| `queue.title` | queue | Заголовок списка |
| `queue.size` | queue | `standard` / `narrow`; узкий занимает половину ширины источника |
| `messages.caption` | donate-timer | Текст над таймером |
| `donations.enabled` | timer, goal-bar, prize-bar | Остановить приём/заморозить прогресс |

Очередь хранится отдельно от виджетов: `queue: QueueItem[]` (`rouletteWidgetId`, `text`, `createdAt`). Задания создаёт рулетка, удаляет панель.

## 14. Аукцион

- `auction.lots`: `{ id, title, description, status, createdAt, amount, favorite, color }`.
- `auction.contributions`: `{ id, lotId, donationId, amount, createdAt }`.
- `amount` у лота — ручная сумма; итог лота = ручная сумма + сумма связанных донатов.
- `chance` считается на лету: `total / общий банк`.
- `contributors` — агрегация донатов по имени донатера.
- Один донат может быть только в одном лоте: повторное добавление переносит связь.
- Удаление лота удаляет его `contributions`, но не трогает `donations` и историю.
- `auction.active` — только пауза приёма; виджеты и донаты продолжают работать.
- `auction.number` — порядковый номер аукциона; растёт при создании нового.
- `auction.donationIds` — донаты, поступившие при включённом приёме; только они доступны в колонке аукциона.
- `auction.timer` — `{ duration, remaining, running, endsAt, autoExtend, extendSeconds }`; при нуле приём выключается, старт снова включает его.
- `auctionHistory` хранит снапшот лотов, победителя, сумму, участников, номер и метод (`direct`/`wheel`).

## 15. История

- Донаты хранят `widgetName` на момент события; удаление виджета не удаляет историю.
- Системные события пишутся в `events` с типом `system` и сообщением.
- API: `/api/history/donations`, `/api/history/system`, `/api/history/stats?period=week|month|year`.

### Режимы источника

Таймер также поддерживает `?view=price` и `?view=goal` для обратной совместимости. Основной способ — отдельные виджеты.

| URL | Размер источника | Что рендерит |
|---|---|---|
| `/w/<token>` | по манифесту | Полный виджет |
| `?view=price` | 640×220 | Только цена (таймер) |
| `?view=goal` | 960×260 | Только полоска (таймер) |
| `?scene=1` | — | Тёмная сцена для превью в панели |
