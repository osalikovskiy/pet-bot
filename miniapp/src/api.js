// Клиент HTTP API бота. В Telegram аутентифицируемся подписанным initData;
// в браузере (dev) — параметрами ?dev=1 из .env.

import { getInitData } from "./telegram.js";

const API = import.meta.env.VITE_API_URL || "http://localhost:8080";

function auth() {
  const initData = getInitData();
  if (initData) {
    return { headers: { "X-Init-Data": initData }, query: "" };
  }
  // dev-режим (только локально, бэкенд пускает лишь при NODE_ENV!=production)
  const cid = import.meta.env.VITE_DEV_CHAT_ID ?? "";
  const uid = import.meta.env.VITE_DEV_USER_ID ?? "1";
  const name = import.meta.env.VITE_DEV_NAME ?? "Dev";
  const query = `?dev=1&chat_id=${cid}&user_id=${uid}&name=${encodeURIComponent(name)}`;
  return { headers: {}, query };
}

async function handle(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export async function fetchPet() {
  const { headers, query } = auth();
  return handle(await fetch(`${API}/api/pet${query}`, { headers }));
}

export async function doAction(action) {
  const { headers, query } = auth();
  return handle(
    await fetch(`${API}/api/action${query}`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    })
  );
}

export async function revivePet() {
  const { headers, query } = auth();
  return handle(
    await fetch(`${API}/api/revive${query}`, { method: "POST", headers })
  );
}

// Создаёт invoice-ссылку для покупки за Stars.
export async function purchase(product) {
  const { headers, query } = auth();
  return handle(
    await fetch(`${API}/api/purchase${query}`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ product }),
    })
  );
}
