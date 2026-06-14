// Доступ к данным чатов и питомцев (Фаза 1).
// Пока — только создание при добавлении бота и чтение статуса.
// Ленивый пересчёт метрик появится в Фазе 2.

import { requireDb } from "./db.js";
import { applyDecay, applyAction } from "./metrics.js";
import { metricsConfig as M } from "./metrics.config.js";
import { bumpGoal } from "./goals.js";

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

// Текущий питомец чата БЕЗ пересчёта (сырая строка из БД, или null).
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

// Ленивый пересчёт: читает питомца, применяет убывание за прошедшее время,
// сохраняет новые значения и возвращает актуального питомца (или null).
export async function syncPet(chatId) {
  const db = requireDb();
  const pet = await getPetByChat(chatId);
  if (!pet) return null;

  const next = applyDecay(pet);
  if (!next.changed) return pet;

  const { data, error } = await db
    .from("pets")
    .update({
      satiety: next.satiety,
      happiness: next.happiness,
      health: next.health,
      state: next.state,
      died_at: next.died_at,
      last_tick_at: next.last_tick_at,
    })
    .eq("id", pet.id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// Действие участника над питомцем: 'feed' | 'pet' | 'play'.
// Сначала ленивый пересчёт, затем прибавки, затем запись + счётчики участника.
// Возвращает { pet, dead, dailyLimit, freshContributor, goalCompleted }.
export async function recordAction(chatId, userId, actionType, name) {
  const db = requireDb();
  const pet = await getPetByChat(chatId);
  if (!pet) return { pet: null };

  const decayed = applyDecay(pet);
  if (decayed.state === "dead") {
    return { pet: { ...pet, ...decayed }, dead: true };
  }

  const member = await getMember(chatId, userId);

  // Суточный лимит: одно действие каждого типа в день (по UTC).
  const today = new Date().toISOString().slice(0, 10);
  const lastAtCol = { feed: "last_feed_at", pet: "last_pet_at", play: "last_play_at" };
  const lastAt = member?.[lastAtCol[actionType]];

  // Экстренное кормление: если питомец при смерти, суточный лимит на feed снят.
  const emergency = actionType === "feed" && decayed.health < M.events.criticalHealthBelow;
  if (lastAt && lastAt.slice(0, 10) === today && !emergency) {
    return { pet: { ...pet, ...decayed }, dailyLimit: true };
  }

  // Бонус за разнообразие — только за ПЕРВОЕ действие дня от этого участника.
  // Иначе один человек может получить бонус 3 раза, разнеся свои 3 действия на 6ч.
  const anyDoneToday =
    member?.last_feed_at?.slice(0, 10) === today ||
    member?.last_pet_at?.slice(0, 10) === today ||
    member?.last_play_at?.slice(0, 10) === today;
  const freshContributor = !anyDoneToday;

  // Размер группы для масштабирования сытости.
  const chat = await getChatRow(chatId);
  const memberCount = chat?.member_count ?? 0;

  const gained = applyAction(decayed, actionType, { freshContributor, memberCount });

  const { data: updated, error } = await db
    .from("pets")
    .update({
      satiety: gained.satiety,
      happiness: gained.happiness,
      health: decayed.health,
      state: decayed.state,
      died_at: decayed.died_at,
      xp: pet.xp + gained.xpGain,
      last_tick_at: decayed.last_tick_at,
    })
    .eq("id", pet.id)
    .select()
    .single();
  if (error) throw error;

  await bumpMember(chatId, userId, actionType, member, name);

  // прогресс цели дня + стрик (счастье-бонус начислится при выполнении)
  let goalCompleted = false;
  try {
    const g = await bumpGoal(chatId, userId, actionType);
    goalCompleted = g.justCompleted;
  } catch (err) {
    console.warn("Ошибка цели дня:", err.message);
  }

  return { pet: updated, dead: false, freshContributor, goalCompleted, emergency };
}

// Бесплатное воскрешение: питомец оживает, но теряет прогресс (уровень/опыт).
// Платное воскрешение с сохранением появится в Фазе 5.
export async function revivePetFree(chatId) {
  const db = requireDb();
  const pet = await getPetByChat(chatId);
  if (!pet) return null;

  const { data, error } = await db
    .from("pets")
    .update({
      satiety: 50,
      happiness: 50,
      health: 50,
      state: "alive",
      level: 1,
      xp: 0,
      stage: "egg", // потеря прогресса — начинаем заново с яйца
      died_at: null,
      last_tick_at: new Date().toISOString(),
      warned_hungry: false,
      warned_critical: false,
      death_announced: false,
    })
    .eq("id", pet.id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// Платное воскрешение (за Stars): питомец оживает БЕЗ потери прогресса.
// Стадия, уровень и опыт сохраняются — восстанавливаем только метрики.
export async function revivePetKeep(chatId) {
  const db = requireDb();
  const pet = await getPetByChat(chatId);
  if (!pet) return null;

  const { data, error } = await db
    .from("pets")
    .update({
      satiety: 60,
      happiness: 60,
      health: 60,
      state: "alive",
      died_at: null,
      last_tick_at: new Date().toISOString(),
      warned_hungry: false,
      warned_critical: false,
      death_announced: false,
      // stage / level / xp НЕ трогаем — в этом и ценность платного воскрешения
    })
    .eq("id", pet.id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// Лидерборд участников чата по суммарной заботе (feed+pet+play).
export async function getLeaderboard(chatId, limit = 10) {
  const db = requireDb();
  const { data, error } = await db
    .from("members")
    .select("user_id, name, feed_count, pet_count, play_count")
    .eq("chat_id", chatId);
  if (error) throw error;

  return (data ?? [])
    .map((m) => ({
      userId: m.user_id,
      name: m.name,
      total: m.feed_count + m.pet_count + m.play_count,
    }))
    .filter((m) => m.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

// --- планировщик событий (Фаза 4) ----------------------------------------

// Точечное обновление полей питомца (флаги, стадия).
export async function updatePet(petId, fields) {
  const db = requireDb();
  const { error } = await db.from("pets").update(fields).eq("id", petId);
  if (error) throw error;
}

// Точечное обновление полей чата (бюджет событий, даты).
export async function updateChat(chatId, fields) {
  const db = requireDb();
  const { error } = await db.from("chats").update(fields).eq("id", chatId);
  if (error) throw error;
}

// Все чаты (для обхода планировщиком).
export async function getActiveChats() {
  const db = requireDb();
  const { data, error } = await db.from("chats").select("*");
  if (error) throw error;
  return data ?? [];
}

// Одна строка чата.
export async function getChatRow(chatId) {
  const db = requireDb();
  const { data, error } = await db
    .from("chats")
    .select("*")
    .eq("id", chatId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// Кто последним проявлял заботу — для некролога.
export async function getLastCarer(chatId) {
  const db = requireDb();
  const { data, error } = await db
    .from("members")
    .select("name, last_action_at")
    .eq("chat_id", chatId)
    .not("last_action_at", "is", null)
    .order("last_action_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// --- активность переписки --------------------------------------------------

const clampMetric = (v) => Math.max(M.min, Math.min(M.max, v));

// Прибавки от активности чата (агрегированные за окно). Ленивый пересчёт + еда.
// Мёртвый питомец не ест. mood — текущий вайб (или null, не трогаем).
export async function applyActivityGains(chatId, gains, mood) {
  const db = requireDb();
  const pet = await getPetByChat(chatId);
  if (!pet) return null;

  const decayed = applyDecay(pet);
  if (decayed.state === "dead") return null;

  const update = {
    satiety: clampMetric(decayed.satiety + (gains.satiety ?? 0)),
    happiness: clampMetric(decayed.happiness + (gains.happiness ?? 0)),
    health: decayed.health,
    state: decayed.state,
    died_at: decayed.died_at,
    last_tick_at: decayed.last_tick_at,
  };
  if (mood) update.mood = mood;

  const { data, error } = await db
    .from("pets")
    .update(update)
    .eq("id", pet.id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// Батч-инкремент счётчика сообщений участников за окно.
// byUser: Map<userId, { count, name }>. Текст сообщений не сохраняем.
export async function bumpMemberMessages(chatId, byUser) {
  const db = requireDb();
  for (const [userId, info] of byUser) {
    const m = await getMember(chatId, userId);
    await db.from("members").upsert(
      {
        chat_id: chatId,
        user_id: userId,
        name: info.name ?? m?.name ?? null,
        feed_count: m?.feed_count ?? 0,
        pet_count: m?.pet_count ?? 0,
        play_count: m?.play_count ?? 0,
        message_count: (m?.message_count ?? 0) + info.count,
        last_action_at: new Date().toISOString(),
      },
      { onConflict: "chat_id,user_id" }
    );
  }
}

// Антиспам-кулдаун ответов питомца в чат. Возвращает true и «занимает» слот,
// если с прошлой реплики прошло больше cooldownMs; иначе false.
export async function tryReservePetReply(chatId, cooldownMs) {
  const db = requireDb();
  const { data: chat, error } = await db
    .from("chats")
    .select("last_pet_reply_at")
    .eq("id", chatId)
    .maybeSingle();
  if (error) throw error;

  const last = chat?.last_pet_reply_at
    ? new Date(chat.last_pet_reply_at).getTime()
    : 0;
  if (Date.now() - last < cooldownMs) return false;

  await db
    .from("chats")
    .update({ last_pet_reply_at: new Date().toISOString() })
    .eq("id", chatId);
  return true;
}

// --- участники -----------------------------------------------------------

async function getMember(chatId, userId) {
  const db = requireDb();
  const { data, error } = await db
    .from("members")
    .select("*")
    .eq("chat_id", chatId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

const ACTION_COLUMN = {
  feed: "feed_count",
  pet: "pet_count",
  play: "play_count",
};

const LAST_ACTION_COL = {
  feed: "last_feed_at",
  pet: "last_pet_at",
  play: "last_play_at",
};

// Инкремент счётчика действия участника + отметка времени (read-modify-write).
async function bumpMember(chatId, userId, actionType, existing, name) {
  const db = requireDb();
  const col = ACTION_COLUMN[actionType];
  const now = new Date().toISOString();
  const row = {
    chat_id: chatId,
    user_id: userId,
    name: name ?? existing?.name ?? null,
    feed_count: existing?.feed_count ?? 0,
    pet_count: existing?.pet_count ?? 0,
    play_count: existing?.play_count ?? 0,
    last_action_at: now,
  };
  row[col] = (existing?.[col] ?? 0) + 1;
  row[LAST_ACTION_COL[actionType]] = now;

  const { error } = await db
    .from("members")
    .upsert(row, { onConflict: "chat_id,user_id" });
  if (error) throw error;
}

// Какие действия пользователь уже сделал сегодня (UTC). Для Mini App — дизейблим кнопки.
export async function getUserDoneToday(chatId, userId) {
  const member = await getMember(chatId, userId);
  const today = new Date().toISOString().slice(0, 10);
  return {
    feed: member?.last_feed_at?.slice(0, 10) === today,
    pet: member?.last_pet_at?.slice(0, 10) === today,
    play: member?.last_play_at?.slice(0, 10) === today,
  };
}

// Обновляет member_count чата через Telegram API. Вызывается планировщиком раз в день.
export async function refreshMemberCount(botApi, chatId) {
  try {
    const count = await botApi.getChatMemberCount(chatId);
    await updateChat(chatId, { member_count: count });
  } catch (err) {
    console.warn(`Не удалось получить member_count для ${chatId}:`, err.message);
  }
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
