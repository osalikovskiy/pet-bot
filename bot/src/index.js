// Chat Pet — точка входа бота.
// Фаза 0: скелет (long polling, /start, /ping).
// Фаза 1: создание питомца в БД при добавлении в чат + /status.
// HTTPS/вебхук не нужен — на прод переедем позже.

import { Bot, InlineKeyboard } from "grammy";
import { config, hasSupabase } from "./config.js";
import {
  ensureChatAndPet,
  syncPet,
  recordAction,
  stageLabel,
} from "./pets.js";
import { startApiServer } from "./api.js";

const bot = new Bot(config.botToken);

// Кнопка открытия Mini App. В группах web_app-кнопки недоступны, поэтому
// используем deep-link на Mini App с подписанным start_param = chat_id.
// Требует MINIAPP_SHORT_NAME (BotFather → /newapp). Без него кнопки нет.
function appKeyboard(ctx) {
  if (!config.miniappShortName) return undefined;
  const url = `https://t.me/${ctx.me.username}/${config.miniappShortName}?startapp=${ctx.chat.id}`;
  return new InlineKeyboard().url("🐣 Открыть питомца", url);
}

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
            "Откройте Mini App или используйте /status, /feed, /pet, /play.",
          { reply_markup: appKeyboard(ctx) }
        );
      } else {
        await ctx.reply("🐣 Я вернулся! Ваш питомец на месте. /status — как он там.", {
          reply_markup: appKeyboard(ctx),
        });
      }
    } catch (err) {
      console.error("Не удалось создать питомца:", err);
      await ctx.reply(
        "⚠️ Не получилось разбудить питомца (ошибка БД). Админу: проверь логи и миграцию."
      );
    }
  }
});

// Проверка: команда работает в группе и бэкенд подключён.
// Возвращает true, если можно продолжать.
async function ensureGroupWithDb(ctx) {
  const isGroup = ctx.chat.type === "group" || ctx.chat.type === "supergroup";
  if (!isGroup) {
    await ctx.reply("Питомец живёт в групповом чате. Добавь меня в группу 🙂");
    return false;
  }
  if (!hasSupabase) {
    await ctx.reply("Бэкенд не подключён (нет SUPABASE_* в .env).");
    return false;
  }
  return true;
}

const STATE_LABEL = { alive: "здоров", sick: "болеет 🤒", dead: "умер 💀" };

function formatPet(pet) {
  const r = (n) => Math.round(n);
  return (
    `${stageLabel(pet.stage)}${pet.name ? ` «${pet.name}»` : ""}\n` +
    `🍖 Сытость: ${r(pet.satiety)}/100\n` +
    `😊 Счастье: ${r(pet.happiness)}/100\n` +
    `❤️ Здоровье: ${r(pet.health)}/100\n` +
    `Уровень ${pet.level} · ${STATE_LABEL[pet.state] ?? pet.state}`
  );
}

// /status — текущее состояние питомца (с ленивым пересчётом).
bot.command("status", async (ctx) => {
  if (!(await ensureGroupWithDb(ctx))) return;
  try {
    const pet = await syncPet(ctx.chat.id);
    if (!pet) {
      await ctx.reply("Питомца ещё нет. Похоже, меня только что добавили — попробуй ещё раз.");
      return;
    }
    await ctx.reply(formatPet(pet), { reply_markup: appKeyboard(ctx) });
  } catch (err) {
    console.error("Ошибка /status:", err);
    await ctx.reply("⚠️ Не удалось получить статус (ошибка БД).");
  }
});

// Действия над питомцем. Позже переедут в Mini App (Фаза 3),
// пока — команды для проверки ядра метрик.
const ACTION_REPLY = {
  feed: "🍖 Покормили!",
  pet: "🤚 Погладили!",
  play: "🎾 Поиграли!",
};

function registerAction(command, actionType) {
  bot.command(command, async (ctx) => {
    if (!(await ensureGroupWithDb(ctx))) return;
    try {
      const { pet, dead, freshContributor } = await recordAction(
        ctx.chat.id,
        ctx.from.id,
        actionType,
        ctx.from.first_name
      );
      if (!pet) {
        await ctx.reply("Питомца ещё нет — добавьте меня в чат заново.");
        return;
      }
      if (dead) {
        await ctx.reply("💀 Питомец умер. Его уже не покормить — нужно воскрешение (скоро).");
        return;
      }
      const bonus = freshContributor ? "\n✨ +бонус за разнообразие (давно вас не было!)" : "";
      await ctx.reply(`${ACTION_REPLY[actionType]}${bonus}\n\n${formatPet(pet)}`);
    } catch (err) {
      console.error(`Ошибка /${command}:`, err);
      await ctx.reply("⚠️ Что-то пошло не так (ошибка БД).");
    }
  });
}

registerAction("feed", "feed");
registerAction("pet", "pet");
registerAction("play", "play");

// Быстрая проверка живости.
bot.command("ping", (ctx) => ctx.reply("pong 🏓"));

bot.catch((err) => {
  console.error("Ошибка в обработчике:", err);
});

// HTTP API для Mini App (поднимаем рядом с ботом).
if (hasSupabase) {
  startApiServer(bot.api);
} else {
  console.warn("⚠️  API для Mini App не поднят: нет Supabase.");
}

await bot.start({
  onStart: (info) => console.log(`✅ Бот @${info.username} запущен (long polling)`),
});
