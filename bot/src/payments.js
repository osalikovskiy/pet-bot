// Платежи через Telegram Stars (валюта XTR). Провайдер не нужен —
// provider_token пустой. Оплата идёт из Mini App через openInvoice по ссылке,
// которую отдаёт createInvoiceLink.

// Каталог товаров MVP. Для MVP достаточно одного платного товара —
// «воскрешение с сохранением прогресса» (продаёт эмоция потери). См. docs/monetization.md.
export const PRODUCTS = {
  revive_keep: {
    id: "revive_keep",
    title: "Воскрешение питомца",
    description: "Оживить питомца с сохранением уровня, стадии и прогресса.",
    stars: 50,
  },
};

// Создаёт invoice-ссылку для товара. txId зашиваем в payload, чтобы потом
// сматчить успешную оплату с нашей транзакцией.
export async function createInvoiceLinkFor(botApi, product, txId) {
  const p = PRODUCTS[product];
  if (!p) throw new Error("unknown product");

  const payload = JSON.stringify({ t: txId, p: product });

  return botApi.createInvoiceLink(
    p.title,
    p.description,
    payload,
    "", // provider_token — пустой для Stars
    "XTR",
    [{ label: p.title, amount: p.stars }] // для XTR amount = число звёзд
  );
}
