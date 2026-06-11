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
};
