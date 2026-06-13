-- Количество участников группы (обновляется планировщиком через Telegram API).
-- Используется для масштабирования ценности действий: маленькой группе каждый
-- клик важнее, большой — нужно больше людей.
alter table chats
  add column if not exists member_count int not null default 0;

-- Суточные лимиты: один раз покормил — всё, жди завтра.
-- Заставляет вовлекать разных участников, а не одного фаната.
alter table members
  add column if not exists last_feed_at timestamptz,
  add column if not exists last_pet_at  timestamptz,
  add column if not exists last_play_at timestamptz;
