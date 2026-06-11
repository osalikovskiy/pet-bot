import { useEffect, useState } from "react";
import { fetchPet, doAction, revivePet } from "./api.js";
import { haptic } from "./telegram.js";
import { petEmoji, stageName, moodText } from "./pet-visuals.js";

export default function App() {
  const [data, setData] = useState(null); // { pet, leaderboard, me }
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(null); // подсказка после действия

  useEffect(() => {
    fetchPet().then(setData).catch((e) => setError(e.message));
  }, []);

  async function onAction(action) {
    if (busy) return;
    setBusy(true);
    setFlash(null);
    haptic("light");
    try {
      const res = await doAction(action);
      setData((d) => ({ ...d, pet: res.pet, leaderboard: res.leaderboard }));
      if (res.dead) setFlash("Питомец умер 💀");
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

  if (error) return <Centered>⚠️ {error}</Centered>;
  if (!data) return <Centered>Загрузка…</Centered>;

  const { pet, leaderboard, me } = data;
  const dead = pet.state === "dead";

  return (
    <div className="app">
      <PetStage pet={pet} />

      <div className="bars">
        <Bar label="🍖 Сытость" value={pet.satiety} color="#ff9f43" />
        <Bar label="😊 Счастье" value={pet.happiness} color="#54a0ff" />
        <Bar label="❤️ Здоровье" value={pet.health} color="#ee5253" />
      </div>

      {flash && <div className="flash">{flash}</div>}

      {dead ? (
        <button className="revive" onClick={onRevive} disabled={busy}>
          🪄 Воскресить (сброс прогресса)
        </button>
      ) : (
        <div className="actions">
          <ActionButton emoji="🍖" label="Покормить" onClick={() => onAction("feed")} busy={busy} />
          <ActionButton emoji="🤚" label="Погладить" onClick={() => onAction("pet")} busy={busy} />
          <ActionButton emoji="🎾" label="Поиграть" onClick={() => onAction("play")} busy={busy} />
        </div>
      )}

      <Leaderboard list={leaderboard} meId={me?.userId} />

      <p className="privacy">🔒 Мы не читаем вашу переписку. Питомец живёт за счёт ваших действий.</p>
    </div>
  );
}

function PetStage({ pet }) {
  const cls = `pet ${pet.state === "dead" ? "pet--dead" : pet.state === "sick" ? "pet--sick" : "pet--alive"}`;
  return (
    <div className="stage">
      <div className={cls}>{petEmoji(pet)}</div>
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

function ActionButton({ emoji, label, onClick, busy }) {
  return (
    <button className="action" onClick={onClick} disabled={busy}>
      <span className="action-emoji">{emoji}</span>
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
