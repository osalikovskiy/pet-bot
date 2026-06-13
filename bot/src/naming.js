// Имя питомца через двухфазное голосование (направление C).
//
// Фаза 1 — «collecting»: бот объявляет сбор предложений, участники пишут /name <кличка>.
// Фаза 2 — «voting»: из собранных вариантов создаётся Telegram Poll на 1 час.
// Если никто ничего не предложил — AI генерит варианты (или берём фолбэк).

import { requireDb } from "./db.js";
import { metricsConfig as M } from "./metrics.config.js";
import * as ai from "./ai.js";

const FALLBACK_NAMES = [
  "Барсик", "Мурзик", "Пушок", "Кекс",
  "Феликс", "Симба", "Тигра", "Маркиз",
];

function pickFallback(count = 4) {
  return [...FALLBACK_NAMES].sort(() => Math.random() - 0.5).slice(0, count);
}

function sanitize(names) {
  const seen = new Set();
  const out = [];
  for (const n of names ?? []) {
    const t = String(n).trim().slice(0, 100);
    const key = t.toLowerCase();
    if (t.length >= 2 && !seen.has(key)) {
      seen.add(key);
      out.push(t);
    }
  }
  return out;
}

export async function getPoll(chatId) {
  const db = requireDb();
  const { data } = await db
    .from("naming_polls")
    .select("*")
    .eq("chat_id", chatId)
    .maybeSingle();
  return data;
}

// Запускает фазу сбора предложений. Сообщает чату что питомец ждёт имени.
export async function startCollecting(botApi, chatId, pet) {
  const db = requireDb();
  if (pet.name) return false;
  if (await getPoll(chatId)) return false;

  await db.from("naming_polls").insert({
    chat_id: chatId,
    poll_id: "",          // заполнится при переходе в voting
    message_id: 0,
    options: [],
    suggestions: [],
    phase: "collecting",
  });

  try {
    await botApi.sendMessage(
      chatId,
      "🐣 Питомец вылупился! Как его назовём?\n\n" +
        `Предлагайте клички в течение 3 часов: /name Барсик\n` +
        `(каждый может предложить до ${M.naming.maxSuggestionsPerUser} вариантов)`
    );
  } catch (err) {
    console.warn("Не удалось отправить сообщение о сборе имён:", err.message);
  }
  return true;
}

// Принимает предложение от участника. Возвращает статус:
// 'ok' | 'no_poll' | 'not_collecting' | 'duplicate' | 'limit'
export async function submitSuggestion(chatId, userId, name) {
  const db = requireDb();
  const poll = await getPoll(chatId);
  if (!poll) return "no_poll";
  if (poll.phase !== "collecting") return "not_collecting";

  const suggestions = poll.suggestions ?? [];

  const trimmed = name.trim().slice(0, 100);
  if (trimmed.length < 2) return "too_short";

  // дубль (без учёта регистра)
  if (suggestions.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) {
    return "duplicate";
  }

  // лимит на пользователя
  const userCount = suggestions.filter((s) => s.userId === userId).length;
  if (userCount >= M.naming.maxSuggestionsPerUser) return "limit";

  // максимум 10 вариантов (ограничение Telegram Poll)
  if (suggestions.length >= 10) return "full";

  const updated = [...suggestions, { name: trimmed, userId }];
  await db
    .from("naming_polls")
    .update({ suggestions: updated })
    .eq("chat_id", chatId);

  return "ok";
}

// Переводит из collecting → voting: создаёт Telegram Poll из собранных имён.
export async function transitionToVoting(botApi, chatId, poll, pet) {
  const db = requireDb();

  // Берём уникальные имена из предложений.
  let names = sanitize((poll.suggestions ?? []).map((s) => s.name));

  // Если предложений мало — добиваем AI или фолбэком.
  if (names.length < 2) {
    const aiNames = ai.aiEnabled
      ? sanitize(await ai.generateNames({ character: pet?.character, stage: pet?.stage }))
      : [];
    const fill = aiNames.length >= 2 ? aiNames : pickFallback(4);
    names = sanitize([...names, ...fill]);
  }
  names = names.slice(0, 10); // Telegram Poll: максимум 10 вариантов

  let msg;
  try {
    msg = await botApi.sendPoll(
      chatId,
      "📛 Выбираем имя питомца! Голосуем:",
      names.map((text) => ({ text })),
      { is_anonymous: true }
    );
  } catch (err) {
    console.warn("Не удалось создать опрос имени:", err.message);
    return false;
  }

  await db
    .from("naming_polls")
    .update({
      phase: "voting",
      poll_id: msg.poll.id,
      message_id: msg.message_id,
      options: names,
      voting_started_at: new Date().toISOString(),
    })
    .eq("chat_id", chatId);

  return true;
}

// Закрывает Telegram Poll и присваивает имя-победитель.
export async function closeNamingPoll(botApi, chatId) {
  const db = requireDb();
  const poll = await getPoll(chatId);
  if (!poll) return null;

  let name = poll.options?.[0] ?? "Питомец";
  try {
    const result = await botApi.stopPoll(chatId, poll.message_id);
    let best = -1;
    for (const o of result.options ?? []) {
      if (o.voter_count > best) {
        best = o.voter_count;
        name = o.text;
      }
    }
  } catch (err) {
    console.warn("stopPoll:", err.message);
  }

  await db.from("pets").update({ name }).eq("chat_id", chatId);
  await db.from("naming_polls").delete().eq("chat_id", chatId);
  return name;
}

export function collectingAgeMinutes(poll) {
  return (Date.now() - new Date(poll.created_at).getTime()) / 60_000;
}

export function votingAgeMinutes(poll) {
  const start = poll.voting_started_at ?? poll.created_at;
  return (Date.now() - new Date(start).getTime()) / 60_000;
}

// Обратная совместимость — используется в старых вызовах scheduler.
export function pollAgeMinutes(poll) {
  return votingAgeMinutes(poll);
}
