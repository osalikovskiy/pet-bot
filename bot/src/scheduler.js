// Планировщик пуш-событий (Фаза 4). Единственное, ради чего нужен воркер:
// проактивные сообщения в чат (утро, голод, при смерти, эволюция, некролог).
// Метрики при этом считаются лениво (syncPet), не воркером.
//
// Антиспам: «фоновых» событий (утро/голод/при смерти) — не больше
// maxAmbientPerDay в день на чат. Смерть и эволюция важны и идут вне лимита,
// каждое — строго один раз благодаря флагам в БД.

import { metricsConfig as M } from "./metrics.config.js";
import {
  syncPet,
  updatePet,
  updateChat,
  getActiveChats,
  getChatRow,
  getLastCarer,
  refreshMemberCount,
} from "./pets.js";
import { nextStage } from "./metrics.js";
import * as tpl from "./events.js";
import * as ai from "./ai.js";
import * as goals from "./goals.js";
import * as naming from "./naming.js";
import * as battles from "./battles.js";

let timer = null;

function ageDays(pet) {
  return Math.max(1, Math.floor((Date.now() - new Date(pet.created_at).getTime()) / 86_400_000));
}

// Текущий час по таймзоне чата (с фолбэком на UTC при кривой tz).
function localHour(tz) {
  try {
    const s = new Intl.DateTimeFormat("en-US", {
      timeZone: tz || "UTC",
      hour: "numeric",
      hour12: false,
    }).format(new Date());
    return Number(s) % 24;
  } catch {
    return new Date().getUTCHours();
  }
}

// Сегодняшняя дата (YYYY-MM-DD) по таймзоне чата.
function todayStr(tz) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

async function send(botApi, chatId, text) {
  try {
    await botApi.sendMessage(chatId, text);
    return true;
  } catch (err) {
    console.warn(`Не удалось отправить событие в чат ${chatId}:`, err.message);
    return false;
  }
}

// Проверяет одного питомца и при необходимости шлёт события.
// force=true (из /tick) игнорирует лимиты и час утра — для отладки.
export async function runChecksForChat(botApi, chat, pet, { force = false } = {}) {
  const day = todayStr(chat.timezone);

  // локальный счётчик фонового бюджета на сегодня
  let ambient = chat.events_date === day ? chat.events_count ?? 0 : 0;
  const canAmbient = () => force || (!chat.quiet_mode && ambient < M.events.maxAmbientPerDay);
  const spendAmbient = async () => {
    ambient += 1;
    await updateChat(chat.id, {
      events_count: ambient,
      events_date: day,
      last_event_at: new Date().toISOString(),
    });
  };

  // 1) Смерть + некролог — один раз, вне лимита. Сбрасываем стрик.
  if (pet.state === "dead") {
    if (!pet.death_announced) {
      const carer = await getLastCarer(chat.id);
      const aiText = ai.aiEnabled
        ? await ai.necrolog({
            name: pet.name,
            days: ageDays(pet),
            lastCarer: carer?.name,
            character: pet.character,
          })
        : null;
      if (await send(botApi, chat.id, aiText || tpl.necrolog(pet, carer))) {
        await updatePet(pet.id, { death_announced: true });
        await goals.resetStreak(chat.id).catch(() => {});
      }
    }
    return; // мёртвый — остальные события не нужны
  }

  const petUpdates = {};

  // 0) Характер питомца (генерим один раз через AI, кладём в БД).
  if (ai.aiEnabled && !pet.character) {
    const character = await ai.generateCharacter({ stage: pet.stage, mood: pet.mood });
    if (character) {
      await updatePet(pet.id, { character });
      pet.character = character;
    }
  }

  // Имя питомца — двухфазное голосование: сбор предложений → Telegram Poll.
  try {
    if (!pet.name) {
      const poll = await naming.getPoll(chat.id);
      if (!poll) {
        await naming.startCollecting(botApi, chat.id, pet);
      } else if (poll.phase === "collecting") {
        if (force || naming.collectingAgeMinutes(poll) >= M.naming.collectingMinutes) {
          await naming.transitionToVoting(botApi, chat.id, poll, pet);
        }
      } else {
        if (force || naming.votingAgeMinutes(poll) >= M.naming.closeAfterMinutes) {
          const name = await naming.closeNamingPoll(botApi, chat.id);
          if (name) {
            await send(botApi, chat.id, `🎉 Питомца назвали: ${name}!`);
            pet.name = name;
          }
        }
      }
    }
  } catch (err) {
    console.warn("Ошибка голосования за имя:", err.message);
  }

  // Перевод стрика на новый день + создание цели на сегодня.
  try {
    await goals.dailyRollover(chat.id, true);
  } catch (err) {
    console.warn("Ошибка перевода стрика:", err.message);
  }

  // Объявление о выполненной цели дня — один раз, вне фонового лимита.
  try {
    const gs = await goals.getGoalAndStreak(chat.id);
    if (gs.goal?.completed && !gs.goal.announced) {
      if (await send(botApi, chat.id, `🎉 Цель дня выполнена: ${gs.goal.label}! Питомец доволен 💛`)) {
        await goals.markGoalAnnounced(gs.goal.id);
      }
    }
  } catch (err) {
    console.warn("Ошибка объявления цели:", err.message);
  }

  // 2) Эволюция — вне лимита, один раз на стадию.
  const target = nextStage(pet);
  if (target !== pet.stage) {
    await updatePet(pet.id, { stage: target });
    await send(botApi, chat.id, tpl.evolution(pet, target));
    pet.stage = target;
  }

  // 3а) Агония — SOS каждые sosIntervalMinutes, вне фонового бюджета.
  // Экстренное кормление от любого участника снимает суточный лимит (см. pets.js).
  if (pet.health < M.events.agonyHealthBelow) {
    const lastSos = pet.last_sos_at ? new Date(pet.last_sos_at).getTime() : 0;
    const sosDue = force || Date.now() - lastSos >= M.events.sosIntervalMinutes * 60_000;
    if (sosDue) {
      if (await send(botApi, chat.id, tpl.sos(pet))) {
        await updatePet(pet.id, { last_sos_at: new Date().toISOString() });
      }
    }
  }

  // 3б) При смерти (критическое здоровье) — разовое предупреждение.
  if (pet.health < M.events.criticalHealthBelow) {
    if (!pet.warned_critical && canAmbient()) {
      if (await send(botApi, chat.id, tpl.critical(pet))) {
        petUpdates.warned_critical = true;
        await spendAmbient();
      }
    }
  } else if (
    pet.warned_critical &&
    pet.health > M.events.criticalHealthBelow + M.events.recoverBuffer
  ) {
    petUpdates.warned_critical = false; // оправился — снимаем флаг
  }

  // 4) Голод (не дублируем, если только что предупредили о критическом).
  if (pet.satiety < M.events.hungerSatietyBelow) {
    if (!pet.warned_hungry && !petUpdates.warned_critical && canAmbient()) {
      if (await send(botApi, chat.id, tpl.hunger(pet))) {
        petUpdates.warned_hungry = true;
        await spendAmbient();
      }
    }
  } else if (
    pet.warned_hungry &&
    pet.satiety > M.events.hungerSatietyBelow + M.events.recoverBuffer
  ) {
    petUpdates.warned_hungry = false;
  }

  // 5) Утреннее пробуждение — раз в день (AI-реплика + цель дня + стрик).
  const morningDue =
    chat.last_morning_at !== day &&
    (force || localHour(chat.timezone) >= M.events.morningHour);

  // Обновляем количество участников раз в день вместе с утренним тиком.
  if (morningDue || force) {
    await refreshMemberCount(botApi, chat.id);
  }

  if (morningDue && canAmbient()) {
    const aiText = ai.aiEnabled
      ? await ai.morningLine({ character: pet.character, mood: pet.mood, stage: pet.stage, name: pet.name })
      : null;
    let text = aiText || tpl.morning(pet);
    try {
      const gs = await goals.getGoalAndStreak(chat.id);
      if (gs.goal) text += `\n🎯 Цель дня: ${gs.goal.label}`;
      if (gs.streak > 0) text += `\n🔥 Стрик: ${gs.streak} дн.`;
    } catch {
      // если цели недоступны — просто шлём приветствие
    }
    if (await send(botApi, chat.id, text)) {
      await updateChat(chat.id, { last_morning_at: day });
      await spendAmbient();
    }
  }

  if (Object.keys(petUpdates).length) await updatePet(pet.id, petUpdates);
}

// Один прогон по всем чатам.
async function tick(botApi) {
  try {
    const chats = await getActiveChats();
    for (const chat of chats) {
      try {
        const pet = await syncPet(chat.id);
        if (pet) await runChecksForChat(botApi, chat, pet);
      } catch (err) {
        console.error(`Ошибка проверки чата ${chat.id}:`, err.message);
      }
    }
    // межчатовые баттлы — раз в неделю (по расписанию внутри)
    await battles.maybeRunWeekly(botApi);
  } catch (err) {
    console.error("Ошибка прогона планировщика:", err.message);
  }
}

// Принудительный запуск баттлов (для /battle в дев-режиме).
export async function forceBattles(botApi) {
  return battles.maybeRunWeekly(botApi, { force: true });
}

export function startScheduler(botApi) {
  if (timer) return;
  timer = setInterval(() => tick(botApi), M.events.schedulerIntervalMinutes * 60_000);
  timer.unref?.();
}

// Принудительная проверка одного чата (для команды /tick в дев-режиме).
export async function tickChat(botApi, chatId) {
  const chat = await getChatRow(chatId);
  if (!chat) return false;
  const pet = await syncPet(chatId);
  if (!pet) return false;
  await runChecksForChat(botApi, chat, pet, { force: true });
  return true;
}
