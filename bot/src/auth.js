// Валидация Telegram Mini App initData по HMAC-подписи.
// Документация: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
//
// Подпись доказывает, что данные (включая user и start_param) пришли от Telegram
// и не подделаны. start_param мы используем для передачи chat_id питомца.

import crypto from "node:crypto";
import { config } from "./config.js";

const MAX_AGE_SECONDS = 24 * 60 * 60; // initData старше суток считаем протухшим

export function validateInitData(initDataRaw) {
  if (!initDataRaw) throw new Error("initData отсутствует");

  const params = new URLSearchParams(initDataRaw);
  const hash = params.get("hash");
  if (!hash) throw new Error("initData без hash");
  params.delete("hash");

  // data_check_string: пары key=value, отсортированные по ключу, через \n.
  const dataCheckString = [...params.entries()]
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join("\n");

  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(config.botToken)
    .digest();
  const computed = crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  if (computed !== hash) throw new Error("неверная подпись initData");

  const authDate = Number(params.get("auth_date"));
  if (authDate && Date.now() / 1000 - authDate > MAX_AGE_SECONDS) {
    throw new Error("initData протух");
  }

  const userRaw = params.get("user");
  const user = userRaw ? JSON.parse(userRaw) : null;
  if (!user?.id) throw new Error("в initData нет пользователя");

  return {
    user,
    startParam: params.get("start_param") ?? null,
    authDate,
  };
}
