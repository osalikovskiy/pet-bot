-- Фаза 4: эволюция + ежедневные пуш-события в чат + антиспам.

-- Флаги «уже предупредили», чтобы не повторять одно и то же событие.
alter table pets add column if not exists warned_hungry boolean default false;
alter table pets add column if not exists warned_critical boolean default false;
alter table pets add column if not exists death_announced boolean default false;

-- Антиспам-бюджет событий на чат (не больше N в день) + дата сброса.
alter table chats add column if not exists last_event_at timestamptz;
alter table chats add column if not exists events_count int default 0;
alter table chats add column if not exists events_date date;
alter table chats add column if not exists last_morning_at date;
