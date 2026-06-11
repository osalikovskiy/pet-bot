// Chat Pet — точка входа бота (Фаза 0: скелет).
// Пока работает на long polling — HTTPS/вебхук не нужен, удобно для локалки.
// На прод позже переедем на вебхук (Фаза 6 / деплой).

import { Bot } from "grammy";
import { config } from "./config.js";

const bot = new Bot(config.botToken);

// /start в личке — приветствие.
bot.command("start", async (ctx) => {
  await ctx.reply(
    "🥚 Привет! Я — Chat Pet.\n\n" +
      "Добавь меня в групповой чат, и у вашего сообщества появится общий питомец. " +
      "Он живёт, пока вы о нём заботитесь.\n\n" +
      "Я не читаю вашу переписку — питомец питается вашими действиями в игре."
  );
});

// Бота добавили/удалили из группы — реагируем на изменение его членства.
// Полноценное создание питомца появится в Фазе 1; пока просто здороваемся.
bot.on("my_chat_member", async (ctx) => {
  const status = ctx.myChatMember.new_chat_member.status;
  const isGroup =
    ctx.chat.type === "group" || ctx.chat.type === "supergroup";

  if (isGroup && (status === "member" || status === "administrator")) {
    console.log(`➕ Бота добавили в чат ${ctx.chat.id} (${ctx.chat.title})`);
    await ctx.reply(
      "🥚 Всем привет! Теперь у этого чата есть общий питомец.\n" +
        "Я не читаю вашу переписку. Скоро здесь можно будет его покормить."
    );
  }
});

// Любой /ping для быстрой проверки живости.
bot.command("ping", (ctx) => ctx.reply("pong 🏓"));

bot.catch((err) => {
  console.error("Ошибка в обработчике:", err);
});

await bot.start({
  onStart: (info) => console.log(`✅ Бот @${info.username} запущен (long polling)`),
});
