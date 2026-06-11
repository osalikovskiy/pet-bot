// Обёртка над Telegram Mini App SDK. Безопасно работает и вне Telegram
// (в обычном браузере при локальной разработке tg === undefined).

export const tg = typeof window !== "undefined" ? window.Telegram?.WebApp : undefined;

export function initTelegram() {
  if (!tg) return;
  tg.ready();
  tg.expand();
  // Подгоняем фон под тему Telegram.
  document.body.style.background = tg.themeParams?.bg_color || "";
}

// Подписанная строка initData для бэкенда (пустая вне Telegram).
export function getInitData() {
  return tg?.initData || "";
}

// chat_id питомца приходит в start_param (мы кладём его в deep-link).
export function getStartParam() {
  return tg?.initDataUnsafe?.start_param;
}

export function haptic(type = "light") {
  tg?.HapticFeedback?.impactOccurred?.(type);
}

// Открывает оплату Stars по invoice-ссылке. Резолвится статусом:
// 'paid' | 'cancelled' | 'failed' | 'pending' | 'unsupported' (вне Telegram).
export function openInvoice(url) {
  return new Promise((resolve) => {
    if (!tg?.openInvoice) {
      resolve("unsupported");
      return;
    }
    tg.openInvoice(url, (status) => resolve(status));
  });
}
