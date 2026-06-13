-- Цели дня + стрики (ежедневный смысл заходить, прокачка разнообразия участников).

-- Ежедневная цель чата. Одна на чат в день (UTC).
create table if not exists goals (
  id           uuid primary key default gen_random_uuid(),
  chat_id      bigint not null references chats(id) on delete cascade,
  day          date not null,
  type         text not null,            -- care | diversity | feed | pet | play
  target       int not null,
  progress     int default 0,
  completed_at timestamptz,
  announced    boolean default false,    -- объявили ли о выполнении в чат
  created_at   timestamptz default now(),
  unique (chat_id, day)
);

-- Кто проявлял заботу/активность в конкретный день (для разнообразия и стриков).
create table if not exists daily_carers (
  chat_id bigint not null references chats(id) on delete cascade,
  day     date not null,
  user_id bigint not null,
  primary key (chat_id, day, user_id)
);

-- Стрик чата (дни подряд, когда питомец жив и о нём заботились).
alter table chats add column if not exists streak int default 0;
alter table chats add column if not exists best_streak int default 0;
alter table chats add column if not exists last_streak_day date;

create index if not exists idx_goals_chat_day on goals(chat_id, day);
