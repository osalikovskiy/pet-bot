// HTTP API для Mini App. Поднимается в одном процессе с ботом.
// Аутентификация — по подписанному Telegram initData (заголовок X-Init-Data).
// chat_id берём из подписанного start_param и доп. проверяем членство в чате.

import { Hono } from "hono";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import { validateInitData } from "./auth.js";
import { config } from "./config.js";
import { syncPet, recordAction, revivePetFree, getLeaderboard, getUserDoneToday } from "./pets.js";
import { PRODUCTS, createInvoiceLinkFor } from "./payments.js";
import { createPendingTx } from "./transactions.js";
import { getGoalAndStreak } from "./goals.js";
import { getMyBattle } from "./battles.js";

const isDev = config.env !== "production";

// Достаёт из запроса { userId, name, chatId }. В dev-режиме (локалка/браузер
// без Telegram) разрешаем ?dev=1&chat_id=..&user_id=.. — но НИКОГДА в production.
function resolveAuth(c) {
  const initDataRaw = c.req.header("X-Init-Data");
  if (initDataRaw) {
    const { user, startParam } = validateInitData(initDataRaw);
    const chatId = Number(startParam ?? c.req.query("chat_id"));
    if (!chatId) throw new Error("не передан chat_id (start_param)");
    return { userId: user.id, name: user.first_name, chatId, dev: false };
  }
  if (isDev && c.req.query("dev") === "1") {
    return {
      userId: Number(c.req.query("user_id") || 1),
      name: c.req.query("name") || "Dev",
      chatId: Number(c.req.query("chat_id")),
      dev: true,
    };
  }
  throw new Error("unauthorized");
}

export function startApiServer(botApi) {
  const app = new Hono();
  app.use("/api/*", cors());

  // Проверка членства: нельзя трогать питомца чужого чата.
  async function assertMember(auth) {
    if (auth.dev) return; // в dev пропускаем
    const m = await botApi.getChatMember(auth.chatId, auth.userId);
    if (m.status === "left" || m.status === "kicked") {
      throw new Error("not a member");
    }
  }

  app.get("/api/health", (c) => c.json({ ok: true }));

  // Состояние питомца + лидерборд + кто я.
  app.get("/api/pet", async (c) => {
    try {
      const auth = resolveAuth(c);
      await assertMember(auth);
      const pet = await syncPet(auth.chatId);
      if (!pet) return c.json({ error: "no_pet" }, 404);
      const [leaderboard, goalStreak, battle, doneToday] = await Promise.all([
        getLeaderboard(auth.chatId),
        getGoalAndStreak(auth.chatId).catch(() => null),
        getMyBattle(auth.chatId).catch(() => null),
        getUserDoneToday(auth.chatId, auth.userId).catch(() => null),
      ]);
      return c.json({
        pet,
        leaderboard,
        me: { userId: auth.userId },
        products: PRODUCTS,
        goal: goalStreak?.goal ?? null,
        streak: goalStreak?.streak ?? 0,
        bestStreak: goalStreak?.bestStreak ?? 0,
        battle,
        doneToday: doneToday ?? { feed: false, pet: false, play: false },
      });
    } catch (err) {
      return errorResponse(c, err);
    }
  });

  // Действие: { action: 'feed' | 'pet' | 'play' }.
  app.post("/api/action", async (c) => {
    try {
      const auth = resolveAuth(c);
      await assertMember(auth);
      const { action } = await c.req.json();
      if (!["feed", "pet", "play"].includes(action)) {
        return c.json({ error: "bad_action" }, 400);
      }
      const res = await recordAction(auth.chatId, auth.userId, action, auth.name);
      if (!res.pet) return c.json({ error: "no_pet" }, 404);
      const [leaderboard, goalStreak, doneToday] = await Promise.all([
        getLeaderboard(auth.chatId),
        getGoalAndStreak(auth.chatId).catch(() => null),
        getUserDoneToday(auth.chatId, auth.userId).catch(() => null),
      ]);
      return c.json({
        ...res,
        leaderboard,
        goal: goalStreak?.goal ?? null,
        streak: goalStreak?.streak ?? 0,
        doneToday: doneToday ?? { feed: false, pet: false, play: false },
      });
    } catch (err) {
      return errorResponse(c, err);
    }
  });

  // Покупка за Stars: создаёт транзакцию и возвращает invoice-ссылку.
  // Mini App открывает её через Telegram.WebApp.openInvoice.
  app.post("/api/purchase", async (c) => {
    try {
      const auth = resolveAuth(c);
      await assertMember(auth);
      const { product } = await c.req.json();
      const p = PRODUCTS[product];
      if (!p) return c.json({ error: "bad_product" }, 400);

      const tx = await createPendingTx({
        chatId: auth.chatId,
        userId: auth.userId,
        product,
        stars: p.stars,
      });
      const invoiceLink = await createInvoiceLinkFor(botApi, product, tx.id);
      return c.json({ invoiceLink });
    } catch (err) {
      return errorResponse(c, err);
    }
  });

  // Бесплатное воскрешение (с потерей прогресса).
  app.post("/api/revive", async (c) => {
    try {
      const auth = resolveAuth(c);
      await assertMember(auth);
      const pet = await revivePetFree(auth.chatId);
      if (!pet) return c.json({ error: "no_pet" }, 404);
      return c.json({ pet });
    } catch (err) {
      return errorResponse(c, err);
    }
  });

  serve({ fetch: app.fetch, port: config.apiPort }, (info) =>
    console.log(`✅ API на http://localhost:${info.port}`)
  );
}

function errorResponse(c, err) {
  const msg = String(err?.message ?? err);
  console.error("API error:", msg);
  const status = /unauthorized|подпись|member|протух/i.test(msg) ? 401 : 500;
  return c.json({ error: msg }, status);
}
