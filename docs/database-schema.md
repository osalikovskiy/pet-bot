# Схема базы данных (Supabase / Postgres)

Черновик. Конкретные поля метрик/экономики уточняются эмпирически — см. [mvp.md](mvp.md).

## Таблицы

### `chats`
Групповые чаты, где живёт питомец.
- `id` — Telegram chat id (PK).
- `title`, `timezone` — для ежедневных событий по таймзонам.
- `created_at`.
- настройки: «тихий режим», privacy-режим (default / админ-режим).

### `pets`
Один питомец на чат (1:1 с `chats`).
- `id` (PK), `chat_id` (FK → chats).
- `name`.
- метрики: `satiety`, `happiness`, `health`.
- `stage` — яйцо / детёныш / подросток / взрослый.
- `character` — характер/вайб (для эволюции и реплик).
- `level`, `xp`.
- `last_tick_at` — timestamp для **ленивого пересчёта** метрик.
- `state` — alive / sick / dead.
- `died_at`.

### `members`
Вклад каждого участника в конкретном чате.
- `id` (PK), `chat_id` (FK), `user_id` (Telegram).
- счётчики действий: `feed_count`, `pet_count`, `play_count`.
- `last_action_at`.
- для лидерборда «кто больше заботится» и метрики разнообразия участников.

### `transactions`
Покупки за Telegram Stars.
- `id` (PK), `chat_id`, `user_id`.
- `product` — тип товара (воскрешение, скин, премиум-еда, заморозка…).
- `stars_amount`, `status`, `telegram_payment_id`, `created_at`.

### `battles` (вторая итерация)
Межчатовые баттлы и рейтинги.
- `id` (PK), `chat_a`, `chat_b`, `week`, `result`, `created_at`.

## Принципы

- **Никаких текстов сообщений.** Только счётчики и игровые события (см.
  [architecture.md](architecture.md)).
- Метрики питомца пересчитываются лениво от `last_tick_at`.
- Разнообразие участников (сколько РАЗНЫХ `members` действовали) — ключевой сигнал
  для счастья и «дружности».
