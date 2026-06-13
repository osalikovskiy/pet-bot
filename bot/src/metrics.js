// Движок метрик. Чистые функции, без БД — отсюда же берутся unit-тесты.
//
// Ключевой принцип: ЛЕНИВЫЙ пересчёт. Метрики не тикаем воркером, а считаем
// при каждом обращении — от last_tick_at до now. См. docs/architecture.md.

import { metricsConfig as M } from "./metrics.config.js";

const clamp = (v) => Math.max(M.min, Math.min(M.max, v));

// Состояние по уровню здоровья.
function deriveState(health) {
  if (health <= 0) return "dead";
  if (health < M.thresholds.sick) return "sick";
  return "alive";
}

// Применяет убывание метрик за прошедшее время. Чистая функция: получает
// текущего питомца, возвращает новые значения полей (не пишет в БД).
// nowMs — отметка времени в миллисекундах (по умолчанию сейчас), удобно для тестов.
export function applyDecay(pet, nowMs = Date.now()) {
  // Мёртвый питомец «заморожен» до воскрешения (Фаза 5).
  if (pet.state === "dead") {
    return {
      satiety: pet.satiety,
      happiness: pet.happiness,
      health: pet.health,
      state: "dead",
      died_at: pet.died_at,
      last_tick_at: new Date(nowMs).toISOString(),
      changed: false,
    };
  }

  const lastMs = new Date(pet.last_tick_at).getTime();
  const hours = Math.max(0, (nowMs - lastMs) / 3_600_000);

  const satiety = clamp(pet.satiety - M.decay.satietyPerHour * hours);
  const happiness = clamp(pet.happiness - M.decay.happinessPerHour * hours);

  // Здоровье: падает, пока голодный; восстанавливается, пока сыт и доволен.
  // Приближение: ориентируемся на сытость/счастье ПОСЛЕ убывания за интервал.
  let health = pet.health;
  if (satiety <= M.thresholds.hungry) {
    health -= M.decay.healthPerHour * hours;
  } else if (happiness >= M.thresholds.happyForRegen) {
    health += M.decay.healthRegenPerHour * hours;
  }
  health = clamp(health);

  const state = deriveState(health);
  const died_at =
    state === "dead" ? pet.died_at ?? new Date(nowMs).toISOString() : null;

  return {
    satiety,
    happiness,
    health,
    state,
    died_at,
    last_tick_at: new Date(nowMs).toISOString(),
    changed: true,
  };
}

// Прибавки за действие поверх уже пересчитанных (decayed) метрик.
// freshContributor — участник давно не проявлялся → бонус к счастью (разнообразие).
// memberCount — размер группы; масштабирует сытость чтобы нужно было несколько человек.
// Возвращает { satiety, happiness, xpGain } — новые значения / приращение xp.
export function applyAction(decayed, actionType, { freshContributor, memberCount } = {}) {
  const a = M.actions[actionType];
  if (!a) throw new Error(`Неизвестное действие: ${actionType}`);

  const diversityBonus = freshContributor ? M.diversity.happinessBonus : 0;

  // Масштабируем прибавку к сытости под размер группы: чем больше участников,
  // тем меньше даёт одно действие — нужно вовлекать больше людей.
  let satietyGain = a.satiety ?? 0;
  if (satietyGain > 0 && memberCount > 0) {
    const { targetRatio, minParticipants } = M.scaling;
    const target = Math.max(minParticipants, Math.round(memberCount * targetRatio));
    satietyGain = (M.decay.satietyPerHour * 24) / target;
  }

  return {
    satiety: clamp(decayed.satiety + satietyGain),
    happiness: clamp(decayed.happiness + (a.happiness ?? 0) + diversityBonus),
    xpGain: a.xp ?? 0,
  };
}

// Стадия, на которой питомец должен быть сейчас, по возрасту и накопленной
// заботе (xp). Возвращает самую высокую достигнутую стадию. Чистая функция.
export function nextStage(pet, nowMs = Date.now()) {
  if (pet.state === "dead") return pet.stage;

  const ageHours = (nowMs - new Date(pet.created_at).getTime()) / 3_600_000;
  const xp = pet.xp ?? 0;

  let stage = "egg";
  for (const step of M.evolution) {
    if (ageHours >= step.minAgeHours && xp >= step.minXp) {
      stage = step.stage;
    } else {
      break; // массив по возрастанию — дальше пороги только выше
    }
  }
  return stage;
}

export { deriveState };
