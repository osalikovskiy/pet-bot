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
} from "./pets.js";
import { nextStage } from "./metrics.js";
import * as tpl from "./events.js";

let timer = null;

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

  // 1) Смерть + некролог — один раз, вне лимита.
  if (pet.state === "dead") {
    if (!pet.death_announced) {
      const carer = await getLastCarer(chat.id);
      if (await send(botApi, chat.id, tpl.necrolog(pet, carer))) {
        await updatePet(pet.id, { death_announced: true });
      }
    }
    return; // мёртвый — остальные события не нужны
  }

  const petUpdates = {};

  // 2) Эволюция — вне лимита, один раз на стадию.
  const target = nextStage(pet);
  if (target !== pet.stage) {
    await updatePet(pet.id, { stage: target });
    await send(botApi, chat.id, tpl.evolution(pet, target));
    pet.stage = target;
  }

  // 3) При смерти (критическое здоровье).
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

  // 5) Утреннее пробуждение — раз в день.
  const morningDue =
    chat.last_morning_at !== day &&
    (force || localHour(chat.timezone) >= M.events.morningHour);
  if (morningDue && canAmbient()) {
    if (await send(botApi, chat.id, tpl.morning(pet))) {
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
  } catch (err) {
    console.error("Ошибка прогона планировщика:", err.message);
  }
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
