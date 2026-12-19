/**
 * Configure the Vitrina bot: commands, description, menu button.
 * Token and public Mini App URL come from the environment, never from source.
 *
 *   TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBAPP_URL=https://... node scripts/telegram-setup.mjs
 */
const token = process.env.TELEGRAM_BOT_TOKEN;
const webAppUrl = process.env.TELEGRAM_WEBAPP_URL;
if (!token) {
  console.error("TELEGRAM_BOT_TOKEN is missing");
  process.exit(1);
}

async function call(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`${method}: ${json.description || res.status}`);
  return json.result;
}

const me = await call("getMe", {});
await call("setMyCommands", {
  commands: [
    { command: "start", description: "Открыть Vitrina" },
    { command: "orders", description: "Мои заказы" },
    { command: "support", description: "Поддержка" },
    { command: "rules", description: "Правила площадки" },
  ],
});
await call("setMyDescription", {
  description:
    "Vitrina — витрина цифровых товаров и легальных услуг. Интерфейс в GRAM, расчёты в TON. Бот не переводит деньги сам.",
});
await call("setMyShortDescription", {
  short_description: "Маркетплейс внутри Telegram",
});
if (webAppUrl && webAppUrl.startsWith("https://")) {
  await call("setChatMenuButton", {
    menu_button: { type: "web_app", text: "Витрина", web_app: { url: webAppUrl } },
  });
  console.log(`menu: ${webAppUrl}`);
} else {
  await call("setChatMenuButton", { menu_button: { type: "commands" } });
  console.log("menu: commands (set TELEGRAM_WEBAPP_URL to attach the Mini App button)");
}
console.log(`bot: @${me.username}`);
