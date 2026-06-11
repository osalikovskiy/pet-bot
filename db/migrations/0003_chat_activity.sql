-- Питомец реагирует на переписку (см. CHAT_PET_CONCEPT.md, разделы 3–4, 7).
-- Храним только производные сигналы, не тексты сообщений.

-- Настроение/вайб питомца (пока эвристика по триггерам; AI-версия позже).
alter table pets add column if not exists mood text;

-- Сколько сообщений написал участник (для статистики активности/разнообразия).
alter table members add column if not exists message_count int default 0;

-- Когда питомец последний раз отвечал в чат — для жёсткого антиспам-кулдауна.
alter table chats add column if not exists last_pet_reply_at timestamptz;
