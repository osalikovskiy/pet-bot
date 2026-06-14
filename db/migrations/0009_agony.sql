-- Фаза агонии: питомец при смерти шлёт SOS каждые 2 часа.
-- last_sos_at — когда последний раз отправлял SOS (для антиспама).
alter table pets
  add column if not exists last_sos_at timestamptz;
