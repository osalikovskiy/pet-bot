// Доступ к данным чатов и питомцев (Фаза 1).
// Пока — только создание при добавлении бота и чтение статуса.
// Ленивый пересчёт метрик появится в Фазе 2.

import { requireDb } from "./db.js";

// Идемпотентно: создаёт чат и питомца, если их ещё нет.
// Возвращает { pet, created } — created=true, если питомец только что рождён.
export async function ensureChatAndPet({ chatId, title }) {
  const db = requireDb();

  // upsert чата (повторное добавление бота не плодит дублей)
  const { error: chatErr } = await db
    .from("chats")
    .upsert({ id: chatId, title }, { onConflict: "id" });
  if (chatErr) throw chatErr;

  // питомец уже есть? (chat_id уникален)
  const { data: existing, error: selErr } = await db
    .from("pets")
    .select("*")
    .eq("chat_id", chatId)
    .maybeSingle();
  if (selErr) throw selErr;

  if (existing) return { pet: existing, created: false };

  // рождаем питомца-яйцо
  const { data: pet, error: insErr } = await db
    .from("pets")
    .insert({ chat_id: chatId })
    .select()
    .single();
  if (insErr) throw insErr;

  return { pet, created: true };
}

// Текущий питомец чата (или null).
export async function getPetByChat(chatId) {
  const db = requireDb();
  const { data, error } = await db
    .from("pets")
    .select("*")
    .eq("chat_id", chatId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// Человекочитаемое название стадии.
const STAGE_LABEL = {
  egg: "🥚 яйцо",
  baby: "🐣 детёныш",
  teen: "🐥 подросток",
  adult: "🐔 взрослый",
};

export function stageLabel(stage) {
  return STAGE_LABEL[stage] ?? stage;
}
