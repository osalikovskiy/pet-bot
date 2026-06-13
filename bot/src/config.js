// Конфигурация бота. Читает переменные окружения.
// Запуск через `npm run dev` подгружает ../.env (флаг --env-file).

const BOT_TOKEN = process.env.BOT_TOKEN;

if (!BOT_TOKEN) {
  console.error(
    "\n❌ Не задан BOT_TOKEN.\n" +
      "   1. Скопируй .env.example в .env\n" +
      "   2. Впиши токен из @BotFather\n"
  );
  process.exit(1);
}

export const config = {
  botToken: BOT_TOKEN,
  env: process.env.NODE_ENV ?? "development",
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseServiceKey: process.env.SUPABASE_SERVICE_KEY,
  // Порт HTTP API для Mini App.
  apiPort: Number(process.env.API_PORT ?? 8080),
  // Короткое имя Mini App из BotFather (/newapp) — для deep-link в группах.
  miniappShortName: process.env.MINIAPP_SHORT_NAME,
  // AI-личность через OpenAI (дешёвая модель). Без ключа — фолбэк на шаблоны.
  openaiApiKey: process.env.OPENAI_API_KEY,
  openaiModel: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
  // Некролог — самое эмоциональное место, даём модель получше.
  openaiNecrologModel: process.env.OPENAI_NECROLOG_MODEL ?? "gpt-4o",
  aiEnabled: (process.env.AI_ENABLED ?? "true") !== "false",
};

// Supabase нужен с Фазы 1. Не валим бота, если не задан, — просто
// предупреждаем: команды без БД (/start, /ping) продолжат работать.
export const hasSupabase = Boolean(
  config.supabaseUrl && config.supabaseServiceKey
);

if (!hasSupabase) {
  console.warn(
    "⚠️  SUPABASE_URL / SUPABASE_SERVICE_KEY не заданы — работа с БД отключена.\n" +
      "   Заполни .env и применит миграцию db/migrations/0001_init.sql (см. docs/phase-0-setup.md)."
  );
}
