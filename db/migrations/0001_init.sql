-- Chat Pet — начальная схема (черновик, см. docs/database-schema.md).
-- Применяется в Supabase (SQL Editor или CLI). Числа метрик/экономики
-- не хардкодим в схему — подбираем эмпирически, держим в конфиге бота.

-- Групповые чаты, где живёт питомец.
create table if not exists chats (
  id           bigint primary key,            -- Telegram chat id
  title        text,
  timezone     text default 'UTC',
  quiet_mode   boolean default false,         -- тихий режим (антиспам)
  privacy_mode text default 'default',        -- 'default' | 'admin'
  created_at   timestamptz default now()
);

-- Один питомец на чат (1:1).
create table if not exists pets (
  id           uuid primary key default gen_random_uuid(),
  chat_id      bigint not null unique references chats(id) on delete cascade,
  name         text,
  satiety      real default 100,              -- сытость
  happiness    real default 100,              -- счастье
  health       real default 100,              -- здоровье (производная)
  stage        text default 'egg',            -- egg | baby | teen | adult
  character    text,                          -- вайб чата (для эволюции/реплик)
  level        int default 1,
  xp           int default 0,
  state        text default 'alive',          -- alive | sick | dead
  last_tick_at timestamptz default now(),     -- для ленивого пересчёта метрик
  died_at      timestamptz,
  created_at   timestamptz default now()
);

-- Вклад каждого участника в конкретном чате.
create table if not exists members (
  id             uuid primary key default gen_random_uuid(),
  chat_id        bigint not null references chats(id) on delete cascade,
  user_id        bigint not null,             -- Telegram user id
  feed_count     int default 0,
  pet_count      int default 0,
  play_count     int default 0,
  last_action_at timestamptz,
  created_at     timestamptz default now(),
  unique (chat_id, user_id)
);

-- Покупки за Telegram Stars.
create table if not exists transactions (
  id                  uuid primary key default gen_random_uuid(),
  chat_id             bigint references chats(id) on delete set null,
  user_id             bigint,
  product             text not null,          -- revive | skin | premium_food | freeze ...
  stars_amount        int not null,
  status              text default 'pending',  -- pending | paid | refunded
  telegram_payment_id text,
  created_at          timestamptz default now()
);

create index if not exists idx_members_chat on members(chat_id);
create index if not exists idx_transactions_chat on transactions(chat_id);
