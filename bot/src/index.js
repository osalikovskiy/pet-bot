// Chat Pet — точка входа бота.
// Фаза 0: скелет (long polling, /start, /ping).
// Фаза 1: создание питомца в БД при добавлении в чат + /status.
// HTTPS/вебхук не нужен — на прод переедем позже.

import { Bot } from "grammy";
import { config, hasSupabase } from "./config.js";
import { ensureChatAndPet, getPetByChat, stageLabel } from "./pets.js";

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
bot.on("my_chat_member", async (ctx) => {
  const status = ctx.myChatMember.new_chat_member.status;
  const isGroup = ctx.chat.type === "group" || ctx.chat.type === "supergroup";
  if (!isGroup) return;

  // удалили/кикнули бота
  if (status === "left" || status === "kicked") {
    console.log(`➖ Бота убрали из чата ${ctx.chat.id}`);
    return;
  }

  // добавили как участника или админа
  if (status === "member" || status === "administrator") {
    console.log(`➕ Бота добавили в чат ${ctx.chat.id} (${ctx.chat.title})`);

    if (!hasSupabase) {
      await ctx.reply(
        "🥚 Привет! Питомец почти готов, но бэкенд ещё не подключён. " +
          "(Админу: задай SUPABASE_* в .env.)"
      );
      return;
    }

    try {
      const { created } = await ensureChatAndPet({
        chatId: ctx.chat.id,
        title: ctx.chat.title,
      });

      if (created) {
        await ctx.reply(
          "🥚 Всем привет! У этого чата появился общий питомец — пока что яйцо.\n\n" +
            "Заботьтесь о нём вместе, и он вылупится и вырастет. " +
            "Я не читаю вашу переписку.\n\n" +
            "Команда /status покажет, как он себя чувствует."
        );
      } else {
        await ctx.reply("🐣 Я вернулся! Ваш питомец на месте. /status — как он там.");
      }
    } catch (err) {
      console.error("Не удалось создать питомца:", err);
      await ctx.reply(
        "⚠️ Не получилось разбудить питомца (ошибка БД). Админу: проверь логи и миграцию."
      );
    }
  }
});

// /status — текущее состояние питомца (работает в группе).
bot.command("status", async (ctx) => {
  const isGroup = ctx.chat.type === "group" || ctx.chat.type === "supergroup";
  if (!isGroup) {
    await ctx.reply("Питомец живёт в групповом чате. Добавь меня в группу 🙂");
    return;
  }
  if (!hasSupabase) {
    await ctx.reply("Бэкенд не подключён (нет SUPABASE_* в .env).");
    return;
  }

  try {
    const pet = await getPetByChat(ctx.chat.id);
    if (!pet) {
      await ctx.reply("Питомца ещё нет. Похоже, меня только что добавили — попробуй ещё раз.");
      return;
    }
    const r = (n) => Math.round(n);
    await ctx.reply(
      `${stageLabel(pet.stage)}${pet.name ? ` «${pet.name}»` : ""}\n` +
        `🍖 Сытость: ${r(pet.satiety)}/100\n` +
        `😊 Счастье: ${r(pet.happiness)}/100\n` +
        `❤️ Здоровье: ${r(pet.health)}/100\n` +
        `Уровень ${pet.level} · состояние: ${pet.state}`
    );
  } catch (err) {
    console.error("Ошибка /status:", err);
    await ctx.reply("⚠️ Не удалось получить статус (ошибка БД).");
  }
});

// Быстрая проверка живости.
bot.command("ping", (ctx) => ctx.reply("pong 🏓"));

bot.catch((err) => {
  console.error("Ошибка в обработчике:", err);
});

await bot.start({
  onStart: (info) => console.log(`✅ Бот @${info.username} запущен (long polling)`),
});
