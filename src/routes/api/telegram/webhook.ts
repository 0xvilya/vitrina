import { createFileRoute } from "@tanstack/react-router";
import { routeBotCommand } from "@/lib/marketplace/telegram";

export const Route = createFileRoute("/api/telegram/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
        if (!token || !secret) return new Response("Telegram bot is not configured", { status: 503 });
        if (request.headers.get("x-telegram-bot-api-secret-token") !== secret) {
          return new Response("unauthorized", { status: 401 });
        }
        const update = (await request.json().catch(() => null)) as {
          message?: { text?: string; chat?: { id?: number } };
          callback_query?: { data?: string; message?: { chat?: { id?: number } } };
        } | null;
        const text = update?.message?.text || update?.callback_query?.data || "";
        const reply = routeBotCommand(String(text));
        const chatId = update?.message?.chat?.id || update?.callback_query?.message?.chat?.id;
        if (!chatId) return Response.json({ ok: true, skipped: true });
        await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: reply.text,
            reply_markup: {
              keyboard: reply.buttons.slice(0, 9).map((label) => [{ text: label }]),
              resize_keyboard: true,
            },
          }),
        });
        return Response.json({ ok: true });
      },
    },
  },
});
