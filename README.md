# Vitrina

Маркетплейс цифровых товаров и легальных услуг. Интерфейс показывает GRAM, расчёты задуманы в нативной монете TON. До аудита сеть — только testnet.

## Запуск

```bash
npm install
npm run dev
```

Приложение слушает порт 8080. Без `DATABASE_URL` используется встроенная Postgres (PGLite) и демо-витрина.

## Telegram Mini App

Токен бота в репозиторий не кладётся.

```bash
export TELEGRAM_BOT_TOKEN=...
export TELEGRAM_WEBAPP_URL=https://ваш-публичный-https
export TELEGRAM_WEBHOOK_SECRET=случайная-строка
node scripts/telegram-setup.mjs
```

Скрипт ставит команды и кнопку меню «Витрина». Вебхук:

`https://ваш-домен/api/telegram/webhook`

Заголовок `X-Telegram-Bot-Api-Secret-Token` должен совпадать с `TELEGRAM_WEBHOOK_SECRET`.

Канал-хранилище файлов подключается отдельно: бот должен быть администратором канала, id канала — в `platform_settings.storage_channel_id`. Пока id пустой, файлы не публикуются в канал.

## Оплата

Комиссия 3% пишется только после завершённой сделки. Адрес эскроу берётся из `ESCROW_ADDRESS`. Пока переменная пустая, проверка транзакции честно отвечает отказом и не помечает заказ оплаченным.
