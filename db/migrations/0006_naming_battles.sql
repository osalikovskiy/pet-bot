-- Имя питомца через голосование (C) + межчатовые баттлы (D).

-- Активное голосование за имя (одно на чат).
create table if not exists naming_polls (
  chat_id    bigint primary key references chats(id) on delete cascade,
  poll_id    text not null,
  message_id bigint not null,
  options    jsonb not null,
  created_at timestamptz default now()
);

-- Недельные баттлы питомцев разных чатов.
create table if not exists battles (
  id         uuid primary key default gen_random_uuid(),
  week       text not null,             -- ISO-неделя, напр. 2026-W24
  chat_a     bigint references chats(id) on delete cascade,
  chat_b     bigint references chats(id) on delete set null, -- null = пропуск (нет пары)
  score_a    real,
  score_b    real,
  winner     bigint,                    -- chat_id победителя или null (ничья/пропуск)
  created_at timestamptz default now()
);

create index if not exists idx_battles_week on battles(week);
create index if not exists idx_battles_chat_a on battles(chat_a, created_at desc);
create index if not exists idx_battles_chat_b on battles(chat_b, created_at desc);
