// Тексты пуш-событий питомца. Чистые функции — никакой БД, легко менять тон.
// Жёсткий лимит на частоту задаёт scheduler.js (антиспам).

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function pluralRu(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}

function ageDays(pet) {
  const ms = Date.now() - new Date(pet.created_at).getTime();
  return Math.max(1, Math.floor(ms / 86_400_000));
}

const petName = (pet) => (pet.name ? `«${pet.name}»` : "Питомец");

// Утреннее пробуждение — одно короткое сообщение.
export function morning(pet) {
  return pick([
    "🌅 Доброе утро! Питомец потянулся и ждёт вашего общения.",
    "☀️ Питомец проснулся и в хорошем настроении. Как спалось?",
    "🐣 Новый день! Питомец готов расти вместе с вами.",
  ]);
}

// Голод — зовём покормить.
export function hunger(pet) {
  return pick([
    `🍖 В животе урчит… покормите питомца! (сытость ${Math.round(pet.satiety)}/100)`,
    "🥺 Питомец проголодался. Загляните в Mini App или /feed.",
    "😟 Кажется, кто-то давно не ел. Питомец ждёт еды.",
  ]);
}

// При смерти — последнее предупреждение.
export function critical(pet) {
  return pick([
    `❤️‍🩹 Питомцу совсем плохо (здоровье ${Math.round(pet.health)}/100). Без заботы он скоро уйдёт…`,
    "🆘 Питомец при смерти. Срочно покормите и поиграйте, пока не поздно!",
  ]);
}

// Эволюция — переход на новую стадию.
export function evolution(pet, stage) {
  const byStage = {
    baby: "🐣 Яйцо треснуло — питомец вылупился! Встречайте детёныша.",
    teen: "🐥 Питомец подрос и стал подростком! Так держать.",
    adult: "🐔 Питомец повзрослел! Вы вырастили его всем чатом.",
  };
  return byStage[stage] ?? `✨ Питомец эволюционировал: ${stage}!`;
}

// Агония — SOS каждые 2 часа пока питомец умирает. Вне фонового лимита.
export function sos(pet) {
  const hp = Math.round(pet.health);
  return pick([
    `🆘 ${petName(pet)} умирает (здоровье ${hp}/100)! Покормите его прямо сейчас — /feed`,
    `💔 Осталось совсем мало… здоровье ${hp}/100. Кто-нибудь, покормите питомца! /feed`,
    `😰 ${petName(pet)} задыхается (${hp}/100 HP). Экстренное кормление снимает дневной лимит!`,
  ]);
}

// Некролог — драматичное прощание (без AI; шаблон с фактами).
export function necrolog(pet, carer) {
  const days = ageDays(pet);
  const dWord = pluralRu(days, "день", "дня", "дней");
  const last = carer?.name
    ? `Последним о нём заботился ${carer.name}.`
    : "Под конец о нём, увы, забыли.";
  return (
    `🕯️ Печальные новости.\n\n` +
    `${petName(pet)} прожил ${days} ${dWord} и покинул нас. ${last}\n\n` +
    `Его можно воскресить в Mini App — бесплатно (с потерей прогресса) ` +
    `или за Stars (с сохранением). Помянём 💔`
  );
}
