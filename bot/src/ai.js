// AI-личность питомца через OpenAI (дешёвая модель, напр. gpt-4o-mini).
// Принципы: коротко (мало токенов), таймаут, и ВСЕГДА мягкий фолбэк —
// при любой ошибке/отсутствии ключа возвращаем null, и вызывающий код
// использует статичный шаблон. AI — улучшение, не зависимость.
//
// Приватность: в промпты уходят только производные (характер, настроение,
// стадия, агрегаты вайба), НЕ сырые сообщения чата.

import OpenAI from "openai";
import { config } from "./config.js";

const client = config.openaiApiKey
  ? new OpenAI({ apiKey: config.openaiApiKey })
  : null;

export const aiEnabled = Boolean(client && config.aiEnabled);

if (!aiEnabled) {
  console.warn("⚠️  AI-личность выключена (нет OPENAI_API_KEY или AI_ENABLED=false) — работают шаблоны.");
}

async function ask(system, user, maxTokens = 80) {
  if (!aiEnabled) return null;
  try {
    const res = await client.chat.completions.create(
      {
        model: config.openaiModel,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        max_tokens: maxTokens,
        temperature: 0.9,
      },
      { timeout: 8000 }
    );
    const text = res.choices?.[0]?.message?.content?.trim();
    return text ? text.replace(/^["«»]+|["«»]+$/g, "") : null;
  } catch (err) {
    console.warn("AI error:", err.message);
    return null;
  }
}

const persona = (character) =>
  character ? `Характер питомца: ${character}.` : "Характер ещё формируется.";

// Короткое описание характера на основе вайба чата (генерим редко).
export async function generateCharacter({ stage, mood, vibe }) {
  return ask(
    "Ты придумываешь характер виртуального питомца-котика, который живёт в групповом чате и впитывает его атмосферу. " +
      "Верни ОДНО короткое описание характера на русском, до 12 слов, без кавычек, без точки в конце.",
    `Стадия: ${stage}. Настроение: ${mood ?? "обычное"}. Вайб чата: ${vibe ?? "пока непонятно"}.`,
    40
  );
}

// Реплика на упоминание — очень коротко, в характере.
export async function petReply({ character, mood }) {
  return ask(
    `Ты — питомец-котик в групповом чате. ${persona(character)} ` +
      "Тебя только что упомянули. Ответь ОЧЕНЬ коротко (до 8 слов), по-русски, в своём характере. " +
      "Можно эмодзи. Без кавычек.",
    `Настроение сейчас: ${mood ?? "обычное"}.`,
    30
  );
}

// Утреннее приветствие в чат.
export async function morningLine({ character, mood, stage }) {
  return ask(
    `Ты — питомец-котик в групповом чате. ${persona(character)} ` +
      "Напиши короткое утреннее приветствие чату (до 14 слов), по-русски, в своём характере. Можно эмодзи. Без кавычек.",
    `Стадия: ${stage}. Настроение: ${mood ?? "обычное"}.`,
    50
  );
}

// Уникальный некролог про этот чат.
export async function necrolog({ name, days, lastCarer, character }) {
  return ask(
    "Ты пишешь трогательный, чуть драматичный, но тёплый некролог для общего питомца группового чата. " +
      "2-3 коротких предложения на русском. Начни со свечи 🕯️. Без кавычек.",
    `Имя: ${name ?? "Питомец"}. Прожил дней: ${days}. ${persona(character)} ` +
      `${lastCarer ? `Последним заботился: ${lastCarer}.` : "Под конец о нём забыли."}`,
    160
  );
}
