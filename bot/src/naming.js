// Имя питомца через голосование в чате (направление C).
// При вылуплении бот шлёт опрос с кличками; через время закрывает его и
// присваивает имя-победитель. AI генерит клички, есть статичный фолбэк.

import { requireDb } from "./db.js";
import * as ai from "./ai.js";

const FALLBACK_NAMES = [
  "Барсик", "Мурзик", "Пушок", "Кекс",
  "Феликс", "Симба", "Тигра", "Маркиз",
];

function pickFallback() {
  return [...FALLBACK_NAMES].sort(() => Math.random() - 0.5).slice(0, 4);
}

// Уникализируем и валидируем опции под ограничения Telegram (2–10, ≤100 симв).
function sanitize(names) {
  const seen = new Set();
  const out = [];
  for (const n of names ?? []) {
    const t = n.trim().slice(0, 100);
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

// Создаёт голосование, если у питомца ещё нет имени и опроса.
export async function createNamingPoll(botApi, chatId, pet) {
  const db = requireDb();
  if (pet.name) return false;
  if (await getPoll(chatId)) return false;

  let names = ai.aiEnabled
    ? sanitize(await ai.generateNames({ character: pet.character, stage: pet.stage }))
    : [];
  if (names.length < 2) names = pickFallback();
  names = names.slice(0, 4);

  let msg;
  try {
    // Bot API 7+: опции — объекты { text }.
    msg = await botApi.sendPoll(
      chatId,
      "🐣 Как назовём питомца?",
      names.map((text) => ({ text })),
      { is_anonymous: true }
    );
  } catch (err) {
    console.warn("Не удалось создать опрос имени:", err.message);
    return false;
  }

  await db.from("naming_polls").insert({
    chat_id: chatId,
    poll_id: msg.poll.id,
    message_id: msg.message_id,
    options: names,
  });
  return true;
}

// Закрывает голосование и присваивает имя-победитель. Возвращает имя или null.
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
    // опрос мог быть уже закрыт/удалён — берём первую опцию
    console.warn("stopPoll:", err.message);
  }

  await db.from("pets").update({ name }).eq("chat_id", chatId);
  await db.from("naming_polls").delete().eq("chat_id", chatId);
  return name;
}

export function pollAgeMinutes(poll) {
  return (Date.now() - new Date(poll.created_at).getTime()) / 60_000;
}
