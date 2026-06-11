// Запись покупок за Stars в таблицу transactions.

import { requireDb } from "./db.js";

export async function createPendingTx({ chatId, userId, product, stars }) {
  const db = requireDb();
  const { data, error } = await db
    .from("transactions")
    .insert({
      chat_id: chatId,
      user_id: userId,
      product,
      stars_amount: stars,
      status: "pending",
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

// Помечает транзакцию оплаченной. Возвращает строку транзакции (или null).
// previousStatus в результате помогает не выполнять выдачу повторно.
export async function markTxPaid(txId, chargeId) {
  const db = requireDb();

  const { data: before, error: selErr } = await db
    .from("transactions")
    .select("*")
    .eq("id", txId)
    .maybeSingle();
  if (selErr) throw selErr;
  if (!before) return null;

  const { data, error } = await db
    .from("transactions")
    .update({ status: "paid", telegram_payment_id: chargeId })
    .eq("id", txId)
    .select()
    .single();
  if (error) throw error;

  return { ...data, previousStatus: before.status };
}
