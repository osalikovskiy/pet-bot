// Клиент Supabase. Используем service_role ключ — он только на бэкенде бота,
// обходит RLS. В Mini App пойдёт anon-ключ + проверка initData (Фаза 3).

import { createClient } from "@supabase/supabase-js";
import { config, hasSupabase } from "./config.js";

export const supabase = hasSupabase
  ? createClient(config.supabaseUrl, config.supabaseServiceKey, {
      auth: { persistSession: false },
    })
  : null;

// Бросаем понятную ошибку, если кто-то дёрнул БД без настроенного Supabase.
function requireDb() {
  if (!supabase) {
    throw new Error(
      "Supabase не настроен. Задай SUPABASE_URL и SUPABASE_SERVICE_KEY в .env."
    );
  }
  return supabase;
}

export { requireDb, hasSupabase };
