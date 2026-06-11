# Фаза 3 — запуск Mini App

Сделано кодом: HTTP API в боте (Hono) + React Mini App (Vite). Ниже — что делаешь ты.

## Шаг 1. Миграция БД (имя участника)

Supabase → SQL Editor → выполни [db/migrations/0002_member_name.sql](../db/migrations/0002_member_name.sql)
(добавляет колонку `name` в `members` для лидерборда).

## Шаг 2. Запустить бэкенд (бот + API)

```bash
cd bot
npm run dev
```
В логах должно появиться и `✅ Бот ... запущен`, и `✅ API на http://localhost:8080`.

## Шаг 3. Тест Mini App в браузере (быстро, без Telegram)

API в dev-режиме принимает `?dev=1` — можно проверить весь UI локально.

1. Узнай `chat_id` своего тестового чата: Supabase → Table Editor → `chats` → колонка
   `id` (для групп это отрицательное число).
2. Настрой фронт:
   ```bash
   cd miniapp
   cp .env.example .env.local
   ```
   Впиши в `.env.local`:
   ```
   VITE_API_URL=http://localhost:8080
   VITE_DEV_CHAT_ID=<id из chats>
   VITE_DEV_USER_ID=1
   ```
3. Запусти:
   ```bash
   npm run dev
   ```
   Открой адрес из вывода (обычно http://localhost:5173).

Увидишь питомца, полоски, кнопки «Покормить / Погладить / Поиграть», лидерборд.
Жми кнопки → полоски двигаются, появляешься в лидерборде. Это и есть результат Фазы 3.

> ⚠️ dev-режим работает только при `NODE_ENV != production` — в проде он отключён,
> вход лишь по подписанному Telegram initData.

## Шаг 4. Тест внутри Telegram (по-настоящему)

Чтобы открыть Mini App из чата, Telegram должен грузить её по HTTPS. Для локалки —
тоннель.

1. **Создай Mini App у BotFather:** `/newapp` → выбери бота → задай название, картинку,
   и **Web App URL**. Получишь короткое имя (short name) — впиши его в `bot/.env`:
   ```
   MINIAPP_SHORT_NAME=<short name>
   ```
2. **Подними тоннель к Vite** (нужен публичный HTTPS на порт 5173):
   ```bash
   npx cloudflared tunnel --url http://localhost:5173
   # или: ngrok http 5173
   ```
   Полученный https-адрес укажи как Web App URL в `/newapp` (можно `/editapp` позже).
3. **API тоже наружу:** подними второй тоннель на порт 8080 и пропиши его в
   `miniapp/.env.local` → `VITE_API_URL`. Пересобери/перезапусти `npm run dev`.
4. Перезапусти бота. В чате `/status` → кнопка **🐣 Открыть питомца** откроет Mini App
   уже с настоящей авторизацией и проверкой членства.

> Для прод-запуска (Фаза 6) тоннели заменим на нормальный хостинг: Mini App на
> Vercel/Netlify, бот+API на Railway/Fly.io.

## Что под капотом (для ориентира)

- Авторизация: подписанный `initData` (HMAC по токену бота) — [bot/src/auth.js](../bot/src/auth.js).
- `chat_id` приходит в подписанном `start_param` deep-link `t.me/bot/app?startapp=<id>`.
- Доступ к чужому чату закрыт проверкой членства `getChatMember`.
- Действия и метрики — те же, что в командах (Фаза 2), общий код в `pets.js`/`metrics.js`.
