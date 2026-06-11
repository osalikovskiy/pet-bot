# Chat Pet

Telegram-бот с одним общим питомцем на групповой чат. Концепт и план — в [docs/](docs/),
обзор для разработки — в [CLAUDE.md](CLAUDE.md).

## Структура

```
bot/        Node.js бот (grammY). Точка входа — bot/src/index.js
miniapp/    React Mini App (Фаза 3)
db/         SQL-миграции Supabase
docs/       Концепт, механики, архитектура, план
```

## Быстрый старт (Фаза 0)

1. Получи токен бота у [@BotFather](https://t.me/BotFather) (`/newbot`).
2. Скопируй `.env.example` в `.env` и впиши `BOT_TOKEN`.
3. Установи зависимости и запусти:

```bash
cd bot
npm install
npm run dev
```

4. Напиши боту `/start` в личке — он должен ответить.

Подробная инструкция по Фазе 0 — [docs/phase-0-setup.md](docs/phase-0-setup.md).
План до MVP — [docs/plan-to-mvp.md](docs/plan-to-mvp.md).
