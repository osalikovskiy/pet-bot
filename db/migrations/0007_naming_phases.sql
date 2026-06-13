-- Двухфазное голосование за имя: сбор предложений → голосование.

alter table naming_polls
  add column if not exists phase            text        not null default 'voting',
  add column if not exists suggestions      jsonb       not null default '[]',
  add column if not exists voting_started_at timestamptz;

-- Существующие строки остаются в phase='voting' — обратная совместимость.
