// Питомец на инлайновом SVG — живой персонаж с мимикой, морганием и дыханием.
// Никаких внешних ассетов. Позже SVG легко заменить на Lottie/спрайты:
// достаточно подменить содержимое <Creature/>, оставив тот же интерфейс props.

// Палитра по стадии (цвет «углубляется» по мере роста — для узнаваемости бренда).
const STAGE = {
  egg: { size: 160, body: "#f4ead0", belly: "#fff7e6", accent: "#e4d2a6" },
  baby: { size: 160, body: "#9fe7bd", belly: "#d8f8e6", accent: "#62d196" },
  teen: { size: 178, body: "#5fd1bb", belly: "#bff1e8", accent: "#37b89f" },
  adult: { size: 196, body: "#86a8ff", belly: "#d4e0ff", accent: "#5c81e8" },
};

// Настроение определяет мимику.
export function moodOf(pet) {
  if (pet.state === "dead") return "dead";
  if (pet.state === "sick") return "sick";
  if (pet.satiety < 25) return "hungry";
  if (pet.happiness < 25) return "sad";
  if (pet.happiness > 75 && pet.satiety > 60) return "happy";
  return "ok";
}

export default function Pet({ pet }) {
  const mood = moodOf(pet);
  const s = STAGE[pet.stage] ?? STAGE.egg;

  return (
    <div
      className={`creature creature--${mood}`}
      style={{ width: s.size, height: s.size }}
    >
      <svg viewBox="0 0 200 210" width="100%" height="100%">
        {/* тень */}
        <ellipse className="shadow" cx="100" cy="196" rx="46" ry="9" />
        {pet.stage === "egg" ? (
          <Egg s={s} mood={mood} />
        ) : (
          <Blob s={s} mood={mood} />
        )}
      </svg>
    </div>
  );
}

function Egg({ s, mood }) {
  return (
    <g className="body-wrap">
      <path
        d="M100 28 C133 28 152 92 152 128 C152 165 128 186 100 186 C72 186 48 165 48 128 C48 92 67 28 100 28 Z"
        fill={s.body}
        stroke={s.accent}
        strokeWidth="3"
      />
      {/* блик */}
      <ellipse cx="80" cy="86" rx="14" ry="20" fill="#ffffff" opacity="0.35" />
      {/* спящая мордочка */}
      <path d="M78 124 q7 7 14 0" stroke="#5b4a2f" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      <path d="M108 124 q7 7 14 0" stroke="#5b4a2f" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      <path d="M92 140 q8 6 16 0" stroke="#5b4a2f" strokeWidth="3" fill="none" strokeLinecap="round" />
      {/* трещинка-намёк */}
      <polyline
        points="62,150 74,144 70,156 84,150"
        fill="none"
        stroke={s.accent}
        strokeWidth="2.5"
        opacity="0.7"
      />
      <Sparkle x="138" y="70" />
    </g>
  );
}

function Blob({ s, mood }) {
  return (
    <g className="body-wrap">
      {/* тело */}
      <path
        d="M100 40
           C146 40 168 78 168 120
           C168 166 138 190 100 190
           C62 190 32 166 32 120
           C32 78 54 40 100 40 Z"
        fill={s.body}
        stroke={s.accent}
        strokeWidth="3"
      />
      {/* животик */}
      <ellipse cx="100" cy="138" rx="40" ry="34" fill={s.belly} opacity="0.7" />
      {/* блик */}
      <ellipse cx="74" cy="86" rx="13" ry="17" fill="#ffffff" opacity="0.4" />
      {/* ушки-рожки у подростка и взрослого */}
      {(s === STAGE.teen || s === STAGE.adult) && (
        <>
          <path d="M64 48 q-10 -22 6 -28 q6 16 12 22 Z" fill={s.body} stroke={s.accent} strokeWidth="2.5" />
          <path d="M136 48 q10 -22 -6 -28 q-6 16 -12 22 Z" fill={s.body} stroke={s.accent} strokeWidth="2.5" />
        </>
      )}
      <Face mood={mood} />
      {mood === "happy" && (
        <>
          <Sparkle x="40" y="58" />
          <Sparkle x="158" y="66" />
        </>
      )}
      {mood === "sick" && (
        <g className="sweat">
          <path d="M150 92 q-6 10 0 14 q6 -4 0 -14 Z" fill="#7fd1ff" />
        </g>
      )}
    </g>
  );
}

// Глаза + рот по настроению.
function Face({ mood }) {
  const eyeY = 108;
  const lx = 78;
  const rx = 122;

  // Закрытые «довольные» глаза для happy, крестики для dead.
  if (mood === "dead") {
    return (
      <g stroke="#5b5b5b" strokeWidth="4" strokeLinecap="round">
        <line x1={lx - 7} y1={eyeY - 7} x2={lx + 7} y2={eyeY + 7} />
        <line x1={lx + 7} y1={eyeY - 7} x2={lx - 7} y2={eyeY + 7} />
        <line x1={rx - 7} y1={eyeY - 7} x2={rx + 7} y2={eyeY + 7} />
        <line x1={rx + 7} y1={eyeY - 7} x2={rx - 7} y2={eyeY + 7} />
        <path d="M90 140 q10 -8 20 0" fill="none" stroke="#5b5b5b" strokeWidth="3.5" />
      </g>
    );
  }

  if (mood === "happy") {
    return (
      <g>
        <path d={`M${lx - 9} ${eyeY + 2} q9 -12 18 0`} fill="none" stroke="#3a3a3a" strokeWidth="4" strokeLinecap="round" />
        <path d={`M${rx - 9} ${eyeY + 2} q9 -12 18 0`} fill="none" stroke="#3a3a3a" strokeWidth="4" strokeLinecap="round" />
        <ellipse cx={lx - 14} cy={eyeY + 16} rx="7" ry="5" fill="#ff9db0" opacity="0.65" />
        <ellipse cx={rx + 14} cy={eyeY + 16} rx="7" ry="5" fill="#ff9db0" opacity="0.65" />
        <path d="M82 134 q18 22 36 0" fill="#ff7a92" stroke="#3a3a3a" strokeWidth="3.5" strokeLinejoin="round" />
      </g>
    );
  }

  // открытые глаза (с морганием через CSS) + зрачок
  const Eye = ({ cx }) => (
    <g className="eye">
      <circle cx={cx} cy={eyeY} r="12" fill="#fff" stroke="#3a3a3a" strokeWidth="2.5" />
      <circle cx={cx} cy={eyeY + 2} r="6" fill="#2b2b2b" />
      <circle cx={cx + 2.5} cy={eyeY - 1} r="2" fill="#fff" />
    </g>
  );

  const mouth = {
    ok: "M88 134 q12 12 24 0",
    sad: "M88 140 q12 -12 24 0",
    hungry: "M88 140 q12 -12 24 0",
    sick: "M86 136 q6 -8 12 0 q6 8 12 0",
  }[mood] || "M88 134 q12 10 24 0";

  return (
    <g>
      <Eye cx={lx} />
      <Eye cx={rx} />
      <path d={mouth} fill="none" stroke="#3a3a3a" strokeWidth="3.5" strokeLinecap="round" />
    </g>
  );
}

function Sparkle({ x, y }) {
  return (
    <g className="sparkle" transform={`translate(${x} ${y})`}>
      <path d="M0 -7 L2 -2 L7 0 L2 2 L0 7 L-2 2 L-7 0 L-2 -2 Z" fill="#fff6b0" stroke="#ffd84d" strokeWidth="1" />
    </g>
  );
}
