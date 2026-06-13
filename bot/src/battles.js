// Межчатовые баттлы (направление D). Раз в неделю питомцы разных чатов
// соревнуются: счёт считается из прокачки и заботы за неделю. Победитель
// получает бонус. Объединяет ЧАТЫ, а не людей — «потолок роста» из концепта.

import { requireDb } from "./db.js";
import { metricsConfig as M } from "./metrics.config.js";

const DAY_MS = 86_400_000;

// ISO-неделя в виде "2026-W24".
export function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = (d.getUTCDay() + 6) % 7; // Пн=0
  d.setUTCDate(d.getUTCDate() - dayNum + 3); // ближайший четверг
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round((d - firstThursday) / (7 * DAY_MS));
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

// Сколько разных людей заботились за последние 7 дней.
async function weeklyDistinctCarers(chatId) {
  const db = requireDb();
  const since = new Date(Date.now() - 7 * DAY_MS).toISOString().slice(0, 10);
  const { data } = await db
    .from("daily_carers")
    .select("user_id")
    .eq("chat_id", chatId)
    .gte("day", since);
  return new Set((data ?? []).map((r) => r.user_id)).size;
}

// Боевой счёт питомца: прокачка + здоровье + разнообразие участников.
export async function computeScore(chatId, pet) {
  const carers = await weeklyDistinctCarers(chatId);
  const s = M.battles.score;
  return Math.round(
    (pet.level || 1) * s.perLevel +
      (pet.health || 0) +
      carers * s.perCarer +
      (pet.xp || 0) * s.xpFactor
  );
}

async function send(botApi, chatId, text) {
  try {
    await botApi.sendMessage(chatId, text);
  } catch (err) {
    console.warn(`Баттл: не отправить в ${chatId}:`, err.message);
  }
}

async function rewardWinner(chatId) {
  const db = requireDb();
  const { data: pet } = await db
    .from("pets")
    .select("id, happiness, xp")
    .eq("chat_id", chatId)
    .maybeSingle();
  if (!pet) return;
  await db
    .from("pets")
    .update({
      happiness: Math.min(100, (pet.happiness ?? 0) + M.battles.reward.happiness),
      xp: (pet.xp ?? 0) + M.battles.reward.xp,
    })
    .eq("id", pet.id);
}

// Запускает баттлы недели, если ещё не запускали. force игнорирует расписание.
export async function maybeRunWeekly(botApi, { force = false } = {}) {
  const db = requireDb();
  const week = isoWeek();

  if (!force) {
    const now = new Date();
    if (now.getUTCDay() !== M.battles.dayOfWeekUTC || now.getUTCHours() < M.battles.hourUTC) {
      return { ran: false };
    }
  }

  const { data: existing } = await db.from("battles").select("id").eq("week", week).limit(1);
  if (existing?.length) return { ran: false };

  // живые питомцы участвуют
  const { data: pets } = await db
    .from("pets")
    .select("chat_id, level, health, xp, name, state, chats(title)")
    .neq("state", "dead");
  if (!pets || pets.length < 2) return { ran: false, reason: "not_enough" };

  const entries = [];
  for (const p of pets) {
    entries.push({
      chatId: p.chat_id,
      title: p.chats?.title ?? "Другой чат",
      name: p.name,
      score: await computeScore(p.chat_id, p),
    });
  }
  entries.sort(() => Math.random() - 0.5); // перемешиваем перед паровкой

  for (let i = 0; i < entries.length; i += 2) {
    const a = entries[i];
    const b = entries[i + 1];

    if (!b) {
      // нечётный — пропуск недели
      await db.from("battles").insert({
        week, chat_a: a.chatId, chat_b: null, score_a: a.score, winner: a.chatId,
      });
      await send(botApi, a.chatId, "⚔️ Соперника на эту неделю не нашлось — пропуск. Прокачивайте питомца к следующей битве!");
      continue;
    }

    const winner = a.score === b.score ? null : a.score > b.score ? a.chatId : b.chatId;
    await db.from("battles").insert({
      week, chat_a: a.chatId, chat_b: b.chatId, score_a: a.score, score_b: b.score, winner,
    });
    if (winner) await rewardWinner(winner);

    await announce(botApi, a, b, winner);
  }

  return { ran: true, week };
}

async function announce(botApi, a, b, winner) {
  const line = (me, foe, won) =>
    `⚔️ Битва недели: ваш питомец (${me.score}) против «${foe.title}» (${foe.score}).\n` +
    (winner == null
      ? "🤝 Ничья! Прокачивайтесь — в следующий раз дожмёте."
      : won
        ? "🏆 Победа! Питомец получил бонус к счастью и опыту."
        : "😿 В этот раз проигрыш. Чаще заботьтесь — и реванш ваш.");
  await send(botApi, a.chatId, line(a, b, winner === a.chatId));
  await send(botApi, b.chatId, line(b, a, winner === b.chatId));
}

// Последний баттл чата — для Mini App.
export async function getMyBattle(chatId) {
  const db = requireDb();
  const { data } = await db
    .from("battles")
    .select("*")
    .or(`chat_a.eq.${chatId},chat_b.eq.${chatId}`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;

  const iAmA = data.chat_a === chatId;
  const myScore = iAmA ? data.score_a : data.score_b;
  const oppScore = iAmA ? data.score_b : data.score_a;
  const bye = data.chat_b == null;
  const result = bye
    ? "bye"
    : data.winner == null
      ? "draw"
      : data.winner === chatId
        ? "win"
        : "loss";
  return { week: data.week, myScore, oppScore, result };
}
