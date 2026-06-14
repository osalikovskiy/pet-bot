// Chat Pet — точка входа бота.
// Фаза 0: скелет (long polling, /start, /ping).
// Фаза 1: создание питомца в БД при добавлении в чат + /status.
// HTTPS/вебхук не нужен — на прод переедем позже.

import { Bot, InlineKeyboard } from "grammy";
import { config, hasSupabase } from "./config.js";
import { metricsConfig as M } from "./metrics.config.js";
import {
  ensureChatAndPet,
  syncPet,
  getPetByChat,
  recordAction,
  revivePetKeep,
  tryReservePetReply,
  stageLabel,
} from "./pets.js";
import * as ai from "./ai.js";
import { detectMention, matchTriggers, reactionEffect } from "./chat-signals.js";
import { trackMessage, trackReaction, startAggregator, pushMessage, getRecentMessages } from "./chat-activity.js";
import { startScheduler, tickChat, forceBattles } from "./scheduler.js";
import { startApiServer } from "./api.js";
import { markTxPaid } from "./transactions.js";
import * as naming from "./naming.js";

const bot = new Bot(config.botToken);

// Заполняются при старте (onStart) — нужны для детекта упоминаний питомца.
let botUsername = "";
let botId = 0;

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
      "Он живёт за счёт вашего общения: реагирует на сообщения, упоминания и реакции.\n\n" +
      "Тексты сообщений я не храню — только игровые данные."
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
            "Я живу за счёт вашего общения: набираюсь сил, когда чат активен, " +
            "реагирую на упоминания и реакции-эмодзи. Тексты сообщений я не храню — " +
            "только игровые данные.\n\n" +
            "⚙️ Чтобы я слышал чат, сделайте меня администратором (или отключите " +
            "Privacy Mode у бота в @BotFather) и добавьте заново — иначе настройка не применится.\n\n" +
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
      const { pet, dead, dailyLimit, freshContributor, goalCompleted } = await recordAction(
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
      if (dailyLimit) {
        await ctx.reply("Ты уже делал это сегодня 🙂 Дай другим тоже позаботиться о питомце!");
        return;
      }
      const bonus = freshContributor ? "\n✨ +бонус за разнообразие!" : "";
      const emerg = emergency ? "\n🆘 Экстренное кормление — лимит снят!" : "";
      const goal = goalCompleted ? "\n🎯 Цель дня выполнена!" : "";
      await ctx.reply(`${ACTION_REPLY[actionType]}${emerg}${bonus}${goal}\n\n${formatPet(pet)}`);
    } catch (err) {
      console.error(`Ошибка /${command}:`, err);
      await ctx.reply("⚠️ Что-то пошло не так (ошибка БД).");
    }
  });
}

registerAction("feed", "feed");
registerAction("pet", "pet");
registerAction("play", "play");

// --- платежи Telegram Stars ---------------------------------------------

// Подтверждаем оплату (ответить нужно в течение 10 секунд).
bot.on("pre_checkout_query", async (ctx) => {
  try {
    await ctx.answerPreCheckoutQuery(true);
  } catch (err) {
    console.error("pre_checkout_query:", err);
  }
});

// Успешная оплата — выдаём товар. Приходит в личку пользователю; нужный chat_id
// (группа питомца) и товар достаём из транзакции по payload.
bot.on("message:successful_payment", async (ctx) => {
  const sp = ctx.message.successful_payment;
  let payload;
  try {
    payload = JSON.parse(sp.invoice_payload);
  } catch {
    console.error("Не разобрать payload оплаты:", sp.invoice_payload);
    return;
  }

  try {
    const tx = await markTxPaid(payload.t, sp.telegram_payment_charge_id);
    if (!tx) return;
    // защита от повторной выдачи, если апдейт пришёл дважды
    if (tx.previousStatus === "paid") return;

    if (payload.p === "revive_keep") {
      await revivePetKeep(tx.chat_id);
      await ctx.reply("🎉 Спасибо! Питомец воскрешён с сохранением прогресса.");
      try {
        await bot.api.sendMessage(
          tx.chat_id,
          "✨ Питомца воскресили за Stars — он снова с нами!"
        );
      } catch (e) {
        // бот мог быть удалён из чата — не критично
        console.warn("Не удалось написать в чат после оплаты:", e.message);
      }
    }
  } catch (err) {
    console.error("Ошибка выдачи после оплаты:", err);
  }
});

// /name <кличка> — предложить имя питомцу во время фазы сбора.
bot.command("name", async (ctx) => {
  if (!(await ensureGroupWithDb(ctx))) return;
  const suggestion = ctx.match?.trim();
  if (!suggestion) {
    await ctx.reply("Напиши имя для питомца: /name Барсик");
    return;
  }
  try {
    const result = await naming.submitSuggestion(ctx.chat.id, ctx.from.id, suggestion);
    const replies = {
      no_poll: "Голосование за имя ещё не началось — питомец ещё не вылупился?",
      not_collecting: "Сбор имён уже закрыт — сейчас идёт голосование.",
      duplicate: `«${suggestion}» уже есть в списке.`,
      limit: `Ты уже предложил максимум вариантов.`,
      full: "В списке уже 10 вариантов — больше не поместится.",
      too_short: "Слишком короткое имя, минимум 2 символа.",
      ok: `✅ Принято: «${suggestion}»`,
    };
    await ctx.reply(replies[result] ?? "Что-то пошло не так.");
  } catch (err) {
    console.error("Ошибка /name:", err);
    await ctx.reply("⚠️ Не удалось принять предложение (ошибка БД).");
  }
});

// Быстрая проверка живости.
bot.command("ping", (ctx) => ctx.reply("pong 🏓"));

// /tick — принудительный прогон планировщика для этого чата (только dev).
// Удобно тестировать события, не дожидаясь воркера и «утра».
bot.command("tick", async (ctx) => {
  if (config.env === "production") return;
  if (!(await ensureGroupWithDb(ctx))) return;
  try {
    const ok = await tickChat(bot.api, ctx.chat.id);
    if (!ok) await ctx.reply("Питомца нет — добавьте меня в чат заново.");
  } catch (err) {
    console.error("Ошибка /tick:", err);
    await ctx.reply("⚠️ Ошибка прогона событий.");
  }
});

// /battle — принудительный запуск межчатовых баттлов (только dev).
bot.command("battle", async (ctx) => {
  if (config.env === "production") return;
  if (!(await ensureGroupWithDb(ctx))) return;
  try {
    const res = await forceBattles(bot.api);
    if (!res.ran) {
      await ctx.reply(
        res.reason === "not_enough"
          ? "Нужно ≥2 чатов с живыми питомцами для баттла."
          : "Баттлы этой недели уже прошли."
      );
    }
  } catch (err) {
    console.error("Ошибка /battle:", err);
    await ctx.reply("⚠️ Ошибка запуска баттлов.");
  }
});

// --- питомец реагирует на переписку --------------------------------------

const MENTION_REPLIES = [
  "Я тут! 🐣",
  "М? Слышу-слышу 👀",
  "Привет! Кто звал? 🐥",
  "Я здесь и слушаю чат 💛",
];

function isGroupChat(ctx) {
  return ctx.chat?.type === "group" || ctx.chat?.type === "supergroup";
}

// Поток сообщений чата кормит питомца. Тексты не храним — берём только сигналы.
// Команды/оплаты сюда не доходят: их обработчики выше останавливают цепочку.
bot.on("message", async (ctx) => {
  if (!hasSupabase || !isGroupChat(ctx) || ctx.from?.is_bot) return;
  if (ctx.message.successful_payment) return; // подстраховка

  const text = ctx.message.text || ctx.message.caption || "";
  const userId = ctx.from.id;
  const fromName = ctx.from.first_name ?? "Участник";

  let satiety = M.chat.perMessage.satiety;
  let happiness = M.chat.perMessage.happiness;
  let mood = null;

  // ключевые слова/триггеры (смех веселит, ругань пугает)
  for (const t of matchTriggers(text)) {
    satiety += t.effect.satiety ?? 0;
    happiness += t.effect.happiness ?? 0;
    if (t.mood) mood = t.mood;
  }

  // упоминание/тег или ответ на сообщение питомца → он «отзывается»
  const mentioned =
    detectMention(text, { botUsername }) ||
    ctx.message.reply_to_message?.from?.id === botId;
  if (mentioned) happiness += M.mention.happinessBonus;

  // Пишем в буфер ДО обработки упоминания — чтобы само сообщение с тегом
  // тоже попало в контекст (оно уже последнее в буфере).
  if (text) pushMessage(ctx.chat.id, text, fromName);

  trackMessage(ctx.chat.id, userId, { satiety, happiness }, mood, fromName);

  // Реплика на упоминание — под жёстким кулдауном.
  // Читает буфер последних сообщений и отвечает по контексту через AI.
  if (mentioned) {
    try {
      const cooldownMs = M.petReply.cooldownMinutes * 60_000;
      const canReply = cooldownMs === 0 || await tryReservePetReply(ctx.chat.id, cooldownMs);
      if (canReply) {
        let reply = null;
        if (ai.aiEnabled) {
          const pet = await getPetByChat(ctx.chat.id);
          const directText = text
            .replace(new RegExp(`@${botUsername}`, "gi"), "")
            .trim();
          const context = getRecentMessages(ctx.chat.id);
          reply = await ai.contextReply({
            context,
            directText: directText || null,
            character: pet?.character,
            mood: pet?.mood,
            name: pet?.name,
          });
        }
        reply = reply || MENTION_REPLIES[Math.floor(Math.random() * MENTION_REPLIES.length)];
        await ctx.reply(reply, { reply_to_message_id: ctx.message.message_id }).catch(() => {});
      }
    } catch (err) {
      console.error("Ошибка реплики на упоминание:", err.message);
    }
  }
});

// Реакции-эмодзи питомец «ест». Требует allowed_updates: message_reaction.
bot.on("message_reaction", (ctx) => {
  if (!hasSupabase || !isGroupChat(ctx)) return;
  const r = ctx.messageReaction;
  const userId = r.user?.id;
  for (const reaction of r.new_reaction ?? []) {
    if (reaction.type !== "emoji") continue;
    const effect = reactionEffect(reaction.emoji);
    if (effect) trackReaction(ctx.chat.id, userId, effect);
  }
});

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
  // message_reaction не входит в дефолтный набор — перечисляем нужные явно.
  // Сам поток сообщений приходит, только если у бота выключен Privacy Mode
  // или он админ чата (см. CHAT_PET_CONCEPT.md, раздел 3).
  allowed_updates: [
    "message",
    "edited_message",
    "my_chat_member",
    "message_reaction",
    "pre_checkout_query",
  ],
  onStart: (info) => {
    botUsername = info.username;
    botId = info.id;
    startAggregator();
    if (hasSupabase) startScheduler(bot.api);
    console.log(`✅ Бот @${info.username} запущен (long polling)`);
  },
});
