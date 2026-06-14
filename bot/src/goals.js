// Цели дня + стрики. Время — в UTC (один день для всех чатов), чтобы не путаться
// с таймзонами. Прогресс копится из действий и активности переписки.
//
// Намеренно НЕ импортирует pets.js (во избежание циклов): награду к питомцу
// применяет напрямую через supabase.

import { requireDb } from "./db.js";
import { metricsConfig as M } from "./metrics.config.js";

const DAY_MS = 86_400_000;
const ACTION_KINDS = ["feed", "pet", "play"];

export function todayUTC() {
  return new Date().toISOString().slice(0, 10);
}
function shiftDay(dayStr, deltaDays) {
  return new Date(new Date(dayStr).getTime() + deltaDays * DAY_MS)
    .toISOString()
    .slice(0, 10);
}
function randint(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function goalLabel(type, target) {
  switch (type) {
    case "care": return `Сделайте ${target} действий заботы`;
    case "diversity": return `${target} разных участников позаботятся о питомце`;
    case "feed": return `Покормите питомца ${target} раз`;
    case "pet": return `Погладьте питомца ${target} раз`;
    case "play": return `Поиграйте с питомцем ${target} раз`;
    default: return `Цель: ${target}`;
  }
}

// Гарантирует наличие цели на сегодня (идемпотентно, с защитой от гонки).
export async function ensureGoal(chatId, day = todayUTC()) {
  const db = requireDb();
  const { data: existing, error } = await db
    .from("goals")
    .select("*")
    .eq("chat_id", chatId)
    .eq("day", day)
    .maybeSingle();
  if (error) throw error;
  if (existing) return existing;

  // Масштабируем цель под размер группы: нужно вовлечь ~30% участников.
  const { data: chat } = await db.from("chats").select("member_count").eq("id", chatId).maybeSingle();
  const memberCount = chat?.member_count ?? 0;
  const { targetRatio, minParticipants } = M.scaling;
  const targetP = Math.max(minParticipants, Math.round((memberCount || minParticipants) * targetRatio));

  const t = M.goals.templates[randint(0, M.goals.templates.length - 1)];
  const raw = t.perParticipant * targetP;
  const target = Math.max(t.min, Math.min(t.max, raw));
  const { data, error: insErr } = await db
    .from("goals")
    .insert({ chat_id: chatId, day, type: t.type, target })
    .select()
    .maybeSingle();
  if (insErr || !data) {
    // гонка: цель создал параллельный вызов — перечитываем
    const { data: again } = await db
      .from("goals")
      .select("*")
      .eq("chat_id", chatId)
      .eq("day", day)
      .maybeSingle();
    return again;
  }
  return data;
}

// Отмечает участника как активного сегодня. Возвращает true, если он новый.
async function registerCarer(chatId, userId, day) {
  const db = requireDb();
  const { data: existing } = await db
    .from("daily_carers")
    .select("user_id")
    .eq("chat_id", chatId)
    .eq("day", day)
    .eq("user_id", userId)
    .maybeSingle();
  if (existing) return false;
  const { error } = await db
    .from("daily_carers")
    .insert({ chat_id: chatId, day, user_id: userId });
  return !error; // при гонке (дубликат) error → считаем не новым
}

async function carerCount(chatId, day) {
  const db = requireDb();
  const { count, error } = await db
    .from("daily_carers")
    .select("user_id", { count: "exact", head: true })
    .eq("chat_id", chatId)
    .eq("day", day);
  if (error) return 0;
  return count ?? 0;
}

// Награда за выполненную цель — буст счастья питомцу.
async function applyReward(chatId) {
  const db = requireDb();
  const { data: pet } = await db
    .from("pets")
    .select("id, happiness")
    .eq("chat_id", chatId)
    .maybeSingle();
  if (!pet) return;
  const happiness = Math.min(100, (pet.happiness ?? 0) + (M.goals.reward.happiness ?? 0));
  await db.from("pets").update({ happiness }).eq("id", pet.id);
}

// Учитывает действие/сообщение участника в счёт цели и стрика.
// kind: 'feed' | 'pet' | 'play' | 'message'. Возвращает { justCompleted }.
export async function bumpGoal(chatId, userId, kind) {
  const db = requireDb();
  const day = todayUTC();
  const goal = await ensureGoal(chatId, day);
  if (!goal) return { justCompleted: false };

  const isNewCarer = await registerCarer(chatId, userId, day);
  if (goal.completed_at) return { justCompleted: false };

  let inc = 0;
  if (goal.type === "diversity") inc = isNewCarer ? 1 : 0;
  else if (goal.type === "care") inc = ACTION_KINDS.includes(kind) ? 1 : 0;
  else inc = goal.type === kind ? 1 : 0; // feed/pet/play
  if (inc === 0) return { justCompleted: false };

  const progress = goal.progress + inc;
  const completed = progress >= goal.target;
  await db
    .from("goals")
    .update({ progress, completed_at: completed ? new Date().toISOString() : null })
    .eq("id", goal.id);

  if (completed) {
    await applyReward(chatId);
    return { justCompleted: true };
  }
  return { justCompleted: false };
}

// Цель + стрик для Mini App / планировщика.
export async function getGoalAndStreak(chatId) {
  const db = requireDb();
  const goal = await ensureGoal(chatId);
  const { data: chat } = await db
    .from("chats")
    .select("streak, best_streak")
    .eq("id", chatId)
    .maybeSingle();
  return {
    goal: goal
      ? {
          id: goal.id,
          type: goal.type,
          target: goal.target,
          progress: goal.progress,
          label: goalLabel(goal.type, goal.target),
          completed: Boolean(goal.completed_at),
          announced: goal.announced,
        }
      : null,
    streak: chat?.streak ?? 0,
    bestStreak: chat?.best_streak ?? 0,
  };
}

export async function markGoalAnnounced(goalId) {
  const db = requireDb();
  await db.from("goals").update({ announced: true }).eq("id", goalId);
}

// Дневной перевод стрика: оценивает вчерашний день, обновляет стрик, создаёт
// цель на сегодня. Выполняется один раз в день (по chats.last_streak_day).
// petAlive — жив ли питомец сейчас. Возвращает { rolled, streak }.
export async function dailyRollover(chatId, petAlive) {
  const db = requireDb();
  const day = todayUTC();

  const { data: chat } = await db
    .from("chats")
    .select("streak, best_streak, last_streak_day")
    .eq("id", chatId)
    .maybeSingle();
  if (!chat) return { rolled: false };
  if (chat.last_streak_day === day) {
    await ensureGoal(chatId, day);
    return { rolled: false, streak: chat.streak ?? 0 };
  }

  // оценка вчерашнего дня
  const yesterday = shiftDay(day, -1);
  const hadCare = (await carerCount(chatId, yesterday)) > 0;
  const newStreak = hadCare && petAlive ? (chat.streak ?? 0) + 1 : 0;
  const best = Math.max(chat.best_streak ?? 0, newStreak);

  await db
    .from("chats")
    .update({ streak: newStreak, best_streak: best, last_streak_day: day })
    .eq("id", chatId);
  await ensureGoal(chatId, day);

  return { rolled: true, streak: newStreak };
}

// Сброс стрика (при смерти питомца).
export async function resetStreak(chatId) {
  const db = requireDb();
  await db.from("chats").update({ streak: 0 }).eq("id", chatId);
}
