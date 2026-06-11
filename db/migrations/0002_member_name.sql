-- Имя участника для лидерборда (берём из Telegram first_name при действии).
alter table members add column if not exists name text;
