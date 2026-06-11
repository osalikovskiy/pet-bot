// Разбор сигналов из переписки на лету. Чистые функции, без БД и без хранения
// текста — на выходе только производные (факт упоминания, эффекты, настроение).
// Это и есть «брать сигнал, а не архив» из CHAT_PET_CONCEPT.md (раздел 3).

import { metricsConfig as M } from "./metrics.config.js";

const TRIGGERS = M.triggers.map((t) => ({
  name: t.name,
  re: new RegExp(t.pattern, "iu"),
  effect: t.effect,
  mood: t.mood,
}));

// Упоминание/тег питомца: @username бота в тексте.
export function detectMention(text, { botUsername } = {}) {
  if (!text || !botUsername) return false;
  return text.toLowerCase().includes("@" + botUsername.toLowerCase());
}

// Сработавшие триггеры (смех, любовь, ругань, грусть). Может быть несколько.
export function matchTriggers(text) {
  if (!text) return [];
  return TRIGGERS.filter((t) => t.re.test(text)).map(({ name, effect, mood }) => ({
    name,
    effect,
    mood,
  }));
}

// Эффект реакции-эмодзи (еда/настроение) или null, если эмодзи нам неинтересен.
export function reactionEffect(emoji) {
  return M.reactionFood[emoji] ?? null;
}
