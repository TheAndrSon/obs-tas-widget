# Модель данных и API

## 1. Принципы

- Один контракт для локального режима и хостинга: отличаются хранилище и auth, не форматы.
- `user_id` присутствует везде, даже когда пользователь один (`local`).
- Настройки виджета — `jsonb`/объект, схема полей — из манифеста.
- Секреты не покидают сервер и не попадают в публичный конфиг.
- Все внешние события идемпотентны.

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
      "publicToken": "43-символа-base64url",
      "enabled": true,
      "createdAt": "2026-12-04T00:00:00.000Z",
      "updatedAt": "2026-12-04T00:00:00.000Z"
    }
  ],
  "integrations": [],
  "events": []
}
```

Доступ — через интерфейс `Store` (`getWidgets`, `createWidget`, `patchWidget`, `deleteWidget`, `appendEvent`, `listEvents`). Реализации: `JsonStore` (сейчас), `PgStore` (хостинг).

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

Ретеншн событий: 30 дней или 10 000 на виджет (что наступит раньше).

## 4. Токены и безопасность

- `public_token`: 32 случайных байта, base64url (~43 символа). Ротация = новый токен, старый URL отдаёт 404.
- Публичный URL: `/w/<token>` — без логина. OBS Referer не отправляет.
- Секреты интеграций: AES-256-GCM, ключ `APP_SECRET` из env, свой nonce на запись, AAD = `integration.id`.
- Пароли: argon2id.
- Сессия: httpOnly cookie, `SameSite=Lax`, `Secure` в cloud, CSRF-токен на изменяющие запросы.
- Rate limit: 120 req/min на токен виджета, 30 сообщений WS/min, 10 попыток входа / 10 мин.
- CSP: `default-src 'self'`, инлайн только для bootstrap темы (nonce/hash).
- Вебхуки: секрет в пути + опциональный HMAC, сравнение constant-time.
- Ограничения: 20 виджетов на пользователя, конфиг ≤ 64 KB, событие ≤ 16 KB.

## 5. REST API

### Публичное (OBS)

| Метод | Путь | Что делает |
|---|---|---|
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
| GET | `/api/widgets/:id` | Виджет + манифест + конфиг |
| PATCH | `/api/widgets/:id` | `{ name?, config?, enabled? }` |
| DELETE | `/api/widgets/:id` | Удалить |
| POST | `/api/widgets/:id/actions/:action` | Действие виджета |
| POST | `/api/widgets/:id/rotate-token` | Новый публичный токен |
| GET | `/api/widgets/:id/events?limit=50` | Лог событий |
| GET | `/api/integrations` | Статусы интеграций |
| PUT | `/api/integrations/:provider` | Сохранить секреты (шифруются) |
| DELETE | `/api/integrations/:provider` | Отключить |
| POST | `/api/integrations/:provider/test` | Проверить подключение |
| GET | `/api/events?limit=50` | Последние события по всем виджетам |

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
| `test-donation` | `{ name?, amount, message? }` | donate-timer, goal |
| `set-value` | `{ value: number }` | goal |

Ответ: `{ ok: true, state }` или `{ ok: false, error: { code, message } }`.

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
| `event` | `{ kind: 'donation' \| 'scene' \| 'timer' \| 'custom', id, data }` |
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
    "minutes": 2
  }
}
```

Идемпотентность: `widget_id + source_key` уникальны в `events`. Повторная доставка возвращает уже обработанное событие и не начисляет время второй раз.

## 8. Ошибки

```json
{ "ok": false, "error": { "code": "VALIDATION", "message": "Цена должна быть больше нуля", "fields": { "pricePerMinute": "..." } } }
```

Коды: `VALIDATION`, `NOT_FOUND`, `FORBIDDEN`, `CONFLICT`, `RATE_LIMIT`, `UPSTREAM`, `INTERNAL`. Панель показывает человеческий текст из `message`, код — для логов.

## 9. Миграции

- Локально: `version` в `db.json`, при старте — миграция в памяти и запись обратно.
- Postgres: SQL-миграции в `apps/server/migrations/`, прогон при деплое, без ORM-магии.

## 10. Лимиты и ретеншн

| Что | Значение |
|---|---|
| Виджетов на пользователя | 20 |
| Размер конфига | 64 KB |
| Размер события | 16 KB |
| Лог событий | 30 дней / 10 000 на виджет |
| WS-клиентов на виджет | 5 |
| Частота `state` | не чаще 2 раз/с |
