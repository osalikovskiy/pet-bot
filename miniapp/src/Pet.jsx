// Питомец-котик на инлайновом SVG — живой персонаж с мимикой, морганием,
// усами и хвостом. Никаких внешних ассетов. Позже легко заменить на Lottie:
// достаточно подменить <Cat/>, оставив тот же интерфейс props.

// Палитра по стадии (окрас «углубляется» по мере роста — для узнаваемости).
const STAGE = {
  egg: { size: 160, body: "#f4ead0", belly: "#fff7e6", accent: "#e4d2a6" },
  baby: { size: 158, body: "#ffd9a8", belly: "#fff0db", accent: "#f0b56e" },
  teen: { size: 178, body: "#f7b977", belly: "#ffe6c6", accent: "#e09542" },
  adult: { size: 198, body: "#9aa6c9", belly: "#dde3f2", accent: "#6c7aa3" },
};
const PINK = "#ff9db0";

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
    <div className={`creature creature--${mood}`} style={{ width: s.size, height: s.size }}>
      <svg viewBox="0 0 200 210" width="100%" height="100%">
        <ellipse className="shadow" cx="100" cy="198" rx="46" ry="9" />
        {pet.stage === "egg" ? <Egg s={s} /> : <Cat s={s} mood={mood} stage={pet.stage} />}
      </svg>
    </div>
  );
}

function Egg({ s }) {
  return (
    <g className="body-wrap">
      <path
        d="M100 28 C133 28 152 92 152 128 C152 165 128 186 100 186 C72 186 48 165 48 128 C48 92 67 28 100 28 Z"
        fill={s.body}
        stroke={s.accent}
        strokeWidth="3"
      />
      <ellipse cx="80" cy="86" rx="14" ry="20" fill="#ffffff" opacity="0.35" />
      <path d="M78 124 q7 7 14 0" stroke="#5b4a2f" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      <path d="M108 124 q7 7 14 0" stroke="#5b4a2f" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      <path d="M92 140 q8 6 16 0" stroke="#5b4a2f" strokeWidth="3" fill="none" strokeLinecap="round" />
      <polyline points="62,150 74,144 70,156 84,150" fill="none" stroke={s.accent} strokeWidth="2.5" opacity="0.7" />
      <Sparkle x="138" y="70" />
    </g>
  );
}

function Cat({ s, mood, stage }) {
  const striped = stage === "teen" || stage === "adult";
  return (
    <g className="body-wrap">
      {/* хвост (позади тела) */}
      <path
        d="M150 178 q46 6 44 -42 q-2 -22 -20 -28"
        fill="none"
        stroke={s.body}
        strokeWidth="17"
        strokeLinecap="round"
      />
      {striped && (
        <path d="M170 120 q9 4 16 -2" fill="none" stroke={s.accent} strokeWidth="4" strokeLinecap="round" opacity="0.6" />
      )}

      {/* тело */}
      <path
        d="M100 44
           C146 44 168 80 168 122
           C168 168 138 192 100 192
           C62 192 32 168 32 122
           C32 80 54 44 100 44 Z"
        fill={s.body}
        stroke={s.accent}
        strokeWidth="3"
      />
      <ellipse cx="100" cy="146" rx="38" ry="32" fill={s.belly} opacity="0.7" />
      <ellipse cx="74" cy="92" rx="12" ry="16" fill="#ffffff" opacity="0.4" />

      {/* ушки */}
      <path d="M58 60 L70 18 L96 52 Z" fill={s.body} stroke={s.accent} strokeWidth="3" strokeLinejoin="round" />
      <path d="M142 60 L130 18 L104 52 Z" fill={s.body} stroke={s.accent} strokeWidth="3" strokeLinejoin="round" />
      <path d="M68 50 L74 28 L86 48 Z" fill={PINK} opacity="0.85" />
      <path d="M132 50 L126 28 L114 48 Z" fill={PINK} opacity="0.85" />

      {/* полоски (подросток/взрослый) */}
      {striped && (
        <g stroke={s.accent} strokeWidth="3.5" strokeLinecap="round" fill="none" opacity="0.45">
          <path d="M84 66 q16 -7 32 0" />
          <path d="M80 80 q20 -7 40 0" />
        </g>
      )}

      <CatFace mood={mood} />

      {mood === "happy" && (
        <>
          <Sparkle x="38" y="60" />
          <Sparkle x="160" y="68" />
        </>
      )}
      {mood === "sick" && (
        <g className="sweat">
          <path d="M152 96 q-6 10 0 14 q6 -4 0 -14 Z" fill="#7fd1ff" />
        </g>
      )}
    </g>
  );
}

function CatFace({ mood }) {
  const eyeY = 106;
  const lx = 80;
  const rx = 120;

  // усы и носик — всегда
  const whiskers = (
    <g stroke="#caa">
      <g stroke="#b9a78f" strokeWidth="2" strokeLinecap="round">
        <line x1="74" y1="124" x2="40" y2="118" />
        <line x1="74" y1="129" x2="38" y2="130" />
        <line x1="74" y1="134" x2="42" y2="142" />
        <line x1="126" y1="124" x2="160" y2="118" />
        <line x1="126" y1="129" x2="162" y2="130" />
        <line x1="126" y1="134" x2="158" y2="142" />
      </g>
    </g>
  );
  const nose = <path d="M94 120 L106 120 L100 127 Z" fill={PINK} stroke="#e87f93" strokeWidth="1" />;

  // глаза
  let eyes;
  if (mood === "dead") {
    eyes = (
      <g stroke="#5b5b5b" strokeWidth="4" strokeLinecap="round">
        <line x1={lx - 7} y1={eyeY - 7} x2={lx + 7} y2={eyeY + 7} />
        <line x1={lx + 7} y1={eyeY - 7} x2={lx - 7} y2={eyeY + 7} />
        <line x1={rx - 7} y1={eyeY - 7} x2={rx + 7} y2={eyeY + 7} />
        <line x1={rx + 7} y1={eyeY - 7} x2={rx - 7} y2={eyeY + 7} />
      </g>
    );
  } else if (mood === "happy") {
    eyes = (
      <g fill="none" stroke="#3a3a3a" strokeWidth="4" strokeLinecap="round">
        <path d={`M${lx - 9} ${eyeY + 2} q9 -12 18 0`} />
        <path d={`M${rx - 9} ${eyeY + 2} q9 -12 18 0`} />
      </g>
    );
  } else {
    const Eye = ({ cx }) => (
      <g className="eye">
        <ellipse cx={cx} cy={eyeY} rx="11" ry="13" fill="#fff" stroke="#3a3a3a" strokeWidth="2.5" />
        <ellipse cx={cx} cy={eyeY + 1} rx="5" ry="8" fill="#2b2b2b" />
        <circle cx={cx + 2.5} cy={eyeY - 3} r="2" fill="#fff" />
      </g>
    );
    eyes = (
      <g>
        <Eye cx={lx} />
        <Eye cx={rx} />
      </g>
    );
  }

  // рот — кошачий :3
  const mouth = {
    happy: "M100 127 v5 M100 132 q-13 12 -21 1 M100 132 q13 12 21 1",
    ok: "M100 127 v4 M100 131 q-9 8 -16 1 M100 131 q9 8 16 1",
    sad: "M100 133 v-4 M86 135 q14 -11 28 0",
    hungry: "M100 133 v-4 M86 135 q14 -11 28 0",
    sick: "M100 127 v4 M86 133 q7 -7 14 0 q7 7 14 0",
  }[mood] || "M100 127 v4 M100 131 q-9 8 -16 1 M100 131 q9 8 16 1";

  return (
    <g>
      {whiskers}
      {eyes}
      {nose}
      <path d={mouth} fill="none" stroke="#3a3a3a" strokeWidth="3" strokeLinecap="round" />
      {(mood === "happy" || mood === "ok") && (
        <>
          <ellipse cx={lx - 16} cy={eyeY + 18} rx="7" ry="5" fill={PINK} opacity="0.55" />
          <ellipse cx={rx + 16} cy={eyeY + 18} rx="7" ry="5" fill={PINK} opacity="0.55" />
        </>
      )}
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
