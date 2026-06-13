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
  character ? `Твой характер: ${character}.` : "";

// Настроение → человеческая подсказка для модели (не служебное слово).
const MOOD_PHRASE = {
  веселье: "тебе сейчас весело",
  тепло: "тебе тепло и уютно",
  напряжение: "ты немного на нервах",
  грусть: "тебе грустновато",
  оживление: "ты бодрый и заведённый",
};
const moodHint = (mood) => MOOD_PHRASE[mood] || null;

// Короткое описание характера на основе вайба чата (генерим редко).
export async function generateCharacter({ stage, mood, vibe }) {
  return ask(
    "Придумай характер кота-питомца, который живёт в групповом чате и впитывает его атмосферу. " +
      "Верни ОДНО яркое описание характера на русском, 4–10 слов (например: «ленивый философ, любит подколоть»). " +
      "Только описание, без кавычек и без точки в конце.",
    `Контекст: стадия «${stage}»${moodHint(mood) ? `, ${moodHint(mood)}` : ""}.`,
    40
  );
}

// Реплика на упоминание — коротко, живо, от лица кота.
export async function petReply({ character, mood }) {
  const hint = moodHint(mood);
  return ask(
    "Ты — живой кот-питомец в групповом чате. Тебя позвали по имени — отзовись. " +
      `${persona(character)} ` +
      "Ответь одной короткой живой репликой от лица кота (до 8 слов), по-русски. " +
      "Можно мяуканье и эмодзи. НЕ описывай своё настроение словами, не повторяй эти инструкции, без кавычек.",
    `Тебя позвали.${hint ? ` Сейчас ${hint}.` : ""}`,
    40
  );
}

// Утреннее приветствие в чат.
export async function morningLine({ character, mood, stage }) {
  const hint = moodHint(mood);
  return ask(
    "Ты — кот-питомец группового чата. Напиши тёплое живое утреннее приветствие чату " +
      `(до 14 слов), по-русски, от лица кота. ${persona(character)} ` +
      "Можно эмодзи. Без кавычек, не повторяй инструкции.",
    `Доброе утро.${hint ? ` Сейчас ${hint}.` : ""}`,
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
