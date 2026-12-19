/** Telegram WebApp initData check. Token is passed in — never stored in source. */

export async function checkInitData(
  initData: string,
  token: string,
): Promise<{ ok: true; telegramId: string; username: string } | { ok: false; reason: string }> {
  if (!token || !initData || initData.length > 4000) return { ok: false, reason: "missing" };
  const crypto = await import("node:crypto");
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return { ok: false, reason: "hash" };
  params.delete("hash");
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(token).digest();
  const hmac = crypto.createHmac("sha256", secret).update(dataCheck).digest("hex");
  const a = Buffer.from(hmac, "utf8");
  const b = Buffer.from(hash, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, reason: "signature" };
  const authDate = Number(params.get("auth_date") || 0);
  if (!Number.isFinite(authDate) || Math.abs(Date.now() / 1000 - authDate) > 86_400) {
    return { ok: false, reason: "stale" };
  }
  let user: { id?: number; username?: string };
  try {
    user = JSON.parse(params.get("user") || "");
  } catch {
    return { ok: false, reason: "user" };
  }
  if (!user?.id) return { ok: false, reason: "user" };
  return { ok: true, telegramId: String(user.id), username: user.username || "" };
}

export type BotReply = { text: string; buttons: string[] };

const MENU = [
  "Мои заказы",
  "Проблема с оплатой",
  "Не пришёл товар",
  "Запрос возврата",
  "Жалоба на продавца",
  "Жалоба на покупателя",
  "Подозрительный товар",
  "Техническая проблема",
  "Другое",
];

/** Pure command router. Financial disputes are never auto-resolved here. */
export function routeBotCommand(input: string): BotReply {
  const text = input.trim();
  const cmd = text.split(/\s+/)[0]?.toLowerCase() ?? "";
  if (cmd === "/start" || cmd === "/help" || text === "Меню") {
    return {
      text: "Vitrina. Выберите тему. Бот проверяет статусы и создаёт обращения. Деньги по спорным случаям автоматически не переводятся.",
      buttons: MENU,
    };
  }
  if (cmd === "/rules") {
    return { text: "Запрещены краденые аккаунты, вредоносный код, поддельные документы и нелегальные товары. Комиссия платформы — 3% после успешного завершения сделки.", buttons: MENU };
  }
  if (cmd === "/orders" || text === "Мои заказы") {
    return { text: "Откройте заказы в приложении: бот показывает только заказы, привязанные к вашему Telegram после проверки initData.", buttons: ["Открыть заказы"] };
  }
  if (cmd === "/profile") {
    return { text: "Профиль, кошелёк TON и язык — в приложении, раздел «Профиль».", buttons: MENU };
  }
  if (cmd === "/report" || MENU.includes(text) || cmd === "/support") {
    return {
      text: "Обращение создано в очереди поддержки со статусом OPEN. Если вопрос о деньгах неоднозначный, решение принимает человек, не бот.",
      buttons: ["Открыть поддержку"],
    };
  }
  return { text: "Не понял запрос. Нажмите /help.", buttons: MENU };
}
