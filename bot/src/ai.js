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

async function ask(system, user, maxTokens = 80, temperature = 0.75, model = config.openaiModel) {
  if (!aiEnabled) return null;
  try {
    const res = await client.chat.completions.create(
      {
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        max_tokens: maxTokens,
        temperature,
      },
      { timeout: 12000 }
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

// Имя + характер для системного промпта.
const intro = ({ name, character } = {}) => {
  let s = "";
  if (name) s += `Тебя зовут ${name}. `;
  if (character) s += `Твой характер: ${character}. `;
  return s;
};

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
export async function petReply({ character, mood, name }) {
  const hint = moodHint(mood);
  return ask(
    "Ты — кот-питомец группового чата. Тебя позвали по имени. " +
      `${intro({ name, character })}` +
      "Ответь ОДНОЙ короткой и естественной фразой от лица кота, грамотным русским языком " +
      "(законченное предложение, до 10 слов). Можно мяуканье и одно эмодзи. " +
      "Не описывай своё настроение словами, не перечисляй действия, без кавычек. " +
      "Пример хорошего ответа: «Мяу! Уже бегу к вам 🐾».",
    `Тебя позвали.${hint ? ` Сейчас ${hint}.` : ""}`,
    40,
    0.7
  );
}

// Утреннее приветствие в чат.
export async function morningLine({ character, mood, stage, name }) {
  const hint = moodHint(mood);
  return ask(
    "Ты — кот-питомец группового чата. Напиши тёплое утреннее приветствие чату: " +
      "ОДНО законченное, естественное предложение грамотным русским языком (до 16 слов), от лица кота. " +
      `${intro({ name, character })}` +
      "Можно одно эмодзи. Без кавычек, без перечислений, не повторяй инструкции. " +
      "Пример: «Доброе утро! Потянулся, умылся лапкой и жду ваших историй 🐾».",
    `Доброе утро.${hint ? ` Сейчас ${hint}.` : ""}`,
    60,
    0.7
  );
}

// 4 клички для голосования за имя.
export async function generateNames({ character, stage }) {
  const text = await ask(
    "Придумай 4 коротких, симпатичных клички для кота-питомца группового чата. " +
      "Верни ТОЛЬКО клички через запятую, по-русски, без нумерации и пояснений. " +
      "Каждая — одно слово, до 14 символов.",
    `Контекст: стадия «${stage}»${character ? `, характер: ${character}` : ""}.`,
    40,
    0.9
  );
  if (!text) return null;
  return text
    .split(/[,\n]+/)
    .map((s) => s.replace(/[^\p{L}\p{N}\s-]/gu, "").trim())
    .filter((s) => s.length >= 2 && s.length <= 14);
}

// Ответ на обращение с учётом контекста чата.
// context — последние сообщения [{ name, text }], directText — что написали питомцу.
// Приватность: тексты уходят в OpenAI но НЕ сохраняются в БД.
export async function contextReply({ context, directText, character, mood, name }) {
  const hint = moodHint(mood);

  // Форматируем контекст чата: последние сообщения как диалог.
  const contextBlock = context.length
    ? context.map((m) => `${m.name}: ${m.text}`).join("\n")
    : null;

  const system =
    "Ты — кот-питомец группового чата, живой участник разговора. " +
    `${intro({ name, character })}` +
    "Отвечай ОДНОЙ короткой фразой (до 15 слов) грамотным русским языком от лица кота. " +
    "Если тебе задали вопрос — ответь на него в образе кота. " +
    "Если просто позвали — отреагируй на тему разговора. " +
    "Можно одно эмодзи, можно мяуканье. Без кавычек, без описания действий. " +
    "Ты часть этого чата — говори естественно, как свой.";

  const userParts = [];
  if (contextBlock) userParts.push(`Последние сообщения чата:\n${contextBlock}`);
  if (directText) userParts.push(`Тебе написали напрямую: «${directText}»`);
  else userParts.push("Тебя просто позвали.");
  if (hint) userParts.push(`Твоё настроение сейчас: ${hint}.`);

  return ask(system, userParts.join("\n\n"), 60, 0.8);
}

// Уникальный некролог про этот чат — на более качественной модели.
export async function necrolog({ name, days, lastCarer, character }) {
  return ask(
    "Ты пишешь трогательный, чуть драматичный, но тёплый и живой некролог для общего питомца группового чата. " +
      "2–3 законченных предложения грамотным русским языком. Начни со свечи 🕯️. " +
      "Передай тёплую грусть и характер питомца, упомяни срок жизни. Без кавычек, без канцелярита.",
    `Имя: ${name ?? "Питомец"}. Прожил дней: ${days}. ${persona(character)} ` +
      `${lastCarer ? `Последним о нём заботился: ${lastCarer}.` : "Под конец о нём, увы, забыли."}`,
    180,
    0.8,
    config.openaiNecrologModel
  );
}
