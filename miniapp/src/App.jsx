import { useEffect, useState } from "react";
import { fetchPet, doAction, revivePet, purchase } from "./api.js";
import { haptic, openInvoice } from "./telegram.js";
import { stageName, moodText } from "./pet-visuals.js";
import Pet from "./Pet.jsx";

export default function App() {
  const [data, setData] = useState(null); // { pet, leaderboard, me }
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(null); // подсказка после действия
  const [pop, setPop] = useState(null); // всплывающий эмодзи-отклик
  const [doneToday, setDoneToday] = useState({ feed: false, pet: false, play: false });

  useEffect(() => {
    fetchPet().then((d) => {
      setData(d);
      if (d.doneToday) setDoneToday(d.doneToday);
    }).catch((e) => setError(e.message));
  }, []);

  const POP_EMOJI = { feed: "🍖", pet: "💛", play: "🎾" };

  function showPop(emoji) {
    setPop({ emoji, id: Date.now() });
    setTimeout(() => setPop(null), 900);
  }

  async function onAction(action) {
    if (busy) return;
    setBusy(true);
    setFlash(null);
    haptic("light");
    showPop(POP_EMOJI[action]);
    try {
      const res = await doAction(action);
      if (res.doneToday) setDoneToday(res.doneToday);
      if (res.dailyLimit) {
        setFlash("Ты уже делал это сегодня — дай другим тоже!");
        return;
      }
      setData((d) => ({
        ...d,
        pet: res.pet,
        leaderboard: res.leaderboard,
        goal: res.goal ?? d.goal,
        streak: res.streak ?? d.streak,
      }));
      if (res.dead) setFlash("Питомец умер 💀");
      else if (res.goalCompleted) setFlash("🎯 Цель дня выполнена! +счастье");
      else if (res.freshContributor) setFlash("✨ +бонус за разнообразие!");
    } catch (e) {
      setFlash("Ошибка: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  async function onRevive() {
    if (busy) return;
    setBusy(true);
    haptic("medium");
    try {
      const res = await revivePet();
      setData((d) => ({ ...d, pet: res.pet }));
      setFlash("Питомец воскрешён (прогресс сброшен)");
    } catch (e) {
      setFlash("Ошибка: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  // Платное воскрешение за Stars: берём invoice-ссылку и открываем оплату.
  // Выдача товара происходит на бэке по successful_payment, поэтому после
  // оплаты перезапрашиваем питомца с небольшими повторами.
  async function onPaidRevive() {
    if (busy) return;
    setBusy(true);
    haptic("medium");
    try {
      const { invoiceLink } = await purchase("revive_keep");
      const status = await openInvoice(invoiceLink);
      if (status === "paid") {
        setFlash("Оплачено! Оживаем… 🎉");
        await refreshUntilAlive();
      } else if (status === "unsupported") {
        setFlash("Оплата доступна только внутри Telegram");
      } else if (status === "cancelled") {
        setFlash("Оплата отменена");
      } else {
        setFlash("Оплата не прошла");
      }
    } catch (e) {
      setFlash("Ошибка: " + e.message);
    } finally {
      setBusy(false);
    }
  }

  // Перечитывает питомца, пока он не оживёт (выдача после оплаты асинхронна).
  // 15 попыток × 2с = 30 секунд — хватает даже при медленном боте.
  async function refreshUntilAlive() {
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const fresh = await fetchPet();
      setData(fresh);
      if (fresh.pet.state !== "dead") return;
    }
    setFlash("Питомец ещё не ожил — обнови страницу через минуту.");
  }

  // Сколько секунд до 00:00 UTC.
  function secsToMidnightUTC() {
    const now = new Date();
    const midnight = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    return Math.round((midnight - now) / 1000);
  }
  function hhmm(secs) {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    return h > 0 ? `${h}ч ${m}м` : `${m}м`;
  }

  if (error) return (
    <Centered>
      <div>
        <div>⚠️ {error}</div>
        <button className="revive" style={{ marginTop: 16 }} onClick={() => {
          setError(null);
          fetchPet().then((d) => { setData(d); if (d.doneToday) setDoneToday(d.doneToday); }).catch((e) => setError(e.message));
        }}>Обновить</button>
      </div>
    </Centered>
  );
  if (!data) return <Centered>Загрузка…</Centered>;

  const { pet, leaderboard, me, products, goal, streak, battle } = data;
  const dead = pet.state === "dead";
  const revivePrice = products?.revive_keep?.stars;

  return (
    <div className="app">
      <PetStage pet={pet} pop={pop} streak={streak} />

      {goal && <GoalCard goal={goal} />}

      {battle && <BattleCard battle={battle} />}

      <div className="bars">
        <Bar label="🍖 Сытость" value={pet.satiety} color="#ff9f43" />
        <Bar label="😊 Счастье" value={pet.happiness} color="#54a0ff" />
        <Bar label="❤️ Здоровье" value={pet.health} color="#ee5253" />
      </div>

      {flash && <div className="flash">{flash}</div>}

      {!dead && (doneToday.feed || doneToday.pet || doneToday.play) && (
        <div className="done-hint">🔄 Сбросится через {hhmm(secsToMidnightUTC())} (00:00 UTC)</div>
      )}

      {dead ? (
        <div className="dead-actions">
          <button className="buy" onClick={onPaidRevive} disabled={busy}>
            ⭐ Воскресить с прогрессом{revivePrice ? ` — ${revivePrice}` : ""}
          </button>
          <button className="revive" onClick={onRevive} disabled={busy}>
            🪄 Бесплатно (сброс прогресса)
          </button>
        </div>
      ) : (
        <div className="actions">
          <ActionButton emoji="🍖" label="Покормить" onClick={() => onAction("feed")} busy={busy} done={doneToday.feed} />
          <ActionButton emoji="🤚" label="Погладить" onClick={() => onAction("pet")} busy={busy} done={doneToday.pet} />
          <ActionButton emoji="🎾" label="Поиграть" onClick={() => onAction("play")} busy={busy} done={doneToday.play} />
        </div>
      )}

      <Leaderboard list={leaderboard} meId={me?.userId} />

      <p className="privacy">💬 Питомец живёт за счёт вашего общения. Тексты сообщений мы не храним — только игровые данные.</p>
    </div>
  );
}

function PetStage({ pet, pop, streak }) {
  return (
    <div className={`stage stage--${pet.stage}`}>
      <div className="stage-glow" />
      {streak > 0 && <div className="streak-badge">🔥 {streak}</div>}
      <Pet pet={pet} />
      {pop && (
        <span key={pop.id} className="pop">
          {pop.emoji}
        </span>
      )}
      <div className="pet-meta">
        <div className="pet-name">
          {stageName(pet)}
          {pet.name ? ` «${pet.name}»` : ""} · ур. {pet.level}
        </div>
        <div className="pet-mood">{moodText(pet)}</div>
      </div>
    </div>
  );
}

function GoalCard({ goal }) {
  const pct = Math.min(100, Math.round((goal.progress / goal.target) * 100));
  return (
    <div className={`goal ${goal.completed ? "goal--done" : ""}`}>
      <div className="goal-head">
        <span>🎯 Цель дня</span>
        <span className="goal-count">
          {goal.completed ? "✅" : `${goal.progress}/${goal.target}`}
        </span>
      </div>
      <div className="goal-label">{goal.label}</div>
      <div className="goal-track">
        <div className="goal-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function BattleCard({ battle }) {
  const meta = {
    win: { icon: "🏆", text: "Победа недели!", cls: "battle--win" },
    loss: { icon: "😿", text: "Поражение", cls: "battle--loss" },
    draw: { icon: "🤝", text: "Ничья", cls: "battle--draw" },
    bye: { icon: "⏭️", text: "Пропуск недели", cls: "" },
  }[battle.result] ?? { icon: "⚔️", text: "Битва", cls: "" };
  return (
    <div className={`battle ${meta.cls}`}>
      <div className="battle-head">
        <span>⚔️ Баттл недели</span>
        <span className="battle-week">{battle.week}</span>
      </div>
      <div className="battle-result">
        {meta.icon} {meta.text}
      </div>
      {battle.result !== "bye" && (
        <div className="battle-score">
          вы {Math.round(battle.myScore)} : {Math.round(battle.oppScore)} соперник
        </div>
      )}
    </div>
  );
}

function Bar({ label, value, color }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="bar-row">
      <span className="bar-label">{label}</span>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${v}%`, background: color }} />
      </div>
      <span className="bar-value">{v}</span>
    </div>
  );
}

function ActionButton({ emoji, label, onClick, busy, done }) {
  return (
    <button
      className={`action${done ? " action--done" : ""}`}
      onClick={onClick}
      disabled={busy || done}
    >
      <span className="action-emoji">{done ? "✅" : emoji}</span>
      <span>{label}</span>
    </button>
  );
}

function Leaderboard({ list, meId }) {
  if (!list?.length) {
    return (
      <div className="board">
        <h3>Кто заботится</h3>
        <p className="board-empty">Пока никто не успел. Будьте первым!</p>
      </div>
    );
  }
  const medal = ["🥇", "🥈", "🥉"];
  return (
    <div className="board">
      <h3>Кто заботится</h3>
      {list.map((m, i) => (
        <div className={`board-row ${m.userId === meId ? "board-row--me" : ""}`} key={m.userId}>
          <span>{medal[i] ?? `${i + 1}.`} {m.name || "Аноним"}</span>
          <span className="board-score">{m.total}</span>
        </div>
      ))}
    </div>
  );
}

function Centered({ children }) {
  return <div className="centered">{children}</div>;
}
