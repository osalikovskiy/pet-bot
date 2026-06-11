// Визуал питомца по стадии/состоянию. Пока эмодзи + CSS-анимация;
// позже заменим на Lottie/спрайты (см. docs/roadmap.md, шаг 1).

const STAGE_EMOJI = { egg: "🥚", baby: "🐣", teen: "🐥", adult: "🐔" };
const STAGE_NAME = { egg: "Яйцо", baby: "Детёныш", teen: "Подросток", adult: "Взрослый" };

export function petEmoji(pet) {
  if (pet.state === "dead") return "💀";
  if (pet.state === "sick") return "🤒";
  return STAGE_EMOJI[pet.stage] ?? "🥚";
}

export function stageName(pet) {
  return STAGE_NAME[pet.stage] ?? pet.stage;
}

// Подпись настроения по метрикам.
export function moodText(pet) {
  if (pet.state === "dead") return "Питомца больше нет…";
  if (pet.state === "sick") return "Питомец болеет — срочно покормите!";
  if (pet.satiety < 25) return "Очень голодный 🍽️";
  if (pet.happiness < 25) return "Скучает 😔";
  if (pet.happiness > 80 && pet.satiety > 80) return "Счастлив и сыт! 😍";
  return "В порядке 🙂";
}
