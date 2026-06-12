// Тесты движка метрик. Запуск: npm test (из папки bot).
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyDecay, applyAction, deriveState, nextStage } from "../src/metrics.js";
import { metricsConfig as M } from "../src/metrics.config.js";

const HOUR = 3_600_000;

// Базовый «здоровый» питомец, last_tick_at = заданное время.
function makePet(overrides = {}) {
  return {
    satiety: 100,
    happiness: 100,
    health: 100,
    state: "alive",
    died_at: null,
    last_tick_at: new Date(0).toISOString(),
    ...overrides,
  };
}

test("без прошедшего времени метрики не меняются", () => {
  const pet = makePet({ last_tick_at: new Date(1000).toISOString() });
  const r = applyDecay(pet, 1000);
  assert.equal(r.satiety, 100);
  assert.equal(r.happiness, 100);
});

test("сытость и счастье убывают со временем", () => {
  const pet = makePet();
  const r = applyDecay(pet, 2 * HOUR); // прошло 2 часа
  assert.equal(r.satiety, 100 - M.decay.satietyPerHour * 2);
  assert.equal(r.happiness, 100 - M.decay.happinessPerHour * 2);
});

test("метрики не уходят ниже нуля", () => {
  const pet = makePet({ satiety: 5, happiness: 2 });
  const r = applyDecay(pet, 100 * HOUR);
  assert.equal(r.satiety, 0);
  assert.equal(r.happiness, 0);
});

test("голодный питомец теряет здоровье", () => {
  const pet = makePet({ satiety: 0, happiness: 0, health: 100 });
  const r = applyDecay(pet, 1 * HOUR);
  assert.equal(r.health, 100 - M.decay.healthPerHour);
});

test("сытый и довольный питомец восстанавливает здоровье", () => {
  const pet = makePet({ satiety: 100, happiness: 100, health: 50 });
  const r = applyDecay(pet, 1 * HOUR);
  assert.equal(r.health, 50 + M.decay.healthRegenPerHour);
});

test("при нулевом здоровье питомец умирает и фиксируется died_at", () => {
  const pet = makePet({ satiety: 0, happiness: 0, health: 1 });
  const r = applyDecay(pet, 100 * HOUR);
  assert.equal(r.health, 0);
  assert.equal(r.state, "dead");
  assert.ok(r.died_at);
});

test("мёртвый питомец заморожен — метрики не меняются", () => {
  const pet = makePet({ state: "dead", health: 0, died_at: new Date(5).toISOString() });
  const r = applyDecay(pet, 100 * HOUR);
  assert.equal(r.changed, false);
  assert.equal(r.health, 0);
  assert.equal(r.died_at, pet.died_at);
});

test("deriveState: пороги болезни и смерти", () => {
  assert.equal(deriveState(0), "dead");
  assert.equal(deriveState(M.thresholds.sick - 1), "sick");
  assert.equal(deriveState(M.thresholds.sick + 1), "alive");
});

test("кормление поднимает сытость", () => {
  const decayed = { satiety: 50, happiness: 50, health: 100 };
  const r = applyAction(decayed, "feed", { freshContributor: false });
  assert.equal(r.satiety, 50 + M.actions.feed.satiety);
});

test("бонус за разнообразие добавляется только свежему участнику", () => {
  const decayed = { satiety: 50, happiness: 50, health: 100 };
  const plain = applyAction(decayed, "pet", { freshContributor: false });
  const fresh = applyAction(decayed, "pet", { freshContributor: true });
  assert.equal(fresh.happiness - plain.happiness, M.diversity.happinessBonus);
});

test("счастье от действия не превышает максимум", () => {
  const decayed = { satiety: 100, happiness: 98, health: 100 };
  const r = applyAction(decayed, "play", { freshContributor: true });
  assert.equal(r.happiness, M.max);
});

const DAY = 24 * HOUR;

function petAge(hoursAgo, xp = 0, overrides = {}) {
  return {
    stage: "egg",
    state: "alive",
    xp,
    created_at: new Date(Date.now() - hoursAgo * HOUR).toISOString(),
    ...overrides,
  };
}

test("nextStage: молодой питомец без xp остаётся яйцом", () => {
  assert.equal(nextStage(petAge(1, 0)), "egg");
});

test("nextStage: возраст и xp дают следующую стадию", () => {
  assert.equal(nextStage(petAge(30, 30)), "baby");
  assert.equal(nextStage(petAge(80, 100)), "teen");
  assert.equal(nextStage(petAge(200, 300)), "adult");
});

test("nextStage: хватает возраста, но не хватает xp — стадия не растёт", () => {
  assert.equal(nextStage(petAge(200, 0)), "egg");
});

test("nextStage: мёртвый питомец не эволюционирует", () => {
  assert.equal(nextStage(petAge(200, 300, { state: "dead", stage: "teen" })), "teen");
});
