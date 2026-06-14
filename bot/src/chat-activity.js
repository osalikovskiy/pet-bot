// Оконный агрегатор активности чата. Накапливает сигналы в памяти и раз в окно
// (flushIntervalSeconds) одним апдейтом применяет их к питомцу. Так мы не пишем
// в БД на каждое сообщение и не упираемся в rate limits (CHAT_PET_CONCEPT.md, р.7).

import { metricsConfig as M } from "./metrics.config.js";
import { applyActivityGains, bumpMemberMessages } from "./pets.js";

// chatId -> { satiety, happiness, messages, distinct:Set, byUser:Map, mood }
const pending = new Map();

// Буфер последних сообщений для AI-контекста. Не хранится в БД — только в памяти.
// chatId -> [{ name, text }], максимум MESSAGE_BUFFER_SIZE записей (FIFO).
const MESSAGE_BUFFER_SIZE = 10;
const messageBuffer = new Map();

export function pushMessage(chatId, text, name) {
  if (!text?.trim()) return;
  let buf = messageBuffer.get(chatId);
  if (!buf) { buf = []; messageBuffer.set(chatId, buf); }
  buf.push({ name: name ?? "Участник", text: text.slice(0, 300) });
  if (buf.length > MESSAGE_BUFFER_SIZE) buf.shift();
}

// Возвращает копию буфера (без последнего сообщения — оно передаётся отдельно).
export function getRecentMessages(chatId) {
  return [...(messageBuffer.get(chatId) ?? [])];
}
let timer = null;

function bucket(chatId) {
  let b = pending.get(chatId);
  if (!b) {
    b = { satiety: 0, happiness: 0, messages: 0, distinct: new Set(), byUser: new Map(), mood: null };
    pending.set(chatId, b);
  }
  return b;
}

// Учесть сообщение: базовый корм + эффекты триггеров/упоминания (уже сложены в gains).
export function trackMessage(chatId, userId, gains, mood, name) {
  const b = bucket(chatId);
  b.satiety += gains.satiety ?? 0;
  b.happiness += gains.happiness ?? 0;
  b.messages += 1;
  b.distinct.add(userId);
  const cur = b.byUser.get(userId);
  b.byUser.set(userId, { count: (cur?.count ?? 0) + 1, name: name ?? cur?.name });
  if (mood) b.mood = mood;
}

// Учесть реакцию-эмодзи (питомец её «ест»).
export function trackReaction(chatId, userId, effect) {
  const b = bucket(chatId);
  b.satiety += effect.satiety ?? 0;
  b.happiness += effect.happiness ?? 0;
  if (userId != null) b.distinct.add(userId);
}

async function flush() {
  const entries = [...pending.entries()];
  pending.clear();

  for (const [chatId, b] of entries) {
    try {
      let satiety = b.satiety;
      let happiness = b.happiness;
      let mood = b.mood;

      // Всплеск активности → буст и «оживление».
      const burst = M.chat.burst;
      if (b.messages >= burst.minMessages && b.distinct.size >= burst.minDistinct) {
        satiety += burst.satietyBonus;
        happiness += burst.happinessBonus;
        mood = burst.mood;
      }

      // Потолок прибавок за окно (анти-флуд одним человеком).
      const cap = M.chat.maxGainPerFlush;
      satiety = Math.min(satiety, cap.satiety);
      happiness = Math.max(-cap.happiness, Math.min(happiness, cap.happiness));

      if (satiety !== 0 || happiness !== 0 || mood) {
        await applyActivityGains(chatId, { satiety, happiness }, mood);
      }
      if (b.byUser.size > 0) {
        await bumpMemberMessages(chatId, b.byUser);
        // Сообщения кормят питомца пассивно (gains выше), но не засчитываются
        // как «забота» — только feed/pet/play двигают цели и разнообразие.
      }
    } catch (err) {
      console.error(`Ошибка флаша активности чата ${chatId}:`, err.message);
    }
  }
}

export function startAggregator() {
  if (timer) return;
  timer = setInterval(flush, M.chat.flushIntervalSeconds * 1000);
  timer.unref?.(); // не держим процесс живым ради таймера
}
