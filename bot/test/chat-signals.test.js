// Тесты детекторов сигналов из переписки. Запуск: npm test (из bot).
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectMention, matchTriggers, reactionEffect } from "../src/chat-signals.js";

test("detectMention находит @username бота (без регистра)", () => {
  assert.equal(detectMention("привет @MyPetBot как дела", { botUsername: "MyPetBot" }), true);
  assert.equal(detectMention("привет @mypetbot", { botUsername: "MyPetBot" }), true);
});

test("detectMention без упоминания и без имени бота — false", () => {
  assert.equal(detectMention("обычное сообщение", { botUsername: "MyPetBot" }), false);
  assert.equal(detectMention("@MyPetBot", {}), false);
  assert.equal(detectMention("", { botUsername: "MyPetBot" }), false);
});

test("matchTriggers ловит смех и даёт позитивный эффект", () => {
  const hits = matchTriggers("ахахах ну ты даёшь");
  assert.ok(hits.some((t) => t.name === "laughter"));
  assert.ok(hits.find((t) => t.name === "laughter").effect.happiness > 0);
});

test("matchTriggers ловит ругань с негативным эффектом и настроением", () => {
  const hits = matchTriggers("меня это жутко бесит");
  const anger = hits.find((t) => t.name === "anger");
  assert.ok(anger);
  assert.ok(anger.effect.happiness < 0);
  assert.equal(anger.mood, "напряжение");
});

test("matchTriggers на нейтральном тексте пуст", () => {
  assert.deepEqual(matchTriggers("сегодня встреча в три часа"), []);
});

test("reactionEffect различает позитивные и негативные эмодзи", () => {
  assert.ok(reactionEffect("🔥").happiness > 0);
  assert.ok(reactionEffect("🤮").happiness < 0);
  assert.equal(reactionEffect("🗿"), null);
});
